'use client';

import { useState, useEffect, useRef, memo } from 'react';
import type { Room } from '@/lib/firebase';
import { roomAction } from '@/lib/room-api';
import Icon from './Icon';

interface VotingTimerProps {
  room: Room;
  isAdmin: boolean;
}

const VotingTimer = ({ room, isAdmin }: VotingTimerProps) => {
  const [timeInput, setTimeInput] = useState('5');
  const [remainingTime, setRemainingTime] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [showNotification, setShowNotification] = useState(false);
  const [notificationVisible, setNotificationVisible] = useState(false); // For animation
  const [notificationExiting, setNotificationExiting] = useState(false); // For exit animation
  const [wasRunning, setWasRunning] = useState(false);
  const notificationTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (room.timer && room.timer.isRunning && room.timer.startTime) {
      const now = Date.now();
      const elapsed = Math.floor((now - room.timer.startTime) / 1000);
      const remaining = Math.max(0, room.timer.duration - elapsed);
      setRemainingTime(remaining);
      setIsRunning(remaining > 0 && room.timer.isRunning);
      
      // Track that timer was running
      if (remaining > 0) {
        setWasRunning(true);
      }
    } else {
      setRemainingTime(0);
      setIsRunning(false);
    }
  }, [room.timer]);

  // Timer countdown effect
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    if (isRunning && remainingTime > 0) {
      interval = setInterval(() => {
        setRemainingTime((prev) => {
          const newTime = prev - 1;
          if (newTime <= 0) {
            setIsRunning(false);
            return 0;
          }
          return newTime;
        });
      }, 1000);
    }

    return () => {
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [isRunning, remainingTime]);

  useEffect(() => {
    // Only show notification if timer was actually running and now reached 0
    if (remainingTime === 0 && !isRunning && wasRunning && room.timer && room.timer.startTime) {
      setShowControls(false);
      setShowNotification(true);
      setNotificationVisible(false); // Start hidden
      setNotificationExiting(false);
      setWasRunning(false); // Reset the flag
      
      // Start slide-in animation after a brief delay
      setTimeout(() => {
        setNotificationVisible(true);
      }, 50);
      
      // Auto-dismiss after 4s (from when visible)
      if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
      notificationTimeoutRef.current = setTimeout(() => {
        setNotificationExiting(true);
      }, 4050); // 4s + 50ms delay
    }
  }, [isRunning, remainingTime, wasRunning, room.timer]);

  // When exit animation starts, hide notification after animation
  useEffect(() => {
    if (notificationExiting) {
      // Wait for animation (500ms) before hiding
      const t = setTimeout(() => {
        setShowNotification(false);
        setNotificationVisible(false);
        setNotificationExiting(false);
      }, 500);
      return () => clearTimeout(t);
    }
  }, [notificationExiting]);

  // Clean up timeout on unmount or when notification is dismissed
  useEffect(() => {
    return () => {
      if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
    };
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowControls(false);
      }
    };

    if (showControls) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showControls]);

  // Reset notification state when starting or stopping timer
  const resetNotificationState = () => {
    setShowNotification(false);
    setNotificationVisible(false);
    setNotificationExiting(false);
    if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
  };

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const startTimer = async () => {
    if (!isAdmin) return;
    resetNotificationState();
    
    const minutes = Math.min(180, Math.max(1, parseInt(timeInput) || 5));
    
    try {
      await roomAction('timer', { roomCode: room.roomCode, op: 'start', minutes });
    } catch (error) {
      console.error('Error starting timer:', error);
    }
  };

  const resetTimer = async () => {
    if (!isAdmin) return;
    resetNotificationState();
    setWasRunning(false);
    
    try {
      await roomAction('timer', { roomCode: room.roomCode, op: 'reset' });
    } catch (error) {
      console.error('Error resetting timer:', error);
    }
  };

  const addTime = async (minutes: number) => {
    if (!isAdmin || !room.timer || !room.timer.isRunning) return;
    
    try {
      await roomAction('timer', { roomCode: room.roomCode, op: 'add', minutes });
    } catch (error) {
      console.error('Error adding time:', error);
    }
  };

  // Runs from calm to urgent as the time goes
  const tone =
    remainingTime <= 30 ? 'border-danger-line bg-danger-soft text-danger-ink'
    : remainingTime <= 60 ? 'border-warn-line bg-warn-soft text-warn-ink'
    : 'border-positive-line bg-positive-soft text-positive-ink';

  const popover = 'panel absolute left-0 top-12 z-50 w-60 space-y-3 p-4 shadow-xl sm:left-auto sm:right-0';

  return (
    <>
      {showNotification && (
        <div
          role="status"
          className={`panel fixed left-1/2 top-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 items-center gap-3 p-3 pl-4 shadow-xl transition-all duration-500 ease-out ${
            notificationVisible && !notificationExiting ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0'
          }`}
          style={{ pointerEvents: notificationExiting ? 'none' : 'auto' }}
        >
          <Icon name="clock" className="h-6 w-6 text-accent-ink" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-ink">Timer Complete</div>
            <div className="text-sm text-muted">The voting timer has ended.</div>
          </div>
          <button
            onClick={() => {
              setNotificationExiting(true);
              if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
            }}
            className="btn btn-ghost btn-icon focus-ring"
            aria-label="Dismiss"
          >
            <Icon name="close" />
          </button>
        </div>
      )}

      {isRunning ? (
        // Everyone sees the countdown; only the host and co-hosts can open the controls
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={isAdmin ? () => setShowControls(!showControls) : undefined}
            aria-expanded={isAdmin ? showControls : undefined}
            className={`btn focus-ring h-10 px-2.5 sm:px-3 ${tone} ${isAdmin ? '' : 'cursor-default'}`}
            title={isAdmin ? 'Timer running - click for options' : `Timer: ${formatTime(remainingTime)} remaining`}
          >
            <Icon name="clock" />
            <span className="font-bold tabular-nums">{formatTime(remainingTime)}</span>
          </button>

          {isAdmin && showControls && (
            <div className={popover}>
              <div className="text-sm font-semibold text-ink">Timer Controls</div>
              <div className="grid grid-cols-2 gap-2">
                {[1, 2].map((minutes) => (
                  <button
                    key={minutes}
                    onClick={() => {
                      addTime(minutes);
                      setShowControls(false);
                    }}
                    className="btn btn-outline focus-ring"
                  >
                    +{minutes} min
                  </button>
                ))}
              </div>
              <button
                onClick={() => {
                  resetTimer();
                  setShowControls(false);
                }}
                className="btn btn-danger focus-ring w-full"
              >
                Stop Timer
              </button>
            </div>
          )}
        </div>
      ) : isAdmin ? (
        <div className="relative" ref={dropdownRef}>
          <button onClick={() => setShowControls(!showControls)} aria-expanded={showControls} className="btn btn-outline focus-ring h-10 px-2.5 sm:px-3" title="Start Timer">
            <Icon name="clock" />
            <span className="sr-only sm:not-sr-only">Timer</span>
          </button>

          {showControls && (
            <div className={popover}>
              <div className="text-sm font-semibold text-ink">Start Voting Timer</div>
              <div className="grid grid-cols-3 gap-2">
                {['2', '5', '10'].map((minutes) => (
                  <button
                    key={minutes}
                    onClick={() => setTimeInput(minutes)}
                    aria-pressed={timeInput === minutes}
                    className={`btn focus-ring px-2 ${timeInput === minutes ? 'border-accent-line bg-accent-soft text-accent-ink' : 'btn-outline'}`}
                  >
                    {minutes}m
                  </button>
                ))}
              </div>
              <div>
                <label htmlFor="timer-minutes" className="mb-1 block text-xs text-muted">Duration (minutes)</label>
                <input id="timer-minutes" type="number" value={timeInput} onChange={(e) => setTimeInput(e.target.value)} min="1" max="60" className="input" placeholder="5" />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    startTimer();
                    setShowControls(false);
                  }}
                  className="btn btn-primary focus-ring flex-1"
                >
                  Start
                </button>
                <button onClick={() => setShowControls(false)} className="btn btn-ghost focus-ring">Cancel</button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </>
  );
};

export default memo(VotingTimer);
