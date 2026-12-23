import { AppState } from 'react-native';
import {
  configureBackgroundTypes,
  subscribeToChanges,
  UpdateFrequency,
} from '@kingstinct/react-native-healthkit';
import { flushHealthSync, noteHealthSync } from '../health/syncLog';
import { syncNow } from './backgroundSync';

// Apple Health wakes Hound (1.4.1; Steve, Dec 2026: "Yes do the syncing
// while Hound is closed into 1.4.1"). HealthKit background delivery: when
// the watch, the iPhone or another app (Garmin Connect, WHOOP, Strava...)
// saves new steps or a workout, iOS starts Hound in the background and this
// runs the same sync as the scheduled task (backgroundSync.ts), so the
// boards move without anyone opening Hound. iOS holds steps to once an
// hour at most, and Health can't be read while the iPhone is locked, so in
// practice a wake lands soon after an unlock.
//
// The library keeps the types (configureBackgroundTypes) and registers its
// observer queries natively at launch, before this file runs, queuing what
// fires until the subscriptions below take it. Only on a 1.4.1 build
// (HAS_HEALTH_WAKE): without the entitlement HealthKit refuses.
//
// Each wake is counted for Admin → Status → Health syncs (0479's
// 'bg_wake'): ok, cant_read (locked), no_session, failed, or skipped (too
// soon after the last, or Hound on screen, where useAppSync already syncs).

const TYPES = ['HKQuantityTypeIdentifierStepCount', 'HKWorkoutTypeIdentifier'] as const;
// Steps and a workout often land together; one sync covers both.
const MIN_GAP_MS = 5 * 60_000;
let lastAt = 0;
let subs: { remove: () => boolean }[] = [];
let configured = false;

async function onWake(): Promise<void> {
  if (AppState.currentState === 'active') return;
  const now = Date.now();
  if (now - lastAt < MIN_GAP_MS) {
    noteHealthSync('bg_wake', 'skipped');
    return;
  }
  lastAt = now;
  try {
    noteHealthSync('bg_wake', await syncNow());
  } catch (e) {
    noteHealthSync('bg_wake', 'failed', undefined, e);
  }
  await flushHealthSync().catch(() => {});
}

// At every start, foreground or a background wake: take what HealthKit
// delivers. Cheap, and a no-op until configure() has run once.
export function listenForHealthWakes(): void {
  for (const s of subs) s.remove();
  subs = [];
  for (const t of TYPES) {
    try {
      const sub = subscribeToChanges(t, (args) => {
        if (args?.errorMessage) {
          noteHealthSync('bg_wake', 'error', t, args.errorMessage);
          return;
        }
        void onWake();
      });
      subs.push(sub);
    } catch (e) {
      noteHealthSync('bg_setup', 'failed', `wake ${t}`, e);
    }
  }
}

// Once signed in (Main), once a launch: ask HealthKit to wake Hound for
// these types (kept across launches by the library). Then subscribe again,
// so this launch's callbacks go through the library's background observers
// rather than ones of their own. Each observer fires once as it starts:
// with Hound on screen that's skipped.
export async function configureHealthWakes(): Promise<void> {
  if (configured) return;
  configured = true;
  try {
    const ok = await configureBackgroundTypes([...TYPES], UpdateFrequency.immediate);
    if (!ok) noteHealthSync('bg_setup', 'wake_refused');
    listenForHealthWakes();
  } catch (e) {
    noteHealthSync('bg_setup', 'wake_failed', undefined, e);
  }
}
