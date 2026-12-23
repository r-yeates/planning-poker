'use client';

import { memo } from 'react';
import type { Room } from '@/lib/firebase';
import { ESTIMATION_SCALES, type ScaleType } from '@/lib/estimation-scales';
import Icon from './Icon';
import SettingSwitch from './SettingSwitch';

interface HostSettingsProps {
  room: Room;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onChangeScale: (scale: ScaleType) => void;
  onToggleAutoReveal: () => void;
  onToggleAnonymous: () => void;
  onToggleTooltips: () => void;
  onToggleConfetti: () => void;
  onToggleLock: () => void;
}

/** Collapsible room settings, for the host and co-hosts. */
function HostSettings({
  room,
  collapsed,
  onToggleCollapsed,
  onChangeScale,
  onToggleAutoReveal,
  onToggleAnonymous,
  onToggleTooltips,
  onToggleConfetti,
  onToggleLock,
}: HostSettingsProps) {
  return (
    <div className="border-t border-border">
      <h3>
        <button
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          className="focus-ring flex min-h-[44px] w-full items-center justify-between rounded-b-2xl px-4 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-hover"
        >
          Room Settings
          <Icon name="chevronDown" className={`h-4 w-4 text-muted transition-transform ${collapsed ? '' : 'rotate-180'}`} />
        </button>
      </h3>

      {!collapsed && (
        <div className="space-y-1 px-4 pb-3 pt-1">
          <div className="space-y-1.5 pb-2">
            <label htmlFor="estimation-scale" className="block text-sm font-medium text-ink">
              Estimation Scale
            </label>
            <select id="estimation-scale" value={room.scaleType || 'fibonacci'} onChange={(e) => onChangeScale(e.target.value as ScaleType)} className="input">
              {Object.values(ESTIMATION_SCALES).map((scale) => (
                <option key={scale.type} value={scale.type}>
                  {scale.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted">Changing the scale clears the current votes</p>
          </div>

          <SettingSwitch label="Auto-reveal votes" description="Auto-show when everyone votes" checked={!!room.autoReveal} onChange={onToggleAutoReveal} />
          <SettingSwitch label="Anonymous voting" description="Hides names and who cast each vote. Can't be turned off during a round with votes" checked={!!room.anonymousVoting} onChange={onToggleAnonymous} />
          <SettingSwitch label="Card tooltips" description="Show card descriptions" checked={!!room.showTooltips} onChange={onToggleTooltips} />
          <SettingSwitch label="Confetti celebrations" description="Show confetti on reveal" checked={!!room.confettiEnabled} onChange={onToggleConfetti} />
          <SettingSwitch label="Lock room" description="Prevent new participants from joining" checked={!!room.isLocked} onChange={onToggleLock} tone="danger" />
        </div>
      )}
    </div>
  );
}

export default memo(HostSettings);
