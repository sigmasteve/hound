// Ramp Roll in 3D (Steve, Dec 2026; mock-up
// claude.ai/artifact/VTRzGvYgVKAkmHqV7yyHZ3): the cabinet's measurements,
// the camera at the lane, reading a flick on the 3D lane, and where the ball
// is at each moment of a replay. Plain numbers, no three.js, so the screen
// can use them on every build; rampWorld.ts draws with the same ones.
//
// The scene is in lane units (a lane 1.5 wide and 8 long): the camera looks
// down +z, so screen right is -x. The lane rises gently to the hop at z = 8;
// past a gap the target board leans back at 55 degrees, its own u across
// (-1..1, + to the screen's right, as the server has it) and v up it (0..1).
// Every ring, pocket and landing is the server's (ramp_land): the 3D only
// plays back what it decided, and a ball the server bounced off a side wall
// ('wall': -1 or 1, 0345) is shown hitting that wall first.

import type { RampLanding } from '../../challenges/rampApi';
import { NOISE, rampAim, type AimOutcome } from './rampTarget';

export const LANE_W = 1.5;
export const LANE_LEN = 8;
export const SLOPE = 0.06;
export const Y0 = 0.82;
export const BALL_R = 0.13;
export const HOP_Z = LANE_LEN;
export const HOP_SPREAD_3D = 0.3; // the hop's half-width share an angle of 100 reaches, as the 2D lane
export const HW = 1.12; // the board's half width
export const BL = 2.6; // its length up the slope
export const WALL_U = 0.88; // where the ball's side meets the cabinet wall (ramp_land)
const A = (55 * Math.PI) / 180;

export type V3 = [number, number, number];
export const laneY = (z: number) => Y0 + z * SLOPE;
export const BX: V3 = [-1, 0, 0];
export const BY: V3 = [0, Math.sin(A), Math.cos(A)];
export const BN: V3 = [0, Math.cos(A), -Math.sin(A)];
export const B0: V3 = [0, laneY(HOP_Z) + 0.12, HOP_Z + 0.75];
export const boardPt = (u: number, v: number, lift = 0): V3 => [
  B0[0] + BX[0] * u * HW + BY[0] * v * BL + BN[0] * lift,
  B0[1] + BX[1] * u * HW + BY[1] * v * BL + BN[1] * lift,
  B0[2] + BX[2] * u * HW + BY[2] * v * BL + BN[2] * lift,
];
export const onLaneAt = (x: number, z: number): V3 => [x, laneY(z) + BALL_R, z];
export const READY: V3 = onLaneAt(0, 4.9);
// Where an angle crosses the hop (+x is the screen's left).
export const hopX = (angle: number) => -(angle / 100) * HOP_SPREAD_3D * LANE_W;

// ── The camera at the lane (rampWorld's resting camera) ──

// Up and closer (Dec 2026; Steve: "it's really hard to see"): your target is
// about half the view's width, not a quarter, and the ball waits a fifth of
// the way up from the bottom, clear of the controls.
export const FOV_3D = 36;
export const REST_POS: V3 = [0, 3.0, 0.5];
export const REST_LOOK: V3 = [0, 1.4, 9.4];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface Ramp3DProjector {
  // Screen (px in the view) to the lane's plane: x across, z along; null above the horizon.
  toLane(sx: number, sy: number): { x: number; z: number } | null;
  toScreen(p: V3): { x: number; y: number } | null;
}

// three.js's lookAt and PerspectiveCamera by hand, for the camera at rest.
export function ramp3DProjector(w: number, h: number): Ramp3DProjector {
  const zA = norm(sub(REST_POS, REST_LOOK));
  const xA = norm(cross([0, 1, 0], zA));
  const yA = cross(zA, xA);
  const t = Math.tan((FOV_3D * Math.PI) / 360);
  const aspect = w / h;
  const n = norm([0, 1, -SLOPE]);
  return {
    toLane(sx, sy) {
      const cx = ((sx / w) * 2 - 1) * t * aspect;
      const cy = (1 - (sy / h) * 2) * t;
      const d: V3 = [xA[0] * cx + yA[0] * cy - zA[0], xA[1] * cx + yA[1] * cy - zA[1], xA[2] * cx + yA[2] * cy - zA[2]];
      const den = dot(d, n);
      if (den >= -1e-6) return null;
      const k = dot(sub([0, Y0, 0], REST_POS), n) / den;
      if (k <= 0) return null;
      return { x: REST_POS[0] + d[0] * k, z: REST_POS[2] + d[2] * k };
    },
    toScreen(p) {
      const r = sub(p, REST_POS);
      const cz = -dot(r, zA);
      if (cz <= 0.05) return null;
      return { x: ((dot(r, xA) / cz / (t * aspect) + 1) / 2) * w, y: ((1 - dot(r, yA) / cz / t) / 2) * h };
    },
  };
}

// A flick on the 3D lane: where its line crosses the hop is the angle
// (the same angle the 2D lane reads), and the speed is the flick's own.
export function flick3DAngle(points: { x: number; y: number }[], view: Ramp3DProjector): number | null {
  if (points.length < 2) return null;
  const a = view.toLane(points[0].x, points[0].y);
  if (!a) return null;
  for (let i = points.length - 1; i > 0; i--) {
    const b = view.toLane(points[i].x, points[i].y);
    if (!b || b.z > 40) continue;
    if (b.z - a.z < 0.25) return null;
    const x = a.x + ((b.x - a.x) / (b.z - a.z)) * (HOP_Z - a.z);
    return Math.round(Math.max(-100, Math.min(100, (-x / LANE_W / HOP_SPREAD_3D) * 100)));
  }
  return null;
}

// The guide while you drag: up the lane to the hop, then up the column of
// the target it lands in, as screen points.
export function guide3D(angle: number, view: Ramp3DProjector): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const xh = hopX(angle);
  for (let i = 0; i <= 20; i++) {
    const f = i / 20;
    const z = READY[2] + (HOP_Z - READY[2]) * f;
    const p = view.toScreen([READY[0] + (xh - READY[0]) * f, laneY(z) + 0.02, z]);
    if (p) out.push(p);
  }
  const u = Math.max(-WALL_U, Math.min(WALL_U, (angle / 100) * 1.05));
  for (let i = 0; i <= 12; i++) {
    const p = view.toScreen(boardPt(u, 0.06 + (0.9 * i) / 12, 0.05));
    if (p) out.push(p);
  }
  return out;
}

// The live landing marker (Dec 2026): the flick so far, up the lane, over
// the hop and onto the board where it lands (rampAim: the server's rule
// before its wobble), with the wobble's ellipse round that spot. A flick
// too soft to reach the hop stops on the lane.
export interface Aim3D {
  path: { x: number; y: number }[];
  at: { x: number; y: number };
  rx: number;
  ry: number;
  ring: number;
  outcome: AimOutcome;
}
export function aim3D(angle: number, speed: number, big: boolean, view: Ramp3DProjector): Aim3D | null {
  const a = rampAim(angle, speed, big);
  const path: { x: number; y: number }[] = [];
  const xh = hopX(angle);
  if (a.outcome === 'short') {
    const zEnd = READY[2] + (HOP_Z - READY[2]) * Math.max(0.15, Math.min(0.85, speed / 22));
    for (let i = 0; i <= 12; i++) {
      const z = READY[2] + (zEnd - READY[2]) * (i / 12);
      const p = view.toScreen([READY[0] + (xh - READY[0]) * ((z - READY[2]) / (HOP_Z - READY[2])), laneY(z) + 0.02, z]);
      if (p) path.push(p);
    }
    const at = path[path.length - 1];
    return at ? { path, at, rx: 14, ry: 8, ring: 0, outcome: 'short' } : null;
  }
  for (let i = 0; i <= 12; i++) {
    const f = i / 12;
    const z = READY[2] + (HOP_Z - READY[2]) * f;
    const p = view.toScreen([READY[0] + (xh - READY[0]) * f, laneY(z) + 0.02, z]);
    if (p) path.push(p);
  }
  const hop: V3 = [xh, laneY(HOP_Z) + 0.15, HOP_Z];
  const land = boardPt(Math.max(-1, Math.min(1, a.u)), Math.max(0, Math.min(1, a.v)), 0.05);
  for (let i = 1; i <= 10; i++) {
    const k = i / 10;
    const lift = Math.sin(Math.PI * k) * 0.45;
    const p = view.toScreen([hop[0] + (land[0] - hop[0]) * k, hop[1] + (land[1] - hop[1]) * k + lift, hop[2] + (land[2] - hop[2]) * k]);
    if (p) path.push(p);
  }
  const at = view.toScreen(land);
  if (!at) return null;
  const w = big ? 0.75 : 1;
  const pu = view.toScreen(boardPt(Math.max(-1, Math.min(1, a.u)) + NOISE.u * w, Math.max(0, Math.min(1, a.v)), 0.05));
  const pv = view.toScreen(boardPt(Math.max(-1, Math.min(1, a.u)), Math.max(0, Math.min(1, a.v)) + NOISE.v * w, 0.05));
  const rx = pu ? Math.max(10, Math.hypot(pu.x - at.x, pu.y - at.y)) : 16;
  const ry = pv ? Math.max(6, Math.hypot(pv.x - at.x, pv.y - at.y)) : 10;
  return { path, at, rx, ry, ring: a.ring, outcome: a.outcome };
}

// ── The replay ──

export interface Roll3D {
  landing: RampLanding;
  ring: number;
}

const SETTLE = 800;
const SHORT = 1500;
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const firstOf = (l: RampLanding) => ({
  u: l.wall ? l.wall * WALL_U : l.u,
  v: l.outcome === 'over' ? 1.03 : l.outcome === 'bounce' ? Math.min(1, l.v + 0.25) : l.v,
});

// From the start at the flick's speed, over the hop at that speed, onto the
// board (Steve: "flow with the speed").
export function ramp3DTimes(r: Roll3D, angle: number, speed: number) {
  if (r.landing.outcome === 'short') return { up: SHORT, fly: 0, settle: 0, total: SHORT };
  const vel = 5 + speed * 0.1;
  const xh = hopX(angle);
  // The run up the lane is shorter since the ball waits nearer the hop: a
  // little slower over it, so it still reads as a roll.
  const up = (Math.hypot(xh - READY[0], HOP_Z - READY[2]) / (vel * 0.55)) * 1000;
  const f = firstOf(r.landing);
  const fly = Math.max(420, (dist([xh, laneY(HOP_Z), HOP_Z], boardPt(f.u, f.v)) / (vel * 0.8)) * 1000);
  return { up, fly, settle: SETTLE, total: up + fly + SETTLE };
}

export interface Ball3D {
  p: V3;
  stage: 'up' | 'fly' | 'settle' | 'done';
  // Lane units a second, for the spin.
  vel: number;
  // Into the wall just now (the strip flashes).
  wallHit: boolean;
}

export function ball3DAt(r: Roll3D, angle: number, speed: number, ms: number): Ball3D {
  const L = r.landing;
  const vel = 5 + speed * 0.1;
  const xh = hopX(angle);
  if (L.outcome === 'short') {
    // Up the lane, not over the hop, and back.
    const k = Math.min(1, ms / SHORT);
    const top = READY[2] + (HOP_Z * 0.75 - READY[2]) * Math.max(0.2, speed / 22);
    const z = k < 0.55 ? READY[2] + (top - READY[2]) * Math.sin(((k / 0.55) * Math.PI) / 2) : top - (top - READY[2]) * ((k - 0.55) / 0.45) ** 1.5;
    return { p: onLaneAt(READY[0] + (xh - READY[0]) * Math.min(1, k * 1.3) * 0.5, z), stage: k >= 1 ? 'done' : 'up', vel: vel * 0.5, wallHit: false };
  }
  const t = ramp3DTimes(r, angle, speed);
  if (ms < t.up) {
    // Off the hand quickly, then steady: no slow crawl.
    const k = ms / t.up;
    const e = k < 0.12 ? (k * k) / 0.24 : k - 0.06 + (0.06 * (k - 0.12)) / 0.88;
    return { p: onLaneAt(READY[0] + (xh - READY[0]) * e, READY[2] + (HOP_Z - READY[2]) * e), stage: 'up', vel, wallHit: false };
  }
  const f = firstOf(L);
  const hop: V3 = [xh, laneY(HOP_Z) + 0.2 + BALL_R, HOP_Z];
  const hit = boardPt(f.u, f.v, BALL_R);
  if (ms < t.up + t.fly) {
    const k = (ms - t.up) / t.fly;
    const arc = Math.sin(Math.PI * k) * (0.35 + vel * 0.035);
    return { p: [hop[0] + (hit[0] - hop[0]) * k, hop[1] + (hit[1] - hop[1]) * k + arc, hop[2] + (hit[2] - hop[2]) * k], stage: 'fly', vel, wallHit: false };
  }
  const k = Math.min(1, (ms - t.up - t.fly) / t.settle);
  // Off the wall: back across to where the server says it ends up, with a little hop.
  const kb = Math.min(1, k * 2.2);
  const uNow = f.u + (L.u - f.u) * kb;
  const bounce = L.wall ? Math.sin(Math.PI * kb) * 0.22 : 0;
  const stage = k >= 1 ? 'done' : 'settle';
  if (r.ring === 0) {
    // Off the rings: it rolls down the board and away.
    const v = f.v - k * 0.9;
    return { p: boardPt(uNow, Math.max(-0.1, v), BALL_R + bounce), stage, vel, wallHit: !!L.wall && kb < 0.15 };
  }
  const v = f.v + (L.v - f.v) * Math.min(1, k * 2);
  // Into the ring: it drops below the board.
  return { p: boardPt(uNow, v, BALL_R + bounce - Math.max(0, k - 0.45) * 0.5), stage, vel, wallHit: !!L.wall && kb < 0.15 };
}

// The camera: at rest at the lane, riding behind the ball, then in on the
// target as it flies.
export function camera3D(ball: Ball3D | null, landingU: number, holding: boolean): { pos: V3; look: V3; rate: number } {
  if (ball && (ball.stage === 'fly' || ball.stage === 'settle' || ball.stage === 'done') && ball.p[2] > HOP_Z - 2) {
    return { pos: [0, 2.6, 4.2], look: boardPt(landingU * 0.2, 0.6), rate: 5 };
  }
  if (ball && ball.stage === 'up' && !holding) {
    const b = ball.p;
    if (b[2] > HOP_Z * 0.72) return { pos: [0, 2.6, 4.2], look: boardPt(landingU * 0.2, 0.6), rate: 6 };
    return { pos: [b[0] * 0.6 - 0.2, b[1] + 1.05, b[2] - 2.3], look: [b[0] * 0.3, 1.55, b[2] + 8], rate: 6 };
  }
  return { pos: REST_POS, look: REST_LOOK, rate: 3 };
}
