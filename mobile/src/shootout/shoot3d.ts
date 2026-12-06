import type { ShootoutKick, ShootoutZone } from '../challenges/shootoutApi';

// The Shootout in 3D (Shootout3D.tsx, shootWorld.ts): what the screen hands
// the world each frame, and a swipe turned into a kick. Pure: no three.js,
// so the screen can import it on any build.
//
// Kicking by swiping the ball (the mock-up's): the swipe's direction across
// is where in the goal, its length how high (a longer swipe is a top
// corner), how fast it's going at the end is the power, and the
// follow-through bends it (Steve, Dec 2026: "a way to bend the kick with a
// follow-through"): curl your finger to one side at the end and the ball
// sets off on the line you started and curls in to where you finished. The spot and the power go to the server as they do from
// the meter (shootout_kick: zone 0-5, power 0-100), so the server's rules
// decide the kick as before; the curl and the exact spot in the zone are
// only for the picture.

export const GW = 7.32;
export const GH = 2.44;
const HALF = GW / 2;

export interface ShootKick {
  id: number;
  zone: ShootoutZone;
  power: number;
  // Where in the goal it's going (metres: x across, + the kicker's left; y up).
  tx: number;
  ty: number;
  // -1..1: the bend, + curling to the screen's right (it sets off left of
  // where it ends up).
  curve: number;
  // Filled in once the server answers; till then the hound runs up.
  result: ShootoutKick['result'] | null;
  dive: number;
}

export interface ShootView {
  golden: boolean;
  // The keeper's lean, -1 (your left) .. 1, from what he's read.
  lean: number;
  kick: ShootKick | null;
  // A new number replays the last kick in slow motion.
  replayId: number;
}

// The middle of a zone (the meter's six spots).
export function zoneTarget(zone: number): { tx: number; ty: number } {
  const col = zone % 3;
  return {
    tx: col === 0 ? HALF * 0.62 : col === 2 ? -HALF * 0.62 : 0,
    ty: zone < 3 ? 1.8 : 0.6,
  };
}

export interface SwipePt {
  x: number;
  y: number;
  t: number;
}

// The power a swipe's speed gives (px per ms at the end): centred on the
// server's green (`center`, 62) at a firm flick, 1.5 px/ms, and 26 points
// a px/ms either side, so the green is about ±0.3 px/ms at a top corner
// and ±0.5 low in the middle. Steady and slow is held; a slash goes over.
export const SWIPE_V0 = 1.5;
export const SWIPE_K = 26;
export function swipePower(v: number, center: number): number {
  return Math.round(Math.max(0, Math.min(100, center + (v - SWIPE_V0) * SWIPE_K)));
}

// The speed at the end of a swipe: its last 90 ms.
export function endSpeed(pts: SwipePt[]): number {
  if (pts.length < 2) return 0;
  const b = pts[pts.length - 1];
  const tail = pts.filter((p) => p.t >= b.t - 90);
  const a = tail.length > 1 ? tail[0] : pts[pts.length - 2];
  return Math.hypot(b.x - a.x, b.y - a.y) / Math.max(16, b.t - a.t);
}

// A swipe (field points and ms) as a kick, or null when it isn't one (not
// up toward the goal, or too short). `fieldH` scales how long a top-corner
// swipe is.
export function swipeToKick(pts: SwipePt[], fieldH: number, center: number): Omit<ShootKick, 'id' | 'result' | 'dive'> | null {
  if (pts.length < 2) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const up = a.y - b.y;
  if (up < 40) return null;
  // Across: the swipe's slope, a little more than its angle (the goal is wide).
  const u = Math.max(-1.2, Math.min(1.2, (dx / up) * 1.9));
  // Up: the length, a third of the field to the bar.
  const v = Math.max(0, Math.min(1.15, up / Math.max(160, fieldH * 0.42)));
  // The screen's right is the kicker's right post, at -x.
  const tx = Math.max(-HALF + 0.35, Math.min(HALF - 0.35, -u * HALF * 0.9));
  const ty = Math.max(0.2, Math.min(GH - 0.25, 0.2 + v * (GH - 0.2)));
  const col = tx > HALF / 3 ? 0 : tx < -HALF / 3 ? 2 : 1;
  const top = ty >= 1.3;
  const zone = ((top ? 0 : 3) + col) as ShootoutZone;
  return {
    zone,
    power: swipePower(endSpeed(pts), center),
    tx,
    ty,
    curve: swipeCurve(pts),
  };
}

// The bend: mostly the follow-through (how far the last quarter of the
// swipe turns from the line of its first 60%), plus any bow in the middle.
// +1 is a full curl to the right: about 50 degrees of turn.
export function swipeCurve(pts: SwipePt[]): number {
  if (pts.length < 3) return 0;
  // Distance along the swipe at each point.
  const along = [0];
  for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = along[along.length - 1];
  if (total < 40) return 0;
  const at = (f: number) =>
    pts[
      Math.max(
        0,
        along.findIndex((d) => d >= f * total),
      )
    ];
  const a = pts[0];
  const m = at(0.6);
  const q = at(0.75);
  const b = pts[pts.length - 1];
  const mx = m.x - a.x;
  const my = m.y - a.y;
  const tx = b.x - q.x;
  const ty = b.y - q.y;
  // Screen y runs down, so a right turn is a positive cross.
  const turn = Math.hypot(tx, ty) > 6 && Math.hypot(mx, my) > 6 ? Math.atan2(mx * ty - my * tx, mx * tx + my * ty) : 0;
  // The bow: how far the middle sits off the straight line, to the left (+).
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let bow = 0;
  for (const p of pts) {
    const d = ((p.x - a.x) * dy - (p.y - a.y) * dx) / total;
    if (Math.abs(d) > Math.abs(bow)) bow = d;
  }
  // Curling right leaves the middle left of the line: both count the same way.
  return Math.max(-1, Math.min(1, turn / 0.9 + bow / 80));
}
