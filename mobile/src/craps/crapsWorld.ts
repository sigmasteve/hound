import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { drawGlyph, drawSign, SMOOTH_PX, textWidth, type Pixels } from '../components/lanes/ledBoard';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { boxUV, feltTint, padTint, tintTex, woodTint } from '../three/texKit';
import { dunkerStand, makeDunker, type Dunker } from '../three/golfer3d';
import type { GolferTone } from '../three/golferPref';
import {
  ALL_SPOTS,
  BET_SPOTS,
  FELT,
  NUM_WORD,
  POINT_NUMS,
  PROP_HW,
  PUCK,
  RAIL,
  ROWS,
  SPOTS,
  chipAt,
  chipsFor,
  numX,
  spotAt,
  type BetId,
  type PointNum,
  type SpotId,
} from './layout';

// Hound Craps in 3D (0417; Steve, Dec 2026: "Just 3D only"): plain three.js,
// loaded only behind HAS_3D through Craps3D.tsx's React Three Fiber canvas.
// A craps table seen from the shooter's end: the felt with the real layout
// painted on the phone (a phone's 3D scene can't draw text, so the words are
// ledBoard.ts's smooth font, blitted into one pixel buffer, made once a
// session), a wooden rail with a padded leather cushion (texKit's wood and
// padding), the back wall's diamond rubber the dice bounce off, the puck,
// chips stacked on the spots, your hound across the table as the stickman
// with the stick in its mouth, a crowd behind it and a neon sign.
//
// The screen drives it through the methods below (Craps3D.tsx's handle): the
// server decides every roll; throwDice only flies the dice to the faces it
// was handed, on a scripted path (an arc, a bounce, the back wall, a roll and
// a settle) so the same roll always plays the same, and tells onEvent when
// they've landed. Chips slide on payout() and setStakes().
//
// Axes: feet, the felt at y = 0, z from the shooter's end (0) to the back
// wall (FELT.l). layout.ts puts +x to the shooter's right; three's camera
// looking down +z has +x on its left, so the world draws a table x at -x
// (wx()).

export type CrapsEvent = { type: 'wall' } | { type: 'landed'; d1: number; d2: number } | { type: 'paid' };

export interface ThrowInput {
  d1: number;
  d2: number;
  // How hard (0..1) and which way (-1 left .. 1 right) the flick went: only
  // the picture.
  power?: number;
  angle?: number;
}

export interface PayResult {
  spot: SpotId;
  outcome: 'win' | 'lose' | 'push' | 'move';
  // Where a moved come / don't come bet goes (come_6 ...).
  to?: SpotId;
  // A win's profit (the chips the dealer pays); the stake on the spot when
  // not given.
  amount?: number;
}

export type CrapsCamera = 'rest' | 'follow';

export interface CrapsInsets {
  top: number;
  bottom: number;
}

const FW = FELT.w;
const FL = FELT.l;
const wx = (x: number) => -x;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const hash = (i: number) => {
  let h = Math.imul(i | 0, 2654435761) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967295;
};

// ── Pixel painting (no canvas on a phone) ──

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

// Each letter of the smooth font drawn once a session (drawGlyph: the 5 x 7
// cell a dot in from its canvas's top left), for Paint.text to sample.
const glyphs = new Map<string, Pixels | null>();
function glyphOf(ch: string): Pixels | null {
  if (glyphs.has(ch)) return glyphs.get(ch)!;
  const g = ch === ' ' ? null : drawGlyph(ch, 'none', '#ffffff', true);
  glyphs.set(ch, g);
  return g;
}

// RGBA, x from the left and y from the top in texels; stored with the first
// row at the bottom, as a texture reads it.
class Paint {
  readonly data: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
    bg: string | null,
  ) {
    this.data = new Uint8Array(w * h * 4);
    if (bg) {
      const [r, g, b] = rgb(bg);
      for (let i = 0; i < w * h; i++) {
        this.data[i * 4] = r;
        this.data[i * 4 + 1] = g;
        this.data[i * 4 + 2] = b;
        this.data[i * 4 + 3] = 255;
      }
    }
  }

  // A share a of colour c over the texel ("over" compositing).
  put(x: number, y: number, c: RGB, a: number) {
    if (a <= 0 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const k = a > 1 ? 1 : a;
    const i = ((this.h - 1 - y) * this.w + x) * 4;
    const d = this.data;
    const da = d[i + 3] / 255;
    if (da >= 1) {
      d[i] += (c[0] - d[i]) * k;
      d[i + 1] += (c[1] - d[i + 1]) * k;
      d[i + 2] += (c[2] - d[i + 2]) * k;
      return;
    }
    const oa = k + da * (1 - k);
    if (oa <= 0) return;
    for (let j = 0; j < 3; j++) d[i + j] = (c[j] * k + d[i + j] * da * (1 - k)) / oa;
    d[i + 3] = oa * 255;
  }

  // Each texel of a box by a function of the texel's middle: its coverage.
  shade(x0: number, y0: number, x1: number, y1: number, c: RGB, f: (x: number, y: number) => number) {
    const ax = Math.max(0, Math.floor(x0));
    const ay = Math.max(0, Math.floor(y0));
    const bx = Math.min(this.w, Math.ceil(x1));
    const by = Math.min(this.h, Math.ceil(y1));
    for (let y = ay; y < by; y++) for (let x = ax; x < bx; x++) this.put(x, y, c, f(x + 0.5, y + 0.5));
  }

  // A rounded box, filled (t 0) or as a line t wide, centred on (cx, cy).
  roundRect(cx: number, cy: number, w: number, h: number, r: number, hex: string, t = 0, a = 1) {
    const hw = w / 2;
    const hh = h / 2;
    const pad = t / 2 + 1;
    const f = (x: number, y: number) => {
      const qx = Math.abs(x - cx) - (hw - r);
      const qy = Math.abs(y - cy) - (hh - r);
      const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
      return (t > 0 ? t / 2 + 0.5 - Math.abs(d) : 0.5 - d) * a;
    };
    const c = rgb(hex);
    const x0 = cx - hw - pad;
    const x1 = cx + hw + pad;
    const y0 = cy - hh - pad;
    const y1 = cy + hh + pad;
    // A line touches only the bands along its edges (and the corners in them).
    const band = Math.ceil(Math.max(r, t) + pad + 1);
    if (t <= 0 || band * 2 >= Math.min(x1 - x0, y1 - y0)) {
      this.shade(x0, y0, x1, y1, c, f);
      return;
    }
    const ty = Math.floor(y0 + band);
    const by = Math.ceil(y1 - band);
    this.shade(x0, y0, x1, ty, c, f);
    this.shade(x0, by, x1, y1, c, f);
    this.shade(x0, ty, Math.ceil(x0 + band), by, c, f);
    this.shade(Math.floor(x1 - band), ty, x1, by, c, f);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, hex: string, t = 0, a = 1) {
    const pad = t / 2 + 1;
    const m = Math.min(rx, ry);
    this.shade(cx - rx - pad, cy - ry - pad, cx + rx + pad, cy + ry + pad, rgb(hex), (x, y) => {
      const d = (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * m;
      return (t > 0 ? t / 2 + 0.5 - Math.abs(d) : 0.5 - d) * a;
    });
  }

  // Words in the smooth font, h texels tall, centred on (cx, cy), squeezed
  // to maxW when given.
  text(s: string, cx: number, cy: number, h: number, hex: string, maxW = Infinity, a = 1) {
    const shown = s.toUpperCase().slice(0, 24);
    const gl = Array.from(shown, glyphOf);
    // In dots: the letters' cells 6 apart, each 5 x 7, with the strokes'
    // soft edges round them.
    const tw = textWidth(shown);
    const u0 = -0.45;
    const sw = tw + 0.9;
    const v0 = -0.45;
    const sh = 7.9;
    let H = h;
    let W = (H * sw) / sh;
    if (W > maxW) {
      W = maxW;
      H = (W * sh) / sw;
    }
    const left = cx - W / 2;
    const top = cy - H / 2;
    // Texels of the font (SMOOTH_PX a dot) under one texel here.
    const n = Math.max(1, Math.min(3, Math.ceil((sh * SMOOTH_PX) / H)));
    // One letter's alpha at (ud, vd), dots from its cell's top left (its
    // canvas starts a dot up and left of the cell).
    const one = (j: number, ud: number, vd: number) => {
      const g = gl[j];
      if (!g) return 0;
      const x = (ud + 1) * SMOOTH_PX - 0.5;
      const y = (vd + 1) * SMOOTH_PX - 0.5;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const at = (xx: number, yy: number) => (xx < 0 || yy < 0 || xx >= g.w || yy >= g.h ? 0 : g.data[((g.h - 1 - yy) * g.w + xx) * 4 + 3]);
      const t0 = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
      const t1 = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
      return (t0 * (1 - fy) + t1 * fy) / 255;
    };
    const alphaAt = (u: number, v: number) => {
      const i = Math.floor(u / 6);
      const ai = i >= 0 && i < gl.length ? one(i, u - i * 6, v) : 0;
      const bi = i + 1 < gl.length && u - (i + 1) * 6 > -1 ? one(i + 1, u - (i + 1) * 6, v) : 0;
      return ai > bi ? ai : bi;
    };
    this.shade(left, top, left + W, top + H, rgb(hex), (x, y) => {
      let sum = 0;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const u = u0 + ((x - 0.5 + (i + 0.5) / n - left) / W) * sw;
          const v = v0 + ((y - 0.5 + (j + 0.5) / n - top) / H) * sh;
          sum += alphaAt(u, v);
        }
      return (sum / (n * n)) * a;
    });
  }

  // A die face: a rounded square with its pips.
  die(cx: number, cy: number, s: number, v: number, body: string, pip: string) {
    this.roundRect(cx, cy, s, s, s * 0.2, body);
    for (const [px, py] of PIPS[v] ?? []) this.ellipse(cx + (px - 0.5) * s, cy + (py - 0.5) * s, s * 0.09, s * 0.09, pip);
  }
}

// Where the pips sit on a face, 0..1 from the top left.
const L_ = 0.26;
const R_ = 0.74;
const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [
    [L_, L_],
    [R_, R_],
  ],
  3: [
    [L_, L_],
    [0.5, 0.5],
    [R_, R_],
  ],
  4: [
    [L_, L_],
    [R_, L_],
    [L_, R_],
    [R_, R_],
  ],
  5: [
    [L_, L_],
    [R_, L_],
    [0.5, 0.5],
    [L_, R_],
    [R_, R_],
  ],
  6: [
    [L_, L_],
    [R_, L_],
    [L_, 0.5],
    [R_, 0.5],
    [L_, R_],
    [R_, R_],
  ],
};

function texFrom(p: Paint, mip = true): THREE.DataTexture {
  const t = new THREE.DataTexture(p.data, p.w, p.h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ── The felt, painted once a session ──

const K = 100; // texels a foot
const FELT_BG = '#17663f';
const LINE = '#efe8d2';
const YEL = '#f4d35e';
const RED = '#d9342b';

let feltMade: THREE.DataTexture | null = null;
function feltTexture(): THREE.DataTexture {
  if (feltMade) return feltMade;
  const W = Math.round(FW * K);
  const H = Math.round(FL * K);
  const p = new Paint(W, H, null);
  // The cloth: green with a faint, cheap grain (texKit's felt adds the
  // bumps).
  const [br, bg, bb] = rgb(FELT_BG);
  let seed = 12345;
  for (let y = 0; y < H; y++) {
    // A little lighter under the lamps in the middle of the table.
    const lz = 1 - Math.abs(y / H - 0.5) * 0.25;
    for (let x = 0; x < W; x++) {
      seed = (seed * 16807) % 2147483647;
      const n = (seed / 2147483647 - 0.5) * 10;
      const i = ((H - 1 - y) * W + x) * 4;
      p.data[i] = Math.max(0, Math.min(255, br * lz + n));
      p.data[i + 1] = Math.max(0, Math.min(255, bg * lz + n));
      p.data[i + 2] = Math.max(0, Math.min(255, bb * lz + n));
      p.data[i + 3] = 255;
    }
  }
  // Table units to texels.
  const X = (x: number) => (x + FW / 2) * K;
  const Y = (z: number) => (FL - z) * K;
  const box = (s: { x: number; z: number; w: number; d: number }, hex = LINE, t = 0.045, r = 0.09) =>
    p.roundRect(X(s.x), Y(s.z), s.w * K, s.d * K, r * K, hex, t * K);
  const txt = (s: string, x: number, z: number, h: number, hex = LINE, maxW = Infinity, a = 1) => p.text(s, X(x), Y(z), h * K, hex, maxW * K, a);
  const die = (x: number, z: number, s: number, v: number) => p.die(X(x), Y(z), s * K, v, '#f6f2e8', '#c4202b');

  // The odds strip.
  box(SPOTS.pass_odds, LINE, 0.03);
  box(SPOTS.dont_odds, LINE, 0.03);
  txt('PASS ODDS', -1.1, 0.35, 0.2);
  txt("DON'T ODDS", 1.1, 0.35, 0.2);
  // PASS LINE.
  box(SPOTS.pass, LINE, 0.06, 0.16);
  txt('PASS LINE', 0.25, 1.05, 0.5, LINE);
  // DON'T PASS BAR, with the barred 12.
  box(SPOTS.dontpass);
  txt("DON'T PASS BAR", 0.1, 1.8, 0.27);
  die(-2.05, 1.8, 0.24, 6);
  die(-1.75, 1.8, 0.24, 6);
  // FIELD: the numbers, 2 and 12 ringed with what they pay.
  box(SPOTS.field);
  const fz = 3.0;
  ['2', '3', '4', '9', '10', '11', '12'].forEach((s, i) => {
    const x = -2.4 + i * 0.8;
    txt(s, x, fz, 0.3, YEL);
    if (s === '2' || s === '12') {
      p.ellipse(X(x), Y(fz), 0.25 * K, 0.21 * K, YEL, 0.03 * K);
      txt(s === '2' ? 'PAYS DOUBLE' : 'PAYS TRIPLE', x + (s === '2' ? 0.15 : -0.15), 2.5, 0.1, YEL);
    }
    if (i < 6) txt('.', x + 0.4, fz - 0.04, 0.16, YEL);
  });
  txt('FIELD', 0.2, 2.45, 0.36, YEL);
  // COME.
  box(SPOTS.come);
  txt('COME', 0.15, 4.0, 0.62, RED);
  // The numbers row.
  box(SPOTS.dontcome);
  txt("DON'T", SPOTS.dontcome.x, 5.45, 0.17);
  txt('COME', SPOTS.dontcome.x, 5.24, 0.17);
  txt('BAR', SPOTS.dontcome.x - 0.12, 5.04, 0.11);
  die(SPOTS.dontcome.x + 0.2, 5.04, 0.13, 6);
  die(SPOTS.dontcome.x + 0.36, 5.04, 0.13, 6);
  for (const n of POINT_NUMS) {
    const s = SPOTS[`place_${n}` as BetId];
    box(s, LINE, 0.04, 0.06);
    const x = numX(n);
    const hw = s.w / 2 - 0.05;
    p.roundRect(X(x), Y(ROWS.numCome[1]), hw * 2 * K, 0.018 * K, 1, LINE, 0, 0.55);
    p.roundRect(X(x), Y(ROWS.numDont[0]), hw * 2 * K, 0.018 * K, 1, LINE, 0, 0.55);
    txt(NUM_WORD[n], x, 5.47, 0.42, LINE, 0.68);
  }
  // The proposition box.
  const propZ0 = SPOTS.anycraps.z - SPOTS.anycraps.d / 2;
  const propZ1 = SPOTS.any7.z + SPOTS.any7.d / 2;
  p.roundRect(X(0), Y((propZ0 + propZ1) / 2), PROP_HW * 2 * K, (propZ1 - propZ0) * K, 0.08 * K, '#0f5233', 0, 0.55);
  for (const id of ['anycraps', 'aces', 'yo', 'boxcars', 'hard_6', 'hard_8', 'hard_4', 'hard_10', 'any7'] as BetId[]) box(SPOTS[id], YEL, 0.025, 0.04);
  p.roundRect(X(0), Y((propZ0 + propZ1) / 2), PROP_HW * 2 * K + 0.06 * K, (propZ1 - propZ0) * K + 0.06 * K, 0.1 * K, LINE, 0.05 * K);
  txt('ANY CRAPS  7 TO 1', -0.3, SPOTS.anycraps.z, 0.2, LINE);
  const one: [BetId, string, number, number, string][] = [
    ['aces', 'ACES', 1, 1, '30 TO 1'],
    ['yo', 'YO 11', 5, 6, '15 TO 1'],
    ['boxcars', 'BOXCARS', 6, 6, '30 TO 1'],
  ];
  for (const [id, name, a, b, pays] of one) {
    const s = SPOTS[id];
    const x = s.x - 0.17;
    txt(name, x, s.z + 0.15, 0.1, YEL, 0.75);
    die(x - 0.1, s.z - 0.0, 0.16, a);
    die(x + 0.1, s.z - 0.0, 0.16, b);
    txt(pays, x, s.z - 0.16, 0.09, LINE, 0.75);
  }
  const hard: [BetId, number, string][] = [
    ['hard_6', 3, '9 TO 1'],
    ['hard_8', 4, '9 TO 1'],
    ['hard_4', 2, '7 TO 1'],
    ['hard_10', 5, '7 TO 1'],
  ];
  for (const [id, v, pays] of hard) {
    const s = SPOTS[id];
    const x0 = s.x - s.w / 2;
    die(x0 + 0.22, s.z, 0.2, v);
    die(x0 + 0.46, s.z, 0.2, v);
    txt(`HARD ${v * 2}`, x0 + 1.0, s.z + 0.1, 0.15, LINE);
    txt(pays, x0 + 1.0, s.z - 0.12, 0.11, YEL);
  }
  txt('SEVEN  4 TO 1', -0.3, SPOTS.any7.z, 0.22, RED);
  // Paw prints either side of the box, HOUND under them.
  for (const sx of [-1, 1]) {
    const x = sx * 2.42;
    const pc = '#2d8a5c';
    p.ellipse(X(x), Y(7.75), 0.24 * K, 0.2 * K, pc);
    for (const [dx, dz] of [
      [-0.25, 0.2],
      [-0.09, 0.36],
      [0.09, 0.36],
      [0.25, 0.2],
    ])
      p.ellipse(X(x + dx), Y(7.75 + dz), 0.075 * K, 0.09 * K, pc);
    txt('HOUND', x, 7.32, 0.16, pc);
  }
  // Where the dice land.
  txt('HOUND CRAPS', 0, 9.85, 0.34, '#2d8a5c');
  feltMade = texFrom(p);
  return feltMade;
}

// ── Chips, dice, the puck, the lock and the highlight's frame ──

const CHIP_R = 0.22;
const CHIP_H = 0.055;
const CHIP_TONES = [500, 100, 25, 5, 1] as const;
const CHIP_BASE: Record<number, string> = { 500: '#6b3fb8', 100: '#1c1c22', 25: '#1f8a4c', 5: '#c8322f', 1: '#f1efe8' };
const CHIP_MARK: Record<number, string> = { 500: '#f6d96b', 100: '#f4f1ea', 25: '#f4f1ea', 5: '#f4f1ea', 1: '#2a5bd7' };

const chipTex = new Map<number, { side: THREE.DataTexture; top: THREE.DataTexture }>();
function chipTextures(v: number) {
  let c = chipTex.get(v);
  if (c) return c;
  const base = CHIP_BASE[v];
  const mark = rgb(CHIP_MARK[v]);
  const side = new Paint(96, 8, base);
  for (let x = 0; x < 96; x++) if (x % 16 < 6) for (let y = 0; y < 8; y++) side.put(x, y, mark, 1);
  const S = 64;
  const top = new Paint(S, S, base);
  const light = rgb(CHIP_MARK[v]);
  top.shade(0, 0, S, S, light, (x, y) => {
    const dx = (x - S / 2) / (S / 2);
    const dy = (y - S / 2) / (S / 2);
    const r = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    const sector = ((ang / (Math.PI * 2)) * 8 + 8) % 1;
    if (r > 0.7 && r < 0.93 && sector < 0.45) return 1;
    if (r > 0.52 && r < 0.58) return 0.9;
    if (r <= 0.52) return 0.22;
    return 0;
  });
  c = { side: texFrom(side), top: texFrom(top) };
  chipTex.set(v, c);
  return c;
}

const DIE = 0.34;
// The value on each of a box's faces: +x, -x, +y, -y, +z, -z (opposites add
// to 7).
const FACE_VALUE = [3, 4, 1, 6, 2, 5];
const FACE_NORMAL: Record<number, THREE.Vector3> = {
  1: new THREE.Vector3(0, 1, 0),
  6: new THREE.Vector3(0, -1, 0),
  3: new THREE.Vector3(1, 0, 0),
  4: new THREE.Vector3(-1, 0, 0),
  2: new THREE.Vector3(0, 0, 1),
  5: new THREE.Vector3(0, 0, -1),
};
let dieFaces: THREE.DataTexture[] | null = null;
function dieTextures(): THREE.DataTexture[] {
  if (dieFaces) return dieFaces;
  dieFaces = [1, 2, 3, 4, 5, 6].map((v) => {
    const S = 64;
    const p = new Paint(S, S, null);
    // Translucent red, a little deeper at the edges, the pips solid white.
    p.shade(0, 0, S, S, rgb('#d0142c'), () => 0.8);
    p.roundRect(S / 2, S / 2, S - 2, S - 2, 10, '#8a0a1c', 4, 0.5);
    for (const [px, py] of PIPS[v]) p.ellipse(px * S, py * S, 6.2, 6.2, '#ffffff');
    return texFrom(p);
  });
  return dieFaces;
}

let puckMade: { on: THREE.DataTexture; off: THREE.DataTexture } | null = null;
function puckTextures() {
  if (puckMade) return puckMade;
  const make = (bg: string, fg: string, word: string) => {
    const S = 128;
    const p = new Paint(S, S, bg);
    p.ellipse(S / 2, S / 2, 56, 56, fg, 5);
    p.text(word, S / 2, S / 2 + 2, 40, fg, 92);
    return texFrom(p);
  };
  puckMade = { on: make('#f7f5ef', '#15151a', 'ON'), off: make('#15151a', '#f7f5ef', 'OFF') };
  return puckMade;
}

let lockMade: THREE.DataTexture | null = null;
function lockTexture() {
  if (lockMade) return lockMade;
  const S = 64;
  const p = new Paint(S, S, null);
  const c = rgb('#ece6d6');
  p.shade(0, 0, S, 30, c, (x, y) => {
    const d = Math.hypot(x - 32, y - 28);
    return Math.min(d - 9.5, 15.5 - d) + 0.5;
  });
  p.roundRect(32, 43, 38, 28, 5, '#ece6d6');
  p.ellipse(32, 40, 4.5, 4.5, '#3b3a36');
  p.roundRect(32, 46, 3.5, 9, 1.5, '#3b3a36');
  lockMade = texFrom(p);
  return lockMade;
}

let frameMade: THREE.DataTexture | null = null;
function frameTexture() {
  if (frameMade) return frameMade;
  const S = 128;
  const p = new Paint(S, S, null);
  const c = rgb('#ffffff');
  p.shade(0, 0, S, S, c, (x, y) => {
    const e = Math.min(x, y, S - x, S - y);
    if (e < 3) return 0;
    if (e < 9) return 1;
    return Math.max(0, 0.35 * (1 - (e - 9) / 26));
  });
  frameMade = texFrom(p);
  return frameMade;
}

// A box with rounded edges (boneWorld's): a segmented unit box whose
// vertices are pushed onto rounded corners; its six face groups stay.
function roundedBox(s: number, seg: number, r: number): THREE.BufferGeometry {
  const n = seg * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const half = 0.5 / n;
  const b = s / 2 - r;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  // Each face's (u, v) runs along these axes (BoxGeometry's +x, -x, +y, -y,
  // +z, -z faces, 36 vertices each here).
  const AX: [number, number][] = [
    [2, 1],
    [2, 1],
    [0, 2],
    [0, 2],
    [0, 1],
    [0, 1],
  ];
  const per = pos.count / 6;
  for (let i = 0; i < pos.count; i++) {
    const o = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const [x, y, z] = o;
    v.set(x - Math.sign(x) * half, y - Math.sign(y) * half, z - Math.sign(z) * half).normalize();
    const nw = [b * Math.sign(x) + v.x * r, b * Math.sign(y) + v.y * r, b * Math.sign(z) + v.z * r];
    pos.setXYZ(i, nw[0], nw[1], nw[2]);
    nor.setXYZ(i, v.x, v.y, v.z);
    // The face's picture spread over the moved vertices (pushing them onto
    // the corners squeezes the flat middle into a sliver of the texture).
    const [au, av] = AX[Math.floor(i / per)];
    const fix = (t: number, a: number) => (Math.abs(o[a]) < 1e-6 ? 0.5 : 0.5 + ((t - 0.5) * (nw[a] / s)) / o[a]);
    uv.setXY(i, fix(uv.getX(i), au), fix(uv.getY(i), av));
  }
  uv.needsUpdate = true;
  pos.needsUpdate = true;
  nor.needsUpdate = true;
  return g;
}

// ── Chip stacks ──

type P = { x: number; y: number; z: number }; // table units
interface Move {
  from: P | null; // null: wherever it is when the move starts
  to: P;
  t0: number;
  dur: number;
  arc: number;
  remove?: boolean;
}
interface Stack {
  amount: number;
  values: number[];
  at: P;
  shown: boolean; // hidden until its first move starts (a payout on its way)
  moves: Move[];
  scale: number;
  seed: number;
}

// Where the dealer pays from and sweeps to (the right side, by the box), and
// where your chips go back to (the rail in front of you).
const BANK: P = { x: 2.75, y: 0, z: 7.7 };
const toPlayer = (x: number): P => ({ x: x * 0.4, y: RAIL.top - 0.05, z: -0.32 });

// ── Dice ──

interface DieFlight {
  qEnd: THREE.Quaternion;
  a1: THREE.Vector3;
  a2: THREE.Vector3;
  th1: number;
  th2: number;
  // Keyframes in table units: start, first bounce, the wall, back down, rest.
  S: P;
  B: P;
  Wl: P;
  L: P;
  R: P;
  lag: number;
  H: number;
}
interface Throw {
  t0: number;
  d1: number;
  d2: number;
  dice: [DieFlight, DieFlight];
  wallSent: boolean;
  landSent: boolean;
}
const T_B = 0.55;
const T_W = 0.72;
const T_L = 0.98;
const T_R = 1.45;
const T_END = 1.6;

// ── The crowd ──
// People round the table (Steve, Dec 2026: "these figures look weird ... use
// man/woman figures from our golf and basketball games ... with a drink on the
// table or interacting with the table"): golfer3d.ts's posable figure (every
// limb two fixed-length bones by IK) dressed for a night out, leaning on the
// rail or holding a drink, arms up when the table wins.
interface Fan {
  d: Dunker;
  // At the rail (hands on it, looking down at the felt) or standing back.
  rail: boolean;
  // The hand with a drink in it, if any, and the drink.
  drinkHand: 'L' | 'R' | null;
  drink: THREE.Group | null;
  ph: number;
  // The person at rest merged into a mesh a material (a few draws, not ~40),
  // shown while they stand still; the posable figure only moves for a cheer
  // or a groan.
  baked: THREE.Group;
  // Which way they face, and which way they turn away on a seven-out.
  yaw: number;
  away: number;
}

const PERSON_FLOOR = -2.6;
// A person's height (the figure is built one unit tall), and how far the
// ones along the sides stand out from the rail's outer edge.
const PERSON_H = 5.4;
const SIDE_GAP = 0.4;
// How long the crowd stays down after a seven-out.
const GROAN_S = 2.8;
// Skin tones round the table, in turn.
const TONES: GolferTone[] = [2, 4, 1, 5, 3, 1, 3, 2, 5, 4];
// The camera's lens (degrees, up and down) and how steeply it looks down.
const FOV = 42;
const PITCH = 0.88;

export class CrapsWorld {
  readonly root = new THREE.Group();
  readonly sky = '#0c0910';
  onEvent: ((e: CrapsEvent) => void) | null = null;

  private t = 0;
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private texs: THREE.Texture[] = [];
  private hound: Hound3D;
  private stick: THREE.Group;
  private reach = -10;
  // Chips: one instanced mesh a colour.
  private chipMeshes = new Map<number, THREE.InstancedMesh>();
  private stacks = new Map<SpotId, Stack>();
  private fx: Stack[] = [];
  private chipsDirty = true;
  private payEnd = -1;
  private pending: Partial<Record<SpotId, number>> | null = null;
  // Locks and the highlight.
  private lockDim = new Map<BetId, THREE.Mesh>();
  private lockIcon = new Map<BetId, THREE.Mesh>();
  private hiFrame!: THREE.Mesh;
  private hiFill!: THREE.Mesh;
  private hiMat!: THREE.MeshBasicMaterial;
  private hiFillMat!: THREE.MeshBasicMaterial;
  private hiOn: SpotId | null = null;
  // The puck.
  private puck = new THREE.Group();
  private puckFrom = { x: PUCK.off.x, z: PUCK.off.z, flip: 1 };
  private puckTo = { x: PUCK.off.x, z: PUCK.off.z, flip: 1 };
  private puckT0 = -10;
  // Dice.
  private dice: THREE.Mesh[] = [];
  private thr: Throw | null = null;
  private landedAt = -10;
  // Crowd.
  private fans: Fan[] = [];
  private tmpV = new THREE.Vector3();
  private tmpUp = new THREE.Vector3();
  private tmpSad = new THREE.Vector3();
  private cheerAt = -10;
  private groanAt = -10;
  private crowdDirty = true;
  // Camera.
  private camMode: CrapsCamera = 'follow';
  private insets: CrapsInsets = { top: 0, bottom: 0 };
  private restKey = '';
  private rest = { pos: new THREE.Vector3(0, 9, -6), look: new THREE.Vector3(0, 0, 5), offX: 0, offY: 0 };
  private follow = 0;
  private fLook = new THREE.Vector3(0, 0.3, 2);
  private camera: THREE.PerspectiveCamera | null = null;
  private fitCam = new THREE.PerspectiveCamera(FOV, 1, 0.3, 200);
  // Scratch.
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  private dummy = new THREE.Object3D();

  constructor(look: HoundLook) {
    this.buildRoom();
    this.buildTable();
    this.buildChips();
    this.buildMarks();
    this.buildPuck();
    this.buildDice();
    this.hound = makeHound3D(look);
    this.stick = this.buildStickman();
    this.buildCrowd();
    this.buildLights();
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }
  private mat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }
  private tex<T extends THREE.Texture>(t: T): T {
    this.texs.push(t);
    return t;
  }
  private std(color: string, roughness = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) {
    return this.mat(new THREE.MeshStandardMaterial({ color, roughness, ...extra }));
  }

  // ── Building ──

  private buildLights() {
    this.root.add(new THREE.HemisphereLight('#ffe7c4', '#2a1424', 0.85));
    const key = new THREE.DirectionalLight('#fff0d4', 2.1);
    key.position.set(-2, 16, 2);
    key.target.position.set(0, 0, FL * 0.55);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 9, bottom: -9, near: 2, far: 40 });
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    const fill = new THREE.DirectionalLight('#ffd9a8', 0.55);
    fill.position.set(3, 6, -10);
    fill.target.position.set(0, 0, FL / 2);
    this.root.add(key, key.target, fill, fill.target);
  }

  private buildRoom() {
    // Carpet.
    const carpet = tintTex(feltTint().map, 18, 18);
    this.tex(carpet);
    const floor = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2)), this.std('#4a1526', 0.95, { map: carpet }));
    floor.position.set(0, PERSON_FLOOR, FL / 2 + 6);
    floor.receiveShadow = true;
    // The casino's far wall, dark, with a neon sign and a row of lit machines.
    const wall = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(60, 24)), this.std('#1c1222', 0.95));
    wall.position.set(0, 6, FL + 11);
    wall.rotation.y = Math.PI;
    const neonTex = this.tex(ledTexture(drawSign('HOUND CRAPS', 'none', '#ff5d93', true)));
    const neon = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(9, 9 * (neonTex.image.height / neonTex.image.width))), this.mat(new THREE.MeshBasicMaterial({ map: neonTex, transparent: true, depthWrite: false })));
    neon.position.set(0, 7.2, FL + 10.9);
    neon.rotation.y = Math.PI;
    const glowMat = this.mat(new THREE.MeshBasicMaterial({ color: '#ff5d93', transparent: true, opacity: 0.12, depthWrite: false }));
    const glow = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(11, 3.2)), glowMat);
    glow.position.set(0, 7.2, FL + 10.95);
    glow.rotation.y = Math.PI;
    this.root.add(floor, wall, glow, neon);
    const machineGeo = this.geo(new THREE.BoxGeometry(1.6, 4.4, 1.4));
    const screenGeo = this.geo(new THREE.PlaneGeometry(1.1, 1.0));
    const lit = ['#5ad1ff', '#ffd24a', '#7dff8a', '#ff8a3d'].map((c) => this.mat(new THREE.MeshBasicMaterial({ color: c })));
    const body = this.std('#2b2236', 0.5, { metalness: 0.3 });
    for (let i = 0; i < 10; i++) {
      const x = -13 + i * 2.9;
      if (Math.abs(x) < 3) continue;
      const m = new THREE.Mesh(machineGeo, body);
      m.position.set(x, PERSON_FLOOR + 2.2, FL + 10.1);
      const s = new THREE.Mesh(screenGeo, lit[i % lit.length]);
      s.position.set(x, PERSON_FLOOR + 3.2, FL + 9.39);
      s.rotation.y = Math.PI;
      this.root.add(m, s);
    }
  }

  private buildTable() {
    // The felt: the painted layout, texKit's felt as its bumps.
    const bump = this.tex(tintTex(feltTint().map, FW / 1.64, FL / 1.64));
    const feltMat = this.std('#ffffff', 0.95, { map: feltTexture(), bumpMap: bump, bumpScale: 0.6 });
    const felt = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(FW, FL).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, FL / 2)), feltMat);
    felt.receiveShadow = true;
    this.root.add(felt);

    // The rail: a wooden body round the tub, a padded leather cushion on top,
    // padded walls inside.
    const woodMat = this.std('#7a4524', 0.55, { map: this.tex(tintTex(woodTint().map, 1, 1)) });
    const padMap = padTint().map;
    const leather = (len: number) => this.std('#4a2217', 0.6, { map: this.tex(tintTex(padMap, 1, len / 6.56)) });
    const bodyH = RAIL.top - 0.16 - PERSON_FLOOR;
    const bodyY = PERSON_FLOOR + bodyH / 2;
    const side = (len: number, x: number, z: number, along: 'z' | 'x') => {
      const g = this.geo(along === 'z' ? new THREE.BoxGeometry(RAIL.w, bodyH, len) : new THREE.BoxGeometry(len, bodyH, RAIL.w));
      boxUV(g, 3.28);
      const m = new THREE.Mesh(g, woodMat);
      m.position.set(x, bodyY, z);
      m.castShadow = m.receiveShadow = true;
      const cg = this.geo(new THREE.CylinderGeometry(0.21, 0.21, len, 14, 1));
      const c = new THREE.Mesh(cg, leather(len));
      c.position.set(x, RAIL.top - 0.2, z);
      if (along === 'z') c.rotation.x = Math.PI / 2;
      else c.rotation.z = Math.PI / 2;
      c.castShadow = c.receiveShadow = true;
      this.root.add(m, c);
    };
    const L = FL + RAIL.w * 2;
    side(L, FW / 2 + RAIL.w / 2, FL / 2, 'z');
    side(L, -FW / 2 - RAIL.w / 2, FL / 2, 'z');
    side(FW + RAIL.w * 2, 0, -RAIL.w / 2, 'x');
    side(FW + RAIL.w * 2, 0, FL + RAIL.w / 2, 'x');
    // The tub's inner walls (dark padding) and the back wall's rubber.
    const wallH = RAIL.top - 0.2;
    const padWall = this.std('#123d29', 0.85, { map: this.tex(tintTex(padMap, FL / 6.56, 1)) });
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(FL, wallH)), padWall);
      w.position.set(sx * (FW / 2 - 0.004), wallH / 2, FL / 2);
      w.rotation.y = -sx * (Math.PI / 2);
      w.receiveShadow = true;
      this.root.add(w);
    }
    const near = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(FW, wallH)), padWall);
    near.position.set(0, wallH / 2, 0.004);
    this.root.add(near);
    const rubber = this.std('#26262a', 0.55);
    const back = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(FW, wallH)), rubber);
    back.position.set(0, wallH / 2, FL - 0.004);
    back.rotation.y = Math.PI;
    this.root.add(back);
    // Diamonds: four-sided pyramids pointing back down the table.
    const dGeo = this.geo(new THREE.ConeGeometry(0.1, 0.08, 4).rotateX(-Math.PI / 2));
    const cols = Math.floor(FW / 0.2);
    const rows = 3;
    const di = new THREE.InstancedMesh(dGeo, rubber, cols * rows);
    let n = 0;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols - (r % 2); c++) {
        this.dummy.position.set(-FW / 2 + 0.1 + c * 0.2 + (r % 2) * 0.1, 0.1 + r * ((wallH - 0.2) / (rows - 1)), FL - 0.045);
        this.dummy.updateMatrix();
        di.setMatrixAt(n++, this.dummy.matrix);
      }
    di.count = n;
    di.castShadow = di.receiveShadow = true;
    this.root.add(di);
  }

  private buildChips() {
    const g = this.geo(new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, 24, 1));
    for (const v of CHIP_TONES) {
      const t = chipTextures(v);
      const side = this.std('#ffffff', 0.45, { map: t.side });
      const top = this.std('#ffffff', 0.4, { map: t.top });
      const m = new THREE.InstancedMesh(g, [side, top, top], 160);
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      this.chipMeshes.set(v, m);
      this.root.add(m);
    }
  }

  private buildMarks() {
    const flat = this.geo(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI));
    const dim = this.mat(new THREE.MeshBasicMaterial({ color: '#06100b', transparent: true, opacity: 0.62, depthWrite: false }));
    const lock = this.mat(new THREE.MeshBasicMaterial({ map: lockTexture(), transparent: true, opacity: 0.9, depthWrite: false }));
    for (const id of BET_SPOTS) {
      const s = SPOTS[id];
      const d = new THREE.Mesh(flat, dim);
      d.scale.set(s.w - 0.03, 1, s.d - 0.03);
      d.position.set(wx(s.x), 0.004, s.z);
      d.visible = false;
      d.renderOrder = 1;
      const k = Math.min(0.36, Math.min(s.w, s.d) * 0.62);
      const ic = new THREE.Mesh(flat, lock);
      ic.scale.set(k, 1, k);
      // On the spot's empty corner, where its chips go, off the words.
      const c = chipAt(id);
      ic.position.set(wx(c.x), 0.006, c.z);
      ic.visible = false;
      ic.renderOrder = 2;
      this.lockDim.set(id, d);
      this.lockIcon.set(id, ic);
      this.root.add(d, ic);
    }
    this.hiMat = this.mat(new THREE.MeshBasicMaterial({ color: '#ffd24a', map: frameTexture(), transparent: true, depthWrite: false }));
    this.hiFillMat = this.mat(new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0.12, depthWrite: false }));
    this.hiFrame = new THREE.Mesh(flat, this.hiMat);
    this.hiFill = new THREE.Mesh(flat, this.hiFillMat);
    this.hiFrame.renderOrder = this.hiFill.renderOrder = 3;
    this.hiFrame.visible = this.hiFill.visible = false;
    this.root.add(this.hiFill, this.hiFrame);
  }

  private buildPuck() {
    const t = puckTextures();
    const h = 0.07;
    const body = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(PUCK.r, PUCK.r, h, 28)), this.std('#2a2a2e', 0.5));
    const faceGeo = this.geo(new THREE.CircleGeometry(PUCK.r * 0.98, 28).rotateX(-Math.PI / 2).rotateY(Math.PI));
    const on = new THREE.Mesh(faceGeo, this.std('#ffffff', 0.45, { map: t.on }));
    on.position.y = h / 2 + 0.002;
    const offGeo = this.geo(new THREE.CircleGeometry(PUCK.r * 0.98, 28).rotateX(-Math.PI / 2).rotateY(Math.PI).rotateX(Math.PI));
    const off = new THREE.Mesh(offGeo, this.std('#ffffff', 0.45, { map: t.off }));
    off.position.y = -h / 2 - 0.002;
    this.puck.add(body, on, off);
    this.puck.traverse((o) => {
      o.castShadow = true;
    });
    this.root.add(this.puck);
    this.placePuck(0);
  }

  private buildDice() {
    const g = this.geo(roundedBox(DIE, 2, DIE * 0.13));
    const tex = dieTextures();
    const mats = FACE_VALUE.map((v) => this.mat(new THREE.MeshStandardMaterial({ map: tex[v - 1], transparent: true, roughness: 0.18, metalness: 0.0 })));
    for (let i = 0; i < 2; i++) {
      const d = new THREE.Mesh(g, mats);
      d.castShadow = true;
      d.renderOrder = 4;
      this.dice.push(d);
      this.root.add(d);
    }
    // Resting at the far end until the first throw: a YO.
    this.restDice(5, 6);
  }

  private buildStickman(): THREE.Group {
    const H = this.hound;
    const g = H.g;
    g.scale.setScalar(1.25);
    g.position.set(wx(1.3), -0.35, FL + 1.35);
    g.rotation.y = Math.PI;
    // The stick, in its mouth, reaching over the table, with the hook.
    const stick = new THREE.Group();
    stick.position.set(0, -0.1, 0.42);
    stick.rotation.x = 0.2;
    const wood = this.std('#caa16a', 0.6);
    const pole = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.022, 0.03, 2.5, 8).rotateX(Math.PI / 2).translate(0, 0, 1.25)), wood);
    const hook = new THREE.Mesh(this.geo(new THREE.TorusGeometry(0.11, 0.022, 6, 14, Math.PI)), wood);
    hook.position.set(0, -0.11, 2.5);
    hook.rotation.y = Math.PI / 2;
    pole.castShadow = hook.castShadow = true;
    stick.add(pole, hook);
    H.head.add(stick);
    this.root.add(g);
    return stick;
  }

  private buildCrowd() {
    const shirts = ['#3d5a9e', '#9e3d4a', '#d9a441', '#3f8f6b', '#7a4fa8', '#c9653a', '#e4e0d6', '#2f3b4c', '#1d1d24', '#b8475f'];
    const trousers = ['#2c3440', '#3b3226', '#1f2a44', '#4a4f57', '#5b4636', '#22252b'];
    let k = 0;
    const add = (x: number, z: number, yaw: number, rail: boolean, drink: boolean) => {
      const i = k++;
      const woman = hash(i * 41 + 7) < 0.45;
      const d = makeDunker(TONES[i % TONES.length], woman ? 'woman' : 'man', {
        shirt: shirts[Math.floor(hash(i * 17 + 3) * shirts.length)],
        trousers: trousers[Math.floor(hash(i * 23 + 9) * trousers.length)],
        number: false,
        cap: hash(i * 37 + 1) < 0.25,
        shadows: false,
      });
      d.g.scale.setScalar(PERSON_H);
      d.g.position.set(x, PERSON_FLOOR, z);
      d.g.rotation.y = yaw;
      this.root.add(d.g);
      const drinkHand = drink ? (hash(i * 53 + 2) < 0.5 ? 'L' : 'R') : null;
      const glass = drink ? this.makeDrink(i) : null;
      if (glass) this.root.add(glass);
      this.fans.push({ d, rail, drinkHand, drink: glass, ph: hash(i * 31 + 4) * 6.28, baked: new THREE.Group(), yaw, away: hash(i * 71 + 6) < 0.5 ? 1 : -1 });
    };
    // Behind the stickman, facing the shooter.
    const n = 7;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 1.45 + (hash(i * 13 + 3) - 0.5) * 0.3;
      if (Math.abs(x - wx(1.3)) < 1.0) continue;
      add(x, FL + 3.1 + (hash(i * 3 + 1) - 0.5) * 0.5, Math.PI, false, hash(i * 7 + 2) < 0.6);
    }
    // Two along each side near the far end, at the rail, facing across the
    // table (Steve, Dec 2026: "put 2 crowd members on each side of the felt
    // near the top of the table - there seems to be empty space"); a drink in
    // one hand or set on the rail beside them.
    for (const side of [-1, 1])
      for (const [j, z] of [FL * 0.62, FL * 0.86].entries()) {
        const holds = (j + (side > 0 ? 1 : 0)) % 2 === 0;
        add(side * (FW / 2 + RAIL.w + SIDE_GAP), z, -side * Math.PI / 2, true, holds);
        if (!holds) {
          const g = this.makeDrink(k + 50);
          g.position.set(side * (FW / 2 + RAIL.w * 0.5), RAIL.top + 0.18, z + (j === 0 ? 0.55 : -0.55));
          this.root.add(g);
        }
      }
    this.stepCrowd(true);
    this.root.updateMatrixWorld(true);
    for (const f of this.fans) {
      f.baked = this.bake(f.d.g);
      this.root.add(f.baked);
      f.d.g.visible = false;
    }
  }

  // A figure as it stands now, merged into one mesh a material, in the
  // root's frame.
  private bake(src: THREE.Object3D): THREE.Group {
    const inv = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    const parts = new Map<THREE.Material, { pos: number[]; nor: number[]; idx: number[] }>();
    const m = new THREE.Matrix4();
    const nm = new THREE.Matrix3();
    const v = new THREE.Vector3();
    src.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const geo = mesh.geometry;
      const P = geo.getAttribute('position');
      const N = geo.getAttribute('normal');
      if (!P || !N) return;
      m.multiplyMatrices(inv, mesh.matrixWorld);
      nm.getNormalMatrix(m);
      let part = parts.get(mesh.material);
      if (!part) parts.set(mesh.material, (part = { pos: [], nor: [], idx: [] }));
      const base = part.pos.length / 3;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(m);
        part.pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        part.nor.push(v.x, v.y, v.z);
      }
      const I = geo.getIndex();
      if (I) for (let i = 0; i < I.count; i++) part.idx.push(base + I.getX(i));
      else for (let i = 0; i < P.count; i++) part.idx.push(base + i);
    });
    const g = new THREE.Group();
    for (const [mat, part] of parts) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(part.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(part.nor, 3));
      geo.setIndex(part.idx);
      g.add(new THREE.Mesh(this.geo(geo), mat));
    }
    return g;
  }

  // A glass with a drink in it: the glass see-through, the drink inside.
  private makeDrinkParts: { glass: THREE.BufferGeometry; liquid: THREE.BufferGeometry; glassM: THREE.Material; liquidM: THREE.Material[] } | null = null;
  private makeDrink(i: number): THREE.Group {
    if (!this.makeDrinkParts)
      this.makeDrinkParts = {
        glass: this.geo(new THREE.CylinderGeometry(0.085, 0.07, 0.22, 14, 1, true)),
        liquid: this.geo(new THREE.CylinderGeometry(0.074, 0.063, 0.14, 14)),
        glassM: this.std('#dfe8ef', 0.1, { transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
        liquidM: ['#c9852e', '#b8323f', '#e9d36a', '#7a3b1f'].map((c) => this.std(c, 0.3)),
      };
    const P = this.makeDrinkParts;
    const g = new THREE.Group();
    g.scale.setScalar(1.6);
    const liquid = new THREE.Mesh(P.liquid, P.liquidM[Math.floor(hash(i * 61 + 3) * P.liquidM.length)]);
    liquid.position.y = -0.035;
    const glass = new THREE.Mesh(P.glass, P.glassM);
    g.add(liquid, glass);
    return g;
  }

  // ── The screen's calls ──

  setInsets(i: Partial<CrapsInsets>) {
    this.insets = { top: i.top ?? this.insets.top, bottom: i.bottom ?? this.insets.bottom };
    this.restKey = '';
  }

  // These bets are locked (the player's level hasn't reached them): dimmed,
  // with a lock.
  setLocked(ids: SpotId[]) {
    const set = new Set(ids);
    for (const id of BET_SPOTS) {
      const on = set.has(id);
      this.lockDim.get(id)!.visible = on;
      this.lockIcon.get(id)!.visible = on;
    }
  }

  // The point (the puck ON over its number), or null (OFF in DON'T COME).
  setPoint(n: number | null) {
    const ok = n != null && POINT_NUMS.includes(n as PointNum);
    const to = ok ? { ...PUCK.on[n as PointNum], flip: 0 } : { ...PUCK.off, flip: 1 };
    if (to.x === this.puckTo.x && to.z === this.puckTo.z && to.flip === this.puckTo.flip) return;
    this.puckFrom = this.puckNow();
    this.puckTo = to;
    this.puckT0 = this.t;
  }

  // The chips on the table, spot by spot (the server's `table`): stacks that
  // went come in from your side, stacks that are gone go back to you. While a
  // payout is playing, waits for it.
  setStakes(table: Partial<Record<SpotId, number>>) {
    if (this.t < this.payEnd) {
      this.pending = { ...table };
      return;
    }
    this.applyStakes(table);
  }

  // A spot outlined in gold (the one being bet), or null.
  highlight(id: SpotId | null) {
    this.hiOn = id && ALL_SPOTS[id] ? id : null;
    const on = !!this.hiOn;
    this.hiFrame.visible = this.hiFill.visible = on;
    if (!this.hiOn) return;
    const s = ALL_SPOTS[this.hiOn];
    for (const m of [this.hiFrame, this.hiFill]) {
      m.scale.set(s.w + 0.06, 1, s.d + 0.06);
      m.position.set(wx(s.x), 0.008, s.z);
    }
  }

  // The bet spot under a point of the view (pixels from its top left), or
  // null: a ray from the camera through the point to the felt.
  pick(x: number, y: number, w: number, h: number): BetId | null {
    if (!this.camera || w <= 0 || h <= 0) return null;
    this.ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.camera);
    const o = this.ray.ray.origin;
    const d = this.ray.ray.direction;
    if (d.y >= -1e-6) return null;
    const k = -o.y / d.y;
    return spotAt(-(o.x + d.x * k), o.z + d.z * k);
  }

  // Where a spot's chips show on the view, in pixels (for a "+25").
  screenOf(id: SpotId, w: number, h: number): { x: number; y: number } | null {
    if (!this.camera || !ALL_SPOTS[id]) return null;
    const c = chipAt(id);
    this.v.set(wx(c.x), 0.1, c.z).project(this.camera);
    return { x: ((this.v.x + 1) / 2) * w, y: ((1 - this.v.y) / 2) * h };
  }

  // The dice fly from the shooter's end, bounce on the felt, hit the back
  // wall and settle showing d1 and d2 (about 1.6 s), then 'landed'.
  throwDice({ d1, d2, power = 0.6, angle = 0 }: ThrowInput) {
    const p = clamp01(power);
    const a = Math.max(-1, Math.min(1, angle));
    const seed = d1 * 7 + d2 * 13 + Math.round(p * 100) * 3 + Math.round(a * 100) * 5;
    const flight = (i: number, v: number): DieFlight => {
      const r = (k: number) => hash(seed * 17 + i * 101 + k);
      const side = i === 0 ? -1 : 1;
      const S = { x: 0.35 + side * 0.12, y: 1.5, z: -0.35 };
      const B = { x: a * 0.9 + side * 0.18 + (r(1) - 0.5) * 0.3, y: 0, z: FL - 2.4 - (1 - p) * 0.9 + (r(2) - 0.5) * 0.5 };
      const Wl = { x: B.x + a * 0.3 + side * 0.1, y: 0.22 + p * 0.2, z: FL - DIE / 2 - 0.05 };
      const L = { x: Wl.x + side * 0.15 + (r(3) - 0.5) * 0.3, y: 0, z: FL - 0.95 - r(4) * 0.4 };
      const R = { x: Math.max(-2.6, Math.min(2.6, L.x + side * 0.22 + (r(5) - 0.5) * 0.25)), y: 0, z: FL - 1.25 - p * 0.25 - r(6) * 0.45 };
      const yaw = (r(7) - 0.5) * 1.2;
      const qEnd = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromUnitVectors(FACE_NORMAL[v], new THREE.Vector3(0, 1, 0)));
      const ax = (k: number) => new THREE.Vector3(r(k) - 0.5, r(k + 1) - 0.5, r(k + 2) - 0.5).normalize();
      return {
        qEnd,
        a1: ax(10),
        a2: ax(20),
        th1: (5 + p * 4 + r(8) * 2) * Math.PI,
        th2: (2 + r(9) * 1.5) * Math.PI,
        S,
        B,
        Wl,
        L,
        R,
        lag: i * 0.05,
        H: 1.0 + p * 0.9,
      };
    };
    // Keep the two apart where they come to rest.
    const f1 = flight(0, d1);
    const f2 = flight(1, d2);
    if (Math.abs(f1.R.x - f2.R.x) < DIE * 1.4 && Math.abs(f1.R.z - f2.R.z) < DIE * 1.4) {
      const mid = (f1.R.x + f2.R.x) / 2;
      f1.R.x = mid - DIE * 0.75;
      f2.R.x = mid + DIE * 0.75;
    }
    this.thr = { t0: this.t, d1, d2, dice: [f1, f2], wallSent: false, landSent: false };
    this.reach = -10;
  }

  // The roll's bets settle: losers swept to the dealer, winners paid from the
  // dealer and the winnings back to you, moved come bets to their numbers,
  // pushes hop. About 2 s, then 'paid' (and any setStakes waiting applies).
  payout(results: PayResult[]) {
    const now = this.t;
    for (const r of results) {
      const st = this.stacks.get(r.spot);
      const at = chipAt(r.spot);
      if (r.outcome === 'lose') {
        if (!st) continue;
        st.moves.push({ from: null, to: { ...BANK, y: 0 }, t0: now + 0.15, dur: 0.6, arc: 0.25, remove: true });
        this.stacks.delete(r.spot);
        this.fx.push(st);
      } else if (r.outcome === 'win') {
        const amt = r.amount ?? st?.amount ?? 0;
        if (amt <= 0) continue;
        // The winnings stack beside it, toward the middle of the table.
        const beside = { x: at.x + (at.x > 0 ? -0.48 : 0.48), y: 0, z: at.z };
        const pay: Stack = { amount: amt, values: chipsFor(amt, 12), at: { ...BANK }, shown: false, moves: [], scale: 1, seed: hash(amt + now * 1000) * 1e6 };
        pay.moves.push({ from: { ...BANK }, to: beside, t0: now + 0.45, dur: 0.6, arc: 0.6 });
        pay.moves.push({ from: null, to: toPlayer(at.x), t0: now + 1.45, dur: 0.5, arc: 0.3, remove: true });
        this.fx.push(pay);
      } else if (r.outcome === 'push') {
        if (st) st.moves.push({ from: null, to: { x: at.x, y: 0, z: at.z }, t0: now + 0.3, dur: 0.35, arc: 0.18 });
      } else if (r.outcome === 'move' && r.to && st) {
        const to = chipAt(r.to);
        const there = this.stacks.get(r.to);
        if (there) {
          this.stacks.delete(r.to);
          st.amount += there.amount;
          st.values = chipsFor(st.amount);
          there.moves.push({ from: null, to: { x: to.x, y: 0, z: to.z }, t0: now, dur: 0.01, arc: 0, remove: true });
          this.fx.push(there);
        }
        st.moves.push({ from: null, to: { x: to.x, y: 0, z: to.z }, t0: now + 0.2, dur: 0.65, arc: 0.3 });
        this.stacks.delete(r.spot);
        this.stacks.set(r.to, st);
      }
    }
    // The camera heads back now, to watch the chips.
    if (this.thr?.landSent) this.landedAt = Math.min(this.landedAt, now - 0.35);
    this.payEnd = now + 2.05;
    this.chipsDirty = true;
  }

  // The crowd jumps with their arms up.
  cheer() {
    this.cheerAt = this.t;
    this.groanAt = -10;
  }

  // The crowd groans (a seven-out, craps on the come-out): heads drop, hands
  // go to heads, some turn away from the table (Steve, Dec 2026: "when we crap
  // out, have them sad or looking a different way").
  groan() {
    this.groanAt = this.t;
    this.cheerAt = -10;
  }

  // 'follow': the camera dips after the dice on a throw (the default);
  // 'rest': it stays behind the shooter.
  setCamera(mode: CrapsCamera) {
    this.camMode = mode;
  }

  // Dice in the air or chips still moving.
  busy(): boolean {
    return (this.thr != null && !this.thr.landSent) || this.t < this.payEnd;
  }

  // ── Each frame ──

  step(dt: number, camera: THREE.PerspectiveCamera, w: number, h: number) {
    this.t += dt;
    this.camera = camera;
    this.stepDice();
    this.stepChips();
    this.stepPuck();
    this.stepHound();
    this.stepCrowd();
    if (this.hiOn) {
      const k = 0.5 + 0.5 * Math.sin(this.t * 5);
      this.hiMat.opacity = 0.65 + 0.35 * k;
      this.hiFillMat.opacity = 0.08 + 0.1 * k;
    }
    if (this.pending && this.t >= this.payEnd) {
      const p = this.pending;
      this.pending = null;
      this.applyStakes(p);
    }
    if (this.payEnd > 0 && this.t >= this.payEnd) {
      this.payEnd = -1;
      this.onEvent?.({ type: 'paid' });
    }
    this.stepCamera(camera, w, h);
  }

  // ── Dice ──

  private restDice(d1: number, d2: number) {
    [d1, d2].forEach((v, i) => {
      const d = this.dice[i];
      this.q.setFromAxisAngle(this.v.set(0, 1, 0), 0.3 - i * 0.5).multiply(this.q2.setFromUnitVectors(FACE_NORMAL[v], this.s.set(0, 1, 0)));
      d.quaternion.copy(this.q);
      d.position.set(wx(-0.25 + i * 0.5), DIE / 2, FL - 1.4);
    });
  }

  private stepDice() {
    const th = this.thr;
    if (!th) return;
    const t = this.t - th.t0;
    // At rest a moment after landing: nothing more to move.
    if (th.landSent && t > T_END + 0.6) return;
    th.dice.forEach((f, i) => this.placeDie(this.dice[i], f, t - f.lag));
    if (!th.wallSent && t >= T_W) {
      th.wallSent = true;
      this.onEvent?.({ type: 'wall' });
    }
    if (!th.landSent && t >= T_END + 0.1) {
      th.landSent = true;
      this.landedAt = this.t;
      this.reach = this.t;
      this.onEvent?.({ type: 'landed', d1: th.d1, d2: th.d2 });
    }
  }

  private placeDie(m: THREE.Mesh, f: DieFlight, t: number) {
    const tt = Math.max(0, t);
    let x: number;
    let y: number;
    let z: number;
    if (tt < T_B) {
      const s = tt / T_B;
      x = mix(f.S.x, f.B.x, s);
      z = mix(f.S.z, f.B.z, s);
      // Up out of the hand and down onto the felt.
      y = f.S.y * (1 - s) * (1 - s) + f.H * 4 * s * (1 - s) * (1 - s * 0.35);
    } else if (tt < T_W) {
      const s = (tt - T_B) / (T_W - T_B);
      x = mix(f.B.x, f.Wl.x, s);
      z = mix(f.B.z, f.Wl.z, s);
      y = mix(0, f.Wl.y, s) + 0.45 * 4 * s * (1 - s);
    } else if (tt < T_L) {
      const s = (tt - T_W) / (T_L - T_W);
      x = mix(f.Wl.x, f.L.x, s);
      z = mix(f.Wl.z, f.L.z, s);
      y = mix(f.Wl.y, 0, s) + 0.25 * 4 * s * (1 - s);
    } else if (tt < T_R) {
      const s = (tt - T_L) / (T_R - T_L);
      const e = 1 - (1 - s) * (1 - s);
      x = mix(f.L.x, f.R.x, e);
      z = mix(f.L.z, f.R.z, e);
      // One small hop as it rolls out.
      y = s < 0.35 ? 0.12 * 4 * (s / 0.35) * (1 - s / 0.35) : 0;
    } else {
      x = f.R.x;
      z = f.R.z;
      y = 0;
    }
    // The tumble: one spin to the wall, another after it slowing to rest.
    const th1 = tt < T_W ? f.th1 * (1 - tt / T_W) : 0;
    const th2 = tt < T_W ? f.th2 : f.th2 * (1 - easeOut((tt - T_W) / (T_R - T_W)));
    this.q.copy(f.qEnd);
    this.q2.setFromAxisAngle(f.a2, th2);
    this.q.multiply(this.q2);
    this.q2.setFromAxisAngle(f.a1, th1);
    this.q.multiply(this.q2);
    // A rock as it settles.
    if (tt > T_R && tt < T_END + 0.2) {
      const s = (tt - T_R) / (T_END + 0.2 - T_R);
      this.q2.setFromAxisAngle(f.a1, Math.sin(s * Math.PI * 3) * 0.09 * (1 - s));
      this.q.multiply(this.q2);
    }
    m.quaternion.copy(this.q);
    // Resting on its lowest corner or edge, never through the felt.
    this.m4.makeRotationFromQuaternion(this.q);
    const e = this.m4.elements;
    const support = (DIE / 2) * (Math.abs(e[1]) + Math.abs(e[5]) + Math.abs(e[9])) * 0.94;
    m.position.set(wx(x), y + Math.max(DIE / 2, support), z);
  }

  // ── Chips ──

  private applyStakes(table: Partial<Record<SpotId, number>>) {
    const now = this.t;
    const ids = new Set<SpotId>([...(Object.keys(table) as SpotId[]), ...this.stacks.keys()]);
    for (const id of ids) {
      if (!ALL_SPOTS[id]) continue;
      const b = Math.max(0, Math.floor(table[id] ?? 0));
      const st = this.stacks.get(id);
      const a = st?.amount ?? 0;
      if (a === b) continue;
      const at = chipAt(id);
      if (st && b === 0) {
        st.moves.push({ from: null, to: toPlayer(at.x), t0: now, dur: 0.45, arc: 0.3, remove: true });
        this.stacks.delete(id);
        this.fx.push(st);
      } else if (!st) {
        const from = toPlayer(at.x);
        const ns: Stack = { amount: b, values: chipsFor(b), at: { ...from }, shown: false, moves: [], scale: 1, seed: hash(id.length * 977 + b) * 1e6 };
        ns.moves.push({ from, to: { x: at.x, y: 0, z: at.z }, t0: now, dur: 0.42, arc: 0.35 });
        this.stacks.set(id, ns);
      } else {
        st.amount = b;
        st.values = chipsFor(b);
        st.moves.push({ from: null, to: { x: at.x, y: 0, z: at.z }, t0: now, dur: 0.25, arc: 0.12 });
      }
    }
    this.chipsDirty = true;
  }

  private advance(st: Stack): boolean {
    // false: the stack is done and gone.
    while (st.moves.length) {
      const mv = st.moves[0];
      if (this.t < mv.t0) return true;
      if (!mv.from) mv.from = { ...st.at };
      st.shown = true;
      const s = clamp01((this.t - mv.t0) / mv.dur);
      const e = smooth(s);
      st.at.x = mix(mv.from.x, mv.to.x, e);
      st.at.z = mix(mv.from.z, mv.to.z, e);
      st.at.y = mix(mv.from.y, mv.to.y, e) + mv.arc * 4 * s * (1 - s);
      st.scale = mv.remove && s > 0.8 ? Math.max(0, (1 - s) / 0.2) : 1;
      this.chipsDirty = true;
      if (s < 1) return true;
      st.moves.shift();
      if (mv.remove) return false;
    }
    st.shown = true;
    return true;
  }

  private stepChips() {
    for (const st of this.stacks.values()) this.advance(st);
    this.fx = this.fx.filter((st) => this.advance(st));
    if (!this.chipsDirty) return;
    this.chipsDirty = false;
    for (const m of this.chipMeshes.values()) m.count = 0;
    const draw = (st: Stack) => {
      if (!st.shown || st.scale <= 0) return;
      st.values.forEach((v, i) => {
        const m = this.chipMeshes.get(v) ?? this.chipMeshes.get(1)!;
        if (m.count >= m.instanceMatrix.count) return;
        const j = st.seed + i * 7;
        this.dummy.position.set(wx(st.at.x) + (hash(j) - 0.5) * 0.018, st.at.y + CHIP_H * (i + 0.5) * st.scale, st.at.z + (hash(j + 3) - 0.5) * 0.018);
        this.dummy.rotation.set(0, hash(j + 5) * 6.28, 0);
        this.dummy.scale.setScalar(st.scale);
        this.dummy.updateMatrix();
        m.setMatrixAt(m.count++, this.dummy.matrix);
      });
    };
    for (const st of this.stacks.values()) draw(st);
    for (const st of this.fx) draw(st);
    for (const m of this.chipMeshes.values()) m.instanceMatrix.needsUpdate = true;
  }

  // ── The puck ──

  private puckNow() {
    const s = smooth((this.t - this.puckT0) / 0.55);
    return {
      x: mix(this.puckFrom.x, this.puckTo.x, s),
      z: mix(this.puckFrom.z, this.puckTo.z, s),
      flip: mix(this.puckFrom.flip, this.puckTo.flip, s),
    };
  }

  private placePuck(lift: number) {
    const p = this.puckNow();
    this.puck.position.set(wx(p.x), 0.035 + lift, p.z);
    this.puck.rotation.set(p.flip * Math.PI, 0, 0);
  }

  private stepPuck() {
    const s = (this.t - this.puckT0) / 0.55;
    if (s > 1.2) return;
    this.placePuck(0.45 * 4 * clamp01(s) * (1 - clamp01(s)));
  }

  // ── The stickman and the crowd ──

  private stepHound() {
    const H = this.hound;
    animateHound(H, this.t, 0);
    // After the dice land: look at them and reach the stick over.
    const r = this.t - this.reach;
    const k = r >= 0 && r < 1.4 ? Math.sin((r / 1.4) * Math.PI) : 0;
    let yaw = 0;
    if (this.thr) {
      const d = this.dice[0].position;
      const hp = H.g.position;
      yaw = Math.max(-0.5, Math.min(0.5, Math.atan2(d.x - hp.x, hp.z - d.z) * 0.6)) * (this.thr.landSent ? 1 : smooth((this.t - this.thr.t0) / 0.6));
    }
    H.head.rotation.y = -yaw;
    H.head.rotation.x = 0.05 + Math.sin(this.t * 1.3) * 0.03 + k * 0.15;
    H.rig.rotation.x = k * 0.12;
    this.stick.rotation.x = 0.2 + k * 0.14;
  }

  private stepCrowd(force = false) {
    const c = this.t - this.cheerAt;
    const cheering = c >= 0 && c < 1.8;
    const gr = this.t - this.groanAt;
    const groaning = gr >= 0 && gr < GROAN_S;
    if (!cheering && !groaning && !this.crowdDirty && !force) return;
    this.crowdDirty = cheering || groaning;
    // Moving: the posable figures; still: the merged ones (the rest pose).
    for (const f of this.fans) {
      f.d.g.visible = this.crowdDirty || force;
      f.baked.visible = !f.d.g.visible;
    }
    const fade = cheering ? Math.min(1, c / 0.2) * Math.min(1, (1.8 - c) / 0.3) : 0;
    const sad = groaning ? Math.min(1, gr / 0.35) * Math.min(1, (GROAN_S - gr) / 0.6) : 0;
    // The rail in a side person's own frame (one unit tall, facing +z).
    const railY = (RAIL.top + 0.03 - PERSON_FLOOR) / PERSON_H;
    const railZ = (SIDE_GAP + RAIL.w * 0.5) / PERSON_H;
    const v = this.tmpV;
    for (const f of this.fans) {
      const p = dunkerStand();
      const hop = fade * Math.abs(Math.sin(c * 7 + f.ph)) * 0.05;
      p.pelvis.y += hop;
      p.footL.y += hop;
      p.footR.y += hop;
      // Standing: leaning on the rail and looking down at the felt, or upright.
      p.lean = (f.rail ? 0.24 : 0.04) * (1 - fade) - 0.06 * fade;
      p.look = (f.rail ? 0.3 : 0.12) * (1 - fade) - 0.25 * fade;
      for (const s of ['L', 'R'] as const) {
        const sx = s === 'L' ? 1 : -1;
        const h = s === 'L' ? p.handL : p.handR;
        if (f.drinkHand === s) h.set(sx * 0.07, 0.73, 0.12);
        else if (f.rail) h.set(sx * 0.15, railY, railZ);
        // Arms up when the table wins, waving a little (the drink too).
        const up = this.tmpUp.set(sx * 0.2, 1.07 + Math.sin(c * 9 + f.ph + sx) * 0.02, 0.04);
        h.lerp(up, fade);
        // Sad: half put their hands on their heads, the rest hands on hips.
        const head = f.away > 0;
        const sadAt = this.tmpSad.set(sx * (head ? 0.075 : 0.13), head ? 0.95 : 0.52, head ? 0.035 : -0.01);
        if (f.drinkHand === s && !head) sadAt.set(sx * 0.12, 0.6, 0.07);
        h.lerp(sadAt, sad);
      }
      p.lean += sad * (0.28 - p.lean);
      p.look += sad * (0.65 - p.look);
      p.bend += sad * f.away * 0.08;
      p.pelvis.y -= sad * 0.012;
      // And the ones not holding their heads turn away from the table.
      f.d.g.rotation.y = f.yaw + (f.away < 0 ? sad * 0.9 * (hash(f.ph * 100) < 0.5 ? 1 : -1) : sad * 0.2);
      f.d.pose(p);
      if (f.drink && f.drinkHand) {
        f.d.hand(f.drinkHand, v);
        f.d.g.localToWorld(v);
        f.drink.position.set(v.x, v.y + 0.07, v.z);
      }
    }
  }

  // ── The camera ──

  // Behind the shooter looking down the table, as close as fits the whole
  // rail in the view (between the insets), centred by a lens shift.
  private fit(w: number, h: number) {
    const aspect = w / h;
    const cam = this.fitCam;
    cam.fov = FOV;
    cam.aspect = aspect;
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
    const look = new THREE.Vector3(0, 0, FL * 0.5);
    const dir = new THREE.Vector3(0, Math.sin(PITCH), -Math.cos(PITCH));
    // The felt fills the view (Steve, Dec 2026: "is there a way to zoom in or
    // take away the excess brown. seems like a waste of space"): its edges and
    // a sliver of the rail's inner edge, the rail's wood running off the sides
    // and the stickman and the crowd past the far end cropped as they fall.
    const ox = FW / 2 + 0.12;
    const pts: THREE.Vector3[] = [];
    for (const y of [0, RAIL.top])
      for (const z of [-0.12, FL + 0.12]) pts.push(new THREE.Vector3(ox, y, z), new THREE.Vector3(-ox, y, z));
    const availW = 2 * 0.96;
    const top = Math.min(this.insets.top, h * 0.4);
    const bottom = Math.min(this.insets.bottom, h * 0.4);
    const availH = 2 * (1 - (top + bottom) / h) - 0.06;
    const box = (dist: number) => {
      cam.position.copy(look).addScaledVector(dir, dist);
      cam.lookAt(look);
      cam.updateMatrixWorld();
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (const p of pts) {
        this.v.copy(p).project(cam);
        x0 = Math.min(x0, this.v.x);
        x1 = Math.max(x1, this.v.x);
        y0 = Math.min(y0, this.v.y);
        y1 = Math.max(y1, this.v.y);
      }
      return { x0, x1, y0, y1 };
    };
    let lo = 4;
    let hi = 80;
    for (let k = 0; k < 28; k++) {
      const mid = (lo + hi) / 2;
      const b = box(mid);
      if (b.x1 - b.x0 <= availW && b.y1 - b.y0 <= availH) hi = mid;
      else lo = mid;
    }
    const b = box(hi);
    // The table's near rail on the band's bottom; room to spare goes to the
    // top (the stickman, the crowd and the sign), not to the rail's wood.
    const bandBottom = -1 + (2 * bottom) / h + 0.03;
    const wantY = bandBottom + (b.y1 - b.y0) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const cx = (b.x0 + b.x1) / 2;
    this.rest.pos.copy(cam.position);
    this.rest.look.copy(look);
    this.rest.offY = ((wantY - cy) * h) / 2;
    this.rest.offX = (cx * w) / 2;
  }

  private stepCamera(camera: THREE.PerspectiveCamera, w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    const key = `${w}x${h}:${this.insets.top}:${this.insets.bottom}`;
    if (key !== this.restKey) {
      this.restKey = key;
      this.fit(w, h);
    }
    // Follow: in over the first 0.35 s of a throw, held 0.6 s after it lands,
    // then back over 0.9 s.
    let want = 0;
    const th = this.thr;
    if (th && this.camMode === 'follow') {
      const t = this.t - th.t0;
      if (!th.landSent) want = smooth(t / 0.35);
      else want = 1 - smooth((this.t - this.landedAt - 0.35) / 0.8);
    }
    this.follow = want;
    let px = this.rest.pos.x;
    let py = this.rest.pos.y;
    let pz = this.rest.pos.z;
    let lx = this.rest.look.x;
    let ly = this.rest.look.y;
    let lz = this.rest.look.z;
    if (want > 0.001) {
      const a = this.dice[0].position;
      const b = this.dice[1].position;
      const mx = (a.x + b.x) / 2;
      const mz = (a.z + b.z) / 2;
      this.fLook.lerp(this.v.set(mx * 0.7, 0.15, mz + 0.4), 1 - Math.exp(-10 * (1 / 60)));
      const fz = Math.min(FL - 7.4, this.fLook.z - 6.8);
      const k = want;
      px = mix(px, this.fLook.x * 0.5, k);
      py = mix(py, 6.4, k);
      pz = mix(pz, fz, k);
      lx = mix(lx, this.fLook.x, k);
      ly = mix(ly, this.fLook.y, k);
      lz = mix(lz, this.fLook.z, k);
    } else {
      this.fLook.set(0.2, 0.3, 1.5);
    }
    camera.position.set(px, py, pz);
    camera.lookAt(lx, ly, lz);
    const off = 1 - want;
    camera.fov = FOV;
    camera.aspect = w / h;
    camera.near = 0.3;
    camera.far = 200;
    camera.setViewOffset(w, h, this.rest.offX * off, this.rest.offY * off, w, h);
    camera.updateProjectionMatrix();
  }

  dispose() {
    disposeTree(this.hound.g);
    for (const m of this.chipMeshes.values()) m.dispose();
    for (const f of this.fans) disposeTree(f.d.g);
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    // The painted textures are kept for the session (made once); the clones
    // with their own repeat, and the neon sign, go.
    for (const t of this.texs) t.dispose();
    this.root.clear();
  }
}

