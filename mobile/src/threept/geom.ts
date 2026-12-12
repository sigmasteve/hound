import { RELEASE, RIM, ballAt, type Leg3, type V3 } from '../horse3d/geom';

// The 3-Point Contest in 3D: the court's numbers the screen needs without
// loading three (the world, threeptWorld.ts, uses them too, so the picture
// and the screen's banners agree). H-O-R-S-E's gym and frame (horse3d/geom.ts):
// feet, x across (+ the right sideline, the right of the picture from behind
// the shooter), z out from the baseline, y up; the rim 10 ft up at RIM.
// Five racks round the arc, left corner to right corner, a cart beside each,
// and the sponsor's deep spot at the top of the key, 28 ft out.

export type { V3, Leg3 };

export type Shot = 'swish' | 'roll' | 'rimout' | 'short' | 'long';

// What the world draws each frame: the screen hands it a fresh one.
export interface ThreePtView {
  rack: number; // where the shooter stands: 0..4, 5 the deep spot
  moving: { from: number; to: number; at: number } | null; // jogging between racks (Date.now() start)
  ready: boolean; // a ball in hand
  holdMoney: boolean; // the ball in hand is a money ball
  holdDeep: boolean; // the ball in hand is the deep ball
  shots: { id: number; rack: number; how: Shot; money: boolean; deep: boolean; at: number }[]; // every ball shot this round; each flies from its own `at`
  left: boolean[][]; // [5][5] still on each cart
  moneyRack: number;
  deepBall: boolean; // this round has the sponsor's deep spot and its ball
  score: number;
  secs: number; // the scoreboard: score and clock
  sponsor: { name: string; color: string; sign: string; court: boolean; rafters: boolean; money: boolean; deep: boolean } | null;
}

export const RACK_NAMES = ['Left corner', 'Left wing', 'Top', 'Right wing', 'Right corner'];

// Just behind the line (23.75 ft round the arc, 22 ft in the corners).
const ARC_R = 25;
const WING = 0.85;
const polar = (a: number, r: number): V3 => ({ x: RIM.x + Math.sin(a) * r, y: 0, z: RIM.z + Math.cos(a) * r });

export const RACKS: V3[] = [{ x: -22.8, y: 0, z: 4.6 }, polar(-WING, ARC_R), polar(0, ARC_R), polar(WING, ARC_R), { x: 22.8, y: 0, z: 4.6 }];
// The sponsor's deep ball: the top of the key, 28 ft from the rim.
export const DEEP: V3 = polar(0, 28);
// The stand that holds the deep ball, to the shooter's left (the top rack's
// cart is on the right).
export const DEEP_STAND: V3 = { x: DEEP.x - 3.8, y: 0, z: DEEP.z + 0.4 };

export function rackSpot(rack: number): V3 {
  if (rack >= 5) return DEEP;
  return RACKS[Math.max(0, Math.min(4, Math.round(rack)))];
}

export function feetToRim(rack: number): number {
  const s = rackSpot(rack);
  return Math.hypot(s.x - RIM.x, s.z - RIM.z);
}

// A rack's spot round the rim (angle from +z, distance).
const polarOf = (s: V3) => ({ a: Math.atan2(s.x - RIM.x, s.z - RIM.z), r: Math.hypot(s.x - RIM.x, s.z - RIM.z) });
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

// ── Jogging between racks: round the arc, behind the line ──

// Where the shooter is k (0..1, eased) of the way from one rack to the next.
export function jogAt(from: number, to: number, k: number): V3 {
  const a = polarOf(rackSpot(from));
  const b = polarOf(rackSpot(to));
  const e = smooth(k);
  return polar(a.a + (b.a - a.a) * e, a.r + (b.r - a.r) * e);
}

// How long the jog takes (ms): about 1.05 s to the next rack, 1.7 s from the
// right corner out to the deep spot. The world runs the shooter along it
// from moving.at; the screen can wait this long before the next ball.
export function jogMs(from: number, to: number): number {
  let len = 0;
  let p = jogAt(from, to, 0);
  for (let i = 1; i <= 24; i++) {
    const q = jogAt(from, to, i / 24);
    len += Math.hypot(q.x - p.x, q.z - p.z);
    p = q;
  }
  return Math.round(450 + 32 * len);
}

// ── The camera behind the shooter: over the right shoulder, facing the rim ──

export function shooterCam(at: V3): { pos: V3; look: V3 } {
  const fx = RIM.x - at.x;
  const fz = RIM.z - at.z;
  const n = Math.max(1e-6, Math.hypot(fx, fz));
  const f = { x: fx / n, z: fz / n };
  const right = { x: -f.z, z: f.x };
  return {
    pos: { x: at.x - f.x * 15 + right.x * 2.4, y: 9.5, z: at.z - f.z * 15 + right.z * 2.4 },
    look: { x: RIM.x - f.x * 1.5 + right.x * 0.6, y: 8.6, z: RIM.z - f.z * 1.5 + right.z * 0.6 },
  };
}

// ── The ball's way: each leg a straight line plus an arc (horse3d's Leg3) ──

// Money and deep balls fly this much slower.
export const SLOW = 1.7;

const onRim = (a: number): V3 => ({ x: RIM.x + Math.sin(a) * 0.74, y: RIM.y + 0.44, z: RIM.z + Math.cos(a) * 0.74 });

// The legs for a shot (in real time, not slowed), and when the make or miss
// is clear at the rim. seed only turns where the ball goes after that, never
// how long anything takes, so shotTiming holds for every ball.
export function shotPath(rack: number, how: Shot, seed = 0): { legs: Leg3[]; landAt: number } {
  const spot = rackSpot(rack);
  const front = Math.atan2(spot.x - RIM.x, spot.z - RIM.z);
  const u = { x: Math.sin(front), z: Math.cos(front) }; // from the rim toward the shooter
  const side = spot.x >= 0 ? 1 : -1;
  const ft = Math.hypot(spot.x - RIM.x, spot.z - RIM.z);
  const h = 5 + ft * 0.14;
  const wob = (((seed * 9301 + 49297) % 233280) / 233280 - 0.5) * 2; // -1..1
  const legs: Leg3[] = [];
  let at: V3 = { x: spot.x - u.x * 0.6, y: RELEASE, z: spot.z - u.z * 0.6 };
  let landAt = 0;
  let t = 0;
  const go = (to: V3, peak: number, ms?: number) => {
    const d = Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z);
    const m = ms ?? Math.round(380 + d * 13);
    legs.push({ a: at, b: to, peak, ms: m });
    t += m;
    at = to;
  };
  const roll = (sweep: number) => {
    const n = Math.max(6, Math.round(Math.abs(sweep) / 0.4));
    for (let i = 1; i <= n; i++) go(onRim(front + (sweep * i) / n), 0.05, 46 + i * 4);
  };
  // Through the net and away along the floor.
  const dropIn = () => {
    go({ x: RIM.x, y: RIM.y - 1.6, z: RIM.z }, 0, 240);
    const a = front + side * 0.5 + wob * 0.5;
    go({ x: RIM.x + Math.sin(a) * 2, y: 0.4, z: RIM.z + Math.cos(a) * 2 }, 1, 420);
    go({ x: RIM.x + Math.sin(a) * 5.5, y: 0.4, z: RIM.z + Math.cos(a) * 5.5 }, 0.8, 520);
  };
  // Off the rim and down to the floor, a bounce, away.
  const bounceOut = (a: number, far = 7) => {
    const p = { x: RIM.x + Math.sin(a) * far, y: 0.4, z: RIM.z + Math.cos(a) * far };
    go(p, 3, 650);
    go({ x: RIM.x + Math.sin(a) * (far + 4), y: 0.4, z: RIM.z + Math.cos(a) * (far + 4) }, 1.2, 560);
  };
  if (how === 'swish') {
    go({ x: RIM.x, y: RIM.y + 0.5, z: RIM.z }, h);
    landAt = t + 100;
    dropIn();
  } else if (how === 'roll') {
    go(onRim(front), h);
    roll(side * Math.PI * 1.3);
    landAt = t;
    dropIn();
  } else if (how === 'rimout') {
    go(onRim(front), h);
    roll(side * Math.PI * 0.95);
    landAt = t;
    bounceOut(front + side * Math.PI * 0.95 + side * 0.25 + wob * 0.2);
  } else if (how === 'short') {
    // Off the front of the rim, back toward the shooter.
    go({ x: RIM.x + u.x * 1.15, y: RIM.y + 0.12, z: RIM.z + u.z * 1.15 }, h * 0.93);
    landAt = t;
    bounceOut(front + wob * 0.35, 7.5);
  } else {
    // Long: from out front off the glass, then the back of the rim; from the
    // side off the back of the rim. Either way it pops out long.
    if (Math.abs(u.z) > 0.55) {
      go({ x: RIM.x - u.x * 0.6 + wob * 0.3, y: RIM.y + 1.9, z: 4.45 }, h * 1.02);
      landAt = t;
      go({ x: RIM.x - u.x * 0.75, y: RIM.y + 0.5, z: RIM.z - u.z * 0.75 }, 0.15, 200);
    } else {
      go({ x: RIM.x - u.x * 0.8, y: RIM.y + 0.5, z: RIM.z - u.z * 0.8 }, h);
      landAt = t;
    }
    go({ x: RIM.x + u.x * 2.2, y: RIM.y + 2.2, z: RIM.z + u.z * 2.2 + 0.4 }, 0.5, 360);
    bounceOut(front + side * 0.35 + wob * 0.3, 9);
  }
  return { legs, landAt };
}

// When the make or miss is clear at the rim (landAt: swish through the rim, a
// roll dropping in, a rim-out leaving the rim, short or long hitting the iron
// or the glass) and when the ball has finished (total), in ms from the shot;
// slow for money and deep balls (SLOW). The world draws the same path.
export function shotTiming(rack: number, how: Shot, slow: boolean): { landAt: number; total: number } {
  const { legs, landAt } = shotPath(rack, how);
  const k = slow ? SLOW : 1;
  const total = legs.reduce((a, l) => a + l.ms, 0);
  return { landAt: Math.round(landAt * k), total: Math.round(total * k) };
}

// Where the ball is ms after the shot (real time; slowed for money and deep).
export function shotBallAt(legs: Leg3[], ms: number, slow: boolean): V3 {
  return ballAt(legs, ms / (slow ? SLOW : 1));
}
