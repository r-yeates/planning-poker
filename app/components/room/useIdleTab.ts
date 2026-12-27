import { useEffect, useState } from 'react';

// Long enough that a nudge still reaches people working in another tab
const IDLE_TAB_MS = 30 * 60_000;

/**
 * True once this tab has been hidden for a while with no change to `activity`, until it is looked at again.
 * Forgotten tabs disconnect, because each one keeps using up the daily Firestore quota.
 */
export function useIdleTab(activity: unknown): boolean {
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'visible') setIdle(false);
      else timer = setTimeout(() => setIdle(true), IDLE_TAB_MS);
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [activity]);

  return idle;
}
