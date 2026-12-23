import { useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { HEARTBEAT_MS, getAwayIds } from '@/lib/room-shared';

// Someone goes away by falling silent, so no snapshot announces it
const RECHECK_MS = 15_000;

/**
 * Sends this participant's heartbeat, so absent people stop blocking the round, and returns who is away.
 * The set only changes when someone goes away or comes back, so heartbeats don't re-render the room.
 */
export function usePresence(roomId: string, userId: string | null, inRoom: boolean): ReadonlySet<string> {
  const [away, setAway] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!userId || !inRoom) return;
    const ref = doc(db, 'rooms', roomId, 'live', 'presence');

    let presence: Record<string, unknown> | undefined;
    const recheck = () => {
      const next = getAwayIds(presence);
      setAway((current) => (current.size === next.size && [...next].every((id) => current.has(id)) ? current : next));
    };
    const unsubscribe = onSnapshot(
      ref,
      (snapshot) => {
        presence = snapshot.data();
        recheck();
      },
      (error) => console.error('Presence subscription error:', error)
    );
    const recheckTimer = setInterval(recheck, RECHECK_MS);

    const beat = () => {
      setDoc(ref, { [userId]: serverTimestamp() }, { merge: true }).catch(() => {});
    };
    const beatWhenVisible = () => {
      if (document.visibilityState === 'visible') beat(); // timers may have been paused in the background
    };
    beat();
    const beatTimer = setInterval(beat, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', beatWhenVisible);

    return () => {
      unsubscribe();
      clearInterval(recheckTimer);
      clearInterval(beatTimer);
      document.removeEventListener('visibilitychange', beatWhenVisible);
    };
  }, [roomId, userId, inRoom]);

  return away;
}
