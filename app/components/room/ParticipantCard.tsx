'use client';

import { memo } from 'react';
import Icon from './Icon';
import PlayingCard, { cardStateFor } from './PlayingCard';
import { getAvatarColor, getInitials } from './participant-utils';

interface ParticipantCardProps {
  participantId: string;
  participant: {
    name: string;
    isHost: boolean;
    isCoHost?: boolean;
    role: 'voter' | 'spectator' | 'admin';
  };
  vote?: string | number; // only known after reveal, and never in anonymous rooms
  hasVoted: boolean;
  isActive?: boolean;
  isCurrentUser: boolean;
  votesRevealed: boolean;
  anonymousVoting: boolean;
  // Each action is passed only when the current user may do it
  onKick?: (participantId: string) => void;
  onMakeHost?: (participantId: string) => void;
  onSetCoHost?: (participantId: string, coHost: boolean) => void;
  onClearVote?: (participantId: string) => void;
}

// Icon-only where there is a mouse, icon and text on touch screens
const ACTION = 'btn btn-ghost focus-ring h-9 px-2.5 py-0 text-xs [@media(hover:hover)]:h-7 [@media(hover:hover)]:w-8 [@media(hover:hover)]:px-0';
const ACTION_LABEL = '[@media(hover:hover)]:sr-only';

/** One seat at the table: who it is on the left, the card they are holding on the right. */
const ParticipantCard = ({
  participantId,
  participant,
  vote,
  hasVoted,
  isActive = true,
  isCurrentUser,
  votesRevealed,
  anonymousVoting,
  onKick,
  onMakeHost,
  onSetCoHost,
  onClearVote,
}: ParticipantCardProps) => {
  const isSpectator = participant.role === 'spectator';
  const name = anonymousVoting ? 'Anonymous' : participant.name;
  const canChangeRole = !participant.isHost;
  const canClearVote = hasVoted && !votesRevealed && !!onClearVote;
  const hasActions = !isCurrentUser && ((canChangeRole && !!(onMakeHost || onSetCoHost)) || canClearVote || !!onKick);

  const status = () => {
    if (isSpectator) return <span className="text-watch-ink">Spectator</span>;
    if (votesRevealed && anonymousVoting) return hasVoted ? 'Voted' : 'No vote';
    if (votesRevealed) return vote !== undefined ? <span className="sr-only">Voted {vote}</span> : 'No vote';
    if (!isActive) return hasVoted ? '✓ Voted · away' : 'Away';
    return hasVoted ? <span className="font-medium text-positive-ink">✓ Voted</span> : 'Waiting...';
  };

  return (
    <div
      data-testid="participant-card"
      className={`group relative rounded-xl border p-2.5 ${isCurrentUser ? 'border-accent-line bg-accent-soft' : 'border-transparent bg-surface-sunken'}`}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`flex h-10 w-10 shrink-0 select-none items-center justify-center rounded-full text-sm font-bold text-white ${getAvatarColor(participantId, anonymousVoting)} ${isActive ? '' : 'opacity-40 grayscale'}`}
        >
          {anonymousVoting ? '?' : getInitials(participant.name)}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-base font-semibold text-ink" title={name}>{name}</span>
            {isCurrentUser && <span className="shrink-0 text-xs text-muted">(You)</span>}
          </div>
          {/* Badge and status share the second line so the name keeps the first to itself */}
          <div className="flex items-center gap-1.5 text-xs text-muted">
            {participant.isHost && <span className="chip border-accent-line bg-surface py-0 text-accent-ink">Host</span>}
            {participant.isCoHost && <span className="chip border-accent-line bg-surface py-0 text-accent-ink">Co-host</span>}
            <span>{status()}</span>
          </div>
        </div>

        <PlayingCard state={cardStateFor({ isSpectator, hasVoted, revealed: votesRevealed, vote, anonymous: anonymousVoting })} value={vote} />
      </div>

      {hasActions && (
        // Touch: a row of its own. Mouse: floats over the top edge on hover or focus, clear of the name and vote.
        <div className="mt-2 flex flex-wrap justify-end gap-1 border-t border-border pt-2 [@media(hover:hover)]:absolute [@media(hover:hover)]:-top-3 [@media(hover:hover)]:right-2 [@media(hover:hover)]:z-10 [@media(hover:hover)]:mt-0 [@media(hover:hover)]:rounded-xl [@media(hover:hover)]:border [@media(hover:hover)]:bg-surface-raised [@media(hover:hover)]:p-0.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:shadow-md [@media(hover:hover)]:transition-opacity [@media(hover:hover)]:focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
          {canChangeRole && onMakeHost && (
            <button type="button" onClick={() => onMakeHost(participantId)} className={ACTION} title="Make host">
              <Icon name="crown" />
              <span className={ACTION_LABEL}>Make Host</span>
            </button>
          )}
          {canChangeRole && onSetCoHost && (
            <button
              type="button"
              onClick={() => onSetCoHost(participantId, !participant.isCoHost)}
              className={`${ACTION} ${participant.isCoHost ? 'text-accent-ink' : ''}`}
              title={participant.isCoHost ? 'Remove co-host role' : 'Make co-host'}
            >
              <Icon name="star" />
              <span className={ACTION_LABEL}>{participant.isCoHost ? 'Remove Co-host' : 'Make Co-host'}</span>
            </button>
          )}
          {canClearVote && (
            <button type="button" onClick={() => onClearVote(participantId)} className={ACTION} title="Clear this vote">
              <Icon name="undo" />
              <span className={ACTION_LABEL}>Clear Vote</span>
            </button>
          )}
          {onKick && (
            <button
              type="button"
              onClick={() => onKick(participantId)}
              className={`${ACTION} enabled:hover:bg-danger-soft enabled:hover:text-danger-ink`}
              title="Remove participant"
              aria-label={anonymousVoting ? 'Remove participant' : `Remove participant ${participant.name}`}
            >
              <Icon name="close" />
              <span className={ACTION_LABEL}>Remove</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default memo(ParticipantCard);
