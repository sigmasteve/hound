import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isFreshStart } from '../onboarding/freshStart';

// One interruption a day (Steve, Dec 2026, for the Jan 1 launch: "I want to
// limit things by days, not open or bringing to the foreground"; he picked
// "One a day, all shared"). Today's pop-ups (the year recap, a level up, a
// Hound streak stop, the league result, a Journey stop, the username ask, the
// moon catch-up), What's new and the yard tour, and the notifications ask
// share one slot per person per calendar day on this phone. Whatever doesn't
// get it waits for another day (it stays pending) or, where it's a small
// earned moment, is a toast.
//
// Not counted: the first day's own tour (quiet day, freshStart.ts), Health
// asking again, the notices above Today, Needs you, and anything inside a
// screen the person opened (How to play and the like).
//
// Pop-ups that ask within a moment of each other (Today's loads all land at
// once) are weighed together: the first ask starts a short wait, and the
// highest in PRIORITY gets the slot. Tours and the notifications card take
// it only once that's settled (`slotLate`), so an earned moment comes first.

export type SlotKind =
  | 'year_recap'
  | 'level_up'
  | 'hound_streak'
  | 'league'
  | 'journey'
  | 'push_ask'
  | 'username'
  | 'moon_catchup';

// Highest first. Tours (What's new, the yard tour) come after all of these.
export const PRIORITY: SlotKind[] = ['year_recap', 'level_up', 'hound_streak', 'league', 'journey', 'push_ask', 'username', 'moon_catchup'];

const GRACE_MS = 1500;
// After an open, how long tours and the notifications card wait for a pop-up.
const LATE_MS = 4000;

const key = (userId: string) => `hound.dailySlot.${userId}`;

export function dayKey(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

interface Held {
  day: string;
  by: string;
}

let userFor: string | null = null;
let held: Held | null = null;
let loaded = false;
let loading: Promise<void> | null = null;
let openedAt = Date.now();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// An invite link opened Hound (a Global's, a challenge's, a club's or a
// friend's): Today's pop-ups and tours stay out of the way for the rest of
// this visit, so the invite is the first thing seen (Steve, Dec 31 2026: his
// wife's tap landed on Today's pop-up first). Nothing is used up: what didn't
// show waits for the next open, as when the slot is taken. Ends when Hound
// goes to the background.
let inviteHold = false;
export function holdForInvite(): void {
  inviteHold = true;
}
export function heldForInvite(): boolean {
  return inviteHold;
}

AppState.addEventListener('change', (s) => {
  if (s === 'background') inviteHold = false;
  if (s === 'active') {
    openedAt = Date.now();
    notify();
  }
});

export function loadDailySlot(userId: string): Promise<void> {
  if (userFor === userId && loading) return loading;
  userFor = userId;
  loaded = false;
  held = null;
  loading = AsyncStorage.getItem(key(userId))
    .then((raw) => {
      if (userFor !== userId) return;
      try {
        const v = raw ? (JSON.parse(raw) as Held) : null;
        held = v && typeof v.day === 'string' && typeof v.by === 'string' ? v : null;
      } catch {
        held = null;
      }
    })
    .catch(() => {})
    .finally(() => {
      if (userFor !== userId) return;
      loaded = true;
      notify();
    });
  return loading;
}

// Pure, for the tests: is the day's slot free for `id`?
export function freeFor(h: Held | null, id: string, today: string): boolean {
  return !h || h.day !== today || h.by === id;
}

export function holdsSlot(id: string): boolean {
  return !!held && held.day === dayKey() && held.by === id;
}

export function slotFree(id: string): boolean {
  return loaded && freeFor(held, id, dayKey());
}

// Take the day's slot for `id` (a pop-up's kind or a tour's id). True if it's
// yours now, or already was today.
export function takeSlot(id: string): boolean {
  if (!userFor || !slotFree(id)) return false;
  if (holdsSlot(id)) return true;
  held = { day: dayKey(), by: id };
  AsyncStorage.setItem(key(userFor), JSON.stringify(held)).catch(() => {});
  notify();
  return true;
}

// Pop-ups asking now, waiting for the short wait to end.
let pending: { kind: SlotKind; resolve: (ok: boolean) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

// Pure, for the tests: which of these asks wins.
export function pick(kinds: SlotKind[]): SlotKind | null {
  let best: SlotKind | null = null;
  for (const k of kinds) if (best === null || PRIORITY.indexOf(k) < PRIORITY.indexOf(best)) best = k;
  return best;
}

function decide() {
  timer = null;
  const asks = pending;
  pending = [];
  const best = pick(asks.map((a) => a.kind));
  let given = false;
  for (const a of asks) {
    const ok = !inviteHold && !given && a.kind === best && takeSlot(a.kind);
    if (ok) given = true;
    a.resolve(ok);
  }
  notify();
}

// May this pop-up show now? Waits a moment so Today's other pop-ups can ask
// too, then the highest gets the day's slot. Never on a new account's quiet
// first day.
export async function requestPopup(kind: SlotKind): Promise<boolean> {
  if (isFreshStart() || inviteHold) return false;
  if (loading) await loading;
  if (!slotFree(kind)) return false;
  if (holdsSlot(kind)) return true;
  return new Promise<boolean>((resolve) => {
    pending.push({ kind, resolve });
    if (!timer) timer = setTimeout(decide, GRACE_MS);
  });
}

// For tours and the notifications card on Today: free once this open's
// pop-ups have had their chance (or already theirs today).
export function slotLate(id: string): boolean {
  if (inviteHold) return false;
  if (holdsSlot(id)) return true;
  return slotFree(id) && pending.length === 0 && Date.now() - openedAt >= LATE_MS;
}

// Re-renders when the slot changes, and once LATE_MS after an open.
export function useDailySlot(userId: string | null | undefined): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (userId) void loadDailySlot(userId);
    const l = () => setN((x) => x + 1);
    listeners.add(l);
    let t: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (t) clearTimeout(t);
      const left = openedAt + LATE_MS - Date.now();
      t = left > 0 ? setTimeout(() => setN((x) => x + 1), left + 50) : null;
    };
    arm();
    const onOpen = () => arm();
    listeners.add(onOpen);
    return () => {
      listeners.delete(l);
      listeners.delete(onOpen);
      if (t) clearTimeout(t);
    };
  }, [userId]);
  return n;
}
