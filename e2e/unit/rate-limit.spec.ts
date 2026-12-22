import { test, expect } from '@playwright/test';
import { checkRateLimit, peekRateLimit, resetRateLimits } from '../../lib/rate-limit';

test.beforeEach(() => resetRateLimits());

test('allows up to the limit then blocks with a retry hint', () => {
  const now = 1_000_000;
  for (let i = 0; i < 5; i++) expect(checkRateLimit('u:a:vote', 5, now + i).allowed).toBe(true);
  const blocked = checkRateLimit('u:a:vote', 5, now + 10);
  expect(blocked.allowed).toBe(false);
  expect(blocked.retryAfterSec).toBeGreaterThan(0);
  expect(blocked.retryAfterSec).toBeLessThanOrEqual(60);
});

test('limits are per key and recover after the window', () => {
  const now = 2_000_000;
  for (let i = 0; i < 3; i++) checkRateLimit('u:a:join', 3, now);
  expect(checkRateLimit('u:a:join', 3, now).allowed).toBe(false);
  expect(checkRateLimit('u:b:join', 3, now).allowed).toBe(true);
  expect(checkRateLimit('u:a:join', 3, now + 61_000).allowed).toBe(true);
});

test('peeking does not use up the limit', () => {
  const now = 3_000_000;
  for (let i = 0; i < 5; i++) expect(peekRateLimit('pw:ROOM:a', 1, now).allowed).toBe(true);
  checkRateLimit('pw:ROOM:a', 1, now);
  expect(peekRateLimit('pw:ROOM:a', 1, now).allowed).toBe(false);
});

test('a longer window outlives the cleanup of shorter ones', () => {
  const now = 4_000_000;
  const tenMinutes = 600_000;
  checkRateLimit('pw:ROOM:a', 1, now, tenMinutes);
  checkRateLimit('u:b:join', 5, now + 120_000); // triggers a cleanup
  expect(peekRateLimit('pw:ROOM:a', 1, now + 120_000, tenMinutes).allowed).toBe(false);
  expect(peekRateLimit('pw:ROOM:a', 1, now + tenMinutes, tenMinutes).allowed).toBe(true);
});
