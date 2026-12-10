import * as THREE from 'three';

// Hound Range's textures, made on the phone (no image files to ship): a
// small value-noise generator painted into DataTextures. Grass with blades
// and mown stripes, the targets' turf, the bay's rubber mat, the net's mesh,
// the partitions' boards. Plain three.js, so only rangeWorld.ts (behind
// HAS_3D) may import it.

// A repeatable hash noise in 0..1.
function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// Smooth value noise, wrapping at `period` so the texture tiles.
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

function fbm(x: number, y: number, period: number, seed: number): number {
  let v = 0;
  let amp = 0.5;
  let f = 1;
  for (let o = 0; o < 4; o++) {
    v += amp * vnoise(x * f, y * f, period * f, seed + o);
    amp *= 0.5;
    f *= 2;
  }
  return v;
}

function tex(size: number, px: (x: number, y: number) => [number, number, number, number?], repeat: [number, number], mips = true): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = px(x, y);
      data.set([r, g, b, a ?? 255], (y * size + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if (mips) {
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
  }
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

// The fairway: two mown stripes (light, dark) down one tile, with clumps and
// blades. One tile is 25 yards long; `across` tiles fill the width.
export function grassTexture(lenYd: number, widthYd: number): THREE.DataTexture {
  const N = 256;
  return tex(
    N,
    (x, y) => {
      const stripe = y < N / 2 ? 1 : 0;
      const clump = fbm(x / 32, y / 32, N / 32, 3);
      const blade = hash(x, y, 9);
      const k = 0.82 + clump * 0.28 + (blade - 0.5) * 0.18;
      const base = stripe ? [108, 186, 90] : [92, 168, 78];
      return [clamp(base[0] * k), clamp(base[1] * k), clamp(base[2] * k)];
    },
    [widthYd / 25, lenYd / 25],
  );
}

// The rough past the nets: darker, longer.
export function roughTexture(sizeYd: number): THREE.DataTexture {
  const N = 128;
  return tex(
    N,
    (x, y) => {
      const n = fbm(x / 16, y / 16, N / 16, 21);
      const blade = hash(x, y, 4);
      const k = 0.7 + n * 0.45 + (blade - 0.5) * 0.2;
      return [clamp(66 * k), clamp(128 * k), clamp(58 * k)];
    },
    [sizeYd / 12, sizeYd / 12],
  );
}

// The targets' turf: a fine felt grain, grey, so the ring colours (vertex
// colours) show through it.
export function turfTexture(): THREE.DataTexture {
  const N = 128;
  return tex(
    N,
    (x, y) => {
      const g = 200 + (hash(x, y, 31) - 0.5) * 70 + (fbm(x / 8, y / 8, N / 8, 5) - 0.5) * 60;
      return [clamp(g), clamp(g), clamp(g)];
    },
    [6, 2],
  );
}

// The bay's rubber mat: dark green turf with a fine weave.
export function matTexture(): THREE.DataTexture {
  const N = 64;
  return tex(
    N,
    (x, y) => {
      const weave = (x % 4 === 0 || y % 4 === 0 ? 0.85 : 1) * (0.9 + hash(x, y, 12) * 0.2);
      return [clamp(46 * weave), clamp(104 * weave), clamp(58 * weave)];
    },
    [3, 3],
  );
}

// The side nets: a diamond mesh, mostly see-through.
export function netTexture(): THREE.DataTexture {
  const N = 64;
  return tex(
    N,
    (x, y) => {
      const a = (x + y) % 16;
      const b = (x - y + 64) % 16;
      const line = a < 1.2 || b < 1.2;
      return [245, 245, 245, line ? 150 : 0];
    },
    [60, 4],
  );
}

// The partitions: painted boards.
export function boardTexture(): THREE.DataTexture {
  const N = 64;
  return tex(
    N,
    (x, y) => {
      const seam = y % 16 === 0 ? 0.78 : 1;
      const k = seam * (0.92 + fbm(x / 6, y / 24, N / 6, 44) * 0.16);
      return [clamp(214 * k), clamp(222 * k), clamp(232 * k)];
    },
    [1, 2],
  );
}

// The back wall: dark panels.
export function wallTexture(): THREE.DataTexture {
  const N = 64;
  return tex(
    N,
    (x, y) => {
      const seam = x % 32 === 0 || y % 32 === 0 ? 0.7 : 1;
      const k = seam * (0.9 + hash(x, y, 77) * 0.12);
      return [clamp(43 * k), clamp(52 * k), clamp(66 * k)];
    },
    [12, 1],
  );
}
