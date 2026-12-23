import { VOTING_CARD_ROW, VOTING_CARD_SIZE } from './VotingCards';

const BLOCK = 'bg-surface-hover animate-pulse';

/** Placeholder with the same layout and sizes as the room, so nothing jumps when it loads. */
export default function RoomSkeleton() {
  return (
    <div className="min-h-screen bg-canvas p-4 sm:px-8 sm:py-6" role="status" aria-label="Loading room">
      <div className="mx-auto mb-4 flex max-w-7xl flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:mb-6">
        <div className="flex items-center gap-2.5">
          <div className={`${BLOCK} h-8 w-8 rounded-lg`} />
          <div className={`${BLOCK} h-8 w-24 rounded-lg`} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {['w-10', 'w-10 sm:w-24', 'w-28 sm:w-40', 'w-10 sm:w-24', 'w-10 sm:w-24'].map((width, i) => (
            <div key={i} className={`${BLOCK} h-10 rounded-xl ${width}`} />
          ))}
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-4 lg:grid-cols-4 lg:gap-6">
        <div className="order-2 min-w-0 space-y-4 lg:order-1 lg:col-span-1">
          <div className="panel">
            <div className="p-4">
              <div className="mb-2.5 flex h-5 items-center justify-between">
                <div className={`${BLOCK} h-4 w-28 rounded-lg`} />
                <div className={`${BLOCK} h-4 w-14 rounded-lg`} />
              </div>
              <div className={`${BLOCK} h-2 rounded-full`} />
            </div>
            <div className="flex h-[45px] items-center border-t border-border px-4">
              <div className={`${BLOCK} h-4 w-28 rounded-lg`} />
            </div>
          </div>

          <div className="panel">
            <div className="flex gap-1 border-b border-border px-2 pt-1">
              {[0, 1].map((i) => (
                <div key={i} className="flex h-11 flex-1 items-center justify-center">
                  <div className={`${BLOCK} h-4 w-14 rounded-lg`} />
                </div>
              ))}
            </div>
            <div className="p-3">
              <div className="mb-3 flex h-6 items-center px-1">
                <div className={`${BLOCK} h-5 w-32 rounded-lg`} />
              </div>
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-center gap-3 rounded-xl border border-transparent bg-surface-sunken p-2.5">
                    <div className={`${BLOCK} h-10 w-10 shrink-0 rounded-full`} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className={`${BLOCK} h-4 w-3/4 rounded-lg`} />
                      <div className={`${BLOCK} h-3 w-1/2 rounded-lg`} />
                    </div>
                    <div className={`${BLOCK} h-12 w-9 shrink-0 rounded-lg`} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="order-1 flex min-w-0 flex-col gap-4 lg:order-2 lg:col-span-3">
          {/* Phone and tablet strip of who has voted */}
          <div className="flex gap-3 py-1 lg:hidden">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col items-center">
                <div className={`${BLOCK} h-12 w-9 rounded-lg`} />
                <div className={`${BLOCK} relative -mt-2.5 h-7 w-7 rounded-full ring-2 ring-canvas`} />
              </div>
            ))}
          </div>

          <div className="panel p-4 sm:p-6">
            <div className="mb-4 flex h-6 items-center">
              <div className={`${BLOCK} h-5 w-36 rounded-lg`} />
            </div>
            <div className={VOTING_CARD_ROW}>
              {/* The default scale has 11 cards */}
              {Array.from({ length: 11 }, (_, i) => (
                <div key={i} data-testid="skeleton-card" className={`${BLOCK} ${VOTING_CARD_SIZE}`} />
              ))}
            </div>
          </div>
        </div>
      </div>
      <span className="sr-only">Loading room…</span>
    </div>
  );
}
