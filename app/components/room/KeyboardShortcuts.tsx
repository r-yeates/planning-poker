'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Dialog from './Dialog';

interface KeyboardShortcutsProps {
  isAdmin: boolean;
  isSpectator: boolean;
  onQuickVote: (value: number | string) => void;
  onRevealVotes: () => void;
  onNewRound: () => void;
  onToggleSpectator: () => void;
  availableValues: (number | string)[];
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function Shortcut({ keys, children }: { keys: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[32px] items-center justify-between gap-3 text-sm text-muted">
      <span>{children}</span>
      <kbd className="kbd">{keys}</kbd>
    </div>
  );
}

export default function KeyboardShortcuts({
  isAdmin,
  isSpectator,
  onQuickVote,
  onRevealVotes,
  onNewRound,
  onToggleSpectator,
  availableValues
}: KeyboardShortcutsProps) {
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      // Leave browser and system shortcuts alone: Cmd/Ctrl+R must reload, not reveal the votes
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.repeat) return; // holding a key down counts as one press

      // Don't trigger shortcuts when typing in a field or picking from a dropdown
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }

      // Convert key to uppercase for consistency
      const key = e.key.toUpperCase();

      // Don't act on the room behind an open dialog. H still closes the help; dialogs handle Escape themselves.
      const closingHelp = showHelp && key === 'H';
      if (!closingHelp && document.querySelector('[role="dialog"], [role="alertdialog"]')) return;

      switch (key) {
        case 'H':
          e.preventDefault();
          setShowHelp(!showHelp);
          break;

        case 'R':
          if (isAdmin) {
            e.preventDefault();
            onRevealVotes();
          }
          break;

        case 'N':
          if (isAdmin) {
            e.preventDefault();
            onNewRound();
          }
          break;

        case 'S':
          e.preventDefault();
          onToggleSpectator();
          break;

        default:
          // Handle number keys for voting (1-9, 0)
          if (!isSpectator && /^[0-9]$/.test(key)) {
            const index = key === '0' ? 9 : parseInt(key) - 1; // 0 maps to index 9
            if (index < availableValues.length) {
              e.preventDefault();
              onQuickVote(availableValues[index]);
            }
          }
          break;
      }
    };

    // Add event listener
    document.addEventListener('keydown', handleKeyPress);

    // Cleanup
    return () => {
      document.removeEventListener('keydown', handleKeyPress);
    };
  }, [showHelp, isAdmin, isSpectator, onQuickVote, onRevealVotes, onNewRound, onToggleSpectator, availableValues]);

  // Don't render anything if help is not shown
  if (!showHelp) return null;

  return (
    <Dialog title="Keyboard Shortcuts" onClose={() => setShowHelp(false)} width="max-w-md">
      <div className="space-y-5">
        {!isSpectator && (
          <Section title="Voting">
            <div className="grid grid-cols-5 gap-2">
              {availableValues.slice(0, 10).map((value, index) => (
                <div key={value} className="flex flex-col items-center gap-1.5 rounded-xl bg-surface-sunken py-2">
                  <span className="text-base font-bold text-ink"><span className="sr-only">Vote </span>{value}</span>
                  <kbd className="kbd">{index === 9 ? '0' : index + 1}</kbd>
                </div>
              ))}
            </div>
          </Section>
        )}

        <Section title="General">
          <Shortcut keys="S">Toggle spectator mode</Shortcut>
          <Shortcut keys="H">Show/hide this help</Shortcut>
          <Shortcut keys="Esc">Close dialogs</Shortcut>
        </Section>

        {isAdmin && (
          <Section title="Admin Only">
            <Shortcut keys="R">Reveal votes</Shortcut>
            <Shortcut keys="N">Skip to next ticket / new round</Shortcut>
          </Section>
        )}
      </div>
    </Dialog>
  );
}
