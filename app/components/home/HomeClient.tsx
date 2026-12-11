'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { getRoomByCode, ensureAnonymousAuth } from '@/lib/firebase';
import { roomAction } from '@/lib/room-api';
import { type ScaleType } from '@/lib/estimation-scales';
import ThemeToggle from '../global/ThemeToggle';
import CardFan from './CardFan';

interface RoomTemplate {
  id: string;
  name: string;
  scaleType: ScaleType;
  autoReveal: boolean;
  anonymousVoting: boolean;
  showTooltips: boolean;
}

const ROOM_TEMPLATES: RoomTemplate[] = [
  { id: 'sprint-planning', name: 'Sprint Planning', scaleType: 'fibonacci', autoReveal: true, anonymousVoting: false, showTooltips: true },
  { id: 'bug-triage', name: 'Bug Triage', scaleType: 't-shirt', autoReveal: false, anonymousVoting: true, showTooltips: false },
  { id: 'story-refinement', name: 'Story Refinement', scaleType: 'modified-fibonacci', autoReveal: false, anonymousVoting: false, showTooltips: true },
];

const PERKS = ['No accounts', 'No tracking', 'Rooms auto-deleted'];

const INPUT_CLASS =
  'w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#303030] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#777777] focus:border-[#3b82f6] dark:focus:border-[#60a5fa] focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-900 transition-all outline-none disabled:opacity-50';

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

export default function HomeClient() {
  const [roomCode, setRoomCode] = useState('');
  const [roomPassword, setRoomPassword] = useState(''); // For creating a room with a password
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [joinPassword, setJoinPassword] = useState(''); // For joining a password-protected room
  const [needsJoinPassword, setNeedsJoinPassword] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();

  const busy = isCreating || isJoining;

  const ensureUserId = async () => {
    const uid = await ensureAnonymousAuth();
    localStorage.setItem('userId', uid);
    return uid;
  };

  const createRoomWith = async (settings: Partial<Omit<RoomTemplate, 'id' | 'name'>>) => {
    setError('');
    setIsCreating(true);
    try {
      await ensureUserId();
      const { roomCode } = await roomAction<{ roomCode: string }>('create', {
        ...settings,
        password: roomPassword.trim() || undefined,
      });

      sessionStorage.setItem('roomJoinVerified', roomCode);
      sessionStorage.setItem('roomCreator', roomCode);
      router.push(`/room/${roomCode}`);
    } catch (error) {
      console.error('Error creating room:', error);
      setError('Failed to create room. Please try again.');
      setIsCreating(false);
    }
  };

  const createRoomWithTemplate = (template: RoomTemplate) =>
    createRoomWith({
      scaleType: template.scaleType,
      autoReveal: template.autoReveal,
      anonymousVoting: template.anonymousVoting,
      showTooltips: template.showTooltips,
    });

  const joinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCode) {
      setError('Please enter a room code');
      return;
    }

    setError('');
    setIsJoining(true);
    try {
      const normalizedCode = roomCode.toUpperCase();
      const roomData = await getRoomByCode(normalizedCode);

      if (!roomData) {
        setError('Room not found. Please check the code and try again.');
        setIsJoining(false);
        return;
      }

      // The server verifies the password when you join; hold it for the room page for this tab only
      if (roomData.hasPassword) {
        if (!joinPassword.trim()) {
          setNeedsJoinPassword(true);
          setError('This room requires a password.');
          setIsJoining(false);
          return;
        }
        sessionStorage.setItem(`roomPassword:${normalizedCode}`, joinPassword);
      }

      await ensureUserId();
      sessionStorage.setItem('roomJoinVerified', normalizedCode);
      router.push(`/room/${normalizedCode}`);
    } catch (error) {
      console.error('Error joining room:', error);
      setError('Failed to join room. Please try again.');
      setIsJoining(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 dark:bg-[#0f0f0f] relative overflow-hidden">
      {/* Soft drifting background glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="blob-drift absolute -top-24 right-[8%] h-96 w-96 rounded-full bg-indigo-500/20 dark:bg-indigo-500/15 blur-3xl" />
        <div className="blob-drift absolute bottom-[-6rem] left-[5%] h-80 w-80 rounded-full bg-sky-400/20 dark:bg-sky-500/10 blur-3xl [animation-delay:-7s]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(100,116,139,0.18)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_45%,#000,transparent)]" />
      </div>

      {/* Header */}
      <header className="relative z-10 flex items-center justify-between px-5 sm:px-8 py-4">
        <div className="flex items-center gap-2.5">
          <span className="relative w-8 h-8">
            <Image src="/logo-dark.png" alt="Sprintro logo" width={32} height={32} className="rounded-lg block dark:hidden" priority />
            <Image src="/logo.png" alt="Sprintro logo" width={32} height={32} className="rounded-lg hidden dark:block" priority />
          </span>
          <span className="font-semibold text-lg text-slate-900 dark:text-white">Sprintro</span>
        </div>
        <div className="flex items-center gap-1">
          {/* <Link
            href="/faq"
            className="px-3 py-2 text-sm font-medium text-slate-600 dark:text-[#aaaaaa] hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors"
          >
            FAQ
          </Link> */}
          <ThemeToggle />
        </div>
      </header>

      {/* Main */}
      <main className="relative z-10 flex-1 flex items-center px-5 sm:px-8 py-4">
        <div className="w-full max-w-6xl mx-auto grid lg:grid-cols-[1.1fr_1fr] gap-8 lg:gap-16 items-center">
          {/* Pitch */}
          <div className="text-center lg:text-left">
            <h1 className="rise-in text-4xl sm:text-5xl xl:text-6xl font-black tracking-tight leading-[1.05] text-slate-900 dark:text-[#f1f1f1]">
              Planning Poker
              <br />
              <span className="headline-shimmer bg-gradient-to-r from-[#3b82f6] via-[#8b5cf6] to-[#06b6d4] bg-clip-text text-transparent dark:from-[#60a5fa] dark:via-[#a78bfa] dark:to-[#22d3ee]">
                for agile teams
              </span>
            </h1>
            <p
              className="rise-in mt-4 text-base sm:text-lg text-slate-600 dark:text-[#aaaaaa] max-w-md mx-auto lg:mx-0"
              style={{ animationDelay: '0.1s' }}
            >
              Estimate story points together in minutes, not hours. Share a link and start voting.
            </p>
            <ul className="mt-5 flex flex-wrap justify-center lg:justify-start gap-2 text-sm font-medium text-slate-700 dark:text-[#cccccc]">
              {PERKS.map((perk, i) => (
                <li
                  key={perk}
                  className="rise-in flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/70 dark:bg-white/5 border border-slate-200 dark:border-[#303030]"
                  style={{ animationDelay: `${0.2 + i * 0.08}s` }}
                >
                  <svg className="w-4 h-4 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                  {perk}
                </li>
              ))}
            </ul>

            {/* Fanned cards, large screens only */}
            <div className="hidden lg:block">
              <CardFan />
            </div>
          </div>

          {/* Action card, with a soft gradient glow behind it */}
          <div className="rise-in relative w-full max-w-md mx-auto lg:mx-0 lg:justify-self-end" style={{ animationDelay: '0.15s' }}>
            <div className="absolute -inset-px rounded-3xl bg-gradient-to-br from-[#3b82f6]/50 via-[#8b5cf6]/30 to-[#06b6d4]/50 blur-sm opacity-60" aria-hidden="true" />
            <div className="relative bg-white/90 dark:bg-[#181818]/95 backdrop-blur border border-slate-200 dark:border-[#303030] rounded-3xl p-5 sm:p-7 shadow-xl shadow-slate-900/5">
            <button
              onClick={() => createRoomWith({})}
              disabled={busy}
              className="shine-button w-full bg-gradient-to-r from-[#3b82f6] to-[#6366f1] hover:from-[#2563eb] hover:to-[#4f46e5] text-white py-3 rounded-xl font-semibold text-base shadow-md shadow-blue-500/25 hover:shadow-lg hover:shadow-blue-500/40 hover:-translate-y-px active:translate-y-0 transition-all disabled:opacity-50 disabled:cursor-not-allowed focus-ring"
            >
              {isCreating ? (
                <span className="flex items-center justify-center gap-2">
                  <Spinner />
                  Creating Room...
                </span>
              ) : (
                'Create Room'
              )}
            </button>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-xs text-slate-500 dark:text-[#888888]">
              <span>Or start from</span>
              {ROOM_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  onClick={() => createRoomWithTemplate(template)}
                  disabled={busy}
                  className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-[#303030] text-slate-700 dark:text-[#cccccc] hover:border-[#3b82f6] dark:hover:border-[#60a5fa] hover:text-[#2563eb] dark:hover:text-[#60a5fa] transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-ring"
                >
                  {template.name}
                </button>
              ))}
            </div>

            {showCreatePassword ? (
              <input
                type="password"
                autoComplete="new-password"
                aria-label="Room password"
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                placeholder="Optional security password"
                className={`${INPUT_CLASS} mt-3 text-sm`}
                disabled={busy}
              />
            ) : (
              <button
                onClick={() => setShowCreatePassword(true)}
                disabled={busy}
                className="mt-3 block mx-auto text-xs text-slate-500 dark:text-[#888888] hover:text-slate-800 dark:hover:text-white underline-offset-2 hover:underline"
              >
                Add a password
              </button>
            )}

            <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-slate-400 dark:text-[#666666]" aria-hidden="true">
              <span className="flex-1 h-px bg-slate-200 dark:bg-[#303030]" />
              or join
              <span className="flex-1 h-px bg-slate-200 dark:bg-[#303030]" />
            </div>

            <form onSubmit={joinRoom} className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  autoComplete="off"
                  aria-label="Room code"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="Enter 6-character code"
                  maxLength={6}
                  className={`${INPUT_CLASS} min-w-0 font-mono text-center tracking-wider placeholder:font-sans placeholder:text-sm placeholder:tracking-normal`}
                  disabled={busy}
                />
                <button
                  type="submit"
                  disabled={busy || !roomCode}
                  className="shrink-0 px-5 rounded-xl font-semibold text-slate-900 dark:text-white border border-slate-300 dark:border-[#404040] hover:border-[#3b82f6] dark:hover:border-[#60a5fa] hover:bg-blue-50 dark:hover:bg-[#272727] transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-ring"
                >
                  {isJoining ? <Spinner /> : 'Join Room'}
                </button>
              </div>
              {needsJoinPassword && (
                <input
                  type="password"
                  autoComplete="off"
                  aria-label="Password"
                  value={joinPassword}
                  onChange={(e) => setJoinPassword(e.target.value)}
                  placeholder="Room password"
                  className={`${INPUT_CLASS} text-sm`}
                  disabled={busy}
                  autoFocus
                />
              )}
            </form>

            {error && (
              <p role="alert" className="mt-3 text-sm text-center font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            {/* Privacy promise */}
            <div className="mt-4 pt-3 border-t border-slate-200 dark:border-[#303030] flex items-start gap-2.5 text-xs text-slate-500 dark:text-[#888888]">
              <svg className="w-4 h-4 mt-px shrink-0 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4" />
              </svg>
              <p>
                No accounts, emails or tracking. Your room and everything in it is deleted when your team leaves.{' '}
                <Link href="/legal" className="underline underline-offset-2 hover:text-slate-900 dark:hover:text-white">
                  How we handle data
                </Link>
              </p>
            </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 px-5 sm:px-8 py-4 flex items-center justify-center gap-5 text-xs text-slate-500 dark:text-[#888888]">
        <span>&copy; {new Date().getFullYear()} Sprintro</span>
        <Link href="/legal" className="hover:text-slate-900 dark:hover:text-white transition-colors">Privacy &amp; Terms</Link>
      </footer>
    </div>
  );
}
