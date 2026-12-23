'use client';

import { memo, useEffect, useMemo, useState } from 'react';
import type { Room } from '@/lib/firebase';
import { computeStats, isSpecialVote, type Consensus, type VoteValue, type Voter } from '@/lib/vote-stats';
import PlayingCard from './PlayingCard';
import { getAvatarColor, getInitials } from './participant-utils';

const label = (v: VoteValue) => (typeof v === 'number' ? `${v}pt` : v);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Name chips shown per card before the rest fold into "+N"
const CHIP_LIMIT = 5;

const CONSENSUS: Record<Consensus, { title: string; badge: string }> = {
  perfect: { title: 'Perfect agreement', badge: 'border-positive-line bg-positive-soft text-positive-ink' },
  strong: { title: 'Strong agreement', badge: 'border-positive-line bg-positive-soft text-positive-ink' },
  moderate: { title: 'Some disagreement', badge: 'border-warn-line bg-warn-soft text-warn-ink' },
  wide: { title: 'Wide spread', badge: 'border-danger-line bg-danger-soft text-danger-ink' },
};

function VoterChip({ voter, isMe }: { voter: Voter; isMe: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`chip max-w-[9rem] pl-0.5 ${isMe ? 'border-accent-line bg-accent-soft font-semibold text-accent-ink' : 'border-border bg-surface text-ink'}`}
    >
      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${getAvatarColor(voter.uid)}`}>
        {getInitials(voter.name) || '?'}
      </span>
      <span className="truncate">{isMe ? 'You' : voter.name}</span>
    </span>
  );
}

function VoterChips({ voters, userId }: { voters: Voter[]; userId: string }) {
  const [expanded, setExpanded] = useState(false);
  const hidden = voters.length - CHIP_LIMIT;
  const shown = expanded || hidden <= 1 ? voters : voters.slice(0, CHIP_LIMIT); // never fold away just one name
  return (
    <>
      {shown.map((v) => <VoterChip key={v.uid} voter={v} isMe={v.uid === userId} />)}
      {shown.length < voters.length && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          title={voters.slice(CHIP_LIMIT).map((v) => v.name).join(', ')}
          aria-label={`Show ${hidden} more names`}
className="chip focus-ring border-border text-muted hover:border-border-strong hover:text-ink"
        >
          +{hidden}
        </button>
      )}
    </>
  );
}

interface VoteStatsProps {
  room: Room;
  userId: string;
  /** From the viewer's own vote document: revealed votes don't say whose they are in anonymous rooms */
  myVote: VoteValue | null;
  /** The cards are still turning over, so don't give the result away yet */
  revealing: boolean;
}

function VoteStats({ room, userId, myVote, revealing }: VoteStatsProps) {
  const stats = useMemo(() => computeStats(room), [room.votes, room.votesRevealed, room.scaleType, room.participants]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bars start empty and grow on every reveal
  const showResults = room.votesRevealed && !revealing;
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    if (!showResults) {
      setGrown(false);
      return;
    }
    const frame = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(frame);
  }, [showResults]);

  if (!room.votesRevealed) return null;
  if (revealing) {
    return (
      <section aria-labelledby="vote-results-heading" className="panel min-h-[12rem] p-4 sm:p-6">
        <h3 id="vote-results-heading" className="text-lg font-semibold text-ink">Vote Distribution</h3>
        <p className="text-sm text-muted">Revealing votes…</p>
      </section>
    );
  }
  if (!stats) {
    // The results take the cards' place, so say something rather than leave a gap
    return (
      <section aria-labelledby="vote-results-heading" className="panel p-4 sm:p-6">
        <h3 id="vote-results-heading" className="text-lg font-semibold text-ink">Vote Distribution</h3>
        <p className="text-sm text-muted">Nobody voted this round.</p>
      </section>
    );
  }
  const { summary } = stats;
  const anonymous = !!room.anonymousVoting;
  const look = summary ? CONSENSUS[summary.consensus] : null;

  return (
    <section aria-labelledby="vote-results-heading" className="panel p-4 sm:p-6">
      <div className="mb-6 flex items-center gap-4">
        {summary && <PlayingCard state="up" value={summary.suggested} size="lg" />}
        <div className="min-w-0">
          <h3 id="vote-results-heading" className="text-lg font-semibold text-ink">Vote Distribution</h3>
          <p className="text-sm text-muted">
            {plural(stats.total, 'vote', 'votes')}
            {stats.estimates !== stats.total && ` · ${plural(stats.estimates, 'estimate', 'estimates')}`}
          </p>
          {summary && look && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="chip border-accent-line bg-accent-soft font-semibold text-accent-ink">Suggested: {label(summary.suggested)}</span>
              <span className={`chip font-semibold ${look.badge}`}>{look.title}</span>
            </div>
          )}
        </div>
      </div>

      <ul className="space-y-3">
        {stats.distribution.map(({ value, voters, count, percentage }) => {
          const width = stats.maxCount ? (count / stats.maxCount) * 100 : 0;
          const isMine = myVote === value;
          const special = isSpecialVote(value);
          const suggested = summary?.suggested === value;
          const rowLabel = `${label(value)}: ${plural(count, 'vote', 'votes')}, ${Math.round(percentage)}%` +
            (!anonymous && count ? `, ${voters.map((v) => (v.uid === userId ? 'you' : v.name)).join(', ')}` : '') +
            (anonymous && isMine ? ', including your vote' : '') +
            (suggested ? ', suggested estimate' : '');

          return (
            <li key={String(value)} aria-label={rowLabel} className={special ? 'border-t border-dashed border-border pt-3' : ''}>
              <div aria-hidden="true" className="flex items-center gap-3">
                <div className={`w-12 shrink-0 text-sm font-semibold ${count ? 'text-ink' : 'text-muted'}`}>{label(value)}</div>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none ${suggested ? 'card-back' : special ? 'bg-border-strong' : 'bg-blue-400 dark:bg-blue-700'}`}
                    style={{ width: grown ? `${width}%` : '0%' }}
                  />
                </div>
                <div className="w-16 shrink-0 text-right text-sm tabular-nums text-muted">
                  {count ? <><span className="font-semibold text-ink">{count}</span> · {Math.round(percentage)}%</> : '—'}
                </div>
              </div>
              {(count > 0 && !anonymous) || (anonymous && isMine) ? (
                <div className="ml-[3.75rem] mt-1.5 flex flex-wrap items-center gap-1.5">
                  {!anonymous && <VoterChips voters={voters} userId={userId} />}
                  {anonymous && isMine && (
                    <span aria-hidden="true" className="chip border-accent-line bg-accent-soft font-semibold text-accent-ink">Your vote</span>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default memo(VoteStats);
