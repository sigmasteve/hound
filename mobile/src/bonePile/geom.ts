import type { Cell } from './rules';

// Bone Pile's sizes and its camera (0390). Plain math, no three.js: the
// world (boneWorld.ts) and anything on the screen that needs a tile's place
// read the same numbers.
//
// World units: x across (columns), y up, z toward the camera (rows go +z).
// A tile is 1.0 wide, 1.32 deep and 0.62 tall with 0.04 between; each layer
// is 0.62 up and shifted -0.1 x, -0.12 z, so the stack shows its steps. The
// pile is centred on the table by its bottom layer.

export const TILE = { w: 1.0, d: 1.32, h: 0.62 } as const;
export const GAP = 0.04;
export const LAYER_DX = -0.1;
export const LAYER_DZ = -0.12;
export const STEP_X = TILE.w + GAP;
export const STEP_Z = TILE.d + GAP;

// The table (felt inside the frame), centred on the pile: room for the
// largest layout (12 columns by 10 rows) and the bowl above it, and deeper
// on the far side so the felt reaches up behind the HUD on a tall phone.
export const TABLE = { halfW: 7.6, near: 9.2, far: 14, frame: 0.7 } as const;

export interface PileFrame {
  // Subtracted from a cell's raw position so the bottom layer is centred.
  ox: number;
  oz: number;
  // The pile's footprint (all layers) and its height, centred.
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  // Where the bowl sits (pairs fly there): beyond the top right corner.
  bowl: { x: number; z: number };
}

const rawX = (L: number, c: number) => c * STEP_X + L * LAYER_DX;
const rawZ = (L: number, r: number) => r * STEP_Z + L * LAYER_DZ;

export function pileFrame(cells: Cell[]): PileFrame {
  let a = Infinity;
  let b = -Infinity;
  let p = Infinity;
  let q = -Infinity;
  let top = 0;
  for (const [L, r, c] of cells) {
    if (L !== 0) continue;
    a = Math.min(a, rawX(0, c));
    b = Math.max(b, rawX(0, c));
    p = Math.min(p, rawZ(0, r));
    q = Math.max(q, rawZ(0, r));
  }
  if (!Number.isFinite(a)) a = b = p = q = 0;
  const ox = (a + b) / 2;
  const oz = (p + q) / 2;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [L, r, c] of cells) {
    const x = rawX(L, c) - ox;
    const z = rawZ(L, r) - oz;
    minX = Math.min(minX, x - TILE.w / 2);
    maxX = Math.max(maxX, x + TILE.w / 2);
    minZ = Math.min(minZ, z - TILE.d / 2);
    maxZ = Math.max(maxZ, z + TILE.d / 2);
    top = Math.max(top, (L + 1) * TILE.h);
  }
  if (!Number.isFinite(minX)) minX = maxX = minZ = maxZ = 0;
  return { ox, oz, minX, maxX, minZ, maxZ, topY: top, bowl: { x: Math.min(maxX - 0.5, TABLE.halfW - 1), z: Math.max(minZ - 1.0, -TABLE.far + 0.9) } };
}

// A cell's place: the centre of its footprint, y its bottom.
export function cellPos(cell: Cell, f: PileFrame): { x: number; y: number; z: number } {
  const [L, r, c] = cell;
  return { x: rawX(L, c) - f.ox, y: L * TILE.h, z: rawZ(L, r) - f.oz };
}

// ── The camera ──
// Looking down at the pile from in front, the whole pile and the bowl fitted
// inside the view less the screen's insets (a HUD above, buttons below),
// centred there by a lens shift. 55° above the table like the mock-up; on a
// tall phone, where the width decides the size, it looks down more steeply
// (up to 60°) so the tiles stand taller on the screen and are easier to tap.

export const FOV = 34;
export const ELEVATION = (55 * Math.PI) / 180;
export const MAX_ELEVATION = (60 * Math.PI) / 180;

export interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}
export const DEFAULT_INSETS: Insets = { top: 104, bottom: 120, left: 10, right: 10 };

export interface CamFit {
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  // The lens shift, in pixels of the view (three's setViewOffset x and y).
  offX: number;
  offY: number;
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// The points the camera must keep in view: every tile's box corners and the
// bowl.
export function fitPoints(cells: Cell[], f: PileFrame): V3[] {
  const pts: V3[] = [];
  const hw = TILE.w / 2;
  const hd = TILE.d / 2;
  for (const cell of cells) {
    const p = cellPos(cell, f);
    for (const dx of [-hw, hw]) for (const dz of [-hd, hd]) for (const y of [p.y, p.y + TILE.h]) pts.push([p.x + dx, y, p.z + dz]);
  }
  for (const dx of [-0.8, 0.8]) for (const dz of [-0.8, 0.8]) pts.push([f.bowl.x + dx, 0.5, f.bowl.z + dz]);
  return pts;
}

// NDC bounds of the points from a camera at `pos` looking at `target`.
function bounds(pts: V3[], pos: V3, target: V3, fov: number, aspect: number) {
  const fw = norm(sub(target, pos));
  const right = norm(cross(fw, [0, 1, 0]));
  const up = cross(right, fw);
  const ty = Math.tan(((fov / 2) * Math.PI) / 180);
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    const v = sub(p, pos);
    const z = Math.max(0.01, dot(v, fw));
    const x = dot(v, right) / (z * ty * aspect);
    const y = dot(v, up) / (z * ty);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x0, x1, y0, y1 };
}

function fitAt(pts: V3[], f: PileFrame, w: number, h: number, insets: Insets, margin: number, elev: number) {
  const aspect = w / Math.max(1, h);
  const target: V3 = [(f.minX + f.maxX) / 2, f.topY * 0.3, (f.minZ + f.maxZ) / 2 - 0.3];
  const dir: V3 = [0, Math.sin(elev), Math.cos(elev)];
  // The safe rect in NDC.
  const sx0 = -1 + (2 * insets.left) / w;
  const sx1 = 1 - (2 * insets.right) / w;
  const sy0 = -1 + (2 * insets.bottom) / h;
  const sy1 = 1 - (2 * insets.top) / h;
  const sw = Math.max(0.2, sx1 - sx0) / (1 + margin);
  const sh = Math.max(0.2, sy1 - sy0) / (1 + margin);
  const at = (d: number): V3 => [target[0] + dir[0] * d, target[1] + dir[1] * d, target[2] + dir[2] * d];
  let lo = 2;
  let hi = 300;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    const b = bounds(pts, at(mid), target, FOV, aspect);
    if (Math.max((b.x1 - b.x0) / sw, (b.y1 - b.y0) / sh) > 1) lo = mid;
    else hi = mid;
  }
  const pos = at(hi);
  const b = bounds(pts, pos, target, FOV, aspect);
  // Shift the picture so the pile's middle is the safe rect's middle.
  const dx = (sx0 + sx1) / 2 - (b.x0 + b.x1) / 2;
  const dy = (sy0 + sy1) / 2 - (b.y0 + b.y1) / 2;
  const fit: CamFit = { pos, target, fov: FOV, offX: (-dx * w) / 2, offY: (dy * h) / 2 };
  // How much of the safe height the pile uses (1 when the height decides).
  return { fit, fillH: (b.y1 - b.y0) / sh };
}

export function fitCamera(pts: V3[], f: PileFrame, w: number, h: number, insets: Insets = DEFAULT_INSETS, margin = 0.03): CamFit {
  let best = fitAt(pts, f, w, h, insets, margin, ELEVATION);
  // Steeper, a degree at a time, while there's height to spare.
  for (let e = ELEVATION + Math.PI / 180; e <= MAX_ELEVATION + 1e-6 && best.fillH < 0.97; e += Math.PI / 180) {
    const next = fitAt(pts, f, w, h, insets, margin, e);
    best = next;
  }
  return best.fit;
}
