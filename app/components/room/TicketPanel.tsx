'use client';

import { memo, useState } from 'react';
import Icon from './Icon';
import { parseTicketLine, type Ticket, type TicketSource } from '@/lib/tickets';

const SOURCE_LABELS: Record<TicketSource, string> = {
  jira: 'Jira',
  github: 'GitHub',
  linear: 'Linear',
  link: 'Link',
};

/** Key + source chip, e.g. "Jira ABC-123". Shared by the backlog and the summary. */
export function TicketBadge({ ticket }: { ticket: Pick<Ticket, 'key' | 'source'> }) {
  if (!ticket.key && (!ticket.source || ticket.source === 'link')) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-surface-sunken px-1.5 py-0.5 font-mono text-xs font-semibold text-ink">
      {ticket.source && ticket.source !== 'link' && (
        <span className="font-sans font-medium text-muted">{SOURCE_LABELS[ticket.source]}</span>
      )}
      {ticket.key}
    </span>
  );
}

export function TicketLink({ url, className = '' }: { url: string; className?: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`focus-ring shrink-0 rounded text-muted hover:text-accent-ink ${className}`}
      title="Open ticket"
      aria-label="Open ticket in a new tab"
      onClick={(e) => e.stopPropagation()}
    >
      <Icon name="external" />
    </a>
  );
}

interface TicketPanelProps {
  ticket: Ticket | null | undefined;
  isAdmin: boolean;
  onSave: (text: string) => Promise<boolean>;
  /** e.g. "Ticket 3 of 12", shown next to the label when the room is stepping through a backlog */
  position?: string;
}

/** The ticket being estimated: the headline above the voting cards. */
function TicketPanel({ ticket, isAdmin, onSave, position }: TicketPanelProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const preview = draft.trim() ? parseTicketLine(draft) : null;

  const startEditing = () => {
    setDraft(ticket ? [ticket.url, ticket.key && !ticket.url ? ticket.key : '', ticket.title].filter(Boolean).join(' ') : '');
    setEditing(true);
  };

  const save = async (text: string) => {
    setSaving(true);
    const ok = await onSave(text);
    setSaving(false);
    if (ok) setEditing(false);
  };

  if (editing) {
    return (
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          save(draft);
        }}
      >
        <label htmlFor="ticket-input" className="block text-sm text-muted">
          Paste a Jira, GitHub or Linear link, or type a title
        </label>
        <input
          id="ticket-input"
          autoFocus
          value={draft}
          maxLength={1000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
          placeholder="ABC-123 Add password reset"
          className="input"
        />
        {preview && (
          <div className="flex items-center gap-1.5 min-w-0 text-xs text-muted">
            <TicketBadge ticket={preview} />
            <span className="truncate">{preview.title}</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button type="submit" disabled={saving} className="btn btn-primary focus-ring">
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)} className="btn btn-ghost focus-ring">
            Cancel
          </button>
          {ticket && (
            <button type="button" disabled={saving} onClick={() => save('')} className="btn btn-ghost focus-ring ml-auto text-danger-ink">
              Clear
            </button>
          )}
        </div>
      </form>
    );
  }

  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="font-medium">Current Ticket</span>
          {position && <span>· {position}</span>}
          {ticket && (
            <span className="flex items-center gap-2">
              <TicketBadge ticket={ticket} />
              {ticket.url && <TicketLink url={ticket.url} />}
            </span>
          )}
        </div>
        {ticket ? (
          <div className="line-clamp-3 break-words text-lg font-semibold text-ink">{ticket.title}</div>
        ) : (
          <div className="text-sm text-muted">
            {isAdmin ? 'Nothing set — add a ticket so everyone knows what they are estimating.' : 'No ticket set'}
          </div>
        )}
      </div>
      {isAdmin && (
        <button onClick={startEditing} className="btn btn-outline focus-ring shrink-0">
          {ticket ? 'Edit' : '+ Set ticket'}
        </button>
      )}
    </div>
  );
}

export default memo(TicketPanel);
