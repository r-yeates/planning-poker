import { test, expect, startRoom, vote, reveal, setSetting, me, identityOf, outsider, roomApi, firestoreGet, participant } from './support/fixtures';

/**
 * Server-side rules, exercised directly against /api/room and the Firestore emulator
 * with real participants' tokens — the checks a modified client could try to bypass.
 */
test.describe('API authorization', () => {
  test('rejects requests without a valid token', async ({ request }) => {
    expect((await roomApi(request, null, 'create')).status).toBe(401);
    expect((await roomApi(request, { uid: 'x', token: 'not-a-token' }, 'create')).status).toBe(401);
  });

  test('rejects unknown actions and malformed input', async ({ newPlayer, request }) => {
    const { code, host } = await startRoom(newPlayer);
    const me = await identityOf(host);
    expect((await roomApi(request, me, 'dropTables', { roomCode: code })).status).toBe(400);
    expect((await roomApi(request, me, 'vote', { roomCode: 'not a code!', value: 5 })).status).toBe(400);
    expect((await roomApi(request, me, 'vote', { roomCode: code, value: 7 })).body.error).toBe('Invalid vote for this scale');
    expect((await roomApi(request, me, 'timer', { roomCode: code, op: 'start', minutes: 999 })).status).toBe(400);
    expect((await roomApi(request, me, 'join', { roomCode: code, name: 'x'.repeat(41) })).status).toBe(400);
  });

  test('built-in property names and bodies that are not objects are refused', async ({ newPlayer, request }) => {
    const { code, host } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    expect((await roomApi(request, hostId, 'changeScale', { roomCode: code, scaleType: 'toString' })).status).toBe(400);
    expect((await roomApi(request, hostId, 'makeHost', { roomCode: code, targetId: 'constructor' })).status).toBe(404);
    expect((await roomApi(request, hostId, 'settings', { roomCode: code, patch: 'autoReveal' })).status).toBe(400);
    for (const data of ['not json', 'null', '[]']) {
      const headers = { Authorization: `Bearer ${hostId.token}`, 'Content-Type': 'application/json' };
      expect((await request.post('/api/room', { headers, data: Buffer.from(data) })).status(), data).toBe(400);
    }
  });

  test('host and co-host actions are refused for guests', async ({ newPlayer, request }) => {
    const { code, guest } = await startRoom(newPlayer);
    const guestId = await identityOf(guest);
    for (const [action, payload] of [
      ['reveal', {}],
      ['nudge', {}],
      ['newRound', {}],
      ['settings', { patch: { isLocked: true } }],
      ['changeScale', { scaleType: 't-shirt' }],
      ['timer', { op: 'start', minutes: 5 }],
    ] as const) {
      const res = await roomApi(request, guestId, action, { roomCode: code, ...payload });
      expect(res.status, action).toBe(403);
      expect(res.body.error, action).toBe('Only the host or a co-host can do that');
    }
  });

  test('a co-host can run the session but not change roles or remove the host or another co-host', async ({ newPlayer, request }) => {
    const { code, host, guests } = await startRoom(newPlayer, ['Ana', 'Bo', 'Cy']);
    const [hostId, ana, bo, cy] = await Promise.all([host, ...guests].map(identityOf));
    const as = async (who: typeof hostId, action: string, payload: Record<string, unknown> = {}) =>
      (await roomApi(request, who, action, { roomCode: code, ...payload })).status;

    expect(await as(hostId, 'setCoHost', { targetId: ana.uid, coHost: true })).toBe(200);
    expect(await as(hostId, 'setCoHost', { targetId: ana.uid, coHost: true }), 'repeating it is harmless').toBe(200);
    expect(await as(hostId, 'setCoHost', { targetId: bo.uid, coHost: true })).toBe(200);

    expect(await as(ana, 'reveal')).toBe(200);
    expect(await as(ana, 'newRound')).toBe(200);
    expect(await as(ana, 'settings', { patch: { autoReveal: true } })).toBe(200);

    expect(await as(ana, 'kick', { targetId: hostId.uid }), 'remove the host').toBe(403);
    expect(await as(ana, 'kick', { targetId: bo.uid }), 'remove a co-host').toBe(403);
    expect(await as(ana, 'makeHost', { targetId: ana.uid })).toBe(403);
    expect(await as(ana, 'setCoHost', { targetId: cy.uid, coHost: true })).toBe(403);
    expect(await as(ana, 'setCoHost', { targetId: bo.uid, coHost: false })).toBe(403);
    expect(await as(ana, 'kick', { targetId: cy.uid }), 'remove a guest').toBe(200);

    expect(await as(hostId, 'setCoHost', { targetId: ana.uid, coHost: false })).toBe(200);
    expect(await as(ana, 'reveal'), 'after losing the role').toBe(403);
    expect(await as(hostId, 'kick', { targetId: bo.uid }), 'the host removes a co-host').toBe(200);
  });

  test('setCoHost needs a boolean and a participant other than the host', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    const guestId = await identityOf(guest);
    const setCoHost = async (payload: Record<string, unknown>) =>
      (await roomApi(request, hostId, 'setCoHost', { roomCode: code, ...payload })).status;
    expect(await setCoHost({ targetId: guestId.uid })).toBe(400);
    expect(await setCoHost({ targetId: guestId.uid, coHost: 'yes' })).toBe(400);
    expect(await setCoHost({ targetId: hostId.uid, coHost: true })).toBe(400);
    expect(await setCoHost({ targetId: 'nobody', coHost: true })).toBe(404);
  });

  test('a co-host who is made host is no longer a co-host, and the old host is neither', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    const guestId = await identityOf(guest);
    await roomApi(request, hostId, 'setCoHost', { roomCode: code, targetId: guestId.uid, coHost: true });
    expect((await roomApi(request, hostId, 'makeHost', { roomCode: code, targetId: guestId.uid })).status).toBe(200);
    expect((await roomApi(request, hostId, 'reveal', { roomCode: code })).status).toBe(403);
    await expect(me(guest).getByText('Host', { exact: true })).toBeVisible();
    await expect(me(guest).getByText('Co-host', { exact: true })).toHaveCount(0);
  });

  test('a nudge needs someone to nudge and has a cooldown that a new round clears', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    const guestId = await identityOf(guest);
    const nudge = async () => (await roomApi(request, hostId, 'nudge', { roomCode: code })).status;

    expect(await nudge()).toBe(200);
    expect(await nudge()).toBe(429);
    await roomApi(request, hostId, 'newRound', { roomCode: code });
    expect(await nudge()).toBe(200);

    await roomApi(request, guestId, 'vote', { roomCode: code, value: 5 });
    expect(await nudge()).toBe(409); // only the host is left
  });

  test('a guest cannot kick the host or give themselves a role', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    const guestId = await identityOf(guest);
    expect((await roomApi(request, guestId, 'kick', { roomCode: code, targetId: hostId.uid })).status).toBe(403);
    expect((await roomApi(request, guestId, 'makeHost', { roomCode: code, targetId: guestId.uid })).status).toBe(403);
    expect((await roomApi(request, guestId, 'setCoHost', { roomCode: code, targetId: guestId.uid, coHost: true })).status).toBe(403);
    await expect(participant(guest, 'Hosty')).toContainText('Host');
  });

  test('non-participants cannot act on a room', async ({ newPlayer, request }) => {
    const { code } = await startRoom(newPlayer);
    const outsiderId = await outsider(newPlayer);
    const res = await roomApi(request, outsiderId, 'vote', { roomCode: code, value: 5 });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('You are not in this room');
  });

  test('spectators cannot vote, and nobody can vote after the reveal', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    const guestId = await identityOf(guest);

    await guest.getByRole('button', { name: 'Voting', exact: true }).click();
    await expect(participant(host, 'Guesty')).toContainText('Spectator');
    expect((await roomApi(request, guestId, 'vote', { roomCode: code, value: 5 })).body.error).toBe('Spectators cannot vote');

    await vote(host, 3);
    expect((await roomApi(request, hostId, 'reveal', { roomCode: code })).status).toBe(200);
    expect((await roomApi(request, hostId, 'vote', { roomCode: code, value: 5 })).status).toBe(409);
  });

  test('a password-protected room refuses joins without the password and locks out only whoever is guessing', async ({ newPlayer, request }) => {
    const { code } = await startRoom(newPlayer, [], { password: 'hunter2' });
    const id = await outsider(newPlayer);

    expect((await roomApi(request, id, 'join', { roomCode: code, name: 'Eve' })).body.code).toBe('password_required');
    // 10 failures per 10 minutes, then the guesser is refused even with the right password
    for (let i = 0; i < 10; i++) {
      expect((await roomApi(request, id, 'join', { roomCode: code, name: 'Eve', password: `guess${i}` })).body.code).toBe('wrong_password');
    }
    const locked = await roomApi(request, id, 'join', { roomCode: code, name: 'Eve', password: 'hunter2' });
    expect(locked.status).toBe(429);
    expect(locked.body.code).toBe('rate_limited');

    // Everyone else can still get in (without a client IP, as here, clients are told apart by uid)
    const teammate = await outsider(newPlayer);
    expect((await roomApi(request, teammate, 'join', { roomCode: code, name: 'Ada', password: 'hunter2' })).status).toBe(200);
  });

  test('a new room needs a password of at least 6 characters, if it has one', async ({ newPlayer, request }) => {
    const id = await outsider(newPlayer);
    expect((await roomApi(request, id, 'create', { name: 'x'.repeat(41) })).status).toBe(400);
    expect((await roomApi(request, id, 'create', { password: '12345' })).status).toBe(400);
    expect((await roomApi(request, id, 'create', { password: '123456' })).status).toBe(200);
  });
});

test.describe('vote privacy (Firestore rules)', () => {
  test('a voter can read their own vote but not anyone else’s', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    const guestId = await identityOf(guest);
    await vote(host, 13);

    expect(await firestoreGet(request, hostId, `rooms/${code}/votes/${hostId.uid}`)).toBe(200);
    expect(await firestoreGet(request, guestId, `rooms/${code}/votes/${hostId.uid}`)).toBe(403);
  });

  test('nobody can read the private access document', async ({ newPlayer, request }) => {
    const { code, host } = await startRoom(newPlayer, [], { password: 'hunter2' });
    expect(await firestoreGet(request, await identityOf(host), `rooms/${code}/private/access`)).toBe(403);
  });

  test('the public room document has no vote values before the reveal', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    await vote(guest, 21);
    const url = `http://127.0.0.1:8080/v1/projects/demo-sprintro/databases/(default)/documents/rooms/${code}`;
    const res = await request.get(url, { headers: { Authorization: `Bearer ${(await identityOf(host)).token}` } });
    const doc = JSON.stringify(await res.json());
    expect(doc).toContain('voted');
    expect(doc).not.toContain('"21"');
    expect(doc).not.toContain('"integerValue":"21"');
  });
});

test.describe('room access', () => {
  test('only participants can read the room, and removal ends access', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer, ['Guesty'], { password: 'hunter2' });
    const hostId = await identityOf(host);
    const guestId = await identityOf(guest);
    const outsiderId = await outsider(newPlayer);
    expect(await firestoreGet(request, guestId, `rooms/${code}`)).toBe(200);
    expect(await firestoreGet(request, outsiderId, `rooms/${code}`)).toBe(403);

    expect((await roomApi(request, hostId, 'kick', { roomCode: code, targetId: guestId.uid })).status).toBe(200);
    expect(await firestoreGet(request, guestId, `rooms/${code}`)).toBe(403);
    await expect(guest.getByRole('heading', { name: 'You were removed' })).toBeVisible();
  });

  test('lookup tells outsiders only that the room exists, and whether it is locked or needs a password', async ({ newPlayer, request }) => {
    const { code, host } = await startRoom(newPlayer, [], { password: 'hunter2' });
    const outsiderId = await outsider(newPlayer);
    expect((await roomApi(request, outsiderId, 'lookup', { roomCode: code })).body).toEqual({ hasPassword: true, isLocked: false, joined: false, removed: false });
    expect((await roomApi(request, await identityOf(host), 'lookup', { roomCode: code })).body).toEqual({ hasPassword: true, isLocked: false, joined: true, removed: false });
    expect((await roomApi(request, outsiderId, 'lookup', { roomCode: 'ZZZZZZ' })).status).toBe(404);
  });

  test('clients cannot write to collections the app does not use', async ({ request }) => {
    const url = 'http://127.0.0.1:8080/v1/projects/demo-sprintro/databases/(default)/documents/analytics';
    expect((await request.post(url, { data: { fields: { junk: { stringValue: 'x' } } } })).status()).toBe(403);
  });
});

test.describe('presence (Firestore rules)', () => {
  const DOCUMENTS = 'projects/demo-sprintro/databases/(default)/documents';

  test('participants can write only their own heartbeat, stamped by the server', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    const guestId = await identityOf(guest);
    const outsiderId = await outsider(newPlayer);
    /** Without a time, the server stamps it. */
    const beat = async (as: typeof hostId, uid: string, time?: string) => {
      const response = await request.post(`http://127.0.0.1:8080/v1/${DOCUMENTS}:commit`, {
        headers: { Authorization: `Bearer ${as.token}` },
        data: {
          writes: [{
            update: { name: `${DOCUMENTS}/rooms/${code}/live/presence`, fields: time ? { [uid]: { timestampValue: time } } : {} },
            updateMask: { fieldPaths: time ? [`\`${uid}\``] : [] },
            updateTransforms: time ? [] : [{ fieldPath: `\`${uid}\``, setToServerValue: 'REQUEST_TIME' }],
          }],
        },
      });
      return response.status();
    };

    expect(await beat(guestId, guestId.uid), 'moments after joining').toBe(403);
    const lastBeat = await request.patch(`http://127.0.0.1:8080/v1/${DOCUMENTS}/rooms/${code}/live/presence?updateMask.fieldPaths=%60${guestId.uid}%60`, {
      headers: { Authorization: 'Bearer owner' }, // bypasses the rules
      data: { fields: { [guestId.uid]: { timestampValue: new Date(Date.now() - 30_000).toISOString() } } },
    });
    expect(lastBeat.ok()).toBe(true);
    expect(await beat(guestId, guestId.uid)).toBe(200);
    expect(await beat(guestId, hostId.uid), 'someone else').toBe(403);
    expect(await beat(guestId, guestId.uid, '2099-01-01T00:00:00Z'), 'a made-up time').toBe(403);
    expect(await beat(outsiderId, outsiderId.uid), 'not in the room').toBe(403);
    expect(await firestoreGet(request, guestId, `rooms/${code}/live/presence`)).toBe(200);
    expect(await firestoreGet(request, outsiderId, `rooms/${code}/live/presence`)).toBe(403);
  });

  test('someone whose heartbeat stops is shown as away and does not hold up the round', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const { uid } = await identityOf(guest);
    await guest.close();
    await expect(host.getByText('0 of 2 voted')).toBeVisible();

    const old = new Date(Date.now() - 10 * 60_000).toISOString();
    const response = await request.patch(`http://127.0.0.1:8080/v1/${DOCUMENTS}/rooms/${code}/live/presence?updateMask.fieldPaths=%60${uid}%60`, {
      headers: { Authorization: 'Bearer owner' }, // bypasses the rules
      data: { fields: { [uid]: { timestampValue: old } } },
    });
    expect(response.ok()).toBe(true);
    await host.reload(); // presence is only fetched with each heartbeat, and the first is sent on load
    await expect(host.getByText('0 of 1 voted')).toBeVisible();
  });
});

test.describe('leaving', () => {
  const ADMIN = { Authorization: 'Bearer owner' }; // bypasses the rules
  const roomUrl = (code: string) => `http://127.0.0.1:8080/v1/projects/demo-sprintro/databases/(default)/documents/rooms/${code}`;

  for (const how of ['leaving', 'being removed'] as const) {
    test(`${how} deletes that person’s name, revealed vote and chat messages, and nobody else’s`, async ({ newPlayer, request }) => {
      const { code, host, guest } = await startRoom(newPlayer);
      const hostId = await identityOf(host);
      const guestId = await identityOf(guest);
      await vote(guest, 5);
      await vote(host, 8);
      await reveal(host);
      for (const [uid, name] of [[guestId.uid, 'Guesty'], [hostId.uid, 'Hosty']]) {
        const response = await request.post(`${roomUrl(code)}/messages`, {
          headers: ADMIN,
          data: { fields: { userId: { stringValue: uid }, name: { stringValue: name }, text: { stringValue: 'hi' }, timestamp: { integerValue: String(Date.now()) } } },
        });
        expect(response.ok()).toBe(true);
      }

      const done = how === 'leaving'
        ? await roomApi(request, guestId, 'leave', { roomCode: code })
        : await roomApi(request, hostId, 'kick', { roomCode: code, targetId: guestId.uid });
      expect(done.status).toBe(200);

      const room = JSON.stringify((await (await request.get(roomUrl(code), { headers: ADMIN })).json()).fields);
      expect(room).not.toContain(guestId.uid);
      expect(room).not.toContain('Guesty');
      expect(room).toContain('Hosty');
      const messages = JSON.stringify(await (await request.get(`${roomUrl(code)}/messages`, { headers: ADMIN })).json());
      expect(messages).not.toContain('Guesty');
      expect(messages).toContain('Hosty');
    });
  }

  test('someone joining as the last person leaves never ends up in a deleted room', async ({ newPlayer, request }) => {
    const ownerId = await outsider(newPlayer);
    const joinerId = await outsider(newPlayer);
    for (let i = 0; i < 4; i++) {
      const { body } = await roomApi(request, ownerId, 'create', { name: 'Owner' });
      const [left, joined] = await Promise.all([
        roomApi(request, ownerId, 'leave', { roomCode: body.roomCode }),
        roomApi(request, joinerId, 'join', { roomCode: body.roomCode, name: 'Joiner' }),
      ]);
      expect(left.status).toBe(200);
      expect([200, 404]).toContain(joined.status);
      const lookup = await roomApi(request, joinerId, 'lookup', { roomCode: body.roomCode });
      expect(lookup.status, `join gave ${joined.status}`).toBe(joined.status);
    }
  });

  test('a full room turns people away', async ({ newPlayer, request }) => {
    const { code } = await startRoom(newPlayer, []);
    const ids = Array.from({ length: 99 }, (_, i) => `filler${i}`);
    const filler = { mapValue: { fields: { name: { stringValue: 'Filler' }, isHost: { booleanValue: false }, role: { stringValue: 'voter' } } } };
    const documents = 'projects/demo-sprintro/databases/(default)/documents';
    const filled = await request.post(`http://127.0.0.1:8080/v1/${documents}:commit`, {
      headers: ADMIN,
      data: {
        writes: [{
          update: {
            name: `${documents}/rooms/${code}`,
            fields: { participants: { mapValue: { fields: Object.fromEntries(ids.map((id) => [id, filler])) } } },
          },
          updateMask: { fieldPaths: ids.map((id) => `participants.${id}`) },
        }],
      },
    });
    expect(filled.ok()).toBe(true);
    const refused = await roomApi(request, await outsider(newPlayer), 'join', { roomCode: code, name: 'Late' });
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('room_full');
  });
});

test.describe('chat (Firestore rules)', () => {
  test('a message must carry the sender’s own name and roughly the current time', async ({ newPlayer, request }) => {
    const { code, guest } = await startRoom(newPlayer);
    const { uid, token } = await identityOf(guest);
    const url = `http://127.0.0.1:8080/v1/projects/demo-sprintro/databases/(default)/documents/rooms/${code}/messages`;
    const post = async (name: string, offsetMs: number) => {
      const fields = {
        userId: { stringValue: uid },
        name: { stringValue: name },
        text: { stringValue: 'hi' },
        timestamp: { integerValue: String(Date.now() + offsetMs) },
      };
      return (await request.post(url, { headers: { Authorization: `Bearer ${token}` }, data: { fields } })).status();
    };
    expect(await post('Guesty', 0)).toBe(200);
    expect(await post('Guesty', 2 * 60_000), 'a clock slightly out').toBe(200);
    expect(await post('Hosty', 0), 'someone else’s name').toBe(403);
    expect(await post('Guesty', 60 * 60_000), 'future').toBe(403);
    expect(await post('Guesty', -60 * 60_000), 'past').toBe(403);
  });
});

test.describe('anonymous voting', () => {
  test('a reveal does not say who cast which vote, and cannot be undone by the setting', async ({ newPlayer, request }) => {
    const { code, host, guest } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    const guestId = await identityOf(guest);
    const setAnonymous = (on: boolean) => roomApi(request, hostId, 'settings', { roomCode: code, patch: { anonymousVoting: on } });
    const publishedVotes = async () => {
      const url = `http://127.0.0.1:8080/v1/projects/demo-sprintro/databases/(default)/documents/rooms/${code}`;
      const doc = await (await request.get(url, { headers: { Authorization: `Bearer ${hostId.token}` } })).json();
      return Object.keys(doc.fields.votes.mapValue.fields ?? {}).sort();
    };

    await setSetting(host, 'Anonymous voting', true);
    await vote(host, 3);
    expect((await setAnonymous(false)).status, 'off while votes are cast').toBe(409);
    await vote(guest, 8);
    await reveal(host);

    expect(await publishedVotes()).toEqual(['0', '1']);
    expect((await setAnonymous(false)).status, 'off after the reveal').toBe(409);

    // Each voter still sees their own vote, from their private vote document
    await expect(guest.getByRole('listitem', { name: /^8pt: 1 vote, 50%, including your vote/ })).toBeVisible();
    await expect(guest.getByRole('listitem', { name: /^3pt: 1 vote, 50%$/ })).toBeVisible();
    await expect(me(host)).toContainText('Voted');

    // Dropping one vote now would show whose it was
    expect((await roomApi(request, guestId, 'toggleRole', { roomCode: code })).status).toBe(200);
    expect(await publishedVotes()).toEqual(['0', '1']);

    expect((await roomApi(request, hostId, 'newRound', { roomCode: code })).status).toBe(200);
    expect((await setAnonymous(false)).status, 'off once the votes are gone').toBe(200);
  });

  test('turning it on after a reveal drops the voter ids', async ({ newPlayer, request }) => {
    const { code, host } = await startRoom(newPlayer);
    const hostId = await identityOf(host);
    await vote(host, 3);
    await reveal(host);
    await setSetting(host, 'Anonymous voting', true);
    const url = `http://127.0.0.1:8080/v1/projects/demo-sprintro/databases/(default)/documents/rooms/${code}`;
    await expect(async () => {
      const doc = await (await request.get(url, { headers: { Authorization: `Bearer ${hostId.token}` } })).json();
      expect(Object.keys(doc.fields.votes.mapValue.fields)).toEqual(['0']);
    }).toPass();
  });
});

test.describe('rate limiting', () => {
  test('a flood of votes is cut off with 429 and Retry-After', async ({ newPlayer, request }) => {
    const { code, host } = await startRoom(newPlayer);
    const id = await identityOf(host);

    let blocked: Awaited<ReturnType<typeof roomApi>> | null = null;
    for (let i = 0; i < 70 && !blocked; i++) {
      const res = await roomApi(request, id, 'vote', { roomCode: code, value: i % 2 ? 3 : 5 });
      if (res.status === 429) blocked = res;
      else expect(res.status).toBe(200);
    }
    expect(blocked, 'expected the vote limit (60/min) to kick in').not.toBeNull();
    expect(blocked!.body.code).toBe('too_many_requests');
    expect(Number(blocked!.headers['retry-after'])).toBeGreaterThan(0);

    // The app shows the server's message instead of failing silently
    await host.getByRole('button', { name: '8', exact: true }).click();
    // (filtered: Next's route announcer is also an alert)
    await expect(host.getByRole('alert').filter({ hasText: 'Too many requests' })).toBeVisible();
  });
});
