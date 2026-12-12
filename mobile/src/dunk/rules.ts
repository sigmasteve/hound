// Hound Dunk's rules on the phone (0383_dunk_kind.sql, 0384_dunk_contest.sql;
// Steve, Dec 2026, after a player asked for "a dunk contest next where you have
// to swipe at different time intervals and directions to do different dunks";
// mock-up claude.ai/artifact/Y5Eiimawhz34q5WCLjqu2A). Pure: no three, no React,
// so the screen, the 3D world and the tests share it.
//
// A dunk: tap Go and your dunker runs in; swipe up as the ring closes on the
// take-off mark (every swipe up jumps: early leaves from farther out and lands
// short, late runs under the rim), then swipe each arrow as its ring closes in
// the air. Five judges score it 6 to 10 (4 to 10 for a miss). Three dunks a
// round, the best two count.
//
// The phone grades every swipe the server's way (`grade`, `madeDunk`: the
// same windows as dunk_attempt, so change them together) so the picture is
// right away; the judges' cards and the points are the server's answer.
// DUNKS must match the server's dunk_list(), in the same order.

export type DunkId = 'slam' | 'tomahawk' | 'reverse' | 'windmill' | 'legs' | 'spin' | 'ft';
// Up, down, left, right, and a circle (the windmill).
export type Swipe = 'U' | 'D' | 'L' | 'R' | 'C';
export type Grade = 'perfect' | 'good' | 'miss';

export interface DunkDef {
  id: DunkId;
  name: string;
  seq: Swipe[]; // the swipes in the air, in order
  diff: number; // 0..6, harder scores higher when it's made
  far?: boolean; // leaves from the free-throw line
}

export const DUNKS: DunkDef[] = [
  { id: 'slam', name: 'Two-hand slam', seq: ['D'], diff: 0 },
  { id: 'tomahawk', name: 'Tomahawk', seq: ['L', 'D'], diff: 1 },
  { id: 'reverse', name: 'Reverse', seq: ['R', 'U'], diff: 2 },
  { id: 'windmill', name: 'Windmill', seq: ['C'], diff: 3 },
  { id: 'legs', name: 'Between the legs', seq: ['D', 'U', 'D'], diff: 4 },
  { id: 'spin', name: '360', seq: ['L', 'R', 'D'], diff: 5 },
  { id: 'ft', name: 'Free-throw line', seq: ['U', 'D'], diff: 6, far: true },
];

export const dunkDef = (id: string): DunkDef => DUNKS.find((d) => d.id === id) ?? DUNKS[0];

export const ARROW: Record<Swipe, string> = { U: '↑', D: '↓', L: '←', R: '→', C: '⟳' };

export const DUNKS_A_ROUND = 3;
export const COUNTED = 2; // the best two dunks of a round count

// The rules a round is played with (the server's dunk_config, kept with each
// round): grading windows in ms either side of the beat, Big hops (1,500
// strength Move points) widening them, the beat in the air (Hang time, 1,500
// cardio, slows it).
export interface DunkRules {
  perfectMs: number;
  goodMs: number;
  hopsMult: number;
  beatMs: number;
  hangBeatMs: number;
  dayMult: number;
  carPts: number;
}

export const DEFAULT_DUNK_RULES: DunkRules = { perfectMs: 90, goodMs: 175, hopsMult: 1.3, beatMs: 560, hangBeatMs: 700, dayMult: 1.5, carPts: 3 };

// dt: ms off the beat (minus is early).
export function grade(dt: number, r: DunkRules, hops: boolean): Grade {
  const a = Math.abs(dt) / (hops ? r.hopsMult : 1);
  return a < r.perfectMs ? 'perfect' : a < r.goodMs ? 'good' : 'miss';
}

// A dunk goes down when the take-off and every swipe are in time (and the
// right way). The server's rule too.
export const madeDunk = (take: Grade, swipes: Grade[]) => take !== 'miss' && swipes.every((g) => g !== 'miss');

// ── Timing (the screen's beats and the 3D world's flight, so they agree) ──

// From Go to the take-off beat: the run-up from the top of the key.
export const RUN_MS = 1700;
// The court in feet from the baseline (H-O-R-S-E's frame): the rim's centre
// 5.25 ft out, the free-throw line 19 ft.
export const RIM_Z = 5.25;
export const FT_LINE_Z = 19;
export const RUN_FROM_Z = 30;
// The sponsor's car parked between the free-throw line and the rim
// (its near and far ends, feet from the baseline).
export const CAR_Z: [number, number] = [6.8, 16.8];

// Where you take off, feet from the baseline: about 4.75 ft out from the rim
// for most dunks, from the line for the Free-throw line dunk, just inside the
// line to clear the car.
export const takeZ = (d: DunkDef, car: boolean) => (car ? 17.8 : d.far ? FT_LINE_Z : 10);
// From the jump to the first beat in the air: the rise to the top of the jump,
// so the first swipe lands as the ball is up over the rim (Steve, Dec 2026:
// "the player doesn't get above the rim, so I'm unsure when to hit the down
// swipe"; the beat was 380 ms in, still on the way up). Longer from farther out.
export const leadMs = (d: DunkDef, car: boolean) => Math.round(560 + (takeZ(d, car) - 10) * 45);
export const beatFor = (r: DunkRules, hang: boolean) => (hang ? r.hangBeatMs : r.beatMs);
// The slam: it starts on the last swipe (the slam's ↓, the reverse's ↑), so
// the ball goes down the moment you swipe it.
export const SLAM_MS = 300;
// Hang time: the rise, a beat between swipes, and the slam.
export const hangMs = (d: DunkDef, car: boolean, beat: number) => leadMs(d, car) + Math.max(0, d.seq.length - 1) * beat + SLAM_MS;
// Each beat's time after the jump.
export const beatOffsets = (d: DunkDef, car: boolean, beat: number) => d.seq.map((_, i) => leadMs(d, car) + i * beat);
// How high the dunker's feet rise: enough that the ball is well over the rim
// at the top (a 6 ft 2 in dunker holds it about 7 ft over their feet, the
// rim is 10 ft), more from the line or over the car, a little more off a
// perfect take-off.
export const apexFt = (d: DunkDef, car: boolean, take: Grade | null) => (car || d.far ? 5.2 : 4.6) + (take === 'perfect' ? 0.35 : 0);
// The take-off's lead-in: a tick on each of the last two steps, so the jump
// has a rhythm ("step, step, jump").
export const STEP_TICKS_MS = [600, 300];

// ── Reading a swipe ──

// A line fires once it's 36 px long; a circle once it has turned 240°.
export type Pt = { x: number; y: number };
export function dirOf(dx: number, dy: number): Swipe {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U';
}
export function turning(p: Pt[]): number {
  let sum = 0;
  let prev: number | null = null;
  for (let i = 3; i < p.length; i += 2) {
    const a = Math.atan2(p[i].y - p[i - 3].y, p[i].x - p[i - 3].x);
    if (prev != null) {
      let d = a - prev;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      sum += d;
    }
    prev = a;
  }
  return sum;
}
export const LINE_PX = 36;
export const TURN_FIRE = 4.2; // radians, while the finger moves
export const TURN_LIFT = 3.4; // radians, when it lifts

// Best two of a round's points.
export const bestTwo = (pts: number[]) =>
  pts
    .slice()
    .sort((a, b) => b - a)
    .slice(0, COUNTED)
    .reduce((a, b) => a + b, 0);
