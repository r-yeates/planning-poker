'use client';

import { memo } from 'react';

import { ESTIMATION_SCALES, SCALE_TOOLTIPS } from '@/lib/estimation-scales';
import type { Room } from '@/lib/firebase';
import Icon from './Icon';

interface VotingCardsProps {
  room: Room;
  userId: string | null;
  selectedCard: number | string | null;
  /** The host's nudge this person still has to answer, if any */
  nudge?: number | null;
  onVote: (value: number | string) => void;
}

const NOTICE = 'flex items-center gap-2.5 rounded-xl border border-watch-line bg-watch-soft px-3 py-2.5 text-sm font-medium text-watch-ink';

// Shared with RoomSkeleton so the placeholders sit exactly where the cards will be
export const VOTING_CARD_ROW = 'mx-auto grid max-w-xl grid-cols-4 gap-2.5 sm:grid-cols-6 lg:flex lg:max-w-none lg:justify-center';
export const VOTING_CARD_SIZE = 'aspect-[5/7] rounded-xl lg:min-w-0 lg:max-w-[5.5rem] lg:flex-1';

/** Your hand. Replaced by the results once votes are revealed. */
const VotingCards = ({ room, userId, selectedCard, nudge = null, onVote }: VotingCardsProps) => {
  const isSpectator = userId && room?.participants[userId]?.role === 'spectator';
  const scale = room.scaleType || 'fibonacci';

  return (
    <div className="panel relative space-y-4 p-4 sm:p-6">
      {room.anonymousVoting && (
        <div className={NOTICE}>
          <Icon name="person" className="h-5 w-5" />
          Anonymous voting is active - participant names are hidden
        </div>
      )}

      {isSpectator ? (
        <div className={NOTICE}>
          <Icon name="eye" className="h-5 w-5" />
          You&apos;re in spectator mode - you can observe but cannot vote
        </div>
      ) : (
        <div>
          <h2 className="mb-4 text-base font-semibold text-ink">Pick your estimate</h2>
          <div
            role="group"
            aria-label="Your estimate"
            className={VOTING_CARD_ROW}
          >
            {ESTIMATION_SCALES[scale].values.map((value) => {
              const selected = selectedCard === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => onVote(value)}
                  aria-pressed={selected}
                  title={room.showTooltips ? SCALE_TOOLTIPS[scale][value] : undefined}
                  className={`focus-ring relative flex items-center justify-center border text-xl font-bold transition duration-150 ${VOTING_CARD_SIZE} ${
                    selected
                      ? 'card-back shadow-lg shadow-blue-600/30 motion-safe:-translate-y-1.5'
                      : 'border-border bg-surface-raised text-ink shadow-sm hover:border-accent hover:text-accent-ink hover:shadow-md motion-safe:hover:-translate-y-1'
                  }`}
                >
                  {selected && <span aria-hidden="true" className="absolute inset-1.5 rounded-lg border border-white/40" />}
                  {value}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Keyed so a second nudge pulses again, without remounting the cards */}
      {nudge !== null && <span key={nudge} aria-hidden="true" className="nudge-ring pointer-events-none absolute inset-0 !m-0 rounded-2xl" />}
    </div>
  );
};

export default memo(VotingCards);
