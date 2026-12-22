'use client';

import { Analytics, type BeforeSendEvent } from '@vercel/analytics/next';

// A room code is enough to open a room, so it must never reach analytics.
// Defined outside the component so its identity is stable between renders.
const redactRoomCode = (event: BeforeSendEvent): BeforeSendEvent => ({
  ...event,
  url: event.url.replace(/\/room\/[^/?#]+/, '/room/[roomCode]'),
});

export default function SiteAnalytics() {
  return <Analytics beforeSend={redactRoomCode} />;
}
