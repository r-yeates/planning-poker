'use client';

import { memo, useMemo } from 'react';
import type { Room } from '@/lib/firebase';
import { canRemove, canRunRoom, isParticipantActive } from '@/lib/room-shared';
import ParticipantCard from './ParticipantCard';
import { sortParticipants } from './participant-utils';

interface ParticipantListProps {
  room: Room;
  userId: string | null;
  /** Current time in ms, used to decide who is away */
  now: number;
  /** People whose card has yet to turn over during a reveal */
  faceDown: ReadonlySet<string>;
  onKick: (participantId: string) => void;
  onMakeHost: (participantId: string) => void;
  onSetCoHost: (participantId: string, coHost: boolean) => void;
  onClearVote: (participantId: string) => void;
}

/** Host first, then co-hosts, then alphabetical by name — a stable order that doesn't jump around as people vote. */
function ParticipantList({ room, userId, now, faceDown, onKick, onMakeHost, onSetCoHost, onClearVote }: ParticipantListProps) {
  const entries = useMemo(() => sortParticipants(room.participants), [room.participants]);
  const viewer = userId ? room.participants[userId] : undefined;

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
              votesRevealed={room.votesRevealed && !faceDown.has(id)}
              anonymousVoting={room.anonymousVoting}
              onKick={canRemove(viewer, participant) ? onKick : undefined}
              onMakeHost={viewer?.isHost ? onMakeHost : undefined}
              onSetCoHost={viewer?.isHost ? onSetCoHost : undefined}
              onClearVote={canRunRoom(viewer) && !room.votesRevealed ? onClearVote : undefined}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default memo(ParticipantList);
