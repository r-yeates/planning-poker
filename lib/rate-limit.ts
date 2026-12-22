/**
 * Sliding-window rate limiter for /api/room. State lives in this server instance's
 * memory, so on a multi-instance or serverless deploy it is a per-instance, best-effort
 * guard against floods; a hard global limit needs a shared store (Redis, Firestore).
 */

const WINDOW_MS = 60_000;
const MAX_KEYS = 5_000;

/** Requests allowed per window for each action; anything unlisted uses `default`. */
export const ACTION_LIMITS: Record<string, number> = {
  create: 5,
  join: 15,
  lookup: 30,
  vote: 60,
  setBacklog: 20,
  setTicket: 30,
  default: 120,
};

/** Cap per client IP for the actions that create state, accept passwords or reveal whether a room exists. */
export const IP_LIMITS: Record<string, number> = {
  create: 20,
  join: 60,
  lookup: 120, // a whole team may open the link from one office
};

/** Wrong room passwords allowed per client and room. Per client, so one person can't lock out everyone else. */
export const PASSWORD_FAILURE_LIMIT = 10;
export const PASSWORD_FAILURE_WINDOW_MS = 10 * 60_000;

const hits = new Map<string, { times: number[]; windowMs: number }>();
let lastSweep = 0;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

/** Reports whether `key` is within `limit` per window, without recording a hit. */
export function peekRateLimit(key: string, limit: number, now = Date.now(), windowMs = WINDOW_MS): RateLimitResult {
  const recent = (hits.get(key)?.times ?? []).filter((t) => now - t < windowMs);
  if (recent.length < limit) return { allowed: true, retryAfterSec: 0 };
  return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)) };
}

/** Records a hit for `key` and reports whether it is within `limit` per window. */
export function checkRateLimit(key: string, limit: number, now = Date.now(), windowMs = WINDOW_MS): RateLimitResult {
  const result = peekRateLimit(key, limit, now, windowMs);
  if (result.allowed) {
    const recent = (hits.get(key)?.times ?? []).filter((t) => now - t < windowMs);
    hits.set(key, { times: [...recent, now], windowMs });
  }
  // Keys can contain IP addresses, so expired ones are dropped promptly and not only when the map is large
  if (hits.size > MAX_KEYS || now - lastSweep >= WINDOW_MS) sweep(now);
  return result;
}

function sweep(now: number) {
  lastSweep = now;
  for (const [key, { times, windowMs }] of hits) {
    if (times.every((t) => now - t >= windowMs)) hits.delete(key);
  }
}

/** Test helper. */
export function resetRateLimits() {
  hits.clear();
  lastSweep = 0;
}
