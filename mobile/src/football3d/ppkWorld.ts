import * as THREE from 'three';
import { DUNKER, dunkerStand, makeDunker, type Dunker, type DunkerPose } from '../three/golfer3d';
import type { GolferTone } from '../three/golferPref';
import { Crowd, type Seat } from '../three/crowd';
import { disposeTree, ledTexture } from '../three/hound3d';
import { groundTint, padTint, seatsTint, tintTex, boxUV } from '../three/texKit';
import { drawSign } from '../components/lanes/ledBoard';
import { passFrame, PASS_ROUTE_DEPTHS, type PassOutcome } from '../components/football/passPlay';
import { BOX, KICK_BEAT_S, PUNT_BEAT_S, type Guess, type ScreenPt } from './rules';
import type { KickEvent } from '../challenges/footballApi';

// Punt, Pass & Kick's field in 3D (0482; Steve, Dec 2026: "update Punt, Pass,
// and Kick for more interaction and maybe 3D"; PK1-PK7 on the design canvas).
// Plain three.js behind Ppk3D.tsx's lazy require (HAS_3D). Drawing only: the
// server decides every try, and the world plays what it said.
//
// Kept light on draws (Steve: Breakaway's field made his phone slow; it draws
// every player as ~30 meshes): the field's stripes, lines and numbers are one
// mesh each, the stands one box a side with Crowd's instanced people, no
// shadow maps (a blob under each player), and only the one who kicks, punts
// or throws is a live figure. Everyone else is a figure posed once and baked
// into a single vertex-coloured mesh a pose and a team, drawn instanced: the
// whole squad of both teams is about ten draws.
//
// Field yards: our goal line 0, theirs 100, their end zone to 110 and the
// posts on its end line (110). A field goal from 30 is held at the 80, a
// punt is from your 35, a pass from your 30. World: x across (+ is right on
// the screen), y up, z = -yard (the camera looks down the field, -z). A
// person is 1.95 yards tall.

const PERSON = 1.95;
const HW = 26.67; // half the field's width
const POSTS = 110;
const BAR_H = 3.33; // 10 feet
const UPRIGHT_X = 3.08; // 18 ft 6 in apart
const UPRIGHT_TOP = 13;
const Z = (yard: number) => -yard;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => 1 - (1 - k) * (1 - k);

// ── What the screen hands the world each frame ──

export interface PpkSponsor {
  name: string;
  color: string;
  sign: string;
  posts: boolean;
  endzone: boolean;
  screen: boolean;
  stand: boolean;
  box: boolean;
}

export interface PpkShot {
  // When the swipe ended (or the meter's aim was set), ms.
  at: number;
  event: KickEvent;
  choice: number;
  accuracy: number;
  // The phone's guess until the server answers (rules.ts's guess), then the
  // server's result.
  guess: Guess;
  result: Record<string, any> | null;
  resultAt: number;
  // Swiped (the ring's beat leads the kick) or the meter.
  swipe: boolean;
}

export interface PpkOut {
  ball: ScreenPt | null;
  // The quarterback's throwing hand and each receiver's helmet.
  qb: ScreenPt | null;
  receivers: { depth: number; at: ScreenPt }[];
}

export interface PpkView {
  event: KickEvent;
  choice: number;
  // The snap (ms), null while lined up.
  snapAt: number | null;
  swipe: boolean;
  shot: PpkShot | null;
  // Today's golden ball (the sponsor's, ×2 once a day).
  gold: boolean;
  sponsor: PpkSponsor | null;
  w: number;
  h: number;
  out: PpkOut;
}

export interface PpkLook {
  jersey: string;
  // Who kicks: the golfer pick's man or woman (a hound pick plays a man).
  style: 'man' | 'woman';
  tone: GolferTone;
}

// ── Poses (golfer3d's figure: feet at 0, facing +z, a unit tall) ──

function runPose(p: DunkerPose, dist: number, k = 1) {
  const a = (dist / 3.4) * Math.PI * 2;
  for (const [side, foot, ph] of [
    [1, p.footL, 0],
    [-1, p.footR, Math.PI],
  ] as [number, THREE.Vector3, number][]) {
    foot.set(side * 0.08, DUNKER.ankle + Math.max(0, Math.cos(a + ph)) * 0.17 * k, Math.sin(a + ph) * 0.22 * k);
  }
  p.pelvis.set(0, 0.48 - 0.025 * Math.abs(Math.cos(a)) * k, 0.03);
  p.lean = 0.3 * k + 0.05;
  p.look = -0.2 * k;
  p.twist = 0;
  p.bend = 0;
  p.toe = 0;
  const sw = Math.sin(a) * k;
  p.handL.set(0.14, 0.5 + Math.max(0, sw) * 0.08, 0.06 + sw * 0.14);
  p.handR.set(-0.14, 0.5 + Math.max(0, -sw) * 0.08, 0.06 - sw * 0.14);
}
function crouch(p: DunkerPose) {
  p.pelvis.set(0, 0.4, -0.02);
  p.lean = 0.75;
  p.look = -0.5;
  p.twist = 0;
  p.bend = 0;
  p.toe = 0;
  p.footL.set(0.14, DUNKER.ankle, 0.04);
  p.footR.set(-0.14, DUNKER.ankle, -0.06);
  p.handL.set(0.13, 0.33, 0.2);
  p.handR.set(-0.13, 0.33, 0.2);
}
function ready(p: DunkerPose) {
  p.pelvis.set(0, 0.47, 0);
  p.lean = 0.25;
  p.look = -0.15;
  p.twist = 0;
  p.bend = 0;
  p.toe = 0;
  p.footL.set(0.12, DUNKER.ankle, 0.03);
  p.footR.set(-0.12, DUNKER.ankle, -0.03);
  p.handL.set(0.16, 0.48, 0.14);
  p.handR.set(-0.16, 0.48, 0.14);
}
function kneel(p: DunkerPose) {
  p.pelvis.set(0, 0.29, -0.04);
  p.lean = 0.35;
  p.look = -0.35;
  p.twist = 0;
  p.bend = 0;
  p.toe = 0;
  p.footL.set(0.1, DUNKER.ankle, 0.2);
  p.footR.set(-0.1, DUNKER.ankle + 0.02, -0.24);
  p.handL.set(0.05, 0.2, 0.26);
  p.handR.set(-0.04, 0.24, 0.24);
}

type PoseId = 'crouch' | 'ready' | 'kneel' | 'run0' | 'run1' | 'run2';
const POSES: Record<PoseId, (p: DunkerPose) => void> = {
  crouch,
  ready,
  kneel,
  run0: (p) => runPose(p, 0),
  run1: (p) => runPose(p, 3.4 / 3),
  run2: (p) => runPose(p, (2 * 3.4) / 3),
};
const runFrame = (dist: number): PoseId => (['run0', 'run1', 'run2'] as const)[Math.floor(((dist / 1.4) % 3 + 3) % 3)];

// ── Baking: a posed figure as one vertex-coloured geometry ──

function bakeColoured(src: THREE.Object3D): THREE.BufferGeometry {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const m = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  src.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const P = mesh.geometry.getAttribute('position');
    const N = mesh.geometry.getAttribute('normal');
    if (!P || !N) return;
    const mc = (mesh.material as THREE.MeshStandardMaterial).color;
    c.copy(mc ?? new THREE.Color('#ffffff'));
    m.multiplyMatrices(inv, mesh.matrixWorld);
    nm.getNormalMatrix(m);
    const base = pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      nor.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
    const I = mesh.geometry.getIndex();
    if (I) for (let i = 0; i < I.count; i++) idx.push(base + I.getX(i));
    else for (let i = 0; i < P.count; i++) idx.push(base + i);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

// A squad: one pose of one team, instanced. begin() each frame, add() each
// player in it, end().
class Squad {
  mesh: THREE.InstancedMesh;
  private n = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(PERSON, PERSON, PERSON);
  private p = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, max: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  begin() {
    this.n = 0;
  }
  add(x: number, yard: number, yaw: number) {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.q.setFromAxisAngle(this.up, yaw);
    this.p.set(x, 0, Z(yard));
    this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(this.n++, this.m);
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const DOWNFIELD = Math.PI; // facing -z
const yawTo = (dx: number, dyard: number) => Math.atan2(dx, -dyard);

// 5 × 7 digits for the yard numbers, painted on the turf as little squares.
const DIGITS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
};

// Quads on the turf (yards), into one geometry.
class Flat {
  pos: number[] = [];
  uv: number[] = [];
  quad(x0: number, x1: number, y0: number, y1: number, h = 0.02, tile = 0) {
    const a = [x0, h, Z(y0)];
    const b = [x1, h, Z(y0)];
    const c = [x1, h, Z(y1)];
    const d = [x0, h, Z(y1)];
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    if (tile) for (const p of [a, b, c, a, c, d]) this.uv.push(p[0] / tile, p[2] / tile);
  }
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

interface BallAt {
  x: number;
  yard: number;
  h: number;
}

const fract = (v: number) => v - Math.floor(v);

export class PpkWorld {
  root = new THREE.Group();
  sky = '#101a3a';
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private hero: Dunker;
  private heroG = new THREE.Group();
  private heroPose = dunkerStand();
  private squads = new Map<string, Squad>();
  private blobs: THREE.InstancedMesh;
  private ball: THREE.Mesh;
  private ballMat: THREE.MeshStandardMaterial;
  private goldMat: THREE.MeshStandardMaterial;
  private trail: THREE.Line;
  private trailPts: THREE.Vector3[] = [];
  private crowd: Crowd;
  private cheerUntil = 0;
  private screen: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private screenText = '';
  private sponsorKey = '';
  private sponsorBits = new THREE.Group();
  private endzone: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private endzoneWord: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private box: THREE.Group;
  private camPos = new THREE.Vector3(0, 3, 0);
  private camLook = new THREE.Vector3(0, 3, -60);
  private camSet = false;
  private lastKey = '';
  private t = 0;
  private v3 = new THREE.Vector3();

  constructor(private look: PpkLook) {
    this.root.add(new THREE.HemisphereLight('#dfe8ff', '#26402a', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 1.6);
    sun.position.set(-30, 60, 20);
    this.root.add(sun);
    this.buildField();
    this.buildPosts();
    this.crowd = this.buildStands();
    this.root.add(this.crowd.group);
    // The big screen over the far stand.
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(20, 20 * (11 / 120)), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    // Above the uprights' tops, so the ball's flight never crosses it.
    this.screen.position.set(0, 25, Z(POSTS + 22));
    this.root.add(this.screen);
    this.setScreen('PUNT PASS & KICK');
    // The far end zone: HOUND, or the sponsor's name.
    this.endzone = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, 10), this.mat('#4b3fa8', 0.95));
    this.endzone.rotation.x = -Math.PI / 2;
    this.endzone.position.set(0, 0.01, Z(105));
    this.endzoneWord = new THREE.Mesh(new THREE.PlaneGeometry(30, 4.5), new THREE.MeshBasicMaterial({ transparent: true }));
    this.endzoneWord.rotation.x = -Math.PI / 2;
    this.endzoneWord.position.set(0, 0.02, Z(105));
    this.root.add(this.endzone, this.endzoneWord);
    this.setEndzone('HOUND', '#4b3fa8');
    this.root.add(this.sponsorBits);
    // The sponsor's box on the punt (drawn only with one and on the punt).
    this.box = new THREE.Group();
    this.root.add(this.box);

    // The ball (a real football's shape) and its trail.
    this.ballMat = this.mat('#7a3f1d', 0.55);
    this.goldMat = new THREE.MeshStandardMaterial({ color: '#ffcf3a', emissive: '#8a5a00', emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.3 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), this.ballMat);
    this.ball.scale.set(1, 1, 1.75);
    this.root.add(this.ball);
    this.trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 }));
    this.trail.frustumCulled = false;
    this.root.add(this.trail);

    // Everyone else, baked: ours in your jersey, theirs in red.
    const blobGeo = new THREE.CircleGeometry(0.55, 14);
    blobGeo.rotateX(-Math.PI / 2);
    this.blobs = new THREE.InstancedMesh(blobGeo, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28, depthWrite: false }), 40);
    this.blobs.frustumCulled = false;
    this.root.add(this.blobs);
    const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    const teams: [string, string][] = [
      ['us', look.jersey],
      ['them', '#c4453a'],
    ];
    for (const [team, jersey] of teams) {
      const fig = this.player(jersey, team === 'us' ? 3 : 5, false);
      for (const id of Object.keys(POSES) as PoseId[]) {
        if (team === 'them' && id === 'kneel') continue;
        const p = dunkerStand();
        POSES[id](p);
        fig.pose(p);
        const sq = new Squad(bakeColoured(fig.g), vc, 10);
        this.squads.set(`${team}:${id}`, sq);
        this.root.add(sq.mesh);
      }
      disposeTree(fig.g);
    }

    // The one who kicks, punts or throws.
    this.hero = this.player(look.jersey, look.tone, true, look.style);
    this.heroG.add(this.hero.g);
    this.hero.g.scale.setScalar(PERSON);
    this.root.add(this.heroG);
  }

  private mat(c: string, r = 0.7) {
    const k = `${c}:${r}`;
    let m = this.mats.get(k);
    if (!m) this.mats.set(k, (m = new THREE.MeshStandardMaterial({ color: c, roughness: r })));
    return m;
  }

  // A football player (Breakaway's): golfer3d's figure in the jersey and
  // white trousers, a helmet with a stripe and a face mask, shoulder pads.
  private player(jersey: string, tone: GolferTone, number: boolean, style: 'man' | 'woman' = 'man'): Dunker {
    const d = makeDunker(tone, style, { shirt: jersey, trousers: '#f0efe8', cap: false, number, shadows: false });
    let head: THREE.Object3D | null = null;
    d.g.traverse((o) => {
      const geo = (o as THREE.Mesh).geometry as THREE.SphereGeometry | undefined;
      if (!head && (o as THREE.Mesh).isMesh && (geo?.parameters as { radius?: number } | undefined)?.radius === 0.065) head = o.parent;
    });
    const h = head as THREE.Object3D | null;
    if (h) {
      const shell = this.mat(jersey, 0.35);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), shell);
      helmet.position.y = 0.012;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, 0.15), this.mat('#ffffff', 0.4));
      stripe.position.set(0, 0.092, 0);
      h.add(helmet, stripe);
      const grey = this.mat('#c8ccd4', 0.4);
      for (const [y, r] of [
        [-0.012, 0.066],
        [-0.035, 0.06],
      ]) {
        const bar = new THREE.Mesh(new THREE.TorusGeometry(r, 0.005, 4, 12, Math.PI * 0.9), grey);
        bar.rotation.set(Math.PI / 2, 0, Math.PI * 0.05);
        bar.position.set(0, y, 0.022);
        h.add(bar);
      }
      for (const sd of [-1, 1]) {
        const pad = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6), shell);
        pad.scale.set(1.1, 0.55, 1.05);
        pad.position.set(sd * 0.1, 0.285, 0);
        h.parent?.add(pad);
      }
    }
    return d;
  }

  // ── The stadium ──

  private buildField() {
    const r = this.root;
    // The ground round the field, then the turf's stripes (two meshes, with
    // texKit's grain), the white lines and numbers (one mesh).
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(130, 200), this.mat('#24603a', 1));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, Z(50));
    r.add(ground);
    const t = groundTint();
    const stripes = [new Flat(), new Flat()];
    for (let y = -10, i = 0; y < 110; y += 5, i++) stripes[i % 2].quad(-HW - 3, HW + 3, y, y + 5, 0, t.m);
    stripes.forEach((f, i) => {
      const m = new THREE.MeshStandardMaterial({ color: i ? '#2f8c42' : '#3a9a4c', roughness: 0.95 });
      m.map = tintTex(t.map, 1, 1);
      r.add(new THREE.Mesh(f.geo(), m));
    });
    const lines = new Flat();
    for (let y = 0; y <= 100; y += 5) lines.quad(-HW, HW, y - (y % 10 ? 0.06 : 0.1), y + (y % 10 ? 0.06 : 0.1));
    for (const y of [-10, 110]) lines.quad(-HW, HW, y - 0.15, y + 0.15);
    for (const s of [-1, 1]) lines.quad(s * HW - 0.15, s * HW + 0.15, -10, 110);
    for (let y = 1; y < 100; y++) {
      if (y % 5 === 0) continue;
      for (const x of [-UPRIGHT_X, UPRIGHT_X, -HW + 1, HW - 1]) lines.quad(x - 0.04, x + 0.04, y - 0.3, y + 0.3);
    }
    // The yard numbers, read from your end: 10, 20 ... 50 ... 20, 10.
    const dot = 0.34;
    for (let y = 10; y <= 90; y += 10) {
      const label = String(y <= 50 ? y : 100 - y);
      for (const sx of [-1, 1]) {
        const cx = sx * (HW - 9);
        [...label].forEach((ch, n) => {
          const g = DIGITS[ch];
          const x0 = cx + (n - (label.length - 1) / 2) * 6 * dot - 2.5 * dot;
          for (let row = 0; row < 7; row++)
            for (let c = 0; c < 5; c++) {
              if (g[row][c] !== '1') continue;
              // The glyph's top row is the far side.
              const yy = y + (3.5 - row) * dot;
              lines.quad(x0 + c * dot, x0 + (c + 0.9) * dot, yy - 0.45 * dot, yy + 0.45 * dot);
            }
        });
      }
    }
    r.add(new THREE.Mesh(lines.geo(), new THREE.MeshBasicMaterial({ color: '#f4f4f0' })));
    // Our own end zone (rarely seen), plain.
    const near = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, 10), this.mat('#3a2f86', 0.95));
    near.rotation.x = -Math.PI / 2;
    near.position.set(0, 0.01, Z(-5));
    r.add(near);
  }

  private postGroup = new THREE.Group();
  private buildPosts() {
    const gold = this.mat('#ffd24a', 0.4);
    const g = this.postGroup;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, BAR_H, 10), gold);
    base.position.set(0, BAR_H / 2, Z(POSTS + 1.6));
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 8), gold);
    neck.rotation.x = Math.PI / 2;
    neck.position.set(0, BAR_H, Z(POSTS + 0.8));
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, UPRIGHT_X * 2, 10), gold);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, BAR_H, Z(POSTS));
    g.add(base, neck, bar);
    for (const sx of [-1, 1]) {
      const u = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, UPRIGHT_TOP - BAR_H, 8), gold);
      u.position.set(sx * UPRIGHT_X, (BAR_H + UPRIGHT_TOP) / 2, Z(POSTS));
      g.add(u);
    }
    // The post's pad (the sponsor's colour when they're on the posts).
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.2, 14), this.mat('#4b3fa8', 0.85));
    pad.position.set(0, 1.1, Z(POSTS + 1.6));
    pad.name = 'pad';
    g.add(pad);
    this.root.add(g);
  }

  private buildStands(): Crowd {
    const r = this.root;
    const seat = new THREE.MeshStandardMaterial({ color: '#3c4170', roughness: 0.9 });
    seat.map = tintTex(seatsTint().map, 1, 1);
    const pad = new THREE.MeshStandardMaterial({ color: '#4b3fa8', roughness: 0.9 });
    pad.map = tintTex(padTint().map, 40, 1);
    const seats: Seat[] = [];
    const rows = 7;
    const STEP = 1.5;
    const RISE = 0.9;
    // A stand: one stepped box (rows as one shape) and its people.
    const stand = (len: number, at: (row: number) => { x: number; z: number; w: number; d: number; rot: number }) => {
      for (let row = 0; row < rows; row++) {
        const a = at(row);
        const b = new THREE.Mesh(boxUV(new THREE.BoxGeometry(a.w, RISE * (row + 1), a.d), 1.2), seat);
        b.position.set(a.x, (RISE * (row + 1)) / 2, a.z);
        b.rotation.y = a.rot;
        r.add(b);
      }
      return len;
    };
    for (const side of [-1, 1]) {
      stand(130, (row) => ({ x: side * (HW + 5 + row * STEP), z: Z(50), w: STEP, d: 135, rot: 0 }));
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.3, 135), pad);
      wall.position.set(side * (HW + 3.8), 0.65, Z(50));
      r.add(wall);
      // From yard 15 on (the cameras look up the field) and about half the
      // seats taken, so the crowd stays light on a phone (each person is
      // a few hundred triangles).
      for (let row = 0; row < rows; row++)
        for (let y = 15; y < 118; y += 1.5) {
          if (fract(Math.sin(y * 12.9898 + row * 78.233 + side) * 43758.5453) > 0.55) continue;
          seats.push({ x: side * (HW + 5 + row * STEP), y: RISE * (row + 1), z: Z(y + ((row % 2) * 0.6)), yaw: -side * (Math.PI / 2) });
        }
    }
    stand(60, (row) => ({ x: 0, z: Z(POSTS + 9 + row * STEP), w: 70, d: STEP, rot: 0 }));
    for (let row = 0; row < rows; row++)
      for (let x = -33; x <= 33; x += 1.4) {
        if (fract(Math.sin(x * 4.1 + row * 9.7) * 1000) > 0.6) continue;
        seats.push({ x: x + (row % 2) * 0.6, y: RISE * (row + 1), z: Z(POSTS + 9 + row * STEP), yaw: 0 });
      }
    return new Crowd(seats, PERSON * 0.95, 4);
  }

  private setScreen(text: string, color = '#0b0a14') {
    const key = `${text}|${color}`;
    if (key === this.screenText) return;
    this.screenText = key;
    const old = this.screen.material.map;
    const px = drawSign(text, color, '#ffffff', true);
    this.screen.material.map = ledTexture(px);
    this.screen.geometry.dispose();
    this.screen.geometry = new THREE.PlaneGeometry(22, (22 * px.h) / px.w);
    this.screen.material.needsUpdate = true;
    old?.dispose();
  }

  private setEndzone(word: string, color: string) {
    this.endzone.material = this.mat(color, 0.95);
    const old = this.endzoneWord.material.map;
    const px = drawSign(word, color, '#ffffff', true);
    this.endzoneWord.material.map = ledTexture(px);
    this.endzoneWord.material.needsUpdate = true;
    const w = Math.min(44, 3.6 * (px.w / px.h));
    this.endzoneWord.scale.set(w / 30, 1, 1);
    // Read from your end of the field.
    this.endzoneWord.rotation.z = 0;
    old?.dispose();
  }

  // The sponsor on the field (PK6): the post's pad and a banner under the
  // crossbar, the end zone, the big screen, boards on the sideline walls,
  // and the box for the punt.
  private setSponsor(sp: PpkSponsor | null) {
    const key = sp ? `${sp.name}|${sp.color}|${sp.sign}|${sp.posts}${sp.endzone}${sp.screen}${sp.stand}${sp.box}` : '';
    if (key === this.sponsorKey) return;
    this.sponsorKey = key;
    disposeTree(this.sponsorBits);
    this.sponsorBits.clear();
    disposeTree(this.box);
    this.box.clear();
    const pad = this.postGroup.getObjectByName('pad') as THREE.Mesh | undefined;
    if (pad) pad.material = this.mat(sp?.posts ? sp.color : '#4b3fa8', 0.85);
    this.setEndzone(sp?.endzone ? sp.sign : 'HOUND', sp?.endzone ? sp.color : '#4b3fa8');
    this.setScreen(sp?.screen ? sp.sign : 'PUNT PASS & KICK', sp?.screen ? sp.color : '#0b0a14');
    if (!sp) return;
    const sign = (w: number) => {
      const px = drawSign(sp.sign, sp.color, '#ffffff', true);
      return { map: ledTexture(px), h: (w * px.h) / px.w };
    };
    if (sp.posts) {
      const s = sign(5.2);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(5.2, s.h), new THREE.MeshBasicMaterial({ map: s.map, side: THREE.DoubleSide }));
      banner.position.set(0, BAR_H - 0.25 - s.h / 2, Z(POSTS) + 0.05);
      this.sponsorBits.add(banner);
      // On the pad, facing the field.
      const p2 = sign(1.6);
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, p2.h), new THREE.MeshBasicMaterial({ map: p2.map }));
      tag.position.set(0, 1.4, Z(POSTS + 1.6) + 0.34);
      this.sponsorBits.add(tag);
    }
    if (sp.stand) {
      // Boards along each sideline wall: one mesh, a sign a board.
      const s = sign(8);
      const quads: number[] = [];
      const uvs: number[] = [];
      for (const side of [-1, 1])
        for (let y = 5; y < 110; y += 15) {
          const x = side * (HW + 3.55);
          const z0 = Z(y);
          const z1 = Z(y + 8);
          const y0 = 0.15;
          const y1 = 0.15 + Math.min(1.1, s.h);
          // Facing the field: the near end on the screen's left on each side.
          const [za, zb] = side < 0 ? [z0, z1] : [z1, z0];
          quads.push(x, y0, za, x, y0, zb, x, y1, zb, x, y0, za, x, y1, zb, x, y1, za);
          uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      this.sponsorBits.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: s.map, side: THREE.DoubleSide })));
    }
    if (sp.box) {
      // 88 to 99, from 8 lateral (0300's a × 20, a share of the width) out.
      const x0 = (BOX.lateral / 100) * HW * 2;
      const x1 = x0 + 6;
      const fill = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, BOX.to + 1 - BOX.from), new THREE.MeshBasicMaterial({ color: sp.color, transparent: true, opacity: 0.35, depthWrite: false }));
      fill.rotation.x = -Math.PI / 2;
      fill.position.set((x0 + x1) / 2, 0.03, Z((BOX.from + BOX.to + 1) / 2));
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.PlaneGeometry(x1 - x0, BOX.to + 1 - BOX.from)),
        new THREE.LineBasicMaterial({ color: '#ffffff' }),
      );
      edge.rotation.x = -Math.PI / 2;
      edge.position.copy(fill.position).setY(0.04);
      const s = sign(5);
      const word = new THREE.Mesh(new THREE.PlaneGeometry(5, s.h), new THREE.MeshBasicMaterial({ map: s.map, transparent: true }));
      word.rotation.x = -Math.PI / 2;
      word.position.set((x0 + x1) / 2, 0.05, Z(BOX.from + 2));
      this.box.add(fill, edge, word);
    }
  }

  // ── Each frame ──

  step(dt: number, camera: THREE.PerspectiveCamera, v: PpkView) {
    this.t += dt;
    const now = Date.now();
    this.aspect = camera.aspect || 0.75;
    this.setSponsor(v.sponsor);
    this.box.visible = v.event === 'punt';
    const key = `${v.event}:${v.choice}:${v.snapAt ?? 0}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.trailPts = [];
      if (!v.snapAt) this.camSet = false;
    }
    const t = v.snapAt ? Math.max(0, (now - v.snapAt) / 1000) : 0;
    const shot = v.shot && v.shot.event === v.event ? v.shot : null;
    const shotS = shot && v.snapAt ? (shot.at - v.snapAt) / 1000 : null;
    this.ball.material = v.gold ? this.goldMat : this.ballMat;
    for (const sq of this.squads.values()) sq.begin();
    this.blobN = 0;

    let ball: BallAt;
    let cam: { pos: [number, number, number]; look: [number, number, number] };
    let flying = false;
    if (v.event === 'kick') ({ ball, cam, flying } = this.kick(v, t, shot, shotS, now));
    else if (v.event === 'punt') ({ ball, cam, flying } = this.punt(v, t, shot, shotS, now));
    else ({ ball, cam, flying } = this.pass(v, t, shot, shotS, now));

    for (const sq of this.squads.values()) sq.end();
    this.blobs.count = this.blobN;
    this.blobs.instanceMatrix.needsUpdate = true;

    this.ball.position.set(ball.x, Math.max(0.1, ball.h), Z(ball.yard));
    if (flying) {
      this.ball.rotation.x += dt * 9;
      const p = this.ball.position.clone();
      const last = this.trailPts[this.trailPts.length - 1];
      if (!last || last.distanceTo(p) > 0.6) this.trailPts.push(p);
      if (this.trailPts.length > 60) this.trailPts.shift();
    } else this.ball.rotation.set(0, 0, 0);
    this.trail.visible = this.trailPts.length > 1;
    if (this.trail.visible) this.trail.geometry.setFromPoints(this.trailPts);

    this.crowd.update(this.t, now < this.cheerUntil ? () => true : null);

    // The camera eases toward where this moment wants it.
    const k = this.camSet ? 1 - Math.exp(-dt * 4) : 1;
    this.camSet = true;
    this.camPos.lerp(this.v3.set(...cam.pos), k);
    this.camLook.lerp(this.v3.set(...cam.look), k);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    camera.updateMatrixWorld();

    // Where things are on the screen, for the rings and the pass's aim.
    const out = v.out;
    out.ball = this.toScreen(camera, this.ball.position, v);
    out.receivers = [];
    out.qb = null;
    if (v.event === 'pass') {
      out.qb = this.toScreen(camera, this.ball.position, v);
      for (const r of this.receiversNow) out.receivers.push({ depth: r.depth, at: this.toScreen(camera, this.v3.set(r.x, PERSON * 1.05, Z(r.yard)), v) });
    }
  }

  private toScreen(camera: THREE.Camera, p: THREE.Vector3, v: PpkView): ScreenPt {
    const q = p.clone().project(camera);
    return { x: ((q.x + 1) / 2) * v.w, y: ((1 - q.y) / 2) * v.h };
  }

  private aspect = 0.75;
  private blobN = 0;
  private blobM = new THREE.Matrix4();
  private put(team: 'us' | 'them', pose: PoseId, x: number, yard: number, yaw: number) {
    this.squads.get(`${team}:${pose}`)?.add(x, yard, yaw);
    if (this.blobN < 40) this.blobs.setMatrixAt(this.blobN++, this.blobM.makeTranslation(x, 0.015, Z(yard)));
  }
  private placeHero(x: number, yard: number, yaw: number) {
    this.heroG.position.set(x, 0, Z(yard));
    this.heroG.rotation.y = yaw;
    this.hero.pose(this.heroPose);
    if (this.blobN < 40) this.blobs.setMatrixAt(this.blobN++, this.blobM.makeTranslation(x, 0.015, Z(yard)));
  }
  // The hero's right hand in the world.
  private heroHand(): THREE.Vector3 {
    const h = this.hero.hand('R', new THREE.Vector3());
    this.heroG.updateMatrixWorld(true);
    return h.applyMatrix4(this.hero.g.matrixWorld);
  }
  private cheer(s = 2.2) {
    this.cheerUntil = Math.max(this.cheerUntil, Date.now() + s * 1000);
  }

  // The answer's numbers blended in over 0.3 s once it comes.
  private blend(shot: PpkShot, now: number) {
    return shot.result ? clamp01((now - shot.resultAt) / 300) : 0;
  }

  // ── The field goal ──
  private kickEnd(choice: number, outcome: string, acc: number) {
    const tol = [45, 32, 22][Math.max(0, [30, 40, 50].indexOf(choice))];
    const made = outcome === 'good' || outcome === 'middle';
    if (outcome === 'short') return { yard: POSTS - choice * 0.15, x: (acc / 100) * 2, h: 0, post: 0 };
    if (made) {
      const near = Math.abs(acc) >= tol - 5 && outcome !== 'middle';
      return { yard: POSTS, x: near ? Math.sign(acc || 1) * (UPRIGHT_X - 0.2) : (acc / tol) * 2.2, h: BAR_H + 2.6, post: near ? 2 : 0 };
    }
    const doink = Math.abs(acc) <= tol + 12;
    const sx = outcome === 'wide_left' ? -1 : 1;
    return { yard: POSTS, x: sx * (doink ? UPRIGHT_X : UPRIGHT_X + 2.2), h: BAR_H + 2.6, post: doink ? 1 : 0 };
  }

  private kick(v: PpkView, t: number, shot: PpkShot | null, shotS: number | null, now: number) {
    const spot = POSTS - v.choice;
    const LOS = spot + 7;
    const push = clamp01(t / 0.7);
    for (let i = -3; i <= 3; i++) this.put('us', 'crouch', i * 1.15, LOS - 0.5 - 0.3 * push, DOWNFIELD);
    for (let i = -3; i <= 3; i++) this.put('them', 'crouch', i * 1.15 + 0.5, LOS + 0.8 - 0.4 * push, 0);
    for (const sx of [-1, 1]) {
      const k = 0.7 * clamp01(t / 1.6);
      const x = sx * lerp(5.5, 2.4, k);
      const y = lerp(LOS + 0.5, spot + 2.5, k);
      this.put('them', t > 0 ? runFrame(t * 7) : 'crouch', x, y, yawTo(-sx * 0.5, -1));
    }
    this.put('us', 'kneel', 0.7, spot + 0.2, -Math.PI / 2);

    // When the foot meets the ball: on the ring's beat (or the swipe, if
    // late), or, with the meter, a short approach after it.
    const contact = shotS == null ? Infinity : shot!.swipe ? Math.max(shotS, KICK_BEAT_S - 0.2) : Math.max(shotS + 0.45, 0.75);
    const approach = shot?.swipe || (shotS == null && v.swipe) ? KICK_BEAT_S - 0.55 : contact - 0.45;
    const start = { x: -2.1, yard: spot - 4.3 };
    const plant = { x: -0.45, yard: spot - 0.5 };
    const p = this.heroPose;
    let hx = start.x;
    let hy = start.yard;
    let yaw = yawTo(plant.x - start.x, plant.yard - start.yard);
    if (t < approach || !v.snapAt) {
      ready(p);
      p.handL.set(0.25, 0.45, 0.02);
      p.handR.set(-0.25, 0.45, 0.02);
    } else if (t < contact) {
      const k = clamp01((t - approach) / Math.max(0.2, Math.min(contact, approach + 0.55) - approach));
      hx = lerp(start.x, plant.x, k);
      hy = lerp(start.yard, plant.yard, k);
      if (k < 1) runPose(p, k * 4.2, 0.8);
      else {
        ready(p);
        p.footL.set(0.12, DUNKER.ankle, 0.1);
        p.footR.set(-0.12, DUNKER.ankle, -0.18);
      }
    } else {
      const s = clamp01((t - contact) / 0.35);
      hx = plant.x + 0.2 * s;
      hy = plant.yard + 0.3 * s;
      yaw = lerp(yaw, DOWNFIELD, s);
      ready(p);
      p.lean = -0.15;
      p.footL.set(0.1, DUNKER.ankle, 0.05);
      p.footR.set(-0.08, DUNKER.ankle + 0.48 * Math.sin(Math.min(1, s * 1.2) * Math.PI * 0.6), lerp(-0.2, 0.42, s));
      p.handL.set(0.32, 0.55, 0.05);
      p.handR.set(-0.3, 0.5, -0.02);
    }
    this.placeHero(hx, hy, yaw);

    // The ball: snapped, held, kicked.
    let ball: BallAt;
    let flying = false;
    const held = { x: 0, yard: spot, h: 0.18 };
    if (!v.snapAt || t <= 0) ball = { x: 0, yard: LOS - 0.3, h: 0.15 };
    else if (t < 0.4) {
      const k = t / 0.4;
      ball = { x: lerp(0, 0.4, k), yard: lerp(LOS - 0.3, spot + 0.4, k), h: 0.2 + 0.6 * Math.sin(Math.PI * k) + 0.3 * k };
    } else if (t < 0.55) {
      const k = (t - 0.4) / 0.15;
      ball = { x: lerp(0.4, 0, k), yard: lerp(spot + 0.4, spot, k), h: lerp(0.5, held.h, k) };
    } else ball = held;
    let cam: { pos: [number, number, number]; look: [number, number, number] } = { pos: [-1.2, 2.5, Z(spot - 10)], look: [0, 3.6, Z(POSTS)] };
    if (shot && t >= contact) {
      flying = true;
      const F = 1.0 + v.choice / 45;
      const g = shot.guess.event === 'kick' ? shot.guess.outcome : 'good';
      const real = shot.result ? String(shot.result.outcome ?? (shot.result.made ? 'good' : 'short')) : g;
      const a = this.kickEnd(v.choice, g, shot.accuracy);
      const b = this.kickEnd(v.choice, real, shot.accuracy);
      const bl = this.blend(shot, now);
      const end = { yard: lerp(a.yard, b.yard, bl), x: lerp(a.x, b.x, bl), h: lerp(a.h, b.h, bl) };
      const post = bl > 0.5 ? b.post : a.post;
      const k = (t - contact) / F;
      const apex = 3 + v.choice * 0.12;
      if (k < 1) {
        ball = { yard: lerp(spot, end.yard, k), x: end.x * k, h: lerp(held.h, end.h, k) + apex * 4 * k * (1 - k) };
      } else {
        const s = Math.min(1.2, (t - contact - F) / 0.7);
        if (end.h === 0) ball = { yard: end.yard + 2 * s, x: end.x, h: 0.12 };
        else if (post === 1) ball = { yard: end.yard - 3 * s, x: end.x + Math.sign(end.x) * 0.8 * s, h: Math.max(0.12, end.h * (1 - s) + 1.5 * Math.sin(Math.PI * Math.min(1, s)) * (1 - s)) };
        else if (post === 2) ball = { yard: end.yard + 2 * s, x: end.x - Math.sign(end.x) * 0.5 * s, h: Math.max(0.12, end.h - 3 * s) };
        else ball = { yard: end.yard + 8 * s, x: end.x * (1 + 0.3 * s), h: Math.max(0.12, end.h + 2 * s - 5 * s * s) };
        if (shot.result && (real === 'good' || real === 'middle') && s < 0.1) this.cheer();
      }
      const ky = Math.min(ball.yard - 8, POSTS - 17);
      cam = { pos: [ball.x * 0.4 - 0.6, Math.max(2.6, Math.min(ball.h, 9) * 0.5 + 2.2), Z(ky)], look: [lerp(ball.x, 0, 0.4), lerp(ball.h, BAR_H + 2, 0.5), Z(lerp(ball.yard, POSTS, 0.5))] };
    }
    return { ball, cam, flying };
  }

  // ── The punt ──
  private puntEnd(g: Guess | Record<string, any>) {
    const landing = Number((g as any).landing ?? 70);
    const spot = Number((g as any).spot ?? landing);
    const lateral = Number((g as any).lateral ?? 0);
    return { landing, spot, x: (lateral / 100) * HW * 2 };
  }

  private punt(v: PpkView, t: number, shot: PpkShot | null, shotS: number | null, now: number) {
    const SPOT = 35;
    const LOS = SPOT + 13;
    for (let i = -3; i <= 3; i++) this.put('us', 'crouch', i * 1.2, LOS - 0.5, DOWNFIELD);
    for (let i = -3; i <= 3; i++) this.put('them', 'crouch', i * 1.2 + 0.5, LOS + 0.8, 0);
    const contact = shotS == null ? Infinity : shot!.swipe ? Math.max(shotS, PUNT_BEAT_S - 0.2) : Math.max(shotS + 0.5, 0.8);
    // The gunners, off once the ball's away.
    const run = Number.isFinite(contact) ? Math.max(0, t - contact) : 0;
    for (const sx of [-1, 1]) this.put('us', run > 0 ? runFrame(run * 9) : 'crouch', sx * 20, LOS - 0.5 + run * 9, DOWNFIELD);
    let end = { landing: 75, spot: 75, x: 0 };
    let bl = 0;
    if (shot) {
      const a = this.puntEnd(shot.guess);
      const b = shot.result ? this.puntEnd(shot.result) : a;
      bl = this.blend(shot, now);
      end = { landing: lerp(a.landing, b.landing, bl), spot: lerp(a.spot, b.spot, bl), x: lerp(a.x, b.x, bl) };
    }
    // Their returner waits under it.
    this.put('them', 'ready', end.x * 0.6, Math.min(97, Math.max(LOS + 20, end.landing + 2)), 0);

    const p = this.heroPose;
    let hy = SPOT;
    if (!v.snapAt || t < 0.55) {
      ready(p);
      p.handL.set(0.12, 0.5, 0.2);
      p.handR.set(-0.12, 0.5, 0.2);
    } else if (t < contact) {
      // The catch, then a step into it.
      const k = clamp01((t - 0.6) / Math.max(0.3, Math.min(contact, PUNT_BEAT_S) - 0.6));
      hy = SPOT + 1.2 * ease(k);
      ready(p);
      p.lean = 0.1;
      p.handL.set(0.08, 0.52, 0.22);
      p.handR.set(-0.08, 0.52, 0.22);
      p.footR.set(-0.1, DUNKER.ankle + 0.05 * Math.sin(k * Math.PI), lerp(-0.05, 0.15, k));
    } else {
      const s = clamp01((t - contact) / 0.4);
      hy = SPOT + 1.2 + 0.4 * s;
      ready(p);
      p.lean = -0.28 * s;
      p.footL.set(0.1, DUNKER.ankle, 0.02);
      p.footR.set(-0.07, DUNKER.ankle + 0.7 * Math.sin(Math.min(1, s * 1.1) * Math.PI * 0.55), lerp(-0.1, 0.32, s));
      p.handL.set(0.3, 0.62, 0.15);
      p.handR.set(-0.28, 0.58, 0.05);
    }
    this.placeHero(0, hy, DOWNFIELD);

    let ball: BallAt;
    let flying = false;
    let cam: { pos: [number, number, number]; look: [number, number, number] } = { pos: [0, 3.2, Z(SPOT - 9)], look: [0, 3, Z(62)] };
    if (!v.snapAt || t <= 0) ball = { x: 0, yard: LOS - 0.3, h: 0.15 };
    else if (t < 0.55) {
      const k = t / 0.55;
      ball = { x: 0, yard: lerp(LOS - 0.3, SPOT + 0.3, k), h: 0.2 + 0.9 * k + 0.5 * Math.sin(Math.PI * k) };
    } else if (t < contact) {
      const h = this.heroHand();
      ball = { x: h.x, yard: -h.z + 0.15, h: h.y };
    } else {
      flying = true;
      const from = { x: 0, yard: hy + 0.4, h: 1.0 };
      const carry = end.landing - from.yard;
      const F = 2.0 + Math.max(10, carry) / 60;
      const k = (t - contact) / F;
      const apex = 9 + Math.max(10, carry) * 0.2;
      if (k < 1) ball = { x: end.x * k, yard: lerp(from.yard, end.landing, k), h: lerp(from.h, 0.12, k) + apex * 4 * k * (1 - k) };
      else {
        // Three hops, each lower, then it rolls to where it stops.
        const b = clamp01((t - contact - F) / 1.1);
        const e = ease(b);
        const hop = Math.abs(Math.sin(Math.PI * Math.min(b * 3.2, 3))) * Math.pow(1 - b, 2) * 1.6;
        const stop = end.landing >= 100 ? end.landing : end.spot;
        ball = { x: end.x, yard: Math.min(108, lerp(end.landing, stop, e)), h: 0.12 + hop };
        flying = b < 1;
        if (shot?.result && b > 0.95 && b < 1) {
          const sp = Number(shot.result.spot ?? 0);
          if (sp >= 90 || shot.result.box) this.cheer(1.6);
        }
      }
      cam = {
        pos: [ball.x * 0.5, Math.max(4.5, Math.min(ball.h, 26) * 0.6 + 4), Z(Math.max(SPOT - 9, ball.yard - 15))],
        look: [ball.x, Math.max(1, ball.h * 0.8), Z(ball.yard + 4)],
      };
    }
    return { ball, cam, flying };
  }

  // ── The pass ──
  private receiversNow: { depth: number; x: number; yard: number }[] = [];

  private pass(v: PpkView, t: number, shot: PpkShot | null, shotS: number | null, now: number) {
    const SPOT = 30;
    const X = (share: number) => (share - 0.5) * HW * 2;
    const outcomeOf = (r: Record<string, any> | null): PassOutcome =>
      r ? (r.complete ? 'complete' : r.outcome === 'short' ? 'short' : r.outcome === 'overthrown' ? 'overthrown' : 'wide') : 'complete';
    let thrown: { at: number; depth: number; outcome: PassOutcome } | null = null;
    if (shot && shotS != null) {
      const g = shot.guess.event === 'pass' ? (shot.guess.outcome as PassOutcome) : 'complete';
      thrown = { at: shotS, depth: shot.choice, outcome: shot.result ? outcomeOf(shot.result) : g };
    }
    const tt = v.snapAt ? t : 0;
    const f = passFrame(SPOT, tt, thrown, 1.0);
    const before = passFrame(SPOT, Math.max(0, tt - 0.06), thrown, 1.0);
    // The lines.
    for (let i = -2; i <= 2; i++) this.put('us', 'crouch', i * 1.15, SPOT + 0.3 - 0.4 * clamp01(tt / 0.8), DOWNFIELD);
    for (let i = -2; i <= 1; i++) this.put('them', 'crouch', i * 1.3 + 0.6, SPOT + 1.4 - 0.6 * clamp01(tt / 0.8), 0);
    this.receiversNow = [];
    f.receivers.forEach((r, i) => {
      const b = before.receivers[i].at;
      const dx = X(r.at.x) - X(b.x);
      const dy = r.at.yard - b.yard;
      const moving = Math.hypot(dx, dy) > 0.02;
      this.put('us', moving && tt > 0 ? runFrame(tt * 14) : 'ready', X(r.at.x), r.at.yard, moving ? yawTo(dx, dy) : DOWNFIELD);
      this.receiversNow.push({ depth: r.depth, x: X(r.at.x), yard: r.at.yard });
    });
    f.defenders.forEach((d, i) => {
      const b = before.defenders[i];
      const dx = X(d.x) - X(b.x);
      const dy = d.yard - b.yard;
      const moving = Math.hypot(dx, dy) > 0.02;
      this.put('them', moving && tt > 0 ? runFrame(tt * 13 + i) : 'ready', X(d.x), d.yard, moving ? yawTo(dx, dy) : 0);
    });

    // The quarterback: under centre, the drop, set, the throw.
    const p = this.heroPose;
    const qbY = f.qb.yard;
    let yaw = DOWNFIELD;
    const sinceThrow = thrown ? tt - thrown.at : -1;
    if (!v.snapAt) {
      crouch(p);
      p.handR.set(-0.06, 0.4, 0.22);
      p.handL.set(0.06, 0.4, 0.22);
    } else if (tt < 0.6 && sinceThrow < 0) {
      runPose(p, tt * 5, 0.6);
      p.handR.set(-0.1, 0.6, 0.12);
      p.handL.set(0.1, 0.58, 0.14);
    } else {
      ready(p);
      p.lean = 0.05;
      if (sinceThrow < 0) {
        p.handR.set(-0.14, 0.72, -0.02);
        p.handL.set(0.1, 0.62, 0.15);
      } else {
        const s = clamp01(sinceThrow / 0.3);
        p.twist = -0.3 * (1 - s);
        p.handR.set(-0.1, lerp(0.82, 0.55, s), lerp(-0.1, 0.35, s));
        p.handL.set(0.18, 0.5, 0.1);
      }
      if (thrown) {
        const r = f.to;
        yaw = lerp(DOWNFIELD, yawTo(X(r.x), r.yard - qbY), clamp01(1 - Math.max(0, sinceThrow - 0.4)));
      }
    }
    this.placeHero(0, qbY, yaw);

    let ball: BallAt;
    let flying = false;
    let cam: { pos: [number, number, number]; look: [number, number, number] } = { pos: [0, 7.5, Z(SPOT - 12)], look: [0, 0, Z(SPOT + 20)] };
    if (!v.snapAt) ball = { x: 0, yard: SPOT + 0.2, h: 0.15 };
    else if (f.flightK != null) {
      flying = true;
      const k = f.flightK;
      const depth = thrown!.depth;
      const endH = thrown!.outcome === 'complete' ? 1.5 : 0.2;
      ball = { x: lerp(0, X(f.to.x), k), yard: lerp(qbY, f.to.yard, k), h: lerp(2.0, endH, k) + (1.5 + depth * 0.13) * 4 * k * (1 - k) };
      cam = { pos: [ball.x * 0.4, 7, Z(Math.max(SPOT - 12, ball.yard - 16))], look: [ball.x, ball.h * 0.5, Z(ball.yard + 5)] };
    } else if (thrown && sinceThrow >= 0) {
      const caught = f.receivers.find((r) => r.ball);
      if (caught) {
        ball = { x: X(caught.at.x), yard: caught.at.yard - 0.2, h: 1.25 };
        if (shot?.result && sinceThrow < 1.15) this.cheer(1.6);
      } else ball = { x: X(f.to.x), yard: f.to.yard + Math.min(2, (sinceThrow - 1) * 3), h: 0.12 + Math.max(0, 0.6 - (sinceThrow - 1)) * 0.6 };
      cam = { pos: [ball.x * 0.4, 6.5, Z(ball.yard - 15)], look: [ball.x, 1, Z(ball.yard + 3)] };
    } else {
      const h = this.heroHand();
      ball = { x: h.x, yard: -h.z, h: h.y };
    }
    // Reading the field: high and back enough that the quarterback and all
    // three receivers are on the screen, wider still on a narrow one.
    // In Swipe mode it's there from before the snap, so it never swings
    // while you read.
    if ((v.snapAt || v.swipe) && !thrown) {
      const k = Math.max(1, Math.min(1.6, 0.75 / this.aspect));
      cam = { pos: [0, 24 * k, Z(SPOT - 28 * k)], look: [0, 0, Z(SPOT + 16)] };
    }
    return { ball, cam, flying };
  }

  dispose() {
    disposeTree(this.root);
    this.mats.forEach((m) => m.dispose());
  }
}

export const RECEIVER_DEPTHS = PASS_ROUTE_DEPTHS;
