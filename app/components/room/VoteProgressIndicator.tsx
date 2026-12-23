'use client';

import { useState, useEffect, memo } from 'react';
import type { Room } from '@/lib/firebase';
import { getActiveVoterIds } from '@/lib/room-shared';

interface VoteProgressIndicatorProps {
  room: Room;
  /** People whose heartbeats have stopped */
  away: ReadonlySet<string>;
}

/** Round clock plus one segment per voter, filled as votes come in. */
const VoteProgressIndicator = ({ room, away }: VoteProgressIndicatorProps) => {
  // Round timer: derived from the room's server-side start/end timestamps so every client agrees.
  // Rooms created before these fields existed simply show no timer.
  const roundStartedAt = room.roundStartedAt;
  const roundEndedAt = room.roundEndedAt;
  const isRoundActive = typeof roundStartedAt === 'number' && !room.votesRevealed;
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    if (!isRoundActive) return;
    setTick(Date.now());
    const interval = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [isRoundActive, roundStartedAt]);

  const roundElapsedTime =
    typeof roundStartedAt === 'number'
      ? Math.max(0, Math.floor(((room.votesRevealed ? roundEndedAt ?? tick : tick) - roundStartedAt) / 1000))
      : 0;

  // Calculate voting stats excluding spectators
  const voterIds = getActiveVoterIds(room, away);
  const voterCount = voterIds.length;
  const votedCount = voterIds.filter((id) => room?.voted?.[id]).length;
  const allVotersHaveVoted = voterCount > 0 && votedCount === voterCount;

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Don't show if no voters
  if (voterCount === 0) {
    return null;
  }

  const done = room.votesRevealed || allVotersHaveVoted;

  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-ink">{room.votesRevealed ? 'Voting Results' : 'Voting Progress'}</span>
        <span className="flex items-baseline gap-3 text-sm tabular-nums">
          {typeof roundStartedAt === 'number' && (
            <span className="text-muted" title="Time spent on this round">{formatTime(roundElapsedTime)}</span>
          )}
          <span className={`font-bold ${done ? 'text-positive-ink' : 'text-ink'}`}>{votedCount}/{voterCount}</span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={votedCount}
        aria-valuemin={0}
        aria-valuemax={voterCount}
        aria-label={`${votedCount} of ${voterCount} participants have voted`}
        className={`flex ${voterCount > 20 ? 'gap-px' : 'gap-1'}`}
      >
        {voterIds.map((id, i) => (
          <span
            key={id}
            className={`h-2 flex-1 rounded-full transition-colors duration-300 ${i < votedCount ? (done ? 'bg-positive' : 'bg-accent') : 'bg-surface-hover'}`}
          />
        ))}
      </div>
    </div>
  );
};

export default memo(VoteProgressIndicator);
