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
}

// When the stop going on now began, or null while moving (or paused by hand,
// or with auto-pause off). With no fix for a while (nothing comes in while
// you stand still on some phones), the stop still shows from STOP_MS after
// the last moving fix.
export function autoStopSince(r: AutoState, now = Date.now()): number | null {
  if (!r.autoPause || r.pausedAt != null) return null;
  if (r.autoPausedAt != null) return r.autoPausedAt;
  if (r.lastMoveAt != null && now - r.lastMoveAt > STOP_MS) return r.lastMoveAt + STOP_MS;
  return null;
}

export function fixSpeed(prev: { at: number; lat: number; lng: number } | null | undefined, p: RoutePoint): number {
  if (p.speed != null && Number.isFinite(p.speed) && p.speed >= 0) return p.speed;
  if (!prev || p.at <= prev.at) return 0;
  return metersBetween(prev, p) / ((p.at - prev.at) / 1000);
}

export type AutoStep =
  // Keep the point on the track as usual.
  | { kind: 'move'; resumedFrom: number | null }
  // Stopped: the point isn't distance.
  | { kind: 'still'; pausedFrom: number | null };

// One fix: whether it's moving, and whether it starts or ends a stop.
// `resumedFrom` is the stop's start when this fix ends one; `pausedFrom` the
// stop's start when this fix is the one that notices it.
export function autoStep(r: AutoState, p: RoutePoint): AutoStep {
  const v = fixSpeed(r.lastFix, p);
  if (v >= MOVE_SPEED[r.kind]) {
    const since = autoStopSince(r, p.at);
    return { kind: 'move', resumedFrom: since != null && p.at > since ? since : null };
  }
  const since = r.autoPausedAt == null ? autoStopSince(r, p.at) : null;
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
