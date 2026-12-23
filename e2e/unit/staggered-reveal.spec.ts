import { test, expect } from '@playwright/test';
import { getFlipOrder, getFlipStep } from '../../app/components/room/useStaggeredReveal';
import type { Participant, Vote } from '../../lib/firebase';

const person = (name: string, isHost = false, role = 'voter') => ({ name, isHost, role }) as Participant;
const vote = (value: number) => ({ value }) as Vote;

const participants = {
  c: person('Cy'),
  h: person('Zed', true),
  a: person('Ana'),
  s: person('Bo', false, 'spectator'),
};

test('cards flip in the order people are listed, skipping anyone without a vote', () => {
  expect(getFlipOrder({ participants, votes: { a: vote(3), c: vote(5), h: vote(8) } })).toEqual(['h', 'a', 'c']);
  expect(getFlipOrder({ participants, votes: { c: vote(5) } })).toEqual(['c']);
});

test('nothing flips in anonymous rooms, where votes are keyed by index', () => {
  expect(getFlipOrder({ participants, votes: { 0: vote(3), 1: vote(5) } })).toEqual([]);
});

test('big teams flip faster, so the wait stays bounded', () => {
  expect(getFlipStep(3)).toBe(300);
  expect(getFlipStep(40) * 40).toBeLessThanOrEqual(2400);
});
