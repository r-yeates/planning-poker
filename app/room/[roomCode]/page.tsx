'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState, useCallback, useMemo, useRef, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { ensureAnonymousAuth } from '@/lib/firebase-auth';
import { roomAction, lookupRoom, wasJustJoined, RoomApiError } from '@/lib/room-api';
import { saveName } from '@/lib/join-form';
import { FEATURES } from '@/lib/features';
import { createPacer } from '@/lib/pacer';
import { canRunRoom, getActiveVoterIds, getNudgeTargets, withOwnRole, withOwnVote } from '@/lib/room-shared';

import type { Room } from '@/lib/firebase';
import { ESTIMATION_SCALES, type ScaleType } from '@/lib/estimation-scales';

import { useConfirm } from '@/app/components/global/ConfirmDialog';
import NamePrompt, { type JoinDetails } from '@/app/components/room/NamePrompt';
import ThemeToggle from '@/app/components/global/ThemeToggle';
import VotingCards from '@/app/components/room/VotingCards';
import VoteProgressIndicator from '@/app/components/room/VoteProgressIndicator';
import KeyboardShortcuts from '@/app/components/room/KeyboardShortcuts';
import { triggerVoteRevealConfetti } from '@/app/components/room/ConfettiCelebration';
import VoteStats from '@/app/components/room/VoteStats';
import VotingTimer from '@/app/components/room/VotingTimer';
import ShareRoomModal from '@/app/components/room/ShareRoomModal';
import { useToasts } from '@/app/components/global/Toast';
import HostSettings from '@/app/components/room/HostSettings';
import RoomChat from '@/app/components/room/RoomChat';
import { useNudge } from '@/app/components/room/useNudge';
import { useIdleTab } from '@/app/components/room/useIdleTab';
import { usePresence } from '@/app/components/room/usePresence';
import { useStaggeredReveal } from '@/app/components/room/useStaggeredReveal';
import SideRail from '@/app/components/room/SideRail';
import ParticipantStrip from '@/app/components/room/ParticipantStrip';
import ParticipantList from '@/app/components/room/ParticipantList';
import TicketPanel from '@/app/components/room/TicketPanel';
import BacklogPanel from '@/app/components/room/BacklogPanel';
import EstimateControls from '@/app/components/room/EstimateControls';
import SessionSummary from '@/app/components/room/SessionSummary';
import Icon from '@/app/components/room/Icon';
import RoleIcon from '@/app/components/room/RoleIcon';
import PlayingCard from '@/app/components/room/PlayingCard';
import RoomSkeleton from '@/app/components/room/RoomSkeleton';

// How long the first connection to a room may struggle before we say so
const SLOW_CONNECTION_MS = 8_000;

// Keeps someone changing their vote repeatedly within the server's limit of 60 a minute
const VOTE_INTERVAL_MS = 1_100;

// Header buttons collapse to icons on phones
const TOOLBAR_LABEL = 'sr-only sm:not-sr-only';

// Pinned to the bottom of the screen on phones and tablets, in the flow on desktop
const ACTION_BAR =
  'sticky bottom-0 z-30 -mx-4 flex flex-col items-center gap-2 border-t border-border bg-canvas px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:-mx-8 sm:px-8 lg:static lg:mx-0 lg:border-0 lg:p-0';

function isPageReload(): boolean {
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return navigation?.type === 'reload';
}

/** Full-page message for when there is no room to show. */
function RoomMessage({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="panel w-full max-w-sm p-8 text-center">
        <div className="mb-4 flex justify-center"><PlayingCard state="up" value="?" size="lg" /></div>
        <h1 className="mb-1 text-2xl font-bold text-ink">{title}</h1>
        <p className="text-sm text-muted">{children}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">{actions}</div>
      </div>
    </div>
  );
}

export default function RoomPage() {
  const { roomCode } = useParams<{ roomCode: string }>();
  const roomId = roomCode.toUpperCase(); // room documents are keyed by their code
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [savedRoom, setRoom] = useState<Room | null>(null);
  const [pendingRole, setPendingRole] = useState<'voter' | 'spectator' | null>(null); // your own role change, until it is saved
  const roleChangeRef = useRef(0); // identifies the latest role change
  // Your own role change shows at once, even if other updates arrive before it is saved
  const room = useMemo(
    () => (savedRoom && userId && pendingRole ? withOwnRole(savedRoom, userId, pendingRole) : savedRoom),
    [savedRoom, userId, pendingRole]
  );
  const [selectedCard, setSelectedCard] = useState<number | string | null>(null);
  const [error, setError] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const joinInFlightRef = useRef(false);
  const voteQueueRef = useRef<Promise<void>>(Promise.resolve()); // votes and role changes, in the order they were made
  const [votePacer] = useState(() => createPacer(VOTE_INTERVAL_MS));
  const voteChangeRef = useRef(0); // identifies the latest vote
  const votePendingRef = useRef(false); // the latest vote is still to be saved
  const savedVoteRef = useRef<number | string | null>(null); // your vote as the server has it
  const savedRoomRef = useRef<Room | null>(null); // for reading the room after waiting
  const [showShareModal, setShowShareModal] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const [joining, setJoining] = useState(false);
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [lockedOut, setLockedOut] = useState(false); // the room was locked when we looked it up
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [hasJoined, setHasJoined] = useState(false);
  const previousRoundStateRef = useRef<{votesRevealed: boolean; hasVotes: boolean} | null>(null);
  const confettiDueRef = useRef(false);
  const [isLeavingRoom, setIsLeavingRoom] = useState(false);
  const [isRoomSettingsCollapsed, setIsRoomSettingsCollapsed] = useState(true);
  const [wasRemoved, setWasRemoved] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { show: showToast, dismiss: dismissToast, region: toastRegion } = useToasts();

  

  // Initialize userId via Firebase Anonymous Auth
  useEffect(() => {
    ensureAnonymousAuth()
      .then((uid) => {
        localStorage.setItem('userId', uid);
        setUserId(uid);
      })
      .catch((err) => {
        console.error('Anonymous sign-in failed:', err);
        setError('Could not sign in. Please check your connection and reload.');
        setIsLoading(false);
      });
  }, []);

  const handleJoin = async ({ name, password, spectator }: JoinDetails) => {
    if (joinInFlightRef.current) return;
    joinInFlightRef.current = true;
    setJoinError('');
    setJoining(true);
    try {
      // The server checks the lock, the password (rate-limited) and who becomes host
      await roomAction('join', { roomCode: roomId, name, password, spectator });
      saveName(name);
      setShowNamePrompt(false);
      setHasJoined(true); // starts the room subscription
    } catch (error) {
      console.error('Error joining room:', error);
      const apiError = error instanceof RoomApiError ? error : null;
      if (apiError?.code === 'removed') setWasRemoved(true);
      else if (apiError?.status === 404) setError('Room not found');
      else {
        // Anything else can be retried, so stay on the form and keep what was typed
        if (apiError?.code === 'password_required') setNeedsPassword(true);
        setJoinError(apiError?.message ?? 'Failed to join room. Please try again.');
      }
    } finally {
      joinInFlightRef.current = false;
      setJoining(false);
    }
  };

  // Only participants can read the room, so everyone else learns about it from the server
  const checkRoom = useCallback(async (isCancelled: () => boolean) => {
    try {
      const found = await lookupRoom(roomId);
      if (isCancelled()) return;
      setLockedOut(!!found && found.isLocked && !found.joined);
      if (!found) {
        setError('Room not found');
      } else if (found.joined) {
        setHasJoined(true);
      } else {
        setHasJoined(false);
        setRoom(null);
        if (found.removed) {
          setWasRemoved(true);
        } else {
          setNeedsPassword(found.hasPassword);
          setShowNamePrompt(true);
        }
      }
      setIsLoading(false);
      return found;
    } catch (err) {
      if (isCancelled()) return;
      console.error('Room lookup failed:', err);
      setError(err instanceof RoomApiError ? err.message : 'Failed to connect to room');
      setIsLoading(false);
    }
  }, [roomId]);

  useEffect(() => {
    if (!userId) return;
    setError('');
    // Probably in the room already, so connect without asking first. If not, the subscription is refused and asks.
    if (lookupAttempt === 0 && (wasJustJoined(roomId) || isPageReload())) {
      setHasJoined(true);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    checkRoom(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [roomId, userId, lookupAttempt, checkRoom]);

  const connected = !useIdleTab(savedRoom);

  // Subscribe to the room once we are in it. Leaving unsubscribes first, so it can't look like a removal.
  useEffect(() => {
    if (!userId || !hasJoined || isLeavingRoom || !connected) return;
    let cancelled = false;
    let slowTimer: ReturnType<typeof setTimeout> | undefined;

    const unsubscribe = onSnapshot(
      doc(db, 'rooms', roomId),
      (snapshot) => {
        if (!snapshot.exists()) {
          // When the connection fails, Firestore answers from its empty local cache and keeps retrying.
          // That says nothing about the room, so keep waiting for the server.
          if (snapshot.metadata.fromCache) {
            slowTimer ??= setTimeout(
              () => setError('Having trouble connecting to the room. Still trying…'),
              SLOW_CONNECTION_MS
            );
          } else {
            clearTimeout(slowTimer);
            setError('Room not found');
          }
          return;
        }
        clearTimeout(slowTimer);
        setError(''); // connected after all
        const next = snapshot.data() as Room;
        if (next.participants[userId]) setRoom(next);
        else setWasRemoved(true);
      },
      async (error) => {
        clearTimeout(slowTimer);
        console.error('Room subscription error:', error);
        if (error.code !== 'permission-denied') {
          setError('Failed to connect to room');
          return;
        }
        // We were never in the room, left it in another tab, were removed, or it was deleted; ask which
        const found = await checkRoom(() => cancelled);
        if (found?.joined) setError('Failed to connect to room');
      }
    );

    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
      unsubscribe();
    };
  }, [roomId, userId, hasJoined, isLeavingRoom, connected, checkRoom]);

  // Show a transient error for failed actions instead of failing silently
  const showActionError = useCallback((err: unknown, fallback: string) => {
    console.error(fallback, err);
    showToast({ kind: 'error', key: 'action-error', title: err instanceof RoomApiError ? err.message : fallback, duration: 6000 });
  }, [showToast]);

  // Run a room action, reporting failures. Returns true on success.
  const runAction = useCallback(
    async (action: string, payload: Record<string, unknown> = {}, failureMessage = 'That action failed. Please try again.') => {
      try {
        await roomAction(action, { roomCode: roomId, ...payload });
        return true;
      } catch (err) {
        showActionError(err, failureMessage);
        return false;
      }
    },
    [roomId, showActionError]
  );

  // Your own vote is private until reveal; read it from your own vote document
  useEffect(() => {
    if (!userId || !hasJoined || !connected) return;
    return onSnapshot(
      doc(db, 'rooms', roomId, 'votes', userId),
      (snapshot) => {
        savedVoteRef.current = snapshot.exists() ? (snapshot.data().value as number | string) : null;
        // A pick that is still on its way stays on screen
        if (!votePendingRef.current) setSelectedCard(savedVoteRef.current);
      },
      (error) => console.error('Vote subscription error:', error)
    );
  }, [roomId, userId, hasJoined, connected]);

  useEffect(() => {
    savedRoomRef.current = savedRoom;
  }, [savedRoom]);

  const away = usePresence(roomId, userId, hasJoined && room !== null && connected);

  const me = room && userId ? room.participants[userId] : undefined;
  const isAdmin = canRunRoom(me); // the host or a co-host
  const isHost = !!me?.isHost; // only the host can change roles

  // For showing who has voted: your own pick appears at once. Revealing still goes by the votes the server has saved.
  const displayRoom = useMemo(
    () => (room && userId && selectedCard !== null ? withOwnVote(room, userId) : room),
    [room, userId, selectedCard]
  );

  // A vote just picked counts straight away, before the server confirms it. Whoever sent the nudge isn't asked to answer it.
  const owesVote =
    !!room && !!userId && hasJoined && room.nudgedBy !== userId && !room.votesRevealed && selectedCard === null && !room.voted?.[userId] &&
    !!me && me.role !== 'spectator';
  const { activeNudge, coolingDown: nudgeCoolingDown } = useNudge({
    nudgedAt: room ? room.nudgedAt ?? null : undefined,
    owesVote,
    toasts: { show: showToast, dismiss: dismissToast },
  });

  const { faceDown, revealing } = useStaggeredReveal(room);

  // Detect new round and show notification
  useEffect(() => {
    if (!room || !hasJoined) return;
    
    const currentState = {
      votesRevealed: room.votesRevealed,
      hasVotes: Object.keys(room.votes || {}).length > 0
    };
    
    // Check if this is a transition from revealed votes to a reset state
    if (previousRoundStateRef.current) {
      const isNewRound = previousRoundStateRef.current.votesRevealed === true && 
                        previousRoundStateRef.current.hasVotes === true &&
                        currentState.votesRevealed === false && 
                        currentState.hasVotes === false;
      if (isNewRound) {
        showToast({
          kind: 'success',
          key: 'new-round',
          title: 'New Round Started!',
          description: 'Cast your votes for the next item',
          label: 'New round started',
          dismissLabel: 'Dismiss notification',
          duration: 4000,
        });
      }
    }

    // Check if this is a transition to revealed votes (confetti is due)
    if (previousRoundStateRef.current && 
        previousRoundStateRef.current.votesRevealed === false && 
        currentState.votesRevealed === true && 
        currentState.hasVotes === true && 
        room.confettiEnabled) {
      confettiDueRef.current = true;
    }
    if (!currentState.votesRevealed) confettiDueRef.current = false;

    // Celebrate once the last card has turned over
    if (confettiDueRef.current && !revealing) {
      confettiDueRef.current = false;
      triggerVoteRevealConfetti();
    }
    
    // Update previous state for next comparison
    previousRoundStateRef.current = currentState;
  }, [room?.votesRevealed, room?.votes, revealing, hasJoined, showToast]);
  // Auto-reveal once every active voter has voted. Any client may trigger it (the
  // server re-checks the conditions), with jitter so they don't all fire at once.
  const shouldAutoReveal = (() => {
    // Goes by the saved room, because the server would refuse if a role change hadn't reached it yet
    if (!savedRoom || !hasJoined || savedRoom.votesRevealed || savedRoom.autoReveal !== true) return false;
    const voterIds = getActiveVoterIds(savedRoom, away);
    return voterIds.length > 0 && voterIds.every((id) => savedRoom.voted?.[id]);
  })();

  useEffect(() => {
    if (!shouldAutoReveal) return;
    const timer = setTimeout(() => {
      roomAction('autoReveal', { roomCode: roomId }).catch((error) => console.error('Error auto-revealing votes:', error));
    }, 1000 + Math.random() * 1500);
    return () => clearTimeout(timer);
  }, [shouldAutoReveal, roomId]);

  const handleVote = async (value: number | string) => {
    if (!room || !userId) return;
    // Prevent voting if votes are revealed
    if (room.votesRevealed) return;

    const change = ++voteChangeRef.current;
    const round = room.roundStartedAt;
    const superseded = () => change !== voteChangeRef.current;
    votePendingRef.current = true;
    setSelectedCard(value); // optimistic; the own-vote listener confirms

    // Send votes one at a time: concurrent vote transactions can commit out of order,
    // so a quick 3 → 21 change could otherwise end up saved as 3
    const send = voteQueueRef.current.then(async () => {
      if (superseded()) return;
      await votePacer.wait();
      if (superseded()) return;
      const current = savedRoomRef.current;
      // The round may have ended while this was waiting
      let saved = !!current && !current.votesRevealed && current.roundStartedAt === round;
      if (saved && !(current?.voted?.[userId] && savedVoteRef.current === value)) {
        votePacer.mark();
        saved = await runAction('vote', { value }, 'Your vote was not saved. Please try again.');
        if (saved) savedVoteRef.current = value;
      }
      if (superseded()) return;
      votePendingRef.current = false;
      setSelectedCard(saved ? value : savedVoteRef.current);
    });
    voteQueueRef.current = send;
    await send;
  };

  const handleKickParticipant = async (participantId: string) => {
    if (!isAdmin || !room) return;
    const name = room.anonymousVoting ? 'this participant' : room.participants[participantId]?.name ?? 'this participant';
    if (!(await confirm({ title: `Remove ${name}?`, message: "They won't be able to rejoin this room. Their votes and chat messages will be deleted.", confirmLabel: 'Remove', destructive: true }))) return;
    return runAction('kick', { targetId: participantId }, 'Could not remove that participant.');
  };

  const handleClearVote = (participantId: string) => {
    if (!isAdmin) return;
    return runAction('clearVote', { targetId: participantId }, 'Could not clear that vote.');
  };

  const handleNudge = () => {
    if (!isAdmin) return;
    return runAction('nudge', {}, 'Could not send the nudge. Please try again.');
  };

  const handleMakeHost = (participantId: string) => {
    if (!isHost) return;
    return runAction('makeHost', { targetId: participantId }, 'Could not hand over the host role.');
  };

  const handleSetCoHost = (participantId: string, coHost: boolean) => {
    if (!isHost) return;
    return runAction('setCoHost', { targetId: participantId, coHost }, 'Could not change the co-host role.');
  };

  const handleReveal = async () => {
    if (!isAdmin) return;
    // Get your own latest pick in first
    votePacer.flush();
    await voteQueueRef.current;
    // Confetti is triggered by the reveal transition effect for every client
    return runAction('reveal', {}, 'Could not reveal the votes. Please try again.');
  };

  // Votes cast in a round that hasn't been revealed would be discarded by moving on
  const roundInProgress = !!room && !room.votesRevealed && Object.keys(room.voted || {}).length > 0;

  // Skip: records a revealed round without an estimate, then moves to the next ticket
  const handleReset = async () => {
    if (!isAdmin) return;
    if (roundInProgress && !(await confirm({ title: 'Move on?', message: 'Votes have been cast but not revealed. Moving on discards them.', confirmLabel: 'Discard and continue', destructive: true }))) return;
    if (await runAction('newRound', {}, 'Could not start a new round. Please try again.')) {
      setSelectedCard(null);
    }
  };

  const handleRevote = async () => {
    if (!isAdmin) return;
    if (await runAction('revote', {}, 'Could not restart voting. Please try again.')) {
      setSelectedCard(null);
    }
  };

  const handleFinalize = (finalEstimate: number | string | null, advance: boolean) =>
    runAction('finalize', { finalEstimate, advance }, 'Could not save the estimate. Please try again.');

  const handleSetTicket = (text: string) => runAction('setTicket', { text }, 'Could not update the ticket.');

  const handleAddBacklog = (text: string, mode: 'append' | 'replace') =>
    runAction('setBacklog', { text, mode }, 'Could not update the backlog.');

  const handleRemoveBacklogItem = (ticketId: string) => {
    runAction('removeBacklogItem', { ticketId }, 'Could not remove that ticket.');
  };

  const handleGoToTicket = async (index: number) => {
    if (await runAction('goToTicket', { index }, 'Could not switch tickets.')) {
      setSelectedCard(null);
    }
  };

  const handleRoleToggle = async () => {
    if (!room || !userId || !room.participants[userId]) return;
    const role = room.participants[userId].role === 'spectator' ? 'voter' : 'spectator';
    const change = ++roleChangeRef.current;
    const previousCard = selectedCard;
    setPendingRole(role);
    if (role === 'spectator') setSelectedCard(null); // spectating withdraws your vote

    // Shares the vote queue, so a vote made right after switching back isn't refused
    const send = voteQueueRef.current.then(() =>
      runAction('toggleRole', { spectator: role === 'spectator' }, 'Could not change your role.')
    );
    voteQueueRef.current = send.then(() => undefined);
    if (await send) {
      if (role === 'spectator') savedVoteRef.current = null;
      setRoom((current) => (current ? withOwnRole(current, userId, role) : current));
    }
    else if (role === 'spectator') setSelectedCard((current) => current ?? previousCard);
    if (roleChangeRef.current === change) setPendingRole(null);
  };

  const handleLeaveRoom = async () => {
    if (!room || !userId) return;
    const left = await confirm({
      title: 'Leave the room?',
      message: `Your votes and chat messages will be deleted.${isHost ? ' The host role will pass to another participant.' : ''}`,
      confirmLabel: 'Leave',
      destructive: true,
    });
    if (!left) return;

    setIsLeavingRoom(true); // Prevent error states while leaving

    try {
      // The server reassigns the host if needed and deletes the room when it empties
      await roomAction('leave', { roomCode: roomId });
    } catch (error) {
      console.error('Error leaving room:', error);
    }

    // Clean up all state and storage before navigation (even on error, to avoid getting stuck)
    setHasJoined(false);
    setShowNamePrompt(false);
    setRoom(null);
    setError('');
    router.push('/');
  };

  // Room settings (host and co-hosts only; enforced again on the server)
  const updateRoomSetting = async (patch: Record<string, boolean>) => {
    if (!isAdmin || !room) return;
    // Apply immediately so the toggle feels instant; the snapshot confirms it, and a failure rolls it back
    const previous = Object.fromEntries(Object.keys(patch).map((key) => [key, room[key as keyof Room]]));
    setRoom((current) => (current ? { ...current, ...patch } : current));
    const ok = await runAction('settings', { patch }, 'Could not update that setting.');
    if (!ok) setRoom((current) => (current ? { ...current, ...previous } : current));
  };

  const toggleAutoReveal = () => room && updateRoomSetting({ autoReveal: !room.autoReveal });
  const toggleAnonymousVoting = () => room && updateRoomSetting({ anonymousVoting: !room.anonymousVoting });
  const toggleTooltips = () => room && updateRoomSetting({ showTooltips: !room.showTooltips });
  const toggleConfetti = () => room && updateRoomSetting({ confettiEnabled: !room.confettiEnabled });
  const toggleRoomLock = () => room && updateRoomSetting({ isLocked: !room.isLocked });

  const changeScale = async (newScale: ScaleType) => {
    if (!room || !isAdmin || newScale === room.scaleType) return;
    // Changing the scale clears the round, so confirm if there is anything to lose
    const hasVotes = Object.keys(room.voted || {}).length > 0 || Object.keys(room.votes || {}).length > 0;
    if (hasVotes && !(await confirm({ title: 'Change scale?', message: 'Changing the scale clears the current votes.', confirmLabel: 'Change scale', destructive: true }))) return;
    if (await runAction('changeScale', { scaleType: newScale }, 'Could not change the scale.')) {
      setSelectedCard(null);
    }
  };

  // Calculate voting stats excluding spectators
  // Active voters only: spectators and participants who went away don't hold up the round
  const activeVoterIds = room ? getActiveVoterIds(room, away) : [];
  const voterCount = activeVoterIds.length;
  const votedCount = activeVoterIds.filter((id) => room?.voted?.[id]).length;
  const allVotersHaveVoted = voterCount > 0 && votedCount === voterCount;

  if (wasRemoved) {
    return (
      <RoomMessage title="You were removed" actions={<button onClick={() => router.push('/')} className="btn btn-primary focus-ring">Back to home</button>}>
        You were removed from this room, so you can&apos;t rejoin it.
      </RoomMessage>
    );
  }

  if (isLoading) return <RoomSkeleton />;

  if (error && !isLeavingRoom) {
    return (
      <RoomMessage
        title="Error"
        actions={
          error === 'Room not found' ? (
            <>
              <Link href="/" className="btn focus-ring bg-accent text-white hover:bg-accent-hover">Create a room</Link>
              <Link href="/" className="btn focus-ring border-border text-ink hover:bg-surface-hover">Back to home</Link>
            </>
          ) : (
            <>
              <button onClick={() => window.location.reload()} className="btn btn-primary focus-ring">Try Again</button>
              <Link href="/" className="btn btn-outline focus-ring">Back to home</Link>
            </>
          )
        }
      >
        {error}
      </RoomMessage>
    );
  }

  if (lockedOut) {
    return (
      <RoomMessage
        title="Room locked"
        actions={
          <>
            <button onClick={() => setLookupAttempt((n) => n + 1)} className="btn btn-primary focus-ring">Check again</button>
            <Link href="/" className="btn btn-outline focus-ring">Back to home</Link>
          </>
        }
      >
        Room {roomId} is locked and not accepting new participants. Ask the host to unlock it.
      </RoomMessage>
    );
  }

  if (showNamePrompt) {
    return (
      <NamePrompt
        roomCode={roomId}
        onSubmit={handleJoin}
        isLoading={joining}
        requiresPassword={needsPassword}
        joinError={joinError}
      />
    );
  }

  if (!room || !displayRoom) return <RoomSkeleton />;

  // Room age warning (> 24 hours)
  const createdAtMs = room.createdAt
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ? (typeof (room.createdAt as any).toMillis === 'function' ? (room.createdAt as any).toMillis() : new Date(room.createdAt as string | Date).getTime())
    : 0;
  const isRoomOld = createdAtMs > 0 && Date.now() - createdAtMs > 24 * 60 * 60 * 1000;

  const isSpectating = me?.role === 'spectator';
  const nudgeCount = userId ? getNudgeTargets(room, userId, away).length : 0;
  const readyToReveal = allVotersHaveVoted && !room.autoReveal;

  return (
    <div className="min-h-screen bg-canvas p-4 sm:px-8 sm:py-6">
      <header className="mx-auto mb-4 flex max-w-7xl flex-wrap items-center justify-between gap-x-2 gap-y-3 sm:mb-6">
        <div className="flex items-center gap-2.5">
          <span className="relative h-8 w-8">
            <Image src="/logo-dark.png" alt="Sprintro Logo" width={32} height={32} className="block rounded-lg dark:hidden" />
            <Image src="/logo.png" alt="Sprintro Logo" width={32} height={32} className="hidden rounded-lg dark:block" />
          </span>
          <h1 className="text-2xl font-bold text-ink">Sprintro</h1>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <ThemeToggle />

          {hasJoined && <VotingTimer room={room} isAdmin={isAdmin} />}

          <button onClick={() => setShowShareModal(true)} className="btn btn-outline focus-ring h-10 px-2.5 sm:px-3" title="Invite — show QR code and link">
            <Icon name="link" />
            <span className={TOOLBAR_LABEL}>Invite</span>
            <span className="font-mono font-bold">{room.roomCode}</span>
            {room.hasPassword && (
              <><span className="sr-only">Password protected</span><Icon name="key" className="h-3.5 w-3.5 text-warn-ink" /></>
            )}
            {room.anonymousVoting && (
              <><span className="sr-only">Anonymous voting on</span><Icon name="person" className="h-3.5 w-3.5 text-watch-ink" /></>
            )}
            {room.isLocked && (
              <><span className="sr-only">Room locked</span><Icon name="lock" className="h-3.5 w-3.5 text-danger-ink" /></>
            )}
          </button>

          {FEATURES.sessionSummary && hasJoined && (
            <button onClick={() => setShowSummary(true)} className="btn btn-outline focus-ring h-10 px-2.5 sm:px-3" title="Session summary and export">
              <Icon name="summary" />
              <span className={TOOLBAR_LABEL}>Summary</span>
              {(room.roundHistory?.length ?? 0) > 0 && (
                <span className="rounded-full bg-surface-sunken px-1.5 text-xs font-semibold">{room.roundHistory?.length}</span>
              )}
            </button>
          )}

          {me && (
            <button
              onClick={handleRoleToggle}
              className={`btn focus-ring h-10 px-2.5 sm:px-3 ${isSpectating ? 'border-watch-line bg-watch-soft text-watch-ink' : 'btn-outline'}`}
              title={isSpectating ? 'Switch to Voting Mode' : 'Switch to Spectator Mode'}
              aria-pressed={isSpectating}
            >
              <RoleIcon isSpectating={isSpectating} />
              {/* Both labels share one cell, so the button keeps the width of the longer one */}
              <span className={`${TOOLBAR_LABEL} sm:grid`}>
                <span className={`col-start-1 row-start-1 ${isSpectating ? '' : 'invisible'}`}>Spectating</span>
                <span className={`col-start-1 row-start-1 ${isSpectating ? 'invisible' : ''}`}>Voting</span>
              </span>
            </button>
          )}

          <button
            onClick={handleLeaveRoom}
            className="btn btn-outline focus-ring h-10 px-2.5 sm:px-3 text-danger-ink enabled:hover:border-danger-line enabled:hover:bg-danger-soft"
            title="Leave Room"
          >
            <Icon name="leave" />
            <span className={TOOLBAR_LABEL}>Leave</span>
          </button>
        </div>
      </header>

      {isRoomOld && (
        <div className="mx-auto mb-4 flex max-w-7xl items-center gap-2.5 rounded-xl border border-warn-line bg-warn-soft px-4 py-2.5 text-sm text-warn-ink">
          <Icon name="alert" />
          This room is over 24 hours old and may be stale. Consider creating a new room for your session.
        </div>
      )}

      {/* On phones the voting column comes first */}
      <main className="mx-auto grid max-w-7xl gap-4 lg:grid-cols-4 lg:gap-6">
          <div className="order-2 min-w-0 space-y-4 lg:order-1 lg:col-span-1">
            <div className="panel">
              <div className="p-4">
                <VoteProgressIndicator room={displayRoom} away={away} />
              </div>

              {/* Read-only summary of the room's settings for everyone who can't change them */}
              {!isAdmin && (
                <div className="flex flex-wrap gap-1.5 border-t border-border px-4 py-3" aria-label="Room settings">
                  {[
                    { label: ESTIMATION_SCALES[room.scaleType || 'fibonacci'].name, on: true },
                    { label: 'Auto-reveal', on: !!room.autoReveal },
                    { label: 'Anonymous voting', on: !!room.anonymousVoting },
                    { label: 'Locked', on: !!room.isLocked },
                  ].map(({ label, on }) => (
                    <span key={label} className={`chip ${on ? 'border-accent-line bg-accent-soft text-accent-ink' : 'border-border text-muted line-through'}`}>
                      {label}
                    </span>
                  ))}
                </div>
              )}

              {isAdmin && (
                <HostSettings
                  room={room}
                  collapsed={isRoomSettingsCollapsed}
                  onToggleCollapsed={() => setIsRoomSettingsCollapsed(!isRoomSettingsCollapsed)}
                  onChangeScale={changeScale}
                  onToggleAutoReveal={toggleAutoReveal}
                  onToggleAnonymous={toggleAnonymousVoting}
                  onToggleTooltips={toggleTooltips}
                  onToggleConfetti={toggleConfetti}
                  onToggleLock={toggleRoomLock}
                />
              )}
            </div>

            {/* People / Backlog / Chat — one tabbed panel instead of a long stack */}
            <SideRail
              ariaLabel="Room panels"
              panels={[
                {
                  id: 'people',
                  label: 'People',
                  render: () => (
                    <ParticipantList
                      room={displayRoom}
                      userId={userId}
                      away={away}
                      faceDown={faceDown}
                      onKick={handleKickParticipant}
                      onMakeHost={handleMakeHost}
                      onSetCoHost={handleSetCoHost}
                      onClearVote={handleClearVote}
                    />
                  ),
                },
                ...(FEATURES.backlog && (isAdmin || (room.backlog?.length ?? 0) > 0)
                  ? [{
                      id: 'backlog',
                      label: 'Backlog',
                      badge: room.backlog?.length ?? 0,
                      render: () => (
                        <BacklogPanel
                          backlog={room.backlog || []}
                          ticketIndex={room.ticketIndex ?? null}
                          history={room.roundHistory || []}
                          isAdmin={isAdmin}
                          roundInProgress={roundInProgress}
                          onAdd={handleAddBacklog}
                          onRemove={handleRemoveBacklogItem}
                          onGoTo={handleGoToTicket}
                        />
                      ),
                    }]
                  : []),
                ...(hasJoined && userId && room.participants[userId]
                  ? [{
                      id: 'chat',
                      label: 'Chat',
                      badge: chatUnread,
                      render: (active: boolean) => (
                        <RoomChat
                          active={active}
                          connected={connected}
                          onUnreadChange={setChatUnread}
                          roomId={roomId}
                          userId={userId}
                          userName={room.participants[userId].name}
                        />
                      ),
                    }]
                  : []),
              ]}
            />
          </div>

          {/* gap, not space-y: the phone-only strip would still leave a margin on desktop */}
          <div className="order-1 flex min-w-0 flex-col gap-4 lg:order-2 lg:col-span-3">
            {/* Current ticket — the headline of the voting area. With a backlog, tickets are added there, so there is no empty state */}
            {FEATURES.ticketEntry && (room.ticket || (isAdmin && !FEATURES.backlog)) && (
              <div className="panel p-4 sm:px-6">
                <TicketPanel
                  ticket={room.ticket}
                  isAdmin={isAdmin}
                  onSave={handleSetTicket}
                  position={room.ticketIndex != null && (room.backlog?.length ?? 0) > 0 ? `Ticket ${room.ticketIndex + 1} of ${room.backlog?.length}` : undefined}
                />
              </div>
            )}

            {/* Alone in the room: nudge the host to invite the team */}
            {isAdmin && Object.keys(room.participants).length === 1 && !room.votesRevealed && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-line bg-accent-soft p-4 text-sm sm:px-6">
                <div>
                  <p className="font-semibold text-ink">You&apos;re the only one here</p>
                  <p className="text-muted">Share the room code <span className="font-mono font-bold text-ink">{room.roomCode}</span> or its QR code so your team can join.</p>
                </div>
                <button onClick={() => setShowShareModal(true)} className="btn btn-primary focus-ring">
                  Invite your team
                </button>
              </div>
            )}

            {/* Phone-only glance at who has voted; the full list is in the People tab */}
            <div className="lg:hidden">
              <ParticipantStrip room={displayRoom} userId={userId} away={away} faceDown={faceDown} />
            </div>

            {/* Voting cards, replaced by the results in the same spot once votes are revealed, so nothing jumps */}
            {room.votesRevealed ? (
              <VoteStats room={room} userId={userId ?? ''} myVote={selectedCard} revealing={revealing} />
            ) : (
              <VotingCards room={room} userId={userId} selectedCard={selectedCard} nudge={activeNudge} onVote={handleVote} />
            )}

            {isAdmin && !room.votesRevealed && (
              <div className={ACTION_BAR}>
                <button onClick={handleReveal} className={`btn focus-ring w-full py-3 text-base sm:w-auto sm:min-w-[16rem] ${readyToReveal ? 'btn-positive font-bold' : 'btn-primary'}`}>
                  {readyToReveal ? <><Icon name="check" className="h-5 w-5" /> All Voted - Reveal Now!</> : 'Reveal Votes'}
                </button>
                {readyToReveal && <p className="text-sm font-medium text-positive-ink">Everyone has voted! Click to reveal.</p>}
                {!allVotersHaveVoted && (
                  <div className="flex flex-wrap items-center justify-center gap-x-2">
                    <p className="text-sm text-muted">{voterCount === 0 ? 'No voters in room' : `${votedCount} of ${voterCount} voted`}</p>
                    {nudgeCount > 0 && (
                      <button
                        onClick={handleNudge}
                        disabled={nudgeCoolingDown}
                        className="btn btn-ghost focus-ring px-2.5 py-1.5 text-accent-ink"
                        title="Remind everyone who hasn't voted yet"
                      >
                        <Icon name={nudgeCoolingDown ? 'check' : 'bell'} />
                        {nudgeCoolingDown ? 'Nudge sent' : `Nudge ${nudgeCount} ${nudgeCount === 1 ? 'person' : 'people'}`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {!isAdmin && !room.votesRevealed && (
              <p role="status" className={`text-center text-sm text-muted ${ACTION_BAR}`}>
                {allVotersHaveVoted ? 'Everyone has voted — waiting for the host to reveal' : 'Waiting for the host to reveal votes'}
              </p>
            )}

            {/* After reveal: host records the agreed estimate (which is prefilled, so not before the cards have turned); everyone sees it once saved */}
            {room.votesRevealed && !FEATURES.finalEstimates && isAdmin && (
              <div className={ACTION_BAR}>
                <button onClick={handleReset} className="btn btn-primary focus-ring w-full py-3 text-base sm:w-auto sm:min-w-[16rem]">
                  New Round
                </button>
              </div>
            )}
            {room.votesRevealed && !revealing && FEATURES.finalEstimates && (
              <EstimateControls room={room} isAdmin={isAdmin} onFinalize={handleFinalize} onRevote={handleRevote} onSkip={handleReset} />
            )}

            {/* Pointless on a touch screen with no keyboard */}
            <p className="pt-2 text-center text-xs text-muted [@media(hover:none)]:hidden">
              Press <kbd className="kbd">H</kbd> for keyboard shortcuts
            </p>
          </div>
      </main>

      {confirmDialog}

      {toastRegion}

      {/* Session Summary Modal */}
      {FEATURES.sessionSummary && showSummary && room?.roomCode && (
        <SessionSummary
          roomCode={room.roomCode}
          history={room.roundHistory || []}
          onClose={() => setShowSummary(false)}
        />
      )}

      {/* Share / QR Code Modal */}
      {showShareModal && room?.roomCode && (
        <ShareRoomModal
          roomCode={room.roomCode}
          hasPassword={room.hasPassword}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {/* Keyboard Shortcuts Help */}
      {hasJoined && room && userId && (
        <KeyboardShortcuts
          isAdmin={isAdmin}
          isSpectator={room.participants[userId]?.role === 'spectator'}
          onQuickVote={handleVote}
          onRevealVotes={handleReveal}
          onNewRound={handleReset}
          onToggleSpectator={handleRoleToggle}
          availableValues={ESTIMATION_SCALES[room.scaleType || 'fibonacci'].values}
        />
      )}
    </div>
  );
}
