// A route for a public picture (Steve, Dec 2026, WS2 on the design canvas):
// where someone starts and finishes is often home, so the share card's route
// (its picture and its video) loses every point within 322 m, in a straight
// line, of where it started and of where it ended, the same rule as the
// friends' feed (0433's social_trim_route, on the server). A walk that never
// goes 322 m from home leaves nothing, and then there's no Route picture at
// all. (It first trimmed 322 m along the path, and only a sixth of a short
// one, which kept the middle of a walk round the house.) Pure.

const R = 6371000;

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function trimRoute<T extends { lat: number; lng: number }>(pts: T[], trimM = 322): T[] {
  if (pts.length < 2) return [];
  let a = 0;
  while (a < pts.length && metres(pts[0], pts[a]) < trimM) a++;
  let b = pts.length - 1;
  while (b >= 0 && metres(pts[pts.length - 1], pts[b]) < trimM) b--;
  return b - a >= 1 ? pts.slice(a, b + 1) : [];
}

// Flat x / z in metres around the route's middle (x east, z south), for the 3D picture.
export function flatRoute(pts: { lat: number; lng: number }[]): { x: number; z: number }[] {
  if (!pts.length) return [];
  const lat0 = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
  const lng0 = pts.reduce((s, p) => s + p.lng, 0) / pts.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const out: { x: number; z: number }[] = [];
  for (const p of pts) {
    const q = { x: ((p.lng - lng0) * Math.PI * R * k) / 180, z: (-(p.lat - lat0) * Math.PI * R) / 180 };
    const last = out[out.length - 1];
    if (!last || Math.hypot(q.x - last.x, q.z - last.z) >= 2) out.push(q);
  }
  return out;
}
