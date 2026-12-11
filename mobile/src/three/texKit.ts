import * as THREE from 'three';

// Surfaces for Hound's 3D worlds, made on the phone (no image files to ship;
// Steve, Dec 2026: "they look more 2D within a 3D world. We should have more
// texture, lanes on parking lot, buildings looking like it"): brick and
// cinderblock with normal maps (the mortar sits back and catches the light),
// asphalt, concrete slabs, a hardwood court and building fronts with windows.
// Seeded noise painted into DataTextures, like Hound Range's rangeTex.ts.
// Plain three.js, so only a world behind HAS_3D may import it.
//
// Each texture covers a known size in feet (`FT`), so a surface sets its
// repeat from its own size (`fit`), and a box gets a material per face
// (`boxMats`) so the bricks are the same size on every side.

function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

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

function fbm(x: number, y: number, period: number, seed: number, oct = 4): number {
  let v = 0;
  let amp = 0.5;
  let f = 1;
  for (let o = 0; o < oct; o++) {
    v += amp * vnoise(x * f, y * f, period * f, seed + o);
    amp *= 0.5;
    f *= 2;
  }
  return v;
}

// One tiling noise field, 256 square, made once and sampled by every
// texture at its own scale (n()): building a field per texture cost 4.5 s
// without a JIT, about what Hermes is.
const N = 256;
const fields = new Map<number, Float32Array>();
function field(seed: number): Float32Array {
  let f = fields.get(seed);
  if (!f) {
    f = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f[y * N + x] = fbm(x / 32, y / 32, N / 32, seed, 4);
    fields.set(seed, f);
  }
  return f;
}
// Noise at pixel (x, y) with features `scale` px across (32, 16, 8 or 4, so
// it still tiles), shifted by the seed.
function n(x: number, y: number, scale: 32 | 16 | 8 | 4, seed: number): number {
  const k = 32 / scale;
  const ox = (seed * 97) & 255;
  const oy = (seed * 57) & 255;
  return field(1)[(((y * k + oy) & 255) * N) + ((x * k + ox) & 255)];
}

// Each surface is made once a session (fit() clones it for a face, so a
// world disposing its clones leaves the original for the next one).
const made = new Map<string, Surface>();
function once(key: string, make: () => Surface): Surface {
  let s = made.get(key);
  if (!s) {
    s = make();
    made.set(key, s);
  }
  return s;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

function finish(t: THREE.DataTexture, srgb: boolean) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// A colour texture from a painter, and (with a height) its normal map.
function paint(size: number, px: (x: number, y: number) => [number, number, number]): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [r, g, b] = px(x, y);
      const i = (y * size + x) * 4;
      data[i] = clamp(r);
      data[i + 1] = clamp(g);
      data[i + 2] = clamp(b);
      data[i + 3] = 255;
    }
  return finish(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), true);
}

function normalFrom(height: Float32Array, size: number, strength: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      data[i] = 128 - (dx / l) * 127;
      data[i + 1] = 128 + (dy / l) * 127;
      data[i + 2] = 128 + (1 / l) * 127;
      data[i + 3] = 255;
    }
  return finish(new THREE.DataTexture(data, size, size, THREE.RGBAFormat), false);
}

// How many feet one tile of each texture covers.
export const FT = { brick: 4, block: 5.33, asphalt: 24, concrete: 10, wood: 6, facade: 40 } as const;

export type Surface = { map: THREE.DataTexture; normal?: THREE.DataTexture; ft: number };

// Brick in running bond: 4 across and 16 courses a tile, each brick its own
// shade, grey mortar set back.
export function brick(base = '#9a4a36', seed = 7): Surface {
  return once(`brick${base}${seed}`, () => makeBrick(base, seed));
}
function makeBrick(base: string, seed: number): Surface {
  const S = 256;
  const bw = 64;
  const bh = 16;
  const c = new THREE.Color(base);
  const h = new Float32Array(S * S);
  const map = paint(S, (x, y) => {
    const row = Math.floor(y / bh);
    const xo = (x + (row % 2) * (bw / 2)) % S;
    const col = Math.floor(xo / bw);
    const mx = xo % bw;
    const my = y % bh;
    const mortar = mx < 3 || my < 3;
    const nz = n(x, y, 16, seed);
    if (mortar) {
      h[y * S + x] = 0;
      const v = 168 + nz * 30;
      return [v, v - 4, v - 10];
    }
    const edge = Math.min(mx - 3, bw - mx, my - 3, bh - my);
    h[y * S + x] = Math.min(1, edge / 2.5) * (0.85 + nz * 0.15);
    const tone = 0.78 + hash(col, row, seed) * 0.38;
    const burn = hash(col + 9, row + 3, seed) < 0.12 ? 0.72 : 1;
    const speck = hash(x, y, seed + 2) < 0.04 ? 0.8 : 1;
    const k = tone * burn * speck * (0.88 + nz * 0.24) * 255;
    return [c.r * k, c.g * k, c.b * k];
  });
  return { map, normal: normalFrom(h, S, 2.2), ft: FT.brick };
}

// Painted cinderblock (16 x 8 in), pale so a material's colour tints it.
export function block(seed = 11): Surface {
  return once(`block${seed}`, () => makeBlock(seed));
}
function makeBlock(seed: number): Surface {
  const S = 256;
  const bw = 64;
  const bh = 32;
  const h = new Float32Array(S * S);
  const map = paint(S, (x, y) => {
    const row = Math.floor(y / bh);
    const xo = (x + (row % 2) * (bw / 2)) % S;
    const mx = xo % bw;
    const my = y % bh;
    const nz = n(x, y, 8, seed);
    const joint = mx < 2 || my < 2;
    h[y * S + x] = joint ? 0 : Math.min(1, Math.min(mx - 2, bw - mx, my - 2, bh - my) / 2) * (0.9 + nz * 0.1);
    const v = joint ? 190 : 222 + (nz - 0.5) * 34;
    return [v, v, v + 4];
  });
  return { map, normal: normalFrom(h, S, 1.6), ft: FT.block };
}

// Asphalt: dark, uneven, flecked with stone, a seam or two of tar.
export function asphalt(seed = 3, light = 0): Surface {
  return once(`asphalt${seed}/${light}`, () => makeAsphalt(seed, light));
}
function makeAsphalt(seed: number, light: number): Surface {
  const S = 256;
  const map = paint(S, (x, y) => {
    const nz = n(x, y, 32, seed);
    const fine = hash(x, y, seed + 5);
    const fleck = fine > 0.93 ? 34 : fine < 0.05 ? -18 : 0;
    const tar = Math.abs(n(x, y, 16, seed + 9) - 0.5) < 0.008 ? -22 : 0;
    const v = 58 + light + nz * 26 + fleck + tar;
    return [v, v + 2, v + 7];
  });
  return { map, ft: FT.asphalt };
}

// Concrete slabs, 5 ft square with saw cuts, weathered.
export function concrete(seed = 5): Surface {
  return once(`concrete${seed}`, () => makeConcrete(seed));
}
function makeConcrete(seed: number): Surface {
  const S = 256;
  const map = paint(S, (x, y) => {
    const nz = n(x, y, 32, seed);
    const seam = x % 128 < 2 || y % 128 < 2 ? -40 : 0;
    const v = 168 + nz * 40 + (hash(x, y, seed) - 0.5) * 14 + seam;
    return [v, v - 2, v - 6];
  });
  return { map, ft: FT.concrete };
}

// A hardwood court: maple strips along the length, staggered ends, grain.
export function hardwood(seed = 13): Surface {
  return once(`wood${seed}`, () => makeHardwood(seed));
}
function makeHardwood(seed: number): Surface {
  const S = 256;
  const pw = 8; // a strip, 2.25 in at 6 ft a tile
  const map = paint(S, (x, y) => {
    const strip = Math.floor(x / pw);
    const len = 96 + Math.floor(hash(strip, 1, seed) * 80);
    const off = Math.floor(hash(strip, 2, seed) * S);
    const yy = (y + off) % S;
    const board = Math.floor(yy / len);
    const end = yy % len < 1;
    const tone = 0.86 + hash(strip, board, seed) * 0.2;
    const grain = Math.sin((x % pw) * 0.9 + n(x, y >> 3, 4, seed + 1) * 14) * 0.05;
    const gap = x % pw === 0 || end ? 0.78 : 1;
    const k = tone * (1 + grain) * gap;
    return [214 * k, 160 * k, 104 * k];
  });
  return { map, ft: FT.wood };
}

// A building's front: 4 bays by 4 floors a tile (10 x 10 ft each), panels
// round windows with frames and sills, the glass catching the sky, some lit.
export function facade(wall = '#5d6478', seed = 21, lit = 0.25): Surface {
  return once(`facade${wall}${seed}/${lit}`, () => makeFacade(wall, seed, lit));
}
function makeFacade(wall: string, seed: number, lit: number): Surface {
  const S = 256;
  const c = new THREE.Color(wall);
  const map = paint(S, (x, y) => {
    const bx = Math.floor(x / 64);
    const by = Math.floor(y / 64);
    const mx = x % 64;
    const my = y % 64;
    const nz = n(x, y, 16, seed);
    const inWin = mx >= 12 && mx < 52 && my >= 14 && my < 50;
    const frame = mx >= 10 && mx < 54 && my >= 12 && my < 52;
    if (inWin) {
      const mull = Math.abs(mx - 32) < 1;
      if (mull) return [60, 64, 72];
      const on = hash(bx, by, seed) < lit;
      // A DataTexture's first row is its bottom, so t is 0 at the top.
      const t = (50 - my) / 36;
      if (on) return [255, 228 - t * 30, 160 - t * 40];
      // Sky in the glass: lighter at the top, a streak of reflection.
      const streak = Math.abs(mx + my * 0.6 - 50) < 3 ? 30 : 0;
      return [110 - t * 50 + streak, 140 - t * 60 + streak, 176 - t * 70 + streak];
    }
    if (frame) return [46, 50, 58];
    const sill = my >= 9 && my < 12 && mx >= 8 && mx < 56;
    if (sill) return [205, 205, 210];
    const band = my < 2 ? 0.82 : 1;
    const k = (0.9 + nz * 0.2) * band * 255;
    return [c.r * k, c.g * k, c.b * k];
  });
  return { map, ft: FT.facade };
}

// A surface's texture repeated for a w x h ft face (a clone shares the image).
export function fit(t: THREE.Texture | undefined, w: number, h: number, ft: number): THREE.Texture | undefined {
  if (!t) return undefined;
  const c = t.clone();
  c.repeat.set(w / ft, h / ft);
  c.needsUpdate = true;
  return c;
}

// A material for a w x h face of a surface.
export function faceMat(s: Surface, w: number, h: number, opts: { color?: string; roughness?: number; normalScale?: number } = {}) {
  const m = new THREE.MeshStandardMaterial({
    color: opts.color ?? '#ffffff',
    roughness: opts.roughness ?? 0.9,
    map: fit(s.map, w, h, s.ft) ?? null,
    normalMap: fit(s.normal, w, h, s.ft) ?? null,
  });
  if (s.normal) m.normalScale.set(opts.normalScale ?? 1, opts.normalScale ?? 1);
  return m;
}

// A box with a material per face, each fitted to that face's size, so the
// surface is the same scale on every side (+x, -x, +y, -y, +z, -z).
export function boxMats(s: Surface, w: number, h: number, d: number, opts: { color?: string; roughness?: number; top?: THREE.Material } = {}): THREE.Material[] {
  const side = faceMat(s, d, h, opts);
  const front = faceMat(s, w, h, opts);
  const top = opts.top ?? new THREE.MeshStandardMaterial({ color: '#3a3d48', roughness: 0.95 });
  return [side, side, top, top, front, front];
}
