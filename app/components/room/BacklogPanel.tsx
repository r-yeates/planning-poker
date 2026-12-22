'use client';

import { memo, useMemo, useState } from 'react';
import { parseTicketList, MAX_BACKLOG, type Ticket } from '@/lib/tickets';
import type { RoundResult } from '@/lib/firebase';
import Icon from './Icon';
import { TicketBadge, TicketLink } from './TicketPanel';
import { useConfirm } from '@/app/components/global/ConfirmDialog';

interface BacklogPanelProps {
  backlog: Ticket[];
  ticketIndex: number | null;
  history: RoundResult[];
  isAdmin: boolean;
  /** Votes have been cast in an unrevealed round, so switching tickets would discard them */
  roundInProgress: boolean;
  onAdd: (text: string, mode: 'append' | 'replace') => Promise<boolean>;
  onRemove: (ticketId: string) => void;
  onGoTo: (index: number) => void;
}

function BacklogPanel({ backlog, ticketIndex, history, isAdmin, roundInProgress, onAdd, onRemove, onGoTo }: BacklogPanelProps) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const parsed = useMemo(() => parseTicketList(draft), [draft]);
  const { confirm, dialog: confirmDialog } = useConfirm();

  // Latest recorded estimate per ticket id
  const estimates = useMemo(() => {
    const map = new Map<string, number | string>();
    history.forEach((r) => {
      if (r.ticket && r.finalEstimate !== null) map.set(r.ticket.id, r.finalEstimate);
    });
    return map;
  }, [history]);

  if (!isAdmin && backlog.length === 0) return null;

  const goTo = async (index: number) => {
    if (!isAdmin || index === ticketIndex) return;
    if (roundInProgress && !(await confirm({ title: 'Switch tickets?', message: 'Votes have been cast for the current ticket. Switching discards them.', confirmLabel: 'Switch', destructive: true }))) return;
    onGoTo(index);
  };

  const submit = async (mode: 'append' | 'replace') => {
    if (mode === 'replace' && backlog.length > 0 && !(await confirm({ title: 'Replace backlog?', message: `This replaces all ${backlog.length} tickets in the backlog.`, confirmLabel: 'Replace', destructive: true }))) return;
    setSaving(true);
    const ok = await onAdd(draft, mode);
    setSaving(false);
    if (ok) {
      setDraft('');
      setAdding(false);
    }
  };

  const nextIndex = ticketIndex === null ? 0 : ticketIndex + 1;
  const overLimit = backlog.length + parsed.length > MAX_BACKLOG;

  return (
    <div>
      {confirmDialog}
      <div className="flex items-center justify-between gap-2 p-3 pl-4">
        <h3 className="text-base font-semibold text-ink">
          Backlog {backlog.length > 0 && <span className="text-xs font-normal text-muted">({estimates.size}/{backlog.length} estimated)</span>}
        </h3>
        {isAdmin && (
          <div className="flex shrink-0 items-center">
            <button
              onClick={() => ticketIndex !== null && goTo(ticketIndex - 1)}
              disabled={ticketIndex === null || ticketIndex === 0}
              className="btn btn-ghost btn-icon focus-ring"
              title="Previous ticket"
              aria-label="Previous ticket"
            >
              <Icon name="chevronLeft" />
            </button>
            <button
              onClick={() => goTo(nextIndex)}
              disabled={nextIndex >= backlog.length}
              className="btn btn-ghost btn-icon focus-ring"
              title="Next ticket"
              aria-label="Next ticket"
            >
              <Icon name="chevronRight" />
            </button>
            <button onClick={() => setAdding(!adding)} aria-expanded={adding} className="btn btn-ghost focus-ring px-2 text-accent-ink">
              {adding ? 'Close' : '+ Add'}
            </button>
          </div>
        )}
      </div>

      {backlog.length > 0 && (
        <div
          role="progressbar"
          aria-label="Backlog estimated"
          aria-valuemin={0}
          aria-valuemax={backlog.length}
          aria-valuenow={estimates.size}
          className="mx-4 mb-3 h-1.5 overflow-hidden rounded-full bg-surface-hover"
        >
          <div className="h-full rounded-full bg-positive transition-[width]" style={{ width: `${Math.min(100, (estimates.size / backlog.length) * 100)}%` }} />
        </div>
      )}

      {adding && (
        <div className="space-y-2 border-y border-border p-3">
          <textarea
            autoFocus
            aria-label="Tickets to add, one per line"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={5}
            placeholder={'One ticket per line, e.g.\nhttps://acme.atlassian.net/browse/ABC-123\nABC-124 Add password reset\nhttps://github.com/acme/web/issues/42'}
            className="input font-mono text-xs"
          />
          <div className={`text-xs ${overLimit ? 'text-danger-ink' : 'text-muted'}`}>
            {parsed.length} ticket{parsed.length === 1 ? '' : 's'} detected{overLimit && ` — the backlog is limited to ${MAX_BACKLOG}`}
          </div>
          <div className="flex gap-2">
            <button onClick={() => submit('append')} disabled={saving || parsed.length === 0 || overLimit} className="btn btn-primary focus-ring">
              Add to backlog
            </button>
            {backlog.length > 0 && (
              <button onClick={() => submit('replace')} disabled={saving || parsed.length === 0 || parsed.length > MAX_BACKLOG} className="btn btn-outline focus-ring">
                Replace
              </button>
            )}
          </div>
        </div>
      )}

      {backlog.length === 0 ? (
        <p className="px-4 pb-4 pt-1 text-sm text-muted">Paste your sprint’s tickets to step through them one by one.</p>
      ) : (
        <ol className="max-h-80 space-y-1 overflow-y-auto px-2 pb-2">
          {backlog.map((ticket, index) => {
            const isCurrent = index === ticketIndex;
            const estimate = estimates.get(ticket.id);
            return (
              <li
                key={ticket.id}
                className={`group flex min-h-[44px] items-center gap-2 rounded-xl border px-2 py-1.5 text-sm ${
                  isCurrent ? 'border-accent-line bg-accent-soft' : `border-transparent ${isAdmin ? 'cursor-pointer hover:bg-surface-hover' : ''}`
                }`}
                onClick={() => goTo(index)}
                aria-current={isCurrent ? 'true' : undefined}
              >
                <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted">{index + 1}</span>
                <div
                  className="focus-ring flex min-w-0 flex-1 items-center gap-1.5 rounded"
                  role={isAdmin ? 'button' : undefined}
                  tabIndex={isAdmin ? 0 : undefined}
                  onKeyDown={isAdmin ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      goTo(index);
                    }
                  } : undefined}
                >
                  <TicketBadge ticket={ticket} />
                  <span title={ticket.title} className={`truncate ${isCurrent ? 'font-medium text-accent-ink' : 'text-ink'}`}>{ticket.title}</span>
                </div>
                {estimate !== undefined && (
                  <span className="chip border-positive-line bg-positive-soft font-bold text-positive-ink">{estimate}</span>
                )}
                {ticket.url && <TicketLink url={ticket.url} />}
                {isAdmin && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(ticket.id);
                    }}
                    className="focus-ring shrink-0 rounded p-1 text-muted hover:text-danger-ink focus:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0"
                    title="Remove from backlog"
                    aria-label={`Remove ${ticket.title} from backlog`}
                  >
                    <Icon name="close" />
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export default memo(BacklogPanel);
