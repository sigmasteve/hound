import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { supabaseChallengesProvider } from './supabaseChallenges';
import {
  isWorthSyncing,
  sharedHealthReads,
  syncBingoProgressFromDevice,
  syncChallengeProgressFromDevice,
  syncChecklistFromDevice,
  syncSeventyFiveFromDevice,
} from './deviceSync';
import { recordDailyStepTotal, recordYesterdayStepTotal } from '../leaderboard/supabaseStepsRank';
import { recordWorkoutHistory } from '../workouts/supabaseWorkoutHistory';
import { syncWatchRecordings } from '../record/watchRecordings';
import { localDayKey } from '../goals/goals';
import { isSupabaseConfigured, signedInUserId } from '../lib/supabase';
import type { Challenge } from './types';
import type { HealthProvider } from '../health/types';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { flushHealthSync, noteOncePerDay } from '../health/syncLog';
import { isFreshStart } from '../onboarding/freshStart';

// Steps to every running challenge, from wherever Hound is (Steve, Nov
// 2026). This used to run only on Today, and Main draws only the tab
// you're on, so coming back to Hound left on Challenges, Clubs, Friends
// or You sent nothing until you went to Today or opened that challenge.
// Now Main runs it (useAppSync) when Hound opens, every time it comes
// back to the front and every 10 minutes while it's open; Today calls the
// same function and waits for it before reading the boards.

const MIN_GAP_MS = 60_000;
const EVERY_MS = 10 * 60_000;

let running: Promise<void> | null = null;
let lastAt = 0;
let lastHealth: HealthProvider | null = null;
const listeners = new Set<() => void>();

// The provider is sample data until the phone's own is resolved
// (HealthContext): never send that. Nor from the web (Hound on the web,
// webProvider): it only shows what the phone synced.
function usable(health: HealthProvider): boolean {
  return health.platform !== 'mock' && Platform.OS !== 'web';
}

// Brings every running challenge (and ones ended in the last two days,
// whose late steps still count) up to date from the phone's health data,
// plus today's total (Step rank, and Hound'opoly, Doors and Pack Wars on
// the server). One at a time: a call while one is running gets that one;
// a call within a minute of the last does nothing, unless the health
// provider changed. `challenges` saves a fetch when the caller has them.
export function syncAllChallenges(health: HealthProvider, opts: { challenges?: Challenge[]; force?: boolean } = {}): Promise<void> {
  if (running) return running;
  if (!isSupabaseConfigured || !usable(health)) return Promise.resolve();
  // force: right after asking Health again (Move's notice), not a minute later.
  if (!opts.force && health === lastHealth && Date.now() - lastAt < MIN_GAP_MS) return Promise.resolve();
  lastAt = Date.now();
  lastHealth = health;
  running = (async () => {
    const userId = await signedInUserId().catch(() => null);
    if (!userId) return;
    // Health's workouts first (Steve, Dec 2026: "Why isn't my Hound syncing
    // with Apple Health yet? Cycling is missing"): only Today sent them, so a
    // ride after your last visit to Today never reached Move, and a Move
    // points challenge's day is worked out from them as its steps arrive.
    await health
      .getRecentWorkouts(50)
      .then((w) => recordWorkoutHistory(userId, w, health))
      .catch(() => {});
    // Then the Watch's own recordings into Your walks & rides (1.4.1, 0516),
    // after their workouts so the server has their steps and Move points.
    await syncWatchRecordings(health).catch(() => {});
    const challenges = opts.challenges ?? (await supabaseChallengesProvider.listMyChallenges().catch(() => [] as Challenge[]));
    const toSync = challenges.filter((c) => isWorthSyncing(c));
    const shared = sharedHealthReads(health, toSync);
    const work: Promise<unknown>[] = toSync.flatMap((c) => [
      syncChallengeProgressFromDevice(c, shared),
      syncBingoProgressFromDevice(c, shared),
      syncSeventyFiveFromDevice(c, shared),
      syncChecklistFromDevice(c, shared),
    ]);
    work.push(
      health
        .getSnapshot()
        // A refused read isn't 0 steps (0474): nothing to save.
        .then((s) => (s.stepsReadFailed ? undefined : recordDailyStepTotal(userId, s.stepsToday)))
        .catch(() => {}),
    );
    // Yesterday's full count, for the days Hound wasn't open late.
    const yesterday = new Date();
    yesterday.setHours(0, 0, 0, 0);
    yesterday.setDate(yesterday.getDate() - 1);
    const yKey = localDayKey(yesterday);
    work.push(
      health
        .getDailyStepsSince(yesterday)
        .then((rows) => recordYesterdayStepTotal(userId, rows.find((r) => r.date === yKey)?.steps ?? 0))
        .catch(() => {}),
    );
    await Promise.allSettled(work);
    await backgroundAccessCheck(health).catch(() => {});
    // What Health refused or failed since the last time, for Admin (0457).
    await flushHealthSync();
  })().finally(() => {
    running = null;
    listeners.forEach((l) => l());
  });
  return running;
}

// Android, from the build after 1.4.0: whether Health Connect lets Hound read
// with Hound closed, once a day for Admin, and for someone who connected
// before Hound asked for it, Health Connect's own ask once (with the history
// permission), never on the account's quiet first day.
const BG_ASKED_KEY = 'hound.healthConnect.bgAsked';
let bgAskedThisRun = false;
async function backgroundAccessCheck(health: HealthProvider): Promise<void> {
  if (!health.backgroundAccess) return;
  const state = await health.backgroundAccess();
  if (state === 'no_build') return;
  if (state === 'missing' && health.requestBackgroundAccess && !bgAskedThisRun && !isFreshStart()) {
    bgAskedThisRun = true;
    if (!(await AsyncStorage.getItem(BG_ASKED_KEY).catch(() => '1'))) {
      await AsyncStorage.setItem(BG_ASKED_KEY, new Date().toISOString()).catch(() => {});
      const ok = await health.requestBackgroundAccess();
      await noteOncePerDay('bg_access', ok ? 'granted' : 'missing');
      return;
    }
  }
  await noteOncePerDay('bg_access', state);
}

// Called after each sync, so a screen showing steps can read them again.
export function onAppSynced(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Main's: when Hound opens (and when the phone's health provider is
// ready), each time it comes back to the front, and every 10 minutes
// while it's in front.
export function useAppSync(health: HealthProvider): void {
  useEffect(() => {
    syncAllChallenges(health);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') syncAllChallenges(health);
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') syncAllChallenges(health);
    }, EVERY_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [health]);
}
