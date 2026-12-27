import { NextRequest, NextResponse } from 'next/server';
import { randomInt, randomUUID } from 'crypto';
import { FieldValue, Timestamp, type Firestore, type Transaction, type DocumentReference, type DocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb, adminAuth } from '@/lib/firebase-admin';
import { FEATURES, type FeatureName } from '@/lib/features';
import { ESTIMATION_SCALES, type ScaleType } from '@/lib/estimation-scales';
import { hashPassword, verifyPassword, type StoredPassword } from '@/lib/room-passwords';
import { getActiveVoterIds, getAwayIds, getNudgeTargets, canRemove, canRunRoom, nextHostCandidates, MAX_PARTICIPANTS, NUDGE_COOLDOWN_MS, SPECIAL_VOTES } from '@/lib/room-shared';
import { MAX_NAME_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, ROOM_CODE_LENGTH } from '@/lib/join-form';
import { anonymiseVotes } from '@/lib/anonymous-votes';
import { withoutVoter } from '@/lib/forget-voter';
import { checkRateLimit, peekRateLimit, ACTION_LIMITS, IP_LIMITS, PASSWORD_FAILURE_LIMIT, PASSWORD_FAILURE_WINDOW_MS } from '@/lib/rate-limit';
import { parseTicketLine, parseTicketList, MAX_BACKLOG, type ParsedTicket, type Ticket } from '@/lib/tickets';

export const runtime = 'nodejs';

/**
 * Every room mutation goes through this route. Firestore rules deny client writes to
 * room documents, so host and co-host actions and vote privacy are enforced here.
 *
 * Data layout:
 *   rooms/{CODE}                 room state, readable by participants (voted = who has voted, votes = filled on
 *                                reveal, keyed by uid, or by a meaningless index in anonymous rooms)
 *   rooms/{CODE}/live/presence   uid → last heartbeat, written by clients; apart from the room so a heartbeat
 *                                doesn't resend the whole room to everyone
 *   rooms/{CODE}/votes/{uid}     the voter's own vote; readable only by that voter
 *   rooms/{CODE}/private/access  creator id, password hash, failed-attempt counter (server only)
 */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no look-alikes (0/O, 1/I)
const CODE_PATTERN = /^[A-Z0-9]{4,10}$/;
const ROOM_TTL_MS = 3 * 24 * 60 * 60 * 1000; // idle rooms expire and are deleted by /api/cron/delete-expired-rooms
// Backstop against guessing from many addresses; each client is stopped long before this
const ROOM_MAX_PASSWORD_FAILURES = 200;
const FIRESTORE_ALREADY_EXISTS = 6;
const MAX_BATCH = 500;

class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public retryAfterSec?: number) {
    super(message);
  }
}

type Body = Record<string, unknown>;
type Update = Record<string, FieldValue | object | string | number | boolean | null>;
type Role = 'voter' | 'spectator' | 'admin';

interface RoomDoc {
  roomCode: string;
  participants: Record<string, { name: string; isHost: boolean; isCoHost?: boolean; role: Role }>;
  voted?: Record<string, boolean>;
  votesRevealed: boolean;
  autoReveal?: boolean;
  isLocked?: boolean;
  hasPassword?: boolean;
  scaleType?: ScaleType;
  anonymousVoting?: boolean;
  timer?: { startTime: number | null; duration: number; isRunning: boolean };
  votes?: Record<string, { value: number | string }>;
  ticket?: Ticket | null;
  backlog?: Ticket[];
  ticketIndex?: number | null;
  roundRecorded?: boolean;
  roundStartedAt?: number;
  roundEndedAt?: number | null;
  nudgedAt?: number | null;
  nudgedBy?: string | null;
  roundHistory?: RoundResult[];
  closed?: boolean; // the last participant has left and the room is being deleted
}

interface RoundResult {
  ticket: Ticket | null;
  votes: Record<string, { value: number | string }>;
  voterNames?: Record<string, string>;
  finalEstimate: number | string | null;
  completedAt: number;
}

const MAX_HISTORY = 200;

interface AccessDoc extends Partial<StoredPassword> {
  creatorId?: string;
  banned?: string[];
  failures?: number;
  windowStart?: number;
}

const touch = () => ({ expiresAt: Timestamp.fromMillis(Date.now() + ROOM_TTL_MS) });

// ---------- request validation ----------

async function authenticate(req: NextRequest): Promise<string> {
  const header = req.headers.get('authorization');
  if (!header?.startsWith('Bearer ')) throw new ApiError(401, 'Sign-in required');
  const auth = adminAuth(); // a missing service account must surface as a 500, not a 401
  try {
    return (await auth.verifyIdToken(header.slice(7))).uid;
  } catch (err) {
    // Logged so deploys can tell a project mismatch from an expired token
    console.error('verifyIdToken failed:', (err as { code?: string }).code, (err as Error).message);
    throw new ApiError(401, 'Sign-in expired. Please reload the page.', 'invalid_token');
  }
}

function asObject(value: unknown, message: string): Body {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new ApiError(400, message);
  return value as Body;
}

function str(body: Body, key: string, max = 200): string {
  const v = body[key];
  if (typeof v !== 'string' || !v || v.length > max) throw new ApiError(400, `Invalid ${key}`);
  return v;
}

function cleanName(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!name || name.length > MAX_NAME_LENGTH) throw new ApiError(400, `Name must be 1–${MAX_NAME_LENGTH} characters`);
  return name;
}

function scaleOf(value: unknown): ScaleType {
  if (typeof value === 'string' && Object.hasOwn(ESTIMATION_SCALES, value)) return value as ScaleType;
  throw new ApiError(400, 'Invalid scale');
}

function roomRefFor(db: Firestore, body: Body) {
  const code = str(body, 'roomCode', 10).toUpperCase();
  if (!CODE_PATTERN.test(code)) throw new ApiError(400, 'Invalid room code');
  return db.collection('rooms').doc(code);
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost']);

/** The caller's IP, or null when it can't be told apart from other callers (no header, or loopback). */
function clientIp(req: NextRequest): string | null {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip')?.trim();
  return ip && !LOOPBACK.has(ip) ? ip : null;
}

/** Throws a 429 when this user (or, for the actions in IP_LIMITS, this IP) is acting too fast. */
function enforceRateLimit(req: NextRequest, uid: string, action: string) {
  const checks = [checkRateLimit(`u:${uid}:${action}`, ACTION_LIMITS[action] ?? ACTION_LIMITS.default)];
  // Without a real client IP every caller would share one bucket, so skip the IP cap rather than throttle everyone
  const ip = clientIp(req);
  if (ip && IP_LIMITS[action]) checks.push(checkRateLimit(`ip:${ip}:${action}`, IP_LIMITS[action]));
  const blocked = checks.find((c) => !c.allowed);
  if (blocked) {
    throw new ApiError(429, `Too many requests. Try again in ${blocked.retryAfterSec}s.`, 'too_many_requests', blocked.retryAfterSec);
  }
}

// ---------- room helpers ----------

function roomFrom(snap: DocumentSnapshot): RoomDoc {
  const room = snap.data() as RoomDoc | undefined;
  if (!room || room.closed) throw new ApiError(404, 'Room not found');
  return room;
}

async function loadRoom(tx: Transaction, ref: DocumentReference): Promise<RoomDoc> {
  return roomFrom(await tx.get(ref));
}

const presenceRef = (room: DocumentReference) => room.collection('live').doc('presence');

async function loadAway(tx: Transaction, ref: DocumentReference): Promise<Set<string>> {
  return getAwayIds((await tx.get(presenceRef(ref))).data());
}

function requireParticipant(room: RoomDoc, uid: string) {
  const me = room.participants?.[uid];
  if (!me) throw new ApiError(403, 'You are not in this room');
  return me;
}

function requireHost(room: RoomDoc, uid: string) {
  if (!requireParticipant(room, uid).isHost) throw new ApiError(403, 'Only the host can do that');
}

/** The host or a co-host. Changing roles needs `requireHost`. */
function requireRoomManager(room: RoomDoc, uid: string) {
  const me = requireParticipant(room, uid);
  if (!canRunRoom(me)) throw new ApiError(403, 'Only the host or a co-host can do that');
  return me;
}

function requireParticipantId(room: RoomDoc, id: unknown): string {
  if (typeof id !== 'string' || !Object.hasOwn(room.participants ?? {}, id)) throw new ApiError(404, 'Participant not found');
  return id;
}

/** Copies every private vote into the room doc, without voter ids in anonymous rooms. Reads must precede the caller's writes. */
async function revealVotes(tx: Transaction, ref: DocumentReference, room: RoomDoc) {
  const snap = await tx.get(ref.collection('votes'));
  const votes: Record<string, { value: number | string }> = {};
  snap.forEach((d) => {
    if (room.participants[d.id]) votes[d.id] = { value: d.data().value };
  });
  tx.update(ref, { votesRevealed: true, votes: room.anonymousVoting ? anonymiseVotes(votes) : votes, roundEndedAt: Date.now(), ...touch() });
}

/** Takes someone out of the room document: their name, and every vote that says it is theirs. */
function forgetParticipant(room: RoomDoc, uid: string): Update {
  const history = withoutVoter(room.roundHistory, uid);
  return {
    [`participants.${uid}`]: FieldValue.delete(),
    [`voted.${uid}`]: FieldValue.delete(),
    [`votes.${uid}`]: FieldValue.delete(), // revealed anonymous votes are keyed by index, so they stay
    ...(history ? { roundHistory: history } : {}),
  };
}

/** Call once they are out of the room, so they can't post any more. */
async function deleteMessagesFrom(db: Firestore, ref: DocumentReference, uid: string) {
  const theirs = ref.collection('messages').where('userId', '==', uid).select().limit(MAX_BATCH);
  let found: number;
  do {
    const snap = await theirs.get();
    found = snap.size;
    const batch = db.batch();
    snap.forEach((d) => batch.delete(d.ref));
    if (found > 0) await batch.commit();
  } while (found === MAX_BATCH);
}

async function clearAllVotes(tx: Transaction, ref: DocumentReference) {
  const snap = await tx.get(ref.collection('votes'));
  snap.forEach((d) => tx.delete(d.ref));
}

/** Firestore rejects undefined fields, so only copy the ones that are set. */
function toTicket(parsed: ParsedTicket, id: string = randomUUID()): Ticket {
  const ticket: Ticket = { id, title: parsed.title };
  if (parsed.url) ticket.url = parsed.url;
  if (parsed.key) ticket.key = parsed.key;
  if (parsed.source) ticket.source = parsed.source;
  return ticket;
}

/** Public fields that start a fresh round. Callers must also run clearAllVotes. */
const freshRound = () => ({ votesRevealed: false, votes: {}, voted: {}, roundRecorded: false, roundStartedAt: Date.now(), roundEndedAt: null, nudgedAt: null, nudgedBy: null });

/**
 * History update for the revealed round. With `estimate === undefined` it records the round
 * only if it hasn't been recorded yet (used when moving on); otherwise it sets the estimate,
 * updating the existing entry when the round was already recorded.
 */
function recordRound(room: RoomDoc, estimate?: number | string | null): Update {
  if (!FEATURES.finalEstimates || !room.votesRevealed) return {};
  const history = [...(room.roundHistory || [])];
  if (room.roundRecorded && history.length > 0) {
    if (estimate === undefined) return {};
    history[history.length - 1] = { ...history[history.length - 1], finalEstimate: estimate };
  } else {
    const votes = room.anonymousVoting ? anonymiseVotes(room.votes || {}) : room.votes || {};
    const entry: RoundResult = { ticket: room.ticket ?? null, votes, finalEstimate: estimate ?? null, completedAt: Date.now() };
    if (!room.anonymousVoting) {
      entry.voterNames = Object.fromEntries(
        Object.keys(votes).filter((id) => room.participants[id]).map((id) => [id, room.participants[id].name])
      );
    }
    history.push(entry);
  }
  return { roundHistory: history.slice(-MAX_HISTORY), roundRecorded: true };
}

/** The ticket after the current one: the next backlog item, or none at the end of the list. */
function nextTicket(room: RoomDoc): { ticket: Ticket | null; ticketIndex: number | null } {
  if (!FEATURES.backlog) return { ticket: null, ticketIndex: null };
  const backlog = room.backlog || [];
  const next = room.ticketIndex === null || room.ticketIndex === undefined ? 0 : room.ticketIndex + 1;
  return next < backlog.length ? { ticket: backlog[next], ticketIndex: next } : { ticket: null, ticketIndex: null };
}

function requireFeature(name: FeatureName) {
  if (!FEATURES[name]) throw new ApiError(404, 'This feature is turned off', 'feature_disabled');
}

function ticketText(body: Body, key: string, max: number): string {
  const v = body[key];
  if (typeof v !== 'string' || v.length > max) throw new ApiError(400, `Invalid ${key}`);
  return v;
}

// ---------- actions ----------

/** `client` identifies the caller for abuse limits: their IP, or their uid when there is no usable IP. */
type Handler = (db: Firestore, uid: string, body: Body, client: string) => Promise<Body>;

const handlers: Record<string, Handler> = {
  /** With a name, the creator joins as host in the same write. Without one (older open tabs), they join separately. */
  async create(db, uid, body) {
    const name = body.name === undefined ? null : cleanName(body.name);
    const scaleType = body.scaleType === undefined ? 'fibonacci' : scaleOf(body.scaleType);
    const flag = (k: string) => body[k] === true;
    const password = typeof body.password === 'string' ? body.password.trim() : '';
    if (password.length > PASSWORD_MAX_LENGTH) throw new ApiError(400, 'Password too long');
    if (password && password.length < PASSWORD_MIN_LENGTH) {
      throw new ApiError(400, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
    }

    const access: AccessDoc = { creatorId: uid, ...(password ? await hashPassword(password) : {}) };

    for (let attempt = 0; attempt < 8; attempt++) {
      const roomCode = Array.from({ length: ROOM_CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
      const ref = db.collection('rooms').doc(roomCode);
      const batch = db.batch();
      // create() fails if the code is taken, so codes can never collide
      batch.create(ref, {
        roomCode,
        participants: name ? { [uid]: { name, isHost: true, role: 'voter' } } : {},
        votes: {},
        voted: {},
        votesRevealed: false,
        autoReveal: flag('autoReveal'),
        anonymousVoting: flag('anonymousVoting'),
        showTooltips: flag('showTooltips'),
        confettiEnabled: false,
        isLocked: false,
        ticket: null,
        backlog: [],
        ticketIndex: null,
        roundRecorded: false,
        roundStartedAt: Date.now(),
        roundEndedAt: null,
        scaleType,
        createdAt: Timestamp.now(),
        timer: { startTime: null, duration: 0, isRunning: false },
        roundHistory: [],
        ...(password ? { hasPassword: true } : {}),
        ...touch(),
      });
      batch.set(ref.collection('private').doc('access'), access);
      if (name) batch.set(presenceRef(ref), { [uid]: Timestamp.now() });
      try {
        await batch.commit();
        return { roomCode };
      } catch (err) {
        if ((err as { code?: number }).code === FIRESTORE_ALREADY_EXISTS) continue;
        throw err;
      }
    }
    throw new ApiError(503, 'Could not allocate a room code. Please try again.');
  },

  /** What someone outside the room may know: that it exists, whether it needs a password or is locked, and whether they were removed from it. */
  async lookup(db, uid, body) {
    const ref = roomRefFor(db, body);
    const [snap, accessSnap] = await Promise.all([ref.get(), ref.collection('private').doc('access').get()]);
    const room = roomFrom(snap);
    const access = (accessSnap.data() || {}) as AccessDoc;
    return {
      hasPassword: !!room.hasPassword,
      isLocked: !!room.isLocked,
      joined: !!room.participants?.[uid],
      removed: !!access.banned?.includes(uid),
    };
  },

  async join(db, uid, body, client) {
    const ref = roomRefFor(db, body);
    const name = cleanName(body.name);
    const password = typeof body.password === 'string' ? body.password : '';
    const role: Role = body.spectator === true ? 'spectator' : 'voter';
    const accessRef = ref.collection('private').doc('access');

    const [roomSnap, accessSnap] = await Promise.all([ref.get(), accessRef.get()]);
    const room = roomFrom(roomSnap);
    const access = (accessSnap.data() || {}) as AccessDoc;

    if (!room.participants?.[uid]) {
      if (access.banned?.includes(uid)) {
        throw new ApiError(403, 'You were removed from this room.', 'removed');
      }
      // The creator's first join skips the lock and password checks
      const isCreatorFirstJoin = access.creatorId === uid && Object.keys(room.participants || {}).length === 0;
      if (room.isLocked && !isCreatorFirstJoin) {
        throw new ApiError(403, 'This room is locked and not accepting new participants.', 'room_locked');
      }
      if (access.passwordHash && !isCreatorFirstJoin) {
        await checkPassword(db, accessRef, password, `pw:${ref.id}:${client}`);
      }
    }

    await db.runTransaction(async (tx) => {
      const current = await loadRoom(tx, ref);
      if (current.participants?.[uid]) return; // already joined
      const count = Object.keys(current.participants || {}).length;
      const isEmpty = count === 0;
      if (current.isLocked && !(isEmpty && access.creatorId === uid)) {
        throw new ApiError(403, 'This room is locked and not accepting new participants.', 'room_locked');
      }
      if (count >= MAX_PARTICIPANTS) {
        throw new ApiError(403, `This room is full. Rooms are limited to ${MAX_PARTICIPANTS} people.`, 'room_full');
      }
      tx.update(ref, {
        [`participants.${uid}`]: { name, isHost: isEmpty, role },
        ...touch(),
      });
      tx.set(presenceRef(ref), { [uid]: Timestamp.now() }, { merge: true });
    });
    return { ok: true };
  },

  async leave(db, uid, body) {
    const ref = roomRefFor(db, body);
    const roomEmpty = await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      const me = room.participants?.[uid];
      if (!me) return false;

      const remaining = Object.keys(room.participants).filter((id) => id !== uid);
      if (remaining.length === 0) {
        // Closed in the transaction, so nobody can join a room that is about to go. If deleting it fails
        // part-way, it has already expired and the daily cleanup finishes the job.
        tx.update(ref, { closed: true, participants: {}, expiresAt: Timestamp.now() });
        return true;
      }

      const update: Update = { ...forgetParticipant(room, uid), ...touch() };
      if (me.isHost) {
        const pool = nextHostCandidates(room, uid, await loadAway(tx, ref));
        const next = pool[randomInt(pool.length)];
        update[`participants.${next}.isHost`] = true;
        update[`participants.${next}.isCoHost`] = FieldValue.delete();
      }
      tx.update(ref, update);
      tx.delete(ref.collection('votes').doc(uid));
      tx.set(presenceRef(ref), { [uid]: FieldValue.delete() }, { merge: true });
      return false;
    });
    if (roomEmpty) await db.recursiveDelete(ref);
    else await deleteMessagesFrom(db, ref, uid);
    return { ok: true };
  },

  async vote(db, uid, body) {
    const ref = roomRefFor(db, body);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      const me = requireParticipant(room, uid);
      if (me.role === 'spectator') throw new ApiError(403, 'Spectators cannot vote');
      if (room.votesRevealed) throw new ApiError(409, 'Votes are already revealed');
      const value = body.value;
      const allowed = ESTIMATION_SCALES[room.scaleType || 'fibonacci'].values;
      if (!allowed.some((v) => v === value)) throw new ApiError(400, 'Invalid vote for this scale');
      tx.set(ref.collection('votes').doc(uid), { value });
      // Changing a vote shows nobody anything new, so don't resend the room to everyone
      if (!room.voted?.[uid]) tx.update(ref, { [`voted.${uid}`]: true, ...touch() });
    });
    return { ok: true };
  },

  async reveal(db, uid, body) {
    const ref = roomRefFor(db, body);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      if (room.votesRevealed) return;
      await revealVotes(tx, ref, room);
    });
    return { ok: true };
  },

  /** Any participant may trigger it, but it only succeeds when every active voter has voted. */
  async autoReveal(db, uid, body) {
    const ref = roomRefFor(db, body);
    const revealed = await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireParticipant(room, uid);
      if (room.votesRevealed || !room.autoReveal) return false;
      const voters = getActiveVoterIds(room, await loadAway(tx, ref));
      if (voters.length === 0 || !voters.every((id) => room.voted?.[id])) return false;
      await revealVotes(tx, ref, room);
      return true;
    });
    return { ok: true, revealed };
  },

  async newRound(db, uid, body) {
    const ref = roomRefFor(db, body);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      await clearAllVotes(tx, ref);
      // Skip: keep an unestimated record of a revealed round, then move to the next ticket
      tx.update(ref, { ...recordRound(room), ...freshRound(), ...nextTicket(room), ...touch() });
    });
    return { ok: true };
  },

  async revote(db, uid, body) {
    const ref = roomRefFor(db, body);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      await clearAllVotes(tx, ref);
      tx.update(ref, { ...freshRound(), ...touch() });
    });
    return { ok: true };
  },

  async finalize(db, uid, body) {
    requireFeature('finalEstimates');
    const ref = roomRefFor(db, body);
    const estimate = body.finalEstimate;
    const advance = body.advance === true;
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      if (!room.votesRevealed) throw new ApiError(409, 'Reveal the votes before recording an estimate');
      const allowed = ESTIMATION_SCALES[room.scaleType || 'fibonacci'].values.filter((v) => !SPECIAL_VOTES.includes(v));
      if (estimate !== null && !allowed.some((v) => v === estimate)) throw new ApiError(400, 'Invalid estimate for this scale');
      if (advance) await clearAllVotes(tx, ref);
      tx.update(ref, {
        ...recordRound(room, estimate as number | string | null),
        ...(advance ? { ...freshRound(), ...nextTicket(room) } : {}),
        ...touch(),
      });
    });
    return { ok: true };
  },

  async setTicket(db, uid, body) {
    requireFeature('ticketEntry');
    const ref = roomRefFor(db, body);
    const parsed = parseTicketLine(ticketText(body, 'text', 1000));
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      const backlog = [...(room.backlog || [])];
      const index = room.ticketIndex ?? null;
      if (!parsed) {
        tx.update(ref, { ticket: null, ticketIndex: null, ...touch() });
        return;
      }
      if (index !== null && backlog[index]) {
        // Editing a backlog item keeps its id so its history still matches
        const ticket = toTicket(parsed, backlog[index].id);
        backlog[index] = ticket;
        tx.update(ref, { ticket, backlog, ...touch() });
      } else {
        tx.update(ref, { ticket: toTicket(parsed), ticketIndex: null, ...touch() });
      }
    });
    return { ok: true };
  },

  async setBacklog(db, uid, body) {
    requireFeature('backlog');
    const ref = roomRefFor(db, body);
    const mode = body.mode === 'replace' ? 'replace' : 'append';
    const added = parseTicketList(ticketText(body, 'text', 100_000)).map((t) => toTicket(t));
    if (added.length === 0) throw new ApiError(400, 'No tickets found');
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      const backlog = mode === 'replace' ? added : [...(room.backlog || []), ...added];
      if (backlog.length > MAX_BACKLOG) throw new ApiError(400, `The backlog is limited to ${MAX_BACKLOG} tickets`);
      const update: Update = { backlog, ...touch() };
      if (!room.ticket) {
        update.ticket = backlog[0];
        update.ticketIndex = 0;
      } else if (mode === 'replace') {
        update.ticketIndex = null; // the current ticket stays, detached from the old list
      }
      tx.update(ref, update);
    });
    return { ok: true };
  },

  async removeBacklogItem(db, uid, body) {
    requireFeature('backlog');
    const ref = roomRefFor(db, body);
    const id = str(body, 'ticketId', 100);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      const backlog = room.backlog || [];
      const removed = backlog.findIndex((t) => t.id === id);
      if (removed === -1) throw new ApiError(404, 'Ticket not found');
      const current = room.ticketIndex ?? null;
      const ticketIndex = current === null || current === removed ? null : current > removed ? current - 1 : current;
      tx.update(ref, { backlog: backlog.filter((t) => t.id !== id), ticketIndex, ...touch() });
    });
    return { ok: true };
  },

  async goToTicket(db, uid, body) {
    requireFeature('backlog');
    const ref = roomRefFor(db, body);
    const index = body.index;
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      const backlog = room.backlog || [];
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= backlog.length) {
        throw new ApiError(400, 'Invalid ticket');
      }
      if (index === room.ticketIndex) return;
      await clearAllVotes(tx, ref);
      tx.update(ref, { ...recordRound(room), ...freshRound(), ticket: backlog[index], ticketIndex: index, ...touch() });
    });
    return { ok: true };
  },

  async clearVote(db, uid, body) {
    const ref = roomRefFor(db, body);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      if (room.votesRevealed) throw new ApiError(409, 'Votes are already revealed');
      const target = requireParticipantId(room, body.targetId);
      tx.delete(ref.collection('votes').doc(target));
      tx.update(ref, { [`voted.${target}`]: FieldValue.delete(), ...touch() });
    });
    return { ok: true };
  },

  /** Asks everyone who still has to vote to do so. Their browsers react to `nudgedAt` changing. */
  async nudge(db, uid, body) {
    const ref = roomRefFor(db, body);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      if (room.votesRevealed) throw new ApiError(409, 'Votes are already revealed');
      const away = await loadAway(tx, ref);
      const now = Date.now();
      if (getNudgeTargets(room, uid, away).length === 0) throw new ApiError(409, 'Nobody is left to nudge');
      const wait = (room.nudgedAt ?? 0) + NUDGE_COOLDOWN_MS - now;
      if (wait > 0) {
        const seconds = Math.ceil(wait / 1000);
        throw new ApiError(429, `A nudge was just sent. Try again in ${seconds}s.`, 'nudge_cooldown', seconds);
      }
      tx.update(ref, { nudgedAt: now, nudgedBy: uid, ...touch() });
    });
    return { ok: true };
  },

  async kick(db, uid, body) {
    const ref = roomRefFor(db, body);
    const targetId = await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      const me = requireRoomManager(room, uid);
      const target = requireParticipantId(room, body.targetId);
      if (target === uid) throw new ApiError(400, 'Use Leave to remove yourself');
      if (!canRemove(me, room.participants[target])) throw new ApiError(403, 'Co-hosts cannot remove the host or another co-host');
      tx.update(ref, { ...forgetParticipant(room, target), ...touch() });
      tx.delete(ref.collection('votes').doc(target));
      tx.set(presenceRef(ref), { [target]: FieldValue.delete() }, { merge: true });
      // Removed participants can't simply rejoin (the list lives in the server-only access doc)
      tx.set(ref.collection('private').doc('access'), { banned: FieldValue.arrayUnion(target) }, { merge: true });
      return target;
    });
    await deleteMessagesFrom(db, ref, targetId);
    return { ok: true };
  },

  async makeHost(db, uid, body) {
    const ref = roomRefFor(db, body);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireHost(room, uid);
      const target = requireParticipantId(room, body.targetId);
      if (target === uid) return;
      tx.update(ref, {
        [`participants.${uid}.isHost`]: false,
        [`participants.${target}.isHost`]: true,
        [`participants.${target}.isCoHost`]: FieldValue.delete(),
        ...touch(),
      });
    });
    return { ok: true };
  },

  /** Takes the wanted state rather than toggling, so a repeated request is harmless. */
  async setCoHost(db, uid, body) {
    const ref = roomRefFor(db, body);
    const coHost = body.coHost;
    if (typeof coHost !== 'boolean') throw new ApiError(400, 'Invalid coHost');
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireHost(room, uid);
      const target = requireParticipantId(room, body.targetId);
      if (room.participants[target].isHost) throw new ApiError(400, 'The host cannot be a co-host');
      tx.update(ref, { [`participants.${target}.isCoHost`]: coHost ? true : FieldValue.delete(), ...touch() });
    });
    return { ok: true };
  },

  /** Switches to the role given by `spectator`, or to the other role if it is missing. */
  async toggleRole(db, uid, body) {
    const ref = roomRefFor(db, body);
    const { spectator } = body;
    if (spectator !== undefined && typeof spectator !== 'boolean') throw new ApiError(400, 'Invalid spectator');
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      const me = requireParticipant(room, uid);
      const becomingSpectator = spectator ?? me.role !== 'spectator';
      const update: Update = {
        [`participants.${uid}.role`]: becomingSpectator ? 'spectator' : 'voter',
        ...touch(),
      };
      if (becomingSpectator) {
        update[`voted.${uid}`] = FieldValue.delete();
        tx.delete(ref.collection('votes').doc(uid));
        // An anonymous vote stays in the results: they don't say whose it is, and removing it would show everyone
        if (room.votesRevealed && !room.anonymousVoting) update[`votes.${uid}`] = FieldValue.delete();
      }
      tx.update(ref, update);
    });
    return { ok: true };
  },

  async settings(db, uid, body) {
    const ref = roomRefFor(db, body);
    const patch = asObject(body.patch, 'Invalid patch');
    const allowed = ['autoReveal', 'anonymousVoting', 'showTooltips', 'confettiEnabled', 'isLocked'];
    const update: Record<string, boolean> = {};
    for (const key of allowed) {
      if (key in patch) {
        if (typeof patch[key] !== 'boolean') throw new ApiError(400, `Invalid ${key}`);
        update[key] = patch[key] as boolean;
      }
    }
    if (Object.keys(update).length === 0) throw new ApiError(400, 'No valid settings provided');
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      const wasAnonymous = !!room.anonymousVoting;
      if (wasAnonymous && update.anonymousVoting === false && (room.votesRevealed || Object.keys(room.voted || {}).length > 0)) {
        throw new ApiError(409, 'These votes were cast anonymously. Start a new round before turning this off.', 'anonymous_round');
      }
      const hideVoters = !wasAnonymous && update.anonymousVoting === true && room.votesRevealed;
      tx.update(ref, { ...update, ...(hideVoters ? { votes: anonymiseVotes(room.votes || {}) } : {}), ...touch() });
    });
    return { ok: true };
  },

  async changeScale(db, uid, body) {
    const ref = roomRefFor(db, body);
    const scaleType = scaleOf(body.scaleType);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      await clearAllVotes(tx, ref);
      tx.update(ref, { scaleType, ...freshRound(), ...touch() });
    });
    return { ok: true };
  },

  async timer(db, uid, body) {
    const ref = roomRefFor(db, body);
    const op = body.op;
    const minutes = Number(body.minutes);
    await db.runTransaction(async (tx) => {
      const room = await loadRoom(tx, ref);
      requireRoomManager(room, uid);
      if (op === 'start') {
        if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180) throw new ApiError(400, 'Minutes must be 1–180');
        tx.update(ref, { timer: { startTime: Date.now(), duration: Math.round(minutes) * 60, isRunning: true }, ...touch() });
      } else if (op === 'reset') {
        tx.update(ref, { timer: { startTime: null, duration: 0, isRunning: false }, ...touch() });
      } else if (op === 'add') {
        if (!Number.isFinite(minutes) || minutes < 1 || minutes > 60) throw new ApiError(400, 'Minutes must be 1–60');
        if (!room.timer?.isRunning) return;
        tx.update(ref, { 'timer.duration': room.timer.duration + Math.round(minutes) * 60, ...touch() });
      } else {
        throw new ApiError(400, 'Invalid timer operation');
      }
    });
    return { ok: true };
  },
};

/**
 * Verifies a room password and records failures. Failures are persisted outside the
 * throwing path, otherwise the transaction would roll the counter back.
 *
 * Failures count per client (`failureKey`, in memory only, as the privacy policy promises for
 * IP addresses) and, with a much higher limit, per room.
 */
async function checkPassword(db: Firestore, accessRef: DocumentReference, password: string, failureKey: string) {
  const client = peekRateLimit(failureKey, PASSWORD_FAILURE_LIMIT, Date.now(), PASSWORD_FAILURE_WINDOW_MS);
  if (!client.allowed) throw tooManyAttempts(client.retryAfterSec);

  const outcome = await db.runTransaction(async (tx) => {
    const access = ((await tx.get(accessRef)).data() || {}) as AccessDoc;
    if (!access.passwordHash) return 'ok';

    const now = Date.now();
    let failures = access.failures ?? 0;
    let windowStart = access.windowStart ?? now;
    if (now - windowStart > PASSWORD_FAILURE_WINDOW_MS) {
      failures = 0;
      windowStart = now;
    }
    if (failures >= ROOM_MAX_PASSWORD_FAILURES) return 'locked';
    if (!password) return 'required';

    if (await verifyPassword({ passwordHash: access.passwordHash, salt: access.salt }, password)) return 'ok';
    tx.update(accessRef, { failures: failures + 1, windowStart });
    return 'wrong';
  });

  if (outcome === 'locked') throw tooManyAttempts();
  if (outcome === 'required') throw new ApiError(401, 'This room requires a password', 'password_required');
  if (outcome === 'wrong') {
    checkRateLimit(failureKey, PASSWORD_FAILURE_LIMIT, Date.now(), PASSWORD_FAILURE_WINDOW_MS);
    throw new ApiError(401, 'Incorrect password', 'wrong_password');
  }
}

const tooManyAttempts = (retryAfterSec?: number) =>
  new ApiError(429, 'Too many incorrect attempts. Try again in a few minutes.', 'rate_limited', retryAfterSec);

export async function POST(req: NextRequest) {
  try {
    const uid = await authenticate(req);
    const body = asObject(await req.json().catch(() => null), 'Invalid request');
    const handler = typeof body.action === 'string' && Object.hasOwn(handlers, body.action) ? handlers[body.action] : null;
    if (!handler) throw new ApiError(400, 'Unknown action');
    enforceRateLimit(req, uid, body.action as string);
    return NextResponse.json(await handler(adminDb(), uid, body, clientIp(req) ?? uid));
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: err.retryAfterSec ? { 'Retry-After': String(err.retryAfterSec) } : undefined }
      );
    }
    console.error('room action error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
