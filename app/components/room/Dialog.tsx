'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import Icon from './Icon';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Pinned below the scrolling content */
  footer?: ReactNode;
  /** Tailwind max-width class */
  width?: string;
}

/** Modal shell for the room: closes on Escape or a click outside, and gives focus back when it closes. */
export default function Dialog({ title, onClose, children, footer, width = 'max-w-sm' }: DialogProps) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  // Keep the latest onClose in a ref so the parent's inline arrow doesn't re-run the focus effect each render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`panel flex max-h-[90dvh] w-full flex-col shadow-2xl ${width}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 py-3 pl-5 pr-3">
          <h2 id={titleId} className="text-lg font-semibold text-ink">{title}</h2>
          <button ref={closeRef} type="button" onClick={onClose} className="btn btn-ghost btn-icon focus-ring" aria-label="Close">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}
