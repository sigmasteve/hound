// The field goal as a play (Steve, Nov 2026: the kick video). Drawing only:
// the server still decides every kick. On the snap the long snapper fires
// the ball back to the holder, who spots it on the tee; the lines meet and
// the rushers push in, two coming off the edges. On the kick the kicker
// steps into it, then the ball flies; the officials under the posts raise
// both arms for good or wave it off. Points are field yards and shares
// across (see FootballArt's at()); times in seconds after the snap.

export interface Spot {
  yard: number;
  x: number;
}

export const SNAP_S = 0.4; // the snap, center to holder
const SET_S = 0.55; // spotted on the tee
export const APPROACH_S = 0.3; // the kicker's steps into the ball
const LOS = 7; // the line is 7 yards in front of the hold

const LINE_X = [0.38, 0.44, 0.5, 0.56, 0.62];

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}
function lerp(a: Spot, b: Spot, k: number): Spot {
  const t = clamp01(k);
  return { yard: a.yard + (b.yard - a.yard) * t, x: a.x + (b.x - a.x) * t };
}

export type KickBall =
  | { kind: 'snap'; at: Spot; lift: number } // in the air to the holder (lift in yards)
  | { kind: 'tee'; at: Spot }
  | { kind: 'flight'; k: number }; // 0..1 along the flight

export interface KickFrame {
  line: Spot[]; // ours, the snapper in the middle
  rush: Spot[]; // theirs
  holder: Spot;
  kicker: Spot;
  ball: KickBall;
  // The officials under the posts: arms down, up (good) or waving (no good).
  signal: 'none' | 'good' | 'no';
}

// `kicked`: when the kick went (seconds after the snap) and whether it was
// good; null until then.
export function kickFrame(spot: number, t: number, kicked: { at: number; made: boolean } | null, flightS: number): KickFrame {
  // Everyone stops pushing once the ball is away.
  const tt = kicked ? Math.min(t, kicked.at + APPROACH_S) : t;
  const push = clamp01(tt / 0.7);
  const line = LINE_X.map((x) => ({ yard: spot + LOS - 0.7 * push, x }));
  const rush = [
    ...LINE_X.map((x, i) => ({ yard: spot + LOS + 1.2 - 1.1 * push, x: x + (i % 2 ? 0.02 : -0.02) })),
    // The edges come around, but never get there.
    lerp({ yard: spot + LOS + 1, x: 0.28 }, { yard: spot + 2.5, x: 0.4 }, 0.75 * clamp01(tt / 1.6)),
    lerp({ yard: spot + LOS + 1, x: 0.72 }, { yard: spot + 2.5, x: 0.6 }, 0.75 * clamp01(tt / 1.6)),
  ];
  const holder = { yard: spot + 0.5, x: 0.43 };
  const start = { yard: spot - 5, x: 0.64 };
  const plant = { yard: spot - 0.8, x: 0.54 };
  let kicker = start;
  let ball: KickBall;
  if (kicked && t >= kicked.at) {
    const a = (t - kicked.at) / APPROACH_S;
    // Into the ball, then a step of follow-through.
    kicker = a <= 1 ? lerp(start, plant, a) : lerp(plant, { yard: spot + 0.6, x: 0.52 }, (a - 1) * 0.8);
    ball = a < 1 ? { kind: 'tee', at: { yard: spot, x: 0.5 } } : { kind: 'flight', k: clamp01((t - kicked.at - APPROACH_S) / flightS) };
  } else if (t <= 0) {
    ball = { kind: 'snap', at: { yard: spot + LOS, x: 0.5 }, lift: 0 };
  } else if (t < SNAP_S) {
    const k = t / SNAP_S;
    ball = { kind: 'snap', at: lerp({ yard: spot + LOS, x: 0.5 }, { yard: spot + 0.6, x: 0.46 }, k), lift: 0.4 + 0.5 * Math.sin(Math.PI * k) };
  } else if (t < SET_S) {
    ball = { kind: 'snap', at: { yard: spot + 0.6, x: 0.46 }, lift: 0.4 * (1 - (t - SNAP_S) / (SET_S - SNAP_S)) };
  } else {
    ball = { kind: 'tee', at: { yard: spot, x: 0.5 } };
  }
  const landed = !!kicked && t >= kicked.at + APPROACH_S + flightS;
  return { line, rush, holder, kicker, ball, signal: landed ? (kicked!.made ? 'good' : 'no') : 'none' };
}

// How long the kick takes on screen after the result comes back.
export const KICK_AFTER_S = APPROACH_S;

// Where the kicked ball goes, as the field sees it: it crosses the posts'
// plane (yard 120) at `endX`, `endH` up (in the players' units, sizeAt's
// scale: the crossbar is GOAL_BAR, 60, the uprights' tops 160), or drops
// short at `endYard`.
// A near miss clanks off an upright and out; a kick that only just made it
// goes in off the upright ("doink").
export type KickOutcome = 'good' | 'middle' | 'short' | 'wide_left' | 'wide_right';
export interface KickPath {
  endYard: number;
  endX: number;
  endH: number;
  apex: number;
  post: 'none' | 'out' | 'in';
}
export const UPRIGHT_L = 0.4; // FootballArt's UPRIGHT_LX / _RX
export const UPRIGHT_R = 0.6;
const THROUGH_H = 100;
export function kickPath(spot: number, distance: number, outcome: KickOutcome, accuracy: number, aimTol: number): KickPath {
  const made = outcome === 'good' || outcome === 'middle';
  const mid = 0.5 + Math.max(-0.06, Math.min(0.06, accuracy / 1500));
  if (outcome === 'short') return { endYard: Math.min(118, spot + distance * 0.82), endX: mid, endH: 0, apex: 95, post: 'none' };
  const near = Math.abs(accuracy);
  if (!made && near <= aimTol + 12) {
    return { endYard: 120, endX: outcome === 'wide_left' ? UPRIGHT_L : UPRIGHT_R, endH: THROUGH_H, apex: 135, post: 'out' };
  }
  if (made && outcome !== 'middle' && near >= aimTol - 5) {
    return { endYard: 120, endX: accuracy < 0 ? UPRIGHT_L + 0.006 : UPRIGHT_R - 0.006, endH: THROUGH_H, apex: 135, post: 'in' };
  }
  if (made) return { endYard: 120, endX: mid, endH: THROUGH_H, apex: 135, post: 'none' };
  return { endYard: 120, endX: outcome === 'wide_left' ? 0.3 : 0.7, endH: THROUGH_H, apex: 135, post: 'none' };
}

// The ball along a kick: k 0..1 to the posts' plane, then `after` seconds
// past it (through and up, off the post, or rolling dead). Ground point
// and height (drawing units); the caller projects them.
export function kickBallAt(spot: number, p: KickPath, k: number, after: number): { yard: number; x: number; h: number } {
  if (k < 1) {
    const t = Math.max(0, k);
    return { yard: spot + (p.endYard - spot) * t, x: 0.5 + (p.endX - 0.5) * t, h: p.apex * 4 * t * (1 - t) + p.endH * t };
  }
  const b = Math.min(1, after / POST_AFTER_S);
  if (p.endH === 0) return { yard: p.endYard + 2 * b, x: p.endX, h: 0 };
  if (p.post === 'out') {
    // Off the upright, back and down to the turf.
    const out = p.endX < 0.5 ? -0.03 : 0.03;
    return { yard: p.endYard - 4 * b, x: p.endX + out * b, h: Math.max(0, p.endH * (1 - b) + 25 * Math.sin(Math.PI * b) * (1 - b)) };
  }
  if (p.post === 'in') {
    // Off the inside of the upright and down through.
    const inn = p.endX < 0.5 ? 0.025 : -0.025;
    return { yard: p.endYard, x: p.endX + inn * b, h: p.endH - 30 * b };
  }
  // Through (or wide) and on up into the night.
  return { yard: p.endYard, x: p.endX + (p.endX - 0.5) * 0.3 * b, h: p.endH + 70 * b };
}
export const POST_AFTER_S = 0.6;
