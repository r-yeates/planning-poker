'use client';

import { useEffect, useState } from 'react';
import { ESTIMATION_SCALES } from '@/lib/estimation-scales';
import { SPECIAL_VOTES } from '@/lib/room-shared';
import type { Room } from '@/lib/firebase';
import { computeStats } from '@/lib/vote-stats';

type Estimate = number | string;

interface EstimateControlsProps {
  room: Room;
  isAdmin: boolean;
  onFinalize: (estimate: Estimate | null, advance: boolean) => Promise<boolean>;
  onRevote: () => void;
  onSkip: () => void;
}

/** Shown after reveal: the host records the agreed estimate; everyone sees it once saved. */
export default function EstimateControls({ room, isAdmin, onFinalize, onRevote, onSkip }: EstimateControlsProps) {
  const options = ESTIMATION_SCALES[room.scaleType || 'fibonacci'].values.filter((v) => !SPECIAL_VOTES.includes(v));
  const suggested = computeStats(room)?.summary?.suggested ?? null;
  const history = room.roundHistory || [];
  const recorded = room.roundRecorded ? history[history.length - 1]?.finalEstimate ?? null : null;

  const [selected, setSelected] = useState<Estimate | null>(recorded ?? suggested);
  const [saving, setSaving] = useState(false);

  // A new reveal brings a new suggestion
  useEffect(() => {
    setSelected(recorded ?? suggested);
  }, [suggested, recorded]);

  const backlog = room.backlog || [];
  const index = room.ticketIndex ?? null;
  const hasNext = (index === null ? 0 : index + 1) < backlog.length;

  if (!isAdmin) {
    return recorded !== null ? (
      <div className="panel p-4 text-center text-sm text-ink">
        Final estimate: <span className="chip border-positive-line bg-positive-soft text-sm font-bold text-positive-ink">{recorded}</span>
      </div>
    ) : null;
  }

  const save = async (advance: boolean) => {
    if (selected === null) return;
    setSaving(true);
    await onFinalize(selected, advance);
    setSaving(false);
  };

  return (
    <div aria-busy={saving} className="panel space-y-4 p-4 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold text-ink">Final estimate</h3>
        {suggested !== null && <span className="text-xs text-muted">Suggested: {suggested}</span>}
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Final estimate">
        {options.map((value) => (
          <button
            key={String(value)}
            role="radio"
            aria-checked={selected === value}
            onClick={() => setSelected(value)}
            className={`focus-ring h-14 min-w-[2.75rem] rounded-lg border px-2 text-base font-bold transition-colors ${
              selected === value ? 'card-back' : 'border-border bg-surface-raised text-ink hover:border-accent hover:text-accent-ink'
            }`}
          >
            {value}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => save(true)} disabled={saving || selected === null} className="btn btn-positive focus-ring">
          {saving ? 'Saving…' : hasNext ? 'Save & next ticket' : 'Save & new round'}
        </button>
        <button onClick={() => save(false)} disabled={saving || selected === null || selected === recorded} className="btn btn-outline focus-ring">
          {recorded !== null ? 'Update' : 'Save'}
        </button>
        <span className="flex-1" />
        <button onClick={onRevote} disabled={saving} className="btn btn-outline focus-ring">Re-vote</button>
        <button onClick={onSkip} disabled={saving} className="btn btn-ghost focus-ring">{hasNext ? 'Skip to next' : 'New round'}</button>
      </div>
      {recorded !== null && <p role="status" className="text-xs text-positive-ink">Saved as {recorded}.</p>}
    </div>
  );
}
