'use client';

import { useEffect, useRef, useState } from 'react';
import type { useToasts } from '@/app/components/global/Toast';
import { NUDGE_COOLDOWN_MS } from '@/lib/room-shared';

interface UseNudgeOptions {
  /** `room.nudgedAt`; undefined until the room has loaded */
  nudgedAt: number | null | undefined;
  /** This person can still vote in the current round and hasn't */
  owesVote: boolean;
  toasts: Pick<ReturnType<typeof useToasts>, 'show' | 'dismiss'>;
}

/**
 * Reacts to the host's nudge. `activeNudge` identifies the nudge this person still has to answer, or is
 * null. `coolingDown` is true while the host has to wait before sending another.
 */
export function useNudge({ nudgedAt, owesVote, toasts: { show, dismiss } }: UseNudgeOptions) {
  const [activeNudge, setActiveNudge] = useState<number | null>(null);
  const [coolingDown, setCoolingDown] = useState(false);
  const previousRef = useRef<number | null | undefined>(undefined);
  const owesVoteRef = useRef(owesVote);
  owesVoteRef.current = owesVote;

  // Only a change counts, so joining or reloading doesn't replay an old nudge. Timed from when it
  // arrives, because this device's clock may not match the server's.
  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = nudgedAt;
    if (previous === undefined || nudgedAt === undefined || previous === nudgedAt) return;
    if (nudgedAt === null) {
      setCoolingDown(false);
      return;
    }
    if (owesVoteRef.current) setActiveNudge(nudgedAt);
    setCoolingDown(true);
  }, [nudgedAt]);

  useEffect(() => {
    if (!coolingDown) return;
    const timer = setTimeout(() => setCoolingDown(false), NUDGE_COOLDOWN_MS);
    return () => clearTimeout(timer);
  }, [coolingDown]);

  // Voting, spectating or the round ending answers it for good
  useEffect(() => {
    if (!owesVote) setActiveNudge(null);
  }, [owesVote]);

  useEffect(() => {
    if (activeNudge === null) return;
    const toast = show({
      kind: 'info',
      key: 'nudge',
      title: 'Your vote is needed',
      description: 'The host is waiting for your estimate',
      dismissLabel: 'Dismiss notification',
      duration: 8000,
    });
    // People who haven't voted are often in another tab, where the title is all they can see
    const title = document.title;
    document.title = '🔔 Your vote is needed';
    return () => {
      dismiss(toast);
      document.title = title;
    };
  }, [activeNudge, show, dismiss]);

  return { activeNudge, coolingDown };
}
