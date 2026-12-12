import type { ThreePtShot } from '../challenges/threeptApi';

// The 3-Point Contest's rules on the phone: the same as the server's
// (0382_threept_contest.sql), so each ball shows at once and the server's
// judgement of the whole round agrees. Change them together.
//
// A mark 0..1 (the meter's place, or a swipe read as one; 0.5 the middle of
// the green). The green is `green` wide (×(1 + hotWiden/100) with Hot hand):
// the middle half of it swishes, the rest of it goes in rolling round the rim,
// up to twice as far out rims out, and past that it's short or long.

export const RACKS = 5;
export const BALLS = 5;
// Rack 5 is the sponsor's deep ball, one ball after the last rack.
export const DEEP_RACK = 5;
export const RACK_LABEL = ['Left corner', 'Left wing', 'Top', 'Right wing', 'Right corner'];

export function greenFor(green: number, hot: boolean, hotWiden: number): number {
  return green * (hot ? 1 + hotWiden / 100 : 1);
}

export function judge(m: number, w: number): ThreePtShot {
  const d = Math.abs(m - 0.5);
  if (d <= w / 4) return 'swish';
  if (d <= w / 2) return 'roll';
  if (d <= w) return 'rimout';
  return m < 0.5 ? 'short' : 'long';
}

export const madeShot = (how: ThreePtShot) => how === 'swish' || how === 'roll';

// What a ball is worth when it goes in.
export function ballValue(rack: number, i: number, moneyRack: number, moneyPts: number, deepPts: number): number {
  if (rack === DEEP_RACK) return deepPts;
  if (rack === moneyRack || i === BALLS - 1) return moneyPts;
  return 1;
}

export const isMoneyBall = (rack: number, i: number, moneyRack: number) => rack !== DEEP_RACK && (rack === moneyRack || i === BALLS - 1);

// The most a round can score.
export function maxScore(moneyPts: number, deepPts: number, deep: boolean): number {
  return (RACKS - 1) * (BALLS - 1 + moneyPts) + BALLS * moneyPts + (deep ? deepPts : 0);
}

// The meter: a full sweep there and back in PERIOD ms, starting at 0.
export const PERIOD = 1300;
export const meterAt = (ms: number) => (1 - Math.cos((2 * Math.PI * ms) / PERIOD)) / 2;

// Short words for a shot's banner.
export function shotWord(how: ThreePtShot, money: boolean, deep: boolean): string {
  if (madeShot(how)) return deep ? 'Deep!' : money ? 'Money!' : how === 'swish' ? 'Swish!' : 'In!';
  return how === 'rimout' ? 'Rims out' : how === 'short' ? 'Short' : 'Long';
}

// A swipe up the court as a mark, read exactly as H-O-R-S-E reads one
// (horse3d/shootWith.tsx's swipeToMark: "Similar games play the same"): how
// hard the flick ends against what the distance wants sets the depth, and
// drifting off straight up adds to the miss. null when it isn't a flick up.
export type SwipePt = { x: number; y: number; t: number };

export function flickForFeet(feet: number): number {
  return 1.25 + Math.min(60, feet) * 0.015;
}

function endSpeedOf(pts: SwipePt[]): number {
  if (pts.length < 2) return 0;
  const b = pts[pts.length - 1];
  const tail = pts.filter((p) => p.t >= b.t - 90);
  const a = tail.length > 1 ? tail[0] : pts[pts.length - 2];
  return Math.hypot(b.x - a.x, b.y - a.y) / Math.max(16, b.t - a.t);
}

export function swipeMark(pts: SwipePt[], feet: number, h: number): number | null {
  if (pts.length < 3) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dy > -h * 0.08) return null;
  let m = 0.5 + (endSpeedOf(pts) - flickForFeet(feet)) * 0.33;
  const drift = Math.abs(Math.atan2(dx, -dy));
  const off = drift > 0.1 ? Math.min(0.25, ((drift - 0.1) / 0.6) * 0.25) : 0;
  const dir = Math.abs(m - 0.5) < 1e-6 ? (dx >= 0 ? 1 : -1) : Math.sign(m - 0.5);
  m = 0.5 + dir * (Math.abs(m - 0.5) + off);
  return Math.max(0.02, Math.min(0.98, m));
}
