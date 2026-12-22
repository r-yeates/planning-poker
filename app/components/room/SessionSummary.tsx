'use client';

import { useMemo, useState } from 'react';
import type { RoundResult } from '@/lib/firebase';
import Dialog from './Dialog';
import { TicketBadge, TicketLink } from './TicketPanel';

interface SessionSummaryProps {
  roomCode: string;
  history: RoundResult[];
  onClose: () => void;
}

/** "5×2, 8×1" in vote order */
function voteBreakdown(round: RoundResult): string {
  const counts = new Map<string, number>();
  Object.values(round.votes || {}).forEach(({ value }) => counts.set(String(value), (counts.get(String(value)) || 0) + 1));
  return [...counts.entries()].map(([value, count]) => (count > 1 ? `${value}×${count}` : value)).join(', ');
}

const columns = ['Ticket', 'Key', 'URL', 'Final estimate', 'Votes', 'Completed'];

function rowsFor(history: RoundResult[]): string[][] {
  return history.map((r) => [
    r.ticket?.title ?? '(no ticket)',
    r.ticket?.key ?? '',
    r.ticket?.url ?? '',
    r.finalEstimate === null ? '' : String(r.finalEstimate),
    voteBreakdown(r),
    new Date(r.completedAt).toLocaleString(),
  ]);
}

/** Quote for CSV and neutralise spreadsheet formulas (=, +, -, @) in user-supplied text. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export default function SessionSummary({ roomCode, history, onClose }: SessionSummaryProps) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const totals = useMemo(() => {
    const estimated = history.filter((r) => r.finalEstimate !== null);
    const points = estimated.reduce((sum, r) => sum + (typeof r.finalEstimate === 'number' ? r.finalEstimate : 0), 0);
    const hasNumeric = estimated.some((r) => typeof r.finalEstimate === 'number');
    return { estimated: estimated.length, unestimated: history.length - estimated.length, points, hasNumeric };
  }, [history]);

  const copyTable = async () => {
    // Tab-separated pastes as a table into Sheets, Excel, Confluence and Jira
    const text = [columns, ...rowsFor(history)].map((row) => row.map((c) => c.replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setCopyFailed(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  };

  const downloadCsv = () => {
    const csv = [columns, ...rowsFor(history)].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `sprintro-${roomCode}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tiles = [
    { label: 'Estimated', value: totals.estimated, tone: 'text-positive-ink' },
    { label: 'Skipped', value: totals.unestimated, tone: 'text-ink' },
    { label: 'Total points', value: totals.hasNumeric ? totals.points : '—', tone: 'text-accent-ink' },
  ];

  return (
    <Dialog
      title="Session Summary"
      onClose={onClose}
      width="max-w-3xl"
      footer={
        <>
          {copyFailed && (
            <span role="alert" className="mr-auto text-xs text-danger-ink">Couldn&apos;t copy. Use Download CSV instead.</span>
          )}
          <button onClick={copyTable} disabled={history.length === 0} className="btn btn-outline focus-ring">
            {copied ? 'Copied!' : 'Copy as table'}
          </button>
          <button onClick={downloadCsv} disabled={history.length === 0} className="btn btn-primary focus-ring">
            Download CSV
          </button>
        </>
      }
    >
      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        {tiles.map(({ label, value, tone }) => (
          <div key={label} className="rounded-xl bg-surface-sunken p-3">
            <div className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</div>
            <div className="text-xs text-muted">{label}</div>
          </div>
        ))}
      </div>

      {history.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">
          No rounds yet. Reveal votes and save an estimate to build the summary.
        </p>
      ) : (
        <table className="w-full table-fixed text-sm">
          <thead className="sticky top-0 bg-surface">
            <tr className="border-b border-border text-left text-xs text-muted">
              <th className="py-2 pr-2 font-medium">Ticket</th>
              <th className="w-20 px-2 py-2 text-center font-medium">Estimate</th>
              <th className="hidden w-32 px-2 py-2 font-medium sm:table-cell">Votes</th>
              <th className="hidden w-20 py-2 pl-2 text-right font-medium sm:table-cell">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {history.map((round, i) => (
              <tr key={`${round.completedAt}-${i}`}>
                <td className="py-2.5 pr-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {round.ticket && <TicketBadge ticket={round.ticket} />}
                    <span className="truncate text-ink">{round.ticket?.title ?? <em className="text-muted">No ticket</em>}</span>
                    {round.ticket?.url && <TicketLink url={round.ticket.url} />}
                  </div>
                </td>
                <td className="px-2 py-2.5 text-center">
                  {round.finalEstimate === null ? (
                    <span className="text-xs text-muted">skipped</span>
                  ) : (
                    <span className="chip border-positive-line bg-positive-soft font-bold text-positive-ink">{round.finalEstimate}</span>
                  )}
                </td>
                <td className="hidden px-2 py-2.5 text-muted sm:table-cell">{voteBreakdown(round)}</td>
                <td className="hidden whitespace-nowrap py-2.5 pl-2 text-right text-xs text-muted sm:table-cell">
                  {new Date(round.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Dialog>
  );
}
