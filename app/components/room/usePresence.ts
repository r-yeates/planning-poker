import { useEffect, useState } from 'react';
import { doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { HEARTBEAT_MS, getAwayIds, presenceMs } from '@/lib/room-shared';

/**
 * Sends this participant's heartbeat, so absent people stop blocking the round, and returns who is away.
 * Presence is fetched after each heartbeat, not listened to: a listener would bill every heartbeat to everyone
 * in the room. So someone can go away or come back up to a heartbeat before others see it; the server always
 * checks the current presence itself.
 */
export function usePresence(roomId: string, userId: string | null, connected: boolean): ReadonlySet<string> {
  const [away, setAway] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!userId || !connected) return;
    const ref = doc(db, 'rooms', roomId, 'live', 'presence');
    let cancelled = false;
    let inFlight = false; // offline, a write waits for the connection, so don't queue up more
    let lastBeat = 0;

    const beat = async () => {
      if (inFlight) return;
      inFlight = true;
      lastBeat = Date.now();
      try {
        // Refused if we sent one moments ago, for example before reloading. Who is here is still worth fetching.
        await setDoc(ref, { [userId]: serverTimestamp() }, { merge: true }).catch(() => {});
        if (cancelled) return;
        const presence = (await getDocFromServer(ref)).data();
        if (cancelled) return;
        // Our own heartbeat was stamped by the server moments ago, so this device's clock doesn't matter
        const next = getAwayIds(presence, presenceMs(presence?.[userId]) ?? Date.now());
        setAway((current) => (current.size === next.size && [...next].every((id) => current.has(id)) ? current : next));
      } catch {
        // Offline or no longer in the room; the next heartbeat tries again
      } finally {
        inFlight = false;
      }
    };
    const beatIfOverdue = () => {
      // Timers may have been paused in the background
      if (document.visibilityState === 'visible' && Date.now() - lastBeat >= HEARTBEAT_MS) beat();
    };
    beat();
    const beatTimer = setInterval(beat, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', beatIfOverdue);

    return () => {
      cancelled = true;
      clearInterval(beatTimer);
      document.removeEventListener('visibilitychange', beatIfOverdue);
    };
  }, [roomId, userId, connected]);

  return away;
}
