// Helpers shared by the client and the /api/room route.

/** A participant with no heartbeat for this long is treated as gone. */
export const PRESENCE_TIMEOUT_MS = 120_000;
/** How often a joined client refreshes its own presence. */
export const HEARTBEAT_MS = 30_000;

export const SPECIAL_VOTES: readonly (number | string)[] = ['?', '☕'];

/** Milliseconds for a Firestore Timestamp (client or admin), number, or null when unknown/pending. */
export function presenceMs(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return null;
}

/** Missing or pending (local, not yet server-stamped) presence counts as active. */
export function isParticipantActive(
  presence: Record<string, unknown> | undefined,
  participantId: string,
  now: number = Date.now()
): boolean {
  const ms = presenceMs(presence?.[participantId]);
  return ms === null ? true : now - ms < PRESENCE_TIMEOUT_MS;
}

/** Ids of active, non-spectator participants. */
export function getActiveVoterIds(
  room: {
    participants: Record<string, { role: string }>;
    presence?: Record<string, unknown>;
  },
  now: number = Date.now()
): string[] {
  return Object.entries(room.participants || {})
    .filter(([id, p]) => p.role !== 'spectator' && isParticipantActive(room.presence, id, now))
    .map(([id]) => id);
}

/** The host can't nudge again until this long after the last one. */
export const NUDGE_COOLDOWN_MS = 15_000;

/** Active voters, other than the host doing the nudging, who still have to vote. */
export function getNudgeTargets(
  room: Parameters<typeof getActiveVoterIds>[0] & { voted?: Record<string, boolean> },
  hostId: string,
  now: number = Date.now()
): string[] {
  return getActiveVoterIds(room, now).filter((id) => id !== hostId && !room.voted?.[id]);
}

/** The room with this user marked as having voted, for showing a pick before the server confirms it. */
export function withOwnVote<T extends { votesRevealed: boolean; voted?: Record<string, boolean> }>(room: T, userId: string): T {
  // Once revealed, only saved votes count
  if (room.votesRevealed || room.voted?.[userId]) return room;
  return { ...room, voted: { ...room.voted, [userId]: true } };
}
