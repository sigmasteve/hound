import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { HealthProvider, RoutePoint } from '../health/types';
import { packFunModules, pedometerStepsSince } from '../packFun/packFunSensors';
import { HAS_HEALTH_WRITE } from '../health/nativeBuild';
import { addPoint, emptyTrack, metersToFeet, metersToMiles, thin, type RecordKind, type Track } from './track';
import { cancelRecording, finishRecording, startRecording, type RecordFinish } from './recordApi';
import { syncLiveRecording } from './liveRecording';
import { announceSplit, newSplit, type Split } from './pacePings';

// A walk, run, hike or ride being recorded (0317). Kept on the phone so the
// background location task (recordTask.ts) and the screen share it, and so
// a recording survives Hound being closed: Move shows it to come back to.

export const RECORD_LOCATION_TASK = 'hound-record-location';
const KEY = 'hound:record:active';

export interface ActiveRecording {
  sessionId: string;
  kind: RecordKind;
  startedAt: number;
  pausedAt: number | null;
  pausedMs: number;
  // The next point starts a new segment (after a pause).
  resumeGap: boolean;
  saveToHealth: boolean;
  // Saved to Health already (a retry after Hound's server failed mustn't save twice).
  healthSaved?: boolean;
  track: Track;
  // Pace pings (pacePings.ts): the miles (or km) already announced, and the
  // last one's split for Record to show.
  splitsSaid?: number;
  lastSplit?: Split | null;
}

let cache: ActiveRecording | null | undefined;
const listeners = new Set<(r: ActiveRecording | null) => void>();
// Writes one after another, so a pause and a GPS fix can't cross.
let chain: Promise<unknown> = Promise.resolve();

function emit(r: ActiveRecording | null) {
  cache = r;
  for (const l of listeners) l(r);
  // On the lock screen too (0332): a Live Activity, or Android's notification.
  syncLiveRecording(r);
}

export function onRecording(l: (r: ActiveRecording | null) => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export async function getActiveRecording(): Promise<ActiveRecording | null> {
  if (cache !== undefined) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cache = raw ? (JSON.parse(raw) as ActiveRecording) : null;
  } catch {
    cache = null;
  }
  return cache;
}

function update(fn: (r: ActiveRecording) => ActiveRecording | null): Promise<ActiveRecording | null> {
  const next = chain.then(async () => {
    // Read fresh from storage: the background task may have written.
    let cur: ActiveRecording | null = null;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      cur = raw ? (JSON.parse(raw) as ActiveRecording) : null;
    } catch {
      cur = cache ?? null;
    }
    if (!cur) return null;
    const out = fn(cur);
    try {
      if (out) await AsyncStorage.setItem(KEY, JSON.stringify(out));
      else await AsyncStorage.removeItem(KEY);
    } catch {
      // Kept in memory at least.
    }
    emit(out);
    return out;
  });
  chain = next.catch(() => {});
  return next;
}

// Moving time so far.
export function movingMs(r: ActiveRecording, now = Date.now()): number {
  const pausedNow = r.pausedAt != null ? now - r.pausedAt : 0;
  return Math.max(0, now - r.startedAt - r.pausedMs - pausedNow);
}

export function canRecord(): boolean {
  return Platform.OS !== 'web' && !!packFunModules();
}

async function startLocation(kind: RecordKind): Promise<boolean> {
  const m = packFunModules();
  if (!m) return false;
  try {
    const perm = await m.location.requestForegroundPermissionsAsync();
    if (!perm.granted) return false;
    // The background task keeps it going with the phone locked (iPhone's
    // background mode; Android's foreground service).
    if (Platform.OS === 'ios') await m.location.requestBackgroundPermissionsAsync().catch(() => null);
    if (await m.location.hasStartedLocationUpdatesAsync(RECORD_LOCATION_TASK)) return true;
    await m.location.startLocationUpdatesAsync(RECORD_LOCATION_TASK, {
      accuracy: kind === 'walk' || kind === 'hike' ? m.location.Accuracy.High : m.location.Accuracy.BestForNavigation,
      distanceInterval: 5,
      timeInterval: 3000,
      pausesUpdatesAutomatically: false,
      activityType: kind === 'ride' ? m.location.ActivityType.OtherNavigation : m.location.ActivityType.Fitness,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: `Hound is recording your ${kind}`,
        notificationBody: 'Open Hound to pause or finish.',
        notificationColor: '#7b6ee0',
        killServiceOnDestroy: false,
      },
    });
    return true;
  } catch {
    return false;
  }
}

async function stopLocation(): Promise<void> {
  const m = packFunModules();
  if (!m) return;
  try {
    if (await m.location.hasStartedLocationUpdatesAsync(RECORD_LOCATION_TASK)) await m.location.stopLocationUpdatesAsync(RECORD_LOCATION_TASK);
  } catch {
    // Already stopped.
  }
}

export async function beginRecording(kind: RecordKind, saveToHealth: boolean): Promise<ActiveRecording> {
  const ok = await startLocation(kind);
  if (!ok) throw new Error('Hound needs your location to record. Allow it in Settings, then try again.');
  let s: { id: string };
  try {
    s = await startRecording(kind);
  } catch (e) {
    await stopLocation();
    throw e;
  }
  const r: ActiveRecording = {
    sessionId: s.id,
    kind,
    startedAt: Date.now(),
    pausedAt: null,
    pausedMs: 0,
    resumeGap: false,
    saveToHealth: saveToHealth && HAS_HEALTH_WRITE,
    track: emptyTrack(),
  };
  await AsyncStorage.setItem(KEY, JSON.stringify(r)).catch(() => {});
  emit(r);
  return r;
}

// From the location task (or the screen): new fixes.
export function addFixes(points: RoutePoint[]): Promise<ActiveRecording | null> {
  let said: Split | null = null;
  const out = update((r) => {
    if (r.pausedAt != null) return r;
    let track = r.track;
    let gap = r.resumeGap;
    for (const p of points) {
      const before = track.points.length;
      track = addPoint(track, p, r.kind, gap);
      if (track.points.length > before) gap = false;
    }
    // A new mile (or km): its pace ping, once (the count is kept with the
    // recording, so the screen and the background task can't both say it).
    let s: Split | null = null;
    try {
      s = newSplit(track, r.splitsSaid ?? 0, movingMs(r));
    } catch {
      // A ping is never worth losing the recording over.
    }
    if (s) said = s;
    return { ...r, track, resumeGap: gap, ...(s ? { splitsSaid: s.n, lastSplit: s } : {}) };
  });
  return out.then((r) => {
    if (said) announceSplit(said).catch(() => {});
    return r;
  });
}

export function pauseRecording(): Promise<ActiveRecording | null> {
  return update((r) => (r.pausedAt != null ? r : { ...r, pausedAt: Date.now() }));
}

export function resumeRecording(): Promise<ActiveRecording | null> {
  return update((r) => (r.pausedAt == null ? r : { ...r, pausedMs: r.pausedMs + (Date.now() - r.pausedAt), pausedAt: null, resumeGap: true }));
}

export async function discardRecording(): Promise<void> {
  const r = await getActiveRecording();
  await stopLocation();
  if (r) cancelRecording(r.sessionId).catch(() => {});
  await update(() => null);
  await AsyncStorage.removeItem(KEY).catch(() => {});
  emit(null);
}

export interface FinishedRecording extends RecordFinish {
  kind: RecordKind;
  startedAt: number;
  endedAt: number;
  movingMs: number;
  distanceM: number;
  climbFt: number;
  steps: number | null;
  points: RoutePoint[];
  segStarts: number[];
  healthSaved: boolean;
}

// Stop the GPS, save to Health (when asked and allowed), then to Hound. If
// Hound's server can't be reached, the recording stays on the phone to try
// again.
export async function finishActiveRecording(health: HealthProvider): Promise<FinishedRecording> {
  const r0 = await getActiveRecording();
  if (!r0) throw new Error('Nothing is being recorded.');
  const r = r0.pausedAt != null ? ((await resumeRecording()) ?? r0) : r0;
  await stopLocation();
  const endedAt = Date.now();
  const moving = movingMs(r, endedAt);
  const start = new Date(r.startedAt);
  let steps: number | null = null;
  if (r.kind !== 'ride') {
    steps = await pedometerStepsSince(start);
    if (steps == null) steps = await health.getStepsSince(start).catch(() => null);
  }
  let healthSaved = r.healthSaved ?? false;
  if (r.saveToHealth && !healthSaved && health.saveWorkout) {
    healthSaved = await health.saveWorkout({ kind: r.kind, start, end: new Date(endedAt), distanceM: r.track.distanceM, route: r.track.points, movingMin: moving / 60000, climbM: r.track.climbM }).catch(() => false);
    // So a retry after a failed save to Hound doesn't save it to Health twice.
    if (healthSaved) await update((x) => ({ ...x, healthSaved: true }));
  }
  const res = await finishRecording({
    id: r.sessionId,
    minutes: Math.max(1, Math.round(moving / 60000)),
    distanceMi: metersToMiles(r.track.distanceM),
    climbFt: metersToFeet(r.track.climbM),
    steps,
    route: thin(r.track.points).map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5] as [number, number]),
    healthSaved,
  });
  await update(() => null);
  return {
    ...res,
    kind: r.kind,
    startedAt: r.startedAt,
    endedAt,
    movingMs: moving,
    distanceM: r.track.distanceM,
    climbFt: metersToFeet(r.track.climbM),
    steps,
    points: r.track.points,
    segStarts: r.track.segStarts,
    healthSaved,
  };
}

// When Hound starts: show the recording that's going on the lock screen
// again (or take an old one off if none is).
if (canRecord()) getActiveRecording().then(syncLiveRecording, () => {});
