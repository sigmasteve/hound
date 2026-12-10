// Ghost mode (0372; Steve, Dec 2026: "Build out ghost mode in Fetch trail
// with a friend"): race a friend's run (or your own best), their hound a
// see-through ghost on the trail beside yours. Two pieces make it fair and
// cheap, both pure (no three.js), so they can be checked in node:
//
// - The trail's plan. Every run has a seed, and where the rows and the dog
//   doors go, and what's in them, come from the seed and the distance only:
//   the row slots are fixed along the trail (TrailPlan), and each slot, stick,
//   power-up and sponsor bone draws its lanes from its own numbers
//   (rngFor(seed, slot, salt)), never from what happened before. So a ghost
//   race runs the same logs, bushes and doors as the run it races, whatever
//   either runner did (a +150 m door, a rocket, a treat room).
// - The trace. While a run goes, the phone keeps a sample every TRACE_DT
//   seconds of run time (paused and crashed time don't count): where your
//   hound was, its lane, the treats so far and what it was doing. It goes to
//   fetch_run_finish with the run, and a ghost plays it back by run time.

import { DOOR_EVERY, DOOR_FIRST, DEFAULT_SPEED, laneCount, lanesChangeNear, trailPace, trailSlope, type TrailSpeed } from './trailPath';

// Where new things appear ahead of the hound (the world's horizon).
export const SPAWN_Z = 56;

// A small random generator for one slot of the trail: the same seed, slot
// and salt always give the same numbers (mulberry32 after a mix).
export function rngFor(seed: number, slot: number, salt = 0): () => number {
  let a = (seed ^ Math.imul(slot + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca77)) >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d) >>> 0;
  a = Math.imul(a ^ (a >>> 15), 0x846ca68b) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const newSeed = () => 1 + Math.floor(Math.random() * 2147483646);

// The salts: each kind of thing draws from its own numbers.
export const SALT = { row: 1, doors: 2, stick: 3, power: 4, sponsor: 5, powerGap: 6 } as const;

export interface Slot {
  // Where it is along the trail, in meters (the hound's distance + how far ahead).
  at: number;
  k: number;
  kind: 'row' | 'doors';
}

// The pace the rows are spaced by: Admin's, a little faster downhill (as the
// run itself), without a rocket or Slow-mo, so it's the same for everyone.
function paceAt(d: number, s: TrailSpeed) {
  return trailPace(d, s) * (1 - Math.max(-0.15, Math.min(0.15, trailSlope(d) * 2)));
}

// The row slots and the dog doors along the trail, in order. The same as the
// world's spacing before ghost mode (rows 13 m apart closing to 8 m, never
// under 0.45 s at the pace; a fence every 300 m from 120 m, one early in each
// meadow, none on a bridge, a gap after it), worked out from the distance
// alone. The world takes each slot as it reaches the horizon and leaves out
// those it can't use (a treat room, a squirrel chase, behind a +150 m door).
export class TrailPlan {
  private at = 22 + SPAWN_Z;
  private k = 0;
  private nextDoor = DOOR_FIRST;
  private lastDoorAt = -1000;
  private meadowsDone = 0;

  constructor(private speed: TrailSpeed = DEFAULT_SPEED) {}

  private settle() {
    for (;;) {
      // A meadow coming: its fence early on (at most 25 m in), not within
      // 200 m of the last one.
      const m = 140 + 460 * this.meadowsDone;
      if (m <= this.at) {
        this.meadowsDone += 1;
        this.nextDoor = Math.max(Math.min(this.nextDoor, m - SPAWN_Z + 25), this.lastDoorAt + 200);
        continue;
      }
      // Nothing where the lanes change.
      if (lanesChangeNear(this.at)) {
        this.at += 3;
        continue;
      }
      return;
    }
  }

  peek(): number {
    this.settle();
    return this.at;
  }

  next(): Slot {
    this.settle();
    const at = this.at;
    const d = at - SPAWN_Z;
    const k = this.k++;
    if (d >= this.nextDoor && laneCount(at) !== 2) {
      this.lastDoorAt = d;
      this.nextDoor = Math.max(this.nextDoor + DOOR_EVERY, d + 250);
      this.at += 16;
      return { at, k, kind: 'doors' };
    }
    this.at += Math.max(8, 13 - d / 120, paceAt(d, this.speed) * 0.45);
    return { at, k, kind: 'row' };
  }

  // The next fence's distance (as the hound's distance), for keeping
  // power-ups out of a door's way.
  get doorDue() {
    return this.nextDoor;
  }
}

// A power-up about every 250-350 m (the first 120-200 m in): the n-th one's
// place, from the seed.
export function powerAt(seed: number, n: number): number {
  let at = 120 + rngFor(seed, 0, SALT.powerGap)() * 80;
  for (let i = 1; i <= n; i++) at += 250 + rngFor(seed, i, SALT.powerGap)() * 100;
  return at;
}

// ── The trace ──

// A sample every 0.3 s of run time: [centiseconds, decimeters, lane x in cm,
// treats so far, flags]. About 25 KB for a 4-minute run; at most 20 minutes.
export const TRACE_DT = 0.3;
export const TRACE_FIELDS = 5;
export const TRACE_MAX = 4000;
export const FLAG = { board: 1, rocket: 2, air: 4, down: 8 } as const;

export class TraceRecorder {
  data: number[] = [];
  private nextT = 0;

  reset() {
    this.data = [];
    this.nextT = 0;
  }

  // Called every frame with the run's time; keeps a sample when one is due,
  // or now (force: a crash, the end).
  add(t: number, dist: number, x: number, treats: number, flags: number, force = false) {
    if (!force && t < this.nextT) return;
    if (this.data.length >= TRACE_MAX * TRACE_FIELDS) return;
    const cs = Math.round(t * 100);
    const n = this.data.length;
    // Two at the same moment: the later one wins.
    if (n && this.data[n - TRACE_FIELDS] === cs) this.data.length = n - TRACE_FIELDS;
    this.data.push(cs, Math.round(dist * 10), Math.round(x * 100), Math.max(0, Math.round(treats)), flags);
    if (!force) this.nextT = t + TRACE_DT;
  }
}

export interface GhostPos {
  dist: number;
  x: number;
  treats: number;
  flags: number;
  // Past its last sample: the run ended here.
  done: boolean;
}

// Where the ghost was at run time t: between the samples either side, except
// across a +150 m door (it jumps) and a crash (it stops).
export function ghostAt(trace: number[], t: number): GhostPos | null {
  const n = Math.floor(trace.length / TRACE_FIELDS);
  if (n === 0) return null;
  const cs = t * 100;
  const f = TRACE_FIELDS;
  if (cs <= trace[0]) return { dist: trace[1] / 10, x: trace[2] / 100, treats: trace[3], flags: trace[4], done: false };
  const last = (n - 1) * f;
  if (cs >= trace[last]) return { dist: trace[last + 1] / 10, x: trace[last + 2] / 100, treats: trace[last + 3], flags: trace[last + 4], done: true };
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (trace[mid * f] <= cs) lo = mid;
    else hi = mid;
  }
  const a = lo * f;
  const b = hi * f;
  const span = trace[b] - trace[a];
  const u = span > 0 ? (cs - trace[a]) / span : 0;
  const da = trace[a + 1] / 10;
  const db = trace[b + 1] / 10;
  const jump = db - da > 60;
  return {
    dist: jump ? (u < 0.5 ? da : db) : da + (db - da) * u,
    x: (trace[a + 2] + (trace[b + 2] - trace[a + 2]) * Math.min(1, u * 1.6)) / 100,
    treats: trace[a + 3],
    flags: trace[a + 4],
    done: false,
  };
}

// The run time a trace lasts, in seconds.
export const traceSeconds = (trace: number[]) => (trace.length >= TRACE_FIELDS ? trace[trace.length - TRACE_FIELDS] / 100 : 0);
