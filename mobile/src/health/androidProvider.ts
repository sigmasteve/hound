import {
  aggregateGroupByDuration,
  aggregateGroupByPeriod,
  aggregateRecord,
  ExerciseType,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  insertRecords,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
} from 'react-native-health-connect';
import type {
  DailySteps,
  DailyStepsWithDate,
  HealthAuthStatus,
  HealthProvider,
  HealthSnapshot,
  LiveReads,
  StepBucket,
  WorkoutSample,
  WorkoutToSave,
} from './types';
import { appLabel, pickSessions } from './dedupeWorkouts';
import { cleanValue, type WorkoutSignals } from './workoutSignals';
import { nightsFromPieces, type SleepNight } from './sleep';
import { HAS_CALORIES_WRITE, HAS_HEALTH_1_1, HAS_HEALTH_BACKGROUND, HAS_HEALTH_WRITE, HAS_HEART_RATE } from './nativeBuild';
import { activeKcal } from '../record/calories';
import { noteHealthSync, noteReadFailed, reasonOf } from './syncLog';
import { appName, SAMSUNG_HEALTH_PACKAGES, type DataSourcesReport, type DataSourceSummary } from './dataSources';

// Real Health Connect integration. Requires a custom dev client or a
// standalone build (`npx expo prebuild` + `expo run:android`, or an EAS
// dev-client build) — Health Connect is a native module and is NOT
// available in Expo Go. Also needs the `android.permission.health.READ_*`
// entries in app.json's `android.permissions` and the Health Connect app
// installed on the test device/emulator (Android 14+ ships it in-box;
// earlier versions install it from Play).

// Only what Hound uses (Google Play's health declaration asks for a
// reason for each): steps, distance and workouts here, water on its own
// ask (requestWaterAccess), heart rate on its own from 1.3.0
// (requestHeartRateAccess, HAS_HEART_RATE). Heart rate, weight and sleep
// were taken out of the manifest for 1.2.0's Play release; the reads below
// that touch them come back empty without the permission. Put a type back
// (here and in app.json's android.permissions) with the feature that uses it.
const PERMISSIONS = [
  { accessType: 'read' as const, recordType: 'Steps' as const },
  { accessType: 'read' as const, recordType: 'Distance' as const },
  { accessType: 'read' as const, recordType: 'ExerciseSession' as const },
];

// Reading with Hound closed, and past Health Connect's 30 days (the build
// after 1.4.0, HAS_HEALTH_BACKGROUND): asked with the rest when someone
// connects, and once on its own for anyone connected before.
const BACKGROUND_PERMISSIONS = [
  { accessType: 'read' as const, recordType: 'BackgroundAccessPermission' as const },
  { accessType: 'read' as const, recordType: 'ReadHealthDataHistory' as const },
];
function hasBackground(granted: readonly object[]): boolean {
  return (granted as { recordType?: string }[]).some((g) => g.recordType === 'BackgroundAccessPermission');
}

let initialized = false;
// Connected once Steps is allowed: Distance and Exercise are asked for too,
// but someone who unticks one of those still has Hound working (Dec 2026:
// a tester who unticked one was told Health Connect "didn't allow it").
function hasSteps(granted: { recordType?: string; accessType?: string }[] | readonly object[]): boolean {
  return (granted as { recordType?: string; accessType?: string }[]).some((g) => g.recordType === 'Steps' && g.accessType !== 'write');
}

async function ensureInitialized(): Promise<boolean> {
  if (initialized) return true;
  initialized = await initialize();
  return initialized;
}

function metersToMiles(m: number): number {
  return m / 1609.344;
}
function kgToLb(kg: number): number {
  return kg * 2.20462;
}
function startOfDayIso(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}
function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

// readRecords throws if the permission for that record type hasn't been
// granted yet — an expected state (screens query data as soon as they
// mount, before the user necessarily visited the Connect screen), not a
// bug to crash over. Every read below falls back to an empty result
// instead of rejecting.
// `what` names the read for Admin's Health syncs card (0457) when a refusal
// there matters; reads someone may never have allowed (heart rate, weight)
// leave it out, so they don't fill the log.
function orEmpty<T>(promise: Promise<{ records: T[] }>, what?: string): Promise<{ records: T[] }> {
  return promise.catch((e) => {
    if (what) noteReadFailed(what, e);
    return { records: [] as T[] };
  });
}

// Steps (and Distance) totals go through Health Connect's own
// aggregateRecord API rather than summing readRecords(...) ourselves.
// Unlike HealthKit's cumulativeSum, a plain readRecords sum is NOT safe
// for these two types: when more than one source writes to Health
// Connect for the same real activity (e.g. a paired watch's app AND the
// phone's own sensor both auto-logging steps), readRecords returns every
// source's raw records with no de-duplication, so a manual sum
// double-counts. aggregateRecord is Health Connect's documented,
// source-aware equivalent — it reconciles overlapping contributions from
// multiple dataOrigins into one true total.
type BetweenFilter = { operator: 'between'; startTime: string; endTime: string };

async function healthConnectSteps(timeRangeFilter: BetweenFilter, dataOriginFilter?: string[]): Promise<number> {
  try {
    const result = await aggregateRecord({ recordType: 'Steps', timeRangeFilter, dataOriginFilter });
    return result.COUNT_TOTAL ?? 0;
  } catch (e) {
    noteReadFailed(dataOriginFilter ? 'Steps (Samsung Health)' : 'Steps', e);
    return 0;
  }
}

// Health Connect's total keeps only the highest-priority app for the same
// minutes, and on Samsung phones that's often the phone's own step
// counter, which drops Samsung Health's count (phone plus Galaxy Watch)
// even when it's far higher. The setting is hard to find, so Hound takes
// the larger of the two totals: Health Connect's, or Samsung Health's
// alone. Still one source for the range, never the two added together.
async function stepTotals(timeRangeFilter: BetweenFilter): Promise<{ all: number; samsung: number }> {
  const [all, samsung] = await Promise.all([
    healthConnectSteps(timeRangeFilter),
    healthConnectSteps(timeRangeFilter, SAMSUNG_HEALTH_PACKAGES),
  ]);
  return { all, samsung };
}

async function aggregateStepsTotal(timeRangeFilter: BetweenFilter): Promise<number> {
  const { all, samsung } = await stepTotals(timeRangeFilter);
  return Math.max(all, samsung);
}
async function aggregateDistanceMi(timeRangeFilter: BetweenFilter): Promise<number> {
  try {
    const result = await aggregateRecord({ recordType: 'Distance', timeRangeFilter });
    return metersToMiles(result.DISTANCE?.inMeters ?? 0);
  } catch (e) {
    noteReadFailed('Distance', e);
    return 0;
  }
}

// A phone's own step counter (com.android.healthconnect.phone) writes
// Steps to Health Connect but no Distance records, so with no Samsung
// Health, Fitbit or similar app sharing, Distance reads 0 all day while
// Steps climb. iPhone never has this problem: Apple Health works walking
// distance out from the pedometer itself. So a range's distance is
// whichever is larger: what Health Connect has recorded, or the steps at
// an average stride (2.5 ft, the usual rule of thumb). Larger, not the
// sum: a watch that records a run's distance also counts its steps.
const STEPS_PER_MILE = 2112;

async function distanceMiForRange(timeRangeFilter: BetweenFilter, steps: number): Promise<number> {
  const recorded = await aggregateDistanceMi(timeRangeFilter);
  return Math.max(recorded, steps / STEPS_PER_MILE);
}

// A day's total for each local day from `start` to `end`, in one Health
// Connect call (days sliced at local midnight, aggregated source-aware like
// aggregateRecord). Health Connect refuses a read reaching more than 30 days
// before Hound was first allowed in, unless it has the history permission
// (READ_HEALTH_DATA_HISTORY, the next build), and refuses the whole range,
// so a refused long range is asked again for the last 30 days: the days
// before stay out (callers skip a day with nothing), the recent ones count.
type DayTotalKind = 'Steps' | 'Distance' | 'Hydration';
function stepsOf(r: unknown): number {
  return Number((r as { COUNT_TOTAL?: number }).COUNT_TOTAL ?? 0);
}
function metersOf(r: unknown): number {
  return Number((r as { DISTANCE?: { inMeters?: number } }).DISTANCE?.inMeters ?? 0);
}
async function dayTotals(
  recordType: DayTotalKind,
  start: Date,
  end: string,
  value: (result: unknown) => number,
  dataOriginFilter?: string[],
): Promise<Map<string, number>> {
  const groups = await aggregateGroupByPeriod({
    recordType,
    timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end },
    timeRangeSlicer: { period: 'DAYS', length: 1 },
    dataOriginFilter,
  });
  const out = new Map<string, number>();
  // A day's slice starts at local midnight ("2026-12-03T00:00").
  for (const g of groups) {
    const day = String(g.startTime).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) out.set(day, value(g.result));
  }
  return out;
}
const HISTORY_DAYS = 30;
async function dayTotalsBack(
  recordType: DayTotalKind,
  start: Date,
  end: string,
  value: (result: unknown) => number,
  dataOriginFilter?: string[],
): Promise<Map<string, number>> {
  const what = `${recordType} by day${dataOriginFilter ? ' (Samsung Health)' : ''}`;
  try {
    return await dayTotals(recordType, start, end, value, dataOriginFilter);
  } catch (e) {
    const recent = new Date(daysAgoIso(HISTORY_DAYS - 1));
    if (start.getTime() >= recent.getTime()) {
      noteReadFailed(what, e);
      throw e;
    }
    try {
      const out = await dayTotals(recordType, recent, end, value, dataOriginFilter);
      // The days before were refused: older than Health Connect allows.
      noteHealthSync('read_failed', 'history', what, e);
      return out;
    } catch (e2) {
      noteReadFailed(what, e2);
      throw e2;
    }
  }
}

// Health Connect's own answer: 3 available, 2 needs installing or updating
// from Google Play, 1 not on this phone. Throws when the native module
// isn't linked.
export async function healthConnectStatus(): Promise<number> {
  return getSdkStatus();
}

export const androidHealthProvider: HealthProvider = {
  platform: 'android',
  platformLabel: 'Health Connect',

  async isAvailable(): Promise<boolean> {
    // 3 === SDK_AVAILABLE in the native enum; a non-throwing call this
    // early also confirms the native module actually linked.
    try {
      const status = await getSdkStatus();
      return status === 3;
    } catch {
      return false;
    }
  },

  async getAuthorizationStatus(): Promise<HealthAuthStatus> {
    // Same "never throws" discipline as isAvailable() above — this
    // didn't have it, and it's the one call RootNavigator's connect
    // gate awaits on every fresh sign-in with no catch of its own
    // (see that file's own comment). ensureInitialized() calling the
    // native initialize() can throw on a device that's never touched
    // Health Connect before (e.g. the app isn't installed at all), and
    // an unhandled rejection here left connectGate stuck on 'checking'
    // forever — a permanent spinner that reproduced on every relaunch,
    // reported as "blank screen after login" on more than one Android
    // device.
    try {
      if (!(await ensureInitialized())) return 'unavailable';
      const granted = await getGrantedPermissions();
      return hasSteps(granted) ? 'authorized' : 'not-determined';
    } catch {
      return 'unavailable';
    }
  },

  async requestAuthorization(): Promise<HealthAuthStatus> {
    try {
      if (!(await ensureInitialized())) return 'unavailable';
      const granted = await requestPermission(HAS_HEALTH_BACKGROUND ? [...PERMISSIONS, ...BACKGROUND_PERMISSIONS] : PERMISSIONS);
      return hasSteps(granted) ? 'authorized' : 'denied';
    } catch {
      return 'denied';
    }
  },

  // The live check (liveCheck.ts): Health Connect itself, what it allows,
  // today's steps, the newest step record and who wrote it, the newest
  // workout and heart rate. Five or six calls, at most once a minute, so it
  // stays clear of Health Connect's limits.
  async liveReads(): Promise<LiveReads> {
    const empty: LiveReads = { stepsToday: null, lastStep: null, lastWorkout: null, workouts7: 0 };
    let sdk = -1;
    try {
      sdk = await getSdkStatus();
    } catch {
      // Treated as missing below.
    }
    // 3: available; 2: installed but needs an update; else not on the phone.
    if (sdk !== 3) return { ...empty, hcMissing: sdk === 2 ? 'update' : 'missing' };
    if (!(await ensureInitialized().catch(() => false))) return { ...empty, hcMissing: 'missing' };
    const granted = ((await getGrantedPermissions().catch(() => [])) as { recordType?: string; accessType?: string }[]).filter(
      (g) => g.accessType !== 'write',
    );
    const has = (t: string) => granted.some((g) => g.recordType === t);
    const allowed = { steps: has('Steps'), distance: has('Distance'), exercise: has('ExerciseSession'), heart: has('HeartRate') };
    const background = !HAS_HEALTH_BACKGROUND ? 'no_build' : has('BackgroundAccessPermission') ? 'granted' : 'missing';
    if (!allowed.steps) return { ...empty, allowed, background };
    const now = new Date().toISOString();
    let stepsToday: number | null = null;
    let stepsError: string | undefined;
    try {
      const today = { operator: 'between' as const, startTime: startOfDayIso(), endTime: now };
      const [all, samsung] = await Promise.all([
        aggregateRecord({ recordType: 'Steps', timeRangeFilter: today }),
        aggregateRecord({ recordType: 'Steps', timeRangeFilter: today, dataOriginFilter: SAMSUNG_HEALTH_PACKAGES }).catch(() => null),
      ]);
      stepsToday = Math.round(Math.max(all.COUNT_TOTAL ?? 0, samsung?.COUNT_TOTAL ?? 0));
    } catch (e) {
      stepsError = reasonOf(e);
    }
    const week = { operator: 'between' as const, startTime: daysAgoIso(7), endTime: now };
    const [steps, workouts, heart] = await Promise.all([
      readRecords('Steps', { timeRangeFilter: week, ascendingOrder: false, pageSize: 1 }).catch(() => ({ records: [] })),
      allowed.exercise
        ? androidHealthProvider.getRecentWorkouts(1).catch(() => [] as WorkoutSample[])
        : Promise.resolve([] as WorkoutSample[]),
      allowed.heart && HAS_HEART_RATE
        ? readRecords('HeartRate', {
            timeRangeFilter: { operator: 'between', startTime: new Date(Date.now() - 86_400_000).toISOString(), endTime: now },
            ascendingOrder: false,
            pageSize: 1,
          }).catch(() => ({ records: [] }))
        : Promise.resolve(undefined),
    ]);
    const s = steps.records[0] as { endTime: string; metadata?: { dataOrigin?: string } } | undefined;
    const w = workouts.find((x) => x.when.getTime() >= Date.now() - 7 * 86_400_000);
    const hs = heart?.records[0]?.samples ?? [];
    const h = hs.length ? hs.reduce((a, b) => (new Date(b.time) > new Date(a.time) ? b : a)) : undefined;
    return {
      stepsToday,
      stepsError,
      allowed,
      background,
      lastStep: s ? { at: new Date(s.endTime), app: s.metadata?.dataOrigin ? appName(s.metadata.dataOrigin) : undefined } : null,
      lastWorkout: w ? { name: w.name, at: w.when, app: w.app, mi: w.distanceMi, min: w.durationMin } : null,
      workouts7: w ? 1 : 0,
      heart: heart === undefined ? undefined : h ? { at: new Date(h.time), bpm: Math.round(h.beatsPerMinute) } : null,
    };
  },

  async getSnapshot(): Promise<HealthSnapshot> {
    await ensureInitialized();
    const todayFilter = { operator: 'between' as const, startTime: startOfDayIso(), endTime: new Date().toISOString() };

    const [totalSteps, heartRate, weight] = await Promise.all([
      aggregateStepsTotal(todayFilter),
      orEmpty(readRecords('HeartRate', { timeRangeFilter: todayFilter })),
      orEmpty(readRecords('Weight', { timeRangeFilter: { operator: 'before', endTime: new Date().toISOString() } })),
    ]);
    const totalDistanceMi = await distanceMiForRange(todayFilter, totalSteps);

    const restingSamples = heartRate.records.flatMap((r) => r.samples.map((s) => s.beatsPerMinute));
    const latestWeightKg = weight.records.at(-1)?.weight.inKilograms;

    return {
      stepsToday: Math.round(totalSteps),
      distanceTodayMi: Math.round(totalDistanceMi * 10) / 10,
      restingHeartRateBpm: restingSamples.length
        ? Math.round(restingSamples.reduce((a, b) => a + b, 0) / restingSamples.length)
        : null,
      latestWeightLb: latestWeightKg != null ? Math.round(kgToLb(latestWeightKg) * 10) / 10 : null,
      source: 'Health Connect',
      lastSyncedAt: new Date(),
    };
  },

  async getWeeklySteps(): Promise<DailySteps[]> {
    const days = await androidHealthProvider.getDailyStepsSince(new Date(daysAgoIso(6))).catch(() => [] as DailyStepsWithDate[]);
    const byDay = new Map(days.map((d) => [d.date, d.steps]));
    const out: DailySteps[] = [];
    for (let i = 6; i >= 0; i--) {
      const start = new Date(daysAgoIso(i));
      out.push({
        date: start.toLocaleDateString(undefined, { weekday: 'short' }),
        steps: byDay.get(dateKey(start)) ?? 0,
      });
    }
    return out;
  },
  async getHeartRateSeries(days: number): Promise<number[]> {
    await ensureInitialized();
    const { records } = await orEmpty(readRecords('HeartRate', {
      timeRangeFilter: { operator: 'between', startTime: daysAgoIso(days - 1), endTime: new Date().toISOString() },
    }));
    return records.flatMap((r) => r.samples.map((s) => s.beatsPerMinute));
  },

  async getWeightSeries(days: number): Promise<number[]> {
    await ensureInitialized();
    const { records } = await orEmpty(readRecords('Weight', {
      timeRangeFilter: { operator: 'between', startTime: daysAgoIso(days - 1), endTime: new Date().toISOString() },
    }));
    return records.map((r) => Math.round(kgToLb(r.weight.inKilograms) * 10) / 10);
  },

  // 0308's diagnostic: each session's own type, title, segments (Health
  // Connect has treadmill running and stationary biking segments) and laps.
  async getWorkoutSignals(ids: string[]): Promise<Record<string, WorkoutSignals>> {
    if (ids.length === 0) return {};
    await ensureInitialized();
    const { records } = await orEmpty(readRecords('ExerciseSession', {
      timeRangeFilter: { operator: 'between', startTime: daysAgoIso(30), endTime: new Date().toISOString() },
      ascendingOrder: false,
      pageSize: 200,
    }));
    const want = new Set(ids);
    const mins = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000);
    const out: Record<string, WorkoutSignals> = {};
    for (const r of records) {
      const id = r.metadata?.id ?? `${r.startTime}_${r.exerciseType ?? 'unknown'}`;
      if (!want.has(id)) continue;
      out[id] = {
        v: 1,
        platform: 'android',
        type: r.exerciseType ?? null,
        title: cleanValue(r.title),
        notes: cleanValue(r.notes),
        origin: cleanValue(r.metadata?.dataOrigin),
        device: cleanValue((r.metadata as { device?: unknown } | undefined)?.device),
        minutes: mins(r.startTime, r.endTime),
        segments: (r.segments ?? []).slice(0, 30).map((s) => ({ type: s.segmentType, min: mins(s.startTime, s.endTime), reps: s.repetitions ?? null })),
        laps: (r.laps ?? []).slice(0, 30).map((l) => ({ min: mins(l.startTime, l.endTime), len: l.length ? [cleanValue(l.length.value), l.length.unit] : null })),
        route: !!r.exerciseRoute,
      };
    }
    return out;
  },

  async getRecentWorkouts(limit: number): Promise<WorkoutSample[]> {
    await ensureInitialized();
    const { records } = await orEmpty(readRecords('ExerciseSession', {
      timeRangeFilter: { operator: 'between', startTime: daysAgoIso(30), endTime: new Date().toISOString() },
      ascendingOrder: false,
      pageSize: limit,
    }), 'Workouts');
    const sessions = records.slice(0, limit);
    // ExerciseSession has no distance of its own (unlike HealthKit's
    // HKWorkout, which carries its own distance statistic) — Health
    // Connect keeps distance as a separate record type, so a workout's
    // distance is whatever 'Distance' records fall inside its own
    // [startTime, endTime] window, same idea as iosProvider's per-workout
    // getStatistic call just against a different API shape.
    const withDistance = await Promise.all(
      sessions.map(async (r) => {
        const distanceMi = await aggregateDistanceMi({ operator: 'between', startTime: r.startTime, endTime: r.endTime });
        return { session: r, distanceMi };
      }),
    );

    // See dedupeWorkouts.ts's own comment — a paired Wear OS watch and
    // its phone-side companion app can each write their own
    // ExerciseSession for the same real workout. Done after the distance
    // fetch above (not before) since richness needs it as a tiebreaker.
    const deduped = pickSessions(withDistance, ({ session, distanceMi }) => ({
      activityKey: String(session.exerciseType ?? 'unknown'),
      startMs: new Date(session.startTime).getTime(),
      endMs: new Date(session.endTime).getTime(),
      richness: distanceMi > 0 ? 1 : 0,
    }));

    return deduped.map(({ item: { session: r, distanceMi }, copies }) => ({
      // r.metadata?.id should always be set in practice (Health
      // Connect assigns one on insert) — the fallback is defensive,
      // and needs to be stable across fetches on its own: String(i)
      // (this session's position in *this* page) used to shift
      // every time an older/newer session entered the same page,
      // silently changing a workout's own id from one sync to the
      // next. startTime + exerciseType can't do that — two sessions
      // starting at the same instant of different types is the only
      // (unrealistic) collision.
      id: r.metadata?.id ?? `${r.startTime}_${r.exerciseType ?? 'unknown'}`,
      name: exerciseName(r.title, r.exerciseType),
      when: new Date(r.startTime),
      source: 'Health Connect',
      app: r.metadata?.dataOrigin ? appLabel(appName(r.metadata.dataOrigin)) : undefined,
      copies: copies.map(({ session: c }) => ({
        id: c.metadata?.id ?? `${c.startTime}_${c.exerciseType ?? 'unknown'}`,
        name: exerciseName(c.title, c.exerciseType),
        when: new Date(c.startTime),
        source: 'Health Connect' as const,
        app: c.metadata?.dataOrigin ? appLabel(appName(c.metadata.dataOrigin)) : undefined,
        durationMin: Math.round((new Date(c.endTime).getTime() - new Date(c.startTime).getTime()) / 60_000),
      })),
      distanceMi: distanceMi > 0 ? Math.round(distanceMi * 10) / 10 : undefined,
      // ExerciseSession carries its own [startTime, endTime] window
      // (unlike distance, there's no separate duration record type to
      // read here) — same reasoning as the distance lookup above, just
      // arithmetic instead of a second query.
      durationMin: Math.round((new Date(r.endTime).getTime() - new Date(r.startTime).getTime()) / 60_000),
    }));
  },

  // One Health Connect call a kind for the whole range (Dec 2026): it was
  // three a day (steps, Samsung's steps, distance), one after another, on
  // every open and every 10 minutes, so a 30-day challenge was about 90 and
  // a year's Extended distance over 1,000. Health Connect limits an app's
  // calls in a period and a day, and a refused call read as 0 steps. Now a
  // refused steps read throws, as an iPhone read does, so the day isn't
  // saved as 0; Samsung's alone and distance fall back as before.
  async getDailyStepsSince(since: Date): Promise<DailyStepsWithDate[]> {
    if (!(await ensureInitialized())) throw new Error('Health Connect is not available');
    const start = dateOnly(since);
    const today = dateOnly(new Date());
    const end = new Date().toISOString();
    const [steps, samsung, distance] = await Promise.all([
      dayTotalsBack('Steps', start, end, stepsOf),
      dayTotalsBack('Steps', start, end, stepsOf, SAMSUNG_HEALTH_PACKAGES).catch(() => new Map<string, number>()),
      dayTotalsBack('Distance', start, end, metersOf).catch(() => new Map<string, number>()),
    ]);

    const out: DailyStepsWithDate[] = [];
    for (let cursor = start; cursor.getTime() <= today.getTime(); cursor.setDate(cursor.getDate() + 1)) {
      const key = dateKey(cursor);
      const totalSteps = Math.max(steps.get(key) ?? 0, samsung.get(key) ?? 0);
      const totalDistanceMi = Math.max(metersToMiles(distance.get(key) ?? 0), totalSteps / STEPS_PER_MILE);
      out.push({
        date: key,
        steps: Math.round(totalSteps),
        distanceMi: Math.round(totalDistanceMi * 10) / 10,
      });
    }
    return out;
  },
  // Water (0153): read only once Health Connect has allowed it, which
  // needs READ_HYDRATION in the app's manifest: from the 1.1.0 build.
  // Asked for when a water goal is first set (WaterContext), and once
  // after updating for anyone who already had one.
  async requestWaterAccess(): Promise<boolean> {
    if (!HAS_HEALTH_1_1) return false;
    try {
      if (!(await ensureInitialized())) return false;
      const granted = await requestPermission([{ accessType: 'read', recordType: 'Hydration' }]);
      return granted.some((g) => 'recordType' in g && g.recordType === 'Hydration' && g.accessType === 'read');
    } catch {
      return false;
    }
  },

  // Heart rate (0315, breathless minutes; 0280, workouts with no type):
  // from the 1.3.0 build, which declares READ_HEART_RATE and
  // READ_RESTING_HEART_RATE again. Asked for when breathless minutes are
  // turned on.
  async backgroundAccess(): Promise<'granted' | 'missing' | 'no_build'> {
    if (!HAS_HEALTH_BACKGROUND) return 'no_build';
    try {
      if (!(await ensureInitialized())) return 'missing';
      return hasBackground(await getGrantedPermissions()) ? 'granted' : 'missing';
    } catch {
      return 'missing';
    }
  },

  async requestBackgroundAccess(): Promise<boolean> {
    if (!HAS_HEALTH_BACKGROUND) return false;
    try {
      if (!(await ensureInitialized())) return false;
      return hasBackground(await requestPermission(BACKGROUND_PERMISSIONS));
    } catch (e) {
      noteReadFailed('Asking for background access', e);
      return false;
    }
  },

  async requestHeartRateAccess(): Promise<boolean> {
    if (!HAS_HEART_RATE) return false;
    try {
      if (!(await ensureInitialized())) return false;
      const granted = await requestPermission([
        { accessType: 'read', recordType: 'HeartRate' },
        { accessType: 'read', recordType: 'RestingHeartRate' },
      ]);
      return granted.some((g) => 'recordType' in g && g.recordType === 'HeartRate' && g.accessType === 'read');
    } catch {
      return false;
    }
  },

  // 0317 (1.3.0, which declares WRITE_EXERCISE, WRITE_EXERCISE_ROUTE and
  // WRITE_DISTANCE): the session with its route, and a ride's distance (a
  // walk's is already in Health Connect from the phone).
  async saveWorkout(w: WorkoutToSave): Promise<boolean> {
    if (!HAS_HEALTH_WRITE) return false;
    try {
      if (!(await ensureInitialized())) return false;
      const granted = await requestPermission([
        { accessType: 'write', recordType: 'ExerciseSession' },
        { accessType: 'write', recordType: 'ExerciseRoute' },
        { accessType: 'write', recordType: 'Distance' },
        ...(HAS_CALORIES_WRITE ? [{ accessType: 'write' as const, recordType: 'ActiveCaloriesBurned' as const }] : []),
      ]);
      const may = (t: string) => granted.some((g) => 'recordType' in g && g.recordType === t && g.accessType === 'write');
      if (!may('ExerciseSession')) return false;
      const exerciseType =
        w.kind === 'walk'
          ? ExerciseType.WALKING
          : w.kind === 'run'
            ? ExerciseType.RUNNING
            : w.kind === 'hike'
              ? ExerciseType.HIKING
              : w.kind === 'ride'
                ? ExerciseType.BIKING
                : ExerciseType.STRENGTH_TRAINING;
      const route = (w.route ?? []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.at >= w.start.getTime() && p.at <= w.end.getTime());
      const records: any[] = [
        {
          recordType: 'ExerciseSession',
          exerciseType,
          startTime: w.start.toISOString(),
          endTime: w.end.toISOString(),
          title: w.kind === 'strength' ? 'Strength (Hound)' : `${w.kind[0].toUpperCase()}${w.kind.slice(1)} (Hound)`,
          ...(route.length >= 2 && may('ExerciseRoute')
            ? {
                exerciseRoute: {
                  route: route.map((p) => ({
                    time: new Date(p.at).toISOString(),
                    latitude: p.lat,
                    longitude: p.lng,
                    ...(p.alt != null ? { altitude: { value: p.alt, unit: 'meters' } } : {}),
                    ...(p.acc != null ? { horizontalAccuracy: { value: p.acc, unit: 'meters' } } : {}),
                  })),
                },
              }
            : {}),
        },
      ];
      if (w.kind === 'ride' && (w.distanceM ?? 0) > 0 && may('Distance')) {
        records.push({ recordType: 'Distance', startTime: w.start.toISOString(), endTime: w.end.toISOString(), distance: { value: w.distanceM, unit: 'meters' } });
      }
      // Its estimated active calories (1.4.0), with your latest weight from
      // Health Connect when Hound may read it, else 75 kg (record/calories.ts).
      if (HAS_CALORIES_WRITE && may('ActiveCaloriesBurned')) {
        const weight = await orEmpty(readRecords('Weight', { timeRangeFilter: { operator: 'before', endTime: new Date().toISOString() } }));
        const movingMin = w.movingMin ?? (w.end.getTime() - w.start.getTime()) / 60000;
        const kcal = activeKcal({ kind: w.kind, movingMin, distanceM: w.distanceM ?? 0, climbM: w.climbM, weightKg: weight.records.at(-1)?.weight.inKilograms });
        if (kcal > 0) {
          records.push({ recordType: 'ActiveCaloriesBurned', startTime: w.start.toISOString(), endTime: w.end.toISOString(), energy: { value: kcal, unit: 'kilocalories' } });
        }
      }
      await insertRecords(records);
      return true;
    } catch {
      return false;
    }
  },

  async getHeartRateSamples(start: Date, end: Date): Promise<{ at: number; bpm: number }[]> {
    if (!HAS_HEART_RATE || !(await ensureInitialized())) return [];
    const { records } = await orEmpty(
      readRecords('HeartRate', { timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() } }),
    );
    return records
      .flatMap((r) => r.samples.map((x) => ({ at: new Date(x.time).getTime(), bpm: x.beatsPerMinute })))
      .sort((a, b) => a.at - b.at);
  },

  async getHeartRateDayMax(days: number): Promise<number[]> {
    return (await androidHealthProvider.getHeartRateDailyMax!(days)).map((d) => d.max);
  },

  async getHeartRateDailyMax(days: number): Promise<{ day: string; max: number }[]> {
    if (!HAS_HEART_RATE || !(await ensureInitialized())) return [];
    try {
      const groups = await aggregateGroupByPeriod({
        recordType: 'HeartRate',
        timeRangeFilter: { operator: 'between', startTime: daysAgoIso(days - 1), endTime: new Date().toISOString() },
        timeRangeSlicer: { period: 'DAYS', length: 1 },
      });
      // A day's slice starts at local midnight ("2026-12-03T00:00").
      return groups
        .map((g) => ({ day: String(g.startTime).slice(0, 10), max: Number((g.result as { BPM_MAX?: number }).BPM_MAX ?? 0) }))
        .filter((d) => d.max > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d.day));
    } catch {
      return [];
    }
  },

  async getRestingHeartRate(): Promise<number | null> {
    if (!HAS_HEART_RATE || !(await ensureInitialized())) return null;
    const { records } = await orEmpty(
      readRecords('RestingHeartRate', { timeRangeFilter: { operator: 'between', startTime: daysAgoIso(13), endTime: new Date().toISOString() } }),
    );
    const last = records.at(-1);
    return last ? Math.round(last.beatsPerMinute) : null;
  },

  async getRestingHeartRates(days: number): Promise<{ at: number; bpm: number; app?: string }[]> {
    if (!HAS_HEART_RATE || !(await ensureInitialized())) return [];
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400000);
    // A refused read throws: no readings isn't the same as not knowing.
    const { records } = await readRecords('RestingHeartRate', {
      timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
    });
    return records
      .map((r) => ({
        at: new Date(r.time).getTime(),
        bpm: r.beatsPerMinute,
        app: r.metadata?.dataOrigin ? appLabel(appName(r.metadata.dataOrigin)) : undefined,
      }))
      .sort((a, b) => a.at - b.at);
  },

  // Sleep (#494): nothing asks yet. READ_SLEEP left the manifest for
  // 1.2.0's Play release, so this returns false until it's back in
  // app.json with the feature that uses it.
  async requestSleepAccess(): Promise<boolean> {
    if (!HAS_HEALTH_1_1) return false;
    try {
      if (!(await ensureInitialized())) return false;
      const granted = await requestPermission([{ accessType: 'read', recordType: 'SleepSession' }]);
      return granted.some((g) => 'recordType' in g && g.recordType === 'SleepSession' && g.accessType === 'read');
    } catch {
      return false;
    }
  },

  // Asleep time is the sessions' sleeping stages (light, deep, REM or
  // plain sleeping); a session with no stages counts whole.
  async getSleepSince(since: Date): Promise<SleepNight[]> {
    const pieces: { start: Date; end: Date }[] = [];
    try {
      if (!HAS_HEALTH_1_1 || !(await ensureInitialized())) return [];
      const granted = await getGrantedPermissions();
      if (!granted.some((g) => 'recordType' in g && g.recordType === 'SleepSession' && g.accessType === 'read')) return [];
      const from = dateOnly(since);
      const start = new Date(from.getTime() - 12 * 60 * 60 * 1000);
      let pageToken: string | undefined;
      for (let page = 0; page < 20; page++) {
        const result = await readRecords('SleepSession', {
          timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: new Date().toISOString() },
          pageToken,
        });
        for (const r of result.records) {
          const stages = r.stages ?? [];
          if (stages.length === 0) {
            pieces.push({ start: new Date(r.startTime), end: new Date(r.endTime) });
          } else {
            for (const st of stages) {
              if (st.stage === 2 || st.stage === 4 || st.stage === 5 || st.stage === 6) {
                pieces.push({ start: new Date(st.startTime), end: new Date(st.endTime) });
              }
            }
          }
        }
        pageToken = result.pageToken || undefined;
        if (!pageToken) break;
      }
      return nightsFromPieces(pieces).filter((n) => n.end.getTime() >= from.getTime());
    } catch {
      return [];
    }
  },

  async getDailyWaterSince(since: Date): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    try {
      if (!(await ensureInitialized())) return out;
      const granted = await getGrantedPermissions();
      if (!granted.some((g) => 'recordType' in g && g.recordType === 'Hydration' && g.accessType === 'read')) return out;
      const ml = await dayTotalsBack('Hydration', dateOnly(since), new Date().toISOString(), (r) =>
        Number((r as { VOLUME_TOTAL?: { inMilliliters?: number } }).VOLUME_TOTAL?.inMilliliters ?? 0),
      );
      for (const [day, v] of ml) if (v > 0) out.set(day, v);
    } catch {
      // Same as every read here: nothing rather than an error.
    }
    return out;
  },
  async canReadNow(): Promise<boolean> {
    try {
      if (!(await ensureInitialized())) return false;
      await aggregateRecord({
        recordType: 'Steps',
        timeRangeFilter: { operator: 'between', startTime: startOfDayIso(), endTime: new Date().toISOString() },
      });
      return true;
    } catch (e) {
      noteReadFailed('Steps (can read now)', e);
      return false;
    }
  },

  openSettings() {
    try {
      openHealthConnectSettings();
    } catch {
      // Health Connect missing — nothing to open.
    }
  },

  // Who wrote what, from the raw records (readRecords doesn't merge
  // overlaps, so per-app step counts are what each app actually wrote),
  // plus which apps Health Connect's own total drew on.
  async getDataSources(days: number): Promise<DataSourcesReport> {
    await ensureInitialized();
    const filter = { operator: 'between' as const, startTime: daysAgoIso(days - 1), endTime: new Date().toISOString() };
    const byApp = new Map<string, DataSourceSummary>();
    const entry = (pkg: string): DataSourceSummary => {
      let e = byApp.get(pkg);
      if (!e) {
        e = { packageName: pkg, name: appName(pkg), steps: 0, workouts: 0, countedForSteps: false, lastAt: null };
        byApp.set(pkg, e);
      }
      return e;
    };
    const seen = (e: DataSourceSummary, at: string) => {
      if (!e.lastAt || at > e.lastAt) e.lastAt = at;
    };

    // Steps can run to thousands of records a week; read page by page,
    // with a ceiling so a huge history can't stall the screen.
    let pageToken: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await readRecords('Steps', { timeRangeFilter: filter, pageSize: 5000, pageToken }).catch(() => null);
      if (!result) break;
      for (const r of result.records) {
        const e = entry(r.metadata?.dataOrigin ?? 'unknown');
        e.steps += r.count ?? 0;
        seen(e, r.endTime);
      }
      pageToken = result.pageToken || undefined;
      if (!pageToken) break;
    }

    const { records: sessions } = await orEmpty(readRecords('ExerciseSession', { timeRangeFilter: filter, pageSize: 1000 }));
    for (const r of sessions) {
      const e = entry(r.metadata?.dataOrigin ?? 'unknown');
      e.workouts += 1;
      seen(e, r.endTime);
    }

    let countedSteps = 0;
    let usingSamsungHealth = false;
    try {
      const agg = await aggregateRecord({ recordType: 'Steps', timeRangeFilter: filter });
      countedSteps = Math.round(agg.COUNT_TOTAL ?? 0);
      for (const pkg of agg.dataOrigins ?? []) {
        const e = byApp.get(pkg);
        if (e) e.countedForSteps = true;
      }
    } catch {
      // Leave the counted total at 0 — the per-app list still helps.
    }
    // Same rule as every step total Hound reads (stepTotals above).
    const samsungSteps = Math.round(await healthConnectSteps(filter, SAMSUNG_HEALTH_PACKAGES));
    if (samsungSteps > countedSteps) {
      countedSteps = samsungSteps;
      usingSamsungHealth = true;
      for (const e of byApp.values()) e.countedForSteps = SAMSUNG_HEALTH_PACKAGES.includes(e.packageName);
    }

    const sources = [...byApp.values()]
      .map((e) => ({ ...e, steps: Math.round(e.steps) }))
      .sort((a, b) => b.steps - a.steps || b.workouts - a.workouts);
    return { days, countedSteps, usingSamsungHealth, sources };
  },

  async getStepsSince(since: Date): Promise<number> {
    await ensureInitialized();
    const total = await aggregateStepsTotal({
      operator: 'between',
      startTime: since.toISOString(),
      endTime: new Date().toISOString(),
    });
    return Math.round(total);
  },

  async getStepBuckets(start: Date, end: Date, minutes = 15): Promise<StepBucket[]> {
    await ensureInitialized();
    const timeRangeFilter = { operator: 'between' as const, startTime: start.toISOString(), endTime: end.toISOString() };
    const read = async (dataOriginFilter?: string[]): Promise<StepBucket[]> => {
      try {
        const groups = await aggregateGroupByDuration({
          recordType: 'Steps',
          timeRangeFilter,
          timeRangeSlicer: { duration: 'MINUTES', length: minutes },
          dataOriginFilter,
        });
        return groups
          .map((g) => ({ start: new Date(g.startTime), end: new Date(g.endTime), steps: Math.round(g.result.COUNT_TOTAL ?? 0) }))
          .filter((b) => b.steps > 0);
      } catch {
        return [];
      }
    };
    // As with the day totals: Health Connect's buckets, or Samsung
    // Health's alone if those come to more. One source, never both.
    const [all, samsung] = await Promise.all([read(), read(SAMSUNG_HEALTH_PACKAGES)]);
    const sum = (bs: StepBucket[]) => bs.reduce((n, b) => n + b.steps, 0);
    return (sum(samsung) > sum(all) ? samsung : all).sort((a, b) => a.start.getTime() - b.start.getTime());
  },
};

function dateOnly(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Health Connect sends an exercise type as a bare number (37 for hiking)
// and a title only if the recording app set one — so without this, an
// untitled hike reached the rest of the app as the name "37" and nothing
// could tell it was a hike (Tic-Tac-Go walk squares, Bingo). Turns the
// number into its constant's name ("HIKING" → "Hiking"), keeping a
// custom title alongside it when it doesn't already say the type.
const EXERCISE_TYPE_NAMES = new Map<number, string>(
  Object.entries(ExerciseType as Record<string, number>).map(([key, value]) => [
    value,
    key
      .toLowerCase()
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' '),
  ]),
);

function exerciseName(title: string | undefined | null, exerciseType: number | undefined | null): string {
  const typeName = exerciseType != null ? EXERCISE_TYPE_NAMES.get(exerciseType) : undefined;
  if (title && typeName && !title.toLowerCase().includes(typeName.toLowerCase())) return `${title} · ${typeName}`;
  return title || typeName || 'Workout';
}
