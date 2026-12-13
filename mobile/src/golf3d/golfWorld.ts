import * as THREE from 'three';
import type { GolfHole, GolfSpot } from '../challenges/golfApi';
import type { GolfCourseId } from '../challenges/golf';
import { PUTT_CUP_YD } from '../challenges/golfPutt';
import { drawSign } from '../components/lanes/ledBoard';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { makeGolfer, type ClubKind, type Golfer } from '../three/golfer3d';
import type { GolferPref } from '../three/golferPref';
import type { GolfWeather } from '../components/GolfHole';
import { flightAir, planShot, shotAt, type ShotPlan } from './shotPath';
import { barkTint, concrete, fineTint, groundTint, leafTint, planarUV, sandTint, tintTex, type Tint } from '../three/texKit';

// Golf in 3D (Steve, Dec 2026: "Let's do ... Golf in 3D"; mock-up
// claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9, the Golf 3D board): plain
// three.js, loaded only behind HAS_3D through Golf3D.tsx's React Three Fiber
// canvas. The hole the server sends (golf_course: the centreline, the
// fairway, the green and its pin, bunkers, water, waste and trees, out of
// bounds), drawn in yards: d from the tee is +z, lat across is -x (the
// camera looks up +z, so the screen's right is -x, and lat's right is
// right). Your hound in its Kennel look with a club beside the ball; the
// sponsor's boards behind the green and their sign by the tee. The camera
// sits behind the ball looking at the pin, rides behind the ball while it
// flies (Steve: "I want the camera to follow the ball") and settles behind
// it where it stops; within 30 yards it comes down to read the putt. The
// server decides every shot (golf_shot); the world only plays it back.

const std = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
// Surfaces with texture (Steve, Dec 2026): texKit's tiles are in meters,
// the hole in yards.
const YD_M = 0.9144;
const tileYd = (t: Tint) => t.m / YD_M;
const texMat = (t: Tint, color: string, r = 0.9) => new THREE.MeshStandardMaterial({ color, roughness: r, map: tintTex(t.map, 1, 1) });
const X = (lat: number) => -lat;

export interface GolfStyle {
  sky: string;
  far: string;
  sea: string | null;
  rough: string;
  fairway: string;
  fairwayStripe: string;
  tree: string;
}

export const GOLF_STYLES: Record<GolfCourseId, GolfStyle> = {
  links: {
    sky: '#a9d0f0',
    far: '#6f9b78',
    sea: '#5aa0c8',
    rough: '#3d7f3e',
    fairway: '#68b04f',
    fairwayStripe: '#5fa548',
    tree: '#24573a',
  },
  desert: {
    sky: '#f6d3a6',
    far: '#c47c4c',
    sea: null,
    rough: '#c9a46a',
    fairway: '#7cb35a',
    fairwayStripe: '#73aa52',
    tree: '#6b7a3a',
  },
  park: {
    sky: '#a8d4f2',
    far: '#5c8a60',
    sea: '#6fb0d8',
    rough: '#3f8040',
    fairway: '#6ab552',
    fairwayStripe: '#61aa4a',
    tree: '#1f5029',
  },
  mountain: {
    sky: '#b4cfea',
    far: '#7d8ea3',
    sea: null,
    rough: '#3e7b45',
    fairway: '#69ad55',
    fairwayStripe: '#60a24d',
    tree: '#22472d',
  },
};

export interface GolfFlight3D {
  from: GolfSpot;
  to: GolfSpot;
  putt: boolean;
  carry: number;
  lie?: string;
  // It went in: the ball rolls to the middle of the cup and drops (like
  // Putt-Putt's) before onLanded.
  holed?: boolean;
  key: number;
}

// Into the cup: to the middle, then down out of sight, then a beat to see
// it gone before the screen's banner (seconds).
const SINK_TO_MIDDLE = 0.2;
const SINK_DROP_FROM = 0.14;
const SINK_DROP = 0.42;
const SINK_HOLD = 0.32;
const SINK_TOTAL = SINK_DROP_FROM + SINK_DROP + SINK_HOLD;

export interface GolfView {
  ball: GolfSpot;
  plan: { to: GolfSpot; putt: boolean } | null;
  flight: GolfFlight3D | null;
  trail: { from: GolfSpot; to: GolfSpot }[];
  cameraAt: GolfSpot | null;
  // The putt's line, to draw as dots (the slingshot's aim).
  puttLine: GolfSpot[] | null;
  holed: boolean;
  // A finger is down lining up a full shot: the camera goes out over where
  // it lands (Steve, Dec 2026: "make it like Hound Range where the camera
  // follows the aiming ... it's hard to see if it's water or sand traps").
  aiming?: boolean;
}

export interface GolfSponsor3D {
  name: string;
  color: string;
  boards: boolean;
  holeSign: boolean;
  holeLabel?: string;
}

// The fairway's centre across at a distance (GolfHole.tsx's centerAt).
function centerAt(hole: GolfHole, d: number): number {
  const c = hole.center;
  if (!c.length) return 0;
  if (d <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (d <= c[i][0]) {
      const t = (d - c[i - 1][0]) / Math.max(1, c[i][0] - c[i - 1][0]);
      return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t;
    }
  }
  return c[c.length - 1][1];
}

// How long a shot takes on screen, in seconds.
export function flightSeconds(f: { putt: boolean; carry: number }): number {
  return f.putt ? 1.3 : flightAir(f.carry);
}

// A bunker or water where a shot comes down: it stays there (no bounce).
function deadAt(hole: GolfHole, s: GolfSpot): boolean {
  return hole.hazards.some((z) => (z.type === 'water' || z.type === 'bunker') && ((s.d - z.d) / z.rd) ** 2 + ((s.lat - z.lat) / z.rl) ** 2 <= 1);
}

const GREEN_VIEW_YD = 30;

// Extreme Golf's weather (0401): only the picture, the server decides the
// shot. The sky and fog it brings, and how bright the day is. Wind keeps the
// course's own sky.
const WEATHER: Record<GolfWeather, { sky: string | null; near: number; far: number; hemi: number; hemiSky: string; hemiGround: string; sun: number }> = {
  storm: { sky: '#4a5260', near: 70, far: 420, hemi: 0.62, hemiSky: '#b8c2d0', hemiGround: '#3c4a3c', sun: 0.28 },
  snow: { sky: '#d9dee5', near: 60, far: 380, hemi: 1.15, hemiSky: '#ffffff', hemiGround: '#e2e6ec', sun: 1.0 },
  fog: { sky: '#c9ced6', near: 40, far: 170, hemi: 1.0, hemiSky: '#ffffff', hemiGround: '#8a9a8a', sun: 0.4 },
  wind: { sky: null, near: 260, far: 900, hemi: 1.1, hemiSky: '#ffffff', hemiGround: '#4f7f3e', sun: 1.5 },
};
// In fog the pin can't be seen past this from the ball.
const FOG_HIDE_YD = 150;
const SNOW_WHITE = new THREE.Color('#f2f4f7');
const FLASH_SKY = new THREE.Color('#aeb7c8');

// A soft white sprite: round for snow, a streak (soft ends) for rain and wind.
function softTex(round: boolean): THREE.DataTexture {
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      const a = round ? Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2) ** 1.5 : Math.sin(Math.PI * v) * Math.max(0, 1 - Math.abs(u - 0.5) * 2);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * Math.min(1, a * (round ? 1.6 : 1.3)));
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Rain, snow or wind streaks: n quads in a box that rides with the camera.
// Each keeps its place in the world and wraps round the box, so moving the
// camera never empties it. Made once, written into the same arrays every
// frame (no new objects), never culled.
class Drift {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private p: Float32Array;
  private k: Float32Array;
  private v: Float32Array;
  private attr: THREE.BufferAttribute;
  constructor(
    private n: number,
    mat: THREE.MeshBasicMaterial,
    private half: [number, number, number],
  ) {
    this.p = new Float32Array(n * 3);
    this.k = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.p[i * 3] = (Math.random() * 2 - 1) * half[0];
      this.p[i * 3 + 1] = (Math.random() * 2 - 1) * half[1];
      this.p[i * 3 + 2] = (Math.random() * 2 - 1) * half[2];
      this.k[i] = 0.7 + Math.random() * 0.6;
    }
    this.v = new Float32Array(n * 12);
    const uv = new Float32Array(n * 8);
    const idx = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) {
      uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
      const b = i * 4;
      idx.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(this.v, 3);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.attr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  // Move each by (vx, vy, vz) × its own speed (plus a sideways wobble for
  // snow), wrap it into the box round c, and draw it as a quad: along a (from
  // its centre if centred) and s to either side.
  update(c: THREE.Vector3, dt: number, vx: number, vy: number, vz: number, wob: number, t: number, a: THREE.Vector3, s: THREE.Vector3, centred: boolean) {
    const { p, k, v, n } = this;
    const [hx, hy, hz] = this.half;
    const ox = centred ? a.x / 2 : 0;
    const oy = centred ? a.y / 2 : 0;
    const oz = centred ? a.z / 2 : 0;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      const ki = k[i];
      const sway = wob ? Math.sin(t * 1.3 + i * 1.7) * wob : 0;
      let x = p[j] + (vx * ki + sway) * dt;
      let y = p[j + 1] + vy * ki * dt;
      let z = p[j + 2] + (vz * ki + sway * 0.5) * dt;
      x -= Math.floor((x - c.x + hx) / (2 * hx)) * 2 * hx;
      y -= Math.floor((y - c.y + hy) / (2 * hy)) * 2 * hy;
      z -= Math.floor((z - c.z + hz) / (2 * hz)) * 2 * hz;
      p[j] = x;
      p[j + 1] = y;
      p[j + 2] = z;
      const bx = x - ox;
      const by = y - oy;
      const bz = z - oz;
      const q = i * 12;
      v[q] = bx - s.x;
      v[q + 1] = by - s.y;
      v[q + 2] = bz - s.z;
      v[q + 3] = bx + s.x;
      v[q + 4] = by + s.y;
      v[q + 5] = bz + s.z;
      v[q + 6] = bx + a.x + s.x;
      v[q + 7] = by + a.y + s.y;
      v[q + 8] = bz + a.z + s.z;
      v[q + 9] = bx + a.x - s.x;
      v[q + 10] = by + a.y - s.y;
      v[q + 11] = bz + a.z - s.z;
    }
    this.attr.needsUpdate = true;
  }
}

export class GolfWorld {
  readonly root = new THREE.Group();
  // The course's own sky; `sky` is what shows (the weather's, if any).
  private baseSky: string;
  private holeGroup = new THREE.Group();
  private hound: Hound3D;
  private club = new THREE.Group();
  private ball: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private pole = new THREE.Group();
  private flag: THREE.Mesh;
  private cupRing: THREE.Mesh;
  private dots: THREE.InstancedMesh;
  private landing: THREE.Mesh;
  private beam: THREE.Mesh;
  private trailLines = new THREE.Group();
  private trailKey = '';
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private hole: GolfHole | null = null;
  private t = 0;
  private fly: {
    key: number;
    t: number;
    dur: number;
    f: GolfFlight3D;
    // A full shot's flight, hops and roll (shotPath.ts); null for a putt.
    plan: ShotPlan | null;
    done: boolean;
    // Seconds into dropping into the cup (a holed shot), once it's there.
    sink: number | null;
    landed: boolean;
  } | null = null;
  private swing = 0;
  // A person in place of your hound, when that's the pick (golferPref.ts).
  private person: Golfer | null = null;
  private personKey = 'hound';
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camReady = false;
  private dummy = new THREE.Object3D();
  private wind = { mph: 0, deg: 0 };
  // Extreme Golf's weather (0401), and what it changes.
  private weather: GolfWeather | null = null;
  private bg = new THREE.Color();
  private fogObj = new THREE.Fog('#ffffff', 260, 900);
  private skyC = new THREE.Color();
  private rain: Drift | null = null;
  private snow: Drift | null = null;
  private streaks: Drift | null = null;
  private flashAt = -1;
  private nextFlash = 0;
  private hemiBase = 1.1;
  // What snow whitens: the hole's materials and the land's own colours.
  private snowMats: { c: THREE.Color; base: THREE.Color; k: number }[] = [];
  private landCols: { a: THREE.BufferAttribute; base: Float32Array } | null = null;
  // The trees, so they can sway in the wind.
  private treeSet: {
    list: { x: number; y: number; z: number; s: number; round: boolean }[];
    foliage: THREE.InstancedMesh;
    crowns: THREE.InstancedMesh;
    trunks: THREE.InstancedMesh;
  } | null = null;
  private swaying = false;
  private axis = new THREE.Vector3();
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private v4 = new THREE.Vector3();
  private v5 = new THREE.Vector3();
  private v6 = new THREE.Vector3();

  constructor(
    look: HoundLook,
    private onLanded: (key: number) => void,
  ) {
    this.baseSky = GOLF_STYLES.links.sky;
    this.hemi = new THREE.HemisphereLight('#ffffff', '#4f7f3e', 1.1);
    this.sun = new THREE.DirectionalLight('#fff3d6', 1.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, {
      left: -12,
      right: 12,
      top: 12,
      bottom: -12,
      near: 1,
      far: 80,
    });
    this.root.add(this.hemi, this.sun, this.sun.target, this.holeGroup, this.trailLines);
    // Your hound with its club.
    this.hound = makeHound3D(look);
    this.hound.g.scale.setScalar(0.55);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 8), std('#c9ccd6', 0.3));
    shaft.position.y = -0.8;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.34), std('#3a3a44', 0.4));
    head.position.set(0, -1.6, 0.1);
    this.club.add(shaft, head);
    this.club.position.set(0.32, 1.45, 0.75);
    // Leaning forward, so the head sits behind the ball.
    this.club.rotation.x = -0.55;
    this.hound.rig.add(this.club);
    this.root.add(this.hound.g);
    // The ball, a little big so it reads from behind.
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 18, 12),
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.35,
        emissive: '#3a3a3a',
      }),
    );
    this.ball.castShadow = true;
    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.2, 16),
      new THREE.MeshBasicMaterial({
        color: '#000000',
        transparent: true,
        opacity: 0.3,
      }),
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.root.add(this.ball, this.ballShadow);
    // The pin: a pole and a flag that flies with the wind.
    const p = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 2.4, 8),
      new THREE.MeshStandardMaterial({
        color: '#f4f4f4',
        roughness: 0.4,
        transparent: true,
      }),
    );
    p.position.y = 1.2;
    this.flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75, 0.45),
      // Bright and lit from within, so it reads against the fairway and the hills.
      new THREE.MeshStandardMaterial({
        color: '#ff3b3b',
        emissive: '#c4161c',
        emissiveIntensity: 0.6,
        side: THREE.DoubleSide,
        roughness: 0.6,
      }),
    );
    this.flag.geometry.translate(0.375, 0, 0);
    this.flag.position.y = 2.15;
    this.pole.add(p, this.flag);
    this.root.add(this.pole);
    this.cupRing = new THREE.Mesh(
      new THREE.RingGeometry(PUTT_CUP_YD - 0.09, PUTT_CUP_YD, 32),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.8,
      }),
    );
    this.cupRing.rotation.x = -Math.PI / 2;
    this.root.add(this.cupRing);
    // The plan's dots and where it should land.
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffe066' }), 24);
    this.dots.count = 0;
    // Its bounds change with every plan: never cull it.
    this.dots.frustumCulled = false;
    this.landing = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 1, 40),
      new THREE.MeshBasicMaterial({
        color: '#ffe066',
        transparent: true,
        opacity: 0.9,
        // Drawn over the water and sand it may land in, so you see it's in.
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.landing.rotation.x = -Math.PI / 2;
    this.landing.renderOrder = 10;
    // A beam of light over where it should land, so it shows from the tee.
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.7, 9, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ffe066',
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.root.add(this.dots, this.landing, this.beam);
    this.refreshSky();
  }

  setWind(w: { mph: number; deg: number }) {
    this.wind = w;
  }

  // The sky that shows: the weather's, else the course's.
  get sky(): string {
    return (this.weather && WEATHER[this.weather].sky) || this.baseSky;
  }

  // The scene's background and fog are the world's own (the weather and a
  // lightning flash change them in place): Golf3D hands its scene here.
  applyScene(scene: THREE.Scene) {
    if (scene.background !== this.bg) scene.background = this.bg;
    if (scene.fog !== this.fogObj) scene.fog = this.fogObj;
  }

  private refreshSky() {
    const wx = this.weather ? WEATHER[this.weather] : WEATHER.wind;
    this.skyC.set(this.sky);
    this.bg.copy(this.skyC);
    this.fogObj.color.copy(this.skyC);
    this.fogObj.near = wx.near;
    this.fogObj.far = wx.far;
  }

  // Extreme Golf's weather (0401): storm, snow, fog or wind, or null for
  // Golf as it always looks. Only the picture: the server decides the shot.
  setWeather(w: GolfWeather | null, wind?: { mph: number; deg: number }) {
    if (wind) this.setWind(wind);
    if (w === this.weather) return;
    this.weather = w;
    const wx = w ? WEATHER[w] : WEATHER.wind;
    this.hemiBase = wx.hemi;
    this.hemi.intensity = wx.hemi;
    this.hemi.color.set(wx.hemiSky);
    this.hemi.groundColor.set(wx.hemiGround);
    this.sun.intensity = wx.sun;
    this.refreshSky();
    this.applySnow();
    if (w === 'storm' && !this.rain) {
      // Short streaks, a soft grey-white.
      this.rain = new Drift(600, new THREE.MeshBasicMaterial({ color: '#d8e0ec', map: softTex(false), transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }), [14, 9, 16]);
      this.root.add(this.rain.mesh);
    }
    if (w === 'snow' && !this.snow) {
      this.snow = new Drift(400, new THREE.MeshBasicMaterial({ color: '#ffffff', map: softTex(true), transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }), [11, 7, 12]);
      this.root.add(this.snow.mesh);
    }
    if (w === 'wind' && !this.streaks) {
      this.streaks = new Drift(48, new THREE.MeshBasicMaterial({ color: '#ffffff', map: softTex(false), transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }), [30, 6, 30]);
      this.root.add(this.streaks.mesh);
    }
    if (this.rain) this.rain.mesh.visible = w === 'storm';
    if (this.snow) this.snow.mesh.visible = w === 'snow';
    if (this.streaks) this.streaks.mesh.visible = w === 'wind';
    // The first flash a few seconds in, then every 6-12 s.
    this.flashAt = -1;
    this.nextFlash = this.t + 3 + Math.random() * 3;
    if (!w && this.swaying) this.placeTrees(0);
  }

  // Snow whitens the ground, the fairway and greens a little less (so they
  // still read), the trees and the hills.
  private applySnow() {
    const on = this.weather === 'snow' ? 1 : 0;
    for (const m of this.snowMats) m.c.copy(m.base).lerp(SNOW_WHITE, m.k * on);
    const lc = this.landCols;
    if (lc) {
      const arr = lc.a.array as Float32Array;
      const sw = [SNOW_WHITE.r, SNOW_WHITE.g, SNOW_WHITE.b];
      for (let i = 0; i < arr.length; i++) arr[i] = lc.base[i] + (sw[i % 3] - lc.base[i]) * 0.75 * on;
      lc.a.needsUpdate = true;
    }
  }

  // The trees, leaning `lean` radians with the wind (0: upright), each a
  // little out of step, pivoting at the foot of the trunk.
  private placeTrees(lean: number) {
    const ts = this.treeSet;
    if (!ts) return;
    const wr = (this.wind.deg * Math.PI) / 180;
    const wx = X(Math.sin(wr));
    const wz = Math.cos(wr);
    this.axis.set(wz, 0, -wx);
    const d = this.dummy;
    let fi = 0;
    let ci = 0;
    ts.list.forEach((tr, i) => {
      const a = lean ? lean * (0.55 + 0.45 * Math.sin(this.t * (1.2 + this.wind.mph / 30) + tr.z * 0.07 + tr.x * 0.05)) : 0;
      const put = (h: number, k: number) => {
        const b = a * k;
        d.position.set(tr.x + wx * h * Math.sin(b), tr.y + h * Math.cos(b), tr.z + wz * h * Math.sin(b));
        d.quaternion.setFromAxisAngle(this.axis, b);
      };
      put(1.2 * tr.s, 0.4);
      d.scale.setScalar(tr.s);
      d.updateMatrix();
      ts.trunks.setMatrixAt(i, d.matrix);
      if (tr.round) {
        put((2.4 + 2.4) * tr.s, 1);
        d.scale.set(tr.s, tr.s * 0.9, tr.s);
        d.updateMatrix();
        ts.crowns.setMatrixAt(ci++, d.matrix);
      } else {
        put((2.4 + 3.5) * tr.s, 1);
        d.scale.setScalar(tr.s);
        d.updateMatrix();
        ts.foliage.setMatrixAt(fi++, d.matrix);
      }
    });
    d.quaternion.identity();
    ts.trunks.instanceMatrix.needsUpdate = true;
    ts.crowns.instanceMatrix.needsUpdate = true;
    ts.foliage.instanceMatrix.needsUpdate = true;
    this.swaying = lean !== 0;
  }

  // A frame of weather, once the camera has moved: rain, snow or streaks
  // round it, the trees in the wind, lightning.
  private stepWeather(dt: number) {
    const w = this.weather;
    if (!w) return;
    const mph = this.wind.mph;
    const wr = (this.wind.deg * Math.PI) / 180;
    const wx = X(Math.sin(wr));
    const wz = Math.cos(wr);
    // Stronger wind, stronger sway (about 7 degrees at 40 mph).
    this.placeTrees(0.02 + Math.min(1, mph / 40) * 0.1);
    // The camera's axes, from where it is and where it looks.
    const fwd = this.v1.subVectors(this.camLook, this.camPos).normalize();
    const right = this.v2.crossVectors(fwd, this.v3.set(0, 1, 0)).normalize();
    const up = this.v3.crossVectors(right, fwd);
    // The box sits a little ahead of the camera, where you're looking.
    const c = this.v4.set(fwd.x, 0, fwd.z).normalize();
    const a = this.v5;
    const s = this.v6;
    if (w === 'storm' && this.rain) {
      const vx = wx * mph * 0.35;
      const vz = wz * mph * 0.35;
      c.multiplyScalar(10).add(this.camPos);
      c.y += 2;
      // A streak a little over a yard long, slanting with the wind.
      a.set(-vx, 22, -vz).multiplyScalar(0.045);
      s.crossVectors(a, fwd).normalize().multiplyScalar(0.014);
      this.rain.update(c, dt, vx, -22, vz, 0, this.t, a, s, false);
      // Lightning: a flash and a flicker, about 120 ms each.
      if (this.t >= this.nextFlash) {
        this.flashAt = this.t;
        this.nextFlash = this.t + 6 + Math.random() * 6;
      }
      const ft = this.flashAt < 0 ? -1 : this.t - this.flashAt;
      const on = ft >= 0 && (ft < 0.12 || (ft > 0.2 && ft < 0.3));
      this.hemi.intensity = on ? this.hemiBase + 1.9 : this.hemiBase;
      this.bg.copy(on ? FLASH_SKY : this.skyC);
      this.fogObj.color.copy(this.bg);
    } else if (w === 'snow' && this.snow) {
      c.multiplyScalar(8).add(this.camPos);
      c.y += 1;
      a.copy(up).multiplyScalar(0.16);
      s.copy(right).multiplyScalar(0.08);
      this.snow.update(c, dt, wx * mph * 0.09, -1.3, wz * mph * 0.09, 0.5, this.t, a, s, true);
    } else if (w === 'wind' && this.streaks) {
      c.multiplyScalar(20).add(this.camPos);
      a.set(wx, 0, wz).multiplyScalar(5);
      s.crossVectors(a, fwd);
      if (s.lengthSq() < 1e-4) s.copy(up);
      s.normalize().multiplyScalar(0.05);
      this.streaks.update(c, dt, wx * mph * 0.5, 0, wz * mph * 0.5, 0.3, this.t, a, s, true);
    }
  }

  // ── A hole ──

  // The ground's height at a spot on the hole (yards up), set per hole.
  private ground: (d: number, lat: number) => number = () => 0;
  private gy(s: GolfSpot) {
    return this.ground(s.d, s.lat);
  }

  setHole(hole: GolfHole, course: GolfCourseId, sponsor: GolfSponsor3D | null) {
    const st = GOLF_STYLES[course] ?? GOLF_STYLES.links;
    this.baseSky = st.sky;
    this.hole = hole;
    this.camReady = false;
    this.root.remove(this.holeGroup);
    disposeTree(this.holeGroup);
    this.holeGroup = new THREE.Group();
    this.root.add(this.holeGroup);
    const g = this.holeGroup;
    const gr = hole.green;
    const hw = hole.fairwayW;
    const len = Math.max(hole.length, gr.d) + 60;

    // ── The ground (Steve, Dec 2026: "the hole should be more 3D, that's the
    // same hole as the 2D game"): the server's hole is flat, so the land
    // here is only the picture, and the ball, your hound and the pin all
    // stand on it. Gentle rolls; mounds rising off the fairway into the
    // rough and hills past out of bounds (the sea side of a links falls to
    // a beach instead); an uphill or downhill hole tilts along its length;
    // the green a raised plateau, tilted to the side it breaks to; the tee
    // raised; bunkers sunk; water in a hollow with banks. ──
    const seed = hole.no * 1.37 + course.length;
    const amp = course === 'mountain' ? 1.7 : course === 'links' ? 1.3 : course === 'desert' ? 1.0 : 1.1;
    const tilt = hole.slope === 'downhill' ? -0.035 : hole.slope === 'uphill' ? 0.03 : 0;
    const sm = (e0: number, e1: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const sea = st.sea ? -1 : 0;
    const land = (d: number, lat: number) => {
      const off = Math.abs(lat - centerAt(hole, d));
      let h = tilt * Math.max(-40, Math.min(len, d));
      h += amp * (0.45 * Math.sin(d * 0.04 + seed) * Math.cos(lat * 0.05 + seed * 0.3) + 0.3 * Math.sin(d * 0.011 + lat * 0.02 + seed));
      h += sm(hw + 4, hw + 45, off) * amp * (2 + 1.2 * Math.sin(d * 0.03 + seed * 2));
      const past = sm(hole.ob, hole.ob + 70, Math.abs(lat));
      // The links' sea is out to the left (lat below -ob): a beach, not a hill.
      h += sea && lat < 0 ? -past * 5 : past * amp * 9;
      return h;
    };
    const greenAt = land(gr.d, gr.lat) + 0.6;
    const teeAt = land(4, 0) + 0.5;
    const height = (d: number, lat: number) => {
      let h = land(d, lat);
      // The tee: a raised, flat box.
      const tee = 1 - sm(0, 6, Math.max(Math.abs(d - 4) - 8, Math.abs(lat) - 7));
      h += (teeAt - h) * tee;
      // The green: a plateau, tilted toward its break (+ drifts right, so the right is low).
      const gd = Math.hypot(d - gr.d, lat - gr.lat);
      const on = 1 - sm(gr.r + 2, gr.r + 10, gd);
      const green = greenAt - (gr.break || 0) * 4 * ((lat - gr.lat) / Math.max(4, gr.r));
      h += (green - h) * on;
      for (const z of hole.hazards) {
        if (z.type === 'trees') continue;
        const q = ((d - z.d) / z.rd) ** 2 + ((lat - z.lat) / z.rl) ** 2;
        if (z.type === 'water') h -= 1.8 * Math.max(0, 1 - q * 0.75);
        else {
          h -= 0.75 * Math.max(0, 1 - q);
          // A lip round a bunker.
          h += 0.25 * Math.max(0, 1 - Math.abs(q - 1.25) * 4);
        }
      }
      return h;
    };
    this.ground = height;

    // The land itself: one mesh, shaded rough.
    const W = hole.ob * 2 + 200;
    const L = len + 200;
    const seg = 2.5;
    const plane = new THREE.PlaneGeometry(W, L, Math.round(W / seg), Math.round(L / seg));
    plane.rotateX(-Math.PI / 2);
    plane.translate(0, 0, len / 2 - 40);
    const pos = plane.attributes.position as THREE.BufferAttribute;
    const cols: number[] = [];
    const roughC = new THREE.Color(st.rough);
    const hillC = new THREE.Color(st.far);
    const beachC = new THREE.Color('#e2cf9b');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const lat = -x;
      pos.setY(i, height(z, lat));
      const past = sm(hole.ob + 10, hole.ob + 90, Math.abs(lat));
      const c = roughC.clone().lerp(sea && lat < 0 ? beachC : hillC, past * 0.7);
      // A little light and shade so the slopes read.
      const k = 0.94 + 0.08 * Math.sin(z * 0.21 + lat * 0.17);
      cols.push(c.r * k, c.g * k, c.b * k);
    }
    plane.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    plane.computeVertexNormals();
    const g8 = groundTint();
    const landMesh = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: tintTex(g8.map, W / tileYd(g8), L / tileYd(g8)) }));
    landMesh.receiveShadow = true;
    g.add(landMesh);

    // Anything flat laid on the land: its vertices lifted to the ground.
    const drape = (geo: THREE.BufferGeometry, lift: number, color: string, rough = 0.9, surface?: Tint) => {
      const p2 = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p2.count; i++) p2.setY(i, height(p2.getZ(i), -p2.getX(i)) + lift);
      geo.computeVertexNormals();
      if (surface) planarUV(geo, tileYd(surface));
      const m = new THREE.Mesh(geo, surface ? texMat(surface, color, rough) : std(color, rough));
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    // An ellipse on the ground, rings and spokes so it bends with the land.
    const ellipse = (cd: number, clat: number, rd: number, rl: number) => {
      const geo = new THREE.RingGeometry(0.001, 1, 48, 10);
      geo.rotateX(-Math.PI / 2);
      geo.scale(rl, 1, rd);
      geo.translate(X(clat), 0, cd);
      return geo;
    };

    // The fairway: a strip along the centreline, mown in bands, bent to the land.
    const bands: [number[], number[]] = [[], []];
    const across = 10;
    let band = 0;
    for (let d = hole.fairwayFrom; d < hole.fairwayTo; d += 18) {
      const e = Math.min(hole.fairwayTo, d + 18);
      const q = bands[band % 2];
      for (let a = d; a < e; a += 3) {
        const b2 = Math.min(e, a + 3);
        const ca = centerAt(hole, a);
        const cb = centerAt(hole, b2);
        for (let j = 0; j < across; j++) {
          const u0 = -hw + (2 * hw * j) / across;
          const u1 = -hw + (2 * hw * (j + 1)) / across;
          const P = (dd: number, l: number) => [X(l), height(dd, l) + 0.04, dd];
          const p00 = P(a, ca + u0);
          const p01 = P(a, ca + u1);
          const p10 = P(b2, cb + u0);
          const p11 = P(b2, cb + u1);
          q.push(...p00, ...p11, ...p01, ...p00, ...p10, ...p11);
        }
      }
      band++;
    }
    bands.forEach((q, i) => {
      if (!q.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
      geo.computeVertexNormals();
      planarUV(geo, 4.4);
      const m = new THREE.Mesh(geo, texMat(g8, i ? st.fairwayStripe : st.fairway, 0.9));
      m.material.side = THREE.DoubleSide;
      m.material.userData.snow = 0.32;
      m.receiveShadow = true;
      g.add(m);
    });

    // A cart path along the right of the fairway.
    {
      const q: number[] = [];
      for (let d = 10; d < gr.d - gr.r - 6; d += 3) {
        const l0 = centerAt(hole, d) + hw + 12;
        const l1 = centerAt(hole, d + 3) + hw + 12;
        const P = (dd: number, l: number) => [X(l), height(dd, l) + 0.05, dd];
        const a0 = P(d, l0 - 1.3);
        const a1 = P(d, l0 + 1.3);
        const b0 = P(d + 3, l1 - 1.3);
        const b1 = P(d + 3, l1 + 1.3);
        q.push(...a0, ...b1, ...a1, ...a0, ...b0, ...b1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
      geo.computeVertexNormals();
      planarUV(geo, 10 / 3);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 0.95, map: tintTex(concrete(5).map, 1, 1) }));
      m.material.side = THREE.DoubleSide;
      m.material.userData.snow = 0.2;
      g.add(m);
    }

    // The tee box: its turf and markers.
    {
      const geo = new THREE.PlaneGeometry(14, 16, 7, 8);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0, 4);
      drape(geo, 0.05, st.fairway, 0.9, fineTint()).material.userData.snow = 0.32;
      for (const sx of [-1, 1]) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), std('#e5484d', 0.5));
        m.material.userData.snow = 0;
        m.position.set(sx * 4.5, height(2, -sx * 4.5) + 0.2, 2);
        g.add(m);
      }
    }

    // The green, its fringe, the cup, all on the plateau.
    drape(ellipse(gr.d, gr.lat, gr.r + 3, gr.r + 3), 0.03, st.fairway, 0.9, fineTint()).material.userData.snow = 0.3;
    drape(ellipse(gr.d, gr.lat, gr.r, gr.r), 0.06, '#86d671', 0.9, fineTint()).material.userData.snow = 0.25;
    drape(ellipse(hole.pin.d, hole.pin.lat, 0.32, 0.32), 0.075, '#141a14', 0.6).material.userData.snow = 0;
    // The green's slope: chevrons pointing downhill (+ break runs right).
    const brk = gr.break || 0;
    if (Math.abs(brk) >= 0.02) {
      const fall = brk > 0 ? -1 : 1;
      const chevMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2 });
      const chev = new THREE.ConeGeometry(0.22, 0.5, 3);
      for (let dd = -gr.r + 3; dd < gr.r; dd += 4.5)
        for (let ll = -gr.r + 3; ll < gr.r; ll += 4.5) {
          if (dd * dd + ll * ll > (gr.r - 1.5) ** 2) continue;
          const c = new THREE.Mesh(chev, chevMat);
          c.rotation.set(-Math.PI / 2, 0, (fall * Math.PI) / 2);
          c.scale.y = 0.6;
          c.position.set(X(gr.lat + ll), height(gr.d + dd, gr.lat + ll) + 0.1, gr.d + dd);
          g.add(c);
        }
    }

    // Hazards: sand and waste in their hollows, water filling its hollow.
    const trees: { x: number; y: number; z: number; s: number; round: boolean }[] = [];
    hole.hazards.forEach((z) => {
      if (z.type === 'trees') {
        for (let i = 0; i < 6; i++) {
          const tl = z.lat + z.rl * Math.sin(i * 1.3) * 0.7;
          const td = z.d + z.rd * Math.cos(i * 1.3) * 0.7;
          trees.push({ x: X(tl), y: height(td, tl), z: td, s: 0.8 + (i % 3) * 0.15, round: i % 2 === 0 });
        }
        return;
      }
      if (z.type === 'water') {
        // The surface sits a little under the lowest of its banks.
        let rim = Infinity;
        for (let i = 0; i < 24; i++) {
          const a2 = (i / 24) * Math.PI * 2;
          rim = Math.min(rim, height(z.d + z.rd * 1.05 * Math.cos(a2), z.lat + z.rl * 1.05 * Math.sin(a2)));
        }
        const geo = new THREE.CircleGeometry(1, 48);
        geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#3f8fc8', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 }));
        m.material.userData.snow = 0;
        m.scale.set(z.rl * 1.08, 1, z.rd * 1.08);
        m.position.set(X(z.lat), rim - 0.2, z.d);
        g.add(m);
        return;
      }
      drape(ellipse(z.d, z.lat, z.rd, z.rl), 0.03, z.type === 'bunker' ? '#f4e2b0' : '#d8bb84', 1, sandTint()).material.userData.snow = 0.3;
    });

    // Trees beyond the rough on both sides, pines and round ones, on the hills.
    for (let d = 40; d <= gr.d + 50; d += 22) {
      for (const side of [-1, 1]) {
        const l1 = side * (hole.ob + 6 + ((d * 7) % 13));
        const l2 = side * (hole.ob + 18 + ((d * 5) % 11));
        if (!(sea && side < 0)) {
          trees.push({ x: X(l1), y: height(d, l1), z: d, s: 1 + ((d * 3) % 5) * 0.08, round: (d / 22) % 3 === 1 });
          trees.push({ x: X(l2), y: height(d + 11, l2), z: d + 11, s: 1.15, round: false });
        }
      }
    }
    // Out-of-bounds stakes.
    const stake = new THREE.CylinderGeometry(0.08, 0.08, 1.2, 6);
    const stakeMat = std('#ffffff', 0.5);
    for (let d = 20; d <= gr.d + 30; d += 25)
      for (const side of [-1, 1]) {
        const sl = side * hole.ob;
        const s2 = new THREE.Mesh(stake, stakeMat);
        s2.position.set(X(sl), height(d, sl) + 0.6, d);
        g.add(s2);
      }
    const pines = trees.filter((t) => !t.round);
    const rounds = trees.filter((t) => t.round);
    const leaves = () => new THREE.MeshStandardMaterial({ color: st.tree, roughness: 0.9, map: tintTex(leafTint().map, 3, 3) });
    const foliage = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 7, 9), leaves(), Math.max(1, pines.length));
    const crowns = new THREE.InstancedMesh(new THREE.SphereGeometry(3, 12, 9), leaves(), Math.max(1, rounds.length));
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.45, 2.4, 6), new THREE.MeshStandardMaterial({ color: '#7a5634', roughness: 0.95, map: tintTex(barkTint().map, 2, 2) }), Math.max(1, trees.length));
    foliage.count = pines.length;
    crowns.count = rounds.length;
    trunks.count = trees.length;
    trunks.material.userData.snow = 0.15;
    (foliage.material as THREE.Material).userData.snow = 0.5;
    (crowns.material as THREE.Material).userData.snow = 0.5;
    // Upright (placeTrees sways them in Extreme Golf's wind).
    this.treeSet = { list: trees, foliage, crowns, trunks };
    this.placeTrees(0);
    foliage.castShadow = true;
    crowns.castShadow = true;
    g.add(foliage, crowns, trunks);
    // Rocks on the mountain and the desert, among the hills.
    if (course === 'mountain' || course === 'desert') {
      const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.4, 0), std(course === 'desert' ? '#b9875a' : '#8a8f99', 1), 30);
      (rocks.material as THREE.Material).userData.snow = 0.3;
      for (let i = 0; i < 30; i++) {
        const side = i % 2 ? 1 : -1;
        const rl = side * (hw + 30 + ((i * 37) % 40));
        const rd = 30 + ((i * 53) % Math.max(60, gr.d));
        this.dummy.position.set(X(rl), height(rd, rl) + 0.4, rd);
        this.dummy.rotation.set(i, i * 0.7, 0);
        this.dummy.scale.set(1 + (i % 3) * 0.5, 0.7 + (i % 2) * 0.4, 1 + (i % 4) * 0.3);
        this.dummy.updateMatrix();
        rocks.setMatrixAt(i, this.dummy.matrix);
      }
      this.dummy.rotation.set(0, 0, 0);
      g.add(rocks);
    }
    // Yardage stakes: red 100, white 150, blue 200, beside the fairway.
    [
      [100, '#e5484d'],
      [150, '#ffffff'],
      [200, '#3f6fd8'],
    ].forEach(([yd, c]) => {
      const dTo = gr.d - (yd as number);
      if (dTo < 20) return;
      const l = centerAt(hole, dTo) + hw + 2;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.4, 8), std(c as string, 0.5));
      m.material.userData.snow = 0;
      m.position.set(X(l), height(dTo, l) + 0.7, dTo);
      g.add(m);
    });
    // Far scenery: hills, mesas or peaks, the sea on the links.
    const farMat = std(st.far, 1);
    farMat.userData.snow = 0.55;
    const farY = land(gr.d + 150, 0);
    for (let k = 0; k < 9; k++) {
      const x = -260 + k * 65;
      const z = gr.d + 180 + (k % 3) * 40;
      let m: THREE.Mesh;
      if (course === 'mountain') {
        m = new THREE.Mesh(new THREE.ConeGeometry(55, 110 + (k % 3) * 30, 7), farMat);
        m.position.set(x, farY + 45, z + 60);
      } else if (course === 'desert') {
        m = new THREE.Mesh(new THREE.CylinderGeometry(30, 38, 40 + (k % 2) * 20, 7), farMat);
        m.position.set(x, farY + 18, z);
      } else {
        m = new THREE.Mesh(new THREE.SphereGeometry(60, 14, 10), farMat);
        m.scale.y = 0.3;
        m.position.set(x, farY, z);
      }
      g.add(m);
    }
    if (st.sea) {
      const seaGeo = new THREE.PlaneGeometry(600, len + 600);
      seaGeo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(seaGeo, std(st.sea, 0.2));
      m.material.userData.snow = 0;
      m.position.set(hole.ob + 320, land(gr.d / 2, -(hole.ob + 75)) + 0.5, len / 2);
      g.add(m);
    }
    // The sponsor's boards behind the green, and their sign by the tee.
    if (sponsor?.boards) {
      for (let i = 0; i < 5; i++) {
        const name = i % 2 ? 'HOUND' : sponsor.name;
        const tex = ledTexture(drawSign(name, i % 2 ? '#f7f3ea' : sponsor.color, i % 2 ? '#2a2540' : '#ffffff', true));
        const b2 = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.6), new THREE.MeshBasicMaterial({ map: tex }));
        const bl = gr.lat + (i - 2) * 11;
        const bd = gr.d + gr.r + 9;
        b2.position.set(X(bl), height(bd, bl) + 0.8, bd);
        b2.rotation.y = Math.PI;
        g.add(b2);
      }
    }
    if (sponsor?.holeSign) {
      const sy = height(3, 14);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 8), std('#5a4632'));
      post.material.userData.snow = 0;
      post.position.set(X(14), sy + 1.3, 3);
      g.add(post);
      const top = ledTexture(drawSign(sponsor.holeLabel ?? 'HOUND', '#1d1c2b', '#ffd24a', true));
      const name = ledTexture(drawSign(sponsor.name, sponsor.color, '#ffffff', true));
      const a2 = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.9), new THREE.MeshBasicMaterial({ map: top }));
      a2.position.set(X(14), sy + 2.9, 3);
      a2.rotation.y = Math.PI;
      const b2 = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.9), new THREE.MeshBasicMaterial({ map: name }));
      b2.position.set(X(14), sy + 2.0, 3);
      b2.rotation.y = Math.PI;
      g.add(a2, b2);
    }
    // The pin and the drop ring, on the green.
    const py = height(hole.pin.d, hole.pin.lat);
    this.pole.position.set(X(hole.pin.lat), py, hole.pin.d);
    this.cupRing.position.set(X(hole.pin.lat), py + 0.09, hole.pin.d);
    this.trailKey = '';
    // What snow whitens (0401): each material's own colour, kept to go back to.
    this.snowMats = [];
    const seen = new Set<THREE.Material>();
    g.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!(m instanceof THREE.MeshStandardMaterial) || m.vertexColors || seen.has(m)) return;
      seen.add(m);
      const k = (m.userData.snow as number | undefined) ?? 0.45;
      if (k > 0) this.snowMats.push({ c: m.color, base: m.color.clone(), k });
    });
    const ca = plane.attributes.color as THREE.BufferAttribute;
    this.landCols = { a: ca, base: Float32Array.from(ca.array as Float32Array) };
    this.applySnow();
    this.refreshSky();
  }

  // ── A frame ──

  // A spot on the hole, y yards above the ground there.
  private at(s: GolfSpot, y = 0) {
    return new THREE.Vector3(X(s.lat), this.gy(s) + y, s.d);
  }

  // Who swings: your hound, or a person (a person's height, 1.95 yards).
  setGolfer(p: GolferPref) {
    const key = p.kind === 'hound' ? 'hound' : `${p.kind}:${p.tone}`;
    if (key === this.personKey) return;
    this.personKey = key;
    if (this.person) {
      this.root.remove(this.person.g);
      disposeTree(this.person.g);
      this.person = null;
    }
    if (p.kind !== 'hound') {
      this.person = makeGolfer(p.tone, p.kind);
      this.person.g.scale.setScalar(1.95);
      this.root.add(this.person.g);
    }
  }

  step(dt: number, camera: THREE.PerspectiveCamera, v: GolfView, w: number, h: number) {
    this.t += dt;
    const hole = this.hole;
    if (!hole) return;
    animateHound(this.hound, this.t);
    // The flag flies with the wind (deg: 0 is toward the green, clockwise).
    const wr = (this.wind.deg * Math.PI) / 180;
    // In Extreme Golf's weather it flaps harder and faster with the mph.
    const flap = this.weather ? Math.sin(this.t * (3 + this.wind.mph / 8)) * (0.15 + 0.4 * Math.min(1, this.wind.mph / 40)) : Math.sin(this.t * 3) * 0.15 * Math.min(1, this.wind.mph / 10 + 0.2);
    this.flag.rotation.y = Math.atan2(-Math.cos(wr), -Math.sin(wr)) + flap;

    // A new shot.
    if (v.flight && (!this.fly || this.fly.key !== v.flight.key)) {
      const plan = v.flight.putt ? null : planShot(v.flight.from, v.flight.to, v.flight.carry, v.flight.lie ?? null, deadAt(hole, v.flight.to));
      this.fly = {
        key: v.flight.key,
        t: 0,
        dur: plan ? plan.total : flightSeconds(v.flight),
        f: v.flight,
        plan,
        done: false,
        sink: null,
        landed: false,
      };
      this.swing = 0;
    } else if (!v.flight) this.fly = null;

    // The ball: flying, rolling, or lying.
    let pos = v.ball;
    let lift = 0;
    let dir = { d: hole.pin.d - v.ball.d, lat: hole.pin.lat - v.ball.lat };
    if (this.fly) {
      const f = this.fly.f;
      this.fly.t += dt;
      // The swing first: back and through in a third of a second.
      this.swing = Math.min(1, this.fly.t / 0.35);
      const k = Math.max(0, Math.min(1, (this.fly.t - 0.25) / this.fly.dur));
      dir = { d: f.to.d - f.from.d, lat: f.to.lat - f.from.lat };
      if (f.putt) {
        const e = 1 - (1 - k) * (1 - k);
        const brk = hole.green.break * Math.hypot(dir.d, dir.lat);
        pos = {
          d: f.from.d + dir.d * e,
          lat: f.from.lat + (dir.lat - brk) * e + brk * e * e,
        };
      } else if (this.fly.plan) {
        // Up, down where it carried, two hops and the roll out (shotPath.ts).
        const at = shotAt(this.fly.plan, this.fly.t - 0.25);
        pos = at.pos;
        lift = at.lift;
      }
      if (k >= 1 && !this.fly.done) {
        this.fly.done = true;
        if (f.holed) this.fly.sink = 0;
        else {
          this.fly.landed = true;
          this.onLanded(this.fly.key);
        }
      }
      // In the hole: it runs to the middle of the cup, drops out of sight,
      // and the screen hears once it's gone.
      if (this.fly.sink != null) {
        this.fly.sink += dt;
        const s = this.fly.sink;
        const u = Math.min(1, s / SINK_TO_MIDDLE);
        const e = 1 - (1 - u) * (1 - u);
        pos = { d: f.to.d + (hole.pin.d - f.to.d) * e, lat: f.to.lat + (hole.pin.lat - f.to.lat) * e };
        const dz = Math.max(0, Math.min(1, (s - SINK_DROP_FROM) / SINK_DROP));
        // A little rattle round the rim as it goes down.
        const rattle = dz > 0 && dz < 0.6 ? Math.sin(dz * 30) * 0.04 * (1 - dz / 0.6) : 0;
        pos = { d: pos.d + rattle, lat: pos.lat + rattle * 0.6 };
        lift = -dz * dz * 0.42;
        if (s >= SINK_TOTAL && !this.fly.landed) {
          this.fly.landed = true;
          this.onLanded(this.fly.key);
        }
      }
    } else this.swing = 0;
    const holedNow = v.holed && !this.fly;
    const sinking = this.fly?.sink != null;
    const gone = sinking && this.fly!.sink! >= SINK_DROP_FROM + SINK_DROP;
    this.ball.visible = !holedNow && !gone;
    const posY = this.gy(pos);
    this.ball.position.set(X(pos.lat), posY + 0.18 + lift, pos.d);
    this.ballShadow.visible = !holedNow && !(sinking && lift < -0.05);
    this.ballShadow.position.set(X(pos.lat), posY + 0.09, pos.d);
    this.ballShadow.scale.setScalar(Math.max(0.4, 1 - Math.max(0, lift) * 0.02));

    // Your hound stands left of the ball, facing it, the club swinging.
    const eye = v.cameraAt ?? (this.fly ? this.fly.f.from : v.ball);
    const toPin = { d: hole.pin.d - eye.d, lat: hole.pin.lat - eye.lat };
    const dist = Math.max(0.5, Math.hypot(toPin.d, toPin.lat));
    const fd = toPin.d / dist;
    const fl = toPin.lat / dist;
    const stand = this.fly ? this.fly.f.from : v.ball;
    this.hound.g.visible = !holedNow || !!v.cameraAt;
    // A little further off the ball on the green, so the line isn't behind it.
    const off = Math.hypot(hole.pin.d - stand.d, hole.pin.lat - stand.lat) <= GREEN_VIEW_YD ? 1.35 : 0.95;
    const hs = { d: stand.d + fl * off, lat: stand.lat - fd * off };
    this.hound.g.position.set(X(hs.lat), this.gy(hs), hs.d);
    // Facing across the line, toward the ball.
    this.hound.g.rotation.y = Math.atan2(-fd, -fl);
    // A person instead: beside the ball at the club's reach, swinging it
    // for real (impact as the ball leaves, a quarter second in).
    if (this.person) {
      const putt = this.fly ? this.fly.f.putt : !!v.plan?.putt || Math.hypot(hole.pin.d - stand.d, hole.pin.lat - stand.lat) <= GREEN_VIEW_YD;
      const toPinYd = Math.hypot(hole.pin.d - stand.d, hole.pin.lat - stand.lat);
      const club: ClubKind = putt ? 'putter' : toPinYd > 210 ? 'driver' : toPinYd > 110 ? 'iron' : 'wedge';
      this.person.setClub(club);
      const reach = this.person.reach() * 1.95;
      const ps = { d: stand.d + fl * reach, lat: stand.lat - fd * reach };
      this.person.g.position.set(X(ps.lat), this.gy(ps), ps.d);
      this.person.g.rotation.y = this.hound.g.rotation.y;
      this.person.g.visible = this.hound.g.visible;
      this.hound.g.visible = false;
      const ft = this.fly?.t ?? null;
      const phase = ft == null ? null : ft < 0.25 ? (0.58 * ft) / 0.25 : Math.min(1, 0.58 + (0.42 * (ft - 0.25)) / 0.6);
      this.person.pose(phase, this.t, putt);
    }
    const sw = this.swing;
    this.club.rotation.z = sw > 0 ? (sw < 0.45 ? (sw / 0.45) * 2.2 : 2.2 - ((sw - 0.45) / 0.55) * 4.2) : Math.sin(this.t * 2) * 0.06;

    // Putting: the flag's out (a faint pole still marks the cup) and the
    // ring shows where the ball has to stop to drop.
    const putting = Math.hypot(hole.pin.d - eye.d, hole.pin.lat - eye.lat) <= GREEN_VIEW_YD;
    this.flag.visible = !putting;
    // From afar the pin is drawn bigger, as golf games do (Steve, Dec 2026:
    // "The flag is too hard to see on the fairway"): at its real size it's
    // a speck from 150 yards. Real size within 30 yards of the camera.
    // In fog it isn't (0401): real size, and gone past 150 yards from the ball.
    const foggy = this.weather === 'fog';
    const pinFar = this.camPos.distanceTo(this.at(hole.pin, 1));
    this.pole.scale.setScalar(putting || foggy ? 1 : Math.max(1, Math.min(7, pinFar / 30)));
    this.pole.visible = !(foggy && Math.hypot(hole.pin.d - eye.d, hole.pin.lat - eye.lat) > FOG_HIDE_YD);
    (this.pole.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.opacity = putting ? 0.45 : 1;
    this.cupRing.visible = putting;

    // The plan: dots to where it should land, a ring there; or the putt's line.
    let n = 0;
    // Each dot the same size on screen, whatever its distance (Steve, Dec
    // 2026: "the yellow line is also thick"), and flat on the ground.
    const dot = (p: THREE.Vector3, k: number) => {
      if (n >= 24) return;
      const r = Math.max(0.05, this.camPos.distanceTo(p) * k);
      this.dummy.position.copy(p);
      this.dummy.scale.set(r, r * 0.35, r);
      this.dummy.updateMatrix();
      this.dots.setMatrixAt(n++, this.dummy.matrix);
    };
    this.landing.visible = false;
    this.beam.visible = false;
    if (!this.fly && v.plan && !v.plan.putt) {
      const c = Math.hypot(v.plan.to.d - v.ball.d, v.plan.to.lat - v.ball.lat);
      for (let i = 1; i <= 16; i++) {
        const k = i / 16;
        const p = this.at(
          {
            d: v.ball.d + (v.plan.to.d - v.ball.d) * k,
            lat: v.ball.lat + (v.plan.to.lat - v.ball.lat) * k,
          },
          0.15,
        );
        dot(p, 0.0045);
      }
      this.landing.visible = true;
      this.landing.position.set(X(v.plan.to.lat), this.gy(v.plan.to) + 0.2, v.plan.to.d);
      this.landing.scale.set(7, 8, 1);
      this.beam.visible = true;
      this.beam.position.set(X(v.plan.to.lat), this.gy(v.plan.to) + 4.5, v.plan.to.d);
      // A thin beam, about as wide on screen near or far.
      const beamR = Math.max(0.25, this.camPos.distanceTo(this.at(v.plan.to, 4.5)) * 0.004) / 0.7;
      this.beam.scale.set(beamR, 1 + c / 150, beamR);
    } else if (!this.fly && v.puttLine && v.puttLine.length) {
      v.puttLine.forEach((q, i) => i > 0 && dot(this.at(q, 0.12), 0.006));
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;

    // Shots so far on this hole: thin arcs.
    const key = v.trail.map((s) => `${s.from.d},${s.from.lat},${s.to.d},${s.to.lat}`).join('|');
    if (key !== this.trailKey) {
      this.trailKey = key;
      this.root.remove(this.trailLines);
      disposeTree(this.trailLines);
      this.trailLines = new THREE.Group();
      v.trail.forEach((s) => {
        const c = Math.hypot(s.to.d - s.from.d, s.to.lat - s.from.lat);
        const pts = Array.from({ length: 21 }, (_, i) => {
          const k = i / 20;
          return this.at(
            {
              d: s.from.d + (s.to.d - s.from.d) * k,
              lat: s.from.lat + (s.to.lat - s.from.lat) * k,
            },
            0.15 + (c > 25 ? Math.sin(Math.PI * k) * c * 0.13 : 0),
          );
        });
        this.trailLines.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineBasicMaterial({
              color: '#ffffff',
              transparent: true,
              opacity: 0.55,
            }),
          ),
        );
      });
      this.root.add(this.trailLines);
    }

    // The camera: behind the ball looking at the pin; riding behind it in
    // flight; down low to read a putt.
    const want = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (this.fly && this.fly.sink != null) {
      // Dropping in: down low by the cup, looking into it (Putt-Putt's
      // drop, seen close).
      const dl = Math.max(0.5, Math.hypot(dir.d, dir.lat));
      const ud = dir.d / dl;
      const ul = dir.lat / dl;
      const cy = this.gy(hole.pin);
      want.set(X(hole.pin.lat - ul * 2.6), cy + 1.25, hole.pin.d - ud * 2.6);
      look.set(X(hole.pin.lat), cy, hole.pin.d);
    } else if (this.fly && !this.fly.f.putt && !this.fly.done) {
      const dl = Math.max(1, Math.hypot(dir.d, dir.lat));
      const ud = dir.d / dl;
      const ul = dir.lat / dl;
      want.set(X(pos.lat - ul * 9), posY + 2.4 + lift, pos.d - ud * 9);
      look.set(X(pos.lat + ul * 14), posY + Math.max(0.3, lift * 0.75), pos.d + ud * 14);
    } else if (putting) {
      const back = 2.4 + dist * 0.3;
      const ey = this.gy(eye);
      want.set(X(eye.lat - fl * back), ey + 1.6 + dist * 0.22, eye.d - fd * back);
      look.set(X(eye.lat + fl * dist * 0.7), this.ground(eye.d + fd * dist * 0.7, eye.lat + fl * dist * 0.7), eye.d + fd * dist * 0.7);
    } else if (v.aiming && v.plan && !v.plan.putt) {
      // Lining up a full shot (like Hound Range's aim): up and out over the
      // spot it lands, looking down at it, so the bunker or the water there
      // shows; back behind the ball once the finger lifts.
      const to = v.plan.to;
      const c = Math.max(1, Math.hypot(to.d - eye.d, to.lat - eye.lat));
      const ud = (to.d - eye.d) / c;
      const ul = (to.lat - eye.lat) / c;
      const back = Math.min(70, Math.max(22, c * 0.42));
      const cam = { d: to.d - ud * back, lat: to.lat - ul * back };
      const gy = Math.max(this.gy(cam), this.gy(to), this.gy(eye));
      want.set(X(cam.lat), gy + 9 + c * 0.1, cam.d);
      look.set(X(to.lat + ul * 5), this.gy(to), to.d + ud * 5);
    } else {
      // High enough behind to see the fairway open out toward the pin.
      // Over the ground behind, and never under the land between.
      const ey = this.gy(eye);
      const back = this.ground(eye.d - fd * 8, eye.lat - fl * 8);
      want.set(X(eye.lat - fl * 8), Math.max(ey, back) + 5.2, eye.d - fd * 8);
      const ahead = Math.min(dist * 0.6, 34);
      look.set(X(eye.lat + fl * ahead), this.ground(eye.d + fd * ahead, eye.lat + fl * ahead), eye.d + fd * ahead);
    }
    const k = this.camReady ? 1 - Math.exp(-dt * (this.fly && (!this.fly.done || this.fly.sink != null) ? (this.fly.sink != null ? 5 : 8) : 3.5)) : 1;
    this.camReady = true;
    this.camPos.lerp(want, k);
    this.camLook.lerp(look, k);
    const aspect = w > 0 && h > 0 ? w / h : 1;
    const fov = aspect < 0.8 ? 60 : 52;
    if (Math.abs(camera.aspect - aspect) > 0.001 || camera.fov !== fov || camera.far < 900) {
      camera.aspect = aspect;
      camera.fov = fov;
      camera.far = 1200;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    // Shadows near where we're looking.
    this.sun.target.position.set(X(pos.lat), posY, pos.d);
    this.sun.position.set(X(pos.lat) + 10, posY + 30, pos.d - 14);
    this.stepWeather(dt);
  }

  dispose() {
    disposeTree(this.root);
  }
}
