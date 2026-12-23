export class RoomApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

const NETWORK_ERROR = 'Network error. Check your connection and try again.';

/** Calls /api/room as the signed-in user. Throws RoomApiError with a user-presentable message. */
export async function roomAction<T = { ok: true }>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  // Loaded on demand to keep it out of the home page's first load
  const { auth, ensureAnonymousAuth } = await import('./firebase-auth').catch(() => {
    throw new RoomApiError(NETWORK_ERROR, 0);
  });
  await ensureAnonymousAuth();
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new RoomApiError('Could not sign in. Please reload the page.', 401);

  let res: Response;
  try {
    res = await fetch('/api/room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new RoomApiError(NETWORK_ERROR, 0);
  }

  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new RoomApiError(data.error || 'Something went wrong. Please try again.', res.status, data.code);
  return data as T;
}

export interface RoomLookup {
  hasPassword: boolean;
  isLocked: boolean; // not accepting new participants
  joined: boolean; // the caller is already a participant
  removed: boolean; // the caller was removed and can't rejoin
}

/** What can be known about a room before joining it, or null if there is no such room. */
export async function lookupRoom(roomCode: string): Promise<RoomLookup | null> {
  try {
    return await roomAction<RoomLookup>('lookup', { roomCode: roomCode.trim() });
  } catch (err) {
    // 400: not a possible room code
    if (err instanceof RoomApiError && (err.status === 404 || err.status === 400)) return null;
    throw err;
  }
}

let lastJoined: string | null = null;

/** Lets the room page connect without a lookup after the home page has created or joined the room. */
export function rememberJoined(roomCode: string) {
  lastJoined = roomCode;
}

export function wasJustJoined(roomCode: string): boolean {
  return lastJoined === roomCode;
}
