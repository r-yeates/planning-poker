import { ESTIMATION_SCALES } from './estimation-scales';
import { SPECIAL_VOTES } from './room-shared';
import type { Room } from './firebase';

export type VoteValue = number | string;
export type Consensus = 'perfect' | 'strong' | 'moderate' | 'wide';

export interface Voter {
  uid: string;
  name: string;
}

export const isSpecialVote = (v: VoteValue) => SPECIAL_VOTES.includes(v);

// Share of estimates that must sit on one card or two neighbouring cards
const STRONG_SHARE = 0.8;
const MODERATE_SHARE = 0.6;

type StatsInput = Pick<Room, 'votes' | 'votesRevealed' | 'scaleType' | 'participants'>;

export function computeStats(room: StatsInput) {
  const entries = Object.entries(room.votes || {}).map(([uid, v]) => ({ uid, value: v.value as VoteValue }));
  if (!room.votesRevealed || entries.length === 0) return null;

  const order = ESTIMATION_SCALES[room.scaleType || 'fibonacci'].values;
  const position = (v: VoteValue) => {
    const i = order.indexOf(v);
    return i === -1 ? order.length : i;
  };

  const votersByValue = new Map<VoteValue, Voter[]>();
  entries.forEach(({ uid, value }) => {
    const voter = { uid, name: room.participants?.[uid]?.name || 'Someone' };
    votersByValue.set(value, [...(votersByValue.get(value) || []), voter]);
  });
  votersByValue.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name)));

  // Only real estimates take part in the summary; "?" and the coffee card do not
  const scored = entries.map((e) => e.value).filter((v) => !isSpecialVote(v)).sort((a, b) => position(a) - position(b));

  // Every card from the lowest to the highest estimate, including empty ones, so gaps show the real spread
  const rangeValues = scored.length
    ? order.slice(position(scored[0]), position(scored[scored.length - 1]) + 1).filter((v) => !isSpecialVote(v))
    : [];
  const offScale = [...votersByValue.keys()].filter((v) => !isSpecialVote(v) && !order.includes(v));
  const specials = SPECIAL_VOTES.filter((v) => votersByValue.has(v));
  const distribution = [...rangeValues, ...offScale, ...specials].map((value) => {
    const voters = votersByValue.get(value) || [];
    return { value, voters, count: voters.length, percentage: (voters.length / entries.length) * 100 };
  });
  const maxCount = Math.max(...distribution.map((d) => d.count));

  const base = { distribution, maxCount, total: entries.length, estimates: scored.length };
  if (scored.length === 0) return { ...base, summary: null };

  // Agreement is judged by how many estimates land on one card or two neighbouring cards,
  // so one outlier in a big team doesn't outweigh everyone else agreeing
  const countOf = (v: VoteValue) => votersByValue.get(v)?.length || 0;
  let clustered = Math.max(...offScale.map(countOf), 0);
  rangeValues.forEach((v, i) => {
    clustered = Math.max(clustered, countOf(v) + (i + 1 < rangeValues.length ? countOf(rangeValues[i + 1]) : 0));
  });
  const share = clustered / scored.length;
  const distinct = new Set(scored).size;
  const consensus: Consensus =
    distinct === 1 ? 'perfect' : share >= STRONG_SHARE ? 'strong' : share >= MODERATE_SHARE ? 'moderate' : 'wide';

  // One suggestion, used everywhere: a clear favourite if there is one, otherwise the middle card.
  // For an even split the higher middle card is taken (the more cautious choice), so it is always a real card.
  const estimateCounts = distribution.filter((d) => !isSpecialVote(d.value) && d.count > 0);
  const topCount = Math.max(...estimateCounts.map((d) => d.count));
  const favourites = estimateCounts.filter((d) => d.count === topCount);
  const suggested: VoteValue = favourites.length === 1 && topCount > 1 ? favourites[0].value : scored[Math.floor(scored.length / 2)];

  return { ...base, summary: { consensus, suggested } };
}
