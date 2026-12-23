'use client';

import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Dialog from './Dialog';
import Icon from './Icon';

interface ShareRoomModalProps {
  roomCode: string;
  hasPassword?: boolean;
  onClose: () => void;
}

export default function ShareRoomModal({ roomCode, hasPassword, onClose }: ShareRoomModalProps) {
  const [copied, setCopied] = useState(false);
  const shareUrl = `${window.location.origin}/room/${roomCode}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const el = document.createElement('input');
      el.value = shareUrl;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const handleShare = async () => {
    try {
      await navigator.share({ title: `Join planning poker room ${roomCode}`, url: shareUrl });
    } catch {
      // user cancelled
    }
  };

  return (
    <Dialog title="Invite to Room" onClose={onClose}>
      <div className="mb-4 text-center">
        <div className="mb-1 text-xs text-muted">Room Code</div>
        <div className="font-mono text-2xl font-bold tracking-widest text-ink">{roomCode}</div>
      </div>

      {/* Always on white: scanners struggle with inverted codes */}
      <div className="mx-auto mb-5 w-fit rounded-2xl border border-border bg-white p-4">
        <QRCodeSVG value={shareUrl} size={180} />
      </div>

      <div className="flex items-center gap-2 rounded-xl bg-surface-sunken p-1.5 pl-3">
        <span className="flex-1 truncate text-sm text-muted">{shareUrl}</span>
        <button onClick={handleCopy} className="btn btn-primary focus-ring shrink-0 px-3">
          <Icon name={copied ? 'check' : 'link'} />
          {copied ? 'Copied!' : 'Copy Link'}
        </button>
      </div>
      {canShare && (
        <button onClick={handleShare} className="btn btn-outline focus-ring mt-3 w-full">
          Share…
        </button>
      )}
      {hasPassword && (
        <p className="mt-3 flex items-start gap-2 text-sm text-muted">
          <Icon name="key" className="mt-0.5 h-4 w-4 text-warn-ink" />
          Guests also need the room password. It isn&apos;t part of the link, so send it to them too.
        </p>
      )}
      <div role="status" aria-live="polite" className="sr-only">
        {copied ? 'Link copied to clipboard' : ''}
      </div>
    </Dialog>
  );
}
