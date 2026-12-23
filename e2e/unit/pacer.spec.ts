import { test, expect } from '@playwright/test';
import { createPacer } from '../../lib/pacer';

test('the first request goes at once and the next one waits', async () => {
  const pacer = createPacer(100);
  const start = Date.now();
  await pacer.wait();
  expect(Date.now() - start).toBeLessThan(50);
  pacer.mark();
  await pacer.wait();
  expect(Date.now() - start).toBeGreaterThanOrEqual(95);
});

test('flush releases a waiting request early', async () => {
  const pacer = createPacer(60_000);
  pacer.mark();
  const waiting = pacer.wait();
  pacer.flush();
  await waiting;
});
