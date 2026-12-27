// Helpers shared by the client and the /api/room route.

/** A participant with no heartbeat for this long is treated as gone. */
export const PRESENCE_TIMEOUT_MS = 120_000;
/** How often a joined client refreshes its own presence. */
export const HEARTBEAT_MS = 55_000; // under a minute, because background tabs only run timers once a minute

/** Everyone in a room is stored in one document, which is sent to all of them on every change. */
export const MAX_PARTICIPANTS = 100;

export const SPECIAL_VOTES: readonly (number | string)[] = ['?', '☕'];

/** Milliseconds for a Firestore Timestamp (client or admin), number, or null when unknown/pending. */
export function presenceMs(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return null;
}

/**
 * Who has gone quiet, from the room's presence document (uid → last heartbeat).
 * Anyone with no heartbeat, or one the server hasn't stamped yet, counts as here.
 */
export function getAwayIds(presence: Record<string, unknown> | undefined, now: number = Date.now()): Set<string> {
  return new Set(
    Object.keys(presence ?? {}).filter((id) => {
      const ms = presenceMs(presence?.[id]);
      return ms !== null && now - ms >= PRESENCE_TIMEOUT_MS;
    })
  );
}

/** Ids of active, non-spectator participants. */
export function getActiveVoterIds(
  room: { participants: Record<string, { role: string }> },
  away: ReadonlySet<string>
): string[] {
  return Object.entries(room.participants || {})
    .filter(([id, p]) => p.role !== 'spectator' && !away.has(id))
    .map(([id]) => id);
}

interface RoomRoles {
  isHost: boolean;
  isCoHost?: boolean;
}

/** The host and co-hosts can run the session; only the host can change roles. */
export function canRunRoom(participant: RoomRoles | undefined): boolean {
  return !!participant && (participant.isHost || !!participant.isCoHost);
}

/** The host can remove anyone else; a co-host only people without a role. */
export function canRemove(actor: RoomRoles | undefined, target: RoomRoles): boolean {
  if (!actor || target.isHost) return false;
  return actor.isHost || (!!actor.isCoHost && !target.isCoHost);
}

/** Who may become host when `leavingId` leaves: the first of these groups with anyone in it. */
export function nextHostCandidates(
  room: { participants: Record<string, RoomRoles> },
  leavingId: string,
  away: ReadonlySet<string>
): string[] {
  const everyone = Object.keys(room.participants).filter((id) => id !== leavingId);
  const active = everyone.filter((id) => !away.has(id));
  const coHosts = (ids: string[]) => ids.filter((id) => room.participants[id].isCoHost);
  return [coHosts(active), active, coHosts(everyone), everyone].find((group) => group.length > 0) ?? [];
}

/** Nobody can nudge again until this long after the last one. */
export const NUDGE_COOLDOWN_MS = 15_000;

/** Active voters, other than whoever is doing the nudging, who still have to vote. */
export function getNudgeTargets(
  room: Parameters<typeof getActiveVoterIds>[0] & { voted?: Record<string, boolean> },
  senderId: string,
  away: ReadonlySet<string>
): string[] {
  return getActiveVoterIds(room, away).filter((id) => id !== senderId && !room.voted?.[id]);
}

/** The room with this user in the given role, for showing a role change before the server confirms it. */
export function withOwnRole<P extends { role: string }, T extends { participants: Record<string, P> }>(
  room: T,
  userId: string,
  role: P['role']
): T {
  const me = room.participants[userId];
  if (!me || me.role === role) return room;
  return { ...room, participants: { ...room.participants, [userId]: { ...me, role } } };
}

/** The room with this user marked as having voted, for showing a pick before the server confirms it. */
export function withOwnVote<T extends { votesRevealed: boolean; voted?: Record<string, boolean> }>(room: T, userId: string): T {
  // Once revealed, only saved votes count
  if (room.votesRevealed || room.voted?.[userId]) return room;
  return { ...room, voted: { ...room.voted, [userId]: true } };
}
