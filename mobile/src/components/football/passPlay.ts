// The pass play on the field (Steve, Nov 2026: "make receivers move on the
// throw"). Drawing only: the server still decides every try. On the snap
// the quarterback drops back and the three receivers run their routes
// while you stop the meters; on the throw, the target runs under the ball
// (a catch: the ball in his hands and a few yards after it; short,
// overthrown or wide: he gets there and it isn't), and a defender trails
// each receiver. Points are field yards and shares across (see
// FootballArt's at()); times in seconds.

export type PassOutcome = 'complete' | 'short' | 'overthrown' | 'wide';
export interface Spot {
  yard: number;
  x: number;
}

// Where each depth's receiver ends its route: the ball's target, as before.
export const receiverX = (d: number) => (d === 10 ? 0.25 : d === 25 ? 0.55 : 0.78);

// Route waypoints, from the line (yards past the spot, share across): the
// 10 runs an in, the 25 a post, the 40 a go.
const ROUTES: Record<number, [number, number][]> = {
  10: [
    [1, 0.12],
    [8, 0.12],
    [10, receiverX(10)],
  ],
  25: [
    [1, 0.7],
    [20, 0.7],
    [25, receiverX(25)],
  ],
  40: [
    [1, 0.9],
    [40, receiverX(40)],
  ],
};
export const PASS_ROUTE_DEPTHS = [10, 25, 40] as const;

const SPEED = 14; // yards a second along the route
const WIDTH = 53; // the field's width in yards, to measure across
const LAG = 0.3; // how far behind a defender reacts, in seconds
const DROP_S = 0.6; // the quarterback's drop
export const AFTER_CATCH_S = 0.7;

function along(pts: [number, number][], dist: number): Spot {
  let left = dist;
  for (let i = 1; i < pts.length; i++) {
    const [y0, x0] = pts[i - 1];
    const [y1, x1] = pts[i];
    const len = Math.hypot(y1 - y0, (x1 - x0) * WIDTH);
    if (left <= len) {
      const k = len > 0 ? left / len : 1;
      return { yard: y0 + (y1 - y0) * k, x: x0 + (x1 - x0) * k };
    }
    left -= len;
  }
  const [y, x] = pts[pts.length - 1];
  return { yard: y, x };
}

function lerp(a: Spot, b: Spot, k: number): Spot {
  const t = Math.max(0, Math.min(1, k));
  return { yard: a.yard + (b.yard - a.yard) * t, x: a.x + (b.x - a.x) * t };
}

// A receiver on his route `t` seconds after the snap (before it, on the
// line); once it's run, he settles and sways in his spot.
export function routeAt(spot: number, depth: number, t: number): Spot {
  const pts = ROUTES[depth].map(([y, x]) => [spot + y, x] as [number, number]);
  const p = along(pts, Math.max(0, t) * SPEED);
  const total = ROUTES[depth].reduce((a, [y, x], i, all) => (i === 0 ? 0 : a + Math.hypot(y - all[i - 1][0], (x - all[i - 1][1]) * WIDTH)), 0);
  const over = Math.max(0, t * SPEED - total);
  return over > 0 ? { yard: p.yard, x: p.x + 0.015 * Math.sin(over * 0.5 + depth) } : p;
}

// When a receiver finishes his route (seconds after the snap): the 3D
// game's ring for him closes then (football3d/rules.ts).
export function routeEndS(depth: number): number {
  const total = ROUTES[depth].reduce((a, [y, x], i, all) => (i === 0 ? 0 : a + Math.hypot(y - all[i - 1][0], (x - all[i - 1][1]) * WIDTH)), 0);
  return total / SPEED;
}

// The route drawn on the ground before the snap: the play call.
export function routeLine(spot: number, depth: number): Spot[] {
  return ROUTES[depth].map(([y, x]) => ({ yard: spot + y, x }));
}

export function qbAt(spot: number, t: number): Spot {
  return { yard: spot - 2 - 3 * Math.max(0, Math.min(1, t / DROP_S)), x: 0.5 };
}

// Where the ball comes down for an outcome (as the screen had it).
export function ballTarget(spot: number, depth: number, outcome: PassOutcome): Spot {
  const miss = outcome === 'short' ? -6 : outcome === 'overthrown' ? 9 : 0;
  return { yard: spot + depth + miss, x: receiverX(depth) + (outcome === 'wide' ? 0.14 : 0) };
}

export interface PassFrame {
  qb: Spot;
  receivers: { depth: number; at: Spot; ball: boolean }[];
  defenders: Spot[];
  // The ball in flight (0..1 along it), null once caught or before the throw.
  flightK: number | null;
  // Thrown from here.
  from: Spot;
  to: Spot;
}

// Everything on the field at `t` seconds after the snap. `thrown` is the
// throw (seconds after the snap, the target's depth and how it went), null
// until then; `flightS` is how long the ball is in the air.
export function passFrame(spot: number, t: number, thrown: { at: number; depth: number; outcome: PassOutcome } | null, flightS: number): PassFrame {
  const tt = thrown ? Math.min(t, thrown.at) : t;
  const qb = qbAt(spot, tt);
  const to = thrown ? ballTarget(spot, thrown.depth, thrown.outcome) : { yard: spot, x: 0.5 };
  const sinceThrow = thrown ? Math.max(0, t - thrown.at) : 0;
  const k = thrown ? Math.min(1, sinceThrow / flightS) : 0;
  const caught = !!thrown && thrown.outcome === 'complete' && sinceThrow >= flightS;

  const place = (depth: number, time: number): Spot => {
    if (!thrown || depth !== thrown.depth || time <= thrown.at) return routeAt(spot, depth, time);
    const atThrow = routeAt(spot, depth, thrown.at);
    // Where he gets to as the ball comes down.
    const end: Spot =
      thrown.outcome === 'complete'
        ? to
        : thrown.outcome === 'short'
          ? { yard: atThrow.yard - 2, x: atThrow.x }
          : thrown.outcome === 'overthrown'
            ? { yard: to.yard - 4, x: to.x }
            : { yard: to.yard, x: receiverX(depth) };
    const kk = Math.min(1, (time - thrown.at) / flightS);
    const p = lerp(atThrow, end, kk);
    if (thrown.outcome !== 'complete') return p;
    // After the catch: a few yards upfield.
    const a = Math.max(0, Math.min(1, (time - thrown.at - flightS) / AFTER_CATCH_S));
    return { yard: p.yard + 5 * a, x: p.x };
  };

  const receivers = PASS_ROUTE_DEPTHS.map((d) => ({ depth: d, at: place(d, t), ball: caught && d === thrown!.depth }));
  // A step deeper and a little inside, a beat behind.
  const defenders = PASS_ROUTE_DEPTHS.map((d) => {
    const r = place(d, Math.max(0, t - LAG));
    return { yard: r.yard + 1.5, x: r.x + (r.x < 0.5 ? 0.04 : -0.04) };
  });
  return { qb, receivers, defenders, flightK: thrown && !caught ? k : null, from: { yard: qb.yard, x: 0.5 }, to };
}
