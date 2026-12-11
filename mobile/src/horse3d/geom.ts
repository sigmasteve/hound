import { BASKET_V, BENCH, isOutside, overChair, type HorseCall, type HorseSpot } from '../challenges/horseLive';

// H-O-R-S-E in 3D (Steve, Dec 2026: "Now do H-O-R-S-E in 3D"): the court's
// numbers that the screen needs without loading three (the world,
// horseWorld.ts, uses them too, so a tap, a ring and the ball agree). Feet:
// x across (u × 25, + the right sideline), z out from the baseline (v × 47),
// y up; the rim 10 ft up over BASKET_V. The overview camera (aiming) looks
// down the half court at the basket from above half court, like the 2D court;
// the screen turns a tap into a spot on the floor through it (unprojectFloor).
// The parking lot and the rooftop are a street scene of their own, far off
// to the side (EXT): the gym's wall with its lit window, the HOUND billboard.

export type V3 = { x: number; y: number; z: number };

export const HALF_W = 25;
export const LEN = 47;
export const RIM: V3 = { x: 0, y: 10, z: BASKET_V * LEN };
export const BOARD_Z = 4;
// The scoreboard hangs over the baseline, behind and above the backboard.
export const SCOREBOARD: V3 = { x: 0, y: 21, z: 1 };
// Where the ball leaves the shooter's hands.
export const RELEASE = 7.2;

// The street scene for the parking lot and the rooftop: the gym's wall faces
// +z at EXT.z, the lit window in it, a hoop just inside.
export const EXT: V3 = { x: 2000, y: 0, z: 0 };
export const WINDOW: V3 = { x: EXT.x, y: 16, z: EXT.z };
export const RIM_IN: V3 = { x: EXT.x, y: 13.5, z: EXT.z - 5 };
export const BILLBOARD: V3 = { x: EXT.x - 22, y: 27, z: EXT.z + 62 };
// The same window seen from inside the gym: high on the far wall over half
// court, so a make from outside comes in through it and drops into the real
// rim (Steve, Dec 2026: "follow the ball in a cinematic way from outside
// into the gym").
export const IN_WIN: V3 = { x: 0, y: 30, z: 73 };

const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V3, b: V3): V3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: V3): V3 => mul(a, 1 / Math.max(1e-9, Math.hypot(a.x, a.y, a.z)));
const dist = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const lerp3 = (a: V3, b: V3, k: number): V3 => add(a, mul(sub(b, a), k));

// Where a spot stands (its feet).
export function spot3D(s: HorseSpot): V3 {
  switch (s.kind) {
    case 'floor':
      return { x: s.u * HALF_W, y: 0, z: s.v * LEN };
    case 'bench':
      return { x: BENCH.u * HALF_W, y: 1.5, z: BENCH.v * LEN };
    case 'stands':
      return { x: -18, y: 22, z: -36 };
    case 'rafters':
      return { x: 14, y: 40, z: 48 };
    case 'lot':
      return { x: EXT.x - 6, y: 0, z: EXT.z + 118 };
    case 'roof':
      return { x: EXT.x + 30, y: 42, z: EXT.z + 158 };
  }
}

// ── The overview camera (aiming) and its projector ──

export const OVERVIEW = { pos: { x: 0, y: 27, z: 57 } as V3, look: { x: 0, y: 4, z: 13 } as V3 };

// The vertical field of view for a view w / h wide: wide enough across for
// the court, on a tall phone too.
export function fovFor(aspect: number): number {
  const v = (2 * Math.atan(Math.tan((58 * Math.PI) / 360) / Math.max(0.3, aspect)) * 180) / Math.PI;
  return Math.max(42, Math.min(82, v));
}

function basis(pos: V3, look: V3) {
  const f = norm(sub(look, pos));
  const r = norm(cross(f, { x: 0, y: 1, z: 0 }));
  const u = cross(r, f);
  return { f, r, u };
}

// A point to the screen through the overview camera (null behind it).
export function projectOverview(p: V3, w: number, h: number): { x: number; y: number } | null {
  const { f, r, u } = basis(OVERVIEW.pos, OVERVIEW.look);
  const d = sub(p, OVERVIEW.pos);
  const z = dot(d, f);
  if (z <= 0.1) return null;
  const t = Math.tan((fovFor(w / h) * Math.PI) / 360);
  const aspect = w / h;
  const x = dot(d, r) / (z * t * aspect);
  const y = dot(d, u) / (z * t);
  return { x: ((x + 1) / 2) * w, y: ((1 - y) / 2) * h };
}

// A tap on the screen to the floor (u across, v from the baseline), or null
// above the horizon.
export function unprojectFloor(sx: number, sy: number, w: number, h: number): { u: number; v: number } | null {
  const { f, r, u } = basis(OVERVIEW.pos, OVERVIEW.look);
  const t = Math.tan((fovFor(w / h) * Math.PI) / 360);
  const nx = ((sx / w) * 2 - 1) * t * (w / h);
  const ny = (1 - (sy / h) * 2) * t;
  const dir = norm(add(f, add(mul(r, nx), mul(u, ny))));
  if (dir.y >= -1e-4) return null;
  const k = -OVERVIEW.pos.y / dir.y;
  const p = add(OVERVIEW.pos, mul(dir, k));
  return { u: p.x / HALF_W, v: p.z / LEN };
}

// The camera for the shot itself: behind the shooter, looking at the rim
// (or the gym's window from outside).
export function shotCam(s: HorseSpot): { pos: V3; look: V3 } {
  const at = spot3D(s);
  const goal = isOutside(s) ? WINDOW : RIM;
  const flat = norm({ x: at.x - goal.x, y: 0, z: at.z - goal.z });
  if (isOutside(s)) {
    // Over the shooter's right shoulder (Steve, Dec 2026, screenshots of the
    // lot: the shooter stood in the middle of the picture, over the window).
    const right = { x: flat.z, y: 0, z: -flat.x };
    const pos = { x: at.x + flat.x * 15 + right.x * 4.5, y: at.y + 9.5, z: at.z + flat.z * 15 + right.z * 4.5 };
    return { pos, look: { x: goal.x + right.x * 1.5, y: goal.y - 2, z: goal.z } };
  }
  if (s.kind === 'rafters') {
    // Close over the right shoulder, looking down past the catwalk to the rim
    // (Steve's screenshot: from 14 ft back the catwalk filled the picture).
    const right = { x: flat.z, y: 0, z: -flat.x };
    const pos = { x: at.x + flat.x * 5 + right.x * 2.4, y: at.y + 9.5, z: at.z + flat.z * 5 + right.z * 2.4 };
    return { pos, look: { x: goal.x, y: goal.y - 1, z: goal.z } };
  }
  // From the stands, higher and closer, over the fans' heads.
  const back = s.kind === 'stands' ? 9 : 15;
  const pos = { x: at.x + flat.x * back, y: at.y + (s.kind === 'stands' ? 11 : 8), z: at.z + flat.z * back };
  return { pos, look: { x: goal.x, y: goal.y - 1, z: goal.z } };
}

// ── The ball's way to the rim: through each call in order, then in or off ──

export type Leg3 = { a: V3; b: V3; peak: number; ms: number };

export function ballOnLeg(l: Leg3, k: number): V3 {
  const p = lerp3(l.a, l.b, k);
  p.y += 4 * l.peak * k * (1 - k);
  return p;
}

// The legs' total and when the ball gets there (everything but the last leg).
export function legsTiming(legs: Leg3[]): { total: number; landAt: number } {
  const total = legs.reduce((a, l) => a + l.ms, 0);
  return { total, landAt: total - (legs.length ? legs[legs.length - 1].ms : 0) };
}

export function ballAt(legs: Leg3[], t: number): V3 {
  let t0 = 0;
  for (const l of legs) {
    if (t <= t0 + l.ms) return ballOnLeg(l, Math.max(0, (t - t0) / l.ms));
    t0 += l.ms;
  }
  const last = legs[legs.length - 1];
  return last ? { ...last.b } : { ...RIM };
}

// How a make or a miss meets the rim (Steve, Dec 2026: "a better way of the
// ball going around the rim"): a swish drops clean; a make that isn't one
// rolls round the rim and falls in; a miss inside the green ("Rims out")
// rolls round and spins out. Only the picture: the server called it.
export type RimWay = 'swish' | 'roll' | 'rimout' | null;

export function legs3D(
  s: HorseSpot,
  calls: HorseCall[],
  made: boolean,
  timing: number,
  obstacle: { u: number; v: number } | null,
  chairCalled?: boolean,
  rim: RimWay = null,
): Leg3[] {
  const out: Leg3[] = [];
  const has = (c: HorseCall) => calls.includes(c);
  const feet = spot3D(s);
  let at: V3 = { x: feet.x + (has('back') ? -0.6 : 0.4), y: feet.y + (has('back') ? 4 : RELEASE), z: feet.z };
  const go = (to: V3, peak: number, ms?: number) => {
    const d = dist(at, to);
    out.push({ a: at, b: to, peak, ms: ms ?? Math.max(260, Math.min(1300, 240 + d * 13)) });
    at = to;
  };
  const dir = (side: number) => (side >= 0 ? 1 : -1);
  // Round the rim: from the side the ball comes in on, a step at a time.
  const onRim = (a: number): V3 => ({ x: RIM.x + Math.sin(a) * 0.74, y: RIM.y + 0.44, z: RIM.z + Math.cos(a) * 0.74 });
  const roll = (front: number, sweep: number) => {
    const n = Math.max(6, Math.round(Math.abs(sweep) / 0.4));
    for (let i = 1; i <= n; i++) go(onRim(front + (sweep * i) / n), 0.05, 46 + i * 4);
  };
  if (isOutside(s)) {
    if (has('billboard')) go({ x: BILLBOARD.x + 2, y: BILLBOARD.y, z: BILLBOARD.z + 0.6 }, 18);
    if (made) {
      go({ ...WINDOW }, has('billboard') ? 6 : 34);
      // Through the window and into the gym: the same ball, high on the far
      // wall, in slow motion down to the rim.
      at = { ...IN_WIN };
      const front = Math.atan2(IN_WIN.x - RIM.x, IN_WIN.z - RIM.z);
      if (rim === 'roll') {
        go(onRim(front), 7, 1900);
        roll(front, Math.PI * 1.3);
        go({ x: RIM.x, y: RIM.y - 1.6, z: RIM.z }, 0, 260);
      } else {
        go({ x: RIM.x, y: RIM.y + 0.5, z: RIM.z }, 7, 1900);
        go({ x: RIM.x, y: RIM.y - 1.6, z: RIM.z }, 0, 240);
      }
      go({ x: 1.2, y: 0.4, z: RIM.z + 2 }, 1, 420);
    } else {
      const miss = { x: WINDOW.x + (timing < 0 ? -7 : 7), y: WINDOW.y + (timing < 0 ? -5 : 4), z: WINDOW.z + 0.5 };
      go(miss, has('billboard') ? 6 : 34);
      go({ x: miss.x + (timing < 0 ? -3 : 3), y: 0.4, z: miss.z + 9 }, 3, 700);
    }
    return out;
  }
  const side = s.kind === 'stands' ? -1 : feet.x < -1 ? -1 : 1;
  const ft = Math.min(60, dist({ ...feet, y: 0 }, { ...RIM, y: 0 }));
  const chair = chairCalled ?? overChair(s, obstacle);
  const h = (s.kind === 'rafters' ? 4 : 5 + ft * 0.14) + (chair ? 4 : 0);
  if (has('floor')) go({ x: feet.x / 2, y: 0.4, z: (feet.z + RIM.z) / 2 + 1 }, 4);
  if (has('board')) go({ x: SCOREBOARD.x, y: SCOREBOARD.y - 2, z: SCOREBOARD.z + 1.4 }, has('floor') ? 6 : h * 0.8);
  if (has('glass')) go({ x: side * 1.6, y: 12, z: BOARD_Z + 0.4 }, has('board') ? 0.5 : h * 0.7);
  const lastPeak = has('glass') ? 0.6 : has('board') ? 0 : h;
  const front = Math.atan2(feet.x - RIM.x, feet.z - RIM.z);
  const d = dir(side);
  if (made && rim === 'roll') {
    go(onRim(front), lastPeak);
    roll(front, d * Math.PI * 1.3);
    go({ x: RIM.x, y: RIM.y - 1.6, z: RIM.z }, 0, 260);
    go({ x: side * 1.2, y: 0.4, z: RIM.z + 2 }, 1, 420);
    return out;
  }
  if (!made && rim === 'rimout') {
    go(onRim(front), lastPeak);
    roll(front, d * Math.PI * 0.95);
    const a = front + d * Math.PI * 0.95;
    go({ x: RIM.x + Math.sin(a) * 7, y: 0.4, z: RIM.z + Math.cos(a) * 7 }, 3, 650);
    return out;
  }
  if (made) {
    go({ x: RIM.x, y: RIM.y + 0.5, z: RIM.z }, lastPeak);
    go({ x: RIM.x, y: RIM.y - 1.6, z: RIM.z }, 0, 240);
    go({ x: side * 1.2, y: 0.4, z: RIM.z + 2 }, 1, 420);
  } else if (timing < 0 && !has('board')) {
    // Short: off the front of the rim.
    go({ x: -side * 0.3, y: RIM.y + 0.2, z: RIM.z + 0.75 }, lastPeak * 0.92);
    go({ x: -side * 3, y: 0.4, z: RIM.z + 6 }, 2.5, 600);
  } else {
    // Long, or rimmed out.
    go({ x: side * 0.8, y: RIM.y + 0.3, z: RIM.z - 0.5 }, lastPeak);
    go({ x: side * 8, y: 0.4, z: RIM.z + 4 }, 4, 700);
  }
  return out;
}

// ── From outside: the camera's flight with the ball ──

// When the ball goes in through the window (the end of the leg that reaches
// it), or null: a miss from outside never gets there.
export function windowAt(legs: Leg3[]): number | null {
  let t = 0;
  for (const l of legs) {
    t += l.ms;
    if (dist(l.b, WINDOW) < 0.01) return t;
  }
  return null;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

// The camera for a shot from the lot or the roof, t ms into the flight: it
// leaves the shooter's shoulder and chases the ball across the street, closing
// in until the lit window fills the picture (flash 0..1, the light), then it's
// inside, just under the window, riding down behind the ball and easing round
// to the side as it drops into the rim. A miss is chased to the wall and
// watched off the brick. roll is a slight bank, in radians.
export function outsideCam(s: HorseSpot, legs: Leg3[], t: number): { pos: V3; look: V3; roll: number; flash: number } {
  const sc = shotCam(s);
  const cut = windowAt(legs);
  const { landAt } = legsTiming(legs);
  const T1 = cut ?? landAt;
  const chase = (tt: number) => {
    const ball = ballAt(legs, Math.min(tt, T1));
    const k = clamp01(tt / T1);
    // A make: from behind the ball, toward the window. A miss lands off to
    // the side of it, so the camera keeps the shooter's line to the wall.
    const from = cut != null ? ball : sc.pos;
    const back = norm({ x: from.x - WINDOW.x, y: (from.y - WINDOW.y) * 0.3, z: from.z - WINDOW.z });
    // A make closes right in on the window; a miss stops 50 ft out (Steve's
    // screenshots: at 22 ft the picture was all brick), a touch to the side.
    const d = cut != null ? 16 + (3.2 - 16) * Math.pow(k, 1.6) : 70 + (50 - 70) * k;
    const side = cut != null ? { x: 0, y: 0, z: 0 } : mul({ x: back.z, y: 0, z: -back.x }, 6 * k);
    return { ball, k, pos: add(add(add(ball, mul(back, d)), side), { x: 0, y: cut != null ? 1.2 + 2.8 * (1 - k) : 6, z: 0 }) };
  };
  if (cut == null || t < cut) {
    const c = chase(t);
    const e = smooth(t / (T1 * 0.35));
    const ball = ballAt(legs, t);
    const pos = lerp3(sc.pos, c.pos, e);
    const look = lerp3(sc.look, cut != null ? lerp3(ball, WINDOW, 0.3 + 0.5 * c.k) : ball, e);
    const flash = cut != null ? clamp01((t - (cut - 220)) / 220) : 0;
    return { pos, look, roll: Math.sin(Math.PI * c.k) * 0.07 * e, flash };
  }
  // Inside: just under the window behind the ball, then round to the side.
  const t2 = t - cut;
  const L = Math.max(1, landAt - cut);
  const k = clamp01(t2 / L);
  const ball = ballAt(legs, t);
  const ride = { x: ball.x * 0.5 + 2, y: Math.min(46, ball.y + 3.5), z: Math.min(71.5, ball.z + 8) };
  const side = { x: 8, y: 7.5, z: RIM.z + 11 };
  const e = smooth((k - 0.4) / 0.6);
  const pos = lerp3(ride, side, e);
  const held = t2 > L ? { x: RIM.x, y: RIM.y - 0.5, z: RIM.z } : ball;
  const look = lerp3(held, { x: RIM.x, y: RIM.y - 0.3, z: RIM.z }, e * 0.6);
  return { pos, look, roll: -0.05 * (1 - e), flash: clamp01(1 - t2 / 450) };
}
