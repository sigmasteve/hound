import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { noteTodayTap } from './todayExtras';

// Today's sections open and close by their label (Steve, Dec 2026: "since it
// can be overwhelming, let's always show Your Day and make the other cards
// collapsible"; "start out collapsible and have users click the labels").
// Your day always shows; Your hound, the Move board and Your games start
// closed, and a section opened on an earlier day starts closed again each
// morning (0424; Steve, Dec 2026: "I want the Today sections to be close each
// morning ... Default closed is a better view"), unless Customize Today's
// "Keep them open" is on: then each remembers on this phone whether you
// opened it.

export type CollapsibleSection = 'hound' | 'move' | 'games';
// Sections that open and close but aren't in Customize Today's order: the
// Training card (0404, only with a race plan; Steve, Dec 2026: "Training Card
// should also be closed by default to keep with the overall aesthetic").
export type OpenKey = CollapsibleSection | 'train' | 'rivalry' | 'pair';

const KEY = 'hound.today.sectionsOpen';
type Saved = Partial<Record<OpenKey, boolean>> & { day?: string };
let state: Saved = {};
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// What's open today: with closeDaily, nothing opened on an earlier day.
const current = (closeDaily: boolean): Saved => (closeDaily && state.day !== todayKey() ? {} : state);
let loaded = false;
const listeners = new Set<() => void>();

AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (raw) state = { ...JSON.parse(raw), ...state };
  })
  .catch(() => {})
  .finally(() => {
    loaded = true;
    listeners.forEach((f) => f());
  });

export function isSectionOpen(kind: OpenKey, closeDaily = false): boolean {
  return !!current(closeDaily)[kind];
}

export function toggleSection(kind: OpenKey, closeDaily = false): void {
  const now = current(closeDaily);
  const open = !now[kind];
  state = { ...now, [kind]: open, day: todayKey() };
  noteTodayTap(`section_${open ? 'open' : 'close'}_${kind}`);
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  listeners.forEach((f) => f());
}

// Re-renders when a section opens or closes (or the saved state arrives).
export function useTodaySections(closeDaily = false): { open: (k: OpenKey) => boolean; toggle: (k: OpenKey) => void; loaded: boolean } {
  const [, setTick] = useState(0);
  useEffect(() => {
    const f = () => setTick((t) => t + 1);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return { open: (k) => isSectionOpen(k, closeDaily), toggle: (k) => toggleSection(k, closeDaily), loaded };
}
