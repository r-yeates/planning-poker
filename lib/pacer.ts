/** Spaces out repeated requests: the first goes at once, later ones wait until `intervalMs` has passed. */
export function createPacer(intervalMs: number) {
  let readyAt = 0;
  let release: (() => void) | null = null;
  return {
    /** Resolves when the next request may go. Only one caller may wait at a time. */
    wait(): Promise<void> {
      const delay = readyAt - Date.now();
      if (delay <= 0) return Promise.resolve();
      return new Promise((resolve) => {
        const timer = setTimeout(() => release?.(), delay);
        release = () => {
          clearTimeout(timer);
          release = null;
          resolve();
        };
      });
    },
    /** Call as each request is sent. */
    mark() {
      readyAt = Date.now() + intervalMs;
    },
    /** Lets whoever is waiting go now. */
    flush() {
      readyAt = 0;
      release?.();
    },
  };
}
