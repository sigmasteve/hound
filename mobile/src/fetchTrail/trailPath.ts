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
