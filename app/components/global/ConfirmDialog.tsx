'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  destructive?: boolean;
}

/** In-app replacement for window.confirm. Render `dialog` once; `await confirm({...})` resolves to the choice. */
export function useConfirm(): { confirm: (options: ConfirmOptions) => Promise<boolean>; dialog: ReactNode } {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    resolverRef.current?.(ok);
    resolverRef.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback(
    (next: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolverRef.current?.(false);
        resolverRef.current = resolve;
        setOptions(next);
      }),
    []
  );

  useEffect(() => {
    if (!options) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') settle(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options, settle]);

  const dialog = options && (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-[60] p-4" onClick={() => settle(false)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="panel w-full max-w-sm p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-title" className="text-lg font-semibold text-ink">{options.title}</h2>
        {options.message && <p className="mt-2 text-sm text-muted">{options.message}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={() => settle(false)}
            className="btn btn-outline focus-ring"
          >
            Cancel
          </button>
          <button
            autoFocus
            onClick={() => settle(true)}
            className={`btn focus-ring ${options.destructive ? 'btn-danger' : 'btn-primary'}`}
          >
            {options.confirmLabel ?? 'Continue'}
          </button>
        </div>
      </div>
    </div>
  );

  return { confirm, dialog };
}
