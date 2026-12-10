import { perspective, project, unproject, type Perspective } from '../components/perspective';
import type { ClubRange, RangeClub, RangeFlight, RangeTarget } from './rangeApi';

// Hound Range's geometry, shared by the 2D range (RangeArt, through
// perspective.ts and project()) and the 3D one (rangeWorld.ts, the same
// resting camera here so a drag is read where the world draws it). Yards:
// d down the range from the tee, x across (+ right). The server flies every
// ball; this only plays the flight back.

// Each target's colour, by its yards (the sponsor's target takes theirs).
export const TARGET_COLORS: Record<number, string> = {
  25: '#ef5a5a',
  50: '#f5b62e',
  75: '#4cb860',
  100: '#3f8ee8',
  125: '#f08a24',
  150: '#8b6fd6',
  200: '#e4558f',
};

export const FAR_YD = 235;
export const HALF_W_YD = 38;

// ── The ball's flight, for both views ──

// How long the replay runs: up and down, then the roll.
// The swing comes first (the golfer's backswing and downswing, as in Golf
// 3D): the ball leaves the tee SWING_LEAD ms in.
export const SWING_LEAD = 250;

export function flightTimes(f: Pick<RangeFlight, 'carry' | 'd'>): { lead: number; air: number; roll: number; total: number } {
  const air = 1100 + f.carry * 9;
  const roll = Math.min(900, 250 + (f.d - f.carry) * 40);
  return { lead: SWING_LEAD, air, roll, total: SWING_LEAD + air + roll };
}

// Where the ball is at ms into the replay: yards down and across, and how
// high (yards).
export function flightAt(f: RangeFlight, ms: number, startH = 0): { d: number; x: number; h: number; landed: boolean; done: boolean } {
  const t = flightTimes(f);
  if (ms < t.lead) return { d: 0, x: 0, h: startH, landed: false, done: false };
  ms -= t.lead;
  if (ms < t.air) {
    const k = ms / t.air;
    // A little faster off the club than it comes down.
    const kk = k * (1.25 - 0.25 * k);
    const apexYd = f.apex / 3;
    return { d: f.carry * kk, x: f.side * kk * kk, h: startH * (1 - k) + 4 * apexYd * k * (1 - k), landed: false, done: false };
  }
  const k = Math.min(1, (ms - t.air) / t.roll);
  const e = 1 - (1 - k) * (1 - k);
  return { d: f.carry + (f.d - f.carry) * e, x: f.side + (f.x - f.side) * e, h: 0, landed: true, done: k >= 1 };
}

// ── Aiming ──

export function clubFor(clubs: ClubRange[], id: RangeClub): ClubRange {
  return clubs.find((c) => c.id === id) ?? { id, lo: 25, hi: 75, apex: 70 };
}

// An aim spot inside the club's yards; the angle the server takes.
export function clampAim(club: ClubRange, d: number, x: number): { d: number; x: number; aim: number } {
  const yd = Math.max(club.lo, Math.min(club.hi, d));
  const ang = Math.max(-25, Math.min(25, (Math.atan2(x, Math.max(1, d)) * 180) / Math.PI));
  const xx = Math.tan((ang * Math.PI) / 180) * yd;
  return { d: yd, x: xx, aim: Math.round(ang * 100) / 100 };
}

// The target nearest the middle of a club's yards: where the aim starts.
export function startAim(club: ClubRange, targets: RangeTarget[], prefer?: number | null): { d: number; x: number; aim: number } {
  const inside = targets.filter((t) => t.yd >= club.lo && t.yd <= club.hi);
  const pick =
    (prefer != null ? inside.find((t) => t.yd === prefer) : null) ??
    inside.sort((a, b) => Math.abs(a.yd - (club.lo + club.hi) / 2) - Math.abs(b.yd - (club.lo + club.hi) / 2))[0];
  return pick ? clampAim(club, pick.yd, pick.x) : clampAim(club, (club.lo + club.hi) / 2, 0);
}

// ── 2D: the range on the ground, through project() ──

export function rangeView(w: number, h: number): Perspective {
  return perspective(w, h, { stand: h * 0.13, near: h * 0.02, gap: h * 0.015, botW: w * 1.5, a: 0.1, b: 0.25 });
}

// Yards to the ground's shares (y 0 is the far end, 1 the tee).
export const toGround = (d: number, x: number): [number, number] => [0.5 + x / (HALF_W_YD * 2), 1 - d / FAR_YD];

export function P(v: Perspective, d: number, x: number) {
  const [gx, gy] = toGround(d, x);
  return project(v, gx, gy);
}

// A point in the air: the ground point lifted by h yards, at that depth's size.
export function Pair(v: Perspective, d: number, x: number, hYd: number) {
  const p = P(v, d, x);
  return { x: p.x, y: p.y - (hYd / (HALF_W_YD * 2)) * v.botW * p.s * 0.9, s: p.s };
}

// Screen to yards on the ground (null above the far end).
export function unP(v: Perspective, sx: number, sy: number): { d: number; x: number } | null {
  const g = unproject(v, sx, sy);
  if (!g) return null;
  return { d: (1 - g.y) * FAR_YD, x: (g.x - 0.5) * HALF_W_YD * 2 };
}

// ── 3D: the resting camera (rangeWorld.ts uses these) ──
//
// World units are yards: z down the range, y up, and x LEFT (a camera
// looking down +z has screen-right at -x), so a yard right is -x.

export type V3 = [number, number, number];
export const FOV_3D = 50;
// Up behind the bay, so you see down into the targets' bowls.
export const REST_POS: V3 = [0, 5.6, -11];
export const REST_LOOK: V3 = [0, 0, 46];

// Where you hit from in 3D (Steve, Dec 2026: "an option of shooting from
// the ground level or an elevated level"): the ground floor, or the upper
// deck DECK_Y yards up. Only the picture: the server's ball is the same.
export type RangeLevel = 'ground' | 'deck';
export const DECK_Y = 7;
export function restPose(level: RangeLevel): { pos: V3; look: V3 } {
  return level === 'deck' ? { pos: [0, DECK_Y + 5.2, -10], look: [0, 0, 62] } : { pos: REST_POS, look: REST_LOOK };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface Cam3D {
  pos: V3;
  f: V3;
  r: V3;
  u: V3;
  tan: number;
  aspect: number;
  w: number;
  h: number;
}

export function restCam(w: number, h: number, level: RangeLevel = 'ground'): Cam3D {
  const { pos, look } = restPose(level);
  const f = norm(sub(look, pos));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  return { pos, f, r, u, tan: Math.tan(((FOV_3D / 2) * Math.PI) / 180), aspect: w / h, w, h };
}

// Yards (d down, x right, h up) to the screen.
export function project3D(c: Cam3D, d: number, x: number, hYd = 0): { x: number; y: number } | null {
  const v = sub([-x, hYd, d], c.pos);
  const z = dot(v, c.f);
  if (z < 0.1) return null;
  const nx = dot(v, c.r) / (z * c.tan * c.aspect);
  const ny = dot(v, c.u) / (z * c.tan);
  return { x: ((nx + 1) / 2) * c.w, y: ((1 - ny) / 2) * c.h };
}

// The screen to yards on the ground (null above the horizon).
export function unproject3D(c: Cam3D, sx: number, sy: number): { d: number; x: number } | null {
  const nx = (sx / c.w) * 2 - 1;
  const ny = 1 - (sy / c.h) * 2;
  const dir: V3 = [
    c.f[0] + c.r[0] * nx * c.tan * c.aspect + c.u[0] * ny * c.tan,
    c.f[1] + c.r[1] * nx * c.tan * c.aspect + c.u[1] * ny * c.tan,
    c.f[2] + c.r[2] * nx * c.tan * c.aspect + c.u[2] * ny * c.tan,
  ];
  if (dir[1] >= -1e-4) return null;
  const t = -c.pos[1] / dir[1];
  const gx = c.pos[0] + dir[0] * t;
  const gz = c.pos[2] + dir[2] * t;
  if (gz > FAR_YD + 40) return null;
  return { d: gz, x: -gx };
}
