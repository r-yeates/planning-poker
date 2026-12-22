'use client';

import { memo } from 'react';

interface SettingSwitchProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: () => void;
  /** Colour of the switch when on; "danger" is used for destructive settings such as locking the room. */
  tone?: 'default' | 'danger';
}

/** A labelled on/off setting row. The whole row is a label, so the hit area is the full 44px-high row. */
const SettingSwitch = ({ label, description, checked, onChange, tone = 'default' }: SettingSwitchProps) => (
  <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-1.5">
    <span className="min-w-0 flex-1">
      <span className="block text-sm font-medium text-ink">{label}</span>
      <span className="block text-xs text-muted">{description}</span>
    </span>
    <button
      type="button"
      onClick={onChange}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`focus-ring relative inline-flex h-6 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
        checked ? (tone === 'danger' ? 'bg-danger' : 'bg-accent') : 'bg-border-strong'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  </label>
);

export default memo(SettingSwitch);
