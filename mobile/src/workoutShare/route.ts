// A route for a public picture (Steve, Dec 2026, WS2 on the design canvas):
// where someone starts and finishes is often home, so the share card's route
// loses its first and last stretch, like the friends' feed (0433's
// social_trim_route, 322 m), and never more than a sixth of the route at each
// end. Pure.

const R = 6371000;

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function trimRoute<T extends { lat: number; lng: number }>(pts: T[], trimM = 322): T[] {
  if (pts.length < 3) return pts;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + metres(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1];
  const cut = Math.min(trimM, total / 6);
  const kept = pts.filter((_, i) => cum[i] >= cut && cum[i] <= total - cut);
  return kept.length >= 2 ? kept : pts.slice(Math.floor(pts.length / 3), Math.ceil((pts.length * 2) / 3) + 1);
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
