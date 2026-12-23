// Punt, Pass & Kick in 3D (0482): the swipe read as the meter's two numbers.
// The server still decides every try with the same numbers it always has
// (football_try's power 0-100 and accuracy -100..100, 0298 / 0300), so a
// swipe and the meter score alike, the way H-O-R-S-E's swipe is read as the
// meter's mark ("Similar games play the same").
//
// The ring: after the snap a ring closes on the ball (the kick, the punt) or
// on each receiver as he comes open (the pass), and the swipe is timed to it
// (Hound Dunk's windows: perfect 90 ms, good 175). The flick: how hard it
// ends is the power (the 3-Point Contest's end speed, px a ms over its last
// 90 ms), its direction the aim, and being early pulls it left, late pushes
// it right. The pass has no depth to pick: the swipe goes to the receiver
// it points at (Steve, Dec 2026: "Passing read the field and throw").
//
// Pure: no React, no three. The world (ppkWorld.ts) uses the same times.

import { routeEndS } from '../components/football/passPlay';
import type { KickEvent } from '../challenges/footballApi';

export type SwipePt = { x: number; y: number; t: number };

// Dunk's timing windows (dunk/rules.ts: perfect_ms 90, good_ms 175).
export const PERFECT_MS = 90;
export const GOOD_MS = 175;

// When the ring closes, in seconds after the snap. The kick: the snap and
// the hold, then the kicker's steps meet the ball. The punt: the long snap,
// the catch, the drop. The pass: when each receiver finishes his route.
export const KICK_BEAT_S = 1.25;
export const PUNT_BEAT_S = 1.4;
export const PASS_DEPTHS3 = [10, 25, 40] as const;
export const passBeatS = (depth: number) => routeEndS(depth);
// How long a ring takes to close, and how late a swipe can still go.
export const RING_LEAD_S = 0.9;
export const LATE_S = 0.6;
// The pass: past the last receiver's beat by this, the play breaks down.
export const PASS_LATE_S = passBeatS(40) + 0.8;

export function beatS(event: KickEvent, depth?: number): number {
  if (event === 'kick') return KICK_BEAT_S;
  if (event === 'punt') return PUNT_BEAT_S;
  return passBeatS(depth ?? 25);
}

// How far a swipe's release is from its beat, in words and a colour.
export type Timing = 'perfect' | 'good' | 'early' | 'late';
export function timingOf(dtMs: number): Timing {
  const a = Math.abs(dtMs);
  if (a <= PERFECT_MS) return 'perfect';
  if (a <= GOOD_MS) return 'good';
  return dtMs < 0 ? 'early' : 'late';
}
export const TIMING_WORD: Record<Timing, string> = { perfect: 'Perfect timing', good: 'Good timing', early: 'Early', late: 'Late' };

// The end speed of a flick (px a ms over its last 90 ms), the 3-Point
// Contest's own (threept/rules.ts).
export function endSpeed(pts: SwipePt[]): number {
  if (pts.length < 2) return 0;
  const b = pts[pts.length - 1];
  const tail = pts.filter((p) => p.t >= b.t - 90);
  const a = tail.length > 1 ? tail[0] : pts[pts.length - 2];
  return Math.hypot(b.x - a.x, b.y - a.y) / Math.max(16, b.t - a.t);
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// A flick up: at least 8% of the field's height, more up than down.
export function isFlick(pts: SwipePt[], h: number): boolean {
  if (pts.length < 3) return false;
  const dy = pts[pts.length - 1].y - pts[0].y;
  return dy < -h * 0.08;
}

// The flick's direction off straight up, in radians (+ is to the right).
export function driftOf(pts: SwipePt[]): number {
  const a = pts[0];
  const b = pts[pts.length - 1];
  return Math.atan2(b.x - a.x, -(b.y - a.y));
}

// The timing's push: early pulls left, late pushes right, in accuracy points
// a good window (175 ms) off.
const timingPush = (dtMs: number, per: number) => clamp(dtMs / GOOD_MS, -2.5, 2.5) * per;
// The timing's cost to the power past the perfect window.
const timingCost = (dtMs: number, per: number) => (Math.max(0, Math.abs(dtMs) - PERFECT_MS) / GOOD_MS) * per;

// Field goal: the harder the flick, the farther it carries (a 50 wants
// about 1.75 px/ms, a 30 about 1.15); straight up the middle is straight.
export function kickPower(v: number): number {
  return clamp(Math.round(((v - 0.3) / 1.9) * 100), 0, 100);
}
export function readKick(pts: SwipePt[], dtMs: number): { power: number; accuracy: number } {
  const v = endSpeed(pts);
  const power = clamp(Math.round(kickPower(v) - timingCost(dtMs, 10)), 0, 100);
  const accuracy = clamp(Math.round((driftOf(pts) / 0.6) * 100 + timingPush(dtMs, 18)), -100, 100);
  return { power, accuracy };
}

// Punt: the sweet spot is a firm flick, about 1.5 px/ms (the meter's 66);
// softer is short, harder outkicks it. Off straight it slices (past 80 it's
// a shank), which is also how you aim it at the sponsor's box.
export function puntPower(v: number): number {
  return clamp(Math.round(66 + (v - 1.5) * 28), 0, 100);
}
export function readPunt(pts: SwipePt[], dtMs: number): { power: number; accuracy: number } {
  const v = endSpeed(pts);
  const c = timingCost(dtMs, 12);
  const raw = puntPower(v);
  // Off the beat costs the punt's sweet spot either way.
  const power = clamp(Math.round(raw >= 66 ? raw + c : raw - c), 0, 100);
  const accuracy = clamp(Math.round((driftOf(pts) / 0.6) * 100 + timingPush(dtMs, 24)), -100, 100);
  return { power, accuracy };
}

// Pass: the target's depth wants a touch (10 yards about 1.0 px/ms, 25 about
// 1.45, 40 about 1.9), the aim is the flick's direction against the line to
// him, and the timing his ring.
const PASS_TARGET = { 10: 45, 25: 62, 40: 80 } as Record<number, number>;
const PASS_FLICK = { 10: 1.0, 25: 1.45, 40: 1.9 } as Record<number, number>;
export const passFlickFor = (depth: number) => PASS_FLICK[depth] ?? 1.45;

// Each receiver on the screen when the flick ends (from the world), and the
// quarterback's hand: the receiver the flick points at, nearest by angle.
export interface ScreenPt {
  x: number;
  y: number;
}
export function pickReceiver(pts: SwipePt[], qb: ScreenPt, receivers: { depth: number; at: ScreenPt }[]): { depth: number; err: number } | null {
  if (pts.length < 2 || receivers.length === 0) return null;
  const dir = driftOf(pts);
  let best: { depth: number; err: number } | null = null;
  for (const r of receivers) {
    const want = Math.atan2(r.at.x - qb.x, -(r.at.y - qb.y));
    const err = dir - want;
    if (!best || Math.abs(err) < Math.abs(best.err)) best = { depth: r.depth, err };
  }
  return best;
}
export function readPass(pts: SwipePt[], dtMs: number, depth: number, angleErr: number): { power: number; accuracy: number } {
  const v = endSpeed(pts);
  const pt = PASS_TARGET[depth] ?? 62;
  const flick = passFlickFor(depth);
  const power = clamp(Math.round(pt + ((v - flick) / flick) * 40), 0, 100);
  const accuracy = clamp(Math.round((angleErr / 0.3) * 35 + timingPush(dtMs, 16)), -100, 100);
  return { power, accuracy };
}

// ── What the server will most likely say (0298 / 0300 without the try's
// noise), so the ball can leave at once and turn onto the real path when
// the answer comes. Never shown as the result. ──

export type Guess =
  | { event: 'kick'; made: boolean; outcome: 'good' | 'middle' | 'short' | 'wide_left' | 'wide_right' }
  | { event: 'pass'; complete: boolean; outcome: 'complete' | 'short' | 'overthrown' | 'wide' }
  | { event: 'punt'; landing: number; spot: number; lateral: number; outcome: string };

export function guess(event: KickEvent, choice: number, power: number, accuracy: number, strength: number, spin = 0): Guess {
  const p = power / 100;
  const a = accuracy / 100;
  if (event === 'kick') {
    const i = Math.max(0, [30, 40, 50].indexOf(choice));
    const need = [0.45, 0.6, 0.75][i] / strength;
    const tol = [0.45, 0.32, 0.22][i];
    if (p < need) return { event, made: false, outcome: 'short' };
    if (Math.abs(a) > tol) return { event, made: false, outcome: a < 0 ? 'wide_left' : 'wide_right' };
    return { event, made: true, outcome: Math.abs(a) < 0.08 ? 'middle' : 'good' };
  }
  if (event === 'pass') {
    const i = Math.max(0, [10, 25, 40].indexOf(choice));
    const pt = [0.45, 0.62, 0.8][i];
    const tol = [0.12, 0.09, 0.07][i] * strength;
    if (Math.abs(a) > 0.35) return { event, complete: false, outcome: 'wide' };
    if (p < pt - tol) return { event, complete: false, outcome: 'short' };
    if (p > pt + tol) return { event, complete: false, outcome: 'overthrown' };
    return { event, complete: true, outcome: 'complete' };
  }
  const sp = clamp(spin, -100, 100) / 100;
  const q = Math.max(0, 1 - Math.abs(p - 0.66) * 2.2);
  let carry = Math.round((25 + 35 * q) * strength - 3 * Math.abs(sp));
  if (Math.abs(a) > 0.8) carry = Math.round(carry * 0.6);
  const landing = 35 + carry;
  const spot = landing >= 100 ? 100 : Math.min(100, landing + Math.round(4 + 7 * sp));
  return { event, landing, spot, lateral: Math.round(a * 20), outcome: landing >= 100 ? 'touchback' : 'punt' };
}

// The sponsor's box on the punt (0482): where the punt stops, 88 to 99
// yards, and aimed right (lateral 8 or more, 0300's a × 20): ×2.
export const BOX = { from: 88, to: 99, lateral: 8 } as const;

// The spin chips in 3D (the 2D screen keeps the slider): 0300's -100..100.
export const SPINS = [
  { id: 'back', label: 'Backspin', spin: -80 },
  { id: 'none', label: 'No spin', spin: 0 },
  { id: 'top', label: 'Topspin', spin: 80 },
] as const;
