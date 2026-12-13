import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { noteTodayTap } from './todayExtras';

// Today's sections open and close by their label (Steve, Dec 2026: "since it
// can be overwhelming, let's always show Your Day and make the other cards
// collapsible"; "start out collapsible and have users click the labels").
// Your day always shows; Your hound, the Move board and Your games start
// closed, and each remembers on this phone whether you opened it.

export type CollapsibleSection = 'hound' | 'move' | 'games';

const KEY = 'hound.today.sectionsOpen';
let state: Partial<Record<CollapsibleSection, boolean>> = {};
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

export function isSectionOpen(kind: CollapsibleSection): boolean {
  return !!state[kind];
}

export function toggleSection(kind: CollapsibleSection): void {
  const open = !state[kind];
  state = { ...state, [kind]: open };
  noteTodayTap(`section_${open ? 'open' : 'close'}_${kind}`);
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  listeners.forEach((f) => f());
}

// Re-renders when a section opens or closes (or the saved state arrives).
export function useTodaySections(): { open: (k: CollapsibleSection) => boolean; toggle: (k: CollapsibleSection) => void; loaded: boolean } {
  const [, setTick] = useState(0);
  useEffect(() => {
    const f = () => setTick((t) => t + 1);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return { open: isSectionOpen, toggle: toggleSection, loaded };
}
