import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { app } from './firebase-auth';
import type { ScaleType } from './estimation-scales';
import type { Ticket } from './tickets';

export const db = getFirestore(app);

// Local emulators for the e2e tests (see playwright.config.ts); never set in production
if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === 'true') {
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

// Types for our Firestore data
export interface Participant {
  name: string;
  isHost: boolean; // exactly one per room
  isCoHost?: boolean; // appointed by the host to help run the room; never set on the host
  role: 'voter' | 'spectator' | 'admin';
}

export interface Vote {
  value: number | string; // numbers, T-shirt sizes, '?' or '☕'
}

export interface TimerState {
  startTime: number | null;  // timestamp when timer started
  duration: number;         // duration in seconds
  isRunning: boolean;      // whether timer is currently running
}

export interface RoundResult {
  ticket: Ticket | null;
  votes: Record<string, Vote>;
  voterNames?: Record<string, string>; // omitted in anonymous rooms
  finalEstimate: number | string | null; // null = moved on without an estimate
  completedAt: number;     // timestamp when round was completed
}

export interface Room {
  currentTicket?: string; // DEPRECATED — replaced by `ticket`
  ticket?: Ticket | null; // what is being estimated this round
  backlog?: Ticket[]; // queued tickets, visible to everyone
  ticketIndex?: number | null; // position of `ticket` in `backlog`; null for an ad-hoc ticket
  roundRecorded?: boolean; // the current revealed round is already in roundHistory
  roundStartedAt?: number; // ms since epoch when the current round began (server clock); drives the shared round timer
  roundEndedAt?: number | null; // ms since epoch when the votes were revealed, null while voting
  nudgedAt?: number | null; // ms since epoch when this round's missing voters were last nudged
  nudgedBy?: string | null; // uid of whoever sent that nudge
  votesRevealed: boolean;
  autoReveal: boolean;
  anonymousVoting: boolean; // Hide voter identities
  showTooltips: boolean; // Show helpful tooltips on voting cards
  confettiEnabled: boolean; // Enable confetti celebrations
  createdAt: Date;
  participants: Record<string, Participant>;
  votes: Record<string, Vote>; // only populated once votes are revealed; keyed by uid, or by index in anonymous rooms
  voted?: Record<string, boolean>; // who has voted this round (values stay private until reveal)
  roomCode: string;
  password?: string; // DEPRECATED — do not use; kept only for type compatibility during migration
  hasPassword?: boolean; // Whether the room has a password (password stored server-side only)
  timer?: TimerState; // Optional timer state
  roundHistory?: RoundResult[];
  scaleType: ScaleType;
  isLocked?: boolean; // Prevent new participants from joining
}
