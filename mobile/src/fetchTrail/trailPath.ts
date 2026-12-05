// Fetch Trail's shape and pace (0327; Steve, Dec 2026, the mock-up's Fetch
// Trail board): the trail winds left and right (cx) and rolls over hills
// (cy), by distance, and runs faster the further you go at Admin's rate.
// Pure, no three.js: trailWorld.ts draws through it.

// How fast the trail runs, in meters a second (fetch_config, Admin →
// Overview → Hound → Fetch Trail): the start, how much faster every 100 m,
// and the top speed.
export interface TrailSpeed {
  start: number;
  per100: number;
  max: number;
}
export const DEFAULT_SPEED: TrailSpeed = { start: 9, per100: 0.5, max: 20 };

// The pace at a distance: up steadily from the start to the top speed.
export function trailPace(dist: number, s: TrailSpeed = DEFAULT_SPEED) {
  return Math.min(s.max, s.start + (s.per100 * Math.max(0, dist)) / 100);
}

// Where the top speed is reached, for Admin's card.
export function topSpeedAt(s: TrailSpeed) {
  return s.per100 > 0 ? Math.max(0, Math.round(((s.max - s.start) / s.per100) * 100)) : null;
}

const ramp = (s: number, from: number, over: number) => Math.min(1, Math.max(0, (s - from) / over));

// Side to side: straight for the first 20 m, then winding.
export function trailCx(s: number) {
  return ramp(s, 20, 80) * (8 * Math.sin(s / 60) + 3.5 * Math.sin(s / 23 + 1.3));
}
// Up and down: flat for the first 30 m, then hills.
export function trailCy(s: number) {
  return ramp(s, 30, 90) * (3 * Math.sin(s / 40 + 0.6) + 1.2 * Math.sin(s / 17));
}
// The slope underfoot (rise per meter): downhill is a little faster.
export const trailSlope = (s: number) => trailCy(s + 0.5) - trailCy(s - 0.5);

// The dog doors: every 300 m (the first at 120 m) a fence crosses the
// trail with two of them.
export type DoorKind = 'skip' | 'room' | 'squirrel';
export const DOOR_FIRST = 120;
export const DOOR_EVERY = 300;
export const SKIP_METERS = 150;
export const ROOM_SECONDS = 8;
export const CHASE_SECONDS = 15;
export const CAUGHT_TREATS = 25;
export const DOORS: Record<DoorKind, { sign: string; color: string; name: string }> = {
  skip: { sign: `+${SKIP_METERS} M`, color: '#7fe8ff', name: `+${SKIP_METERS} m` },
  room: { sign: 'TREATS', color: '#ffd24a', name: 'Treat room' },
  squirrel: { sign: 'SQUIRREL', color: '#8fe36b', name: 'Squirrel chase' },
};
export interface DoorsUsed {
  skip: number;
  room: number;
  squirrel: number;
  caught: number;
}

// Lanes that change (Steve, Dec 2026: "how would 4 lanes look ... or at
// least different"; the mock-up's Fetch Trail board): mostly 3; every 460 m
// from 140 m a meadow of 4 (120 m), and later a log bridge of 2 (60 m) over a
// stream. Lane centers are across the trail, in meters (+ is the world's
// +X, the screen's left).
export const LANE_W = 1.45;
export type LaneCount = 2 | 3 | 4;
export function laneCount(s: number): LaneCount {
  if (s < 140) return 3;
  const t = (s - 140) % 460;
  return t < 120 ? 4 : t >= 230 && t < 290 ? 2 : 3;
}
// Smoothed for drawing, so the trail widens and narrows over about 16 m.
export function lanesSmooth(s: number) {
  let a = 0;
  for (let k = -4; k <= 4; k++) a += laneCount(s + k * 2);
  return a / 9;
}
// How much of a bridge (0 to 1), smoothed the same way.
export function bridgeAmount(s: number) {
  let a = 0;
  for (let k = -4; k <= 4; k++) a += laneCount(s + k * 2) === 2 ? 1 : 0;
  return a / 9;
}
export function laneCenters(s: number): number[] {
  const n = laneCount(s);
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * LANE_W);
}
// Near where the lanes change: no obstacles there.
export const lanesChangeNear = (s: number) => laneCount(s - 12) !== laneCount(s + 12);
// Half the trail's width for a number of lanes (3 lanes: 2.3 m).
export const halfWidth = (n: number) => (n * LANE_W) / 2 + 0.125;
export function nearestIndex(c: number[], x: number) {
  let b = 0;
  c.forEach((v, i) => {
    if (Math.abs(v - x) < Math.abs(c[b] - x)) b = i;
  });
  return b;
}
export const LANE_SIGNS: Record<LaneCount, string> = { 4: 'MEADOW: 4 LANES', 2: 'BRIDGE: 2 LANES', 3: 'TRAIL: 3 LANES' };
