import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RoutePoint } from '../health/types';
import { metersBetween, type RecordKind } from './track';

// Auto-pause (Steve, Dec 2026: "if I'm running in the city and come to a red
// light - I shouldn't have to click pause, wait, and then unpause. Phones know
// when person is in motion or not"; AP1-AP5 on the design canvas). While a
// walk, run, hike or ride records, a stop pauses it by itself and moving again
// carries on: about STOP_MS under the activity's moving speed and the clock
// stops (from the moment you stopped being fast enough plus STOP_MS, so a few
// seconds of slowing down still count); the first fix that's moving again
// resumes it. The speed is the GPS fix's own (Doppler, which doesn't drift
// with position) or else the distance from the last fix over the time. Pure
// but for the prefs, so the background location task and Record agree.

export const STOP_MS = 8000;
// With no fix at all for this long, the screen shows a stop anyway (some phones
// send nothing while you stand still). Short of it, a gap between fixes is
// only a gap: a locked phone in a pocket can go 10-20 s between deliveries
// while you run (Steve, Dec 2026: 10 minutes of running read 3:25 and a
// quarter mile, every gap counted as a stop and its distance dropped).
export const NOFIX_MS = 30000;
// Under this (m/s) is stopped: a slow walk is about 1, a red light 0.
export const MOVE_SPEED: Record<RecordKind, number> = { walk: 0.6, run: 0.8, hike: 0.6, ride: 0.9 };

// What a recording keeps for it (recorder.ts's ActiveRecording has these).
export interface AutoState {
  kind: RecordKind;
  autoPause?: boolean;
  pausedAt: number | null;
  // The last fix that was moving (or the start, or a resume by hand).
  lastMoveAt?: number;
  // Auto-paused since (the stop's start), once a fix said so.
  autoPausedAt?: number | null;
  // The last fix seen, for a speed when the GPS gives none.
  lastFix?: { at: number; lat: number; lng: number } | null;
  // The fixes of the last several seconds, to tell ground covered from GPS
  // drift when the GPS's own speed reads slow (a fix a second is too close to
  // the last to tell).
  trail?: { at: number; lat: number; lng: number }[];
}

// How far back the trail goes, and how far back a fix must be to measure from.
export const TRAIL_MS = 12000;
const MEASURE_MS = 4000;

// The trail with this fix added and old ones dropped.
export function nextTrail(trail: AutoState['trail'], p: { at: number; lat: number; lng: number }): { at: number; lat: number; lng: number }[] {
  const out = (trail ?? []).filter((f) => p.at - f.at <= TRAIL_MS && f.at < p.at);
  out.push({ at: p.at, lat: p.lat, lng: p.lng });
  return out;
}

// The fix to measure ground covered from: the latest at least MEASURE_MS
// before this one, else the last fix.
function measureFrom(r: AutoState, at: number): { at: number; lat: number; lng: number } | null | undefined {
  const old = (r.trail ?? []).filter((f) => at - f.at >= MEASURE_MS);
  return old.length ? old[old.length - 1] : r.lastFix;
}

// When the stop going on now began, or null while moving (or paused by hand,
// or with auto-pause off). A stop is one a still fix noticed; with no fix at
// all for NOFIX_MS, it shows from STOP_MS after the last moving fix.
export function autoStopSince(r: AutoState, now = Date.now()): number | null {
  if (!r.autoPause || r.pausedAt != null) return null;
  if (r.autoPausedAt != null) return r.autoPausedAt;
  if (r.lastMoveAt != null && now - r.lastMoveAt > NOFIX_MS) return r.lastMoveAt + STOP_MS;
  return null;
}

// The speed a fix says. The GPS's own (Doppler) when it has one; but when it
// reads slow while the fix has plainly moved on from the last (a phone in a
// pocket can report 0), the distance over the time wins, over a few seconds so
// GPS drift standing still doesn't count.
export function fixSpeed(prev: { at: number; lat: number; lng: number } | null | undefined, p: RoutePoint, kind?: RecordKind): number {
  const secs = prev && p.at > prev.at ? (p.at - prev.at) / 1000 : 0;
  const moved = secs > 0 ? metersBetween(prev!, p) / secs : 0;
  if (p.speed != null && Number.isFinite(p.speed) && p.speed >= 0) {
    if (kind && p.speed < MOVE_SPEED[kind] && secs >= 4 && moved >= 2 * MOVE_SPEED[kind]) return moved;
    return p.speed;
  }
  return moved;
}

export type AutoStep =
  // Keep the point on the track as usual.
  | { kind: 'move'; resumedFrom: number | null }
  // Stopped: the point isn't distance.
  | { kind: 'still'; pausedFrom: number | null };

// One fix: whether it's moving, and whether it starts or ends a stop.
// `resumedFrom` is the stop's start when this fix ends one; `pausedFrom` the
// stop's start when this fix is the one that notices it.
// `stepping` is the step counter saying you're walking (stepMotion.ts): then
// it's moving whatever the GPS says (Steve, Dec 2026: auto-paused for a
// minute of walking while the steps went up).
export function autoStep(r: AutoState, p: RoutePoint, stepping = false): AutoStep {
  const v = fixSpeed(measureFrom(r, p.at), p, r.kind);
  if (v >= MOVE_SPEED[r.kind] || stepping) {
    if (r.autoPausedAt != null) {
      // A stop a still fix noticed ends here.
      return { kind: 'move', resumedFrom: p.at > r.autoPausedAt ? r.autoPausedAt : null };
    }
    // No still fix in between: only a gap between deliveries. It was a stop
    // only if you covered the ground slower than moving pace (stood with a
    // phone that sends nothing while still); else it's all time and distance.
    if (!stepping && r.lastMoveAt != null && p.at - r.lastMoveAt > STOP_MS && r.lastFix) {
      const secs = (p.at - r.lastFix.at) / 1000;
      const across = secs > 0 ? metersBetween(r.lastFix, p) / secs : 0;
      if (across < MOVE_SPEED[r.kind]) return { kind: 'move', resumedFrom: r.lastMoveAt + STOP_MS };
    }
    return { kind: 'move', resumedFrom: null };
  }
  const since = r.autoPausedAt == null && r.lastMoveAt != null && p.at - r.lastMoveAt > STOP_MS ? r.lastMoveAt + STOP_MS : null;
  return { kind: 'still', pausedFrom: since };
}

// Each activity's switch, kept on the phone: on for runs, walks and rides,
// off for hikes (stops are part of a hike).
const KEY = 'hound.record.autoPause';
export const AUTO_PAUSE_DEFAULTS: Record<RecordKind, boolean> = { walk: true, run: true, ride: true, hike: false };
let cache: Record<RecordKind, boolean> | null = null;

export async function getAutoPausePrefs(): Promise<Record<RecordKind, boolean>> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cache = { ...AUTO_PAUSE_DEFAULTS, ...(raw ? (JSON.parse(raw) as Partial<Record<RecordKind, boolean>>) : {}) };
  } catch {
    cache = { ...AUTO_PAUSE_DEFAULTS };
  }
  return cache;
}

export async function setAutoPausePref(kind: RecordKind, on: boolean): Promise<Record<RecordKind, boolean>> {
  const next = { ...(await getAutoPausePrefs()), [kind]: on };
  cache = next;
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  return next;
}
