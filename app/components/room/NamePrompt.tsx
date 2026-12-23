'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MAX_NAME_LENGTH, readSavedName } from '@/lib/join-form';
import PlayingCard from './PlayingCard';

export interface JoinDetails {
  name: string;
  password?: string;
  spectator: boolean;
}

interface NamePromptProps {
  roomCode: string;
  onSubmit: (details: JoinDetails) => void;
  requiresPassword?: boolean;
  joinError?: string;
  isLoading?: boolean;
}

/** The form for joining a room. Only rendered once the room has been looked up, so never on the server. */
export default function NamePrompt({ roomCode, onSubmit, requiresPassword, joinError, isLoading }: NamePromptProps) {
  const [name, setName] = useState(readSavedName);
  const [password, setPassword] = useState('');
  const [spectator, setSpectator] = useState(false);
  const [hadSavedName] = useState(name !== '');

  const incomplete = !name.trim() || (!!requiresPassword && !password.trim());

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (incomplete || isLoading) return;
    onSubmit({ name: name.trim(), password: password.trim() || undefined, spectator });
  };

  return (
    <div className="fixed inset-0 overflow-y-auto bg-canvas">
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="panel w-full max-w-md p-6 shadow-xl shadow-slate-900/5 sm:p-8">
          <div aria-hidden="true" className="mb-5 flex">
            <span className="-rotate-12"><PlayingCard state="down" /></span>
            <span className="-ml-3 rotate-6"><PlayingCard state="up" value="5" /></span>
          </div>
          <h1 className="text-2xl font-bold text-ink">{requiresPassword ? 'Enter Name & Password' : 'Enter Your Name'}</h1>
          <p className="mb-6 mt-1 text-sm text-muted">
            You&apos;re joining planning poker room <span className="font-mono font-bold text-ink">{roomCode}</span>.
            {requiresPassword && ' It is password-protected.'}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            {joinError && (
              <div role="alert" className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger-ink">{joinError}</div>
            )}

            <div>
              <label htmlFor="join-name" className="mb-1.5 block text-sm font-medium text-ink">Name</label>
              <input
                id="join-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                maxLength={MAX_NAME_LENGTH}
                className="input py-3 text-base"
                disabled={isLoading}
                autoFocus={!hadSavedName || !requiresPassword}
              />
            </div>
            {requiresPassword && (
              <div>
                <label htmlFor="join-password" className="mb-1.5 block text-sm font-medium text-ink">Password (required)</label>
                <input
                  id="join-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Room password"
                  className="input py-3 text-base"
                  disabled={isLoading}
                  autoFocus={hadSavedName}
                />
              </div>
            )}
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={spectator}
                onChange={(e) => setSpectator(e.target.checked)}
                disabled={isLoading}
                className="focus-ring mt-0.5 h-4 w-4 shrink-0"
              />
              <span>
                <span className="font-medium text-ink">Join as a spectator</span>
                <span className="block text-muted">Watch without voting. You can switch later.</span>
              </span>
            </label>
            <button type="submit" className="btn btn-primary focus-ring w-full py-3 text-base" disabled={isLoading || incomplete}>
              {isLoading ? 'Joining...' : 'Join Room'}
            </button>
          </form>
          <Link href="/" className="focus-ring mx-auto mt-4 block w-fit rounded text-sm text-muted underline-offset-2 hover:text-ink hover:underline">
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
