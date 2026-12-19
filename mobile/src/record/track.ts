import type { RoutePoint } from '../health/types';
import { distanceUnit, toUnit, type DistanceUnit } from '../units/distance';

// The GPS track of a walk, run, hike or ride recorded in Hound (0317): its
// points, and the distance and climb worked out from them. Pure, so the
// background task and the screen add points the same way.

export type RecordKind = 'walk' | 'run' | 'hike' | 'ride';

export interface Track {
  points: RoutePoint[];
  // Points after a pause start a new segment: no distance across the gap.
  segStarts: number[];
  distanceM: number;
  climbM: number;
  // The altitude climb is measured from (a 3 m dead band, as GPS altitude wobbles).
  altBase: number | null;
  // The altitude smoothed over the last several fixes: GPS altitude jumps a
  // few metres fix to fix, and with a fix a second the dead band alone let
  // the wobble add up (Steve, Dec 2026: 344 ft of climb in a flat quarter mile).
  altSmooth?: number | null;
}

export const emptyTrack = (): Track => ({ points: [], segStarts: [0], distanceM: 0, climbM: 0, altBase: null, altSmooth: null });

const R = 6371000;
export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Fastest believable speed, m/s: a jump faster than this between two fixes
// is the GPS, not you.
const TOP_SPEED: Record<RecordKind, number> = { walk: 4, hike: 4, run: 8, ride: 22 };
// A fix less accurate than this is skipped.
const WORST_ACCURACY = 35;

export function addPoint(t: Track, p: RoutePoint, kind: RecordKind, newSegment = false): Track {
  if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return t;
  if (p.acc != null && p.acc > WORST_ACCURACY) return t;
  const last = t.points[t.points.length - 1];
  if (last && p.at <= last.at) return t;
  const segStarts = newSegment && t.points.length > 0 ? [...t.segStarts, t.points.length] : t.segStarts;
  let distanceM = t.distanceM;
  let climbM = t.climbM;
  let altBase = t.altBase;
  if (last && !(newSegment && t.points.length > 0)) {
    const d = metersBetween(last, p);
    const secs = (p.at - last.at) / 1000;
    if (secs > 0 && d / secs > TOP_SPEED[kind]) return t;
    // Standing still: a few meters of GPS drift isn't distance.
    if (d < 2) return t;
    distanceM += d;
  }
  let altSmooth = t.altSmooth ?? null;
  // A fix whose altitude is wildly off (over 40 m from the smoothed one) is
  // skipped for the climb; the rest move the smoothed altitude a fifth of the
  // way, and the climb counts the smoothed altitude rising past a 3 m band.
  if (p.alt != null && Number.isFinite(p.alt) && (altSmooth == null || Math.abs(p.alt - altSmooth) < 40)) {
    altSmooth = altSmooth == null ? p.alt : altSmooth + 0.2 * (p.alt - altSmooth);
    if (altBase == null) altBase = altSmooth;
    else if (altSmooth - altBase > 3) {
      climbM += altSmooth - altBase;
      altBase = altSmooth;
    } else if (altBase - altSmooth > 3) altBase = altSmooth;
  }
  return { points: [...t.points, p], segStarts, distanceM, climbM, altBase, altSmooth };
}

// At most n points for the server's copy, evenly kept, the ends always.
export function thin(points: RoutePoint[], n = 500): RoutePoint[] {
  if (points.length <= n) return points;
  const out: RoutePoint[] = [];
  const step = (points.length - 1) / (n - 1);
  for (let i = 0; i < n; i++) out.push(points[Math.round(i * step)]);
  return out;
}

export const metersToMiles = (m: number) => m / 1609.344;
export const metersToFeet = (m: number) => m * 3.28084;

// "21:15" a mile (or a km, 0351); a ride shows its speed instead.
export function paceText(kind: RecordKind, distanceM: number, movingMs: number, u: DistanceUnit = distanceUnit()): { label: string; value: string; unit: string } {
  const mi = metersToMiles(distanceM);
  const d = toUnit(mi, u);
  if (kind === 'ride') {
    const speed = d > 0.01 && movingMs > 0 ? d / (movingMs / 3_600_000) : 0;
    return { label: 'Speed', value: speed ? speed.toFixed(1) : '–', unit: u === 'km' ? 'km/h' : 'mph' };
  }
  const per = u === 'km' ? 'a km' : 'a mile';
  if (mi < 0.05 || movingMs <= 0) return { label: 'Pace', value: '–', unit: per };
  const secs = Math.round(movingMs / 1000 / d);
  return { label: 'Pace', value: `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, unit: per };
}

// A climb in feet, or metres for km people.
export function climbText(climbM: number, u: DistanceUnit = distanceUnit()): { value: string; unit: string } {
  return u === 'km' ? { value: Math.round(climbM).toLocaleString(), unit: 'metres' } : { value: Math.round(metersToFeet(climbM)).toLocaleString(), unit: 'feet' };
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

// Each whole mile's time (or km's: `stepM` 1000), from the points (a mile
// that crosses a pause leaves the pause out).
export function mileSplits(points: RoutePoint[], segStarts: number[], stepM = 1609.344): number[] {
  const splits: number[] = [];
  let acc = 0;
  let mileStart = points[0]?.at ?? 0;
  let paused = 0;
  for (let i = 1; i < points.length; i++) {
    if (segStarts.includes(i)) {
      paused += points[i].at - points[i - 1].at;
      continue;
    }
    acc += metersBetween(points[i - 1], points[i]);
    if (acc >= stepM) {
      splits.push(points[i].at - mileStart - paused);
      acc -= stepM;
      mileStart = points[i].at;
      paused = 0;
    }
  }
  return splits;
}
