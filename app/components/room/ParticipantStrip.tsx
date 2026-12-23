'use client';

import { memo, useMemo } from 'react';
import type { Room } from '@/lib/firebase';
import { isParticipantActive } from '@/lib/room-shared';
import PlayingCard, { cardStateFor } from './PlayingCard';
import { getAvatarColor, getInitials, sortParticipants } from './participant-utils';

interface ParticipantStripProps {
  room: Room;
  userId: string | null;
  /** Current time in ms, used to decide who is away */
  now: number;
  /** People whose card has yet to turn over during a reveal */
  faceDown: ReadonlySet<string>;
}

/**
 * A compact row of everyone's cards, so a phone user can see who has voted without
 * scrolling to the People tab. Names are exposed through labels only; the full list lives in the tab.
 */
function ParticipantStrip({ room, userId, now, faceDown }: ParticipantStripProps) {
  const entries = useMemo(() => sortParticipants(room.participants), [room.participants]);

  return (
    <ul aria-label="Voting status" className="-mx-4 flex gap-3 overflow-x-auto px-4 py-1 sm:-mx-8 sm:px-8">
      {entries.map(([id, participant]) => {
        const isSpectator = participant.role === 'spectator';
        const isActive = isParticipantActive(room.presence, id, now);
        const hasVoted = !!room.voted?.[id];
        const revealed = room.votesRevealed && !faceDown.has(id);
        const vote = room.votes?.[id]?.value;
        const name = room.anonymousVoting ? 'Anonymous' : participant.name;

        let status: string;
        if (isSpectator) status = 'spectating';
        else if (revealed && room.anonymousVoting) status = hasVoted ? 'voted' : 'did not vote';
        else if (revealed) status = vote !== undefined ? `voted ${vote}` : 'did not vote';
        else if (!isActive) status = hasVoted ? 'voted, away' : 'away';
        else status = hasVoted ? 'voted' : 'waiting to vote';

        return (
          <li key={id} aria-label={`${id === userId ? `${name} (you)` : name}: ${status}`} className="flex shrink-0 flex-col items-center">
            <PlayingCard state={cardStateFor({ isSpectator, hasVoted, revealed, vote, anonymous: room.anonymousVoting })} value={vote} />
            {/* The avatar overlaps the bottom edge of the card, like a name badge */}
            <span
              aria-hidden="true"
              className={`relative -mt-2.5 flex h-7 w-7 select-none items-center justify-center rounded-full text-xs font-bold text-white ring-2 ${getAvatarColor(id, room.anonymousVoting)} ${id === userId ? 'ring-blue-500' : 'ring-canvas'} ${isActive ? '' : 'grayscale'}`}
            >
              {room.anonymousVoting ? '?' : getInitials(participant.name)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default memo(ParticipantStrip);
