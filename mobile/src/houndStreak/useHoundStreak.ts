import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { getHoundStreak, type HoundStreak } from './houndStreakApi';
import { isSupabaseConfigured } from '../lib/supabase';
import { onBonesChanged } from '../bones/bonesChanged';
import { onAppSynced } from '../challenges/appSync';

// One copy of the streak for the whole app (the top bar, Today, the sheet),
// read again when Hound comes to the front, after a sync and when Bones change
// (a turn played, a fast ended). Reads at most every 20 seconds unless forced.

let current: HoundStreak | null = null;
let lastRead = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<(s: HoundStreak | null) => void>();
const sheetListeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l(current);
}

export function refreshHoundStreak(force = false): Promise<void> {
  if (!isSupabaseConfigured) return Promise.resolve();
  if (inFlight) return inFlight;
  if (!force && Date.now() - lastRead < 20_000) return Promise.resolve();
  inFlight = getHoundStreak()
    .then((s) => {
      current = s;
      lastRead = Date.now();
      emit();
    })
    .catch(() => {})
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

// After a moment is seen, so it doesn't come back before the next read.
export function patchHoundStreak(p: Partial<HoundStreak>) {
  if (!current) return;
  current = { ...current, ...p };
  emit();
}

export function clearHoundStreak() {
  current = null;
  lastRead = 0;
  emit();
}

// The sheet opens from anywhere (a push, Needs you, the yard's action).
export function openStreakSheet() {
  for (const l of sheetListeners) l();
}
export function onOpenStreakSheet(fn: () => void): () => void {
  sheetListeners.add(fn);
  return () => {
    sheetListeners.delete(fn);
  };
}

export function useHoundStreak(userId: string | null | undefined): { streak: HoundStreak | null; refresh: (force?: boolean) => void } {
  const [s, setS] = useState<HoundStreak | null>(current);
  useEffect(() => {
    if (!userId) return;
    listeners.add(setS);
    void refreshHoundStreak();
    const subs = [
      onBonesChanged(() => void refreshHoundStreak(true)),
      onAppSynced(() => void refreshHoundStreak(true)),
    ];
    const app = AppState.addEventListener('change', (st) => {
      if (st === 'active') void refreshHoundStreak(true);
    });
    return () => {
      listeners.delete(setS);
      subs.forEach((u) => u());
      app.remove();
    };
  }, [userId]);
  const refresh = useCallback((force = true) => void refreshHoundStreak(force), []);
  return { streak: userId ? s : null, refresh };
}

export function currentHoundStreak(): HoundStreak | null {
  return current;
}
