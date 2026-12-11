'use client';

import { memo, useEffect, useMemo, useState } from 'react';
import type { Room } from '@/lib/firebase';
import { computeStats, isSpecialVote, type Consensus, type VoteValue, type Voter } from '@/lib/vote-stats';
import { getAvatarColor, getInitials } from './participant-utils';

const label = (v: VoteValue) => (typeof v === 'number' ? `${v}pt` : v);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// Name chips shown per card before the rest fold into "+N"
const CHIP_LIMIT = 5;

const CONSENSUS: Record<Consensus, { title: string; badge: string; bar: string }> = {
  perfect: { title: 'Perfect agreement', badge: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300', bar: 'bg-green-500' },
  strong: { title: 'Strong agreement', badge: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300', bar: 'bg-green-500' },
  moderate: { title: 'Some disagreement', badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300', bar: 'bg-amber-500' },
  wide: { title: 'Wide spread', badge: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300', bar: 'bg-red-500' },
};

function VoterChip({ voter, isMe }: { voter: Voter; isMe: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center gap-1 max-w-[9rem] pl-0.5 pr-2 py-0.5 rounded-full text-xs border ${
        isMe
          ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200 font-semibold'
          : 'border-slate-200 dark:border-[#404040] bg-white dark:bg-[#181818] text-slate-700 dark:text-[#cccccc]'
      }`}
    >
      <span className={`w-5 h-5 shrink-0 rounded-full flex items-center justify-center text-[10px] font-bold text-white ${getAvatarColor(voter.uid)}`}>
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
          className="px-2 py-0.5 rounded-full text-xs font-medium border border-slate-200 dark:border-[#404040] text-slate-600 dark:text-[#aaaaaa] hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-[#555555] focus-ring"
        >
          +{hidden}
        </button>
      )}
    </>
  );
}

function VoteStats({ room, userId }: { room: Room; userId: string }) {
  const stats = useMemo(() => computeStats(room), [room.votes, room.votesRevealed, room.scaleType, room.participants]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bars start empty and grow on every reveal
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    if (!room.votesRevealed) {
      setGrown(false);
      return;
    }
    const frame = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(frame);
  }, [room.votesRevealed]);

  if (!room.votesRevealed) return null;
  if (!stats) {
    // The results take the cards' place, so say something rather than leave a gap
    return (
      <section aria-labelledby="vote-results-heading" className="bg-white dark:bg-[#212121] border border-slate-200 dark:border-[#303030] p-5 sm:p-6 rounded-lg shadow">
        <h3 id="vote-results-heading" className="text-lg font-semibold text-slate-900 dark:text-white">Vote Distribution</h3>
        <p className="text-sm text-slate-600 dark:text-[#aaaaaa]">Nobody voted this round.</p>
      </section>
    );
  }
  const { summary } = stats;
  const anonymous = !!room.anonymousVoting;
  const myVote = room.votes?.[userId]?.value;
  const look = summary ? CONSENSUS[summary.consensus] : null;
  const barColor = look?.bar ?? 'bg-slate-400';

  return (
    <section
      aria-labelledby="vote-results-heading"
      className="bg-white dark:bg-[#212121] border border-slate-200 dark:border-[#303030] p-5 sm:p-6 rounded-lg shadow"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h3 id="vote-results-heading" className="text-lg font-semibold text-slate-900 dark:text-white">
            Vote Distribution
          </h3>
          <p className="text-sm text-slate-600 dark:text-[#aaaaaa]">
            {plural(stats.total, 'vote', 'votes')}
            {stats.estimates !== stats.total && ` · ${plural(stats.estimates, 'estimate', 'estimates')}`}
          </p>
        </div>
        {summary && look && (
          <div className="flex items-center gap-2">
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${look.badge}`}>{look.title}</span>
            <span className="px-3 py-1 rounded-full text-sm font-semibold border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300">
              Suggested: {label(summary.suggested)}
            </span>
          </div>
        )}
      </div>

      <ul className="space-y-2.5">
        {stats.distribution.map(({ value, voters, count, percentage }) => {
          const width = stats.maxCount ? (count / stats.maxCount) * 100 : 0;
          const isMine = myVote === value;
          const special = isSpecialVote(value);
          const rowLabel = `${label(value)}: ${plural(count, 'vote', 'votes')}, ${Math.round(percentage)}%` +
            (!anonymous && count ? `, ${voters.map((v) => (v.uid === userId ? 'you' : v.name)).join(', ')}` : '') +
            (anonymous && isMine ? ', including your vote' : '') +
            (summary?.suggested === value ? ', suggested estimate' : '');

          return (
            <li key={String(value)} aria-label={rowLabel} className={special ? 'pt-2.5 border-t border-dashed border-slate-200 dark:border-[#404040]' : ''}>
              <div aria-hidden="true" className="flex items-center gap-3">
                <div className={`w-12 shrink-0 text-sm font-semibold ${count ? 'text-slate-800 dark:text-[#f1f1f1]' : 'text-slate-400 dark:text-[#666666]'}`}>
                  {label(value)}
                </div>
                <div className="flex-1 h-3 rounded-full bg-slate-100 dark:bg-[#2c2c2c] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none ${special ? 'bg-slate-400 dark:bg-[#666666]' : barColor}`}
                    style={{ width: grown ? `${width}%` : '0%' }}
                  />
                </div>
                <div className="w-16 shrink-0 text-right text-sm tabular-nums text-slate-600 dark:text-[#aaaaaa]">
                  {count ? <><span className="font-semibold text-slate-800 dark:text-[#f1f1f1]">{count}</span> · {Math.round(percentage)}%</> : '—'}
                </div>
              </div>
              {(count > 0 && !anonymous) || (anonymous && isMine) ? (
                <div className="mt-1.5 ml-[3.75rem] flex flex-wrap items-center gap-1.5">
                  {!anonymous && <VoterChips voters={voters} userId={userId} />}
                  {anonymous && isMine && (
                    <span aria-hidden="true" className="px-2 py-0.5 rounded-full text-xs font-semibold border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200">
                      Your vote
                    </span>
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
