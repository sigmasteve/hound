// Kennel Lanes (0313): a swipe up the pad becomes a ball. Its direction is
// the line (aim, -100..100: about 20 degrees either way is all of it), how
// fast it was going at the end is the speed (0-100), and how much it bows
// to one side is the hook (-100..100: a bow to the right hooks the ball
// back left, like a right-hander's). Points are in screen pixels and ms.

export interface SwipePoint {
  x: number;
  y: number;
  t: number;
}

export interface SwipeRoll {
  aim: number;
  speed: number;
  hook: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function swipeToRoll(points: SwipePoint[]): SwipeRoll | null {
  if (points.length < 2) return null;
  const a = points[0];
  const b = points[points.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  // A swipe goes up, and far enough to mean it.
  if (dy > -40 || len < 50) return null;
  const angle = Math.atan2(dx, -dy);
  const aim = clamp((angle / 0.35) * 100, -100, 100);
  // The speed at the end: the last 80 ms of the swipe, px per ms.
  const tail = points.filter((p) => p.t >= b.t - 80);
  const t0 = tail[0];
  const dt = Math.max(16, b.t - t0.t);
  const v = Math.hypot(b.x - t0.x, b.y - t0.y) / dt;
  const speed = clamp(((v - 0.4) / 2.0) * 100, 0, 100);
  // The bow: the farthest point from the straight line, to its right (+).
  let bow = 0;
  for (const p of points) {
    const rx = p.x - a.x;
    const ry = p.y - a.y;
    const cross = (dx * ry - dy * rx) / len;
    if (Math.abs(cross) > Math.abs(bow)) bow = cross;
  }
  const hook = clamp((bow / len) * 400, -100, 100);
  return { aim: Math.round(aim), speed: Math.round(speed), hook: Math.round(hook) };
}
