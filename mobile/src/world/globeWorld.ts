import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { animateHound, disposeTree, makeHound3D, type Hound3D } from '../three/hound3d';
import { packAt, routePoints, type LonLat, type WorldStop } from './geo';
import { WORLD } from './worldShapes';

// Walk Around the World's globe (0402; mock-up Wm2 on
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): plain three.js, loaded only
// behind HAS_3D through Globe3D.tsx's React Three Fiber canvas. A starry
// night, the Earth with a deep-blue ocean, the countries the pack has
// reached in gold and the next stop's in lilac, the route walked as a thick
// orange line and the rest dashed and faint, a gold dot on each city
// reached, a pulsing lilac ring on the next, and your hound standing on the
// globe where the pack is, facing the way it walks. The globe turns the
// pack's point to the camera; a drag spins it, and 4 s after the last touch
// it eases back.
//
// The Earth's picture is painted on the phone (no image files and no 2D
// canvas on a phone's GL): worldShapes.ts's outlines are filled scanline by
// scanline into a country index a texel (equirectangular, lon -180 at u = 0,
// rows bottom up as a DataTexture's are), then coloured from it; a change in
// who's reached repaints only those countries' texels.
//
// Globe space: radius 1, north +y, and a lon/lat at xyz() below, which is
// three's SphereGeometry convention (u = 0 at -x, u = 0.25 at +z), so the
// texture and the pins agree.

export interface GlobeView {
  stops: WorldStop[];
  // Everyone's miles so far.
  total: number;
  // a3 codes of the countries reached (lit gold).
  reached: string[];
  // a3 of the next stop's country (lilac), or none.
  next: string | null;
}

const D2R = Math.PI / 180;
const TEX_W = 1024;
const TEX_H = 512;
// Where the pack's point sits: this far above the globe's middle, as seen
// from the camera (radians of latitude on the turned globe).
const PACK_ELEV = 0.32;
const IDLE_S = 4;
const SKY = '#0c1838';

const ORANGE = '#f08a24';
const GOLD = '#f0c24a';
const LILAC = '#a991ff';

// Fill colours, linear 0..255 sRGB.
// Brighter than first built (Steve, Dec 2026, a recording: "it seems
// dark"): a daytime sea and green land, so the gold and lilac still stand
// out against both.
const LAND: RGB = [126, 172, 112];
const LAND_GOLD: RGB = [246, 192, 64];
const LAND_NEXT: RGB = [176, 156, 240];
const OCEAN_MID: RGB = [44, 124, 204];
const OCEAN_POLE: RGB = [24, 76, 150];
const OCEAN_SHALLOW: RGB = [92, 170, 226];

type RGB = [number, number, number];

// A lon/lat on the globe of radius r (three's SphereGeometry convention).
export function xyz(p: LonLat, r = 1, out = new THREE.Vector3()): THREE.Vector3 {
  const la = p.lat * D2R;
  const lo = p.lon * D2R;
  return out.set(r * Math.cos(la) * Math.cos(lo), r * Math.sin(la), -r * Math.cos(la) * Math.sin(lo));
}

// ---------------------------------------------------------------- the map

interface EarthMap {
  // Country index + 1 a texel (0 is the sea).
  idx: Uint8Array;
  // 128 = as is; lower for a border, higher for a coast.
  shade: Uint8Array;
  // Texels by country: order[start[c] .. start[c + 1]).
  order: Int32Array;
  start: Int32Array;
  rgba: Uint8Array;
}

// A well-mixed 32-bit hash (a plain multiply stripes the picture).
function hash32(n: number) {
  let h = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

// Fills WORLD into a TEX_W × TEX_H country index and paints the sea.
export function rasterEarth(): EarthMap {
  const W = TEX_W;
  const H = TEX_H;
  const idx = new Uint8Array(W * H);
  const sx = W / 3600;
  const sy = H / 1800;
  for (let c = 0; c < WORLD.length; c++) {
    const rings = WORLD[c].rings;
    let ymin = Infinity;
    let ymax = -Infinity;
    for (const ring of rings)
      for (let k = 1; k < ring.length; k += 2) {
        const y = (ring[k] + 900) * sy;
        if (y < ymin) ymin = y;
        if (y > ymax) ymax = y;
      }
    const r0 = Math.max(0, Math.ceil(ymin - 0.5));
    const r1 = Math.min(H - 1, Math.ceil(ymax - 0.5) - 1);
    if (r1 < r0) continue;
    const rows: number[][] = [];
    for (let r = r0; r <= r1; r++) rows.push([]);
    for (const ring of rings) {
      const n = ring.length;
      for (let k = 0; k < n; k += 2) {
        const j = (k + 2) % n;
        const x0 = (ring[k] + 1800) * sx;
        const y0 = (ring[k + 1] + 900) * sy;
        const x1 = (ring[j] + 1800) * sx;
        const y1 = (ring[j + 1] + 900) * sy;
        if (y0 === y1) continue;
        const lo = y0 < y1 ? y0 : y1;
        const hi = y0 < y1 ? y1 : y0;
        const ra = Math.max(r0, Math.ceil(lo - 0.5));
        const rb = Math.min(r1, Math.ceil(hi - 0.5) - 1);
        const m = (x1 - x0) / (y1 - y0);
        for (let r = ra; r <= rb; r++) rows[r - r0].push(x0 + (r + 0.5 - y0) * m);
      }
    }
    const v = c + 1;
    for (let r = r0; r <= r1; r++) {
      const xs = rows[r - r0];
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      const base = r * W;
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const a = Math.max(0, Math.ceil(xs[q] - 0.5));
        const b = Math.min(W, Math.ceil(xs[q + 1] - 0.5));
        for (let i = a; i < b; i++) idx[base + i] = v;
      }
    }
  }

  // Borders and coasts, and the texels sorted by country.
  const shade = new Uint8Array(W * H);
  const counts = new Int32Array(WORLD.length + 2);
  for (let r = 0; r < H; r++) {
    const base = r * W;
    for (let i = 0; i < W; i++) {
      const p = base + i;
      const v = idx[p];
      if (!v) continue;
      counts[v]++;
      const e = idx[base + ((i + 1) % W)];
      const wv = idx[base + ((i + W - 1) % W)];
      const n = r + 1 < H ? idx[p + W] : v;
      const s = r > 0 ? idx[p - W] : v;
      let sh = 128;
      if (!e || !wv || !n || !s) sh = 150;
      else if (e !== v || wv !== v || n !== v || s !== v) sh = 96;
      shade[p] = sh;
    }
  }
  const start = new Int32Array(WORLD.length + 2);
  for (let v = 1; v <= WORLD.length + 1; v++) start[v] = start[v - 1] + counts[v - 1];
  // start[v] is where country index v (1-based) begins.
  const fill = start.slice();
  const order = new Int32Array(start[WORLD.length + 1]);
  for (let p = 0; p < W * H; p++) {
    const v = idx[p];
    if (v) order[fill[v]++] = p;
  }

  // The sea: deeper toward the poles, lighter near the coasts (the land
  // blurred at a quarter size), a faint graticule every 30 degrees.
  const QW = W >> 2;
  const QH = H >> 2;
  const near = new Float32Array(QW * QH);
  for (let r = 0; r < H; r++)
    for (let i = 0; i < W; i++) if (idx[r * W + i]) near[(r >> 2) * QW + (i >> 2)] += 1 / 16;
  const tmp = new Float32Array(QW * QH);
  for (let pass = 0; pass < 3; pass++) {
    for (let r = 0; r < QH; r++)
      for (let i = 0; i < QW; i++) {
        const a = near[r * QW + ((i + QW - 1) % QW)];
        const b = near[r * QW + i];
        const c = near[r * QW + ((i + 1) % QW)];
        tmp[r * QW + i] = (a + b + b + c) * 0.25;
      }
    for (let r = 0; r < QH; r++)
      for (let i = 0; i < QW; i++) {
        const a = tmp[(r > 0 ? r - 1 : r) * QW + i];
        const b = tmp[r * QW + i];
        const c = tmp[(r + 1 < QH ? r + 1 : r) * QW + i];
        near[r * QW + i] = (a + b + b + c) * 0.25;
      }
  }
  const rgba = new Uint8Array(W * H * 4);
  const gratLon = W / 12;
  for (let r = 0; r < H; r++) {
    const lat = ((r + 0.5) / H) * 180 - 90;
    const t = Math.pow(Math.abs(lat) / 90, 1.4);
    const dr = OCEAN_MID[0] + (OCEAN_POLE[0] - OCEAN_MID[0]) * t;
    const dg = OCEAN_MID[1] + (OCEAN_POLE[1] - OCEAN_MID[1]) * t;
    const db = OCEAN_MID[2] + (OCEAN_POLE[2] - OCEAN_MID[2]) * t;
    const latLine = Math.abs(lat - Math.round(lat / 30) * 30) < 90 / H;
    const lonOk = Math.abs(lat) < 80;
    const base = r * W;
    const qb = (r >> 2) * QW;
    for (let i = 0; i < W; i++) {
      const p = base + i;
      if (idx[p]) continue;
      let s = near[qb + (i >> 2)] * 1.8;
      if (s > 1) s = 1;
      const hash = (hash32(p) & 7) - 3;
      let R = dr + (OCEAN_SHALLOW[0] - dr) * s + hash;
      let G = dg + (OCEAN_SHALLOW[1] - dg) * s + hash;
      let B = db + (OCEAN_SHALLOW[2] - db) * s + hash;
      if (latLine || (lonOk && i % gratLon === 0)) {
        R += 22;
        G += 30;
        B += 40;
      }
      const o = p * 4;
      rgba[o] = R;
      rgba[o + 1] = G;
      rgba[o + 2] = B;
      rgba[o + 3] = 255;
    }
  }
  return { idx, shade, order, start, rgba };
}

// Paints one country's texels (index c, 0-based) in a colour.
function paintCountry(m: EarthMap, c: number, col: RGB) {
  const { order, shade, rgba } = m;
  const a = m.start[c + 1];
  const b = m.start[c + 2];
  for (let k = a; k < b; k++) {
    const p = order[k];
    const f = shade[p] / 128;
    const o = p * 4;
    const R = col[0] * f;
    const G = col[1] * f;
    const B = col[2] * f;
    rgba[o] = R > 255 ? 255 : R;
    rgba[o + 1] = G > 255 ? 255 : G;
    rgba[o + 2] = B > 255 ? 255 : B;
    rgba[o + 3] = 255;
  }
}

// ---------------------------------------------------------------- shapes

// A tube along points on the globe, built so its rings stay square to the
// surface (no twist), dashed when asked: `dash` is [on, period] in globe
// units along the line.
function tubeAlong(pts: THREE.Vector3[], radius: number, dash?: [number, number]): THREE.BufferGeometry {
  const SIDES = 6;
  const pos: number[] = [];
  const nor: number[] = [];
  const ind: number[] = [];
  const t = new THREE.Vector3();
  const up = new THREE.Vector3();
  const side = new THREE.Vector3();
  const ringAt = (i: number, p: THREE.Vector3) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    t.subVectors(b, a).normalize();
    up.copy(p).normalize();
    side.crossVectors(t, up).normalize();
    up.crossVectors(side, t).normalize();
    const v0 = pos.length / 3;
    for (let s = 0; s < SIDES; s++) {
      const ang = (s / SIDES) * Math.PI * 2;
      const nx = side.x * Math.cos(ang) + up.x * Math.sin(ang);
      const ny = side.y * Math.cos(ang) + up.y * Math.sin(ang);
      const nz = side.z * Math.cos(ang) + up.z * Math.sin(ang);
      pos.push(p.x + nx * radius, p.y + ny * radius, p.z + nz * radius);
      nor.push(nx, ny, nz);
    }
    return v0;
  };
  const join = (a: number, b: number) => {
    for (let s = 0; s < SIDES; s++) {
      const s2 = (s + 1) % SIDES;
      ind.push(a + s, b + s, a + s2, a + s2, b + s, b + s2);
    }
  };
  if (!dash) {
    let prev = -1;
    pts.forEach((p, i) => {
      const v = ringAt(i, p);
      if (prev >= 0) join(prev, v);
      prev = v;
    });
  } else {
    let s = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const len = pts[i].distanceTo(pts[i + 1]);
      const mid = s + len / 2;
      s += len;
      if (mid % dash[1] > dash[0]) continue;
      join(ringAt(i, pts[i]), ringAt(i + 1, pts[i + 1]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(ind);
  return g;
}

// Turns an object so its +y is the surface's normal at p and its +z faces f.
function standOn(o: THREE.Object3D, p: THREE.Vector3, f: THREE.Vector3) {
  const y = p.clone().normalize();
  const z = f.clone().sub(y.clone().multiplyScalar(f.dot(y)));
  if (z.lengthSq() < 1e-10) z.set(0, 1, 0).sub(y.clone().multiplyScalar(y.y));
  if (z.lengthSq() < 1e-10) z.set(1, 0, 0);
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

const wrapPi = (a: number) => {
  let x = (a + Math.PI) % (Math.PI * 2);
  if (x < 0) x += Math.PI * 2;
  return x - Math.PI;
};

const HALO_VERT = `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const HALO_FRAG = `
uniform vec3 color;
uniform float power;
uniform float strength;
varying vec3 vN;
varying vec3 vV;
void main() {
  float d = dot(vN, vV);
  float a = pow(clamp(1.0 - abs(d), 0.0, 1.0), power) * strength;
  gl_FragColor = vec4(color, a);
}`;

// ---------------------------------------------------------------- the world

export class GlobeWorld {
  root = new THREE.Group();
  sky = SKY;
  private globe = new THREE.Group();
  private earthMap: EarthMap;
  private earthTex: THREE.DataTexture;
  private colorKey = '';
  private lit = new Uint8Array(WORLD.length);
  private a3Index = new Map<string, number>();
  private routeKey = '';
  private routeG = new THREE.Group();
  private pinsKey = '';
  private pinsG = new THREE.Group();
  private ring: THREE.Mesh | null = null;
  private ringMat = new THREE.MeshBasicMaterial({ color: LILAC, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  private hound: Hound3D;
  private houndG = new THREE.Group();
  private stars: THREE.Points;
  private t = 0;
  // The globe's turn: the pack's (target) and as shown, plus the drag's.
  private yaw = 0;
  private pitch = 0;
  private aimed = false;
  private idle = IDLE_S;
  private dragging = false;
  private pxPerUnit = 150;
  private mats: { [k: string]: THREE.Material } = {};

  constructor(look: HoundLook) {
    WORLD.forEach((c, i) => this.a3Index.set(c.a3, i));
    this.earthMap = rasterEarth();
    WORLD.forEach((_, c) => paintCountry(this.earthMap, c, LAND));
    const tex = new THREE.DataTexture(this.earthMap.rgba, TEX_W, TEX_H, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    this.earthTex = tex;

    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 64),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 }),
    );
    this.globe.add(earth);
    this.globe.rotation.order = 'XYZ';
    this.root.add(this.globe);

    // The atmosphere: a soft rim on the globe and a halo past its edge.
    const rim = new THREE.Mesh(
      new THREE.SphereGeometry(1.004, 64, 48),
      new THREE.ShaderMaterial({
        vertexShader: HALO_VERT,
        fragmentShader: HALO_FRAG,
        uniforms: { color: { value: new THREE.Color('#7fb4ff') }, power: { value: 4.0 }, strength: { value: 0.45 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.09, 64, 48),
      new THREE.ShaderMaterial({
        vertexShader: HALO_VERT,
        fragmentShader: `
uniform vec3 color;
varying vec3 vN;
varying vec3 vV;
void main() {
  float d = abs(dot(vN, vV));
  float a = pow(d, 2.2) * 0.75;
  gl_FragColor = vec4(color, a);
}`,
        uniforms: { color: { value: new THREE.Color('#5b8fe8') } },
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.root.add(rim, halo);

    this.globe.add(this.routeG, this.pinsG);

    // Your hound, small, with a soft shadow under it.
    this.hound = makeHound3D(look);
    this.hound.g.scale.setScalar(0.1);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.06, 20),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(0.8, 1.4, 1);
    shadow.position.y = 0.002;
    this.houndG.add(shadow, this.hound.g);
    this.globe.add(this.houndG);

    // Stars on a far shell.
    const N = 700;
    const sp = new Float32Array(N * 3);
    const sc = new Float32Array(N * 3);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      sp.set([60 * s * Math.cos(a), 60 * u, 60 * s * Math.sin(a)], i * 3);
      const b = 0.35 + rnd() * 0.65;
      const warm = rnd();
      sc.set([b * (0.85 + warm * 0.15), b * 0.9, b * (1 - warm * 0.15)], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }),
    );
    this.root.add(this.stars);

    const hemi = new THREE.HemisphereLight('#ffffff', '#5a6a90', 1.7);
    const sun = new THREE.DirectionalLight('#ffffff', 1.9);
    sun.position.set(-3, 2.5, 4);
    this.root.add(hemi, sun);
  }

  private mat(key: string, make: () => THREE.Material) {
    return (this.mats[key] ??= make());
  }

  // Spins the globe by a drag (screen points since the last call).
  drag(dx: number, dy: number) {
    const k = 1 / Math.max(40, this.pxPerUnit);
    this.yaw += dx * k;
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch + dy * k));
    this.idle = 0;
    this.dragging = true;
  }

  // Ends a drag (optional: the idle clock runs from the last drag anyway).
  release() {
    this.dragging = false;
  }

  private recolor(view: GlobeView) {
    const key = view.reached.join(',') + '|' + (view.next ?? '');
    if (key === this.colorKey) return;
    this.colorKey = key;
    const want = new Uint8Array(WORLD.length);
    for (const a of view.reached) {
      const i = this.a3Index.get(a);
      if (i != null) want[i] = 1;
    }
    if (view.next) {
      const i = this.a3Index.get(view.next);
      if (i != null && !want[i]) want[i] = 2;
    }
    let changed = false;
    for (let c = 0; c < WORLD.length; c++) {
      if (want[c] === this.lit[c]) continue;
      paintCountry(this.earthMap, c, want[c] === 1 ? LAND_GOLD : want[c] === 2 ? LAND_NEXT : LAND);
      this.lit[c] = want[c];
      changed = true;
    }
    if (changed) this.earthTex.needsUpdate = true;
  }

  private buildRoute(view: GlobeView) {
    const key = view.stops.length + ':' + view.stops.map((s) => s.at).join(',') + ':' + Math.round(view.total);
    if (key === this.routeKey) return;
    this.routeKey = key;
    for (const c of [...this.routeG.children]) {
      this.routeG.remove(c);
      (c as THREE.Mesh).geometry.dispose();
    }
    if (view.stops.length < 2) return;
    const lift = (pts: LonLat[], r: number) => pts.map((p) => xyz(p, r));
    const all = routePoints(view.stops, 40);
    const done = view.total > 0 ? routePoints(view.stops, 40, view.total) : [];
    // The rest of the route: from the pack's point on.
    const pack = packAt(view.stops, view.total);
    const rest: LonLat[] = [pack.at];
    {
      let n = 0;
      for (let i = 0; i < view.stops.length - 1; i++)
        for (let j = i === 0 ? 0 : 1; j <= 40; j++) {
          const a = view.stops[i];
          const b = view.stops[i + 1];
          const at = a.at + ((b.at - a.at) * j) / 40;
          if (at > view.total) rest.push(all[n]);
          n++;
        }
    }
    const faint = this.mat('rest', () => new THREE.MeshBasicMaterial({ color: '#dfe6ff', transparent: true, opacity: 0.55, depthWrite: false }));
    const walked = this.mat('walked', () => new THREE.MeshBasicMaterial({ color: ORANGE }));
    if (rest.length > 1) this.routeG.add(new THREE.Mesh(tubeAlong(lift(rest, 1.004), 0.0035, [0.022, 0.04]), faint));
    if (done.length > 1) this.routeG.add(new THREE.Mesh(tubeAlong(lift(done, 1.006), 0.0095), walked));
  }

  private buildPins(view: GlobeView, nextNo: number | null) {
    const key = view.stops.map((s) => s.no + (s.at <= view.total ? 'r' : '')).join(',') + ':' + nextNo;
    if (key === this.pinsKey) return;
    this.pinsKey = key;
    for (const c of [...this.pinsG.children]) {
      this.pinsG.remove(c);
      c.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
    }
    this.ring = null;
    const dot = (r: number) => new THREE.SphereGeometry(r, 12, 8);
    const gold = this.mat('gold', () => new THREE.MeshBasicMaterial({ color: GOLD }));
    const goldEdge = this.mat('goldEdge', () => new THREE.MeshBasicMaterial({ color: '#4a3006', transparent: true, opacity: 0.8, depthWrite: false }));
    const dim = this.mat('dim', () => new THREE.MeshBasicMaterial({ color: '#c9d2ea', transparent: true, opacity: 0.6 }));
    const lilac = this.mat('lilac', () => new THREE.MeshBasicMaterial({ color: LILAC }));
    const seen = new Set<string>();
    for (const s of view.stops) {
      const k = `${s.lon},${s.lat}`;
      const isNext = s.no === nextNo;
      if (seen.has(k) && !isNext) continue;
      seen.add(k);
      const p = xyz(s, 1.004);
      const reached = s.at <= view.total;
      const g = new THREE.Group();
      g.position.copy(p);
      standOn(g, p, new THREE.Vector3(0, 1, 0));
      if (isNext) {
        g.add(new THREE.Mesh(dot(0.016), lilac));
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.022, 0.03, 32), this.ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.003;
        g.add(ring);
        this.ring = ring;
      } else if (reached) {
        const edge = new THREE.Mesh(new THREE.CircleGeometry(0.022, 20), goldEdge);
        edge.rotation.x = -Math.PI / 2;
        edge.position.y = 0.001;
        const d = new THREE.Mesh(dot(0.016), gold);
        d.position.y = 0.006;
        g.add(edge, d);
      } else {
        g.add(new THREE.Mesh(dot(0.009), dim));
      }
      this.pinsG.add(g);
    }
  }

  step(dt: number, camera: THREE.PerspectiveCamera, view: GlobeView, w: number, h: number) {
    this.t += dt;
    this.recolor(view);
    this.buildRoute(view);
    const pack = packAt(view.stops, view.total);
    const nextStop = view.stops.find((s) => s.at > view.total) ?? null;
    this.buildPins(view, nextStop ? nextStop.no : null);

    // The hound at the pack's point, facing the way it walks.
    const p = xyz(pack.at, 1.006);
    const a = view.stops[pack.leg];
    const b = view.stops[pack.leg + 1];
    const f = new THREE.Vector3();
    if (a && b) {
      const pn = p.clone().normalize();
      const bv = xyz(b);
      f.copy(bv).sub(pn.clone().multiplyScalar(bv.dot(pn)));
      if (f.lengthSq() < 1e-8) {
        const av = xyz(a);
        f.copy(pn.clone().multiplyScalar(av.dot(pn))).sub(av);
      }
    }
    this.houndG.position.copy(p);
    standOn(this.houndG, p, f.lengthSq() > 1e-10 ? f : new THREE.Vector3(0, 1, 0));
    animateHound(this.hound, this.t * 0.55, 0.4);
    this.hound.rig.position.y = Math.abs(Math.sin(this.t * 3.8)) * 0.06;

    if (this.ring) {
      const k = (this.t % 1.6) / 1.6;
      this.ring.scale.setScalar(1 + k * 1.6);
      this.ringMat.opacity = 0.95 * (1 - k);
    }

    // The turn that brings the pack's point to the camera, a bit above the
    // middle; the drag's turn eases back to it after IDLE_S.
    const tYaw = -(pack.at.lon * D2R + Math.PI / 2);
    const tPitch = pack.at.lat * D2R - PACK_ELEV;
    if (!this.aimed) {
      this.yaw = tYaw;
      this.pitch = tPitch;
      this.aimed = true;
    }
    this.idle += dt;
    if (this.idle > IDLE_S) {
      this.dragging = false;
      const e = 1 - Math.exp(-dt * 2.2);
      this.yaw += wrapPi(tYaw - this.yaw) * e;
      this.pitch += (tPitch - this.pitch) * e;
    }
    this.globe.rotation.set(this.pitch, this.yaw, 0);
    this.stars.rotation.y = this.yaw * 0.08;

    // The camera: the globe (and a bit of its halo) fits the view.
    const aspect = w > 0 && h > 0 ? w / h : 1;
    const fov = 34;
    const tanV = Math.tan((fov * D2R) / 2);
    const tanFit = tanV * Math.min(1, aspect) * 0.8;
    const dist = 1 / Math.sin(Math.atan(tanFit));
    camera.fov = fov;
    camera.aspect = aspect;
    camera.near = 0.1;
    camera.far = 200;
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    // Screen points per globe unit at the globe's middle (for the drag).
    this.pxPerUnit = h / 2 / (tanV * (dist - 1));
  }

  dispose() {
    disposeTree(this.root);
    for (const m of Object.values(this.mats)) m.dispose();
    this.ringMat.dispose();
  }
}
