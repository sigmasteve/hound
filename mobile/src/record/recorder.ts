import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveMovingTime } from './movingTimes';
import { Platform } from 'react-native';
import type { HealthProvider, RoutePoint } from '../health/types';
import { packFunModules, pedometerStepsSince } from '../packFun/packFunSensors';
import { HAS_HEALTH_WRITE } from '../health/nativeBuild';
import { addPoint, emptyTrack, metersToFeet, metersToMiles, thin, type RecordKind, type Track } from './track';
import { cancelRecording, finishRecording, noteAutoPause, startRecording, type RecordFinish } from './recordApi';
import { syncLiveRecording } from './liveRecording';
import { announceSplit, newSplit, type Split } from './pacePings';
import { autoStep, autoStopSince, getAutoPausePrefs, nextTrail, STOP_MS } from './autoPause';
import { stepsSayMoving, stopRecordingSteps, walkedThrough, watchRecordingSteps } from './stepMotion';
import { autoPauseCue } from './autoPauseCue';
import { crossedAt } from './target';
import { announceTarget } from './targetCue';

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
  // Auto-pause (autoPause.ts): on for this recording, the last moving fix,
  // the stop going on (once a fix noticed it), the last fix seen, and the
  // stops so far with their time.
  autoPause?: boolean;
  lastMoveAt?: number;
  autoPausedAt?: number | null;
  lastFix?: { at: number; lat: number; lng: number } | null;
  trail?: { at: number; lat: number; lng: number }[];
  autoCount?: number;
  autoMs?: number;
  // Stop at a distance (target.ts): its id and metres, and when it was
  // reached (the recording paused itself then). Keep going clears it.
  targetId?: string | null;
  targetM?: number | null;
  targetHitAt?: number | null;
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

// Moving time so far: paused by hand or auto-paused at a stop, the clock stops.
export function movingMs(r: ActiveRecording, now = Date.now()): number {
  const pausedNow = r.pausedAt != null ? now - r.pausedAt : 0;
  const auto = autoStopSince(r, now);
  return Math.max(0, now - r.startedAt - r.pausedMs - pausedNow - (auto != null ? Math.max(0, now - auto) : 0));
}

// A stop ends (a moving fix, Resume, or Auto-pause turned off): its time
// joins the paused time, and the next point starts a new segment.
function endStop(r: ActiveRecording, since: number, at: number): ActiveRecording {
  const ms = Math.max(0, at - since);
  // A wait before the first step (the GPS finding you) isn't a stop.
  const counts = r.track.distanceM > 0;
  return {
    ...r,
    pausedMs: r.pausedMs + ms,
    autoPausedAt: null,
    lastMoveAt: at,
    resumeGap: true,
    autoCount: (r.autoCount ?? 0) + (counts ? 1 : 0),
    autoMs: (r.autoMs ?? 0) + (counts ? ms : 0),
  };
}

// A stop the step counter says you walked right through wasn't one: it's
// taken back, its time moving and no new segment, so the distance across it
// counts too.
function undoStop(r: ActiveRecording, at: number): ActiveRecording {
  return { ...r, autoPausedAt: null, lastMoveAt: at };
}

// What the step counter says before a change to the recording: walking now,
// and whether the stop going on (if any) was walked through. Read outside
// update() (it's async), from the copy in memory.
async function stepsNow(): Promise<{ stepping: boolean; walkedStop: number | null }> {
  const r = await getActiveRecording();
  if (!r || !r.autoPause || r.pausedAt != null || r.kind === 'ride') return { stepping: false, walkedStop: null };
  const now = Date.now();
  const stepping = (await stepsSayMoving(now)) === true;
  const since = stepping ? autoStopSince(r, now) : null;
  // From a little before the stop began: it's dated STOP_MS after the last moving fix.
  const walked = since != null && (await walkedThrough(since - STOP_MS, now));
  return { stepping, walkedStop: walked ? since : null };
}

// Record's clock, every few seconds while it's open: steps going up with no
// GPS fix to say so still mean you're moving (the clock runs, a stop ends).
export async function checkStepsMoving(): Promise<void> {
  const { stepping, walkedStop } = await stepsNow();
  if (!stepping) return;
  await update((r) => {
    if (!r.autoPause || r.pausedAt != null) return r;
    const now = Date.now();
    const since = autoStopSince(r, now);
    if (since == null) return { ...r, lastMoveAt: now };
    if (walkedStop != null && walkedStop === since) return undoStop(r, now);
    return endStop(r, since, now);
  });
}

export function canRecord(): boolean {
  return Platform.OS !== 'web' && !!packFunModules();
}

async function startLocation(kind: RecordKind, autoPause: boolean): Promise<boolean> {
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
      // With auto-pause, a fix every second or so even standing still, so a
      // stop shows (and reaches the lock screen) while you're stopped.
      distanceInterval: autoPause ? 0 : 5,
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

export async function beginRecording(kind: RecordKind, saveToHealth: boolean, autoPause?: boolean, target?: { id: string; m: number } | null): Promise<ActiveRecording> {
  const auto = autoPause ?? (await getAutoPausePrefs())[kind];
  const ok = await startLocation(kind, auto);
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
    autoPause: auto,
    targetId: target?.id ?? null,
    targetM: target?.m ?? null,
    targetHitAt: null,
  };
  r.lastMoveAt = r.startedAt;
  watchRecordingSteps();
  await AsyncStorage.setItem(KEY, JSON.stringify(r)).catch(() => {});
  emit(r);
  return r;
}

// From the location task (or the screen): new fixes.
export async function addFixes(points: RoutePoint[]): Promise<ActiveRecording | null> {
  let said: Split | null = null;
  let cue: 'down' | 'up' | null = null;
  let hit = false as boolean;
  // The step counter (stepMotion.ts): walking now is moving, whatever the GPS says.
  const { stepping, walkedStop } = await stepsNow().catch(() => ({ stepping: false, walkedStop: null }));
  const out = update((r0) => {
    if (r0.pausedAt != null) return r0;
    let r = r0;
    let track = r.track;
    let gap = r.resumeGap;
    for (const p of points) {
      // Auto-pause (autoPause.ts): a stop pauses, moving again carries on,
      // and a still fix isn't distance.
      if (r.autoPause) {
        const st = autoStep(r, p, stepping);
        const trail = nextTrail(r.trail, p);
        if (st.kind === 'still') {
          if (st.pausedFrom != null) {
            r = { ...r, autoPausedAt: st.pausedFrom };
            cue = 'down';
          }
          r = { ...r, lastFix: { at: p.at, lat: p.lat, lng: p.lng }, trail };
          continue;
        }
        if (st.resumedFrom != null) {
          if (walkedStop != null && r.autoPausedAt === walkedStop) {
            // Walked right through it: no stop at all, no new segment.
            r = undoStop(r, p.at);
            cue = cue === 'down' ? null : 'up';
          } else {
            r = { ...endStop({ ...r, track }, st.resumedFrom, p.at) };
            gap = true;
            cue = cue === 'down' ? null : 'up';
          }
        }
        r = { ...r, lastMoveAt: p.at, lastFix: { at: p.at, lat: p.lat, lng: p.lng }, trail };
      }
      const before = track.points.length;
      const prevM = track.distanceM;
      const prevAt = track.points[before - 1]?.at ?? p.at;
      track = addPoint(track, p, r.kind, gap);
      if (track.points.length > before) gap = false;
      // Stop at a distance: paused from the moment it was crossed, the
      // distance exactly the target, and the fixes after it left out.
      const at = r.targetM && r.targetHitAt == null ? crossedAt(prevM, prevAt, track.distanceM, p.at, r.targetM) : null;
      if (at != null && r.targetM) {
        track = { ...track, distanceM: r.targetM };
        r = { ...r, pausedAt: at, autoPausedAt: null, targetHitAt: at };
        hit = true;
        cue = null;
        break;
      }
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
    if (hit && r) {
      announceTarget(r.kind, r.targetId ?? null, movingMs(r)).catch(() => {});
      return r;
    }
    if (said) announceSplit(said).catch(() => {});
    if (cue && r) autoPauseCue(cue, r.kind).catch(() => {});
    return r;
  });
}

// Pause by hand: a stop already going on is where the pause starts. Its cue
// (the chime and, from 1.4.0, "Run paused") unless it was auto-paused already.
export function pauseRecording(): Promise<ActiveRecording | null> {
  let cue = false;
  return update((r) => {
    if (r.pausedAt != null) return r;
    const now = Date.now();
    const since = autoStopSince(r, now);
    cue = since == null;
    return { ...r, pausedAt: since ?? now, autoPausedAt: null };
  }).then((r) => {
    if (cue && r) autoPauseCue('down', r.kind).catch(() => {});
    return r;
  });
}

// Resume by hand: from a pause, or from an auto-pause before you move. Its
// cue ("Run resumed"), but not when Finish resumes it to save (`quiet`).
export function resumeRecording(quiet = false): Promise<ActiveRecording | null> {
  let cue = false;
  return update((r) => {
    const now = Date.now();
    if (r.pausedAt == null) {
      const since = autoStopSince(r, now);
      cue = since != null;
      return since != null ? endStop(r, since, now) : r;
    }
    cue = true;
    // Resumed past a target (Keep going, or the lock screen's Resume): it's done with.
    const past = r.targetHitAt != null ? { targetId: null, targetM: null, targetHitAt: null } : {};
    return { ...r, ...past, pausedMs: r.pausedMs + (now - r.pausedAt), pausedAt: null, resumeGap: true, autoPausedAt: null, lastMoveAt: now };
  }).then((r) => {
    if (cue && !quiet && r) autoPauseCue('up', r.kind).catch(() => {});
    return r;
  });
}

// Auto-pause on or off for this recording (the chip on Record). Off during a
// stop ends the stop now.
// The GPS's rate follows it (Steve, Dec 2026: auto-pause turned off mid-run
// kept the fix-a-second rate it started with, and the climb kept adding up):
// off, a fix every 5 m as for a recording without it; on, one every second.
// Past the target, carry on (Keep going on Record): the target's cleared and
// the clock runs again, with its cue ("Run resumed").
export function keepGoingPastTarget(): Promise<ActiveRecording | null> {
  return resumeRecording();
}

export function setRecordingAutoPause(on: boolean): Promise<ActiveRecording | null> {
  let changed = false;
  return update((r) => {
    const now = Date.now();
    const since = autoStopSince(r, now);
    const base = since != null && !on ? endStop(r, since, now) : r;
    changed = !!r.autoPause !== on;
    return { ...base, autoPause: on, lastMoveAt: on ? now : base.lastMoveAt, autoPausedAt: on ? null : base.autoPausedAt };
  }).then(async (r) => {
    if (r && changed) await restartLocation(r.kind, on);
    return r;
  });
}

// Start the GPS again with the rate for auto-pause on or off. The recording
// itself is kept in storage, so nothing is lost between the stop and the start.
async function restartLocation(kind: RecordKind, autoPause: boolean): Promise<void> {
  await stopLocation();
  if (!(await startLocation(kind, autoPause))) {
    // Never leave a recording without its GPS: one more try.
    await startLocation(kind, autoPause);
  }
}

export async function discardRecording(): Promise<void> {
  const r = await getActiveRecording();
  await stopLocation();
  stopRecordingSteps();
  if (r) cancelRecording(r.sessionId).catch(() => {});
  await update(() => null);
  await AsyncStorage.removeItem(KEY).catch(() => {});
  emit(null);
}

export interface FinishedRecording extends RecordFinish {
  // The recording's session on the server (Breathe's Nose only, 0469).
  sessionId: string;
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
  // Auto-pause: on for it, and the stops with their time.
  autoPause: boolean;
  autoCount: number;
  autoMs: number;
}

// Stop the GPS, save to Health (when asked and allowed), then to Hound. If
// Hound's server can't be reached, the recording stays on the phone to try
// again.
export async function finishActiveRecording(health: HealthProvider): Promise<FinishedRecording> {
  const r0 = await getActiveRecording();
  if (!r0) throw new Error('Nothing is being recorded.');
  // Stopped at its target: saved as it stands (no resume, so no fix can add
  // past the target before the GPS stops).
  const r = r0.pausedAt != null && r0.targetHitAt == null ? ((await resumeRecording(true)) ?? r0) : r0;
  await stopLocation();
  stopRecordingSteps();
  const endedAt = Date.now();
  const moving = movingMs(r, endedAt);
  // A stop going on at the finish is a stop too.
  const ending = autoStopSince(r, endedAt);
  const lastStop = ending != null && r.track.distanceM > 0 ? endedAt - ending : 0;
  const autoCount = (r.autoCount ?? 0) + (lastStop > 0 ? 1 : 0);
  const autoMs = (r.autoMs ?? 0) + lastStop;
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
  // Today's work shows it to the second.
  saveMovingTime(r.sessionId, moving).catch(() => {});
  // For Admin (0426): auto-pause on or off, and its stops.
  noteAutoPause(r.sessionId, !!r.autoPause, autoCount, autoMs).catch(() => {});
  await update(() => null);
  return {
    ...res,
    sessionId: r.sessionId,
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
    autoPause: !!r.autoPause,
    autoCount,
    autoMs,
  };
}

// When Hound starts: show the recording that's going on the lock screen
// again (or take an old one off if none is).
if (canRecord()) getActiveRecording().then(syncLiveRecording, () => {});
