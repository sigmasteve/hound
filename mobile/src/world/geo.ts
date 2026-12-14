// Walk Around the World (0402): the pack walks one route round the globe,
// city by city, and everyone's miles move it. The route lives on the server
// (`world_stops`), handed over by `world_state`; this is the geometry the
// map (WorldMap.tsx) and the globe (globeWorld.ts) share: where the pack is
// between two stops, the great circle between them, and a country's flag.

export interface WorldStop {
  no: number;
  city: string;
  // ISO 3166 two letters (the flag) and three (the shape in worldShapes.ts;
  // null where the map has none, like Singapore).
  country: string;
  a3: string | null;
  countryName: string;
  lon: number;
  lat: number;
  landmark: string;
  // A big country: a push to everyone when the pack gets there.
  big: boolean;
  // Miles from the start in this challenge (the route's share times its goal).
  at: number;
  reachedDay: number | null;
  reachedAt: string | null;
}

export type LonLat = { lon: number; lat: number };

const R = Math.PI / 180;

function toXYZ(p: LonLat): [number, number, number] {
  const la = p.lat * R;
  const lo = p.lon * R;
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
}

function fromXYZ(v: [number, number, number]): LonLat {
  return { lon: Math.atan2(v[1], v[0]) / R, lat: Math.asin(Math.max(-1, Math.min(1, v[2]))) / R };
}

// The point t (0..1) of the way along the great circle from a to b.
export function slerp(a: LonLat, b: LonLat, t: number): LonLat {
  const p = toXYZ(a);
  const q = toXYZ(b);
  const d = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  if (d < 1e-9) return a;
  const s1 = Math.sin((1 - t) * d) / Math.sin(d);
  const s2 = Math.sin(t * d) / Math.sin(d);
  return fromXYZ([s1 * p[0] + s2 * q[0], s1 * p[1] + s2 * q[1], s1 * p[2] + s2 * q[2]]);
}

// Where the pack is: on the leg from stops[leg] to stops[leg + 1], k of the
// way, at that point on the globe.
export function packAt(stops: WorldStop[], total: number): { leg: number; k: number; at: LonLat } {
  if (stops.length < 2) return { leg: 0, k: 0, at: stops[0] ?? { lon: 0, lat: 0 } };
  if (total >= stops[stops.length - 1].at) {
    const e = stops[stops.length - 1];
    return { leg: stops.length - 2, k: 1, at: e };
  }
  let leg = 0;
  for (let i = 0; i < stops.length - 1; i++) if (stops[i].at <= total) leg = i;
  const a = stops[leg];
  const b = stops[leg + 1];
  const k = b.at > a.at ? Math.max(0, Math.min(1, (total - a.at) / (b.at - a.at))) : 0;
  return { leg, k, at: slerp(a, b, k) };
}

// The route as points along great circles, `per` a leg, up to `upto` miles
// (the whole route without it).
export function routePoints(stops: WorldStop[], per = 24, upto?: number): LonLat[] {
  const out: LonLat[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    for (let j = 0; j <= per; j++) {
      const t = j / per;
      if (upto != null && a.at + (b.at - a.at) * t > upto) {
        out.push(packAt(stops, upto).at);
        return out;
      }
      if (j > 0 || i === 0) out.push(slerp(a, b, t));
    }
  }
  return out;
}

// 🇺🇸 from "US".
export function flagOf(a2: string): string {
  if (!/^[A-Za-z]{2}$/.test(a2)) return '🏳️';
  const up = a2.toUpperCase();
  return String.fromCodePoint(0x1f1e6 + up.charCodeAt(0) - 65, 0x1f1e6 + up.charCodeAt(1) - 65);
}
