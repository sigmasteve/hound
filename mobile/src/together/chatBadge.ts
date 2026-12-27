// Unread chat messages, shared by the tab bar (Together's red count), the
// Friends side's "Chats" button and the chat screens, so they agree: a chat
// screen calls refreshUnreadChats() after reading, and every place updates.
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { getUnreadChats } from './socialApi';

let unread = 0;
let lastAt = 0;
let inFlight: Promise<number> | null = null;
const listeners = new Set<(n: number) => void>();

function set(n: number) {
  if (n === unread) return;
  unread = n;
  listeners.forEach((l) => l(n));
}

// Ask the server (at most every 20 s unless forced).
export function refreshUnreadChats(force = false): Promise<number> {
  if (!force && Date.now() - lastAt < 20_000) return Promise.resolve(unread);
  if (inFlight) return inFlight;
  inFlight = getUnreadChats()
    .then((n) => {
      lastAt = Date.now();
      set(n);
      return n;
    })
    .catch(() => unread)
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export function peekUnreadChats(): number {
  return unread;
}

// The count, kept fresh: on mount, every minute while Hound is open, and
// whenever it comes back to the front.
export function useUnreadChats(): number {
  const [n, setN] = useState(unread);
  useEffect(() => {
    listeners.add(setN);
    refreshUnreadChats();
    const t = setInterval(() => refreshUnreadChats(), 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refreshUnreadChats(true));
    return () => {
      listeners.delete(setN);
      clearInterval(t);
      sub.remove();
    };
  }, []);
  return n;
}
