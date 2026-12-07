// Kennel Lanes (0313): a swipe up the lane becomes a ball: the line
// (aim, -100..100), the speed (0-100) and the hook (-100..100: a bow to
// the right hooks the ball back left, like a right-hander's).
//
// Since Dec 2026 (Steve's video: "the line I draw and the ball doesn't go
// that way") the line is read on the lane, not the screen: the swipe's
// first and last points go back through the view that draws the lane
// (lanesAim.ts), and the ball is aimed to finish where that line reaches
// the pins, its hook included. The bow is measured on the screen, with a
// dead zone so a hand that drifts a little rolls straight, and the speed is
// the swipe's fastest moment, so holding the ball near the pins to read the
// path before letting go doesn't make a slow ball. Points are in px (in the
// lane's view) and ms.

import { HEAD_PIN_Y, aimToFinish, type LaneProjector } from './lanesAim';

export interface SwipePoint {
  x: number;
  y: number;
  t: number;
}

export interface SwipeRoll {
  aim: number;
  speed: number;
  hook: number;
  // Where the line reaches the pins (lane inches), when it was read on the lane.
  target?: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// A bow under 6% of the swipe's length is a straight line.
export const HOOK_DEAD = 0.06;

export function swipeHook(points: SwipePoint[]): number {
  const a = points[0];
  const b = points[points.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return 0;
  let bow = 0;
  for (const p of points) {
    const c = (dx * (p.y - a.y) - dy * (p.x - a.x)) / len;
    if (Math.abs(c) > Math.abs(bow)) bow = c;
  }
  const r = Math.abs(bow) / len;
  if (r <= HOOK_DEAD) return 0;
  return Math.round(Math.sign(bow) * clamp((r - HOOK_DEAD) * 500, 0, 100));
}

// The fastest 80 ms of the swipe, px per ms, to 0-100.
export function swipeSpeed(points: SwipePoint[]): number {
  let v = 0;
  let j = 0;
  for (let i = 1; i < points.length; i++) {
    while (j < i - 1 && points[i].t - points[j + 1].t >= 80) j++;
    const dt = Math.max(16, points[i].t - points[j].t);
    v = Math.max(v, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) / dt);
  }
  return Math.round(clamp(((v - 0.4) / 2.0) * 100, 0, 100));
}

// Where the swipe's line reaches the pins: the last point that's on the
// lane (a finger past the far end, over the wall, doesn't count).
export function swipeTarget(points: SwipePoint[], lane: LaneProjector): number | null {
  const a = lane.toLane(points[0].x, points[0].y);
  if (!a) return null;
  for (let i = points.length - 1; i > 0; i--) {
    const b = lane.toLane(points[i].x, points[i].y);
    if (!b || b.y > 900) continue;
    if (b.y - a.y < 6) return null;
    return a.x + ((b.x - a.x) / (b.y - a.y)) * (HEAD_PIN_Y - a.y);
  }
  return null;
}

export function swipeToRoll(points: SwipePoint[], lane?: { view: LaneProjector; board: number }): SwipeRoll | null {
  if (points.length < 2) return null;
  const a = points[0];
  const b = points[points.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  // A swipe goes up, and far enough to mean it.
  if (dy > -40 || len < 50) return null;
  const speed = swipeSpeed(points);
  const hook = swipeHook(points);
  const target = lane ? swipeTarget(points, lane.view) : null;
  if (lane && target != null) {
    return { aim: aimToFinish(lane.board, target, speed, hook), speed, hook, target };
  }
  // No view to read it on: the screen angle, as before (about 20 degrees either way is all of it).
  const aim = clamp((Math.atan2(dx, -dy) / 0.35) * 100, -100, 100);
  return { aim: Math.round(aim), speed, hook };
}
