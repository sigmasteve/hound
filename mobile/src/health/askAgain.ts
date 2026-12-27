import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { HealthProvider } from './types';
import { noteHealthSync } from './syncLog';
import { isFreshStart } from '../onboarding/freshStart';
import { syncAllChallenges } from '../challenges/appSync';

// Asking Apple Health again (0474; Steve, Dec 2026, Dee_Man's iPhone: every
// read "Authorization not determined", every day saved as 0). Hound asked
// for Health once, when the Connect screen or the welcome wizard showed,
// and remembered that on the phone. A reinstall, or a new iPhone restored
// from a backup, brings that memory back but not Apple Health's answer, so
// Hound never asked again and read nothing.
//
// Now, on an iPhone whose Hound has no answer on Steps, opening Hound shows
// Apple's sheet: at most once a day and three times in all, never on a new
// account's quiet first day (the wizard asks then). Apple shows the sheet
// only while there's no answer, so nobody who answered sees it again. After
// three, the "Hound can't see your steps" banner on Today does the asking.

const KEY = 'hound.health.askAgain.v1';
const MAX_ASKS = 3;
const GAP_MS = 20 * 60 * 60 * 1000;

let busy = false;

async function maybeAsk(health: HealthProvider): Promise<void> {
  if (busy || Platform.OS !== 'ios' || !health.needsHealthAsk || isFreshStart()) return;
  if (AppState.currentState !== 'active') return;
  busy = true;
  try {
    if (!(await health.needsHealthAsk())) return;
    const raw = await AsyncStorage.getItem(KEY).catch(() => null);
    const seen = raw ? (JSON.parse(raw) as { n: number; at: number }) : { n: 0, at: 0 };
    if (seen.n >= MAX_ASKS) {
      noteHealthSync('health_ask', 'gave_up');
      return;
    }
    if (Date.now() - seen.at < GAP_MS) return;
    await AsyncStorage.setItem(KEY, JSON.stringify({ n: seen.n + 1, at: Date.now() })).catch(() => {});
    await askHealthAgain(health);
  } finally {
    busy = false;
  }
}

// Shows Apple's sheet and, once answered, syncs straight away so the day's
// steps fill in. Also the banner's Fix it. Apple never says whether reading
// was allowed, only that a decision was made.
export async function askHealthAgain(health: HealthProvider): Promise<void> {
  noteHealthSync('health_ask', 'asked');
  await health.requestAuthorization().catch(() => 'denied');
  const still = health.needsHealthAsk ? await health.needsHealthAsk().catch(() => false) : false;
  noteHealthSync('health_ask', still ? 'no_answer' : 'answered');
  if (!still) await syncAllChallenges(health, { force: true }).catch(() => {});
}

// Main's: when Hound opens and each time it comes back to the front.
export function useHealthAskAgain(health: HealthProvider): void {
  useEffect(() => {
    maybeAsk(health).catch(() => {});
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') maybeAsk(health).catch(() => {});
    });
    return () => sub.remove();
  }, [health]);
}
