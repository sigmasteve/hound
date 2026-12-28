// The workout share video's route (Steve, Dec 2026: "Is there a way to follow a
// path and have my Hound run the purple line"): the share card's trimmed route
// (route.ts: never the first or last 322 m) made into a path the hound can run
// in the video. Pure, so it's tested without three.js.
//
// - Scaled so its longest side is SPAN metres in the 3D world, so a 1 km loop
//   and a half marathon both fill the picture.
// - GPS wobble: walked at an even step and smoothed twice over about 12 m, so
//   the hound runs a calm line and laps of one path lie on top of each other.
// - Pauses add no points (flatRoute drops points under 2 m apart), and a gap
//   with no fixes is a straight stretch, rounded off by the smoothing.
// - Laps: a route that goes round the same loop more than LAPS_FROM times (a
//   run at a track, laps of a park) shows the whole line, but the hound runs
//   only its last lap and a quarter, as the Track video does, so it doesn't
//   spin round a dozen times in eleven seconds.

export const SPAN = 200;
const STEP = 1.5;
const SMOOTH_R = 4;
const LAPS_FROM = 2.5;
const SHOW_LAPS = 1.25;

export interface VideoRoute {
  // The smoothed path, an even STEP apart, in world metres around (0, 0).
  pts: { x: number; z: number }[];
  // Metres along the path at each point, and the whole length.
  cum: number[];
  length: number;
  // Where along the path the hound starts (0, or the last lap and a quarter).
  from: number;
  // How many times the path goes round its own outline (about 1 for a loop or
  // an out-and-back, n for n laps).
  laps: number;
}

function hullPerimeter(p: { x: number; z: number }[]): number {
  const s = [...p].sort((a, b) => a.x - b.x || a.z - b.z);
  if (s.length < 3) return 0;
  const cross = (o: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lower: typeof s = [];
  for (const q of s) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: typeof s = [];
  for (let i = s.length - 1; i >= 0; i--) {
    const q = s[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  const h = lower.slice(0, -1).concat(upper.slice(0, -1));
  let per = 0;
  for (let i = 0; i < h.length; i++) {
    const a = h[i];
    const b = h[(i + 1) % h.length];
    per += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return per;
}

function cumulative(p: { x: number; z: number }[]): number[] {
  const c = [0];
  for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z));
  return c;
}

// The same line, a point every `step` metres along it.
function resample(p: { x: number; z: number }[], step: number): { x: number; z: number }[] {
  const c = cumulative(p);
  const total = c[c.length - 1];
  const out: { x: number; z: number }[] = [];
  let j = 0;
  for (let d = 0; d <= total; d += step) {
    while (j < c.length - 2 && c[j + 1] < d) j++;
    const seg = c[j + 1] - c[j] || 1;
    const k = Math.min(1, Math.max(0, (d - c[j]) / seg));
    out.push({ x: p[j].x + (p[j + 1].x - p[j].x) * k, z: p[j].z + (p[j + 1].z - p[j].z) * k });
  }
  const last = p[p.length - 1];
  const end = out[out.length - 1];
  if (!end || Math.hypot(last.x - end.x, last.z - end.z) > step / 4) out.push({ ...last });
  return out;
}

function smooth(p: { x: number; z: number }[], r: number): { x: number; z: number }[] {
  return p.map((_, i) => {
    const a = Math.max(0, i - r);
    const b = Math.min(p.length - 1, i + r);
    let x = 0;
    let z = 0;
    for (let k = a; k <= b; k++) {
      x += p[k].x;
      z += p[k].z;
    }
    return { x: x / (b - a + 1), z: z / (b - a + 1) };
  });
}

// The route (flat metres, from flatRoute(trimRoute(...))) ready for the video,
// or null when there's too little of it to run.
export function videoRoute(route: { x: number; z: number }[]): VideoRoute | null {
  if (route.length < 2) return null;
  const xs = route.map((p) => p.x);
  const zs = route.map((p) => p.z);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  if (span < 20) return null;
  const k = SPAN / span;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cz = (Math.max(...zs) + Math.min(...zs)) / 2;
  const scaled = route.map((p) => ({ x: (p.x - cx) * k, z: (p.z - cz) * k }));
  const pts = smooth(smooth(resample(scaled, STEP), SMOOTH_R), SMOOTH_R);
  const cum = cumulative(pts);
  const length = cum[cum.length - 1];
  const per = hullPerimeter(pts);
  const laps = per > 0 ? length / per : 1;
  const from = laps > LAPS_FROM ? Math.max(0, length - SHOW_LAPS * per) : 0;
  return { pts, cum, length, from, laps };
}

// Where the hound is at d metres along, and which way it faces (radians about
// y, as three.js's rotation.y with +z forward), looking `ahead` metres either
// side so a kink in the line doesn't flick it round.
export function routeAt(r: VideoRoute, d: number, ahead = 6): { x: number; z: number; a: number } {
  const pos = (m: number) => {
    const q = Math.min(r.length, Math.max(0, m));
    let lo = 0;
    let hi = r.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (r.cum[mid] <= q) lo = mid;
      else hi = mid;
    }
    const seg = r.cum[hi] - r.cum[lo] || 1;
    const k = (q - r.cum[lo]) / seg;
    return { x: r.pts[lo].x + (r.pts[hi].x - r.pts[lo].x) * k, z: r.pts[lo].z + (r.pts[hi].z - r.pts[lo].z) * k };
  };
  const p = pos(d);
  const b = pos(d - ahead);
  const f = pos(d + ahead);
  return { x: p.x, z: p.z, a: Math.atan2(f.x - b.x, f.z - b.z) };
}

// The path's points from a to b metres along (for the trail), at most `max`.
export function routeSlice(r: VideoRoute, a: number, b: number, max = 500): { x: number; z: number }[] {
  if (b - a <= 0) return [];
  const n = Math.max(2, Math.min(max, Math.ceil((b - a) / STEP)));
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const q = routeAt(r, a + ((b - a) * i) / n, 0);
    out.push({ x: q.x, z: q.z });
  }
  return out;
}
