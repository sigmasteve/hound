import * as THREE from 'three';
import { boxUV, woodTint } from '../three/texKit';
import { isFree, type Cell } from './rules';
import { DEFAULT_INSETS, TABLE, TILE, cellPos, fitCamera, fitPoints, pileFrame, type CamFit, type Insets, type PileFrame } from './geom';

// Bone Pile's world (0390; mock-up: the "Bone Pile in 3D" row): a pile of
// tiles on a card table, seen from in front and above. Plain three.js,
// driven a frame at a time by BonePile3D (React Three Fiber), loaded only
// behind HAS_3D. The server deals; the screen tells the world what happened
// (setPile, clear, restore, reshuffle) and asks it what's under a finger
// (pick).
//
// The tiles are three InstancedMeshes (the bone-coloured base, the ivory
// top, the painted face) sharing one geometry each, so 144 tiles are three
// draws: no new geometry or material per tile (Fetch Trail's lesson). The
// nine faces are painted once a session into one atlas (a phone's 3D can't
// draw a canvas, so pixels) and each face instance reads its slot. A pair
// that's cleared leaves the instances and flies to the bowl as one of a few
// loose tiles kept for that (their own materials, so they can fade).

type V3 = { x: number; y: number; z: number };

const TW = TILE.w;
const TD = TILE.d;
const TT = TILE.h;
const LIFT = 0.18;
const CAP = 160;
const POOL = 6;
const FLY_S = 0.78;
const BACK_S = 0.5;
const HOP_S = 0.55;
const SHAKE_S = 0.4;

const C = {
  ivory: new THREE.Color('#fbf5e8'),
  ivoryDim: new THREE.Color('#d2c8b3'),
  ivorySel: new THREE.Color('#ffd9a6'),
  ivoryBad: new THREE.Color('#ffb9ab'),
  face: new THREE.Color('#ffffff'),
  faceDim: new THREE.Color('#c2b9a6'),
  faceSel: new THREE.Color('#fff0d8'),
  faceBad: new THREE.Color('#ffc2b6'),
};

// ── Painting (DataTextures, made once a session) ──

function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
// Value noise that tiles every `period` cells.
function vnoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const s = (t: number) => t * t * (3 - 2 * t);
  const w = (a: number) => ((a % period) + period) % period;
  const a = hash(w(xi), w(yi), seed);
  const b = hash(w(xi + 1), w(yi), seed);
  const c = hash(w(xi), w(yi + 1), seed);
  const d = hash(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy);
}
const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

function texFrom(data: Uint8Array, w: number, h: number, repeat = true): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// Blend a colour into a pixel buffer at coverage a (0..1).
function blend(data: Uint8Array, i: number, r: number, g: number, b: number, a: number) {
  if (a <= 0) return;
  const k = a > 1 ? 1 : a;
  data[i] = data[i] + (r - data[i]) * k;
  data[i + 1] = data[i + 1] + (g - data[i + 1]) * k;
  data[i + 2] = data[i + 2] + (b - data[i + 2]) * k;
}
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// ── The faces: shapes as distance functions in a 24-unit icon box ──

type Sdf = (x: number, y: number) => number;
const circ = (cx: number, cy: number, r: number): Sdf => (x, y) => Math.hypot(x - cx, y - cy) - r;
const ell = (cx: number, cy: number, rx: number, ry: number): Sdf => (x, y) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  let t = l ? ((x - ax) * dx + (y - ay) * dy) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
// A filled polygon [x0, y0, x1, y1, ...].
const poly =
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
const line =
  (p: number[], w: number): Sdf =>
  (x, y) => {
    let d = Infinity;
    for (let i = 0; i + 3 < p.length; i += 2) d = Math.min(d, segDist(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]));
    return d - w;
  };
const union =
  (...s: Sdf[]): Sdf =>
  (x, y) => {
    let d = Infinity;
    for (const f of s) d = Math.min(d, f(x, y));
    return d;
  };
const cut = (a: Sdf, b: Sdf): Sdf => (x, y) => Math.max(a(x, y), -b(x, y));
const within = (a: Sdf, b: Sdf): Sdf => (x, y) => Math.max(a(x, y), b(x, y));
const curve = (f: (s: number) => [number, number], n = 16): number[] => {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(...f(i / n));
  return out;
};

type Part = { d: Sdf; col: string; shadow?: boolean };

function boneShape(): Sdf {
  const u = [Math.SQRT1_2, Math.SQRT1_2];
  const p = [Math.SQRT1_2, -Math.SQRT1_2];
  const A = [8.2, 8.2];
  const B = [15.8, 15.8];
  const k = (P: number[], s: number, side: number) => circ(P[0] + u[0] * 0.7 * s + p[0] * 1.45 * side, P[1] + u[1] * 0.7 * s + p[1] * 1.45 * side, 1.95);
  return union(line([A[0], A[1], B[0], B[1]], 1.3), k(A, -1, 1), k(A, -1, -1), k(B, 1, 1), k(B, 1, -1));
}
function heartShape(): number[] {
  return curve((s) => {
    const t = s * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    return [12 + x * 0.42, 12.4 - y * 0.42];
  }, 60);
}

// FACES' order: bone, paw, ball, house, bowl, heart, star, moon, stick.
function faceParts(): Part[][] {
  const ball = circ(12, 12, 7);
  return [
    [{ d: boneShape(), col: '#c98a3a', shadow: true }],
    [{ d: union(ell(12, 15.5, 4.2, 3.4), circ(7, 10.5, 1.9), circ(10, 7.3, 1.9), circ(14, 7.3, 1.9), circ(17, 10.5, 1.9)), col: '#6b5fd6', shadow: true }],
    [
      { d: ball, col: '#2fa36b', shadow: true },
      { d: within(union((x, y) => Math.abs(Math.hypot(x - 4.7, y - 12) - 3.85) - 0.55, (x, y) => Math.abs(Math.hypot(x - 19.3, y - 12) - 3.85) - 0.55), ball), col: '#ffffff' },
    ],
    [
      { d: union(poly([5, 12, 12, 5.6, 19, 12, 19, 19, 5, 19]), poly([15.2, 8.4, 15.2, 6, 17, 6, 17, 10])), col: '#d1423a', shadow: true },
      { d: union(poly([10, 19, 10, 15.5, 14, 15.5, 14, 19]), circ(12, 15.5, 2)), col: '#fff6e8' },
    ],
    [
      { d: poly([4, 12, 20, 12, 18, 18, 6, 18]), col: '#1f7fb8', shadow: true },
      { d: union(line(curve((s) => [8 + 4 * s, 9.2 - 1.8 * Math.sin(Math.PI * s)]), 0.7), line(curve((s) => [12 + 4 * s, 9.2 - 1.8 * Math.sin(Math.PI * s)]), 0.7)), col: '#1f7fb8' },
      { d: line([8.6, 14.6, 15.4, 14.6], 0.55), col: '#9fd3f2' },
    ],
    [{ d: poly(heartShape()), col: '#e0559a', shadow: true }],
    [{ d: poly([12, 4.5, 14.3, 9.2, 19.5, 10, 15.7, 13.6, 16.6, 18.7, 12, 16.3, 7.4, 18.7, 8.3, 13.6, 4.5, 10, 9.7, 9.2]), col: '#e0a92e', shadow: true }],
    [{ d: cut(circ(12.95, 12.06, 7.5), circ(17.25, 10.75, 6)), col: '#5a4fb0', shadow: true }],
    [
      { d: union(line([5.2, 18, 18.4, 5.4], 0.85), line([11.2, 12.2, 8.2, 8.4], 0.6)), col: '#8a5a2b', shadow: true },
      { d: ell(7.7, 7.6, 1.5, 0.8), col: '#58a35a' },
    ],
  ];
}

// The atlas: 3 x 3 slots of 192 x 256 (a tile face's shape), one per face.
const SW = 192;
const SH = 256;
const AW = SW * 3;
const AH = SH * 3;
const ICON_S = 9;
let atlas: THREE.DataTexture | null = null;
function faceAtlas(): THREE.DataTexture {
  if (atlas) return atlas;
  const data = new Uint8Array(AW * AH * 4);
  // Ivory with a fine grain along the tile, everywhere (so mipmaps never
  // bleed one slot's picture into another).
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const i = (y * AW + x) * 4;
      const n = (hash(x, y, 3) - 0.5) * 9 + Math.sin(x * 0.55 + vnoise(x / 24, y / 6, 999, 5) * 7) * 2.2;
      data[i] = clamp255(250 + n);
      data[i + 1] = clamp255(244 + n);
      data[i + 2] = clamp255(230 + n * 0.8);
      data[i + 3] = 255;
    }
  const parts = faceParts();
  parts.forEach((list, f) => {
    const sx = (f % 3) * SW;
    const sy = Math.floor(f / 3) * SH;
    // A soft engraved frame.
    const fi = 13;
    const fw = 4.5;
    for (let y = 0; y < SH; y++)
      for (let x = 0; x < SW; x++) {
        const dx = Math.min(Math.abs(x + 0.5 - fi), Math.abs(SW - x - 0.5 - fi));
        const dy = Math.min(Math.abs(y + 0.5 - fi), Math.abs(SH - y - 0.5 - fi));
        const onV = dx < fw / 2 && y > fi - fw / 2 && y < SH - fi + fw / 2;
        const onH = dy < fw / 2 && x > fi - fw / 2 && x < SW - fi + fw / 2;
        if (onV || onH) blend(data, ((sy + y) * AW + sx + x) * 4, 150, 120, 70, 0.3);
      }
    // The picture: icon units to slot pixels. Row 0 is the tile's near edge
    // (v = 0), so the icon's top goes to the last rows.
    const ox = SW / 2 - 12 * ICON_S;
    const oy = SH / 2 - 12 * ICON_S;
    for (const part of list) {
      // Only where the shape is: a coarse look first.
      let x0 = 24;
      let x1 = 0;
      let y0 = 24;
      let y1 = 0;
      for (let v = 0; v <= 24; v += 0.5)
        for (let u = 0; u <= 24; u += 0.5)
          if (part.d(u, v) < 0.9) {
            x0 = Math.min(x0, u);
            x1 = Math.max(x1, u);
            y0 = Math.min(y0, v);
            y1 = Math.max(y1, v);
          }
      if (x1 < x0) continue;
      const px0 = Math.max(0, Math.floor(ox + (x0 - 1) * ICON_S));
      const px1 = Math.min(SW - 1, Math.ceil(ox + (x1 + 1) * ICON_S));
      const py0 = Math.max(0, Math.floor(oy + (y0 - 1) * ICON_S));
      const py1 = Math.min(SH - 1, Math.ceil(oy + (y1 + 1.4) * ICON_S));
      const [r, g, b] = rgb(part.col);
      for (let py = py0; py <= py1; py++)
        for (let px = px0; px <= px1; px++) {
          const u = (px + 0.5 - ox) / ICON_S;
          const v = (py + 0.5 - oy) / ICON_S;
          const i = ((sy + SH - 1 - py) * AW + sx + px) * 4;
          if (part.shadow) {
            const ds = part.d(u, v - 0.3);
            blend(data, i, 60, 40, 20, 0.22 * Math.min(1, Math.max(0, 0.5 - ds / 0.6)));
          }
          blend(data, i, r, g, b, 0.5 - part.d(u, v) * ICON_S);
        }
    }
  });
  atlas = texFrom(data, AW, AH, false);
  return atlas;
}

let feltTexture: THREE.DataTexture | null = null;
// Felt: a green with fibres and a few faint paw prints. 256 px a 4-unit tile.
function feltTex(): THREE.DataTexture {
  if (feltTexture) return feltTexture;
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const n = (hash(x, y, 11) - 0.5) * 18 + (vnoise(x / 32, y / 32, 8, 13) - 0.5) * 14 + (vnoise(x / 8, y / 8, 32, 17) - 0.5) * 6;
      data[i] = clamp255(24 + n);
      data[i + 1] = clamp255(86 + n);
      data[i + 2] = clamp255(72 + n * 0.8);
      data[i + 3] = 255;
    }
  // Fibres: short light strokes.
  for (let k = 0; k < 520; k++) {
    const x = hash(k, 1, 21) * S;
    const y = hash(k, 2, 21) * S;
    const a = hash(k, 3, 21) * Math.PI * 2;
    for (let s = 0; s < 7; s++) {
      const px = Math.floor(x + Math.cos(a) * s) & (S - 1);
      const py = Math.floor(y + Math.sin(a) * s) & (S - 1);
      blend(data, (py * S + px) * 4, 216, 255, 224, 0.07);
    }
  }
  // Paw prints, faint, at a slant.
  const paw = union(ell(0, 6, 9, 7.5), circ(-10, -4, 3.8), circ(-4, -11, 3.8), circ(4, -11, 3.8), circ(10, -4, 3.8));
  for (let k = 0; k < 3; k++) {
    const cx = 30 + hash(k, 5, 31) * (S - 60);
    const cy = 30 + hash(k, 6, 31) * (S - 60);
    const a = (hash(k, 7, 31) - 0.5) * 1.6;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let y = -24; y <= 24; y++)
      for (let x = -24; x <= 24; x++) {
        const u = x * ca + y * sa;
        const v = -x * sa + y * ca;
        const px = Math.floor(cx + x) & (S - 1);
        const py = Math.floor(cy + y) & (S - 1);
        blend(data, (py * S + px) * 4, 10, 52, 30, 0.2 * Math.min(1, Math.max(0, 0.5 - paw(u, v))));
      }
  }
  feltTexture = texFrom(data, S, S);
  return feltTexture;
}

let small: { ivory: THREE.DataTexture; base: THREE.DataTexture; vignette: THREE.DataTexture } | null = null;
function smallTex() {
  if (small) return small;
  const S = 64;
  const iv = new Uint8Array(S * S * 4);
  const bs = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const g = Math.sin(x * 0.7 + vnoise(x / 8, y / 3, 8, 41) * 6) * 3;
      const n = (hash(x, y, 43) - 0.5) * 7 + g;
      iv[i] = clamp255(250 + n);
      iv[i + 1] = clamp255(247 + n);
      iv[i + 2] = clamp255(240 + n);
      iv[i + 3] = 255;
      const m = (hash(x, y, 47) - 0.5) * 16 + (vnoise(x / 8, y / 8, 8, 49) - 0.5) * 18;
      bs[i] = bs[i + 1] = bs[i + 2] = clamp255(228 + m);
      bs[i + 3] = 255;
    }
  const V = 128;
  const vg = new Uint8Array(V * V * 4);
  for (let y = 0; y < V; y++)
    for (let x = 0; x < V; x++) {
      const i = (y * V + x) * 4;
      const r = Math.hypot((x - V / 2 + 0.5) / (V / 2), (y - V / 2 + 0.5) / (V / 2));
      const t = Math.min(1, Math.max(0, (r - 0.45) / 0.75));
      vg[i] = 0;
      vg[i + 1] = 10;
      vg[i + 2] = 8;
      vg[i + 3] = Math.round(255 * 0.6 * t * t * (3 - 2 * t));
    }
  small = { ivory: texFrom(iv, S, S), base: texFrom(bs, S, S), vignette: texFrom(vg, V, V, false) };
  return small;
}

// A box with rounded edges (three's RoundedBoxGeometry's idea, kept here so
// nothing loads from three's examples): a segmented unit box whose vertices
// are pushed onto rounded corners.
function roundedBox(w: number, h: number, d: number, seg: number, r: number): THREE.BufferGeometry {
  const s = seg * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, s, s, s);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const half = 0.5 / s;
  const bx = w / 2 - r;
  const by = h / 2 - r;
  const bz = d / 2 - r;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    v.set(x - Math.sign(x) * half, y - Math.sign(y) * half, z - Math.sign(z) * half).normalize();
    pos.setXYZ(i, bx * Math.sign(x) + v.x * r, by * Math.sign(y) + v.y * r, bz * Math.sign(z) + v.z * r);
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  return g;
}

// ── The world ──

type Tile = {
  cell: Cell;
  p: V3;
  face: number;
  live: boolean;
  free: boolean;
  away: boolean; // flying (drawn as a loose tile)
  lift: number;
  shake: number;
  hop: { t: number; delay: number; face: number; swapped: boolean; spin: number } | null;
};

type Loose = {
  g: THREE.Group;
  face: THREE.MeshStandardMaterial;
  mats: THREE.MeshStandardMaterial[];
  hull: THREE.MeshBasicMaterial;
  busy: boolean;
};
type Flight = { loose: Loose; tile: number; from: V3; to: V3; t: number; dur: number; delay: number; back: boolean; side: number };

export class BoneWorld {
  root = new THREE.Group();
  // The colour behind the table (the wrapper's background).
  readonly sky = '#16110d';

  private t = 0;
  private idle: boolean;
  private insets: Insets = { ...DEFAULT_INSETS };
  private cells: Cell[] = [];
  private tiles: Tile[] = [];
  private frame: PileFrame = pileFrame([]);
  private fitPts: [number, number, number][] = [];
  private fit: CamFit | null = null;
  private fitKey = '';
  private camera: THREE.Camera | null = null;
  private dirty = true;
  private colorsDirty = true;
  private sel = -1;
  private hints: [number, number] | null = null;
  private flights: Flight[] = [];
  private bowlBob = 0;

  // Shared shapes and materials (made once, freed in dispose).
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private texs: THREE.Texture[] = [];
  private baseGeo: THREE.BufferGeometry;
  private ivoryGeo: THREE.BufferGeometry;
  private faceGeo: THREE.BufferGeometry;
  private hullGeo: THREE.BufferGeometry;
  private rimGeo: THREE.BufferGeometry;
  private baseMat: THREE.MeshStandardMaterial;
  private ivoryMat: THREE.MeshStandardMaterial;
  private faceMat: THREE.MeshStandardMaterial;
  private baseI!: THREE.InstancedMesh;
  private ivoryI!: THREE.InstancedMesh;
  private faceI!: THREE.InstancedMesh;
  private faceOff!: THREE.InstancedBufferAttribute;
  private cap = 0;
  private selGlow: THREE.Group;
  private hintGlow: THREE.Group[];
  private glowMats: THREE.MeshBasicMaterial[] = [];
  private pool: Loose[] = [];
  private bowl: THREE.Group;
  private sun: THREE.DirectionalLight;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private ray = new THREE.Raycaster();

  constructor(opts: { idle?: boolean } = {}) {
    this.idle = !!opts.idle;
    const tx = smallTex();
    // Tiles: the base, the ivory top on it, the face just over its top.
    this.baseGeo = this.geo(roundedBox(TW, TT * 0.42, TD, 3, 0.1).translate(0, TT * 0.21, 0));
    this.ivoryGeo = this.geo(roundedBox(TW, TT * 0.6, TD, 3, 0.1).translate(0, TT * 0.7, 0));
    this.faceGeo = this.geo(new THREE.PlaneGeometry(TW * 0.86, TD * 0.88).rotateX(-Math.PI / 2).translate(0, TT + 0.004, 0));
    this.hullGeo = this.geo(roundedBox(TW + 0.12, TT + 0.06, TD + 0.12, 3, 0.14).translate(0, TT / 2, 0));
    this.rimGeo = this.geo(roundedBox(TW + 0.26, TT + 0.1, TD + 0.26, 3, 0.2).translate(0, TT / 2, 0));
    this.baseMat = this.mat(new THREE.MeshStandardMaterial({ color: '#c98a3a', roughness: 0.5, map: tx.base }));
    this.ivoryMat = this.mat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, map: tx.ivory }));
    this.faceMat = this.mat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, map: faceAtlas() }));
    // Each face instance reads its own slot of the atlas.
    this.faceMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 faceOff;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n\tvMapUv = vMapUv * (1.0 / 3.0) + faceOff;\n#endif');
    };
    this.faceMat.customProgramCacheKey = () => 'bonePileFace';
    this.makeInstances(CAP);

    this.selGlow = this.glow('#ff8a1e');
    this.hintGlow = [this.glow('#3fdc8a'), this.glow('#3fdc8a')];
    for (let k = 0; k < POOL; k++) this.pool.push(this.loose());

    this.buildTable();
    this.bowl = this.buildBowl();

    this.root.add(new THREE.HemisphereLight('#fff6e6', '#2a4a3a', 0.9));
    this.sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -9, right: 9, top: 10, bottom: -10, near: 1, far: 40 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.radius = 3;
    this.sun.shadow.normalBias = 0.02;
    this.root.add(this.sun, this.sun.target);
    this.placeSun();
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }
  private mat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  private makeInstances(cap: number) {
    for (const m of [this.baseI, this.ivoryI, this.faceI]) if (m) this.root.remove(m);
    this.baseI?.dispose();
    this.ivoryI?.dispose();
    this.faceI?.dispose();
    this.cap = cap;
    this.baseI = new THREE.InstancedMesh(this.baseGeo, this.baseMat, cap);
    this.ivoryI = new THREE.InstancedMesh(this.ivoryGeo, this.ivoryMat, cap);
    this.faceI = new THREE.InstancedMesh(this.faceGeo, this.faceMat, cap);
    this.faceOff = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    this.faceI.geometry = this.faceGeo;
    // The attribute lives on the geometry; one face mesh at a time owns it.
    this.faceGeo.setAttribute('faceOff', this.faceOff);
    for (const m of [this.baseI, this.ivoryI, this.faceI]) {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = m !== this.faceI;
      m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(m);
    }
    for (let i = 0; i < cap; i++) {
      this.ivoryI.setColorAt(i, C.ivory);
      this.faceI.setColorAt(i, C.face);
    }
  }

  private glow(color: string): THREE.Group {
    const g = new THREE.Group();
    const tint = this.mat(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false }));
    const rim = this.mat(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.BackSide }));
    this.glowMats.push(tint, rim);
    g.add(new THREE.Mesh(this.hullGeo, tint), new THREE.Mesh(this.rimGeo, rim));
    g.visible = false;
    this.root.add(g);
    return g;
  }

  private loose(): Loose {
    const base = this.mat(this.baseMat.clone());
    const ivory = this.mat(this.ivoryMat.clone());
    const map = faceAtlas().clone();
    map.repeat.set(1 / 3, 1 / 3);
    this.texs.push(map);
    const face = this.mat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, map }));
    const hull = this.mat(new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.BackSide }));
    const mats = [base, ivory, face];
    for (const m of mats) m.transparent = true;
    ivory.color.copy(C.ivory);
    const g = new THREE.Group();
    const parts: [THREE.BufferGeometry, THREE.Material, number][] = [
      [this.rimGeo, hull, 0],
      [this.baseGeo, base, 1],
      [this.ivoryGeo, ivory, 2],
      [this.faceGeo, face, 3],
    ];
    for (const [geo, m, order] of parts) {
      const mesh = new THREE.Mesh(geo, m);
      mesh.renderOrder = order;
      mesh.castShadow = order === 1 || order === 2;
      g.add(mesh);
    }
    g.visible = false;
    this.root.add(g);
    return { g, face, mats, hull, busy: false };
  }

  private buildTable() {
    const fw = TABLE.halfW * 2;
    const fd = TABLE.near + TABLE.far;
    const mid = (TABLE.near - TABLE.far) / 2;
    const felt = feltTex().clone();
    felt.repeat.set(fw / 4, fd / 4);
    this.texs.push(felt);
    const top = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(fw, fd).rotateX(-Math.PI / 2)), this.mat(new THREE.MeshStandardMaterial({ map: felt, roughness: 0.95 })));
    top.position.z = mid;
    top.receiveShadow = true;
    this.root.add(top);
    const vig = new THREE.Mesh(
      this.geo(new THREE.PlaneGeometry(fw, fd).rotateX(-Math.PI / 2)),
      this.mat(new THREE.MeshBasicMaterial({ map: smallTex().vignette, transparent: true, depthWrite: false })),
    );
    vig.position.set(0, 0.003, mid);
    vig.renderOrder = -1;
    this.root.add(vig);
    // The frame: wooden rails, grain along each (built along z, turned).
    const wood = tintTexOf(woodTint().map);
    this.texs.push(wood);
    const woodMat = this.mat(new THREE.MeshStandardMaterial({ color: '#a06a3c', roughness: 0.55, map: wood }));
    const trimMat = this.mat(new THREE.MeshStandardMaterial({ color: '#5e3a1e', roughness: 0.6, map: wood }));
    const F = TABLE.frame;
    const rail = (len: number, x: number, z: number, along: 'x' | 'z') => {
      const g = this.geo(boxUV(new THREE.BoxGeometry(F, 0.5, len), 1.2));
      const m = new THREE.Mesh(g, woodMat);
      m.position.set(x, 0.25, z);
      if (along === 'x') m.rotation.y = Math.PI / 2;
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
      const tg = this.geo(boxUV(new THREE.BoxGeometry(0.08, 0.12, len - F * 2 + 0.16), 1.2));
      const tm = new THREE.Mesh(tg, trimMat);
      const inward = along === 'x' ? (z > 0 ? -1 : 1) : x > 0 ? -1 : 1;
      if (along === 'x') {
        tm.rotation.y = Math.PI / 2;
        tm.position.set(x, 0.06, z + inward * (F / 2 + 0.04));
      } else tm.position.set(x + inward * (F / 2 + 0.04), 0.06, z);
      tm.receiveShadow = true;
      this.root.add(tm);
    };
    rail(fw + F * 2, 0, -TABLE.far - F / 2, 'x');
    rail(fw + F * 2, 0, TABLE.near + F / 2, 'x');
    rail(fd, -TABLE.halfW - F / 2, mid, 'z');
    rail(fd, TABLE.halfW + F / 2, mid, 'z');
  }

  private buildBowl(): THREE.Group {
    const g = new THREE.Group();
    const prof = [
      [0, 0.02],
      [0.6, 0.02],
      [0.68, 0.06],
      [0.8, 0.34],
      [0.84, 0.4],
      [0.78, 0.43],
      [0.66, 0.2],
      [0.58, 0.15],
      [0, 0.14],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const outer = new THREE.Mesh(this.geo(new THREE.LatheGeometry(prof, 36)), this.mat(new THREE.MeshStandardMaterial({ color: '#d1423a', roughness: 0.35, side: THREE.DoubleSide })));
    outer.castShadow = outer.receiveShadow = true;
    const inner = new THREE.Mesh(this.geo(new THREE.CircleGeometry(0.6, 32).rotateX(-Math.PI / 2)), this.mat(new THREE.MeshStandardMaterial({ color: '#8f2a24', roughness: 0.5 })));
    inner.position.y = 0.15;
    inner.receiveShadow = true;
    // A little bone in the bowl.
    const boneMat = this.mat(new THREE.MeshStandardMaterial({ color: '#f4ead6', roughness: 0.5 }));
    const bone = new THREE.Group();
    const shaft = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10).rotateZ(Math.PI / 2)), boneMat);
    bone.add(shaft);
    const knob = this.geo(new THREE.SphereGeometry(0.085, 10, 8));
    for (const [x, z] of [
      [-0.27, -0.06],
      [-0.27, 0.06],
      [0.27, -0.06],
      [0.27, 0.06],
    ]) {
      const k = new THREE.Mesh(knob, boneMat);
      k.position.set(x, 0, z);
      bone.add(k);
    }
    bone.position.set(0.05, 0.22, 0.05);
    bone.rotation.y = 0.6;
    bone.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    g.add(outer, inner, bone);
    this.root.add(g);
    return g;
  }

  private placeSun() {
    const cx = (this.frame.minX + this.frame.maxX) / 2;
    const cz = (this.frame.minZ + this.frame.maxZ) / 2;
    this.sun.position.set(cx - 4, 12, cz + 6);
    this.sun.target.position.set(cx, 0, cz);
  }

  // ── The screen's calls ──

  setInsets(i: Partial<Insets>) {
    this.insets = { ...this.insets, ...i };
    this.fitKey = '';
  }

  setIdle(on: boolean) {
    this.idle = on;
  }

  setPile(cells: Cell[], faces: number[], removed?: boolean[]) {
    for (const f of this.flights) this.land(f, true);
    this.flights = [];
    const same = cells.length === this.cells.length && cells.every((c, i) => c[0] === this.cells[i][0] && c[1] === this.cells[i][1] && c[2] === this.cells[i][2]);
    if (!same) {
      this.cells = cells.map((c) => [c[0], c[1], c[2]] as Cell);
      this.frame = pileFrame(this.cells);
      this.fitPts = fitPoints(this.cells, this.frame);
      this.fitKey = '';
      if (cells.length > this.cap) this.makeInstances(cells.length + 16);
      this.bowl.position.set(this.frame.bowl.x, 0, this.frame.bowl.z);
      this.placeSun();
    }
    this.tiles = this.cells.map((cell, i) => ({
      cell,
      p: cellPos(cell, this.frame),
      face: faces[i] ?? 0,
      live: !removed?.[i],
      free: false,
      away: false,
      lift: 0,
      shake: 0,
      hop: null,
    }));
    for (const m of [this.baseI, this.ivoryI, this.faceI]) m.count = this.tiles.length;
    this.tiles.forEach((t, i) => this.setFaceOff(i, t.face));
    this.sel = -1;
    this.hints = null;
    this.refreshFree();
    this.dirty = true;
  }

  // The tile under a point of the view (pixels from its top left), or -1.
  // A ray from the camera through the point meets the tiles' boxes and the
  // nearest wins: a tile's top face, or its front edge where that's in front.
  pick(x: number, y: number, w: number, h: number): number {
    if (this.idle || !this.camera || !this.tiles.length) return -1;
    this.ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.camera);
    const o = this.ray.ray.origin;
    const d = this.ray.ray.direction;
    let best = -1;
    let bestT = Infinity;
    const hw = TW / 2 + 0.02;
    const hd = TD / 2 + 0.02;
    this.tiles.forEach((t, i) => {
      if (!t.live || t.away || t.hop) return;
      const y0 = t.p.y + t.lift;
      const lo = [t.p.x - hw, y0, t.p.z - hd];
      const hi = [t.p.x + hw, y0 + TT, t.p.z + hd];
      const oo = [o.x, o.y, o.z];
      const dd = [d.x, d.y, d.z];
      let t0 = -Infinity;
      let t1 = Infinity;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(dd[k]) < 1e-9) {
          if (oo[k] < lo[k] || oo[k] > hi[k]) return;
          continue;
        }
        let a = (lo[k] - oo[k]) / dd[k];
        let b = (hi[k] - oo[k]) / dd[k];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
      }
      if (t0 <= t1 && t1 > 0 && t0 < bestT) {
        bestT = t0;
        best = i;
      }
    });
    return best;
  }

  // Where a tile's top shows on the view (pixels), for a score popping up.
  screenOf(i: number, w: number, h: number): { x: number; y: number } | null {
    const t = this.tiles[i];
    if (!t || !this.camera) return null;
    this.v.set(t.p.x, t.p.y + t.lift + TT, t.p.z).project(this.camera);
    return { x: ((this.v.x + 1) / 2) * w, y: ((1 - this.v.y) / 2) * h };
  }

  select(i: number) {
    if (this.sel === i) return;
    this.sel = i;
    this.colorsDirty = true;
  }

  hint(a: number, b: number) {
    this.hints = a >= 0 && b >= 0 ? [a, b] : null;
  }

  clear(a: number, b: number) {
    [a, b].forEach((i, k) => {
      const t = this.tiles[i];
      if (!t || !t.live) return;
      t.live = false;
      t.hop = null;
      const from = { x: t.p.x, y: t.p.y + t.lift, z: t.p.z };
      const to = { x: this.frame.bowl.x + (k ? 0.22 : -0.18), y: 0.25, z: this.frame.bowl.z + (k ? -0.1 : 0.12) };
      this.fly(i, from, to, false, k * 0.06, k ? -1 : 1);
    });
    if (this.sel === a || this.sel === b) this.sel = -1;
    if (this.hints && (this.hints.includes(a) || this.hints.includes(b))) this.hints = null;
    this.refreshFree();
  }

  // Rewind: the pair comes back out of the bowl to its places.
  restore(a: number, b: number) {
    [a, b].forEach((i, k) => {
      const t = this.tiles[i];
      if (!t || t.live) return;
      // Still on its way to the bowl: turn it round where it is.
      const going = this.flights.find((f) => f.tile === i);
      if (going) this.land(going, true);
      t.live = true;
      t.lift = 0;
      const from = { x: this.frame.bowl.x, y: 0.3, z: this.frame.bowl.z };
      this.fly(i, from, { x: t.p.x, y: t.p.y, z: t.p.z }, true, k * 0.06, k ? -1 : 1);
    });
    this.refreshFree();
  }

  shake(i: number) {
    const t = this.tiles[i];
    if (!t) return;
    t.shake = SHAKE_S;
    this.colorsDirty = true;
  }

  // A Dig or a Golden Bone: every tile left hops, turns and lands with its
  // new face.
  reshuffle(faces: number[]) {
    this.sel = -1;
    this.hints = null;
    this.tiles.forEach((t, i) => {
      if (!t.live || t.away) {
        t.face = faces[i] ?? t.face;
        this.setFaceOff(i, t.face);
        return;
      }
      t.hop = { t: 0, delay: hash(i, Math.floor(this.t * 10), 61) * 0.28, face: faces[i] ?? t.face, swapped: false, spin: hash(i, 3, 67) < 0.5 ? -1 : 1 };
    });
    this.colorsDirty = true;
  }

  // Whether anything is still moving (a flight or a hop).
  busy(): boolean {
    return this.flights.length > 0 || this.tiles.some((t) => t.hop);
  }

  // ── Internals ──

  private setFaceOff(i: number, face: number) {
    this.faceOff.setXY(i, (face % 3) / 3, Math.floor(face / 3) / 3);
    this.faceOff.needsUpdate = true;
  }

  private refreshFree() {
    const removed = this.tiles.map((t) => !t.live);
    this.tiles.forEach((t, i) => (t.free = isFree(this.cells, removed, i)));
    this.colorsDirty = true;
    this.dirty = true;
  }

  private fly(tile: number, from: V3, to: V3, back: boolean, delay: number, side: number) {
    let loose = this.pool.find((l) => !l.busy);
    if (!loose) {
      // All in the air: the oldest lands now.
      const f = this.flights[0];
      this.land(f, true);
      loose = f.loose;
    }
    loose.busy = true;
    const face = this.tiles[tile].face;
    loose.face.map!.offset.set((face % 3) / 3, Math.floor(face / 3) / 3);
    this.tiles[tile].away = true;
    this.flights.push({ loose, tile, from, to, t: 0, dur: back ? BACK_S : FLY_S, delay, back, side });
    this.dirty = true;
  }

  private land(f: Flight, now: boolean) {
    f.loose.busy = false;
    f.loose.g.visible = false;
    const t = this.tiles[f.tile];
    if (t) t.away = false;
    if (!now && !f.back) this.bowlBob = 1;
    this.flights = this.flights.filter((x) => x !== f);
    this.dirty = true;
  }

  private stepFlights(dt: number) {
    for (const f of this.flights.slice()) {
      f.t += dt;
      const u = Math.min(1, Math.max(0, (f.t - f.delay) / f.dur));
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const g = f.loose.g;
      g.visible = f.t >= f.delay;
      const arc = Math.sin(Math.PI * e) * (f.back ? 1.8 : 3.2);
      // Going: a quick lift first, then the arc to the bowl.
      g.position.set(f.from.x + (f.to.x - f.from.x) * e, f.from.y + (f.to.y - f.from.y) * e + arc, f.from.z + (f.to.z - f.from.z) * e);
      const sw = Math.sin(Math.PI * e);
      g.rotation.set(-0.6 * sw, (f.back ? -1 : 1) * f.side * 1.2 * e, 0.35 * f.side * sw);
      // Going: a pop as it leaves, full size most of the way, small into the bowl.
      const sc = f.back ? 0.45 + 0.55 * e : e < 0.6 ? 1 + 0.15 * Math.sin((Math.PI * e) / 0.6) : 1 - 0.55 * ((e - 0.6) / 0.4);
      g.scale.setScalar(sc);
      const op = f.back ? Math.min(1, u / 0.3) : u < 0.7 ? 1 : Math.max(0, 1 - (u - 0.7) / 0.3);
      for (const m of f.loose.mats) m.opacity = op;
      f.loose.hull.opacity = 0.55 * op * (f.back ? 1 - u : 1);
      if (u >= 1) this.land(f, false);
    }
  }

  private writeTiles() {
    const n = this.tiles.length;
    for (let i = 0; i < n; i++) {
      const t = this.tiles[i];
      if (!t.live || t.away) {
        this.m4.makeScale(0, 0, 0);
      } else {
        let x = t.p.x;
        let y = t.p.y + t.lift;
        let ry = 0;
        if (t.shake > 0) x += Math.sin(t.shake * 60) * 0.08 * (t.shake / SHAKE_S);
        if (t.hop) {
          const u = Math.min(1, Math.max(0, (t.hop.t - t.hop.delay) / HOP_S));
          y += Math.sin(Math.PI * u) * 0.9;
          ry = t.hop.spin * Math.PI * 2 * (u * u * (3 - 2 * u));
        }
        this.e.set(0, ry, 0);
        this.q.setFromEuler(this.e);
        this.m4.compose(this.v.set(x, y, t.p.z), this.q, this.s.set(1, 1, 1));
      }
      this.baseI.setMatrixAt(i, this.m4);
      this.ivoryI.setMatrixAt(i, this.m4);
      this.faceI.setMatrixAt(i, this.m4);
    }
    this.baseI.instanceMatrix.needsUpdate = true;
    this.ivoryI.instanceMatrix.needsUpdate = true;
    this.faceI.instanceMatrix.needsUpdate = true;
  }

  private writeColors() {
    this.tiles.forEach((t, i) => {
      const sel = i === this.sel;
      const bad = t.shake > 0;
      this.ivoryI.setColorAt(i, bad ? C.ivoryBad : sel ? C.ivorySel : t.free || t.hop ? C.ivory : C.ivoryDim);
      this.faceI.setColorAt(i, bad ? C.faceBad : sel ? C.faceSel : t.free || t.hop ? C.face : C.faceDim);
    });
    if (this.ivoryI.instanceColor) this.ivoryI.instanceColor.needsUpdate = true;
    if (this.faceI.instanceColor) this.faceI.instanceColor.needsUpdate = true;
  }

  private placeGlow(g: THREE.Group, i: number, pulse: number) {
    const t = this.tiles[i];
    if (!t || !t.live || t.away || t.hop) {
      g.visible = false;
      return;
    }
    g.visible = true;
    let x = t.p.x;
    if (t.shake > 0) x += Math.sin(t.shake * 60) * 0.08 * (t.shake / SHAKE_S);
    g.position.set(x, t.p.y + t.lift, t.p.z);
    const [tint, rim] = g.children as THREE.Mesh[];
    (tint.material as THREE.MeshBasicMaterial).opacity = 0.26 + 0.14 * pulse;
    (rim.material as THREE.MeshBasicMaterial).opacity = 0.8 + 0.2 * pulse;
  }

  step(dt: number, camera: THREE.Camera, w: number, h: number) {
    this.t += dt;
    this.camera = camera;
    // Lifts, shakes and hops.
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      const want = t.live && i === this.sel ? LIFT : 0;
      if (Math.abs(t.lift - want) > 1e-4) {
        t.lift += (want - t.lift) * Math.min(1, dt * 16);
        if (Math.abs(t.lift - want) < 0.002) t.lift = want;
        this.dirty = true;
      }
      if (t.shake > 0) {
        t.shake = Math.max(0, t.shake - dt);
        this.dirty = true;
        if (t.shake === 0) this.colorsDirty = true;
      }
      if (t.hop) {
        t.hop.t += dt;
        const u = (t.hop.t - t.hop.delay) / HOP_S;
        if (u >= 0.5 && !t.hop.swapped) {
          t.hop.swapped = true;
          t.face = t.hop.face;
          this.setFaceOff(i, t.face);
        }
        if (u >= 1) {
          t.hop = null;
          this.colorsDirty = true;
        }
        this.dirty = true;
      }
    }
    this.stepFlights(dt);
    if (this.dirty) {
      this.writeTiles();
      this.dirty = false;
    }
    if (this.colorsDirty) {
      this.writeColors();
      this.colorsDirty = false;
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 5);
    if (this.sel >= 0) this.placeGlow(this.selGlow, this.sel, pulse);
    else this.selGlow.visible = false;
    this.hintGlow.forEach((g, k) => {
      if (this.hints) this.placeGlow(g, this.hints[k], pulse);
      else g.visible = false;
    });
    // The bowl bounces as a pair lands.
    if (this.bowlBob > 0) {
      this.bowlBob = Math.max(0, this.bowlBob - dt * 3);
      const b = Math.sin(this.bowlBob * Math.PI * 3) * this.bowlBob;
      this.bowl.scale.set(1 + 0.08 * b, 1 - 0.1 * b, 1 + 0.08 * b);
    }
    this.placeCamera(camera, w, h);
  }

  private placeCamera(camera: THREE.Camera, w: number, h: number) {
    const cam = camera as THREE.PerspectiveCamera;
    if (!cam.isPerspectiveCamera || w < 2 || h < 2 || !this.cells.length) return;
    const key = `${w}x${h}:${this.insets.top},${this.insets.bottom},${this.insets.left},${this.insets.right}:${this.cells.length}:${this.frame.minX},${this.frame.minZ}`;
    if (key !== this.fitKey) {
      this.fit = fitCamera(this.fitPts, this.frame, w, h, this.insets);
      this.fitKey = key;
    }
    const f = this.fit!;
    let [px, py, pz] = f.pos;
    const [tx, ty, tz] = f.target;
    if (this.idle) {
      // The way in: the camera drifts a little round the pile.
      const a = Math.sin(this.t * 0.35) * 0.07;
      const dx = px - tx;
      const dz = pz - tz;
      px = tx + dx * Math.cos(a) + dz * Math.sin(a);
      pz = tz - dx * Math.sin(a) + dz * Math.cos(a);
      py += Math.sin(this.t * 0.5) * 0.15;
    }
    cam.fov = f.fov;
    cam.near = 1;
    cam.far = 120;
    cam.position.set(px, py, pz);
    cam.up.set(0, 1, 0);
    cam.lookAt(tx, ty, tz);
    cam.setViewOffset(w, h, f.offX, f.offY, w, h);
    cam.updateMatrixWorld();
  }

  dispose() {
    for (const m of [this.baseI, this.ivoryI, this.faceI]) m.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    // The painted textures are kept for the session (made once); their
    // clones with their own repeat go.
    for (const t of this.texs) t.dispose();
    this.root.clear();
  }
}

function tintTexOf(t: THREE.Texture): THREE.Texture {
  const c = t.clone();
  c.wrapS = c.wrapT = THREE.RepeatWrapping;
  c.needsUpdate = true;
  return c;
}
