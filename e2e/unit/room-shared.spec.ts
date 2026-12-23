import { test, expect } from '@playwright/test';
import {
  canRemove,
  canRunRoom,
  getActiveVoterIds,
  getAwayIds,
  getNudgeTargets,
  nextHostCandidates,
  presenceMs,
  PRESENCE_TIMEOUT_MS,
  withOwnRole,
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

test('getAwayIds lists stopped heartbeats, and treats missing or pending ones as here', () => {
  expect(getAwayIds(undefined, NOW)).toEqual(new Set());
  const presence = { fresh: NOW - 1_000, pending: null, gone: NOW - PRESENCE_TIMEOUT_MS };
  expect(getAwayIds(presence, NOW)).toEqual(new Set(['gone']));
});

test('getActiveVoterIds excludes spectators and absent participants', () => {
  const room = {
    participants: {
      host: { role: 'voter' },
      watcher: { role: 'spectator' },
      away: { role: 'voter' },
      fresh: { role: 'voter' },
    },
  };
  expect(getActiveVoterIds(room, new Set(['away'])).sort()).toEqual(['fresh', 'host']);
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
    voted: { done: true },
  };
  expect(getNudgeTargets(room, 'host', new Set(['away']))).toEqual(['slow']);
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
  const candidates = (...away: string[]) => nextHostCandidates({ participants }, 'host', new Set(away));

  expect(candidates()).toEqual(['co', 'co2']);
  expect(candidates('co')).toEqual(['co2']);
  expect(candidates('co', 'co2')).toEqual(['guest']);
  expect(candidates('co', 'co2', 'guest')).toEqual(['co', 'co2']);
  expect(nextHostCandidates({ participants: { host: HOST, guest: GUEST } }, 'host', new Set(['guest']))).toEqual(['guest']);
  expect(nextHostCandidates({ participants: { host: HOST } }, 'host', new Set())).toEqual([]);
});

test('withOwnRole changes only this user, without touching the original', () => {
  const room = { participants: { me: { name: 'Me', role: 'voter' }, other: { name: 'Other', role: 'voter' } } };
  expect(withOwnRole(room, 'me', 'spectator').participants).toEqual({
    me: { name: 'Me', role: 'spectator' },
    other: { name: 'Other', role: 'voter' },
  });
  expect(room.participants.me.role).toBe('voter');
  expect(withOwnRole(room, 'me', 'voter')).toBe(room);
  expect(withOwnRole(room, 'gone', 'spectator')).toBe(room);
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
