// Bone Pile's tile faces (0395's 34-tile set), as shapes, pure: no three.js,
// so boneWorld paints them into its atlas and a test can time the painting.
//
// Each face is drawn in a 24-unit icon box, y down; a suit or honor tile uses
// a little above and below it too (-3 to 27: the tile is taller than wide).
// FACES' order (rules.ts's faceInfo): Bones 1-9, Paws 1-9, Balls 1-9, the
// doghouses N E S W, the collars red green gold, the seasons spring summer
// autumn winter, the treats biscuit cheese carrot apple. The seasons' and
// treats' frames are coloured, so a player sees they're the ones that match
// any of their kind. Each face has a tint behind it by kind (bg: the suits
// amber, lavender, mint) and the number and picture fill most of the face, so
// a tile reads at about 28 points wide on a small phone (Steve, Dec 2026, BP3
// on the design canvas: players found the tiles hard to see); the shapes still
// tell the suits apart without the colour.

import { FACE_COUNT, faceInfo } from './rules';

export type Sdf = (x: number, y: number) => number;
export type Part = { d: Sdf; col: string; shadow?: boolean };
// The frame round the face: its colour and how strong.
export type FaceArt = { parts: Part[]; frame?: { col: string; a: number; w: number }; bg?: string };

export const circ = (cx: number, cy: number, r: number): Sdf => (x, y) => Math.hypot(x - cx, y - cy) - r;
export const ell =
  (cx: number, cy: number, rx: number, ry: number): Sdf =>
  (x, y) =>
    (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
const ring = (cx: number, cy: number, r: number, w: number): Sdf => (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - w;
function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  let t = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
// A filled polygon [x0, y0, x1, y1, ...].
export const poly =
  (p: number[]): Sdf =>
  (x, y) => {
    let d = Infinity;
    let inside = false;
    const n = p.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = p[i * 2];
      const yi = p[i * 2 + 1];
      const xj = p[j * 2];
      const yj = p[j * 2 + 1];
      d = Math.min(d, segDist(x, y, xi, yi, xj, yj));
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside ? -d : d;
  };
// A stroke along a polyline, w its half width.
export const line =
  (p: number[], w: number): Sdf =>
  (x, y) => {
    let d = Infinity;
    for (let i = 0; i + 3 < p.length; i += 2) d = Math.min(d, segDist(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]));
    return d - w;
  };
export const union =
  (...s: Sdf[]): Sdf =>
  (x, y) => {
    let d = Infinity;
    for (const f of s) d = Math.min(d, f(x, y));
    return d;
  };
export const cut = (a: Sdf, b: Sdf): Sdf => (x, y) => Math.max(a(x, y), -b(x, y));
export const within = (a: Sdf, b: Sdf): Sdf => (x, y) => Math.max(a(x, y), b(x, y));
const curve = (f: (s: number) => [number, number], n = 16): number[] => {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(...f(i / n));
  return out;
};
// A shape drawn in the 24 box, scaled by s about its middle and moved to (cx, cy).
const place =
  (d: Sdf, s: number, cx: number, cy: number): Sdf =>
  (x, y) =>
    d((x - cx) / s + 12, (y - cy) / s + 12) * s;
// A part list placed the same way.
const placed = (parts: Part[], s: number, cx: number, cy: number): Part[] => parts.map((p) => ({ ...p, d: place(p.d, s, cx, cy) }));
// A polyline in a w x h box at (x0, y0), from points in 0..1.
const inBox = (p: number[], x0: number, y0: number, w: number, h: number): number[] => p.map((v, i) => (i % 2 ? y0 + v * h : x0 + v * w));

// ── The icons (in the 24 box) ──

function boneShape(): Sdf {
  const u = [Math.SQRT1_2, Math.SQRT1_2];
  const p = [Math.SQRT1_2, -Math.SQRT1_2];
  const A = [8.2, 8.2];
  const B = [15.8, 15.8];
  const k = (P: number[], s: number, side: number) => circ(P[0] + u[0] * 0.7 * s + p[0] * 1.45 * side, P[1] + u[1] * 0.7 * s + p[1] * 1.45 * side, 1.95);
  return union(line([A[0], A[1], B[0], B[1]], 1.3), k(A, -1, 1), k(A, -1, -1), k(B, 1, 1), k(B, 1, -1));
}
const SUIT_COL = { bones: '#c98a3a', paws: '#6b5fd6', balls: '#2fa36b' } as const;
const NUM_COL = { bones: '#8a4a0c', paws: '#3b2db0', balls: '#0f6a3e' } as const;
const BG_COL = { bones: '#f5d39e', paws: '#d9d1fa', balls: '#bfe9d0' } as const;
function suitIcon(suit: 'bones' | 'paws' | 'balls'): Part[] {
  if (suit === 'bones') return [{ d: boneShape(), col: SUIT_COL.bones, shadow: true }];
  if (suit === 'paws')
    return [{ d: union(ell(12, 15.5, 4.2, 3.4), circ(7, 10.5, 1.9), circ(10, 7.3, 1.9), circ(14, 7.3, 1.9), circ(17, 10.5, 1.9)), col: SUIT_COL.paws, shadow: true }];
  const ball = circ(12, 12, 7);
  return [
    { d: ball, col: SUIT_COL.balls, shadow: true },
    { d: within(union((x, y) => Math.abs(Math.hypot(x - 4.7, y - 12) - 3.85) - 0.55, (x, y) => Math.abs(Math.hypot(x - 19.3, y - 12) - 3.85) - 0.55), ball), col: '#ffffff' },
  ];
}
function houseIcon(): Part[] {
  return [
    { d: union(poly([5, 12, 12, 5.6, 19, 12, 19, 19, 5, 19]), poly([15.2, 8.4, 15.2, 6, 17, 6, 17, 10])), col: '#d1423a', shadow: true },
    { d: union(poly([10, 19, 10, 15.5, 14, 15.5, 14, 19]), circ(12, 15.5, 2)), col: '#fff6e8' },
  ];
}

// ── Numbers and letters, as strokes in 0..1 boxes ──

const DIGITS: Record<number, number[][]> = {
  1: [[0.28, 0.2, 0.55, 0, 0.55, 1], [0.25, 1, 0.85, 1]],
  2: [[0.12, 0.25, 0.3, 0.03, 0.7, 0.03, 0.88, 0.25, 0.84, 0.46, 0.12, 1, 0.9, 1]],
  3: [[0.12, 0.05, 0.88, 0.05, 0.45, 0.43, 0.72, 0.48, 0.9, 0.7, 0.75, 0.95, 0.4, 1, 0.1, 0.9]],
  4: [[0.7, 1, 0.7, 0, 0.08, 0.68, 0.95, 0.68]],
  5: [[0.85, 0.02, 0.2, 0.02, 0.15, 0.45, 0.5, 0.38, 0.85, 0.55, 0.86, 0.8, 0.62, 1, 0.3, 1, 0.1, 0.9]],
  6: [[0.8, 0.05, 0.42, 0.15, 0.15, 0.55, 0.15, 0.8, 0.35, 1, 0.68, 1, 0.88, 0.8, 0.85, 0.6, 0.62, 0.47, 0.32, 0.5, 0.15, 0.66]],
  7: [[0.1, 0.02, 0.9, 0.02, 0.4, 1]],
};
DIGITS[9] = DIGITS[6].map((p) => p.map((v) => 1 - v));
function digit(n: number, x0: number, y0: number, w: number, h: number, hw: number): Sdf {
  if (n === 8) {
    const cx = x0 + w / 2;
    return union(ring(cx, y0 + h * 0.26, h * 0.235, hw), ring(cx, y0 + h * 0.72, h * 0.28, hw));
  }
  return union(...DIGITS[n].map((p) => line(inBox(p, x0, y0, w, h), hw)));
}
const LETTERS: Record<string, number[][]> = {
  N: [[0.05, 1, 0.05, 0, 0.95, 1, 0.95, 0]],
  E: [[0.9, 0, 0.1, 0, 0.1, 1, 0.9, 1], [0.1, 0.5, 0.75, 0.5]],
  S: [[0.88, 0.12, 0.62, 0, 0.32, 0, 0.1, 0.18, 0.18, 0.4, 0.82, 0.6, 0.9, 0.82, 0.68, 1, 0.32, 1, 0.08, 0.88]],
  W: [[0, 0, 0.25, 1, 0.5, 0.38, 0.75, 1, 1, 0]],
};
const letter = (ch: string, x0: number, y0: number, w: number, h: number, hw: number): Sdf => union(...LETTERS[ch].map((p) => line(inBox(p, x0, y0, w, h), hw)));

// ── The seasons and treats ──

function petals(cx: number, cy: number, r: number, pr: number, n: number): Sdf {
  const out: Sdf[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    out.push(circ(cx + Math.cos(a) * r, cy + Math.sin(a) * r, pr));
  }
  return union(...out);
}
function seasonArt(which: 'spring' | 'summer' | 'autumn' | 'winter'): Part[] {
  switch (which) {
    case 'spring':
      return [
        { d: line([12, 14, 12, 23], 0.7), col: '#3f8f47' },
        { d: ell(15, 19.5, 2.6, 1.2), col: '#58a35a' },
        { d: petals(12, 9.5, 3.6, 2.7, 5), col: '#ec7fb0', shadow: true },
        { d: circ(12, 9.5, 2.1), col: '#f4c542' },
      ];
    case 'summer': {
      const rays: Sdf[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        rays.push(line([12 + Math.cos(a) * 7.2, 12 + Math.sin(a) * 7.2, 12 + Math.cos(a) * 10, 12 + Math.sin(a) * 10], 0.85));
      }
      return [
        { d: union(...rays), col: '#f0a52a', shadow: true },
        { d: circ(12, 12, 5.6), col: '#f4c542', shadow: true },
      ];
    }
    case 'autumn': {
      // A lens of two circles, tipped over, with its stem and veins.
      const tip = (d: Sdf): Sdf => (x, y) => {
        const a = -0.5;
        const dx = x - 12;
        const dy = y - 12;
        return d(12 + dx * Math.cos(a) - dy * Math.sin(a), 12 + dx * Math.sin(a) + dy * Math.cos(a));
      };
      return [
        { d: tip(within(circ(6.2, 11, 9), circ(17.8, 11, 9))), col: '#d8642a', shadow: true },
        { d: tip(union(line([12, 4.5, 12, 22.5], 0.5), line([12, 10, 15, 7.5], 0.35), line([12, 10, 9, 7.5], 0.35), line([12, 14, 15.2, 11.5], 0.35), line([12, 14, 8.8, 11.5], 0.35))), col: '#8a3d16' },
      ];
    }
    case 'winter': {
      const arms: Sdf[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        arms.push(line([12, 12, 12 + c * 9, 12 + s * 9], 0.75));
        const bx = 12 + c * 5.6;
        const by = 12 + s * 5.6;
        for (const k of [-1, 1]) {
          const b = a + k * 0.75;
          arms.push(line([bx, by, bx + Math.cos(b) * 2.8, by + Math.sin(b) * 2.8], 0.6));
        }
      }
      return [{ d: union(...arms), col: '#4a9fd8', shadow: true }];
    }
  }
}
function treatArt(which: 'biscuit' | 'cheese' | 'carrot' | 'apple'): Part[] {
  switch (which) {
    case 'biscuit': {
      const rr: Sdf = (x, y) => {
        const qx = Math.abs(x - 12) - 6.5;
        const qy = Math.abs(y - 12) - 4.6;
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 2;
      };
      return [
        { d: rr, col: '#c88a4a', shadow: true },
        { d: union(circ(8.5, 10, 0.8), circ(12, 9, 0.8), circ(15.5, 10, 0.8), circ(10, 14, 0.8), circ(14, 14, 0.8)), col: '#8a5524' },
      ];
    }
    case 'cheese':
      return [
        { d: cut(poly([4, 18, 20, 18, 20, 8, 4, 18]), union(circ(15, 14, 1.5), circ(18, 11.2, 1), circ(11, 16.4, 1.1))), col: '#f2c440', shadow: true },
        { d: poly([4, 18, 20, 8, 20, 10.2, 7.6, 18]), col: '#e0a92e' },
      ];
    case 'carrot':
      return [
        { d: union(ell(14.4, 5.8, 1.1, 3.2), ell(11.6, 6.2, 1.1, 3), ell(13, 5, 1, 3.4)), col: '#3f8f47' },
        { d: poly([9.5, 9, 16.5, 9, 13, 22]), col: '#ee7b2a', shadow: true },
        { d: union(line([10.6, 12.5, 12.6, 12.5], 0.35), line([13.4, 15.5, 15.2, 15.5], 0.35), line([11.6, 18.5, 13.3, 18.5], 0.35)), col: '#c55a17' },
      ];
    case 'apple':
      return [
        { d: union(circ(10, 14, 5.6), circ(14, 14, 5.6), circ(12, 17, 5)), col: '#d8423a', shadow: true },
        { d: line([12, 9.5, 12.8, 5.5], 0.6), col: '#6b4524' },
        { d: ell(15.4, 6.6, 2.4, 1.1), col: '#58a35a' },
      ];
  }
}

// ── Each face ──

export function faceArt(f: number): FaceArt {
  const info = faceInfo(f);
  switch (info.kind) {
    case 'suit':
      return {
        bg: BG_COL[info.suit],
        parts: [{ d: digit(info.n, 6.2, -2.4, 11.6, 12.6, 1.75), col: NUM_COL[info.suit] }, ...placed(suitIcon(info.suit), 1.0, 12, 19.4)],
      };
    case 'house':
      return { bg: '#fbe1dc', parts: [{ d: letter(info.dir, 6.2, -2.4, 11.6, 11, 1.7), col: '#2c2a3a' }, ...placed(houseIcon(), 1.0, 12, 19.4)] };
    case 'collar': {
      const col = { red: '#d1423a', green: '#2fa36b', gold: '#d9a020' }[info.color];
      return {
        bg: '#ece9f2',
        parts: placed([
          { d: (x, y) => Math.abs(Math.hypot((x - 12) / 8.5, (y - 10) / 6.2) - 1) * 6.2 - 1.6, col, shadow: true },
          { d: union(circ(6, 7.6, 0.55), circ(9.5, 4.6, 0.55), circ(14.5, 4.6, 0.55), circ(18, 7.6, 0.55)), col: '#f4e7c8' },
          { d: line([12, 16.2, 12, 18.2], 0.45), col: '#9a9aa8' },
          { d: circ(12, 21, 3), col: '#e8c04a', shadow: true },
          { d: petals(12, 21.2, 0.95, 0.55, 4), col: '#a8801c' },
        ], 1.05, 12, 12),
      };
    }
    case 'season':
      return { bg: '#d4f0ec', parts: placed(seasonArt(info.which), 1.08, 12, 12), frame: { col: '#2a9d8f', a: 0.9, w: 2.6 } };
    case 'treat':
      return { bg: '#fadbe8', parts: placed(treatArt(info.which), 1.15, 12, 12), frame: { col: '#d65a96', a: 0.9, w: 2.6 } };
  }
}

export const ALL_FACES = (): FaceArt[] => Array.from({ length: FACE_COUNT }, (_, f) => faceArt(f));
