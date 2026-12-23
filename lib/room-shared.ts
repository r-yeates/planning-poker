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
  room: { participants: Record<string, RoomRoles>; presence?: Record<string, unknown> },
  leavingId: string,
  now: number = Date.now()
): string[] {
  const everyone = Object.keys(room.participants).filter((id) => id !== leavingId);
  const active = everyone.filter((id) => isParticipantActive(room.presence, id, now));
  const coHosts = (ids: string[]) => ids.filter((id) => room.participants[id].isCoHost);
  return [coHosts(active), active, coHosts(everyone), everyone].find((group) => group.length > 0) ?? [];
}

/** Nobody can nudge again until this long after the last one. */
export const NUDGE_COOLDOWN_MS = 15_000;

/** Active voters, other than whoever is doing the nudging, who still have to vote. */
export function getNudgeTargets(
  room: Parameters<typeof getActiveVoterIds>[0] & { voted?: Record<string, boolean> },
  senderId: string,
  now: number = Date.now()
): string[] {
  return getActiveVoterIds(room, now).filter((id) => id !== senderId && !room.voted?.[id]);
}

/** The room with this user marked as having voted, for showing a pick before the server confirms it. */
export function withOwnVote<T extends { votesRevealed: boolean; voted?: Record<string, boolean> }>(room: T, userId: string): T {
  // Once revealed, only saved votes count
  if (room.votesRevealed || room.voted?.[userId]) return room;
  return { ...room, voted: { ...room.voted, [userId]: true } };
}
