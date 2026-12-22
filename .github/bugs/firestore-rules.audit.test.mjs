// Throwaway security-audit tests for firestore.rules. Emulator only; no extra packages needed.
//
//   npx firebase emulators:exec --only firestore --project demo-audit \
//     "node --test .github/bugs/firestore-rules.audit.test.mjs"
//
// Every test asserts the SECURE behaviour. Tests tagged [F-xx] are expected to FAIL until that
// finding in security-audit.md is fixed. Tests tagged [guard] should pass today.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';

const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(HOST)) throw new Error('Refusing to run: not a local emulator');
const PROJECT = 'demo-audit'; // demo- projects can never reach a real Firebase project
const NAME = `projects/${PROJECT}/databases/(default)/documents`;
const BASE = `http://${HOST}/v1/${NAME}`;
const ROOM = 'AUDIT2';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
/** Unsigned token, accepted by the emulator only. null = signed out, 'owner' = bypass rules (seeding). */
function headers(uid) {
  const h = { 'Content-Type': 'application/json' };
  if (uid === 'owner') h.Authorization = 'Bearer owner';
  else if (uid) {
    const now = Math.floor(Date.now() / 1000);
    h.Authorization = `Bearer ${b64({ alg: 'none', type: 'JWT' })}.${b64({
      iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, iat: now, exp: now + 3600, auth_time: now,
      sub: uid, user_id: uid, firebase: { sign_in_provider: 'anonymous', identities: {} },
    })}.`;
  }
  return h;
}
const val = (v) =>
  typeof v === 'string' ? { stringValue: v }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? { integerValue: String(v) }
  : v instanceof Date ? { timestampValue: v.toISOString() }
  : { mapValue: { fields: fields(v) } };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));

const get = async (uid, path) => (await fetch(`${BASE}/${path}`, { headers: headers(uid) })).status;
const commit = async (uid, writes) =>
  (await fetch(`${BASE}:commit`, { method: 'POST', headers: headers(uid), body: JSON.stringify({ writes }) })).status;
const set = (uid, path, data) => commit(uid, [{ update: { name: `${NAME}/${path}`, fields: fields(data) } }]);
const create = (uid, path, data) =>
  commit(uid, [{ update: { name: `${NAME}/${path}`, fields: fields(data) }, currentDocument: { exists: false } }]);
const patch = (uid, path, data, mask) =>
  commit(uid, [{ update: { name: `${NAME}/${path}`, fields: fields(data) }, updateMask: { fieldPaths: mask }, currentDocument: { exists: true } }]);
const del = (uid, path) => commit(uid, [{ delete: `${NAME}/${path}` }]);
const heartbeat = (uid, target = uid) =>
  commit(uid, [{
    update: { name: `${NAME}/rooms/${ROOM}`, fields: {} }, updateMask: { fieldPaths: [] },
    updateTransforms: [{ fieldPath: `presence.${target}`, setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: true },
  }]);
const list = async (uid, parent, collectionId, limit) =>
  (await fetch(`${BASE}${parent ? `/${parent}` : ''}:runQuery`, {
    method: 'POST', headers: headers(uid),
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], ...(limit ? { limit } : {}) } }),
  })).status;
const msg = (uid, over = {}) => ({ userId: uid, name: uid === 'host' ? 'Hosty' : 'Guesty', text: 'hi', timestamp: Date.now(), ...over });
let n = 0;
const msgPath = () => `rooms/${ROOM}/messages/m${Date.now()}${n++}`;

const OK = 200;
const DENIED = 403;

before(async () => {
  const old = new Date(Date.now() - 60_000);
  const seeded = await set('owner', `rooms/${ROOM}`, {
    roomCode: ROOM, hasPassword: true, isLocked: true, votesRevealed: true, anonymousVoting: true,
    participants: {
      host: { name: 'Hosty', isHost: true, role: 'voter' },
      guest: { name: 'Guesty', isHost: false, role: 'voter' },
    },
    votes: { host: { value: 5 }, guest: { value: 8 } },
    presence: { host: old, guest: old },
  });
  assert.equal(seeded, OK, 'could not seed the emulator');
  await set('owner', `rooms/${ROOM}/votes/guest`, { value: 8 });
  await set('owner', `rooms/${ROOM}/private/access`, { creatorId: 'host', passwordHash: 'x' });
});

// ---- room document ----
test('[F-01] signed-out client cannot read a password-protected, locked room', async () => {
  assert.equal(await get(null, `rooms/${ROOM}`), DENIED);
});
test('[F-01] signed-in non-participant (or removed user) cannot read the room', async () => {
  assert.equal(await get('outsider', `rooms/${ROOM}`), DENIED);
});
test('[guard] participants and the host can read the room', async () => {
  assert.equal(await get('guest', `rooms/${ROOM}`), OK);
  assert.equal(await get('host', `rooms/${ROOM}`), OK);
});
test('[guard] nobody can list rooms', async () => {
  for (const u of [null, 'outsider', 'guest', 'host']) assert.equal(await list(u, '', 'rooms', 1), DENIED, String(u));
});
test('[guard] nobody can create or delete rooms, or edit anything but presence', async () => {
  for (const u of [null, 'outsider', 'guest', 'host']) {
    assert.equal(await create(u, 'rooms/NEWONE', { roomCode: 'NEWONE' }), DENIED, `create ${u}`);
    assert.equal(await del(u, `rooms/${ROOM}`), DENIED, `delete ${u}`);
    assert.equal(await patch(u, `rooms/${ROOM}`, { isLocked: false }, ['isLocked']), DENIED, `edit ${u}`);
    assert.equal(
      await patch(u, `rooms/${ROOM}`, { participants: { guest: { isHost: true } } }, ['participants.guest.isHost']),
      DENIED, `self-promote ${u}`);
  }
});
test('[guard] a heartbeat works for yourself only', async () => {
  assert.equal(await heartbeat('guest'), OK);
  assert.equal(await heartbeat('guest', 'host'), DENIED);
  assert.equal(await heartbeat('outsider'), DENIED);
});
test('[F-07] back-to-back heartbeats are refused', async () => {
  await heartbeat('host');
  assert.equal(await heartbeat('host'), DENIED);
});

// ---- private and votes ----
test('[guard] private/access is server-only', async () => {
  for (const u of [null, 'outsider', 'guest', 'host']) {
    assert.equal(await get(u, `rooms/${ROOM}/private/access`), DENIED);
    assert.equal(await set(u, `rooms/${ROOM}/private/access`, { creatorId: 'guest' }), DENIED);
  }
});
test('[guard] a vote is readable by its owner only and never client-writable', async () => {
  assert.equal(await get('guest', `rooms/${ROOM}/votes/guest`), OK);
  for (const u of [null, 'outsider', 'host']) assert.equal(await get(u, `rooms/${ROOM}/votes/guest`), DENIED);
  assert.equal(await list('host', `rooms/${ROOM}`, 'votes', 1), DENIED);
  assert.equal(await set('guest', `rooms/${ROOM}/votes/guest`, { value: 1 }), DENIED);
});

// ---- chat ----
test('[guard] chat is participants-only and authored as yourself', async () => {
  assert.equal(await create('guest', msgPath(), msg('guest')), OK);
  assert.equal(await create('guest', msgPath(), msg('host')), DENIED);
  assert.equal(await create('guest', msgPath(), msg('guest', { text: 'x'.repeat(501) })), DENIED);
  assert.equal(await create('guest', msgPath(), msg('guest', { extra: 'field' })), DENIED);
  for (const u of [null, 'outsider']) {
    assert.equal(await create(u, msgPath(), msg(u ?? 'x')), DENIED);
    assert.equal(await list(u, `rooms/${ROOM}`, 'messages', 10), DENIED);
  }
});
test('[F-06] a guest cannot post under the host\'s display name', async () => {
  assert.equal(await create('guest', msgPath(), msg('guest', { name: 'Hosty' })), DENIED);
});
test('[F-06] a message cannot be back-dated to jam the first-100 window', async () => {
  assert.equal(await create('guest', msgPath(), msg('guest', { timestamp: 0 })), DENIED);
});
test('[F-07] chat cannot be read without a limit', async () => {
  assert.equal(await list('guest', `rooms/${ROOM}`, 'messages'), DENIED);
});

// ---- everything else ----
test('[F-02] nobody can write to /analytics from a client', async () => {
  assert.equal(await create(null, `analytics/a${Date.now()}`, { junk: 'x'.repeat(1000) }), DENIED);
  assert.equal(await create('outsider', `analytics/b${Date.now()}`, { junk: 'x' }), DENIED);
});
test('[guard] unknown collections are denied', async () => {
  assert.equal(await get('host', 'anything/x'), DENIED);
  assert.equal(await set('host', 'anything/x', { a: 1 }), DENIED);
});
