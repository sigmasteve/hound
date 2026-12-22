import { disposeTree as freeTree, ledTexture } from '../three/hound3d';
import { drawSign } from '../components/lanes/ledBoard';
import { makeGolfer, type Golfer } from '../three/golfer3d';
import type { GolferPref } from '../three/golferPref';
import { boxUV, feltTint, groundTint, sandTint, tintTex, waterTint, woodTint, type Tint } from '../three/texKit';
import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { PuttEvent, PuttHole, PuttNovelty, PuttTheme } from '../challenges/puttApi';

// Putt-Putt's course in 3D (0331): plain three.js, loaded only behind HAS_3D
// through PuttPutt3D.tsx. It draws whatever hole the server sends (the felt
// inside its outline, the rails, bumpers, sand, water, slopes, tunnels, the
// windmill and the props) in the hole's theme, puts your hound beside the
// ball with its putter, and plays back the path the server rolled
// (putt_sim): the app never decides where a putt goes.
//
// x across and z up the course, as the server has them; the ball view looks
// from behind the ball at where it should go next (the cup, or the corner
// before it), ⟲ ⟳ turn it, and Whole hole looks down on all of it. A
// building between the camera and the ball fades see-through (Steve, Dec
// 2026: "at this angle I cannot shoot"). The windmill's blades turn 1.6
// rad/s; phase() is where they are, sent with the putt so the server shuts
// the way in when a blade hangs across it, as it looked.
//
// The Party course (0446) runs on the same clock: phase() is where the hole's
// clock is in the windmill's turn (CYCLE), and the goalie (movers) and the
// hydrant (a slope on for part of each turn) are drawn from it, as putt_sim
// works them out. While a putt plays back the clock follows the putt's own
// phase, so what you see is what the server rolled. Also drawn: the doghouse
// doors, the bowls, the ramps (the ball's flight between the jump and the
// landing), the bone tube in the rail, the leash belt, pins, kickers, and a
// Global's sponsor on a board past the far rail with the flag in their colour.

export const BALL_R = 0.22;
// The ball as drawn: smaller than the server's 0.22 (which the rails and the
// cup are judged by), so it sits by a person's foot, not at their knee, and
// the cup is about two and a half balls across, like a real one (Steve, Dec
// 2026). Only the picture.
const DRAW_R = 0.14;
const FELT_Y = 0.1;
const SAMPLE_HZ = 20;
// One turn of the windmill, in seconds: the hole's clock goes round in it.
export const CYCLE = (2 * Math.PI) / 1.6;
const frac = (v: number) => v - Math.floor(v);

export type PuttWorldEvent =
  | { type: 'hit'; k: 'wall' | 'bumper' }
  | { type: 'tunnel' }
  | { type: 'lip' }
  | { type: 'novelty'; k: 'goalie' | 'kick' | 'jump' | 'land' | 'tube' | 'tube_out' | 'bowl' | 'bowl_out' }
  | { type: 'done'; outcome: 'holed' | 'stopped' | 'water' }
  // The flyover reaching each stop, and its end (skipped or not).
  | { type: 'fly'; at: FlyStop | 'end' };

// Where the flyover stops on its way up a hole: the start (the whole hole),
// the hole's special part, the cup.
export type FlyStop = 'start' | 'cup' | 'feature';
export type FlyFeature = PuttNovelty | 'windmill' | 'tunnel' | 'water';

interface Fly {
  t: number;
  keys: { t: number; pos: THREE.Vector3; look: THREE.Vector3; at: FlyStop | null }[];
  fired: number;
}

interface Theme {
  sky: string;
  ground: string;
  felt: string;
  slope: string;
  rail: string;
  bumper: string;
  cap: string;
  sand: string;
  night?: boolean;
  decor: 'tree' | 'palm' | 'pine' | 'hay' | 'lamp';
}

export const THEMES: Record<PuttTheme, Theme> = {
  yard: { sky: '#9fd3ff', ground: '#7fbf5a', felt: '#2f8f4e', slope: '#3ea35e', rail: '#c0874f', bumper: '#e5484d', cap: '#ffd24a', sand: '#e8d29a', decor: 'tree' },
  park: { sky: '#aee0ff', ground: '#6db04f', felt: '#23835a', slope: '#2f9a6a', rail: '#8a5a32', bumper: '#7b6ee0', cap: '#ffd24a', sand: '#e8d29a', decor: 'tree' },
  beach: { sky: '#8fd3ff', ground: '#f2dca4', felt: '#2a8fbd', slope: '#3aa3d0', rail: '#fbf6ea', bumper: '#ff8a5b', cap: '#fff1c2', sand: '#f6e3b0', decor: 'palm' },
  snow: { sky: '#d3e7f6', ground: '#f3f7fb', felt: '#3b74c4', slope: '#5a8fd8', rail: '#9cc3e8', bumper: '#ffffff', cap: '#e5484d', sand: '#e9eef3', decor: 'pine' },
  farm: { sky: '#ffd8a6', ground: '#a9b95c', felt: '#4f9a3a', slope: '#62ad4a', rail: '#b5532f', bumper: '#e9c46a', cap: '#b5532f', sand: '#7a5534', decor: 'hay' },
  kennel: { sky: '#1b1d3a', ground: '#27412f', felt: '#6a4fd0', slope: '#8066e0', rail: '#e0b04a', bumper: '#f4efe6', cap: '#ffd24a', sand: '#e8d29a', night: true, decor: 'lamp' },
};

function std(color: string, roughness = 0.8) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}
// Surfaces with texture (Steve, Dec 2026): a tinted surface over a w x h m
// face whose UVs run 0..1, or (w = h = 1) one whose UVs are already meters.
function tex(t: Tint, color: string, w: number, h: number, roughness = 0.95) {
  return new THREE.MeshStandardMaterial({ color, roughness, map: tintTex(t.map, w / t.m, h / t.m) });
}
function rand(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
function shadows(o: THREE.Object3D) {
  o.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) m.castShadow = true;
  });
  return o;
}
function dispose(o: THREE.Object3D) {
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const x of mats) x.dispose();
  });
}

// Do the segments a-b and c-d cross?
function crosses(a: [number, number], b: [number, number], c: [number, number], d: [number, number]) {
  const o = (p: [number, number], q: [number, number], r: [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

interface Blocker {
  obj: THREE.Object3D;
  x: number;
  z: number;
  r: number;
  op: number;
}

interface Playback {
  path: [number, number][];
  events: PuttEvent[];
  outcome: 'holed' | 'stopped' | 'water';
  rest: [number, number];
  t: number;
  fired: number;
  ended: number;
  // The hole's clock when it was putted (the phase sent with it).
  clock0: number;
  // In the air: from one sample to another, and how high at the top.
  flights: { i0: number; i1: number; h: number }[];
}

interface Mover {
  obj: THREE.Object3D;
  a: [number, number];
  b: [number, number];
  off: number;
}

export type PuttView = 'ball' | 'top' | 'hole';

export class PuttWorld {
  root = new THREE.Group();
  sky = THEMES.yard.sky;
  onEvent: (e: PuttWorldEvent) => void = () => {};
  // 'ball' behind the ball, 'top' looking down on it, 'hole' looking around
  // (the whole hole to start; a drag moves it, a pinch zooms: lookPan,
  // lookZoom).
  view: PuttView = 'ball';
  yaw = 0;
  // The flyover's special part, once a hole has one (for its words).
  feature: FlyFeature | null = null;
  private fly: Fly | null = null;
  private lookOff: [number, number] = [0, 0];
  private zoom = 1;

  private hole: PuttHole | null = null;
  private holeGroup = new THREE.Group();
  private hemi = new THREE.HemisphereLight('#ffffff', '#5d8f3e', 1.15);
  private sun = new THREE.DirectionalLight('#fff3d6', 1.5);
  private lamps: THREE.PointLight[] = [];
  private ball: THREE.Mesh;
  private hound = new THREE.Group();
  private putter = new THREE.Group();
  private aimDots: THREE.Mesh[] = [];
  private blades: THREE.Group | null = null;
  private flag: THREE.Object3D | null = null;
  private ducks: THREE.Object3D[] = [];
  // The Party course's moving parts, all on the hole's clock.
  private clock = 0;
  private movers: Mover[] = [];
  private sprays: { obj: THREE.Object3D; duty: number; off: number }[] = [];
  private belts: { stripes: THREE.Object3D[]; r: [number, number, number, number]; a: [number, number] }[] = [];
  private glows: THREE.Object3D[] = [];
  private sponsor: { name: string; color: string | null } | null = null;
  private texs: THREE.Texture[] = [];
  private water: THREE.MeshStandardMaterial[] = [];
  private blockers: Blocker[] = [];
  private walls: [[number, number], [number, number]][] = [];
  private pos: [number, number] = [0, 0];
  private play: Playback | null = null;
  private sinking = 0;
  private splash = 0;
  private swing = 0;
  // A person in place of your hound, when that's the pick (golferPref.ts),
  // and how long since the putt was struck (null at address).
  private person: Golfer | null = null;
  private personKey = 'hound';
  private strokeT: number | null = null;
  private time = 0;
  private camPos = new THREE.Vector3(0, 6, -4);
  private camLook = new THREE.Vector3(0, 0, 4);
  private snap = true;
  private camera: THREE.Camera | null = null;
  private rollYaw = 0;

  constructor(look: HoundLook) {
    this.sun.position.set(-8, 20, -6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 60 });
    this.root.add(this.hemi, this.sun, this.sun.target, this.holeGroup);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(DRAW_R, 18, 12), std('#fbfbf7', 0.35));
    this.ball.castShadow = true;
    this.root.add(this.ball);
    this.buildHound(look);
    const dot = new THREE.CircleGeometry(0.07, 10);
    const dotMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 });
    for (let i = 0; i < 14; i++) {
      const d = new THREE.Mesh(dot, dotMat);
      d.rotation.x = -Math.PI / 2;
      d.visible = false;
      this.aimDots.push(d);
      this.root.add(d);
    }
  }

  // ── Your hound and its putter ──

  private buildHound(look: HoundLook) {
    const fur = std(look.coat, 0.85);
    const dark = std(look.dark, 0.9);
    const light = std(look.light, 0.85);
    const h = this.hound;
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), fur);
    body.scale.set(0.85, 0.85, 1.4);
    body.position.y = 0.95;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), fur);
    head.position.set(0, 1.5, 0.7);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), light);
    snout.scale.set(1, 0.8, 1.3);
    snout.position.set(0, 1.4, 1.0);
    h.add(body, head, snout);
    const earGeo = look.ears === 'perky' ? new THREE.ConeGeometry(0.14, 0.42, 8) : new THREE.BoxGeometry(0.14, look.ears === 'short' ? 0.26 : 0.5, 0.28);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(earGeo, dark);
      if (look.ears === 'perky') e.position.set(s * 0.22, 1.86, 0.66);
      else {
        e.position.set(s * 0.38, 1.45, 0.64);
        e.rotation.z = -s * 0.25;
      }
      h.add(e);
    }
    if (look.neck) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, look.neckKind === 'bandana' ? 0.09 : 0.05, 8, 20), std(look.neck, 0.6));
      ring.position.set(0, 1.25, 0.58);
      ring.rotation.x = 0.4;
      h.add(ring);
    }
    for (const [x, z] of [[-0.24, 0.45], [0.24, 0.45], [-0.24, -0.4], [0.24, -0.4]]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.8, 8), fur);
      l.position.set(x, 0.45, z);
      h.add(l);
    }
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.6, 8), fur);
    tail.position.set(0, 1.25, -0.75);
    tail.rotation.x = -0.7;
    h.add(tail);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 8), std('#c9ccd6', 0.3));
    shaft.position.y = 0.65;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.12), std('#3a3a44', 0.4));
    blade.position.y = 0.05;
    this.putter.add(shaft, blade);
    this.putter.position.set(0.55, 0, 0.35);
    this.putter.rotation.z = 0.25;
    h.add(this.putter);
    // Smaller than on the trail: this is mini golf.
    h.scale.setScalar(0.62);
    shadows(h);
    this.root.add(h);
  }

  // ── A hole ──

  setHole(hole: PuttHole, ball: [number, number]) {
    const T = THEMES[hole.theme] ?? THEMES.yard;
    this.hole = hole;
    this.sky = T.sky;
    this.fly = null;
    this.lookOff = [0, 0];
    this.zoom = 1;
    this.feature = null;
    this.root.remove(this.holeGroup);
    dispose(this.holeGroup);
    this.holeGroup = new THREE.Group();
    this.root.add(this.holeGroup);
    for (const l of this.lamps) this.root.remove(l);
    this.lamps = [];
    this.blockers = [];
    this.blades = null;
    this.ducks = [];
    this.water = [];
    this.movers = [];
    this.sprays = [];
    this.belts = [];
    this.glows = [];
    for (const t of this.texs) t.dispose();
    this.texs = [];
    const g = this.holeGroup;
    const add = <O extends THREE.Object3D>(o: O) => {
      g.add(o);
      return o;
    };

    // The light: day, or the Kennel at night.
    this.hemi.color.set(T.night ? '#8f9bd6' : '#ffffff');
    this.hemi.groundColor.set(T.night ? '#1d2a22' : '#5d8f3e');
    this.hemi.intensity = T.night ? 0.55 : 1.15;
    this.sun.color.set(T.night ? '#b9c6ff' : hole.theme === 'farm' ? '#ffd9a0' : '#fff3d6');
    this.sun.intensity = T.night ? 0.45 : 1.5;

    const xs = hole.outline.map((p) => p[0]);
    const zs = hole.outline.map((p) => p[1]);
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    const cx = (box.x0 + box.x1) / 2;
    const cz = (box.z0 + box.z1) / 2;
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(cx - 8, 20, cz - 12);

    // The ground round the course.
    const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(140, 140), tex(groundTint(), T.ground, 140, 140)));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(cx, -0.02, cz);
    ground.receiveShadow = true;

    // The felt: the outline as a shape, raised on a little plinth; carpet
    // (its UVs are the shape's own meters).
    const shape = new THREE.Shape(hole.outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    const felt = add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: FELT_Y, bevelEnabled: false }), tex(feltTint(), T.felt, 1, 1)));
    felt.rotation.x = -Math.PI / 2;
    felt.receiveShadow = true;

    // Rails: every edge of the outline, then the walls inside it.
    // Wooden rails, the grain the same size whatever a rail's length (boxUV).
    const railMat = tex(woodTint(), T.rail, 1, 1, 0.7);
    const edges: [[number, number], [number, number]][] = hole.outline.map((p, i) => [p, hole.outline[(i + 1) % hole.outline.length]]);
    this.walls = edges.concat(hole.walls);
    for (const [[x0, z0], [x1, z1]] of this.walls) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const w = add(new THREE.Mesh(boxUV(new THREE.BoxGeometry(0.2, 0.32, len + 0.2), woodTint().m), railMat));
      w.position.set((x0 + x1) / 2, FELT_Y + 0.12, (z0 + z1) / 2);
      w.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      w.castShadow = true;
    }

    // Sand or mud, water, slopes (lighter felt with chevrons downhill).
    for (const [x0, z0, x1, z1] of hole.sand) {
      const s = add(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), tex(sandTint(), hole.mud ? '#6b4a2e' : T.sand, x1 - x0, z1 - z0, 1)));
      s.rotation.x = -Math.PI / 2;
      s.position.set((x0 + x1) / 2, FELT_Y + 0.005, (z0 + z1) / 2);
      s.receiveShadow = true;
    }
    for (const [x0, z0, x1, z1] of hole.water) {
      const m = new THREE.MeshStandardMaterial({ color: '#3fa7e0', roughness: 0.15, metalness: 0.1, map: tintTex(waterTint().map, (x1 - x0) / waterTint().m, (z1 - z0) / waterTint().m) });
      this.water.push(m);
      const s = add(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m));
      s.rotation.x = -Math.PI / 2;
      s.position.set((x0 + x1) / 2, FELT_Y + 0.006, (z0 + z1) / 2);
      // A stone edge round the pond.
      const edge = std('#b9b3a6', 0.9);
      for (const [px, pz, w, d] of [
        [(x0 + x1) / 2, z0, x1 - x0 + 0.24, 0.12],
        [(x0 + x1) / 2, z1, x1 - x0 + 0.24, 0.12],
        [x0, (z0 + z1) / 2, 0.12, z1 - z0],
        [x1, (z0 + z1) / 2, 0.12, z1 - z0],
      ]) {
        const e = add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), edge));
        e.position.set(px, FELT_Y + 0.03, pz);
      }
    }
    for (const sl of hole.slopes) {
      const [x0, z0, x1, z1] = sl.r;
      if (sl.belt) {
        this.belt(sl, add);
        continue;
      }
      if (sl.duty < 1) this.spray(sl, add);
      const s = add(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), tex(feltTint(), T.slope, x1 - x0, z1 - z0)));
      s.rotation.x = -Math.PI / 2;
      s.position.set((x0 + x1) / 2, FELT_Y + 0.004, (z0 + z1) / 2);
      s.receiveShadow = true;
      if (sl.duty < 1) continue;
      const dir = Math.atan2(sl.a[0], sl.a[1]);
      const chev = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 });
      for (let i = -1; i <= 1; i++) {
        const c = add(new THREE.Mesh(new THREE.CircleGeometry(0.42, 3), chev));
        c.rotation.x = -Math.PI / 2;
        c.rotation.z = dir - Math.PI / 2;
        c.position.set((x0 + x1) / 2 + Math.sin(dir) * i * 1.1, FELT_Y + 0.008, (z0 + z1) / 2 + Math.cos(dir) * i * 1.1);
      }
    }

    // Tunnels: a dark mouth with a log's rim where the ball goes in, and
    // where it comes out the end of a log pipe lying on the felt, pointing
    // the way it comes out. (A mouth on the felt at both ends read as a
    // second cup: Steve, Dec 2026, hole 2's Doghouse Doors.)
    for (const t of hole.tunnels) {
      const [ix, iz] = t.in;
      const m = add(new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: '#1a120c' })));
      m.rotation.x = -Math.PI / 2;
      m.position.set(ix, FELT_Y + 0.01, iz);
      const rim = add(new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.08, 8, 20), std('#7a5230', 0.9)));
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(ix, FELT_Y + 0.04, iz);
      add(this.tunnelEnd(t.out, t.dir ?? 0));
    }

    // Bumpers: drawn as the hole's props say (snowmen, bones, a pig, a
    // castle), else posts in the theme's colours.
    const kinds = new Set(hole.props.map((p) => p.k));
    hole.bumpers.forEach(([x, z, r, kick], i) => {
      if (kinds.has('pins')) {
        add(shadows(this.pin(x, z, r)));
        return;
      }
      if (kick > 2.05) {
        add(this.kicker(x, z, r));
        return;
      }
      if (kinds.has('snowmen')) {
        const snow = std('#ffffff', 0.9);
        const b = add(new THREE.Group());
        const s1 = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), snow);
        s1.position.y = r * 0.9;
        const s2 = new THREE.Mesh(new THREE.SphereGeometry(r * 0.72, 14, 10), snow);
        s2.position.y = r * 2.1;
        const s3 = new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 12, 10), snow);
        s3.position.y = r * 3.0;
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 6), std('#f08a24', 0.6));
        nose.rotation.x = -Math.PI / 2;
        nose.position.set(0, r * 3.0, -r * 0.55);
        const hat = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.35, r * 0.35, r * 0.5, 12), std('#22222a', 0.6));
        hat.position.y = r * 3.45;
        b.add(s1, s2, s3, nose, hat);
        b.position.set(x, FELT_Y, z);
        shadows(b);
        return;
      }
      if (kinds.has('bones')) {
        const bone = std('#f4efe6', 0.6);
        const k = add(new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), bone));
        k.position.set(x, FELT_Y + r * 0.8, z);
        k.castShadow = true;
        const next = hole.bumpers[i + 1];
        if (i % 2 === 0 && next) {
          const len = Math.hypot(next[0] - x, next[1] - z);
          const shaft = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, len, 10), bone));
          shaft.rotation.z = Math.PI / 2;
          shaft.rotation.y = -Math.atan2(next[1] - z, next[0] - x);
          shaft.position.set((x + next[0]) / 2, FELT_Y + r * 0.8, (z + next[1]) / 2);
          shaft.castShadow = true;
        }
        return;
      }
      const pig = hole.props.find((p) => p.k === 'pig' && p.x === x && p.z === z);
      if (pig) {
        add(shadows(this.pig(x, z, r)));
        return;
      }
      const castle = hole.props.find((p) => p.k === 'castle' && p.x === x && p.z === z);
      if (castle) {
        const c = add(shadows(this.castle(x, z, r)));
        this.blockers.push({ obj: c, x, z, r: r + 0.8, op: 1 });
        return;
      }
      const b = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.45, 20), std(T.bumper, 0.4)));
      b.position.set(x, FELT_Y + 0.22, z);
      b.castShadow = true;
      const top = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.47, 16), std(T.cap, 0.4)));
      top.position.set(x, FELT_Y + 0.23, z);
    });

    // The cup, its flag (in the sponsor's colour on a sponsored Global), and
    // the tee. A bowls hole has no cup: the bowls are where it ends.
    this.flag = null;
    if (!hole.bowls.length) {
      const cup = add(new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), new THREE.MeshBasicMaterial({ color: '#141414' })));
      cup.rotation.x = -Math.PI / 2;
      cup.position.set(hole.cup[0], FELT_Y + 0.012, hole.cup[1]);
      const pole = add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 8), std('#fbfbf7')));
      pole.position.set(hole.cup[0], FELT_Y + 1.1, hole.cup[1]);
      const flagColor = this.sponsor?.color || (T.night ? '#ffd24a' : '#f08a24');
      const flag = add(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.4, 0.6), std(flagColor, 0.6)));
      flag.position.set(hole.cup[0], FELT_Y + 2.0, hole.cup[1] + 0.32);
      this.flag = flag;
    }
    const tee = add(new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), std('#e9eef2', 0.6)));
    tee.rotation.x = -Math.PI / 2;
    tee.position.set(hole.tee[0], FELT_Y + 0.008, hole.tee[1]);

    if (hole.windmill) this.windmill(hole.windmill, add);
    for (const m of hole.movers) this.goalie(m, add);
    for (const j of hole.jumps) this.ramp(j, T, add);
    for (const t of hole.tubes) this.tube(t, add);
    hole.bowls.forEach((b) => this.bowl(b, add));
    for (const p of hole.props) this.prop(p, T, add);
    if (hole.novelty === 'pinball') this.pinballLights(box, add);
    if (this.sponsor) this.sponsorBoard(box, add);
    this.decorate(hole, T, box, add);
    if (T.night) this.light(box, add);

    this.play = null;
    this.sinking = 0;
    this.splash = 0;
    this.yaw = 0;
    this.setBall(ball);
    this.snap = true;
  }

  private windmill(wm: NonNullable<PuttHole['windmill']>, add: <O extends THREE.Object3D>(o: O) => O) {
    const house = add(new THREE.Group());
    const white = std('#f4efe6', 0.8);
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.6, 1.4), white);
      side.position.set(s * 1.05, 0.8, 0.7);
      house.add(side);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.9, 1.4), white);
    lintel.position.set(0, 2.05, 0.7);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0, 1.9, 1.5, 4), std('#c4453a', 0.7));
    roof.position.set(0, 3.25, 0.7);
    roof.rotation.y = Math.PI / 4;
    house.add(lintel, roof);
    const hub = new THREE.Group();
    hub.position.set(0, 2.0, -0.12);
    house.add(hub);
    for (let b = 0; b < 4; b++) {
      const arm = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.85, 0.05), std(b % 2 ? '#7b6ee0' : '#ffd24a', 0.6));
      blade.position.y = -1.05;
      arm.add(blade);
      arm.rotation.z = (b * Math.PI) / 2;
      hub.add(arm);
    }
    house.position.set(wm.x, FELT_Y, wm.z);
    house.rotation.y = wm.rot;
    shadows(house);
    this.blades = hub;
    // The house's middle, behind the gate.
    this.blockers.push({ obj: house, x: wm.x + Math.sin(wm.rot) * 0.7, z: wm.z + Math.cos(wm.rot) * 0.7, r: 2.2, op: 1 });
  }

  // ── The Party course's pieces (0446) ──

  // A sign in the smooth font, its texture freed with the hole.
  private sign(text: string, bg: string, fg: string, w: number) {
    const t = ledTexture(drawSign(text, bg, fg, true));
    this.texs.push(t);
    const img = t.image as { width: number; height: number };
    return new THREE.Mesh(new THREE.PlaneGeometry(w, (w * img.height) / img.width), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  }

  // The goalie: a hound in goal, sliding from a to b and back each turn.
  private goalie(m: PuttHole['movers'][number], add: <O extends THREE.Object3D>(o: O) => O) {
    const g = add(new THREE.Group());
    const jersey = std(this.sponsor?.color || '#e5484d', 0.6);
    const fur = std('#c98a4b', 0.85);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(m.r * 0.8, m.r, 0.7, 18), jersey);
    body.position.y = 0.35;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), fur);
    head.position.y = 0.92;
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), std('#f1d3b0', 0.85));
    snout.position.set(0, 0.88, -0.24);
    g.add(body, head, snout);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.16), std('#7a4a26', 0.9));
      ear.position.set(sx * 0.24, 0.92, 0);
      ear.rotation.z = -sx * 0.3;
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), std('#ffd24a', 0.5));
      glove.position.set(sx * (m.r + 0.12), 0.62, -0.05);
      g.add(ear, glove);
    }
    shadows(g);
    g.position.set(m.a[0], FELT_Y, m.a[1]);
    this.movers.push({ obj: g, a: m.a, b: m.b, off: m.off });
  }

  // The hydrant's spray across a slope: on for part of each turn.
  private spray(sl: PuttHole['slopes'][number], add: <O extends THREE.Object3D>(o: O) => O) {
    const [x0, z0, x1, z1] = sl.r;
    const g = add(new THREE.Group());
    const drop = new THREE.MeshBasicMaterial({ color: '#e3f6ff', transparent: true, opacity: 0.8, depthWrite: false });
    const from = sl.a[0] >= 0 ? x0 : x1;
    const to = sl.a[0] >= 0 ? x1 : x0;
    const geo = new THREE.SphereGeometry(0.13, 8, 6);
    for (let j = 0; j < 3; j++) {
      const z = z0 + ((j + 0.5) / 3) * (z1 - z0);
      for (let i = 0; i <= 12; i++) {
        const k = i / 12;
        const d = new THREE.Mesh(geo, drop);
        g.add(d);
        d.position.set(from + (to - from) * k, FELT_Y + 0.15 + Math.sin(k * Math.PI) * 0.9, z);
        d.scale.set(1.6, 1, 1);
      }
    }
    const dir = Math.atan2(sl.a[0], sl.a[1]);
    const chev = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 });
    for (let i = -1; i <= 1; i++) {
      const c = new THREE.Mesh(new THREE.CircleGeometry(0.42, 3), chev);
      g.add(c);
      c.rotation.x = -Math.PI / 2;
      c.rotation.z = dir - Math.PI / 2;
      c.position.set((x0 + x1) / 2 + Math.sin(dir) * i * 1.1, FELT_Y + 0.008, (z0 + z1) / 2 + Math.cos(dir) * i * 1.1);
    }
    this.sprays.push({ obj: g, duty: sl.duty, off: sl.off });
  }

  // The leash belt: dark rubber with stripes running the way it carries.
  private belt(sl: PuttHole['slopes'][number], add: <O extends THREE.Object3D>(o: O) => O) {
    const [x0, z0, x1, z1] = sl.r;
    const rubber = add(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), std('#2b2f38', 0.9)));
    rubber.rotation.x = -Math.PI / 2;
    rubber.position.set((x0 + x1) / 2, FELT_Y + 0.004, (z0 + z1) / 2);
    rubber.receiveShadow = true;
    const across = Math.abs(sl.a[0]) >= Math.abs(sl.a[1]);
    const stripeMat = new THREE.MeshBasicMaterial({ color: '#e5484d' });
    const stripes: THREE.Object3D[] = [];
    const n = Math.ceil((across ? x1 - x0 : z1 - z0) / 0.6);
    for (let i = 0; i < n; i++) {
      const st = add(new THREE.Mesh(new THREE.PlaneGeometry(across ? 0.12 : x1 - x0, across ? z1 - z0 : 0.12), stripeMat));
      st.rotation.x = -Math.PI / 2;
      stripes.push(st);
    }
    // Rollers at each end.
    const roller = std('#9aa0ab', 0.4);
    for (const e of across ? [x0, x1] : [z0, z1]) {
      const r = add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, across ? z1 - z0 : x1 - x0, 12), roller));
      r.rotation.set(across ? Math.PI / 2 : 0, 0, across ? 0 : Math.PI / 2);
      r.position.set(across ? e : (x0 + x1) / 2, FELT_Y + 0.06, across ? (z0 + z1) / 2 : e);
    }
    this.belts.push({ stripes, r: sl.r, a: sl.a });
  }

  // A ramp up to the jump: rising across its rect, up the course.
  private ramp(j: PuttHole['jumps'][number], T: Theme, add: <O extends THREE.Object3D>(o: O) => O) {
    const [x0, z0, x1, z1] = j.r;
    const len = z1 - z0;
    const rise = 0.32;
    const tilt = Math.atan2(rise, len);
    const r = add(new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.06, Math.hypot(len, rise)), std(T.night ? '#8066e0' : '#f4efe6', 0.6)));
    r.position.set((x0 + x1) / 2, FELT_Y + rise / 2, (z0 + z1) / 2);
    r.rotation.x = -tilt;
    r.castShadow = true;
    for (const sx of [x0, x1]) {
      const side = add(new THREE.Mesh(new THREE.BoxGeometry(0.08, rise, 0.08), std('#e5484d', 0.6)));
      side.position.set(sx, FELT_Y + rise / 2, z1);
    }
    const stripe = add(new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.065, 0.12), std('#e5484d', 0.6)));
    stripe.position.set((x0 + x1) / 2, FELT_Y + rise, z1 - 0.06);
  }

  // The bone tube: a tube out through the rail, glowing round its mouth.
  private tube(t: PuttHole['tubes'][number], add: <O extends THREE.Object3D>(o: O) => O) {
    const [x, z] = t.at;
    const xs = this.hole?.outline.map((p) => p[0]) ?? [x];
    const out = x >= 0 ? Math.max(...xs) : Math.min(...xs);
    const s = Math.sign(out - x) || 1;
    const bone = std('#f4efe6', 0.6);
    const len = Math.abs(out - x) + 0.9;
    const shaft = add(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, len, 18, 1, true), bone));
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(x + (s * len) / 2, FELT_Y + 0.34, z);
    for (const dz of [-0.32, 0.32]) {
      const knob = add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), bone));
      knob.position.set(x + s * len, FELT_Y + 0.34, z + dz);
    }
    const mouth = add(new THREE.Mesh(new THREE.CircleGeometry(0.33, 20), new THREE.MeshBasicMaterial({ color: '#141414' })));
    mouth.rotation.x = -Math.PI / 2;
    mouth.position.set(x, FELT_Y + 0.012, z);
    const glow = add(new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 8, 24), new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0.9 })));
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(x, FELT_Y + 0.03, z);
    shadows(shaft);
    this.glows.push(glow);
  }

  // A dog bowl the ball can stop in; its sign says what it scores.
  private bowl(b: PuttHole['bowls'][number], add: <O extends THREE.Object3D>(o: O) => O) {
    const rim = ['#ffd24a', '#c9ccd6', '#c98a4b'][Math.min(2, b.add)];
    const ring = add(new THREE.Mesh(new THREE.TorusGeometry(b.r, 0.07, 10, 28), std(rim, 0.3)));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(b.x, FELT_Y + 0.07, b.z);
    ring.castShadow = true;
    const inside = add(new THREE.Mesh(new THREE.CircleGeometry(b.r - 0.04, 24), std('#3fa7e0', 0.15)));
    inside.rotation.x = -Math.PI / 2;
    inside.position.set(b.x, FELT_Y + 0.02, b.z);
    const sg = add(this.sign(String(1 + b.add), rim, '#14181f', 0.42));
    sg.position.set(b.x, FELT_Y + 0.38, b.z + b.r + 0.12);
    sg.rotation.y = Math.PI;
  }

  // A bowling pin.
  private pin(x: number, z: number, r: number) {
    const pts = [
      [0, 0], [r * 0.9, 0.02], [r * 1.25, 0.22], [r * 1.05, 0.42], [r * 0.55, 0.56], [r * 0.62, 0.7], [r * 0.55, 0.8], [0, 0.84],
    ].map(([a, b]) => new THREE.Vector2(a, b));
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), std('#fbfbf7', 0.35));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.05, 14), std('#e5484d', 0.4));
    band.position.y = 0.6;
    g.add(body, band);
    g.position.set(x, FELT_Y, z);
    return g;
  }

  // A pinball kicker: a lit pop bumper.
  private kicker(x: number, z: number, r: number) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.1, 0.3, 20), std('#22222a', 0.5));
    base.position.y = 0.15;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.85, 0.12, 20), new THREE.MeshBasicMaterial({ color: '#ff5d93' }));
    cap.position.y = 0.36;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, 0.04, 8, 24), new THREE.MeshBasicMaterial({ color: '#ffd24a' }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.32;
    g.add(base, cap, ring);
    shadows(base);
    g.position.set(x, FELT_Y, z);
    this.glows.push(cap);
    return g;
  }

  // Pinball Alley: bulbs along the rails that chase.
  private pinballLights(box: { x0: number; x1: number; z0: number; z1: number }, add: <O extends THREE.Object3D>(o: O) => O) {
    const geo = new THREE.SphereGeometry(0.07, 8, 6);
    const colors = ['#ff5d93', '#ffd24a', '#5be3ff'];
    for (const x of [box.x0, box.x1]) {
      for (let z = box.z0 + 1, i = 0; z < box.z1; z += 0.8, i++) {
        const b = add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colors[i % 3] })));
        b.position.set(x, FELT_Y + 0.3, z);
        b.userData.i = i;
        this.glows.push(b);
      }
    }
  }

  // A Global's sponsor: a board past the far rail.
  private sponsorBoard(box: { x0: number; x1: number; z0: number; z1: number }, add: <O extends THREE.Object3D>(o: O) => O) {
    if (!this.sponsor) return;
    const bg = this.sponsor.color || '#161826';
    const w = Math.min(5, Math.max(3, box.x1 - box.x0));
    const board = add(this.sign(this.sponsor.name.toUpperCase(), bg, '#ffffff', w));
    const h = (board.geometry as THREE.PlaneGeometry).parameters.height;
    board.position.set((box.x0 + box.x1) / 2, 0.5 + h / 2, box.z1 + 1.4);
    board.rotation.y = Math.PI;
    const post = std('#3a3a44', 0.6);
    for (const s of [-1, 1]) {
      const p = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5 + h, 8), post));
      p.position.set((box.x0 + box.x1) / 2 + (s * w) / 2, (0.5 + h) / 2, box.z1 + 1.45);
    }
  }

  // Set before setHole: the sponsor on every hole of a sponsored Global.
  setSponsor(sp: { name: string; color: string | null } | null) {
    this.sponsor = sp && sp.name ? { name: sp.name, color: sp.color } : null;
  }

  private pig(x: number, z: number, r: number) {
    const pink = std('#f4a7b9', 0.8);
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), pink);
    body.scale.set(1, 0.8, 1.25);
    body.position.y = r * 0.8;
    const head = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 14, 10), pink);
    head.position.set(0, r * 1.05, -r * 1.05);
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.22, 0.1, 12), std('#e98aa2', 0.7));
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, r * 1.0, -r * 1.55);
    g.add(body, head, snout);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 4), pink);
      ear.position.set(s * r * 0.3, r * 1.5, -r * 1.0);
      g.add(ear);
    }
    g.position.set(x, FELT_Y, z);
    return g;
  }

  private castle(x: number, z: number, r: number) {
    const sand = std('#e9cf8f', 0.95);
    const g = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, 1.2, 18), sand);
    tower.position.y = 0.6;
    g.add(tower);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.22), sand);
      c.position.set(Math.cos(a) * r * 0.85, 1.3, Math.sin(a) * r * 0.85);
      g.add(c);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), std('#ffffff'));
    pole.position.y = 1.6;
    const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 0.32), std('#e5484d', 0.6));
    pennant.position.set(0, 1.9, 0.16);
    g.add(pole, pennant);
    g.position.set(x, FELT_Y, z);
    return g;
  }

  // The props that say what each hole is (drawing only: the server has the
  // walls they stand on).
  private prop(p: PuttHole['props'][number], T: Theme, add: <O extends THREE.Object3D>(o: O) => O) {
    const x = p.x ?? 0;
    const z = p.z ?? 0;
    const g = new THREE.Group();
    g.position.set(x, FELT_Y, z);
    g.rotation.y = p.rot ?? 0;
    let block = 0;
    switch (p.k) {
      case 'doghouse':
      case 'kennel': {
        // A doghouse to putt through (the Kennel's is bigger, across the course).
        const big = p.k === 'kennel';
        const wood = std(big ? '#8a5a32' : '#d08a3c', 0.8);
        const depth = big ? 1.4 : 1.2;
        const half = big ? 2.6 : 1.85;
        const gap = big ? 0.5 : 0.6;
        for (const s of [-1, 1]) {
          const w = new THREE.Mesh(new THREE.BoxGeometry(half - gap, 1.3, depth), wood);
          w.position.set((s * (half + gap)) / 2, 0.65, 0);
          g.add(w);
        }
        const top = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 0.5, depth + 0.1), wood);
        top.position.y = 1.55;
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0, half * 1.15, 1.2, 4), std(big ? '#e0b04a' : '#7b6ee0', 0.6));
        roof.position.y = 2.35;
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1, 1, (depth + 0.4) / (half * 1.6));
        g.add(top, roof);
        if (big) {
          // A lit window each side of the door.
          for (const s of [-1, 1]) {
            const win = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.4), new THREE.MeshBasicMaterial({ color: '#ffd98a' }));
            win.position.set(s * 1.6, 0.85, -depth / 2 - 0.01);
            win.rotation.y = Math.PI;
            g.add(win);
          }
        }
        block = big ? 3.0 : 2.4;
        break;
      }
      case 'igloo': {
        const ice = std('#f4f9ff', 0.6);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1.9, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), ice);
        dome.scale.set(1, 0.85, 0.55);
        const door = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.4, 16, 1, true, 0, Math.PI), ice);
        door.rotation.z = Math.PI / 2;
        door.rotation.y = Math.PI / 2;
        door.position.set(0, 0, -1.0);
        g.add(dome, door);
        block = 2.2;
        break;
      }
      case 'log': {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 3.0, 14, 1, true), std('#7a5230', 0.9));
        log.rotation.z = Math.PI / 2;
        log.position.y = 0.2;
        g.add(log);
        break;
      }
      case 'sprinkler': {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.5, 10), std('#8a8f99', 0.4));
        base.position.y = 0.5;
        const spray = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.0, 16, 1, true), new THREE.MeshStandardMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
        spray.position.y = 1.2;
        spray.rotation.x = Math.PI;
        g.add(base, spray);
        break;
      }
      case 'duck': {
        const yellow = std('#ffd24a', 0.6);
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), yellow);
        body.scale.set(1, 0.75, 1.3);
        body.position.y = 0.12;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), yellow);
        head.position.set(0, 0.36, 0.26);
        const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 6), std('#f08a24', 0.6));
        beak.rotation.x = Math.PI / 2;
        beak.position.set(0, 0.34, 0.44);
        g.add(body, head, beak);
        this.ducks.push(g);
        break;
      }
      case 'umbrella': {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), std('#ffffff'));
        pole.position.y = 1.1;
        const top = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.5, 8), std('#e5484d', 0.7));
        top.position.y = 2.3;
        const towel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 1.7), std('#7b6ee0', 0.9));
        towel.position.set(0.9, 0.01, 0);
        g.add(pole, top, towel);
        break;
      }
      case 'lighthouse': {
        for (let i = 0; i < 5; i++) {
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.75 - i * 0.07, 0.8 - i * 0.07, 1.1, 16), std(i % 2 ? '#ffffff' : '#e5484d', 0.6));
          band.position.y = 0.55 + i * 1.1;
          g.add(band);
        }
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.6, 12), new THREE.MeshBasicMaterial({ color: '#fff1a8' }));
        lamp.position.y = 5.9;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.6, 12), std('#2b2b33', 0.5));
        cap.position.y = 6.5;
        g.add(lamp, cap);
        break;
      }
      case 'skis': {
        for (const s of [-1, 1]) {
          const ski = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 2.0), std(s < 0 ? '#e5484d' : '#3b74c4', 0.5));
          ski.position.set(s * 0.12, 0.9, 0);
          ski.rotation.x = 1.2;
          g.add(ski);
        }
        break;
      }
      case 'hay': {
        // Bales along the inside of the loop.
        const hay = std('#e9c46a', 1);
        for (let i = 0; i < 4; i++) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 1.0), hay);
          b.position.set(0, 0.35 + (i % 2) * 0.7, -3 + i * 2);
          b.rotation.y = (i % 2) * 0.15;
          g.add(b);
        }
        break;
      }
      case 'tree': {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.32, 2.4, 8), std('#6b4a2e'));
        trunk.position.y = 1.2;
        const crown = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10), std(T.night ? '#2f5a3a' : '#3fa055'));
        crown.position.y = 3.0;
        // A squirrel on a branch.
        const sq = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), std('#b5652f'));
        sq.position.set(0.9, 2.2, -0.6);
        g.add(trunk, crown, sq);
        break;
      }
      case 'door': {
        // A doghouse front on the wall, its door the way through.
        const wood = std('#c0874f', 0.8);
        const front = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.3), wood);
        front.position.set(0, 0.55, -0.15);
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0, 1.15, 0.6, 4, 1), std('#c4453a', 0.7));
        roof.scale.set(1, 1, 0.3);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(0, 1.4, -0.15);
        const hole = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#1a120c' }));
        hole.position.set(0, 0.02, -0.31);
        hole.rotation.y = Math.PI;
        const below = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.02), new THREE.MeshBasicMaterial({ color: '#1a120c' }));
        below.position.set(0, 0.01, -0.31);
        below.rotation.y = Math.PI;
        g.add(front, roof, hole, below);
        block = 1;
        break;
      }
      case 'net': {
        const white = std('#fbfbf7', 0.5);
        for (const sx of [-0.9, 0.9]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8), white);
          post.position.set(sx, 0.45, 0);
          g.add(post);
        }
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.84, 8), white);
        bar.rotation.z = Math.PI / 2;
        bar.position.y = 0.9;
        const net = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
        net.position.set(0, 0.45, 0.2);
        g.add(bar, net);
        break;
      }
      case 'hydrant': {
        const red = std('#e5484d', 0.5);
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.8, 14), red);
        body.position.y = 0.4;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), red);
        cap.position.y = 0.8;
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 10), std('#d9d9d9', 0.4));
        nozzle.rotation.z = Math.PI / 2;
        nozzle.position.set(0.25, 0.5, 0);
        g.add(body, cap, nozzle);
        break;
      }
      case 'ball_toy': {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 12), std('#e5484d', 0.4));
        b.position.y = 0.4;
        g.add(b);
        break;
      }
      default:
        return;
    }
    add(shadows(g));
    if (block) this.blockers.push({ obj: g, x, z, r: block, op: 1 });
  }

  // The theme's things round the course: trees, palms, pines, bales, lamps.
  private decorate(hole: PuttHole, T: Theme, box: { x0: number; x1: number; z0: number; z1: number }, add: <O extends THREE.Object3D>(o: O) => O) {
    const r = rand(hole.n * 977 + 13);
    const n = 16;
    for (let i = 0; i < n; i++) {
      const side = i % 4;
      const k = r();
      const out = 2.5 + r() * 5;
      const x = side === 0 ? box.x0 - out : side === 1 ? box.x1 + out : box.x0 - 2 + k * (box.x1 - box.x0 + 4);
      const z = side === 2 ? box.z1 + out : side === 3 ? box.z0 - out - 2 : box.z0 + k * (box.z1 - box.z0);
      // Keep the near end clear for the camera.
      if (side === 3 && r() < 0.6) continue;
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = r() * 6;
      const s = 0.8 + r() * 0.5;
      g.scale.setScalar(s);
      switch (T.decor) {
        case 'palm': {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 2.8, 8), std('#a0784a'));
          trunk.position.y = 1.4;
          trunk.rotation.z = 0.12;
          g.add(trunk);
          for (let j = 0; j < 5; j++) {
            const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 6), std('#3fa055'));
            leaf.scale.set(1.4, 0.15, 0.4);
            leaf.position.set(Math.cos(j * 1.25) * 0.7 + 0.2, 2.8, Math.sin(j * 1.25) * 0.7);
            leaf.rotation.y = -j * 1.25;
            g.add(leaf);
          }
          break;
        }
        case 'pine': {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.8, 8), std('#6b4a2e'));
          trunk.position.y = 0.4;
          g.add(trunk);
          for (let j = 0; j < 3; j++) {
            const c = new THREE.Mesh(new THREE.ConeGeometry(1.1 - j * 0.28, 1.2, 10), std(j === 2 ? '#ffffff' : '#2f6b4a', 0.9));
            c.position.y = 1.1 + j * 0.7;
            g.add(c);
          }
          break;
        }
        case 'hay': {
          if (i % 3 === 0) {
            const post = std('#8a5a32');
            for (const px of [-1, 1]) {
              const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 0.12), post);
              p.position.set(px, 0.5, 0);
              g.add(p);
            }
            const rail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.08), post);
            rail.position.y = 0.75;
            g.add(rail);
          } else {
            const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.0, 14), std('#e9c46a', 1));
            bale.rotation.z = Math.PI / 2;
            bale.position.y = 0.6;
            g.add(bale);
          }
          break;
        }
        case 'lamp': {
          if (i % 2 === 0) {
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.6, 8), std('#2b2b33', 0.5));
            pole.position.y = 1.3;
            const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffd98a' }));
            bulb.position.y = 2.7;
            g.add(pole, bulb);
          } else {
            // A kennel with a lit door.
            const k = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 1.0), std('#8a5a32'));
            k.position.y = 0.45;
            const roof = new THREE.Mesh(new THREE.CylinderGeometry(0, 0.95, 0.6, 4), std('#6a4fd0'));
            roof.position.y = 1.2;
            roof.rotation.y = Math.PI / 4;
            const door = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.5), new THREE.MeshBasicMaterial({ color: '#ffd98a' }));
            door.position.set(0, 0.3, 0.51);
            g.add(k, roof, door);
          }
          break;
        }
        default: {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 1.6, 8), std('#7a5230'));
          trunk.position.y = 0.8;
          const crown = new THREE.Mesh(new THREE.SphereGeometry(1.0, 12, 10), std(i % 3 ? '#3fa055' : '#56b464'));
          crown.position.y = 2.1;
          g.add(trunk, crown);
          if (i % 4 === 1) {
            const flower = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), std(['#e5484d', '#ffd24a', '#7b6ee0'][i % 3]));
            flower.position.set(1.0, 0.18, 0.4);
            g.add(flower);
          }
        }
      }
      add(shadows(g));
    }
  }

  // At night, lamps light the course.
  private light(box: { x0: number; x1: number; z0: number; z1: number }, add: <O extends THREE.Object3D>(o: O) => O) {
    const spots: [number, number][] = [
      [box.x0 - 1.5, box.z0 + (box.z1 - box.z0) * 0.25],
      [box.x1 + 1.5, box.z0 + (box.z1 - box.z0) * 0.5],
      [box.x0 - 1.5, box.z0 + (box.z1 - box.z0) * 0.8],
    ];
    for (const [x, z] of spots) {
      const pole = add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3, 8), std('#2b2b33', 0.5)));
      pole.position.set(x, 1.5, z);
      const bulb = add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff1c2' })));
      bulb.position.set(x, 3.1, z);
      const l = new THREE.PointLight('#ffe2a8', 18, 16, 1.6);
      l.position.set(x, 3.0, z);
      this.lamps.push(l);
      this.root.add(l);
    }
  }

  // ── The ball ──

  setBall(p: [number, number]) {
    this.pos = [p[0], p[1]];
    this.strokeT = null;
    this.ball.visible = true;
    this.ball.position.set(p[0], FELT_Y + DRAW_R, p[1]);
    this.placeHound();
  }

  ballAt(): [number, number] {
    return [this.pos[0], this.pos[1]];
  }

  isPlaying() {
    return this.play != null || this.sinking > 0 || this.splash > 0;
  }

  // Where the hole's clock is, 0-1 of the windmill's turn: sent with the
  // putt (the blades, the goalie and the hydrant all run on it).
  phase() {
    return frac(this.clock / CYCLE);
  }

  // A tunnel's way out: the end of a hollow log, open toward dir (radians,
  // atan2(x, z) like every angle here), the ball's spot at its mouth.
  private tunnelEnd([x, z]: [number, number], dir: number) {
    const g = new THREE.Group();
    const len = 0.8;
    const r = 0.36;
    const log = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 18, 1, true, Math.PI / 2, Math.PI), std('#7a5230', 0.9));
    log.material.side = THREE.DoubleSide;
    log.rotation.x = Math.PI / 2;
    log.position.z = -len / 2;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(r, 0.06, 8, 18, Math.PI), std('#5b3b20', 0.9));
    const back = new THREE.Mesh(new THREE.CircleGeometry(r, 18, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#1a120c' }));
    back.position.z = -len + 0.02;
    g.add(log, lip, back);
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    g.position.set(x, FELT_Y, z);
    g.rotation.y = dir;
    return g;
  }

  // Can the ball see this spot, with no rail in the way?
  private sees(to: [number, number]) {
    for (const [a, b] of this.walls) if (crosses(this.pos, to, a, b)) return false;
    return true;
  }

  // Where the ball should go next: the cup if the ball can see it, else the
  // furthest corner on the way that it can.
  aimPoint(): [number, number] {
    const h = this.hole;
    if (!h) return [0, 1];
    if (this.sees(h.cup)) return h.cup;
    for (let i = h.path.length - 1; i >= 0; i--) if (this.sees(h.path[i])) return h.path[i];
    return h.path[0] ?? h.cup;
  }

  private viewYaw() {
    const [ax, az] = this.aimPoint();
    return Math.atan2(ax - this.pos[0], az - this.pos[1]) + this.yaw;
  }

  // Your hound beside the ball, on the screen's left of it, facing it.
  private placeHound() {
    const yaw = this.view !== 'hole' ? this.viewYaw() : this.hole ? Math.atan2(this.aimPoint()[0] - this.pos[0], this.aimPoint()[1] - this.pos[1]) : 0;
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);
    this.hound.position.set(this.pos[0] + lx * 0.65, FELT_Y, this.pos[1] + lz * 0.65);
    this.hound.rotation.y = Math.atan2(-lx, -lz);
    this.hound.visible = !this.person;
    if (this.person) {
      // A person, 1.8 tall, at the putter's reach.
      const r = this.person.reach() * 1.8;
      this.person.g.position.set(this.pos[0] + lx * r, FELT_Y, this.pos[1] + lz * r);
      this.person.g.rotation.y = this.hound.rotation.y;
      this.person.g.visible = true;
    }
  }

  // Who putts: your hound, or a person.
  setGolfer(p: GolferPref) {
    const key = p.kind === 'hound' ? 'hound' : `${p.kind}:${p.tone}`;
    if (key === this.personKey) return;
    this.personKey = key;
    if (this.person) {
      this.root.remove(this.person.g);
      freeTree(this.person.g);
      this.person = null;
    }
    if (p.kind !== 'hound') {
      this.person = makeGolfer(p.tone, p.kind);
      this.person.setClub('putter');
      this.person.g.scale.setScalar(1.8);
      this.root.add(this.person.g);
    }
    if (!this.isPlaying()) this.placeHound();
  }

  turn(d: number) {
    this.yaw += d;
    if (this.view === 'hole') this.view = 'ball';
    if (!this.isPlaying()) this.placeHound();
  }

  setView(v: PuttView) {
    if (v === 'ball' && this.view === 'hole') this.yaw = 0;
    if (v === 'hole') {
      this.lookOff = [0, 0];
      this.zoom = 1;
    }
    this.view = v;
    if (!this.isPlaying()) this.placeHound();
  }

  // The dotted line while you drag: the way the ball will go and how hard.
  aim(angle: number | null, k = 0) {
    for (let i = 0; i < this.aimDots.length; i++) {
      const d = this.aimDots[i];
      if (angle == null) {
        d.visible = false;
        continue;
      }
      const at = 0.35 + (i / (this.aimDots.length - 1)) * (0.6 + 6.5 * k);
      d.visible = true;
      d.position.set(this.pos[0] + Math.sin(angle) * at, FELT_Y + 0.02, this.pos[1] + Math.cos(angle) * at);
      d.scale.setScalar(1 - i * 0.035);
    }
  }

  // Play back the server's roll. rest is where the ball ends up (back
  // where it was hit from after water).
  // phase is the one sent with the putt, so the goalie and the hydrant play
  // back as the server rolled it.
  playPutt(path: [number, number][], events: PuttEvent[], outcome: 'holed' | 'stopped' | 'water', rest: [number, number], phase?: number) {
    this.aim(null);
    this.swing = 0.25;
    this.strokeT = 0;
    this.rollYaw = this.view !== 'hole' ? this.viewYaw() : this.rollYaw;
    // In the air from a jump to its landing, as high as that long a flight goes.
    const flights: Playback['flights'] = [];
    for (let i = 0; i < events.length; i++) {
      if (events[i].k !== 'jump') continue;
      const land = events.slice(i + 1).find((e) => e.k === 'land');
      const i1 = land ? land.i : path.length - 1;
      const T = (i1 - events[i].i) / SAMPLE_HZ;
      flights.push({ i0: events[i].i, i1, h: Math.min(2.5, (9.8 * T * T) / 8) });
    }
    const clock0 = phase == null ? this.clock : phase * CYCLE;
    this.play = { path: path.length ? path : [this.pos], events, outcome, rest, t: -0.15, fired: 0, ended: 0, clock0, flights };
  }


  // ── The flyover ──

  // A new hole's flyover (Steve, Dec 2026: "when a new hole starts up, we
  // need to be a fly over of sorts"): from high behind the whole hole, down
  // past its special part, over the cup, and back to where you putt from.
  // 3.5 s, or 2.4 with nothing special; a tap skips it (skipFly).
  flyover(): number {
    const h = this.hole;
    if (!h || this.play) return 0;
    const xs = h.outline.map((p) => p[0]);
    const zs = h.outline.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const z0 = Math.min(...zs);
    const z1 = Math.max(...zs);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const span = Math.max(z1 - z0, (x1 - x0) * 1.3);
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const keys: Fly['keys'] = [{ t: 0, pos: V(cx, span * 0.75 + 4, z0 - span * 0.35), look: V(cx, 0, cz), at: 'start' }];
    let t = 0;
    const f = this.featureAt();
    this.feature = f?.k ?? null;
    const [ux, uz] = h.cup;
    if (f && Math.hypot(f.x - ux, f.z - uz) > 2.5) {
      const p = V(cx + (f.x - cx) * 0.7, 4.4, f.z - 3.8);
      const l = V(f.x, 0, f.z + 0.3);
      keys.push({ t: (t += 1.0), pos: p, look: l, at: 'feature' }, { t: (t += 0.5), pos: p.clone().add(V(0, -0.3, 0.5)), look: l, at: null });
    }
    const cp = V(cx + (ux - cx) * 0.8, 5, uz - 5);
    const cl = V(ux, 0, uz - 0.3);
    keys.push({ t: (t += f ? 0.7 : 1.1), pos: cp, look: cl, at: f && Math.hypot(f.x - ux, f.z - uz) <= 2.5 ? 'feature' : 'cup' });
    keys.push({ t: (t += 0.3), pos: cp.clone().add(V(0, -0.3, 0.4)), look: cl, at: null });
    const end = this.cameraTarget();
    keys.push({ t: (t += 1.0), pos: end.pos, look: end.look, at: null });
    this.fly = { t: 0, keys, fired: 0 };
    return t;
  }

  isFlying() {
    return !!this.fly;
  }

  // Skipped: the camera eases back to the ball from wherever it is.
  skipFly() {
    if (!this.fly) return;
    this.fly = null;
    this.onEvent({ type: 'fly', at: 'end' });
  }

  // The hole's special part: its novelty, else a windmill, tunnels or water.
  private featureAt(): { k: FlyFeature; x: number; z: number } | null {
    const h = this.hole;
    if (!h) return null;
    const mid = (r: [number, number, number, number]) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2] as const;
    const mean = (pts: [number, number][]) => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] as const;
    const n = h.novelty;
    let at: readonly [number, number] | null = null;
    if (n === 'tube' && h.tubes[0]) at = h.tubes[0].at;
    else if (n === 'bowls' && h.bowls.length) at = mean(h.bowls.map((b) => [b.x, b.z]));
    else if (n === 'jump' && h.jumps[0]) at = mid(h.jumps[0].r);
    else if (n === 'goalie' && h.movers[0]) at = mean([h.movers[0].a, h.movers[0].b]);
    else if (n === 'doors' && h.tunnels.length) at = mean(h.tunnels.map((x) => x.in));
    else if (n === 'hydrant') {
      const sl = h.slopes.find((x) => x.duty < 1);
      if (sl) at = mid(sl.r);
    } else if (n === 'belt') {
      const sl = h.slopes.find((x) => x.belt);
      if (sl) at = mid(sl.r);
    } else if ((n === 'pins' || n === 'pinball') && h.bumpers.length) at = mean(h.bumpers.map((b) => [b[0], b[1]]));
    if (n && at) return { k: n, x: at[0], z: at[1] };
    if (h.windmill) return { k: 'windmill', x: h.windmill.x, z: h.windmill.z };
    if (h.tunnels[0]) return { k: 'tunnel', x: h.tunnels[0].in[0], z: h.tunnels[0].in[1] };
    if (h.water[0]) {
      const [x, z] = mid(h.water[0]);
      return { k: 'water', x, z };
    }
    return null;
  }

  private flyAt(dt: number): { pos: THREE.Vector3; look: THREE.Vector3 } | null {
    const f = this.fly;
    if (!f) return null;
    f.t += dt;
    const K = f.keys;
    while (f.fired < K.length && K[f.fired].t <= f.t) {
      const at = K[f.fired].at;
      if (at) this.onEvent({ type: 'fly', at });
      f.fired++;
    }
    const last = K[K.length - 1];
    if (f.t >= last.t) {
      this.fly = null;
      this.onEvent({ type: 'fly', at: 'end' });
      return { pos: last.pos, look: last.look };
    }
    let i = 0;
    while (i < K.length - 2 && f.t > K[i + 1].t) i++;
    const u = Math.min(1, Math.max(0, (f.t - K[i].t) / (K[i + 1].t - K[i].t || 1)));
    const e = u * u * (3 - 2 * u);
    const g = (j: number) => K[Math.max(0, Math.min(K.length - 1, j))];
    return {
      pos: catmull(g(i - 1).pos, g(i).pos, g(i + 1).pos, g(i + 2).pos, e),
      look: catmull(g(i - 1).look, g(i).look, g(i + 1).look, g(i + 2).look, e),
    };
  }

  // ── Looking around ──

  // A drag of dx, dy points on a view h points tall: the course follows the
  // finger.
  lookPan(dx: number, dy: number, h: number) {
    const hole = this.hole;
    if (!hole || this.view !== 'hole') return;
    const xs = hole.outline.map((p) => p[0]);
    const zs = hole.outline.map((p) => p[1]);
    const span = Math.max(Math.max(...zs) - Math.min(...zs), Math.max(...xs) - Math.min(...xs));
    const m = ((span * 1.1 + 3) * this.zoom) / Math.max(200, h);
    const half = span / 2 + 2;
    // On the screen +x is to the left, so a drag right moves the view to +x.
    this.lookOff = [Math.max(-half, Math.min(half, this.lookOff[0] + dx * m)), Math.max(-half, Math.min(half, this.lookOff[1] + dy * m * 1.4))];
  }

  // A pinch: over 1 is fingers apart, closer in.
  lookZoom(scale: number) {
    if (this.view !== 'hole' || !(scale > 0)) return;
    this.zoom = Math.max(0.3, Math.min(1.25, this.zoom / scale));
  }

  // ── The screen to the course and back ──

  toGround(nx: number, ny: number): [number, number] | null {
    const cam = this.camera;
    if (!cam) return null;
    const v = new THREE.Vector3(nx, ny, 0.5).unproject(cam);
    const dir = v.sub(cam.position).normalize();
    if (dir.y > -0.01) return null;
    const t = (FELT_Y - cam.position.y) / dir.y;
    return [cam.position.x + dir.x * t, cam.position.z + dir.z * t];
  }

  toScreen(x: number, z: number): [number, number] | null {
    if (!this.camera) return null;
    const v = new THREE.Vector3(x, FELT_Y + DRAW_R, z).project(this.camera);
    return [v.x, v.y];
  }

  // ── Each frame ──

  private cameraTarget(): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const h = this.hole;
    if (h && this.view === 'hole') {
      const xs = h.outline.map((p) => p[0]);
      const zs = h.outline.map((p) => p[1]);
      const x0 = Math.min(...xs);
      const x1 = Math.max(...xs);
      const z0 = Math.min(...zs);
      const z1 = Math.max(...zs);
      // Framed by its length, or its width on a narrow screen.
      const aspect = (this.camera as THREE.PerspectiveCamera | null)?.aspect || 0.75;
      const span = Math.max(z1 - z0, ((x1 - x0) / Math.max(0.45, aspect)) * 0.85);
      // Looking around: moved by a drag (lookOff) and closer by a pinch.
      const cx = (x0 + x1) / 2 + this.lookOff[0];
      const cz = (z0 + z1) / 2 + this.lookOff[1];
      const sp = span * this.zoom;
      return { pos: new THREE.Vector3(cx, sp * 1.05 + 3 * this.zoom, cz - sp * 0.8), look: new THREE.Vector3(cx, 0, cz + sp * 0.05) };
    }
    const yaw = this.play ? this.rollYaw : this.viewYaw();
    const sx = Math.sin(yaw);
    const sz = Math.cos(yaw);
    const [bx, bz] = this.play ? [this.ball.position.x, this.ball.position.z] : this.pos;
    // Above: high over the ball, looking nearly straight down on it, so
    // nothing on the course can stand between (Steve, Dec 2026: the ball
    // under the Doghouse's roof on hole 2).
    // It looks up the hole from just behind, so what's ahead shows too
    // (Steve, Dec 2026: on the Bone Tube, Above showed only blank felt).
    if (this.view === 'top') return { pos: new THREE.Vector3(bx - sx * 2.4, 12.5, bz - sz * 2.4), look: new THREE.Vector3(bx + sx * 4.2, 0, bz + sz * 4.2) };
    return { pos: new THREE.Vector3(bx - sx * 4.4, 6.4, bz - sz * 4.4), look: new THREE.Vector3(bx + sx * 3.5, 0, bz + sz * 3.5) };
  }

  step(dt: number, camera: THREE.Camera) {
    this.camera = camera;
    this.time += dt;
    // The hole's clock: on by itself, or the putt's own while it plays back.
    this.clock = this.play && this.play.t >= 0 ? this.play.clock0 + this.play.t : this.clock + dt;
    if (this.blades) this.blades.rotation.z = this.clock * 1.6;
    const turn = this.clock / CYCLE;
    for (const m of this.movers) {
      const f = (1 - Math.cos(2 * Math.PI * (turn + m.off))) / 2;
      m.obj.position.set(m.a[0] + (m.b[0] - m.a[0]) * f, FELT_Y, m.a[1] + (m.b[1] - m.a[1]) * f);
    }
    for (const sp of this.sprays) sp.obj.visible = frac(turn + sp.off) < sp.duty;
    for (const b of this.belts) {
      const [x0, z0, x1, z1] = b.r;
      const across = Math.abs(b.a[0]) >= Math.abs(b.a[1]);
      const lo = across ? x0 : z0;
      const span = across ? x1 - x0 : z1 - z0;
      const go = Math.sign(across ? b.a[0] : b.a[1]) * this.time * 0.8;
      b.stripes.forEach((st, i) => {
        const at = lo + ((((i * 0.6 + go) % span) + span) % span);
        st.position.set(across ? at : (x0 + x1) / 2, FELT_Y + 0.006, across ? (z0 + z1) / 2 : at);
      });
    }
    for (const gl of this.glows) {
      const i = gl.userData.i as number | undefined;
      gl.visible = i == null ? true : Math.floor(this.time * 6 - i) % 3 !== 0;
      if (i == null) gl.scale.setScalar(1 + Math.sin(this.time * 4) * 0.06);
    }
    if (this.flag) this.flag.rotation.y = Math.sin(this.time * 3) * 0.25;
    for (const [i, d] of this.ducks.entries()) d.position.y = FELT_Y + Math.sin(this.time * 2 + i) * 0.03;
    for (const m of this.water) {
      m.color.setHSL(0.56, 0.7, 0.55 + Math.sin(this.time * 1.5) * 0.03);
      // The ripples drift.
      if (m.map) m.map.offset.set(this.time * 0.03, this.time * 0.05);
    }
    if (this.person) {
      // The stroke: back and through as the ball leaves, then held.
      if (this.strokeT != null) this.strokeT += dt;
      const t = this.strokeT;
      this.person.pose(t == null ? null : t < 0.15 ? (0.58 * t) / 0.15 : Math.min(1, 0.58 + (0.42 * (t - 0.15)) / 0.4), this.time, true);
    }
    if (this.swing > 0) {
      this.swing = Math.max(0, this.swing - dt);
      this.putter.rotation.x = -Math.sin((1 - this.swing / 0.25) * Math.PI) * 0.6;
    }
    this.stepPlay(dt);

    const ct = this.flyAt(dt) ?? this.cameraTarget();
    const ease = this.snap || this.fly ? 1 : 1 - Math.pow(0.03, dt);
    this.snap = false;
    this.camPos.lerp(ct.pos, ease);
    this.camLook.lerp(ct.look, ease);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);

    // A building between the camera and the ball fades see-through.
    const bx = this.ball.position.x;
    const bz = this.ball.position.z;
    for (const b of this.blockers) {
      const ax = this.camPos.x;
      const az = this.camPos.z;
      const ex = bx - ax;
      const ez = bz - az;
      const L2 = ex * ex + ez * ez || 1;
      const t = Math.max(0, Math.min(1, ((b.x - ax) * ex + (b.z - az) * ez) / L2));
      const near = this.view !== 'hole' && Math.hypot(b.x - (ax + ex * t), b.z - (az + ez * t)) < b.r;
      const op = near ? 0.28 : 1;
      if (op === b.op) continue;
      b.op = op;
      b.obj.traverse((m) => {
        const mesh = m as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.transparent = op < 1;
        mat.opacity = op;
        mat.depthWrite = op === 1;
        // A material drawn solid was built with its alpha fixed at 1
        // (three's OPAQUE), so it has to be rebuilt to fade: without this
        // the Doghouse stayed solid over the ball on a phone (Dec 2026).
        mat.needsUpdate = true;
        mesh.castShadow = op === 1;
      });
    }
  }

  private stepPlay(dt: number) {
    const p = this.play;
    if (this.sinking > 0) {
      this.sinking = Math.max(0, this.sinking - dt);
      this.ball.position.y = FELT_Y + DRAW_R - (1 - this.sinking / 0.4) * 0.5;
      if (this.sinking === 0) {
        this.ball.visible = false;
        this.onEvent({ type: 'done', outcome: 'holed' });
      }
      return;
    }
    if (this.splash > 0) {
      this.splash = Math.max(0, this.splash - dt);
      this.ball.position.y = FELT_Y + DRAW_R - Math.min(1, (0.9 - this.splash) / 0.3) * 0.4;
      if (this.splash === 0) {
        // Back where it was hit from.
        this.setBall(this.pos);
        this.onEvent({ type: 'done', outcome: 'water' });
      }
      return;
    }
    if (!p) return;
    p.t += dt;
    if (p.t < 0) return;
    const f = p.t * SAMPLE_HZ;
    const last = p.path.length - 1;
    // What happened along the way, as the ball gets there.
    while (p.fired < p.events.length && p.events[p.fired].i <= f) {
      const e = p.events[p.fired++];
      if (e.k === 'tunnel') this.onEvent({ type: 'tunnel' });
      else if (e.k === 'lip') this.onEvent({ type: 'lip' });
      else if (e.k === 'wall' || e.k === 'bumper') this.onEvent({ type: 'hit', k: e.k });
      else this.onEvent({ type: 'novelty', k: e.k });
    }
    if (f >= last) {
      const [x, z] = p.path[last];
      this.ball.position.set(x, FELT_Y + DRAW_R, z);
      this.play = null;
      if (p.outcome === 'holed') {
        this.pos = [x, z];
        this.sinking = 0.4;
      } else if (p.outcome === 'water') {
        this.splash = 0.9;
        this.pos = [p.rest[0], p.rest[1]];
      } else {
        this.setBall(p.rest);
        this.onEvent({ type: 'done', outcome: 'stopped' });
      }
      return;
    }
    const i = Math.floor(f);
    const k = f - i;
    const a = p.path[i];
    const b = p.path[i + 1];
    // Through a tunnel: out of sight from one end to the other.
    const inTunnel = p.events.some((e) => e.k === 'tunnel' && e.i === i + 1);
    this.ball.visible = !inTunnel;
    const x = inTunnel ? b[0] : a[0] + (b[0] - a[0]) * k;
    const z = inTunnel ? b[1] : a[1] + (b[1] - a[1]) * k;
    const moved = Math.hypot(x - this.ball.position.x, z - this.ball.position.z);
    // Off a jump: up and down again between the jump and the landing.
    let up = 0;
    for (const fl of p.flights) {
      if (f > fl.i0 && f < fl.i1) {
        const u = (f - fl.i0) / (fl.i1 - fl.i0);
        up = 4 * fl.h * u * (1 - u);
      }
    }
    this.ball.position.set(x, FELT_Y + DRAW_R + up, z);
    if (!inTunnel && moved > 0) {
      this.ball.rotation.x += moved / DRAW_R;
    }
  }

  dispose() {
    dispose(this.root);
  }
}

function catmull(p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, t: number) {
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  return new THREE.Vector3(f(p0.x, p1.x, p2.x, p3.x), f(p0.y, p1.y, p2.y, p3.y), f(p0.z, p1.z, p2.z, p3.z));
}
