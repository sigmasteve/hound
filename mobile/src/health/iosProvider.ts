import {
  authorizationStatusFor,
  AuthorizationRequestStatus,
  AuthorizationStatus,
  getRequestStatusForAuthorization,
  getMostRecentQuantitySample,
  isHealthDataAvailableAsync,
  queryCategorySamples,
  queryQuantitySamples,
  querySources,
  queryStatisticsCollectionForQuantity,
  queryWorkoutSamples,
  requestAuthorization,
  saveWorkoutSample,
  WorkoutActivityType,
} from '@kingstinct/react-native-healthkit';
import type {
  DailySteps,
  DailyStepsWithDate,
  HealthAuthStatus,
  HealthProvider,
  HealthSnapshot,
  LiveReads,
  RoutePoint,
  StepBucket,
  WatchRecording,
  WorkoutSample,
  WorkoutToSave,
} from './types';
import { HAS_HEALTH_WRITE } from './nativeBuild';
import { activeKcal } from '../record/calories';
import { appLabel, HOUND_WATCH_APP, pickSessions } from './dedupeWorkouts';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { minuteSources } from './minuteSources';

// Routes of Hound's Watch recordings (1.4.1): asked for once, on the first.
const ROUTE_TYPE = 'HKWorkoutRouteTypeIdentifier' as const;
// v2: the first ask (routes alone) closed Hound: Apple refuses a route
// request that doesn't also ask for workouts, so it asks once more.
const ROUTE_ASK_KEY = 'hound.watch.routeAsked2';
// HealthKit's activity types for the four the Watch records.
const WATCH_KINDS: Record<number, 'walk' | 'run' | 'hike' | 'ride'> = { 52: 'walk', 37: 'run', 24: 'hike', 13: 'ride' };
import { noteReadFailed, reasonOf } from './syncLog';
import { cleanMap, cleanValue, shortType, type WorkoutSignals } from './workoutSignals';
import { nightsFromPieces, type SleepNight } from './sleep';

// Real HealthKit integration via @kingstinct/react-native-healthkit (a Nitro
// Module — React Native's New Architecture only). Requires a custom dev
// client or a standalone build (`npx expo prebuild` + `expo run:ios`, or an
// EAS dev-client build) — HealthKit is a native module and is NOT available
// in Expo Go.
//
// This project previously used `react-native-health`, a legacy (non-Turbo)
// native module. As of React Native 0.82, Old Architecture support has been
// removed from React Native's own Podfile tooling entirely (see
// `react_native_pods.rb`'s `warn_if_new_arch_disabled` — pod install always
// forces `RCT_NEW_ARCH_ENABLED=1` now, so `newArchEnabled: false` in
// app.json is a no-op on current React Native). `react-native-health` never
// registered its native module with the JS bridge under bridgeless mode
// (every call — starting with `isAvailable()` — threw `TypeError: undefined
// is not a function`), and its last release (1.19.0) predates any fix.
// Switching to a Nitro-based library sidesteps the whole legacy-bridge
// interop problem instead of patching around it.

const READ_TYPES = [
  'HKQuantityTypeIdentifierStepCount',
  'HKQuantityTypeIdentifierDistanceWalkingRunning',
  'HKQuantityTypeIdentifierHeartRate',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierBodyMass',
  'HKWorkoutTypeIdentifier',
] as const;

// The kinds 0308's diagnostic asks each workout for, with their units.
// Only the ones Hound may read come back; the rest say nothing (or fail,
// noted in stats_failed), which is itself worth knowing.
const SIGNAL_STATS = [
  ['HKQuantityTypeIdentifierDistanceWalkingRunning', 'mi'],
  ['HKQuantityTypeIdentifierDistanceCycling', 'mi'],
  ['HKQuantityTypeIdentifierStepCount', 'count'],
  ['HKQuantityTypeIdentifierHeartRate', 'count/min'],
  ['HKQuantityTypeIdentifierActiveEnergyBurned', 'kcal'],
  ['HKQuantityTypeIdentifierCyclingCadence', 'count/min'],
  ['HKQuantityTypeIdentifierCyclingPower', 'W'],
  ['HKQuantityTypeIdentifierCyclingSpeed', 'mi/hr'],
  ['HKQuantityTypeIdentifierRunningSpeed', 'mi/hr'],
  ['HKQuantityTypeIdentifierRunningPower', 'W'],
  ['HKQuantityTypeIdentifierFlightsClimbed', 'count'],
] as const;

// What 1.3.0 saves (HAS_HEALTH_WRITE): a recorded workout, its route and a
// ride's distance. Always asked for together with READ_TYPES.
// And its estimated active calories (Steve, Dec 2026: Hound's runs showed
// 0 calories in Fitness), asked for with the rest; saved only once allowed.
const WRITE_TYPES = ['HKWorkoutTypeIdentifier', 'HKWorkoutRouteTypeIdentifier', 'HKQuantityTypeIdentifierDistanceCycling', 'HKQuantityTypeIdentifierActiveEnergyBurned'] as const;

// Not in READ_TYPES: asked for only once someone sets a water goal.
const WATER_TYPE = 'HKQuantityTypeIdentifierDietaryWater' as const;
// Not in READ_TYPES either: asked for by the Hound's bedtime (#494).
const SLEEP_TYPE = 'HKCategoryTypeIdentifierSleepAnalysis' as const;
// Asleep values (unspecified, core, deep, REM); not in bed (0) or awake (2).
const ASLEEP_VALUES = new Set<number>([1, 3, 4, 5]);

function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

// Every steps/distance figure in this file (Home's "today", Metrics' 7-day
// chart, challenge backfill) comes from these per-local-day totals, so
// they can't disagree with each other. They use HealthKit's statistics
// *collection* query — what the Health app's own day totals are built on —
// because it splits a sample that crosses a day boundary proportionally
// between the two days. A plain queryStatisticsForQuantity over one day's
// range instead counts any sample that merely overlaps the range in full,
// so a source that writes long step samples (common for third-party
// trackers) inflates every day it touches. Anchored at local midnight, so
// each bucket is a local calendar day.
//
// A read HealthKit refuses (a locked phone, code 6; no decision on access,
// code 5) is not 0 steps (0474; Dec 2026, iPhones saving 0 with nothing
// logged): it's logged, and null, so nothing saves it. "No data" (code 11)
// isn't an error: the library answers it with no buckets, a real 0.
async function dailyStepTotalsOrNull(start: Date, end: Date, what: string): Promise<Map<string, number> | null> {
  try {
    const buckets = await queryStatisticsCollectionForQuantity('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], start, { day: 1 }, {
      filter: { date: { startDate: start, endDate: end } },
      unit: 'count',
    });
    return totalsByDay(buckets, start);
  } catch (e) {
    noteReadFailed(what, e);
    return null;
  }
}

// For what only shows steps (a chart, a count): a refused read shows 0.
async function dailyStepTotals(start: Date, end: Date): Promise<Map<string, number>> {
  return (await dailyStepTotalsOrNull(start, end, 'Steps')) ?? new Map();
}

async function dailyDistanceTotalsMi(start: Date, end: Date): Promise<Map<string, number>> {
  const buckets = await orDefault(
    queryStatisticsCollectionForQuantity('HKQuantityTypeIdentifierDistanceWalkingRunning', ['cumulativeSum'], start, { day: 1 }, {
      filter: { date: { startDate: start, endDate: end } },
      unit: 'mi',
    }),
    [],
  );
  return totalsByDay(buckets, start);
}

// A sample straddling `start` makes HealthKit return an extra bucket for
// the day before it (the old chart's stray eighth bar) — dropped here.
function totalsByDay(
  buckets: readonly { startDate?: Date; sumQuantity?: { quantity: number } }[],
  start: Date,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const b of buckets) {
    if (!b.startDate || b.startDate.getTime() < start.getTime()) continue;
    out.set(dateKey(b.startDate), b.sumQuantity?.quantity ?? 0);
  }
  return out;
}

// HealthKit throws (`Error Domain=com.apple.healthkit Code=5 "Authorization
// not determined"`) if a read is attempted before requestAuthorization has
// ever been called for that type — which happens routinely here, since
// screens query data as soon as they mount, before the user has necessarily
// visited the Connect screen. That's an expected, non-exceptional state
// (equivalent to "no data yet"), not a bug to crash over, so every read
// below is wrapped to fall back to a safe default instead of rejecting.
function orDefault<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return promise.catch(() => fallback);
}

// A Health quantity of distance in miles (a workout's total comes in the
// unit it was saved in: meters from Hound, miles or km from others).
const MI_PER: Record<string, number> = { m: 1 / 1609.344, km: 1 / 1.609344, mi: 1, yd: 1 / 1760, ft: 1 / 5280 };
export function totalMiles(q: { quantity: number; unit: string } | undefined | null): number | undefined {
  if (!q || !Number.isFinite(q.quantity) || q.quantity <= 0) return undefined;
  const k = MI_PER[q.unit] ?? MI_PER[q.unit?.toLowerCase?.() ?? ''];
  return k != null ? Math.round(q.quantity * k * 100) / 100 : undefined;
}

// The app a workout came from, as Hound shows it. Hound's Watch app marks its
// own recordings (HoundRecordedOn, WorkoutRecorder.swift), since Health may
// name the source plain "Hound", the same as the phone's recordings (Steve,
// Dec 2026: Fitness showed his Watch walk's source as "Hound").
// A workout's pauses from Health's events: pause or motion paused, until
// the next resume or motion resumed (or the end).
function pausesOf(events: readonly { type: number; startDate: Date }[] | undefined, end: Date): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  let from: Date | null = null;
  for (const e of [...(events ?? [])].sort((a, b) => a.startDate.getTime() - b.startDate.getTime())) {
    if (e.type === 1 || e.type === 5) {
      if (!from) from = e.startDate;
    } else if ((e.type === 2 || e.type === 6) && from) {
      if (e.startDate > from) out.push({ start: from, end: e.startDate });
      from = null;
    }
  }
  if (from && end > from) out.push({ start: from, end });
  return out;
}

function workoutApp(w: { metadata?: unknown; sourceRevision?: { source?: { name?: string; bundleIdentifier?: string } } }): string | undefined {
  const meta = (w.metadata ?? {}) as Record<string, unknown>;
  if (meta.HoundRecordedOn === 'watch') return HOUND_WATCH_APP;
  return appLabel(w.sourceRevision?.source?.name, w.sourceRevision?.source?.bundleIdentifier);
}

export const iosHealthProvider: HealthProvider = {
  platform: 'ios',
  platformLabel: 'Apple Health',

  async isAvailable(): Promise<boolean> {
    return isHealthDataAvailableAsync();
  },

  async getAuthorizationStatus(): Promise<HealthAuthStatus> {
    // Apple's read-authorization status is deliberately unreliable by
    // design (HealthKit never tells an app whether a *read* permission was
    // granted or denied, only whether a request was ever made) — treat
    // "not determined" as the only meaningful distinct status and
    // everything else as authorized, matching requestAuthorization below.
    //
    // Guarded the same way androidProvider.ts's own version now is —
    // this is the one call RootNavigator's connect gate awaits on every
    // fresh sign-in with no catch of its own, so a throw here (e.g.
    // HealthKit genuinely unavailable) would leave that gate stuck on
    // 'checking' forever instead of just treating it as unavailable.
    try {
      const status = authorizationStatusFor('HKQuantityTypeIdentifierStepCount');
      return status === AuthorizationStatus.notDetermined ? 'not-determined' : 'authorized';
    } catch {
      return 'unavailable';
    }
  },

  async requestAuthorization(): Promise<HealthAuthStatus> {
    try {
      await requestAuthorization({ toRead: READ_TYPES, toShare: [] });
      return 'authorized';
    } catch {
      return 'denied';
    }
  },

  // Water (0153): asked for on its own, the first time someone sets a
  // water goal, so nobody else is asked. Apple never says whether a read
  // was allowed, so a request that went through counts as yes.
  async requestWaterAccess(): Promise<boolean> {
    try {
      await requestAuthorization({ toRead: [WATER_TYPE], toShare: [] });
      return true;
    } catch {
      return false;
    }
  },

  async requestSleepAccess(): Promise<boolean> {
    try {
      await requestAuthorization({ toRead: [SLEEP_TYPE], toShare: [] });
      return true;
    } catch {
      return false;
    }
  },

  // From the evening before `since`, so its first night is whole.
  async getSleepSince(since: Date): Promise<SleepNight[]> {
    const start = new Date(startOfDay(since).getTime() - 12 * 60 * 60 * 1000);
    const samples = await orDefault(
      queryCategorySamples(SLEEP_TYPE, { filter: { date: { startDate: start, endDate: new Date() } }, limit: -1, ascending: true }),
      [],
    );
    const pieces = samples
      .filter((s) => ASLEEP_VALUES.has(Number(s.value)))
      .map((s) => ({ start: new Date(s.startDate), end: new Date(s.endDate) }));
    const from = startOfDay(since).getTime();
    return nightsFromPieces(pieces).filter((n) => n.end.getTime() >= from);
  },

  async getDailyWaterSince(since: Date): Promise<Map<string, number>> {
    const start = startOfDay(since);
    const buckets = await orDefault(
      queryStatisticsCollectionForQuantity(WATER_TYPE, ['cumulativeSum'], start, { day: 1 }, {
        filter: { date: { startDate: start, endDate: new Date() } },
        unit: 'mL',
      }),
      [],
    );
    return totalsByDay(buckets, start);
  },

  async getSnapshot(): Promise<HealthSnapshot> {
    const todayStart = startOfDay(new Date());
    const now = new Date();

    const [steps, distance, restingHr, weight] = await Promise.all([
      dailyStepTotalsOrNull(todayStart, now, 'Steps today'),
      dailyDistanceTotalsMi(todayStart, now),
      orDefault(getMostRecentQuantitySample('HKQuantityTypeIdentifierRestingHeartRate', 'count/min'), undefined),
      orDefault(getMostRecentQuantitySample('HKQuantityTypeIdentifierBodyMass', 'lb'), undefined),
    ]);
    const todayKey = dateKey(todayStart);

    return {
      stepsToday: Math.round(steps?.get(todayKey) ?? 0),
      ...(steps ? {} : { stepsReadFailed: true }),
      distanceTodayMi: Math.round((distance.get(todayKey) ?? 0) * 10) / 10,
      restingHeartRateBpm: restingHr ? Math.round(restingHr.quantity) : null,
      latestWeightLb: weight ? Math.round(weight.quantity * 10) / 10 : null,
      source: 'Apple Health',
      lastSyncedAt: new Date(),
    };
  },

  async getWeeklySteps(): Promise<DailySteps[]> {
    const now = new Date();
    const today = startOfDay(now);
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    const totals = await dailyStepTotals(start, now);

    const out: DailySteps[] = [];
    for (const d = new Date(start); d.getTime() <= today.getTime(); d.setDate(d.getDate() + 1)) {
      out.push({
        date: d.toLocaleDateString(undefined, { weekday: 'short' }),
        steps: Math.round(totals.get(dateKey(d)) ?? 0),
      });
    }
    return out;
  },

  async getHeartRateSeries(days: number): Promise<number[]> {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - (days - 1));

    const samples = await orDefault(
      queryQuantitySamples('HKQuantityTypeIdentifierRestingHeartRate', {
        limit: 0,
        ascending: true,
        unit: 'count/min',
        filter: { date: { startDate, endDate } },
      }),
      [],
    );
    return samples.map((s) => s.quantity);
  },

  async getWeightSeries(days: number): Promise<number[]> {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - (days - 1));

    const samples = await orDefault(
      queryQuantitySamples('HKQuantityTypeIdentifierBodyMass', {
        limit: 0,
        ascending: true,
        unit: 'lb',
        filter: { date: { startDate, endDate } },
      }),
      [],
    );
    return samples.map((s) => s.quantity);
  },

  // 0308's diagnostic: the workouts by id, with everything HealthKit
  // hands over about each. Statistics only come back for the types Hound
  // may read (READ_TYPES); nothing new is asked for.
  async getWorkoutSignals(ids: string[]): Promise<Record<string, WorkoutSignals>> {
    if (ids.length === 0) return {};
    const workouts = await orDefault(queryWorkoutSamples({ limit: ids.length, filter: { uuids: ids } }), []);
    const q = (x?: { quantity: number; unit: string }) => (x ? [cleanValue(x.quantity), x.unit] : null);
    const out: Record<string, WorkoutSignals> = {};
    for (const w of workouts) {
      // One kind at a time, each with its unit: getAllStatistics looks up
      // the preferred unit of every kind attached, which fails for kinds
      // Hound can't read, and one failure lost them all (0308's first
      // rows: no statistics at all, even on a walk).
      const stats: Record<string, { sumQuantity?: { quantity: number; unit: string }; averageQuantity?: { quantity: number; unit: string }; maximumQuantity?: { quantity: number; unit: string } }> = {};
      const failed: string[] = [];
      for (const [type, unit] of SIGNAL_STATS) {
        try {
          const st = await w.getStatistic(type, unit);
          if (st) stats[type] = st;
        } catch {
          failed.push(shortType(type));
        }
      }
      out[w.uuid] = {
        v: 1,
        platform: 'ios',
        type: Number(w.workoutActivityType),
        type_name: workoutActivityName(w.workoutActivityType),
        app: cleanValue(w.sourceRevision?.source?.name),
        bundle: cleanValue(w.sourceRevision?.source?.bundleIdentifier),
        device: w.device ? cleanMap({ name: w.device.name, model: w.device.model, manufacturer: w.device.manufacturer }) : null,
        minutes: w.duration?.quantity != null ? Math.round(w.duration.quantity / 60) : null,
        total_distance: q(w.totalDistance),
        total_energy: q(w.totalEnergyBurned),
        stats: Object.fromEntries(
          Object.entries(stats ?? {}).map(([k, s]) => [
            shortType(k),
            { sum: q(s.sumQuantity), avg: q(s.averageQuantity), max: q(s.maximumQuantity) },
          ]),
        ),
        metadata: cleanMap(w.metadata),
        activities: (w.activities ?? []).slice(0, 20).map((a) => ({
          type: Number(a.activityType),
          name: workoutActivityName(a.activityType),
          min: Math.round(a.duration / 60),
        })),
        events: w.events?.length ?? 0,
        stats_failed: failed,
      };
    }
    return out;
  },

  async getRecentWorkouts(limit: number): Promise<WorkoutSample[]> {
    // The last 30 days, newest first, same window as androidProvider.
    // Without the date range this was only "the newest `limit` records",
    // which for someone who logs a lot (and has Watch + iPhone duplicates,
    // see below) covered as little as 11 days, so readiness never saw the
    // 3+ weeks of history it needs (#232).
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - 30 * 86_400_000);
    const rawWorkouts = await orDefault(
      queryWorkoutSamples({ limit, ascending: false, filter: { date: { startDate, endDate } } }),
      [],
    );
    // See dedupeWorkouts.ts's own comment — a Watch + companion-app pair
    // both writing the same session shows up here as two HKWorkout
    // records with the same activity type and overlapping start/end.
    const sessions = pickSessions(rawWorkouts, (w) => ({
      activityKey: String(w.workoutActivityType),
      startMs: w.startDate.getTime(),
      endMs: w.endDate.getTime(),
      // A copy with a distance wins over one without (Steve, Dec 2026: a run
      // Hound recorded and saved to Health lost to WHOOP's copy of it, which
      // has no miles, and the 100-mile challenge didn't count it).
      richness: (w.totalDistance?.quantity ? 2 : 0) + (w.totalEnergyBurned?.quantity ? 1 : 0),
    }));
    return Promise.all(
      sessions.map(async ({ item: w, copies }) => {
        const distanceStat = await orDefault(
          w.getStatistic('HKQuantityTypeIdentifierDistanceWalkingRunning', 'mi'),
          undefined,
        );
        return {
          id: w.uuid,
          name: workoutActivityName(w.workoutActivityType),
          when: w.startDate,
          source: 'Apple Health',
          endedAt: w.endDate,
          paused: pausesOf(w.events, w.endDate),
          app: workoutApp(w),
          copies: copies.map((c) => ({
            id: c.uuid,
            name: workoutActivityName(c.workoutActivityType),
            when: c.startDate,
            source: 'Apple Health' as const,
            app: workoutApp(c),
            durationMin: c.duration?.quantity != null ? Math.round(c.duration.quantity / 60) : undefined,
          })),
          // The walking and running samples recorded during it, or else the
          // workout's own total: a workout another app saved (Hound's own
          // recorded walks and runs, 0317) has a total but no samples, so it
          // read as 0 miles and a miles challenge didn't count it.
          distanceMi: distanceStat?.sumQuantity?.quantity || totalMiles(w.totalDistance) || distanceStat?.sumQuantity?.quantity,
          // HKIndoorWorkout is only present when whatever logged the
          // workout actually recorded it (the Workout app does; a lot of
          // third-party apps and manual entries don't) — absent means
          // "unknown", not "outdoor", so this has to stay undefined rather
          // than defaulting to a guess; deviceSync.ts's name heuristic is
          // the fallback for that case.
          isOutdoor: w.metadata.HKIndoorWorkout == null ? undefined : !w.metadata.HKIndoorWorkout,
          maxSpeedMps: speedMps(w.metadata.HKMaximumSpeed),
          avgSpeedMps: speedMps(w.metadata.HKAverageSpeed),
          avgHeartRate: undefined,
          // w.duration is HKWorkout's own duration Quantity, always in
          // seconds (NSTimeInterval) — no unit param to request like the
          // getStatistic calls above take, since HealthKit hands this one
          // back pre-computed.
          durationMin: w.duration?.quantity != null ? Math.round(w.duration.quantity / 60) : undefined,
        };
      }),
    );
  },

  async getDailyStepsSince(since: Date): Promise<DailyStepsWithDate[]> {
    const now = new Date();
    const today = startOfDay(now);
    const start = startOfDay(since);
    // A refused read throws (as on Android), so no challenge or day is
    // saved as 0 from it; dailyStepTotalsOrNull has logged it.
    const [steps, distance] = await Promise.all([dailyStepTotalsOrNull(start, now, 'Steps by day'), dailyDistanceTotalsMi(start, now)]);
    if (!steps) throw new Error('Apple Health refused the steps read.');

    const out: DailyStepsWithDate[] = [];
    for (const d = new Date(start); d.getTime() <= today.getTime(); d.setDate(d.getDate() + 1)) {
      const key = dateKey(d);
      out.push({
        date: key,
        steps: Math.round(steps.get(key) ?? 0),
        distanceMi: Math.round((distance.get(key) ?? 0) * 10) / 10,
      });
    }
    return out;
  },

  async canReadNow(): Promise<boolean> {
    const now = new Date();
    const today = startOfDay(now);
    try {
      await queryStatisticsCollectionForQuantity('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], today, { day: 1 }, {
        filter: { date: { startDate: today, endDate: now } },
        unit: 'count',
      });
      return true;
    } catch (e) {
      noteReadFailed('Steps (can read now)', e);
      return false;
    }
  },

  // No decision yet on reading Steps for this copy of Hound (HealthKit's
  // code 5): a reinstall, or a new iPhone restored from a backup, brings
  // back Hound's own settings but not Apple Health's answer, so Hound never
  // asked again (0474; Dec 2026, Dee_Man). True only when asking would
  // show Apple's sheet; Apple never shows it twice.
  async needsHealthAsk(): Promise<boolean> {
    try {
      const st = await getRequestStatusForAuthorization({ toRead: ['HKQuantityTypeIdentifierStepCount'], toShare: [] });
      return st === AuthorizationRequestStatus.shouldRequest;
    } catch {
      return false;
    }
  },

  // The live check (liveCheck.ts): today's steps, the newest step sample
  // with its app and device, the newest workouts and the newest heart rate.
  // A handful of small queries, about a second.
  async liveReads(): Promise<LiveReads> {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const notAsked = await iosHealthProvider.needsHealthAsk!().catch(() => false);
    let stepsToday: number | null = null;
    let stepsError: string | undefined;
    try {
      const buckets = await queryStatisticsCollectionForQuantity('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], midnight, { day: 1 }, {
        filter: { date: { startDate: midnight, endDate: now } },
        unit: 'count',
      });
      let sum = 0;
      for (const v of totalsByDay(buckets, midnight).values()) sum += v;
      stepsToday = Math.round(sum);
    } catch (e) {
      stepsError = reasonOf(e);
    }
    const [steps, workouts, heart] = await Promise.all([
      orDefault(
        queryQuantitySamples('HKQuantityTypeIdentifierStepCount', {
          limit: 1,
          ascending: false,
          unit: 'count',
          filter: { date: { startDate: weekAgo, endDate: now } },
        }),
        [],
      ),
      orDefault(iosHealthProvider.getRecentWorkouts(5), []),
      orDefault(
        queryQuantitySamples('HKQuantityTypeIdentifierHeartRate', {
          limit: 1,
          ascending: false,
          unit: 'count/min',
          filter: { date: { startDate: new Date(now.getTime() - 86_400_000), endDate: now } },
        }),
        [],
      ),
    ]);
    const s = steps[0];
    const recent = workouts.filter((w) => w.when.getTime() >= weekAgo.getTime());
    // pickSessions hands sessions back oldest first, so take the latest
    // (Dec 2026: the check said this morning's ride while a 3:23 PM walk
    // was newer).
    const w = recent.reduce<WorkoutSample | undefined>((a, b) => (!a || b.when > a.when ? b : a), undefined);
    const h = heart[0];
    return {
      stepsToday,
      stepsError,
      notAsked,
      lastStep: s ? { at: s.endDate, app: appLabel(s.sourceRevision?.source?.name), device: typeof s.device?.name === 'string' ? s.device.name : undefined } : null,
      lastWorkout: w ? { name: w.name, at: w.when, app: w.app, mi: w.distanceMi, min: w.durationMin } : null,
      workouts7: recent.length,
      onlyHounds: recent.length > 0 && recent.every((x) => x.app === 'Hound'),
      heart: h ? { at: h.endDate, bpm: Math.round(h.quantity) } : null,
    };
  },

  async getStepsSince(since: Date): Promise<number> {
    // Same collection query as the day totals above, just anchored at
    // `since` instead of midnight, so a step sample straddling `since`
    // is split proportionally rather than counted in full.
    const totals = await dailyStepTotals(since, new Date());
    let sum = 0;
    for (const v of totals.values()) sum += v;
    return Math.round(sum);
  },

  async getStepBuckets(start: Date, end: Date, minutes = 15, opts?: { minuteSources?: boolean }): Promise<StepBucket[]> {
    // The same statistics query as the day totals, in 15-minute buckets
    // (or `minutes`) anchored at `start`, so a watch and a phone counting
    // the same steps are counted once.
    const date = { startDate: start, endDate: end };
    const read = (filter: Parameters<typeof queryQuantitySamples>[1]['filter']) =>
      queryStatisticsCollectionForQuantity('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], start, { minute: minutes }, {
        filter,
        unit: 'count',
      });
    // A workout's minutes leave out sources that write long records (a
    // WHOOP's day of steps), which would otherwise replace the watch's
    // minutes with a few steps each (minuteSources.ts). If that read fails,
    // every source is read, as before.
    let buckets: Awaited<ReturnType<typeof read>> | null = null;
    if (opts?.minuteSources) {
      const pick = await stepMinuteSources(start, end);
      if (pick.mode === 'some') buckets = await read({ date, sources: pick.sources }).catch(() => null);
    }
    if (buckets === null) buckets = await orDefault(read({ date }), []);
    const out: StepBucket[] = [];
    for (const b of buckets) {
      if (!b.startDate || b.startDate.getTime() < start.getTime()) continue;
      const steps = Math.round(b.sumQuantity?.quantity ?? 0);
      if (steps <= 0) continue;
      out.push({ start: b.startDate, end: b.endDate ?? new Date(b.startDate.getTime() + minutes * 60_000), steps });
    }
    return out.sort((a, b) => a.start.getTime() - b.start.getTime());
  },

  async getHeartRateSamples(start: Date, end: Date): Promise<{ at: number; bpm: number }[]> {
    const samples = await orDefault(
      queryQuantitySamples('HKQuantityTypeIdentifierHeartRate', {
        limit: 0,
        ascending: true,
        unit: 'count/min',
        filter: { date: { startDate: start, endDate: end } },
      }),
      [],
    );
    return samples.map((s) => ({ at: s.startDate.getTime(), bpm: s.quantity }));
  },

  async getHeartRateDayMax(days: number): Promise<number[]> {
    return (await iosHealthProvider.getHeartRateDailyMax!(days)).map((d) => d.max);
  },

  async getHeartRateDailyMax(days: number): Promise<{ day: string; max: number }[]> {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (days - 1));
    const buckets = await orDefault(
      queryStatisticsCollectionForQuantity('HKQuantityTypeIdentifierHeartRate', ['discreteMax'], start, { day: 1 }, {
        filter: { date: { startDate: start, endDate: new Date() } },
        unit: 'count/min',
      }),
      [],
    );
    return buckets
      .map((b) => {
        const d = b.startDate ? new Date(b.startDate) : null;
        const day = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';
        return { day, max: b.maximumQuantity?.quantity ?? 0 };
      })
      .filter((d) => d.max > 0 && d.day !== '');
  },

  // Ask again to read workouts (and everything else Hound reads), with what
  // it saves on a 1.3.0 build: iOS shows its sheet for any type it hasn't
  // asked about, so Workouts comes back if it fell off the read list.
  async getHoundWatchRecordings(): Promise<WatchRecording[]> {
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - 14 * 86_400_000);
    const all = await orDefault(queryWorkoutSamples({ limit: 100, ascending: false, filter: { date: { startDate, endDate } } }), []);
    const mine = all.filter((w) => workoutApp(w) === HOUND_WATCH_APP);
    if (mine.length === 0) return [];
    // Routes need their own read permission, asked once, the first time a
    // Watch recording turns up (only Hound's foreground sync gets here).
    // Always with workouts beside it: HealthKit throws (and Hound closes)
    // when routes are asked for without workouts (Dec 2026, build 19).
    if (!(await AsyncStorage.getItem(ROUTE_ASK_KEY).catch(() => null))) {
      await AsyncStorage.setItem(ROUTE_ASK_KEY, String(Date.now())).catch(() => {});
      await requestAuthorization({ toRead: [...READ_TYPES, ROUTE_TYPE], toShare: [] }).catch(() => {});
    }
    const out: WatchRecording[] = [];
    for (const w of mine) {
      const kind = WATCH_KINDS[Number(w.workoutActivityType)];
      if (!kind) continue;
      const routes = await orDefault(w.getWorkoutRoutes(), [] as readonly { locations: readonly { latitude: number; longitude: number; altitude: number; date: Date; horizontalAccuracy: number }[] }[]);
      const points: RoutePoint[] = routes
        .flatMap((r) => r.locations)
        .filter((l) => l.horizontalAccuracy >= 0 && l.horizontalAccuracy <= 50)
        .map((l) => ({ at: new Date(l.date).getTime(), lat: l.latitude, lng: l.longitude, alt: l.altitude }))
        .sort((a, b) => a.at - b.at);
      out.push({
        id: w.uuid,
        kind,
        start: w.startDate,
        end: w.endDate,
        minutes: Math.max(0, Math.round((w.duration?.quantity ?? (w.endDate.getTime() - w.startDate.getTime()) / 1000) / 60)),
        distanceMi: totalMiles(w.totalDistance) ?? 0,
        // Not worked out: a watch's raw altitude wobbles (the phone smooths
        // its own, track.ts), and a wrong climb is worse than none.
        climbFt: null,
        points,
      });
    }
    return out;
  },

  async requestWorkoutAccess(): Promise<boolean> {
    try {
      await requestAuthorization({ toRead: READ_TYPES, toShare: HAS_HEALTH_WRITE ? WRITE_TYPES : [] });
      return true;
    } catch {
      return false;
    }
  },

  // Heart rate is among READ_TYPES, asked for when Health was connected;
  // asking again only shows anything for a type never asked about.
  async requestHeartRateAccess(): Promise<boolean> {
    try {
      await requestAuthorization({ toRead: READ_TYPES, toShare: [] });
      return true;
    } catch {
      return false;
    }
  },

  // 0317: the workout, its route, and a ride's cycling distance (a walk's
  // distance is already in Health from the phone and watch, so only the
  // workout's total carries it). Asked for the first time it's needed.
  async saveWorkout(w: WorkoutToSave): Promise<boolean> {
    if (!HAS_HEALTH_WRITE) return false;
    const type =
      w.kind === 'walk'
        ? WorkoutActivityType.walking
        : w.kind === 'run'
          ? WorkoutActivityType.running
          : w.kind === 'hike'
            ? WorkoutActivityType.hiking
            : w.kind === 'ride'
              ? WorkoutActivityType.cycling
              : WorkoutActivityType.traditionalStrengthTraining;
    try {
      // Reading in the same request as saving (Steve, Dec 2026: after 1.3.0
      // asked to save workouts on its own, Workouts left Hound's read list
      // and Health handed Hound only its own workouts).
      await requestAuthorization({ toRead: READ_TYPES, toShare: WRITE_TYPES });
      const quantities: {
        quantityType: 'HKQuantityTypeIdentifierDistanceCycling' | 'HKQuantityTypeIdentifierActiveEnergyBurned';
        quantity: number;
        unit: string;
        startDate: Date;
        endDate: Date;
      }[] =
        w.kind === 'ride' && (w.distanceM ?? 0) > 0
          ? [{ quantityType: 'HKQuantityTypeIdentifierDistanceCycling', quantity: w.distanceM as number, unit: 'm', startDate: w.start, endDate: w.end }]
          : [];
      // The estimated active calories, with your weight from Health, only
      // once saving them is allowed (a sample Hound may not save would lose
      // the whole workout).
      let kcal = 0;
      if (authorizationStatusFor('HKQuantityTypeIdentifierActiveEnergyBurned') === AuthorizationStatus.sharingAuthorized) {
        const kg = await orDefault(getMostRecentQuantitySample('HKQuantityTypeIdentifierBodyMass', 'kg'), undefined);
        const movingMin = w.movingMin ?? (w.end.getTime() - w.start.getTime()) / 60000;
        kcal = activeKcal({ kind: w.kind, movingMin, distanceM: w.distanceM ?? 0, climbM: w.climbM, weightKg: kg?.quantity });
        if (kcal > 0) quantities.push({ quantityType: 'HKQuantityTypeIdentifierActiveEnergyBurned', quantity: kcal, unit: 'kcal', startDate: w.start, endDate: w.end });
      }
      const totals = (w.distanceM ?? 0) > 0 || kcal > 0 ? { ...((w.distanceM ?? 0) > 0 ? { distance: w.distanceM } : {}), ...(kcal > 0 ? { energyBurned: kcal } : {}) } : undefined;
      const workout = await saveWorkoutSample(type, quantities, w.start, w.end, totals, {
        HKIndoorWorkout: w.kind === 'strength',
      });
      const route = (w.route ?? []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
      if (route.length >= 2) {
        await workout
          .saveWorkoutRoute(
            route.map((p) => ({
              latitude: p.lat,
              longitude: p.lng,
              altitude: p.alt ?? 0,
              horizontalAccuracy: p.acc ?? 10,
              verticalAccuracy: 10,
              speed: p.speed ?? -1,
              course: -1,
              date: new Date(p.at),
            })),
          )
          .catch(() => false);
      }
      return true;
    } catch {
      return false;
    }
  },

  async getRestingHeartRate(): Promise<number | null> {
    const s = await orDefault(getMostRecentQuantitySample('HKQuantityTypeIdentifierRestingHeartRate', 'count/min'), undefined);
    return s ? Math.round(s.quantity) : null;
  },

  async getRestingHeartRates(days: number): Promise<{ at: number; bpm: number; app?: string }[]> {
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - days * 86400000);
    // A refused read throws: no readings isn't the same as not knowing.
    const samples = await queryQuantitySamples('HKQuantityTypeIdentifierRestingHeartRate', {
      limit: 0,
      ascending: true,
      unit: 'count/min',
      filter: { date: { startDate, endDate } },
    });
    return samples.map((s) => ({ at: s.startDate.getTime(), bpm: s.quantity, app: appLabel(s.sourceRevision?.source?.name) }));
  },
};

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// A speed in a workout's metadata ({quantity, unit}, or that as text) in
// m/s, or undefined when there's none or the unit isn't a speed.
// The step sources to read a workout's minutes from: every source, unless
// one wrote a record over 30 minutes long in the window (minuteSources.ts).
// Anything that fails reads every source, as before.
type SourceProxies = NonNullable<NonNullable<Parameters<typeof queryQuantitySamples>[1]['filter']>['sources']>;
async function stepMinuteSources(
  start: Date,
  end: Date,
): Promise<{ mode: 'all' } | { mode: 'some'; sources: SourceProxies }> {
  try {
    const filter = { date: { startDate: start, endDate: end } };
    const [samples, sources] = await Promise.all([
      queryQuantitySamples('HKQuantityTypeIdentifierStepCount', { limit: 0, ascending: true, unit: 'count', filter }),
      querySources('HKQuantityTypeIdentifierStepCount', filter),
    ]);
    const pick = minuteSources(
      samples.map((x) => ({ start: x.startDate.getTime(), end: x.endDate.getTime(), bundle: x.sourceRevision?.source?.bundleIdentifier ?? '' })),
      sources.map((x) => x.bundleIdentifier),
    );
    if (pick.mode !== 'some') return { mode: 'all' };
    const keep = new Set(pick.bundles);
    const kept = sources.filter((x) => keep.has(x.bundleIdentifier));
    return kept.length > 0 ? { mode: 'some', sources: kept } : { mode: 'all' };
  } catch {
    return { mode: 'all' };
  }
}

export function speedMps(v: unknown): number | undefined {
  let x: unknown = v;
  if (typeof x === 'string') {
    try {
      x = JSON.parse(x);
    } catch {
      return undefined;
    }
  }
  if (!x || typeof x !== 'object') return undefined;
  const { quantity, unit } = x as { quantity?: unknown; unit?: unknown };
  const n = Number(quantity);
  if (!Number.isFinite(n) || n < 0) return undefined;
  const u = String(unit ?? '').toLowerCase().replace(/\s/g, '');
  if (u === 'm/s') return n;
  if (u === 'km/hr' || u === 'km/h' || u === 'kph') return n / 3.6;
  if (u === 'mi/hr' || u === 'mi/h' || u === 'mph') return n * 0.44704;
  return undefined;
}

function workoutActivityName(type: WorkoutActivityType): string {
  // WorkoutActivityType is a numeric enum; reverse lookup gives back its
  // already-display-ready camelCase key ("crossTraining",
  // "traditionalStrengthTraining", …) — title-case it for display.
  const key = WorkoutActivityType[type];
  if (!key) return 'Workout';
  return key.charAt(0).toUpperCase() + key.slice(1).replace(/([A-Z])/g, ' $1').trim();
}
