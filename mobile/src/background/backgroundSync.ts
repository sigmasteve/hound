import * as BackgroundTask from 'expo-background-task';
import { recordWorkoutHistory } from '../workouts/supabaseWorkoutHistory';
import * as TaskManager from 'expo-task-manager';
import { flushHealthSync, noteHealthSync } from '../health/syncLog';
import { supabase } from '../lib/supabase';
import { resolveHealthProvider } from '../health';
import { supabaseChallengesProvider } from '../challenges/supabaseChallenges';
import {
  isWorthSyncing,
  sharedHealthReads,
  syncBingoProgressFromDevice,
  syncChallengeProgressFromDevice,
  syncSeventyFiveFromDevice,
  syncChecklistFromDevice,
} from '../challenges/deviceSync';
import { recordDailyStepTotal } from '../leaderboard/supabaseStepsRank';
import { getHoundSettings, listGoals } from '../goals/goalsApi';
import { goalProgress, goalsEarnedOn, localDayKey, weekStart } from '../goals/goals';
import { claimGoalDay, claimGoalWeek, getGoalStreak, goalsEarned } from '../goals/goalStreakApi';
import { refreshHoundNow } from '../goals/hound';
import { updateWidgets } from '../widgets/widgetData';
import { numbersFromProgress } from '../widgets/widgetModel';
import { syncJourney } from '../journeys/journeySync';

// Background sync (from 0.10.2, the first build with the native module):
// every so often, even with Hound closed, the phone wakes the app to
//   - read today's steps, distance and workouts,
//   - bring every running challenge up to date (the same sync Today does
//     on open, deviceSync.ts),
//   - claim the Bones for a goal day or week that's just been done, so a
//     streak doesn't break because Hound wasn't opened that day,
//   - reschedule the Hound's reminders with fresh numbers, so it stops
//     reminding you about a goal you've already hit,
//   - and (from 0.11.0) update the home screen widgets.
//
// The phone decides when: at least every 30 minutes is what we ask for,
// but iOS in particular runs it when it suits the battery, often less.
// Imported once in index.ts (the task has to be defined before the app
// starts), and registered from Main once someone is signed in.

const TASK_NAME = 'hound-background-sync';
const MINIMUM_INTERVAL_MIN = 30;

// Each run is counted for Admin's Health syncs card (0457): ok, or why it
// stopped, so a phone whose background runs never read anything shows.
TaskManager.defineTask(TASK_NAME, async () => {
  try {
    noteHealthSync('bg_run', await syncNow());
    await flushHealthSync();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (e) {
    noteHealthSync('bg_run', 'failed', undefined, e);
    await flushHealthSync().catch(() => {});
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

// One sync at a time: a HealthKit wake (healthWake.ts, 1.4.1) and the
// scheduled task can land together, and both would read and write the same
// days. A second caller shares the first one's run.
let running: Promise<string> | null = null;
export function syncNow(): Promise<string> {
  running ??= syncOnce().finally(() => {
    running = null;
  });
  return running;
}

async function syncOnce(): Promise<string> {
  if (!supabase) return 'no_session';
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return 'no_session';

  const health = await resolveHealthProvider();
  // Sample data isn't real activity: nothing to sync.
  if (health.platform === 'mock') return 'no_health';
  // When the phone can't read its health data (locked, or no background
  // access), every read comes back as 0 steps. Syncing that would put 0
  // on the leaderboards (0115_keep_synced_steps.sql) and the widgets, so
  // leave it to the next run.
  if (health.canReadNow && !(await health.canReadNow())) return 'cant_read';

  const [snap, workouts] = await Promise.all([health.getSnapshot(), health.getRecentWorkouts(50)]);
  if (!snap.stepsReadFailed) await recordDailyStepTotal(userId, snap.stepsToday).catch(() => {});
  // The workouts too, before the challenges (a Move points challenge's day
  // counts them). No extra Health reads here: Today adds those.
  await recordWorkoutHistory(userId, workouts).catch(() => {});

  // Running challenges, plus ones that just ended (late steps count
  // until they settle), reading the phone's health data once for all.
  const challenges = (await supabaseChallengesProvider.listMyChallenges().catch(() => [])).filter((c) =>
    isWorthSyncing(c),
  );
  const shared = sharedHealthReads(health, challenges);
  for (const c of challenges) {
    await Promise.all([
      syncChallengeProgressFromDevice(c, shared),
      syncBingoProgressFromDevice(c, shared),
      syncSeventyFiveFromDevice(c, shared),
      syncChecklistFromDevice(c, shared),
    ]);
  }

  // Your Journey's miles, and a notification when you pass a stop.
  await syncJourney(userId, health);

  const [goals, settings] = await Promise.all([listGoals(userId), getHoundSettings(userId)]);
  const needsWeek = goals.some((g) => g.period === 'week' && (g.metric === 'steps' || g.metric === 'distance_mi'));
  // A week the phone couldn't read would show weekly goals at zero on the
  // widget; leave the widget as it was instead.
  let weekRead = true;
  const weekDays = needsWeek
    ? await health.getDailyStepsSince(weekStart()).catch(() => {
        weekRead = false;
        return [];
      })
    : [];
  const inputs = { stepsToday: snap.stepsToday, distanceTodayMi: snap.distanceTodayMi, weekDays, workouts };
  const progress = goals.map((g) => goalProgress(g, inputs));

  // Yesterday, finished after the last run: claim it before today, as
  // useGoalStreak does, so the streak carries on.
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(0, 0, 0, 0);
  const yesterdayKey = localDayKey(yesterday);
  const recentDays = await health.getDailyStepsSince(yesterday).catch(() => []);
  if (goalsEarnedOn(goals, yesterdayKey, recentDays, workouts)) {
    const s = await getGoalStreak().catch(() => null);
    if (s && !s.hitToday && (s.streak === 0 || s.shieldCovering)) await claimGoalDay(yesterdayKey).catch(() => {});
  }

  // The server pays each day and week once, so asking again is harmless.
  const earned = goalsEarned(progress);
  if (earned.day) await claimGoalDay().catch(() => {});
  if (earned.week) await claimGoalWeek().catch(() => {});

  // The home screen widgets, so they keep up while Hound is closed. Your
  // hound's picture and mood stay as Today last saved them.
  if (weekRead) {
    await updateWidgets({
      ...numbersFromProgress(progress, snap.stepsToday),
      streak: await getGoalStreak().catch(() => null),
    });
  }

  await refreshHoundNow({
    userId,
    level: settings.level,
    progress,
  });
  return 'ok';
}

// Safe to call on every launch: registering again just keeps the one
// registration.
export async function registerBackgroundSync(): Promise<void> {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) {
      // The phone won't run it (Low Power Mode, Background App Refresh off,
      // or Android's battery saving for Hound): counted, so Admin can see it.
      noteHealthSync('bg_setup', status === BackgroundTask.BackgroundTaskStatus.Restricted ? 'restricted' : 'unavailable');
      return;
    }
    if (await TaskManager.isTaskRegisteredAsync(TASK_NAME)) return;
    await BackgroundTask.registerTaskAsync(TASK_NAME, { minimumInterval: MINIMUM_INTERVAL_MIN });
  } catch (e) {
    // Background sync is a bonus: the app works the same without it.
    noteHealthSync('bg_setup', 'failed', undefined, e);
  }
}
