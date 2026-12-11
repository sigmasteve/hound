import type { GolfSpot } from '../challenges/golfApi';

// A full shot in Golf 3D, played back like a real one (Steve, Dec 2026:
// "in Hound Range the ball bounces like a real shot, can we add that to the
// regular Golf game"): up a little faster than it comes down, lands where the
// server says it carried, two hops, then rolls out to where the server says
// it stopped (golf_flight: `carry` is how far it flew, `to` where it ended,
// 6% further on the fairway, 3% on the green, none in the rough). A bunker or
// water takes it as it lands (and the cup). Only the picture: the server's spots are the
// same.

export interface ShotPlan {
  from: GolfSpot;
  to: GolfSpot;
  land: GolfSpot;
  apex: number; // yards up at the top
  air: number; // seconds in the air
  hops: { dur: number; h: number; share: number }[]; // share of the way from land to to
  roll: number; // seconds rolling out after the hops
  total: number;
}

export function flightAir(carry: number): number {
  return Math.min(3.2, 1.5 + carry / 160);
}

// The roll the server added for where it ended (golf_flight); without the
// lie (an older caller), what's past the carry.
export function rollYards(lie: string | null, carry: number, total: number): number {
  if (lie === 'fairway') return carry * 0.06;
  if (lie === 'green') return carry * 0.03;
  if (lie == null) return Math.max(0, total - carry);
  return 0;
}

export function planShot(from: GolfSpot, to: GolfSpot, carry: number, lie: string | null, deadSpot: boolean): ShotPlan {
  const dd = to.d - from.d;
  const dl = to.lat - from.lat;
  const total = Math.hypot(dd, dl);
  const dead = deadSpot || lie === 'water' || lie === 'bunker' || lie === 'holed';
  const rollYd = Math.min(rollYards(lie, carry, total), total);
  // It comes down short of where it ended by the roll, on the same line.
  const k = total > 0.5 ? Math.max(0, (total - rollYd) / total) : 1;
  const land = { d: from.d + dd * k, lat: from.lat + dl * k };
  const apex = Math.max(2, carry * 0.13);
  const air = flightAir(carry);
  // A ball landing in a bunker or water stays where it lands.
  let hops: ShotPlan['hops'] = [];
  if (!dead) {
    // Into the rough (no roll) it still pops up once, small.
    const h1 = Math.max(0.4, Math.min(3.5, apex * 0.12)) * (rollYd > 0.3 ? 1 : 0.45);
    hops = rollYd > 0.3 ? [{ dur: 0.34, h: h1, share: 0.45 }, { dur: 0.2, h: h1 * 0.3, share: 0.2 }] : [{ dur: 0.22, h: h1, share: 0 }];
  }
  const roll = !dead && rollYd > 0.3 ? Math.min(1.2, 0.35 + rollYd * 0.035) : 0;
  const total_ = air + hops.reduce((a, h) => a + h.dur, 0) + roll;
  return { from, to, land, apex, air, hops, roll, total: total_ };
}

// Where the ball is t seconds after it leaves the club: the spot on the
// ground under it and how high above the ground (yards).
export function shotAt(p: ShotPlan, t: number): { pos: GolfSpot; lift: number; done: boolean } {
  const lerp = (a: GolfSpot, b: GolfSpot, u: number) => ({ d: a.d + (b.d - a.d) * u, lat: a.lat + (b.lat - a.lat) * u });
  if (t <= 0) return { pos: p.from, lift: 0, done: false };
  if (t < p.air) {
    const k = t / p.air;
    // A little faster off the club than it comes down (Hound Range's flight).
    const kk = k * (1.25 - 0.25 * k);
    return { pos: lerp(p.from, p.land, kk), lift: 4 * p.apex * k * (1 - k) * (1 - 0.2 * k), done: false };
  }
  t -= p.air;
  let gone = 0;
  for (const h of p.hops) {
    if (t < h.dur) {
      const u = t / h.dur;
      return { pos: lerp(p.land, p.to, gone + h.share * u), lift: 4 * h.h * u * (1 - u), done: false };
    }
    t -= h.dur;
    gone += h.share;
  }
  if (p.roll > 0 && t < p.roll) {
    const u = t / p.roll;
    const e = 1 - (1 - u) * (1 - u);
    return { pos: lerp(p.land, p.to, gone + (1 - gone) * e), lift: 0, done: false };
  }
  return { pos: p.to, lift: 0, done: true };
}
