import * as THREE from 'three';
import { LENGTH, REACT, RULES_V1, type BkRules } from '../challenges/breakawayRun';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { dunkerStand, DUNKER, makeDunker, type Dunker, type DunkerPose } from '../three/golfer3d';
import { bakeFigure, dressFootball, mergeByMaterial, Squad } from '../three/bakeFigure';
import type { GolferPref, GolferTone } from '../three/golferPref';
import { animateHound, disposeTree, makeHound3D, type Hound3D } from '../three/hound3d';
import type { BkView } from './useBkRun';
import { boxUV, groundTint, padTint, seatsTint, tintTex, type Tint } from '../three/texKit';

// Breakaway in 3D (0334; mock-up claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9,
// the Breakaway 3D board): plain three.js, loaded only behind HAS_3D through
// Breakaway3D.tsx's React Three Fiber canvas. A stadium seen from behind
// your hound: striped turf, yard lines and numbers, the end zone with HOUND
// in it, the posts, the stands and a crowd that jumps at a touchdown, and
// the big screen over the end zone with your yards. People on the field
// (0465; Steve, Dec 2026: "make the characters more realistic, similar to
// the man/woman in craps/dunk/3pt"; Bk1-Bk5 on the design canvas):
// golfer3d.ts's makeDunker in a helmet, face mask and pads, the runner by
// the golfer pick (your hound with the ball in its mouth, or a man or a
// woman), the two blockers in gold, the tacklers in red (a ring under the
// ones who dive low), and on rules v2 the trailer in your colour, two lanes
// over, who takes a pitch (the runner on screen is him from then on). The
// water bottles. The world only draws useBkRun's view each frame; the rules
// are breakawayRun.ts's.
//
// The camera looks up +z, so +x is the screen's left: lane 0 (left) is at
// +start * lane width. Rules v2 is 7 lanes, a little narrower each.

// A person's height on the field (yards), and how far ahead people are
// drawn (past it the fog has them anyway).
const PERSON = 2.0;
const DRAW_AHEAD = 30;
const DRAW_BEHIND = 7;
const TONES: GolferTone[] = [3, 5, 2, 4, 1];
const PITCH_MS = 420;
// No text in a phone's 3D scene: numbers and words are drawn as 5×7 dots.
const FONT: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// A texture with text in dots: w×h texels, the text centred, dot size px.
function dotText(text: string, w: number, h: number, px: number, fg: [number, number, number], bg: [number, number, number, number]) {
  const d = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set(bg, i * 4);
  const tw = text.length * 6 * px - px;
  const x0 = Math.floor((w - tw) / 2);
  const y0 = Math.floor((h - 7 * px) / 2);
  [...text].forEach((ch, n) => {
    const g = FONT[ch] ?? FONT[' '];
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 5; c++) {
        if (g[r][c] !== '1') continue;
        for (let a = 0; a < px - 1; a++)
          for (let b = 0; b < px - 1; b++) {
            const x = x0 + (n * 6 + c) * px + b;
            // DataTexture rows run bottom up.
            const y = h - 1 - (y0 + r * px + a);
            if (x >= 0 && x < w && y >= 0 && y < h) d.set([...fg, 255], (y * w + x) * 4);
          }
      }
  });
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const std = (c: string, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
// A tinted surface (three/texKit.ts) on a w × h face: the colour tints the
// light grey pattern, so the turf keeps its greens.
const tinted = (t: Tint, color: string, w: number, h: number, r = 0.95) => {
  const m = std(color, r);
  m.map = tintTex(t.map, w / t.m, h / t.m);
  return m;
};


// A runner's stride, from dunkWorld's: the feet swing through a step every
// 3.4 units of distance, the hips dip, the arms pump.
function runPose(p: DunkerPose, dist: number, k = 1) {
  const a = (dist / 3.4) * Math.PI * 2;
  const feet: [number, THREE.Vector3, number][] = [
    [1, p.footL, 0],
    [-1, p.footR, Math.PI],
  ];
  for (const [side, foot, ph] of feet) {
    const sn = Math.sin(a + ph);
    const c = Math.cos(a + ph);
    foot.set(side * 0.08, DUNKER.ankle + Math.max(0, c) * 0.17 * k, sn * 0.22 * k);
  }
  p.pelvis.set(0, 0.48 - 0.025 * Math.abs(Math.cos(a)) * k, 0.03);
  p.lean = 0.38 * k + 0.05;
  p.look = -0.25 * k;
  p.twist = 0;
  p.bend = 0;
  p.toe = 0;
  // Elbows bent by the side, the hands pumping forward and back.
  const sw = Math.sin(a) * k;
  p.handL.set(0.14, 0.5 + Math.max(0, sw) * 0.08, 0.06 + sw * 0.14);
  p.handR.set(-0.14, 0.5 + Math.max(0, -sw) * 0.08, 0.06 - sw * 0.14);
}

// Set for the kick: knees bent, hands out.
function setPose(p: DunkerPose) {
  p.pelvis.set(0, 0.44, 0);
  p.lean = 0.45;
  p.look = -0.3;
  p.twist = 0;
  p.bend = 0;
  p.toe = 0;
  p.footL.set(0.12, DUNKER.ankle, 0.05);
  p.footR.set(-0.12, DUNKER.ankle, -0.08);
  p.handL.set(0.14, 0.4, 0.12);
  p.handR.set(-0.14, 0.4, 0.12);
}

// Faster on a phone (Steve, Dec 2026: the screen went slow after the
// people came in; ~600 draws a frame and an IK pose per player per frame):
// the tacklers and blockers are baked, a figure a pose (three/bakeFigure.ts),
// and each pose is one instanced draw for everyone in it. Only your runner
// and the trailer are live figures. The poses are the ones they had live.
const RUN_FRAMES = 4;
const runFrame = (dist: number) => Math.floor((((dist / 3.4) * RUN_FRAMES) % RUN_FRAMES + RUN_FRAMES) % RUN_FRAMES);
const runAt = (f: number) => (f * 3.4) / RUN_FRAMES;

function chasePose(p: DunkerPose, f: number) {
  runPose(p, runAt(f), 0.8);
  p.lean = 0.55;
  p.look = -0.4;
  p.handL.set(0.2, 0.55, 0.2);
  p.handR.set(-0.2, 0.55, 0.2);
}

const TACKLER_POSES: Record<string, (p: DunkerPose) => void> = {
  set: setPose,
  ...Object.fromEntries(Array.from({ length: RUN_FRAMES }, (_, f) => [`chase${f}`, (p: DunkerPose) => chasePose(p, f)])),
  dive: (p) => {
    chasePose(p, 0);
    p.pelvis.set(0, 0.3, 0.05);
    p.lean = 1.1;
    p.handL.set(0.15, 0.32, 0.38);
    p.handR.set(-0.15, 0.32, 0.38);
    p.footL.set(0.08, 0.05, -0.2);
    p.footR.set(-0.08, 0.12, -0.32);
  },
  beaten: (p) => {
    setPose(p);
    p.handL.set(0.2, 0.7, 0.1);
    p.handR.set(-0.2, 0.7, 0.1);
  },
  tackle: (p) => {
    chasePose(p, 0);
    p.pelvis.set(0, 0.36, 0.05);
    p.lean = 1.0;
    p.handL.set(0.16, 0.5, 0.36);
    p.handR.set(-0.16, 0.5, 0.36);
  },
};

const BLOCKER_POSES: Record<string, (p: DunkerPose) => void> = {
  set: setPose,
  ...Object.fromEntries(Array.from({ length: RUN_FRAMES }, (_, f) => [`run${f}`, (p: DunkerPose) => runPose(p, runAt(f), 1)])),
  ...Object.fromEntries(Array.from({ length: RUN_FRAMES }, (_, f) => [`jog${f}`, (p: DunkerPose) => runPose(p, runAt(f), 0.4)])),
  block: (p) => {
    runPose(p, 0, 0.4);
    p.lean = 0.7;
    p.handL.set(0.14, 0.7, 0.3);
    p.handR.set(-0.14, 0.7, 0.3);
  },
};

// A baked player: where it stands (g only holds the transform; it isn't in
// the scene), the pose it's in, and whether its blob shadow shows.
interface Stand {
  g: THREE.Object3D;
  pose: string;
  blob: boolean;
}

// A player: a person (or, for your runner, your hound), its pose and the
// ball when it carries it.
interface Player {
  g: THREE.Group;
  d: Dunker | null;
  h: Hound3D | null;
  p: DunkerPose;
  ball: THREE.Mesh;
  blob: THREE.Mesh;
}

export interface BkLook {
  coat: string;
  jersey: string;
  // Your hound in its Kennel look, for the golfer pick's hound.
  hound?: HoundLook;
}

export class BkWorld {
  root = new THREE.Group();
  sky = '#0d1430';
  private sun: THREE.DirectionalLight;
  private crowd: { m: THREE.InstancedMesh; seats: { x: number; y: number; z: number; ph: number }[] }[] = [];
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private ballGeo = new THREE.SphereGeometry(0.05, 14, 10);
  private blobGeo = new THREE.CircleGeometry(0.55, 18);
  private blobMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28, depthWrite: false });
  private ringGeo = new THREE.RingGeometry(0.8, 1.0, 24);
  private ringMat = new THREE.MeshBasicMaterial({ color: '#8fe3ff', transparent: true, opacity: 0.85 });
  // Over a tackler in the next lane who's about to cut into yours (he
  // slides at REACT yards): a red arrow pointing down at him, so the one
  // that's coming is never a surprise (Steve, Dec 2026: "hidden defenders").
  private warnGeo = new THREE.ConeGeometry(0.32, 0.6, 12);
  private warnMat = new THREE.MeshBasicMaterial({ color: '#ff3b30' });
  private warns: THREE.Mesh[] = [];
  private golfer: GolferPref = { kind: 'hound', tone: 3 };
  // The one with the ball (your pick) and, on rules v2, the trailer. After
  // a pitch they swap: the trailer is the runner on screen.
  private carrier: Player;
  private mate: Player;
  private swapped = false;
  private lastPitch = 0;
  private mateX = 0;
  private mateZ = 0;
  private tacklers: Stand[] = [];
  private rings: THREE.Mesh[] = [];
  private blockers: Stand[] = [];
  private bottles: THREE.Object3D[] = [];
  // The baked people: `${variant}:${pose}` for the tacklers (a few looks, so
  // they aren't all one person), the blockers by their own look.
  private vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 });
  private tSquads = new Map<string, Squad>();
  private bSquads = new Map<string, Squad>();
  // Every blob shadow and every bottle, a draw each kind.
  private blobs: THREE.InstancedMesh;
  private bottleBody: THREE.InstancedMesh;
  private bottleWhite: THREE.InstancedMesh;
  private tmp = new THREE.Matrix4();
  private inner = new THREE.Matrix4();
  private turn = new THREE.Matrix4();
  private frame = 0;
  private lines = new THREE.Group();
  private tossBall: THREE.Mesh;
  private screen: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private screenText = '';
  private camPos = new THREE.Vector3(0, 4.2, -7);
  private camLook = new THREE.Vector3(0, 1, 10);
  private t = 0;
  private fieldKey = '';
  private rules: BkRules = RULES_V1;
  private stiffT = 0;
  private lastBroken = 0;
  private fig = 0;

  constructor(private look: BkLook) {
    const r = this.root;
    r.add(new THREE.HemisphereLight('#c9d6ff', '#24402a', 0.9));
    this.sun = new THREE.DirectionalLight('#ffffff', 1.4);
    this.sun.position.set(-10, 30, -10);
    // No shadow map: everyone, your runner too, has a blob under them (a
    // shadow map draws every caster twice and samples it on every pixel).
    r.add(this.sun, this.sun.target);
    this.buildStadium();
    r.add(this.lines);
    this.setLines(RULES_V1);
    this.carrier = this.makeCarrier();
    this.mate = this.person(look.jersey, false, false);
    this.mate.g.visible = false;
    this.bakeSquads();
    for (let i = 0; i < 2; i++) this.blockers.push({ g: new THREE.Object3D(), pose: 'set', blob: true });
    this.blobs = new THREE.InstancedMesh(this.blobGeo, this.blobMat, 40);
    this.blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = -1;
    this.turn.makeRotationX(-Math.PI / 2);
    r.add(this.blobs);
    // A bottle: the blue body, and its white band and cap as one shape.
    const body = new THREE.CylinderGeometry(0.22, 0.22, 0.6, 12);
    body.translate(0, 0.4, 0);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.16, 12), std('#ffffff'));
    band.position.y = 0.42;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 10), band.material);
    cap.position.y = 0.78;
    const whites = mergeByMaterial(new THREE.Group().add(band, cap)).children[0] as THREE.Mesh;
    this.bottleBody = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: '#3fa9f5', emissive: '#0b5c99', emissiveIntensity: 0.5, roughness: 0.3 }), 12);
    this.bottleWhite = new THREE.InstancedMesh(whites.geometry, whites.material as THREE.Material, 12);
    this.bottleWhite.instanceMatrix = this.bottleBody.instanceMatrix;
    for (const m of [this.bottleBody, this.bottleWhite]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = 0;
      r.add(m);
    }
    this.tossBall = new THREE.Mesh(this.ballGeo, this.mat('#7a3f1d', 0.55));
    this.tossBall.scale.set(PERSON * 1.1, PERSON * 1.1, PERSON * 1.8);
    this.tossBall.visible = false;
    r.add(this.tossBall);
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), new THREE.MeshBasicMaterial({ map: dotText('0', 128, 64, 6, [255, 255, 255], [11, 10, 20, 255]) }));
    this.screen.position.set(0, 12, LENGTH + 22);
    this.screen.rotation.y = Math.PI;
    r.add(this.screen);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(15, 8, 0.6), std('#ffd24a', 0.5));
    frame.position.set(0, 12, LENGTH + 22.4);
    r.add(frame);
  }

  private laneW() {
    return this.rules.lanes > 5 ? 2.4 : 2.2;
  }
  private laneX(l: number) {
    return (this.rules.start - l) * this.laneW();
  }

  // The lane guides: faint lines between the lanes, as many as the rules.
  private setLines(rules: BkRules) {
    this.rules = rules;
    disposeTree(this.lines);
    this.lines.clear();
    const faint = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.12 });
    const geo = new THREE.PlaneGeometry(0.06, LENGTH);
    const all = new THREE.Group();
    for (let i = 0; i <= rules.lanes; i++) {
      const l = new THREE.Mesh(geo, faint);
      l.rotation.x = -Math.PI / 2;
      l.position.set(this.laneX(i - 0.5), 0.012, LENGTH / 2);
      all.add(l);
    }
    this.lines.add(...mergeByMaterial(all).children);
  }

  private mat(c: string, r = 0.7) {
    const k = `${c}:${r}`;
    let m = this.mats.get(k);
    if (!m) this.mats.set(k, (m = std(c, r)));
    return m;
  }

  // A football player: the dunker in the team's jersey and white trousers,
  // a helmet with a stripe and a face mask, shoulder pads; a blob for a
  // shadow, so only your runner casts a real one (each mesh that does is
  // drawn twice).
  private person(jersey: string, shadows: boolean, ball: boolean, style?: 'man' | 'woman', tone?: GolferTone): Player {
    const n = this.fig++;
    const d = makeDunker(tone ?? TONES[n % TONES.length], style ?? (n % 4 === 3 ? 'woman' : 'man'), { shirt: jersey, trousers: '#f0efe8', cap: false, number: true, shadows });
    dressFootball(d, jersey, (c, r) => this.mat(c, r), shadows);
    // A football, about 11 inches long on a person 2 yards tall.
    const b = new THREE.Mesh(this.ballGeo, this.mat('#7a3f1d', 0.55));
    b.scale.set(1.1, 1.1, 1.8);
    b.visible = ball;
    d.g.add(b);
    d.g.scale.setScalar(PERSON);
    const g = new THREE.Group();
    g.add(d.g);
    const blob = new THREE.Mesh(this.blobGeo, this.blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.015;
    g.add(blob);
    this.root.add(g);
    const p = dunkerStand();
    setPose(p);
    d.pose(p);
    return { g, d, h: null, p, ball: b, blob };
  }

  // The tacklers (three looks, facing you) and the blockers (two, facing
  // up the field), a figure a look posed and baked in each pose.
  private bakeSquads() {
    const looks: [Map<string, Squad>, string, Record<string, (p: DunkerPose) => void>, [GolferTone, 'man' | 'woman'][], number, number][] = [
      [this.tSquads, '#c4453a', TACKLER_POSES, [[5, 'man'], [2, 'man'], [4, 'woman']], Math.PI, 8],
      [this.bSquads, '#e0b04a', BLOCKER_POSES, [[3, 'man'], [1, 'man']], 0, 1],
    ];
    for (const [squads, jersey, poses, figs, yaw, max] of looks) {
      figs.forEach(([tone, style], k) => {
        const d = makeDunker(tone, style, { shirt: jersey, trousers: '#f0efe8', cap: false, number: true, shadows: false });
        dressFootball(d, jersey, (c, r) => this.mat(c, r));
        d.g.rotation.y = yaw;
        d.g.scale.setScalar(PERSON);
        const holder = new THREE.Group().add(d.g);
        for (const [id, set] of Object.entries(poses)) {
          const p = dunkerStand();
          set(p);
          d.pose(p);
          const sq = new Squad(bakeFigure(holder), this.vc, max);
          squads.set(`${k}:${id}`, sq);
          for (const m of sq.meshes) this.root.add(m);
        }
        // The figure's own shapes and skin materials; its number's material
        // lives on in the squads.
        this.free(d.g, true);
      });
    }
  }

  // Everyone baked, where they stand this frame, into their pose's squad
  // (and their blob under them).
  private drawStands() {
    for (const sq of this.tSquads.values()) sq.begin();
    for (const sq of this.bSquads.values()) sq.begin();
    let nb = 0;
    const put = (o: Stand, sq: Squad | undefined) => {
      if (!o.g.visible) return;
      o.g.updateMatrix();
      sq?.addMatrix(o.g.matrix);
      if (o.blob && nb < 40) {
        this.tmp.makeTranslation(o.g.position.x, 0.015, o.g.position.z);
        this.blobs.setMatrixAt(nb++, this.tmp.multiply(this.turn));
      }
    };
    this.tacklers.forEach((o, i) => put(o, this.tSquads.get(`${i % 4 === 3 ? 2 : i % 2}:${o.pose}`)));
    this.blockers.forEach((o, i) => put(o, this.bSquads.get(`${i}:${o.pose}`)));
    for (const sq of this.tSquads.values()) sq.end();
    for (const sq of this.bSquads.values()) sq.end();
    this.blobs.count = nb;
    this.blobs.instanceMatrix.needsUpdate = true;
    // Bottles.
    let n = 0;
    for (const b of this.bottles) {
      if (!b.visible || n >= 12) continue;
      b.updateMatrix();
      this.bottleBody.setMatrixAt(n++, b.matrix);
    }
    this.bottleBody.count = this.bottleWhite.count = n;
    this.bottleBody.instanceMatrix.needsUpdate = true;
  }

  // Your runner by the golfer pick: a person in your jersey, or your hound
  // (its Kennel look) with the ball in its mouth.
  private makeCarrier(): Player {
    const k = this.golfer.kind;
    if (k === 'man' || k === 'woman') return this.person(this.look.jersey, true, true, k, this.golfer.tone);
    const h = makeHound3D(this.look.hound ?? { coat: this.look.coat, dark: '#5a3a22', light: '#e8d3b0', ears: 'floppy', neck: null, neckKind: null }, { shirt: this.look.jersey });
    h.g.scale.setScalar(0.85);
    const g = new THREE.Group();
    g.add(h.g);
    const b = new THREE.Mesh(this.ballGeo, this.mat('#7a3f1d', 0.55));
    // Crosswise in its mouth, under the snout.
    b.scale.set(2.8, 2.8, 4.8);
    b.rotation.y = Math.PI / 2;
    h.head.add(b);
    b.position.set(0, -0.27, 0.36);
    b.castShadow = true;
    const blob = new THREE.Mesh(this.blobGeo, this.blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.015;
    g.add(blob);
    this.root.add(g);
    return { g, d: null, h, p: dunkerStand(), ball: b, blob };
  }

  // Who runs it back changed (the golfer pick): your runner again.
  setGolfer(p: GolferPref) {
    if (p.kind === this.golfer.kind && p.tone === this.golfer.tone) return;
    this.golfer = p;
    this.root.remove(this.carrier.g);
    this.free(this.carrier.g);
    this.carrier = this.makeCarrier();
    this.swapped = false;
  }

  private buildStadium() {
    // Built as separate pieces, then merged into one mesh a material (the
    // turf, lines, numbers, posts and stands were ~70 draws).
    const r = new THREE.Group();
    // Striped turf with its grain (texKit's ground), two materials shared.
    const turf = [tinted(groundTint(), '#2e8a40', 40, 5), tinted(groundTint(), '#3a9a4c', 40, 5)];
    for (let z = -20; z < 95; z += 5) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(40, 5), turf[(z / 5) % 2 ? 0 : 1]);
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, 0, z + 2.5);
      s.receiveShadow = true;
      r.add(s);
    }
    const white = new THREE.MeshBasicMaterial({ color: '#f4f4f0' });
    for (let z = 0; z <= LENGTH; z += 5) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(26, z % 10 ? 0.12 : 0.2), white);
      l.rotation.x = -Math.PI / 2;
      l.position.set(0, 0.01, z);
      r.add(l);
    }
    for (const x of [-13, 13]) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 110), white);
      l.rotation.x = -Math.PI / 2;
      l.position.set(x, 0.01, 35);
      r.add(l);
    }
    const faint = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.12 });
    // The end zone with HOUND in it (read from the field: turned to face you).
    const ez = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 10),
      new THREE.MeshStandardMaterial({ map: dotText('HOUND', 256, 100, 8, [255, 210, 74], [75, 63, 168, 255]), roughness: 0.9 }),
    );
    ez.rotation.x = -Math.PI / 2;
    ez.rotation.z = Math.PI;
    ez.position.set(0, 0.008, LENGTH + 5);
    r.add(ez);
    for (const n of [10, 20, 30, 40, 50, 60]) {
      const label = String(n <= 50 ? n : 100 - n);
      const m = new THREE.MeshBasicMaterial({ transparent: true, map: dotText(label, 64, 32, 4, [244, 244, 240], [0, 0, 0, 0]) });
      for (const sx of [-9, 9]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), m);
        p.rotation.x = -Math.PI / 2;
        p.rotation.z = Math.PI;
        p.position.set(sx, 0.012, n);
        r.add(p);
      }
    }
    const gold = std('#ffd24a', 0.4);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3, 8), gold);
    post.position.set(0, 1.5, LENGTH + 10);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 8), gold);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 3, LENGTH + 10);
    r.add(post, bar);
    for (const sx of [-3, 3]) {
      const u = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6, 8), gold);
      u.position.set(sx, 6, LENGTH + 10);
      r.add(u);
    }
    const rnd = rng(7);
    const fans = ['#e5484d', '#7b6ee0', '#ffd24a', '#46b37a', '#f08a24', '#ffffff', '#8fe3ff'];
    const seats: { x: number; y: number; z: number; ph: number }[][] = fans.map(() => []);
    // Rows of seats (boxUV: a seat a metre along, a row on the face and two
    // on the step), and a padded wall along each sideline in front of them.
    const stand = std('#3c4170', 0.9);
    stand.map = tintTex(seatsTint().map, 1, 1);
    const pad = tinted(padTint(), '#4b3fa8', 115, 1.4, 0.9);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(115, 1.4, 0.4), pad);
      wall.position.set(side * 14.9, 0.7, 37);
      wall.rotation.y = Math.PI / 2;
      r.add(wall);
      for (let row = 0; row < 6; row++) {
        const st = new THREE.Mesh(boxUV(new THREE.BoxGeometry(2, 1, 115), seatsTint().m), stand);
        st.position.set(side * (16 + row * 1.6), row * 0.9 + 0.5, 37);
        r.add(st);
        for (let z = -18; z < 92; z += 1.3) {
          if (rnd() < 0.18) continue;
          seats[Math.floor(rnd() * fans.length)].push({ x: side * (16 + row * 1.6), y: row * 0.9 + 1.35, z: z + rnd() * 0.4, ph: rnd() * 6 });
        }
      }
    }
    // The fans' heads: one instanced mesh a colour (they were 600 meshes,
    // a draw each), moved every frame.
    const head = new THREE.SphereGeometry(0.35, 6, 5);
    fans.forEach((c, i) => {
      const m = new THREE.InstancedMesh(head, std(c), seats[i].length);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      const at = new THREE.Matrix4();
      seats[i].forEach((f, k) => m.setMatrixAt(k, at.makeTranslation(f.x, f.y, f.z)));
      this.crowd.push({ m, seats: seats[i] });
      this.root.add(m);
    });
    this.root.add(mergeByMaterial(r));
  }

  // A new run's people and bottles (built again only when the field changes).
  private setField(v: BkView) {
    if (v.rules.lanes !== this.rules.lanes) this.setLines(v.rules);
    const key = v.rules.v + ':' + v.s.tacklers.map((t) => `${t.y}.${t.lane}.${t.dive ? 1 : 0}`).join(',') + '|' + v.s.bottles.map((b) => `${b.y}.${b.lane}`).join(',');
    if (key === this.fieldKey) return;
    this.fieldKey = key;
    for (const o of [...this.rings, ...this.warns]) this.root.remove(o);
    this.tacklers = v.s.tacklers.map(() => ({ g: new THREE.Object3D(), pose: 'set', blob: true }));
    this.rings = v.s.tacklers.map((t) => {
      const m = new THREE.Mesh(this.ringGeo, this.ringMat);
      m.rotation.x = -Math.PI / 2;
      m.visible = t.dive;
      this.root.add(m);
      return m;
    });
    this.warns = v.s.tacklers.map(() => {
      const m = new THREE.Mesh(this.warnGeo, this.warnMat);
      m.rotation.x = Math.PI;
      m.visible = false;
      this.root.add(m);
      return m;
    });
    this.bottles = v.s.bottles.map(() => new THREE.Object3D());
    this.lastBroken = 0;
    this.swapped = false;
    this.lastPitch = 0;
    this.mateX = this.laneX(v.rules.start);
    this.mateZ = -2;
    this.setScreen('0');
  }

  private setScreen(text: string) {
    if (text === this.screenText) return;
    this.screenText = text;
    const old = this.screen.material.map;
    this.screen.material.map = dotText(text, 128, 64, text.length > 3 ? 4 : 6, [255, 255, 255], [11, 10, 20, 255]);
    this.screen.material.needsUpdate = true;
    old?.dispose();
  }

  // A person's pose, then the ball in the right hand when it carries it.
  private posePerson(o: Player, carry: boolean) {
    const d = o.d!;
    if (carry) {
      // Tucked high against the chest.
      o.p.handR.set(-0.1, 0.56, 0.13);
    }
    d.pose(o.p);
    o.ball.visible = carry;
    if (carry) {
      const h = d.hand('R', new THREE.Vector3());
      o.ball.position.set(h.x + 0.03, h.y + 0.03, h.z + 0.08);
      o.ball.rotation.set(0.4, 0, 0);
    }
  }

  step(dt: number, camera: THREE.Camera, v: BkView | null, golfer?: GolferPref) {
    this.t += dt;
    if (golfer) this.setGolfer(golfer);
    if (!v) return;
    this.setField(v);
    const { s, pos, phase, end } = v;
    const td = end?.end === 'td' ? (v.now - v.endAt) / 1000 : 0;
    const down = end?.end === 'tackled' ? Math.min(1.5, (v.now - v.endAt) / 1000 + 1) : 0;
    // The fans bob: only each head's height changes (the matrix's y), and
    // every other frame unless it's a touchdown.
    if (td || (this.frame++ & 1) === 0) {
      const sp = td ? 12 : 3;
      const amp = td ? 0.5 : 0.08;
      for (const c of this.crowd) {
        const a = c.m.instanceMatrix.array as Float32Array;
        for (let i = 0; i < c.seats.length; i++) {
          const f = c.seats[i];
          a[i * 16 + 13] = f.y + Math.max(0, Math.sin(this.t * sp + f.ph)) * amp;
        }
        c.m.instanceMatrix.needsUpdate = true;
      }
    }

    // A pitch: the trailer has the ball now, the one who had it drifts back
    // as the trailer (the ball flies across while PITCH_MS lasts).
    const pitch = v.pitch;
    if (pitch && pitch.at !== this.lastPitch) {
      this.lastPitch = pitch.at;
      this.swapped = !this.swapped;
      this.mateX = this.laneX(pitch.from);
      this.mateZ = pos;
    }
    const tossK = pitch ? (v.now - pitch.at) / PITCH_MS : 1;
    const runner = this.swapped ? this.mate : this.carrier;
    const trailer = this.swapped ? this.carrier : this.mate;
    const tx = this.laneX(v.shownLane);
    const moving = phase === 'run';
    const rz = Math.min(pos, LENGTH + 4);
    const caught = tossK >= 1;

    // You: toward your lane, leaning into the cut, spinning, hurdling.
    runner.g.visible = true;
    runner.g.position.set(tx, 0, rz);
    runner.g.rotation.set(0, 0, 0);
    if (s.broken.length > this.lastBroken) {
      if (s.broken[s.broken.length - 1].how === 'stiff') this.stiffT = 0.4;
      this.lastBroken = s.broken.length;
    }
    this.stiffT = Math.max(0, this.stiffT - dt);
    if (v.spinning) runner.g.rotation.y = ((pos % 2) / 2) * Math.PI * 2;
    let lift = 0;
    if (v.hurdling >= 0) lift = Math.sin(Math.max(0, Math.min(1, v.hurdling)) * Math.PI) * 1.6;
    if (td > 0) lift = Math.abs(Math.sin(td * 6)) * 0.5;
    runner.g.position.y = lift;
    if (down > 0) runner.g.rotation.x = Math.min(1.45, (down - 1) * 4 + 0.2);
    if (td > 0) runner.g.rotation.y = Math.sin(td * 6) * 0.6;
    if (runner.d) {
      const p = runner.p;
      if (phase === 'ready') setPose(p);
      else runPose(p, pos * 1.6, moving ? 1 : 0.3);
      if (this.stiffT > 0) p.handL.set(0.12, 0.95, 0.32);
      if (v.hurdling >= 0) {
        p.footL.set(0.08, 0.32, 0.2);
        p.footR.set(-0.08, 0.2, -0.28);
        p.toe = 0.6;
      }
      if (td > 0) {
        p.handL.set(0.2, 1.05, 0.05);
        p.handR.set(-0.2, 1.08, 0.05);
        p.lean = -0.1;
        p.look = 0.3;
      }
      this.posePerson(runner, caught && td <= 0);
      if (td > 0) runner.ball.visible = false;
    } else if (runner.h) {
      animateHound(runner.h, this.t, moving ? 1.2 : 0);
      runner.h.rig.rotation.x = v.hurdling >= 0 ? -0.35 : 0;
      runner.ball.visible = caught;
    }
    runner.blob.visible = lift < 0.2;

    // The trailer (rules v2): two lanes over and a step back, on the side a
    // pitch would go; gone when there's no pitch left (or never, on v1).
    const side = v.trailer;
    const tossing = !caught;
    trailer.g.visible = this.rules.v === 2 && phase !== 'ready' && (side !== 0 || tossing || this.mateZ > pos - 12);
    if (this.rules.v === 2) {
      const want = side !== 0 ? this.laneX(v.shownLane + 2 * side) : this.mateX;
      const wz = side !== 0 ? pos - 1.8 : this.mateZ;
      const e = 1 - Math.pow(0.05, dt);
      this.mateX += (want - this.mateX) * (tossing ? 0 : e);
      this.mateZ = side !== 0 ? this.mateZ + (wz - this.mateZ) * e : this.mateZ + dt * (moving ? 2 : 0);
      trailer.g.position.set(this.mateX, 0, this.mateZ);
      trailer.g.rotation.set(0, 0, 0);
      if (trailer.d) {
        runPose(trailer.p, pos * 1.6 + 1.7, moving ? (side !== 0 ? 1 : 0.5) : 0.3);
        // Hands out for it when it's on.
        if (side !== 0) {
          trailer.p.handL.set(0.1, 0.72, 0.16);
          trailer.p.handR.set(-0.05, 0.74, 0.18);
          trailer.p.twist = side * -0.4;
        }
        this.posePerson(trailer, false);
      } else if (trailer.h) {
        animateHound(trailer.h, this.t, moving ? 1 : 0);
        trailer.ball.visible = false;
      }
    }
    // The ball in the air, across and back to the trailer.
    this.tossBall.visible = tossing && !!pitch;
    if (tossing && pitch) {
      const k = Math.max(0, tossK);
      const x0 = this.laneX(pitch.from);
      this.tossBall.position.set(x0 + (tx - x0) * k, 1.3 + Math.sin(k * Math.PI) * 1.1, rz + 0.2 - k * 0.4);
      this.tossBall.rotation.set(0, Math.PI / 2, this.t * 12);
    }

    // The tacklers: sliding when they react, diving low, falling when beaten.
    const tackledBy = end?.end === 'tackled' ? s.tacklers.findIndex((t) => t.y === end.yards && !t.broken && t.lane === s.lane) : -1;
    s.tacklers.forEach((t, i) => {
      const o = this.tacklers[i];
      if (!o) return;
      const near = t.y - pos;
      o.g.visible = near < DRAW_AHEAD && near > -DRAW_BEHIND;
      if (!o.g.visible) {
        this.rings[i].visible = false;
        if (this.warns[i]) this.warns[i].visible = false;
        return;
      }
      let x = this.laneX(t.lane);
      if (t.reactedAt != null) {
        const k = Math.min(1, (pos - t.reactedAt) / 1.5);
        x = this.laneX(t.from) + (this.laneX(t.lane) - this.laneX(t.from)) * k;
      }
      const closing = near < 6 && !t.broken && moving;
      o.g.position.set(x, 0, t.y - (closing ? (6 - near) * 0.25 : 0));
      o.g.rotation.set(0, 0, 0);
      const ring = this.rings[i];
      ring.position.set(x, 0.02, o.g.position.z);
      ring.visible = t.dive && !t.broken && near > -0.5;
      // Coming at you: he'll slide into your lane at REACT yards out, or
      // just has and is still sliding.
      const warn = this.warns[i];
      if (warn) {
        const sliding = t.reactedAt != null && pos - t.reactedAt < 1.5;
        const soon = t.reactedAt == null && Math.abs(t.lane - v.shownLane) === 1 && near > REACT && near <= REACT + 3;
        warn.visible = moving && !t.broken && end == null && ((sliding && t.lane === v.shownLane) || soon);
        warn.position.set(x, PERSON * 1.12 + Math.sin(this.t * 10) * 0.08, o.g.position.z - 0.6);
      }
      if (phase !== 'ready' && near < 12 && near > -1) o.pose = t.dive && near < 2.5 && !t.broken ? 'dive' : `chase${runFrame(this.t * 9 + i * 1.7)}`;
      else o.pose = 'set';
      if (t.broken) {
        const at = v.beatenAt[i];
        const fall = at != null ? Math.min(1, (v.now - at) / 400) : 1;
        o.pose = 'beaten';
        // Over backwards (stiff-armed) or on his face, spun round by a spin,
        // and out of the lane, away from you, so he's never in the camera's
        // way once you're past.
        o.g.rotation.x = (t.broken === 'stiff' ? 1 : -1) * fall * 1.45;
        o.g.rotation.z = t.broken === 'spin' ? fall * 0.8 : 0;
        o.g.position.x += (x >= tx ? 1 : -1) * fall * 1.1;
      }
      if (i === tackledBy) {
        o.g.position.set(tx, 0, pos + 0.5);
        o.g.rotation.x = -Math.min(1.3, down);
        o.pose = 'tackle';
      }
      o.blob = Math.abs(o.g.rotation.x) < 0.3;
    });

    // The blockers: out in front in their lanes, holding up at the next
    // tackler in their lane; once one makes his block he stays with it.
    // A field with none (Punt, Pass & Kick's run) draws none.
    this.blockers.forEach((o, i) => {
      if (i >= s.blockers.length) o.g.visible = false;
    });
    s.blockers.forEach((b, i) => {
      const o = this.blockers[i];
      if (!o) return;
      let y: number;
      if (b.usedAt != null) y = b.usedAt - 1.1;
      else {
        const next = s.tacklers.filter((t) => t.lane === b.lane && !t.broken && t.y > pos).sort((a, c) => a.y - c.y)[0];
        y = phase === 'ready' ? 3 : Math.min(pos + 3.5, next ? next.y - 1.1 : pos + 3.5);
      }
      o.g.visible = y - pos > -DRAW_BEHIND;
      // Once he's made his block he goes down on his man, out of the lane.
      const dn = b.usedAt != null ? Math.min(1, Math.max(0, pos - b.usedAt) / 1.5) : 0;
      const bx = this.laneX(b.lane);
      // Off his man's outside shoulder rather than square in front of him,
      // so the tackler he's holding up is never hidden behind him.
      const out = (bx >= tx ? 1 : -1) * (b.usedAt != null ? dn * 1.2 : phase === 'ready' ? 0 : 0.85);
      o.g.position.set(bx + out, 0, y);
      o.g.rotation.x = b.usedAt != null ? 0.3 + dn * 1.1 : 0;
      if (b.usedAt != null) o.pose = 'block';
      else if (phase === 'ready') o.pose = 'set';
      else o.pose = `${moving ? 'run' : 'jog'}${runFrame(pos * 1.6 + i * 2)}`;
    });

    // Bottles: bobbing a little; once taken, up and gone.
    s.bottles.forEach((b, i) => {
      const o = this.bottles[i];
      if (!o) return;
      const at = v.takenAt[i];
      const age = at != null ? (v.now - at) / 1000 : -1;
      o.visible = age < 0.35 && b.y - pos < DRAW_AHEAD + 10;
      o.position.set(this.laneX(b.lane), age >= 0 ? age * 6 : Math.sin(this.t * 3 + i) * 0.08, b.y);
      o.rotation.y = this.t * 1.5 + i;
    });
    this.drawStands();

    this.setScreen(end ? (end.end === 'td' ? 'TD!' : String(end.yards)) : String(Math.floor(pos)));

    // The camera: behind and above, easing; down low and round at a TD.
    // Seven lanes need it higher, further back and wider.
    const wide = this.rules.lanes > 5;
    const cam = camera as THREE.PerspectiveCamera;
    const fov = wide ? 64 : 58;
    if (cam.isPerspectiveCamera && cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    let cp: THREE.Vector3;
    let cl: THREE.Vector3;
    if (td > 0) {
      const a = td * 0.6;
      cp = new THREE.Vector3(tx + Math.sin(a) * 7, 2.6, rz - Math.cos(a) * 7);
      cl = new THREE.Vector3(tx, 1.6, rz);
    } else if (wide) {
      // High enough to see over a full-size runner and the blockers to the
      // tackler a few yards ahead (Steve, Dec 2026: "hidden defenders").
      cp = new THREE.Vector3(tx * 0.5, 8.2, rz - 7.4);
      cl = new THREE.Vector3(tx * 0.45, 0, rz + 8);
    } else {
      cp = new THREE.Vector3(tx * 0.75, 7.4, rz - 7);
      cl = new THREE.Vector3(tx * 0.65, 0, rz + 9);
    }
    const e = 1 - Math.pow(0.02, dt);
    this.camPos.lerp(cp, e);
    this.camLook.lerp(cl, e);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    this.sun.position.set(tx - 10, 30, rz - 10);
    this.sun.target.position.set(tx, 0, rz + 10);
  }

  // A player's own shapes and materials, leaving the shared ones.
  private free(g: THREE.Object3D, keepTextured = false) {
    const shared = new Set<unknown>([this.ballGeo, this.blobGeo, this.ringGeo, this.blobMat, this.ringMat, this.warnGeo, this.warnMat, ...this.mats.values()]);
    g.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (mesh.geometry && !shared.has(mesh.geometry)) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        if (shared.has(x) || (keepTextured && (x as THREE.MeshBasicMaterial).map)) continue;
        (x as THREE.MeshStandardMaterial).map?.dispose();
        x.dispose();
      }
    });
  }

  dispose() {
    disposeTree(this.root);
  }
}
