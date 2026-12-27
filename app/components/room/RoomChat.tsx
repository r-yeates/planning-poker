'use client';

import { useState, useEffect, useRef } from 'react';
import { collection, addDoc, onSnapshot, query, orderBy, limitToLast } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import Icon from './Icon';

// Only the most recent messages are loaded. firestore.rules refuses more than 100
const MESSAGE_LIMIT = 100;

interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  text: string;
  timestamp: number;
}

interface RoomChatProps {
  roomId: string;
  userId: string;
  userName: string;
  /** Whether the chat's tab is showing */
  active?: boolean;
  /** False while the browser tab is idle, to stop listening for messages */
  connected?: boolean;
  /** Reports the number of messages that arrived while the chat wasn't being viewed. */
  onUnreadChange?: (count: number) => void;
}

export default function RoomChat({ roomId, userId, userName, active = true, connected = true, onUnreadChange }: RoomChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  // Ids rather than a count: once the limit is reached, new messages push out old ones and the count stays put
  const loadedIdsRef = useRef<string[]>([]);
  const seenIdsRef = useRef(new Set<string>());
  const oldestLoadedRef = useRef<number | null>(null);

  const isViewingRef = useRef(active);
  isViewingRef.current = active;
  const onUnreadChangeRef = useRef(onUnreadChange);
  onUnreadChangeRef.current = onUnreadChange;

  useEffect(() => {
    onUnreadChangeRef.current?.(unreadCount);
  }, [unreadCount]);

  useEffect(() => {
    if (!connected) return;
    const q = query(
      collection(db, 'rooms', roomId, 'messages'),
      orderBy('timestamp', 'asc'),
      limitToLast(MESSAGE_LIMIT)
    );

    const unsub = onSnapshot(q, (snap) => {
      const msgs: ChatMessage[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ChatMessage, 'id'>),
      }));
      // Deleted messages (someone left) let older ones back into the window, and those aren't new
      const oldest = oldestLoadedRef.current;
      if (oldest !== null) msgs.filter((m) => m.timestamp < oldest).forEach((m) => seenIdsRef.current.add(m.id));
      oldestLoadedRef.current = msgs[0]?.timestamp ?? null;
      setMessages(msgs);
      loadedIdsRef.current = msgs.map((m) => m.id);

      if (isViewingRef.current) {
        seenIdsRef.current = new Set(loadedIdsRef.current);
        setUnreadCount(0);
      } else {
        setUnreadCount(msgs.filter((m) => !seenIdsRef.current.has(m.id)).length);
      }
    });

    return unsub;
  }, [roomId, connected]);

  // Switching to the chat's tab marks everything as read
  useEffect(() => {
    if (active) {
      seenIdsRef.current = new Set(loadedIdsRef.current);
      setUnreadCount(0);
    }
  }, [active]);

  // Scroll to bottom when new messages arrive (when the chat is showing)
  useEffect(() => {
    if (active) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, active]);

  const handleSend = async () => {
    const text = inputText.trim();
    if (!text || isSending) return;

    setInputText('');
    setSendFailed(false);
    setIsSending(true);
    try {
      await addDoc(collection(db, 'rooms', roomId, 'messages'), {
        userId,
        name: userName,
        text,
        timestamp: Date.now(),
      });
    } catch {
      setInputText(text); // restore on error
      setSendFailed(true);
    } finally {
      setIsSending(false);
    }
  };

  const formatTime = (ts: number) => {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="flex flex-col">
      <div className="max-h-80 min-h-[220px] space-y-3 overflow-y-auto p-3">
        {messages.length === 0 && (
          <p className="flex min-h-[196px] items-center justify-center text-center text-sm text-muted">
            No messages yet. Start the conversation!
          </p>
        )}
        {messages.map((msg) => {
          const isOwn = msg.userId === userId;
          return (
            <div key={msg.id} className={`flex flex-col gap-1 ${isOwn ? 'items-end' : 'items-start'}`}>
              <div className="px-1 text-xs text-muted">
                {isOwn ? 'You' : msg.name} · {formatTime(msg.timestamp)}
              </div>
              <div
                className={`max-w-[85%] break-words rounded-2xl px-3 py-2 text-sm ${
                  isOwn ? 'rounded-tr-md bg-accent text-white' : 'rounded-tl-md bg-surface-sunken text-ink'
                }`}
              >
                {msg.text}
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {sendFailed && (
        <p role="alert" className="px-3 pb-2 text-xs text-danger-ink">
          Message not sent. Check your connection and that your device&apos;s clock is right, then try again.
        </p>
      )}

      <div className="flex gap-2 border-t border-border p-3">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
          placeholder="Type a message..."
          aria-label="Message"
          maxLength={500}
          className="input min-w-0 flex-1"
        />
        <button onClick={handleSend} disabled={!inputText.trim() || isSending} className="btn btn-primary focus-ring h-10 w-10 shrink-0 p-0" aria-label="Send message">
          <Icon name="send" />
        </button>
      </div>
    </div>
  );
}
