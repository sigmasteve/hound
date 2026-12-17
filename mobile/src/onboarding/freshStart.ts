import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// A new account's first day stays quiet (Steve, Dec 2026, after watching
// someone set up: "it showed all the guided flows at the same time. It took
// forever to get to the Today screen ... First experience matters and has
// to be a LOT faster"; then, testing a new account on staging: he left Hound
// to send a screenshot, came back, and the Move board check-in was on top:
// "We have to wait longer before showing NEW SHIT to new users"). For the
// account's first 24 hours on this phone Today shows itself and the
// three-step tour only: no pop-ups (they become toasts), no Try this (the
// wizard just picked their Globals), no Move board check-in, no
// notifications card or ask, no What's new tours. Kept on the phone per
// account, so leaving Hound or starting it again doesn't end it.

const QUIET_MS = 24 * 60 * 60 * 1000;
const key = (userId: string) => `hound.quietUntil.${userId}`;

let quietUntil = 0;
let loadedFor: string | null = null;
// Marked in memory before the phone's copy was read (the wizard's last page).
let markedFor: string | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

async function load(userId: string): Promise<void> {
  if (loadedFor === userId) return;
  const v = await AsyncStorage.getItem(key(userId)).catch(() => null);
  if (loadedFor === userId) return;
  loadedFor = userId;
  quietUntil = Math.max(markedFor === userId ? quietUntil : 0, Number(v) || 0);
  notify();
}

// The wizard's last page, or Today finding the first tour still to show.
// Starts the quiet day once; it's never moved later.
export function markFreshStart(userId?: string | null): void {
  if (quietUntil > 0 && (!userId || markedFor === userId || loadedFor === userId)) return;
  quietUntil = Date.now() + QUIET_MS;
  markedFor = userId ?? null;
  notify();
  if (userId) {
    AsyncStorage.getItem(key(userId))
      .then((v) => {
        if (Number(v) > 0) {
          quietUntil = Number(v);
          notify();
        } else {
          return AsyncStorage.setItem(key(userId), String(quietUntil));
        }
      })
      .catch(() => {});
  }
}

export function isFreshStart(): boolean {
  return Date.now() < quietUntil;
}

// For Today: true while the account's quiet day lasts, and while the phone
// is still reading it (a few milliseconds), so nothing flashes in first.
export function useFreshStart(userId: string | null | undefined): boolean {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    if (userId) void load(userId);
    // Check again when the quiet day ends while Today is open.
    const left = quietUntil - Date.now();
    const t = left > 0 && left < QUIET_MS + 1000 ? setTimeout(l, left + 50) : null;
    return () => {
      listeners.delete(l);
      if (t) clearTimeout(t);
    };
  }, [userId]);
  if (userId && loadedFor !== userId) return true;
  return isFreshStart();
}
