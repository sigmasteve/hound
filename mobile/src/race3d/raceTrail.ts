// The race trail's shape and scale (MR1-MR7 on the design canvas; Steve,
// Dec 2026: "The track doesn't curve and it highlights 70K as a static 10K a
// day"). Pure: no three.js, so the 2D card and tests can use it.
//
// The trail winds through the trees from the start (s = 0) away from the
// camera (-z). A runner stands at s = their total × scale; the leader sits
// LEAD_S along, whatever their total, so there is no fixed finish: the
// markers along the side are real totals (10K, 20K ... or 50K, 100K ...).

export const LEAD_S = 240;
export const LANES = 3;
export const LANE_W = 1.5;
export const TRAIL_W = LANES * LANE_W;

// Where the trail is at s (x across, z along, y a gentle roll).
export function trailAt(s: number): { x: number; y: number; z: number } {
  return {
    x: Math.sin(s * 0.039) * 14 + Math.sin(s * 0.0144) * 10,
    y: Math.sin(s * 0.021) * 0.8,
    z: -s,
  };
}

// The direction along the trail at s, flat (x, z), unit length.
export function trailDir(s: number): { x: number; z: number } {
  const a = trailAt(s - 0.5);
  const b = trailAt(s + 0.5);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}

// A point lat units to the right of the trail's middle at s.
export function trailPoint(s: number, lat: number): { x: number; y: number; z: number } {
  const p = trailAt(s);
  const d = trailDir(s);
  // Right of travel: (-dz, dx) rotated; travel is roughly -z, so right is +x.
  return { x: p.x - d.z * lat, y: p.y, z: p.z + d.x * lat };
}

// Units of trail per point: the leader at LEAD_S.
export function scaleFor(leaderTotal: number): number {
  return LEAD_S / Math.max(1000, leaderTotal);
}

// Marker spacing in points: a round number giving about 6 to 12 along the
// way to the leader.
export function markerStep(leaderTotal: number): number {
  const steps = [1000, 2000, 5000, 10000, 20000, 25000, 50000, 100000, 200000, 250000, 500000, 1000000];
  for (const st of steps) if (leaderTotal / st <= 12) return st;
  return steps[steps.length - 1];
}

export function markerLabel(points: number): string {
  if (points >= 1_000_000) return `${+(points / 1_000_000).toFixed(1)}M`;
  return `${Math.round(points / 1000)}K`;
}

// Each runner's lane offset (lat), so two close together don't stand in
// each other: placed front to back, each takes the lane whose last runner is
// farthest behind it. ss in any order; returns lat for each, same order.
export function laneOffsets(ss: number[], gap = 2.2): number[] {
  const order = ss.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s);
  const slots = [0, -LANE_W, LANE_W, -LANE_W * 0.5, LANE_W * 0.5];
  const last = slots.map(() => Infinity);
  const out = new Array<number>(ss.length).fill(0);
  for (const { s, i } of order) {
    let best = 0;
    let bestGap = -Infinity;
    for (let k = 0; k < slots.length; k++) {
      const g = last[k] - s;
      // Prefer the middle three; the half lanes only when they're crowded.
      const score = (g >= gap ? 1000 : g) - (k >= 3 ? 0.5 : 0) - k * 0.01;
      if (score > bestGap) {
        bestGap = score;
        best = k;
      }
    }
    last[best] = s;
    out[i] = slots[best];
  }
  return out;
}

// Who gets a full hound and a name tag (the rest run as small tokens, so a
// Global of 60 stays cheap to draw): you, whom you chase, who chases you,
// the top 3 and the 3 either side of you. ids best first.
export function namedIds(ids: string[], me: string, extra: string[], around = 3): Set<string> {
  const out = new Set<string>();
  const at = ids.indexOf(me);
  ids.slice(0, 3).forEach((id) => out.add(id));
  if (at >= 0) for (let k = Math.max(0, at - around); k <= Math.min(ids.length - 1, at + around); k++) out.add(ids[k]);
  for (const id of extra) if (ids.includes(id)) out.add(id);
  return out;
}

// Minutes of brisk walking for a number of Move points (100 a minute, as the
// Move board says).
export function walkMinutes(points: number): number {
  return Math.max(1, Math.round(points / 100));
}
