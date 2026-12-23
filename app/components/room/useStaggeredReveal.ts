'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Room } from '@/lib/firebase';
import { sortParticipants } from './participant-utils';

/** Gap between two cards in a small team */
const STEP_MS = 300;
/** Bigger teams flip faster, so nobody waits longer than about this for the last card */
const MAX_SEQUENCE_MS = 2400;
/** How long one card takes to turn; matches .vote-reveal in globals.css */
const FLIP_MS = 400;

type RevealRoom = Pick<Room, 'participants' | 'votes' | 'votesRevealed'>;

/** Who has a card to turn over, in the order they are listed. Empty in anonymous rooms, where cards stay face down. */
export function getFlipOrder(room: Pick<RevealRoom, 'participants' | 'votes'>): string[] {
  return sortParticipants(room.participants)
    .filter(([id, { role }]) => role !== 'spectator' && room.votes?.[id] !== undefined)
    .map(([id]) => id);
}

export function getFlipStep(cards: number): number {
  return Math.min(STEP_MS, MAX_SEQUENCE_MS / Math.max(cards, 1));
}

/**
 * Turns the cards over one by one when the votes are revealed. `faceDown` holds the people whose card is
 * still to turn; `revealing` stays true until the last card has landed, so the results don't give it away.
 * Joining or reloading after a reveal skips it, and so does the reduced-motion setting.
 */
export function useStaggeredReveal(room: RevealRoom | null) {
  const revealed = room?.votesRevealed;
  const [previous, setPrevious] = useState(revealed);
  const [sequence, setSequence] = useState<{ order: string[]; flipped: number } | null>(null);

  // Set while rendering, not in an effect, so the results never flash up before the first card turns
  if (revealed !== previous) {
    setPrevious(revealed);
    const order = room && revealed && previous === false ? getFlipOrder(room) : [];
    const animate = order.length > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setSequence(animate ? { order, flipped: 1 } : null);
  }

  useEffect(() => {
    if (!sequence) return;
    const { order, flipped } = sequence;
    const timer = flipped < order.length
      ? setTimeout(() => setSequence({ order, flipped: flipped + 1 }), getFlipStep(order.length))
      : setTimeout(() => setSequence(null), FLIP_MS);
    return () => clearTimeout(timer);
  }, [sequence]);

  const faceDown = useMemo<ReadonlySet<string>>(() => new Set(sequence?.order.slice(sequence.flipped)), [sequence]);
  return { faceDown, revealing: sequence !== null };
}
