'use client';

import { useState, useEffect } from 'react';
import PlayingCard from './PlayingCard';

interface NamePromptProps {
  onSubmit: (name: string, password?: string) => void;
  requiresPassword?: boolean;
  passwordError?: string;
  isLoading?: boolean;
}

export default function NamePrompt({ onSubmit, requiresPassword, passwordError, isLoading }: NamePromptProps) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  // Clear local error when password error from parent changes
  useEffect(() => {
    if (passwordError) {
      setError('');
    }
  }, [passwordError]);

  // Initialize name from localStorage
  useEffect(() => {
    const savedName = localStorage.getItem('userName');
    if (savedName) {
      setName(savedName);
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!name.trim()) {
      setError('Please enter your name');
      return;
    }
    
    if (requiresPassword && !password.trim()) {
      setError('Please enter the room password');
      return;
    }
    
    setError(''); // Clear local errors
    
    // Store name in localStorage for future use
    localStorage.setItem('userName', name.trim());
    onSubmit(name.trim(), password.trim() || undefined);
  };

  return (
    <div className="fixed inset-0 overflow-y-auto bg-canvas">
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="panel w-full max-w-md p-6 shadow-xl shadow-slate-900/5 sm:p-8">
          <div aria-hidden="true" className="mb-5 flex">
            <span className="-rotate-12"><PlayingCard state="down" /></span>
            <span className="-ml-3 rotate-6"><PlayingCard state="up" value="5" /></span>
          </div>
          <h2 className="text-2xl font-bold text-ink">{requiresPassword ? 'Enter Name & Password' : 'Enter Your Name'}</h2>
          <p className="mb-6 mt-1 text-sm text-muted">
            {requiresPassword
              ? 'This room is password-protected. Please enter your name and the room password.'
              : 'Please enter your name to join the planning poker session.'}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            {(error || passwordError) && (
              <div role="alert" className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger-ink">{error || passwordError}</div>
            )}

            <div>
              <label htmlFor="join-name" className="mb-1.5 block text-sm font-medium text-ink">Name</label>
              <input
                id="join-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="input py-3 text-base"
                disabled={isLoading}
                autoFocus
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
                />
              </div>
            )}
            <button
              type="submit"
              className="btn btn-primary focus-ring w-full py-3 text-base"
              disabled={isLoading || !name.trim() || (requiresPassword && !password.trim())}
            >
              {isLoading ? 'Joining...' : 'Join Room'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
