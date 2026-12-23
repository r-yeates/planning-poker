'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { roomAction, lookupRoom, rememberJoined, RoomApiError } from '@/lib/room-api';
import { MAX_NAME_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, ROOM_CODE_LENGTH, parseRoomCode, readSavedName, saveName } from '@/lib/join-form';
import { ESTIMATION_SCALES, type ScaleType } from '@/lib/estimation-scales';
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

/** What a room starts with, in a few words. */
function describeSettings(template: RoomTemplate | undefined) {
  return [
    ESTIMATION_SCALES[template?.scaleType ?? 'fibonacci'].name,
    template?.autoReveal ? 'auto-reveal' : 'host reveals',
    template?.anonymousVoting && 'anonymous voting',
    template?.showTooltips && 'card tooltips',
  ].filter(Boolean).join(' · ');
}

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
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [roomPassword, setRoomPassword] = useState('');
  const [showPasswordField, setShowPasswordField] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const busy = isCreating || isJoining;
  const template = ROOM_TEMPLATES.find((t) => t.id === templateId);

  // Read after mounting: the server renders this page without knowing the saved name
  useEffect(() => {
    const saved = readSavedName();
    if (saved) setName((current) => current || saved);
  }, []);

  // Fetches sign-in, and Firestore for the room page, once someone starts using the forms
  const preloadFirebase = () => {
    import('@/lib/firebase').catch(() => {}); // loaded again, with error handling, when it is needed
  };

  const createRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const hostName = name.trim();
    const password = roomPassword.trim();
    if (!hostName) {
      setError('Please enter your name');
      nameRef.current?.focus();
      return;
    }
    if (password && password.length < PASSWORD_MIN_LENGTH) {
      setError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
      passwordRef.current?.focus();
      return;
    }

    setError('');
    setIsCreating(true);
    try {
      const { roomCode } = await roomAction<{ roomCode: string }>('create', {
        name: hostName, // joins us as host
        password: password || undefined,
        scaleType: template?.scaleType,
        autoReveal: template?.autoReveal,
        anonymousVoting: template?.anonymousVoting,
        showTooltips: template?.showTooltips,
      });
      saveName(hostName);
      rememberJoined(roomCode);
      router.push(`/room/${roomCode}`);
    } catch (error) {
      console.error('Error creating room:', error);
      setError(error instanceof RoomApiError ? error.message : 'Failed to create room. Please try again.');
      setIsCreating(false);
    }
  };

  const joinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    setIsJoining(true);
    try {
      const found = await lookupRoom(roomCode);
      if (!found) {
        setError('Room not found. Please check the code and try again.');
        setIsJoining(false);
        return;
      }

      // With a name and nothing else to ask, go straight in. Otherwise the room page has the form.
      const guestName = name.trim();
      if (guestName && !found.joined && !found.removed && !found.hasPassword && !found.isLocked) {
        await roomAction('join', { roomCode, name: guestName });
        rememberJoined(roomCode);
      }
      if (guestName) saveName(guestName); // or the form would ask for it again
      router.push(`/room/${roomCode}`);
    } catch (error) {
      console.error('Error joining room:', error);
      setError(error instanceof RoomApiError ? error.message : 'Failed to join room. Please try again.');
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
            {/* Phones have no room to spare, and the privacy note below says the same */}
            <ul className="mt-5 hidden sm:flex flex-wrap justify-center lg:justify-start gap-2 text-sm font-medium text-slate-700 dark:text-[#cccccc]">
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
            <div onFocus={preloadFirebase} className="relative bg-white/90 dark:bg-[#181818]/95 backdrop-blur border border-slate-200 dark:border-[#303030] rounded-3xl p-5 sm:p-7 shadow-xl shadow-slate-900/5">
            <form onSubmit={createRoom}>
              <label htmlFor="your-name" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-[#cccccc]">Your name</label>
              <input
                ref={nameRef}
                id="your-name"
                type="text"
                autoComplete="nickname"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Shown to your team"
                maxLength={MAX_NAME_LENGTH}
                className={INPUT_CLASS}
                disabled={busy}
              />

              <div role="group" aria-label="Room template" className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-xs">
                {ROOM_TEMPLATES.map(({ id, name: templateName }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTemplateId(id === templateId ? null : id)}
                    aria-pressed={id === templateId}
                    disabled={busy}
                    className={`px-2.5 py-1 rounded-full border transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-ring ${
                      id === templateId
                        ? 'border-[#3b82f6] dark:border-[#60a5fa] bg-blue-50 dark:bg-blue-950 text-[#2563eb] dark:text-[#60a5fa]'
                        : 'border-slate-200 dark:border-[#303030] text-slate-700 dark:text-[#cccccc] hover:border-[#3b82f6] dark:hover:border-[#60a5fa]'
                    }`}
                  >
                    {templateName}
                  </button>
                ))}
              </div>
              <p aria-live="polite" className="mt-1.5 text-center text-xs text-slate-500 dark:text-[#888888]">
                {describeSettings(template)}
              </p>

              {showPasswordField ? (
                <div className="relative mt-3">
                  <input
                    ref={passwordRef}
                    type={passwordVisible ? 'text' : 'password'}
                    autoComplete="new-password"
                    aria-label="Room password"
                    value={roomPassword}
                    onChange={(e) => setRoomPassword(e.target.value)}
                    placeholder={`Room password (${PASSWORD_MIN_LENGTH}+ characters)`}
                    maxLength={PASSWORD_MAX_LENGTH}
                    className={`${INPUT_CLASS} pr-16 text-sm`}
                    disabled={busy}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setPasswordVisible(!passwordVisible)}
                    aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-1 my-auto h-8 rounded-lg px-2.5 text-xs font-medium text-slate-500 dark:text-[#888888] hover:text-slate-800 dark:hover:text-white focus-ring"
                  >
                    {passwordVisible ? 'Hide' : 'Show'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowPasswordField(true)}
                  disabled={busy}
                  className="mt-1.5 block mx-auto text-xs text-slate-500 dark:text-[#888888] hover:text-slate-800 dark:hover:text-white underline-offset-2 hover:underline"
                >
                  Add a password
                </button>
              )}

              <button
                type="submit"
                disabled={busy}
                className="shine-button mt-3 w-full bg-gradient-to-r from-[#3b82f6] to-[#6366f1] hover:from-[#2563eb] hover:to-[#4f46e5] text-white py-3 rounded-xl font-semibold text-base shadow-md shadow-blue-500/25 hover:shadow-lg hover:shadow-blue-500/40 hover:-translate-y-px active:translate-y-0 transition-all disabled:opacity-50 disabled:cursor-not-allowed focus-ring"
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
            </form>

            <div className="my-4 flex items-center gap-3 text-xs uppercase tracking-wider text-slate-400 dark:text-[#666666]" aria-hidden="true">
              <span className="flex-1 h-px bg-slate-200 dark:bg-[#303030]" />
              or join
              <span className="flex-1 h-px bg-slate-200 dark:bg-[#303030]" />
            </div>

            <form onSubmit={joinRoom}>
              <div className="flex gap-2">
                <input
                  type="text"
                  autoComplete="off"
                  aria-label="Room code"
                  value={roomCode}
                  onChange={(e) => setRoomCode(parseRoomCode(e.target.value))}
                  placeholder="Code or invite link"
                  className={`${INPUT_CLASS} min-w-0 font-mono text-center tracking-wider placeholder:font-sans placeholder:text-sm placeholder:tracking-normal`}
                  disabled={busy}
                />
                <button
                  type="submit"
                  disabled={busy || roomCode.length < ROOM_CODE_LENGTH}
                  className="shrink-0 px-5 rounded-xl font-semibold text-slate-900 dark:text-white border border-slate-300 dark:border-[#404040] hover:border-[#3b82f6] dark:hover:border-[#60a5fa] hover:bg-blue-50 dark:hover:bg-[#272727] transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-ring"
                >
                  {isJoining ? <Spinner /> : 'Join Room'}
                </button>
              </div>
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
