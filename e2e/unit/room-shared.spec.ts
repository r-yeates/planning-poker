import { test, expect } from '@playwright/test';
import {
  canRemove,
  canRunRoom,
  getActiveVoterIds,
  getNudgeTargets,
  isParticipantActive,
  nextHostCandidates,
  presenceMs,
  PRESENCE_TIMEOUT_MS,
  withOwnVote,
} from '../../lib/room-shared';

const NOW = 10_000_000;

test('presenceMs understands numbers, Timestamps and pending values', () => {
  expect(presenceMs(123)).toBe(123);
  expect(presenceMs({ toMillis: () => 456 })).toBe(456);
  expect(presenceMs(null)).toBeNull();
  expect(presenceMs(undefined)).toBeNull();
  expect(presenceMs({})).toBeNull();
});

test('isParticipantActive treats missing presence as active and old heartbeats as away', () => {
  expect(isParticipantActive(undefined, 'a', NOW)).toBe(true);
  expect(isParticipantActive({ a: NOW - 1_000 }, 'a', NOW)).toBe(true);
  expect(isParticipantActive({ a: NOW - PRESENCE_TIMEOUT_MS }, 'a', NOW)).toBe(false);
});

test('getActiveVoterIds excludes spectators and absent participants', () => {
  const room = {
    participants: {
      host: { role: 'voter' },
      watcher: { role: 'spectator' },
      away: { role: 'voter' },
      fresh: { role: 'voter' },
    },
    presence: { host: NOW, watcher: NOW, away: NOW - PRESENCE_TIMEOUT_MS - 1 },
  };
  expect(getActiveVoterIds(room, NOW).sort()).toEqual(['fresh', 'host']);
});

test('getNudgeTargets lists active voters who still have to vote, but not the host', () => {
  const room = {
    participants: {
      host: { role: 'voter' },
      done: { role: 'voter' },
      slow: { role: 'voter' },
      watcher: { role: 'spectator' },
      away: { role: 'voter' },
    },
    presence: { away: NOW - PRESENCE_TIMEOUT_MS - 1 },
    voted: { done: true },
  };
  expect(getNudgeTargets(room, 'host', NOW)).toEqual(['slow']);
});

const HOST = { isHost: true };
const CO_HOST = { isHost: false, isCoHost: true };
const GUEST = { isHost: false };

test('canRunRoom allows the host and co-hosts', () => {
  expect(canRunRoom(HOST)).toBe(true);
  expect(canRunRoom(CO_HOST)).toBe(true);
  expect(canRunRoom(GUEST)).toBe(false);
  expect(canRunRoom({ isHost: false, isCoHost: false })).toBe(false);
  expect(canRunRoom(undefined)).toBe(false);
});

test('canRemove lets the host remove anyone else, and a co-host only ordinary participants', () => {
  expect(canRemove(HOST, CO_HOST)).toBe(true);
  expect(canRemove(HOST, GUEST)).toBe(true);
  expect(canRemove(HOST, HOST)).toBe(false);
  expect(canRemove(CO_HOST, HOST)).toBe(false);
  expect(canRemove(CO_HOST, CO_HOST)).toBe(false);
  expect(canRemove(CO_HOST, GUEST)).toBe(true);
  expect(canRemove(GUEST, HOST)).toBe(false);
  expect(canRemove(GUEST, CO_HOST)).toBe(false);
  expect(canRemove(GUEST, GUEST)).toBe(false);
  expect(canRemove(undefined, GUEST)).toBe(false);
});

test('nextHostCandidates prefers active co-hosts, then anyone active, then co-hosts, then anyone', () => {
  const participants = { host: HOST, co: CO_HOST, co2: CO_HOST, guest: GUEST };
  const away = NOW - PRESENCE_TIMEOUT_MS;
  const candidates = (presence: Record<string, number>) => nextHostCandidates({ participants, presence }, 'host', NOW);

  expect(candidates({})).toEqual(['co', 'co2']);
  expect(candidates({ co: away })).toEqual(['co2']);
  expect(candidates({ co: away, co2: away })).toEqual(['guest']);
  expect(candidates({ co: away, co2: away, guest: away })).toEqual(['co', 'co2']);
  expect(nextHostCandidates({ participants: { host: HOST, guest: GUEST }, presence: { guest: away } }, 'host', NOW)).toEqual(['guest']);
  expect(nextHostCandidates({ participants: { host: HOST } }, 'host', NOW)).toEqual([]);
});

test('withOwnVote marks the user as voted, without touching the original', () => {
  const room = { votesRevealed: false, voted: { other: true } };
  expect(withOwnVote(room, 'me').voted).toEqual({ other: true, me: true });
  expect(room.voted).toEqual({ other: true });
});

test('withOwnVote leaves a revealed or already saved vote alone', () => {
  const revealed = { votesRevealed: true, voted: {} };
  const saved = { votesRevealed: false, voted: { me: true } };
  expect(withOwnVote(revealed, 'me')).toBe(revealed);
  expect(withOwnVote(saved, 'me')).toBe(saved);
});
