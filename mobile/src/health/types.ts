import type { SleepNight } from './sleep';
import type { DataSourcesReport } from './dataSources';

// The shape every screen reads from — platform-agnostic. Screens never
// import @kingstinct/react-native-healthkit or react-native-health-connect
// directly; they go through `useHealth()` / `getHealthProvider()` from
// ./index.ts.

export type SourceLabel = string; // e.g. "Apple Health · iPhone 15", "Health Connect · Pixel 8"

export interface DailySteps {
  date: string; // 'YYYY-MM-DD'
  steps: number;
}

// Unlike DailySteps (whose `date` is actually a weekday label like "Wed" —
// it's built for the Metrics screen's 7-day chart, not real dates), this
// carries a real ISO 'YYYY-MM-DD' per entry plus that day's distance. Used
// to backfill a challenge's progress across days the app wasn't open to
// sync (joining one that started in the past, or missing a few days), not
// for display.
export interface DailyStepsWithDate {
  date: string;
  steps: number;
  distanceMi: number;
}

export interface WorkoutSample {
  id: string;
  name: string;
  when: Date;
  source: SourceLabel;
  distanceMi?: number;
  // Whether this workout was actually GPS-capable outdoor activity, read
  // straight from the platform where that's available — true/false is a
  // real signal, not a guess. Undefined means "the platform can't say"
  // (Android's Health Connect has no equivalent flag on ExerciseSession;
  // reading real GPS route data needs the much heavier READ_EXERCISE_ROUTES
  // permission, not wired up here) — a 'gps_distance' challenge falls back
  // to guessing from the workout's name in that case (see
  // challenges/deviceSync.ts). iOS sets this from HealthKit's own
  // HKIndoorWorkout metadata (see iosProvider.ts) whenever a workout
  // actually carries it — plenty of older or manually-logged workouts
  // don't, so undefined is still the common case there too.
  isOutdoor?: boolean;
  // The speeds the recording app saved with the workout, in m/s (iPhone:
  // HealthKit's HKMaximumSpeed / HKAverageSpeed metadata; Peloton writes
  // them, while moving). Tell a Tread class from a Bike one (0308/milesCount).
  maxSpeedMps?: number;
  avgSpeedMps?: number;
  avgHeartRate?: number;
  // Minutes, not a Quantity/unit pair like the platforms' own duration
  // fields — src/health/readiness.ts (training-load calculation) is the
  // one thing that needs this, and it only ever wants a plain number to
  // sum. Undefined for a workout whose duration couldn't be read, same
  // "missing means missing, not zero" convention distanceMi/avgHeartRate
  // already use.
  durationMin?: number;
  // When it ended (iPhone). A paused workout ends later than its start plus
  // durationMin, which leaves the pauses out: a Watch walk of 3:59 over 8
  // minutes read only its first 4 minutes' steps (47 for 0.11 mi; Dec 2026).
  endedAt?: Date;
  // Its pauses, by hand or automatic (iPhone, from Health's pause / resume
  // events). Steps taken in a pause aren't the workout's (Steve, Dec 2026:
  // he paused a Watch walk to fix a TV): they still count for the day.
  paused?: { start: Date; end: Date }[];
  // The app that recorded it (Peloton, WHOOP, Strava), from Health (0293).
  app?: string;
  // Other apps' copies of the same session, left out of everything on
  // the phone but saved so Move can name them (counted once).
  copies?: WorkoutSample[];
}

export interface HealthSnapshot {
  stepsToday: number;
  distanceTodayMi: number;
  // Read and kept for challenge kinds still to come; nothing in the app
  // shows them yet (the Data tab's heart rate and weight tabs were taken
  // off in 0.12). The permissions stay so members don't get asked twice.
  restingHeartRateBpm: number | null;
  latestWeightLb: number | null;
  source: SourceLabel;
  lastSyncedAt: Date | null;
  // iPhone: Health refused today's steps read (0474), so stepsToday is a
  // stand-in 0 for the screen, never one to save.
  stepsReadFailed?: boolean;
}

export interface StepBucket {
  start: Date;
  end: Date;
  steps: number;
}

export type HealthAuthStatus = 'unavailable' | 'not-determined' | 'denied' | 'authorized';

export interface HealthProvider {
  readonly platform: 'ios' | 'android' | 'mock';
  readonly platformLabel: string; // "Apple Health" | "Health Connect" | "Sample data"
  // An Android phone where Health Connect isn't usable (Dec 2026): 'get'
  // when it can be installed or updated from Google Play, 'unsupported'
  // when this phone can't have it. Hound shows no numbers then
  // (health/noHealthConnect.ts), never the sample data's.
  readonly missing?: 'get' | 'unsupported';

  isAvailable(): Promise<boolean>;
  getAuthorizationStatus(): Promise<HealthAuthStatus>;
  requestAuthorization(): Promise<HealthAuthStatus>;
  // iPhone: ask again to read workouts, with what Hound saves (Dec 2026).
  requestWorkoutAccess?(): Promise<boolean>;
  // iPhone: walks, runs, hikes and rides recorded on Hound's Apple Watch app
  // (1.4.1) in the last two weeks, with their routes, for Your walks & rides
  // (0516, record/watchRecordings.ts).
  getHoundWatchRecordings?(): Promise<WatchRecording[]>;

  getSnapshot(): Promise<HealthSnapshot>;
  getWeeklySteps(): Promise<DailySteps[]>;
  getHeartRateSeries(days: number): Promise<number[]>;
  getWeightSeries(days: number): Promise<number[]>;
  getRecentWorkouts(limit: number): Promise<WorkoutSample[]>;
  // One entry per calendar day from `since` through today (inclusive) —
  // see DailyStepsWithDate. Only ever asked for a fairly small range in
  // practice (a challenge's own duration, capped at 30 days by
  // CreateScreen), not an open-ended history query.
  getDailyStepsSince(since: Date): Promise<DailyStepsWithDate[]>;
  // Total steps from an exact moment (not a day boundary) until now —
  // Tic-Tac-Go's step goals count only steps taken since your turn began.
  getStepsSince(since: Date): Promise<number>;
  // Steps in 15-minute buckets (or `minutes`) from `start` to `end`,
  // oldest first, for spotting walks (0161_hound_walks.sql) and, a minute
  // at a time, scoring a workout (0280). Empty buckets may be left out.
  // minuteSources (iPhone): a workout's steps, leaving out sources that
  // write long records such as a WHOOP's day (minuteSources.ts).
  getStepBuckets?(start: Date, end: Date, minutes?: number, opts?: { minuteSources?: boolean }): Promise<StepBucket[]>;
  // Heart rate readings between two moments, oldest first (0280: a
  // workout with no type is scored by heart rate; 0315: breathless
  // minutes). iPhone, and Android from the 1.3.0 build (HAS_HEART_RATE).
  getHeartRateSamples?(start: Date, end: Date): Promise<{ at: number; bpm: number }[]>;
  // Each day's highest heart rate over the last `days` days, by local
  // day (YYYY-MM-DD); days with none are left out (Breathless history).
  getHeartRateDailyMax?(days: number): Promise<{ day: string; max: number }[]>;
  // Each of the last `days` days' highest heart rate (days with none left
  // out), for a breathless-minutes max that one stray reading can't set.
  getHeartRateDayMax?(days: number): Promise<number[]>;
  // Ask for heart rate if it hasn't been allowed (Android's Health Connect
  // asks per type; iPhone asked when Health was connected). False where
  // this build can't.
  requestHeartRateAccess?(): Promise<boolean>;
  // Save a walk, run, hike or ride recorded in Hound (with its route), or a
  // strength session (counted reps), to Health (0317; 1.3.0 builds,
  // HAS_HEALTH_WRITE). False when it couldn't (not allowed, older build).
  saveWorkout?(w: WorkoutToSave): Promise<boolean>;
  // The latest resting heart rate Health has, or null.
  getRestingHeartRate?(): Promise<number | null>;
  // Every resting heart rate reading from the last `days` days, oldest
  // first, from every app that writes one (a WHOOP and a watch both do),
  // each with the app it came from as Hound names it (appLabel), when
  // Health says. Rides are scored against a steady baseline of these
  // (workouts/restingBaseline.ts), not the latest one.
  // Throws when Health refuses, unlike the reads above it.
  getRestingHeartRates?(days: number): Promise<{ at: number; bpm: number; app?: string }[]>;
  // What Health knows about these workouts beyond name, miles and minutes
  // (0308, a diagnostic; see workoutSignals.ts), by workout id.
  getWorkoutSignals?(ids: string[]): Promise<Record<string, Record<string, unknown>>>;
  // Whether health data can be read right now. Every read above returns
  // nothing instead of failing, which looks like 0 steps, so background
  // sync asks first: a locked iPhone can't read Apple Health, and Android
  // can't read Health Connect in the background without its own
  // permission.
  canReadNow?(): Promise<boolean>;
  // iPhone: Apple Health has no answer yet on Hound reading Steps, so
  // asking would show its sheet (0474; see iosProvider).
  needsHealthAsk?(): Promise<boolean>;
  // Android: whether Health Connect lets Hound read with Hound closed
  // (READ_HEALTH_DATA_IN_BACKGROUND), and asking for it with the 30-day
  // history permission (READ_HEALTH_DATA_HISTORY). Both from the build after
  // 1.4.0 (HAS_HEALTH_BACKGROUND); 'no_build' before it.
  backgroundAccess?(): Promise<'granted' | 'missing' | 'no_build'>;
  requestBackgroundAccess?(): Promise<boolean>;
  // The live check on the welcome page and Health data (liveCheck.ts):
  // a few small reads that say what Health actually hands over, and from
  // where. Never syncs anything.
  liveReads?(): Promise<LiveReads>;
  // Android only (see dataSources.ts): which apps wrote steps and
  // workouts to Health Connect over the last `days` days.
  getDataSources?(days: number): Promise<DataSourcesReport>;
  // Android only: opens Health Connect, where sharing and the order apps
  // are counted in are changed.
  openSettings?(): void;
  // Water (0153): millilitres logged in Health by other apps, per local
  // day ('YYYY-MM-DD') from `since` through today. Hound never writes
  // water to Health, so all of it is someone else's. Empty when it can't
  // be read (no permission, or, on Android before 1.1.0, a build that
  // can't ask for it).
  getDailyWaterSince?(since: Date): Promise<Map<string, number>>;
  // Asks to read water, the first time someone sets a water goal. False
  // when it can't be asked on this phone yet.
  requestWaterAccess?(): Promise<boolean>;
  // Sleep (#494): each night's asleep time from `since` on (sleep.ts).
  // Empty without permission. Nothing asks for it yet: the Hound's
  // bedtime will, with requestSleepAccess.
  getSleepSince?(since: Date): Promise<SleepNight[]>;
  requestSleepAccess?(): Promise<boolean>;
}

// A workout Hound saves to Health (0317).
export interface WatchRecording {
  id: string; // the Health workout's uuid (workout_history.source_id)
  kind: 'walk' | 'run' | 'hike' | 'ride';
  start: Date;
  end: Date;
  minutes: number;
  distanceMi: number;
  climbFt: number | null;
  points: RoutePoint[];
}

export interface RoutePoint {
  at: number; // ms
  lat: number;
  lng: number;
  alt?: number | null; // meters
  acc?: number | null; // meters
  speed?: number | null; // meters a second
}
export interface WorkoutToSave {
  kind: 'walk' | 'run' | 'hike' | 'ride' | 'strength';
  start: Date;
  end: Date;
  distanceM?: number;
  route?: RoutePoint[];
  // For the calorie estimate saved with it (record/calories.ts): the
  // minutes moving (pauses left out) and the climb.
  movingMin?: number;
  climbM?: number;
}

// What the live check read (liveCheck.ts). Null where a read came back
// empty; `*Error` where Health refused it.
export interface LiveReads {
  stepsToday: number | null;
  stepsError?: string;
  // The newest step sample of the last 7 days: when it ended, the app that
  // wrote it and (iPhone) the device ("Steve’s Apple Watch").
  lastStep: { at: Date; app?: string; device?: string } | null;
  // The newest workout of the last 7 days, and whether every one of them
  // is Hound's own (Apple Health shares only those when Workouts is off).
  lastWorkout: { name: string; at: Date; app?: string; mi?: number; min?: number } | null;
  workouts7: number;
  onlyHounds?: boolean;
  // Undefined: not asked on this phone.
  heart?: { at: Date; bpm: number } | null;
  // iPhone: Apple Health has no answer yet (HealthKit code 5).
  notAsked?: boolean;
  // Android: Health Connect missing or needing an update, and what it allows.
  hcMissing?: 'missing' | 'update';
  allowed?: { steps: boolean; distance: boolean; exercise: boolean; heart: boolean };
  background?: 'granted' | 'missing' | 'no_build';
}
