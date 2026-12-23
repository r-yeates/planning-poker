import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_ROOMS_PER_RUN = 500; // anything left over is picked up by the next run
const CONCURRENCY = 10;
const TIME_BUDGET_MS = 45_000; // stop starting new batches well before maxDuration

/**
 * Deletes rooms that have been idle past their `expiresAt`, including their votes, chat and
 * password hash. A Firestore TTL policy would leave those subcollections behind.
 * Vercel calls this daily (see vercel.json) and sends CRON_SECRET as a bearer token.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) console.error('CRON_SECRET is not set, so expired rooms are not being deleted');
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startedAt = Date.now();
  const db = adminDb();
  const expired = await db
    .collection('rooms')
    .where('expiresAt', '<=', Timestamp.now())
    .orderBy('expiresAt')
    .limit(MAX_ROOMS_PER_RUN)
    .select()
    .get();

  let deleted = 0;
  let failed = 0;
  for (let i = 0; i < expired.docs.length && Date.now() - startedAt < TIME_BUDGET_MS; i += CONCURRENCY) {
    const results = await Promise.allSettled(
      expired.docs.slice(i, i + CONCURRENCY).map(async ({ ref }) => {
        // Someone may have come back to the room since the query ran
        const expiresAt = (await ref.get()).get('expiresAt') as Timestamp | undefined;
        if (!expiresAt || expiresAt.toMillis() > Date.now()) return false;
        await db.recursiveDelete(ref);
        return true;
      })
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        failed++;
        console.error('Could not delete an expired room:', result.reason);
      } else if (result.value) {
        deleted++;
      }
    }
  }

  console.log(`Expired rooms: ${expired.size} found, ${deleted} deleted, ${failed} failed`);
  // A 500 makes the failed run stand out in Vercel's cron logs
  return NextResponse.json({ found: expired.size, deleted, failed }, { status: failed ? 500 : 200 });
}
