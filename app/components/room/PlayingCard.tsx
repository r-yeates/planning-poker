import Icon from './Icon';

export type CardState =
  | 'empty' // still to vote
  | 'down' // voted, value hidden
  | 'up' // revealed
  | 'watching'; // spectator, has no card

interface PlayingCardProps {
  state: CardState;
  /** Shown when the state is "up" */
  value?: number | string;
  size?: 'sm' | 'lg';
}

/** Picks the card a participant holds right now. */
export function cardStateFor({ isSpectator, hasVoted, revealed, vote, anonymous }: { isSpectator: boolean; hasVoted: boolean; revealed: boolean; vote?: number | string; anonymous?: boolean }): CardState {
  if (isSpectator) return 'watching';
  // Anonymous votes are only shown in the results, so the card stays face down
  if (revealed && !anonymous) return vote !== undefined ? 'up' : 'empty';
  return hasVoted ? 'down' : 'empty';
}

const SIZES = {
  sm: { box: 'h-12 w-9 rounded-lg', inset: 'inset-[3px] rounded-[5px]', icon: 'h-4 w-4' },
  lg: { box: 'h-24 w-[4.25rem] rounded-xl', inset: 'inset-1.5 rounded-lg', icon: 'h-6 w-6' },
};

/** One card from the deck. Decorative: say the same thing in text next to it. */
export default function PlayingCard({ state, value, size = 'sm' }: PlayingCardProps) {
  const { box, inset, icon } = SIZES[size];
  const base = `relative flex shrink-0 select-none items-center justify-center border ${box}`;

  if (state === 'down') {
    return (
      <span aria-hidden="true" key="down" className={`card-back vote-reveal shadow-sm ${base}`}>
        <span className={`absolute border border-white/40 ${inset}`} />
        <Icon name="check" className={icon} strokeWidth={3} />
      </span>
    );
  }
  if (state === 'up') {
    const long = String(value).length > 2;
    return (
      <span aria-hidden="true" key="up" className={`vote-reveal border-accent-line bg-surface font-bold text-accent-ink shadow-sm ${base}`}>
        <span className={size === 'lg' ? 'text-2xl' : long ? 'text-xs' : 'text-base'}>{value}</span>
      </span>
    );
  }
  if (state === 'watching') {
    return (
      <span aria-hidden="true" key="watching" className={`border-transparent text-watch-ink ${base}`}>
        <Icon name="eye" className={icon} />
      </span>
    );
  }
  return <span aria-hidden="true" key="empty" className={`border-dashed border-border-strong ${base}`} />;
}
