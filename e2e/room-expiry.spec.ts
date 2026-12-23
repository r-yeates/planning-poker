import type { APIRequestContext } from '@playwright/test';
import { test, expect, startRoom, vote } from './support/fixtures';

const CRON_PATH = '/api/cron/delete-expired-rooms';
const DOCUMENTS = 'http://127.0.0.1:8080/v1/projects/demo-sprintro/databases/(default)/documents';
const ADMIN = { Authorization: 'Bearer owner' }; // the emulator lets this token bypass security rules

async function setExpiry(request: APIRequestContext, code: string, offsetMs: number) {
  const response = await request.patch(`${DOCUMENTS}/rooms/${code}?updateMask.fieldPaths=expiresAt&currentDocument.exists=true`, {
    headers: ADMIN,
    data: { fields: { expiresAt: { timestampValue: new Date(Date.now() + offsetMs).toISOString() } } },
  });
  expect(response.ok()).toBe(true);
}

async function addMessage(request: APIRequestContext, code: string) {
  const response = await request.post(`${DOCUMENTS}/rooms/${code}/messages`, {
    headers: ADMIN,
    data: { fields: { text: { stringValue: 'hello' } } },
  });
  expect(response.ok()).toBe(true);
}

async function roomExists(request: APIRequestContext, code: string) {
  return (await request.get(`${DOCUMENTS}/rooms/${code}`, { headers: ADMIN })).status() === 200;
}

/** How many documents each of the room's subcollections holds. */
async function subcollectionSizes(request: APIRequestContext, code: string) {
  const size = async (name: string) => {
    const response = await request.get(`${DOCUMENTS}/rooms/${code}/${name}`, { headers: ADMIN });
    expect(response.ok()).toBe(true);
    return ((await response.json()).documents ?? []).length as number;
  };
  return { votes: await size('votes'), messages: await size('messages'), private: await size('private'), live: await size('live') };
}

test.describe('Expired room cleanup', () => {
  test('refuses callers without the cron secret and deletes nothing', async ({ newPlayer, request }) => {
    const { code } = await startRoom(newPlayer, []);
    expect((await request.get(CRON_PATH)).status()).toBe(401);
    expect((await request.get(CRON_PATH, { headers: { Authorization: 'Bearer wrong' } })).status()).toBe(401);
    expect((await request.get(CRON_PATH, { headers: { Authorization: 'Bearer undefined' } })).status()).toBe(401);
    expect(await roomExists(request, code)).toBe(true);
  });

  test('deletes an expired room with its votes, chat and password, and keeps active rooms', async ({ newPlayer, request }) => {
    const expired = await startRoom(newPlayer, []);
    const active = await startRoom(newPlayer, []);
    for (const room of [expired, active]) {
      await vote(room.host, 5);
      await addMessage(request, room.code);
    }
    const full = { votes: 1, messages: 1, private: 1, live: 1 };
    expect(await subcollectionSizes(request, expired.code)).toEqual(full);
    await setExpiry(request, expired.code, -60_000);

    const response = await request.get(CRON_PATH, { headers: { Authorization: 'Bearer e2e-cron-secret' } });
    expect(response.status()).toBe(200);

    expect(await roomExists(request, expired.code)).toBe(false);
    expect(await subcollectionSizes(request, expired.code)).toEqual({ votes: 0, messages: 0, private: 0, live: 0 });
    expect(await roomExists(request, active.code)).toBe(true);
    expect(await subcollectionSizes(request, active.code)).toEqual(full);
  });
});
