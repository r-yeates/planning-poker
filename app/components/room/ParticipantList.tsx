'use client';

import { memo, useMemo } from 'react';
import type { Room } from '@/lib/firebase';
import { isParticipantActive } from '@/lib/room-shared';
import ParticipantCard from './ParticipantCard';
import { sortParticipants } from './participant-utils';

interface ParticipantListProps {
  room: Room;
  userId: string | null;
  isAdmin: boolean;
  /** Current time in ms, used to decide who is away */
  now: number;
  /** People whose card has yet to turn over during a reveal */
  faceDown: ReadonlySet<string>;
  onKick: (participantId: string) => void;
  onMakeHost: (participantId: string) => void;
  onClearVote: (participantId: string) => void;
}

/** Host first, then alphabetical by name — a stable order that doesn't jump around as people vote. */
function ParticipantList({ room, userId, isAdmin, now, faceDown, onKick, onMakeHost, onClearVote }: ParticipantListProps) {
  const entries = useMemo(() => sortParticipants(room.participants), [room.participants]);

  return (
    <div className="p-3">
      <h3 className="mb-3 px-1 text-base font-semibold text-ink">Participants ({entries.length})</h3>
      <ul className="space-y-2">
        {entries.map(([id, participant]) => (
          <li key={id}>
            <ParticipantCard
              participantId={id}
              participant={participant}
              vote={room.votes?.[id]?.value}
              hasVoted={!!room.voted?.[id]}
              isActive={isParticipantActive(room.presence, id, now)}
              isCurrentUser={id === userId}
              isAdmin={isAdmin}
              votesRevealed={room.votesRevealed && !faceDown.has(id)}
              anonymousVoting={room.anonymousVoting}
              onKick={onKick}
              onMakeHost={onMakeHost}
              onClearVote={room.votesRevealed ? undefined : onClearVote}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default memo(ParticipantList);
