// Shared by the create and join forms and the /api/room route.

export const ROOM_CODE_LENGTH = 6;
export const MAX_NAME_LENGTH = 40;
export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 100;

/** The room code in whatever was typed or pasted: a code, or an invite link. */
export function parseRoomCode(input: string): string {
  const fromLink = input.match(/\/room\/([a-z0-9]+)/i)?.[1];
  if (!fromLink && input.includes('://')) return ''; // some other link
  return (fromLink ?? input).replace(/[^a-z0-9]/gi, '').slice(0, ROOM_CODE_LENGTH).toUpperCase();
}

const NAME_KEY = 'userName';

/** The name used last time, or ''. Cut to length because older versions could save one the server rejects. */
export function readSavedName(): string {
  return (localStorage.getItem(NAME_KEY) ?? '').trim().slice(0, MAX_NAME_LENGTH);
}

/** Only ever prefills a form: nothing may submit it unseen, or a name the server rejects would lock its owner out. */
export function saveName(name: string) {
  localStorage.setItem(NAME_KEY, name);
}
