import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { drawGlyph, drawSign, SMOOTH_PX, type Pixels } from '../components/lanes/ledBoard';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { DUNKER, dunkerStand, makeDunker, type Dunker } from '../three/golfer3d';
import type { GolferPref } from '../three/golferPref';
import { HorseWorld, type HorseView3D } from '../horse3d/horseWorld';
import { RIM, fovFor, type V3 } from '../horse3d/geom';
import { CAR_Z, DEFAULT_DUNK_RULES, RUN_FROM_Z, RUN_MS, SLAM_MS, apexFt, dunkDef, hangMs, leadMs, madeDunk, takeZ, type DunkDef, type DunkId } from './rules';
import type { DunkView } from './geom';

export type { DunkView };

// Hound Dunk in 3D (Steve, Dec 2026: "make the dunks, when the time comes,
// as realistic as possible"): plain three.js, loaded only behind HAS_3D
// through Dunk3D.tsx's React Three Fiber canvas. H-O-R-S-E's gym
// (horse3d/horseWorld.ts: the maple floor and its lines, the painted lane,
// the basket with its glass, rim and net, the stand full of fans behind it,
// the scoreboard over the baseline, the textures), built without the street,
// with HOUND and SLAM DUNK on the far wall. On top of it: five hound judges
// at a table on the left sideline with their cards, a stand of fans behind
// them, the sponsor's car parked in the lane once it's unlocked (their
// colour, their name on its doors), and the sponsor's placements (their name
// at centre court, banners from the rafters), as the 3-Point Contest has them.
//
// The dunker is the golf games' pick: your hound (it runs on four legs with
// the ball in its mouth, rears up as it jumps and dunks with its front
// paws), or a man or a woman (golfer3d.ts's makeDunker: every limb two
// segments of a fixed length laid by IK, so nothing stretches). Everything is
// a function of the screen's times (DunkView, Date.now() ms) and rules.ts's
// timing: the run-up from the top of the key (RUN_FROM_Z) arriving at the
// take-off spot (takeZ) at t0 + RUN_MS; the jump at takeAt from wherever
// they are (early leaves from farther out and lands short, late has run on
// and goes up under the rim); the flight over hangMs, rising to apexFt; each
// move as its swipe lands (late or off when it was missed); the slam over
// the last 300 ms to landAt: through the rim on a make (the net snaps, the
// dunker hangs on the rim, then drops), off it on a miss.
//
// The camera: behind the dunker on the run-up, swinging round to a low
// side-on broadcast angle for the jump, in close on the rim for the slam,
// out to the judges for the cards, and back behind the top of the key when
// idle. The swipe prompts are the screen's, never the world's.

const std = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const hash = (i: number) => ((i * 2654435761) % 1000) / 1000;

// The person is 6 ft 2 in; the hound is drawn 2.6 times its model.
const PH = 6.2;
const HS = 2.6;
const BALL_R = 0.4;
// The slam: the last 300 ms before landAt, from the last swipe's beat.
const SLAM = SLAM_MS;
// Made: hanging on the rim, then the drop.
const HANG = 520;

// ── The choreography, in the person's units (1 = their height), the
// dunker's own frame: x to their left, y up, z toward the rim ──

type Hold = 'B' | 'L' | 'R';
type P3 = [number, number, number];
type LegSet = { l: P3; r: P3; hip: number };

const LEGS: Record<string, LegSet> = {
  stand: { l: [0.085, 0.045, 0], r: [-0.085, 0.045, 0], hip: 0.52 },
  crouch: { l: [0.095, 0.045, 0.03], r: [-0.095, 0.045, 0.03], hip: 0.42 },
  drive: { l: [0.07, 0.05, -0.15], r: [-0.08, 0.31, 0.1], hip: 0.525 },
  hang: { l: [0.08, 0.13, -0.09], r: [-0.08, 0.17, -0.03], hip: 0.525 },
  tuck: { l: [0.09, 0.37, -0.07], r: [-0.09, 0.39, -0.04], hip: 0.525 },
  kick: { l: [0.09, 0.25, -0.2], r: [-0.09, 0.22, -0.17], hip: 0.525 },
  split: { l: [0.085, 0.16, -0.24], r: [-0.085, 0.27, 0.2], hip: 0.525 },
  legsup: { l: [0.1, 0.4, 0.08], r: [-0.08, 0.15, -0.13], hip: 0.525 },
  rim: { l: [0.075, 0.07, 0.07], r: [-0.075, 0.08, 0.04], hip: 0.525 },
};

interface Key {
  ball: P3;
  hold: Hold;
  free?: P3; // the other hand, when one hand has the ball
  yaw: number;
  lean: number;
  look: number;
  legs: string;
}

const CHEST: P3 = [0, 0.62, 0.15];
const OVER: P3 = [0, 1.15, 0.09];
const COCK2: P3 = [0, 1.12, -0.07];
const k = (ball: P3, hold: Hold, o: Partial<Key> = {}): Key => ({ ball, hold, yaw: 0, lean: -0.05, look: -0.3, legs: 'hang', ...o });

// Each dunk: the pose it rises into, then one after each swipe in the air.
const DANCE: Record<DunkId, Key[]> = {
  slam: [k(OVER, 'B', { lean: -0.1 }), k(COCK2, 'B', { lean: -0.25, look: -0.45 })],
  tomahawk: [
    k(OVER, 'B', { lean: -0.1 }),
    k([-0.07, 1.07, -0.17], 'R', { free: [0.21, 0.93, 0.22], lean: -0.25, yaw: 0.3, look: -0.4 }),
    k([-0.05, 1.16, -0.05], 'R', { free: [0.22, 0.85, 0.18], lean: -0.15, yaw: 0.2, look: -0.4 }),
  ],
  reverse: [
    k(CHEST, 'B', { legs: 'hang' }),
    k([0, 0.78, 0.13], 'B', { yaw: -Math.PI, look: -0.1 }),
    k([0, 1.13, -0.1], 'B', { yaw: -Math.PI, lean: -0.32, look: -0.7 }),
  ],
  windmill: [
    k([0, 1.1, 0.13], 'B', { lean: -0.05 }),
    k([-0.15, 1.11, -0.1], 'R', { free: [0.27, 0.86, 0.06], lean: -0.15, look: -0.35 }),
  ],
  legs: [
    k(CHEST, 'B', { legs: 'hang' }),
    k([-0.02, 0.43, 0.13], 'R', { free: [0.22, 0.6, 0.12], legs: 'legsup', lean: 0.45, look: 0.45 }),
    k([0.06, 1.14, 0.07], 'L', { free: [-0.22, 0.85, 0.1], lean: -0.05 }),
    k([0.06, 1.12, -0.07], 'L', { free: [-0.22, 0.85, 0.1], lean: -0.2, look: -0.45 }),
  ],
  spin: [
    k(CHEST, 'B', { legs: 'tuck', look: -0.1 }),
    k([0, 0.7, 0.14], 'B', { yaw: Math.PI, legs: 'tuck', look: 0 }),
    k(OVER, 'B', { yaw: Math.PI * 2, lean: -0.1 }),
    k(COCK2, 'B', { yaw: Math.PI * 2, lean: -0.25, look: -0.45 }),
  ],
  ft: [
    k([-0.07, 0.96, 0.2], 'R', { free: [0.23, 0.8, 0.14], legs: 'split', lean: 0.05, look: -0.2 }),
    k([-0.05, 1.19, 0.13], 'R', { free: [0.25, 0.86, 0.1], legs: 'split', lean: -0.1, look: -0.35 }),
    k([-0.05, 1.14, -0.08], 'R', { free: [0.24, 0.85, 0.1], legs: 'hang', lean: -0.25, look: -0.45 }),
  ],
};

// The windmill's arm: a full turn round the right shoulder, forward, down,
// back and up over the top.
const MILL_C: P3 = [-0.14, 0.83, 0];
const MILL_R = 0.33;
const millAt = (a: number): P3 => [MILL_C[0], MILL_C[1] + Math.cos(a) * MILL_R, MILL_C[2] + Math.sin(a) * MILL_R];

const lerpP = (a: P3, b: P3, t: number): P3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// One frame's pose for the dunker, in the person's units.
interface Pose {
  ball: P3;
  hold: Hold | null; // null: the ball is loose (dribbled, thrown, through the net)
  free: P3 | null;
  yaw: number;
  lean: number;
  look: number;
  legs: LegSet;
  toe: number;
}

const legMix = (a: LegSet, b: LegSet, t: number): LegSet => ({ l: lerpP(a.l, b.l, t), r: lerpP(a.r, b.r, t), hip: mix(a.hip, b.hip, t) });

// ── The flight, worked out once per dunk from the view ──

interface Plan {
  key: string;
  d: DunkDef;
  car: boolean;
  beat: number;
  t0: number;
  takeAt: number;
  landAt: number;
  T: number;
  R: number; // the rise: to the top of the jump on the first beat (leadMs)
  z0: number;
  z1: number;
  A: number;
  made: boolean;
  miss: 'short' | 'under' | 'clang' | null;
  moves: (number | null)[];
  off: boolean[];
}

// The run-up: speeding up over the first 30%, then flat out.
const ACC = 0.3;
const runF = (p: number) => (p <= 0 ? 0 : p < ACC ? (p * p) / (2 * ACC) / (1 - ACC / 2) : (p - ACC / 2) / (1 - ACC / 2));

export class DunkWorld extends HorseWorld {
  private dunker: Dunker | null = null;
  private dPose = dunkerStand();
  private houndLift = 0;
  private plan: Plan | null = null;
  private lastPhase: DunkView['phase'] = 'idle';
  private idleSince = 0;
  private restFrom = { x: 0, z: RUN_FROM_Z };
  private lastPos = { x: 0, z: RUN_FROM_Z };
  private snapped = false;
  private camTarget = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  private rim: THREE.Object3D[] = [];
  // The take-off spot on the floor: it lights up as the dunker gets there,
  // green on the beat (Steve, Dec 2026: "it's hard to know when to jump").
  private takeMark = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.5, 48),
    new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  private takeDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 32),
    new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  private rimShake = 0;
  private rimBend = 0;
  private netT = -1e9; // when the ball went through
  private cheerT = 0;
  private cheerFrac = 0;
  private landedKey = '';
  // The car.
  private car = new THREE.Group();
  private carPaint = new THREE.MeshStandardMaterial({ color: '#0a8f6a', roughness: 0.32, metalness: 0.35 });
  private carSigns: THREE.Mesh[] = [];
  private carSignKey = '';
  // The judges.
  private judges: { g: THREE.Group; arm: THREE.Group; card: THREE.Mesh; head: THREE.Group }[] = [];
  private cardTex = new Map<string, THREE.Texture>();
  private cardKey = '';
  private cardsAt = 0;
  // The sideline stand behind the judges.
  private side!: THREE.InstancedMesh;
  private sideBase: { x: number; y: number; z: number; k: number }[] = [];
  // The sponsor's court and rafters.
  private sponsorKey = '';
  private sponsorGroup = new THREE.Group();
  private banners: THREE.Group[] = [];
  private boardKeyD = '';
  private tq = new THREE.Quaternion();
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private v4 = new THREE.Vector3();

  constructor(look: HoundLook) {
    super(look, {
      street: false,
      banners: [
        ['HOUND', '#6b4ad6'],
        ['SLAM DUNK', '#c8102e'],
      ],
    });
    // H-O-R-S-E's own pieces stay out of this game.
    for (const o of [this.spotRing, this.ghost, this.trail, this.flash, this.chair]) o.visible = false;
    for (const m of this.farRings.values()) m.visible = false;
    this.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && !Array.isArray(m) && m.blending === THREE.AdditiveBlending) o.visible = false;
    });
    // The rim and its neck, so a dunk can shake and bend them.
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const near = Math.abs(m.position.y - RIM.y) < 0.01;
      if (near && m.geometry instanceof THREE.TorusGeometry && Math.abs(m.position.z - RIM.z) < 0.01) this.rim.push(m);
      else if (near && m.geometry instanceof THREE.BoxGeometry && m.position.z < RIM.z && m.position.z > 4) this.rim.push(m);
    });
    for (const r of this.rim) r.userData.base = { y: r.position.y, z: r.position.z, rx: r.rotation.x };
    this.hound.g.scale.setScalar(HS);
    this.buildCar();
    this.buildJudges();
    this.buildSideStand();
    for (const m of [this.takeMark, this.takeDot]) {
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, 0.035, 10);
      m.renderOrder = 2;
      m.visible = false;
      this.root.add(m);
    }
    this.root.add(this.sponsorGroup);
    this.setBoard(['DUNK 1 OF 3', 'SCORE 0']);
  }

  // ── Who dunks ──

  setShooter(p: GolferPref) {
    const key = p.kind === 'hound' ? 'hound' : `${p.kind}:${p.tone}`;
    if (key === this.personKey) return;
    this.personKey = key;
    if (this.dunker) {
      this.root.remove(this.dunker.g);
      disposeTree(this.dunker.g);
      this.dunker = null;
    }
    this.hound.g.visible = p.kind === 'hound';
    if (p.kind !== 'hound') {
      this.dunker = makeDunker(p.tone, p.kind);
      this.dunker.g.scale.setScalar(PH);
      this.root.add(this.dunker.g);
    }
  }

  // ── The car: a stylised coupe in the sponsor's colour ──

  private buildCar() {
    const L = CAR_Z[1] - CAR_Z[0];
    const W = 5.2;
    // Its side, nose (s = 0) toward the rim: low ends, so a tucked jump clears it.
    const s = new THREE.Shape();
    s.moveTo(0, 0.95);
    s.lineTo(0.05, 1.75);
    s.quadraticCurveTo(0.2, 2.15, 0.9, 2.2);
    s.lineTo(3.1, 2.45);
    s.quadraticCurveTo(4.1, 3.55, 5.0, 3.62);
    s.lineTo(6.7, 3.6);
    s.quadraticCurveTo(7.6, 3.5, 8.35, 2.6);
    s.lineTo(9.55, 2.45);
    s.quadraticCurveTo(L, 2.35, L, 1.75);
    s.lineTo(L, 0.95);
    s.lineTo(8.95, 0.95);
    s.absarc(7.95, 1.05, 1.0, 0, Math.PI, false);
    s.lineTo(3.05, 0.95);
    s.absarc(2.05, 1.05, 1.0, 0, Math.PI, false);
    s.lineTo(0, 0.95);
    const body = new THREE.ExtrudeGeometry(s, { depth: W - 0.5, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.22, bevelSegments: 3, curveSegments: 10 });
    body.translate(0, 0, -(W - 0.5) / 2);
    body.rotateY(-Math.PI / 2);
    const paint = new THREE.Mesh(body, this.carPaint);
    // The glass: side windows and the windscreen, a touch proud of the body.
    const gs = new THREE.Shape();
    gs.moveTo(3.45, 2.55);
    gs.quadraticCurveTo(4.25, 3.4, 5.05, 3.45);
    gs.lineTo(6.65, 3.43);
    gs.quadraticCurveTo(7.35, 3.35, 7.95, 2.68);
    gs.lineTo(3.45, 2.55);
    const glassGeo = new THREE.ExtrudeGeometry(gs, { depth: W + 0.02, bevelEnabled: false, curveSegments: 8 });
    glassGeo.translate(0, 0, -(W + 0.02) / 2);
    glassGeo.rotateY(-Math.PI / 2);
    const glass = new THREE.Mesh(glassGeo, new THREE.MeshStandardMaterial({ color: '#1a2233', roughness: 0.1, metalness: 0.5 }));
    // The pillar between the windows.
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(W + 0.06, 0.95, 0.25), this.carPaint);
    pillar.position.set(0, 3.0, 5.6);
    this.car.add(paint, glass, pillar);
    // Wheels: tyres and silver rims.
    const tyre = new THREE.CylinderGeometry(0.92, 0.92, 0.7, 20);
    tyre.rotateZ(Math.PI / 2);
    const hub = new THREE.CylinderGeometry(0.5, 0.5, 0.74, 14);
    hub.rotateZ(Math.PI / 2);
    const tyreM = std('#15161a', 0.85);
    const hubM = new THREE.MeshStandardMaterial({ color: '#d5d9e2', roughness: 0.25, metalness: 0.8 });
    for (const zz of [2.05, 7.95])
      for (const sx of [-1, 1]) {
        const t = new THREE.Mesh(tyre, tyreM);
        t.position.set(sx * (W / 2 - 0.15), 0.92, zz);
        const h = new THREE.Mesh(hub, hubM);
        h.position.copy(t.position);
        this.car.add(t, h);
      }
    // Lights.
    const head = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
    const tail = new THREE.MeshBasicMaterial({ color: '#e0303a' });
    for (const sx of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.32, 0.1), head);
      hl.position.set(sx * 1.7, 1.85, -0.2);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.3, 0.1), tail);
      tl.position.set(sx * 1.7, 1.95, L + 0.2);
      this.car.add(hl, tl);
    }
    this.car.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.car.position.set(0, 0, CAR_Z[0]);
    this.car.visible = false;
    this.root.add(this.car);
  }

  // The car's top (feet), so a jump over it can be checked and a short one
  // lands on it.
  private carTop(z: number): number {
    const s = z - CAR_Z[0];
    if (!this.car.visible || s < -0.3 || s > CAR_Z[1] - CAR_Z[0] + 0.3) return 0;
    if (s < 3.1) return mix(2.2, 2.45, clamp01(s / 3.1));
    if (s < 8.35) return 3.62;
    return 2.45;
  }

  private setCar(shown: boolean, sp: DunkView['sponsor']) {
    this.car.visible = shown;
    const color = sp && /^#[0-9a-f]{6}$/i.test(sp.color) ? sp.color : '#c8102e';
    const text = ((sp?.sign || sp?.name || 'HOUND').trim().toUpperCase().slice(0, 18) || 'HOUND');
    const key = `${color}|${text}`;
    if (key === this.carSignKey) return;
    this.carSignKey = key;
    this.carPaint.color.set(color);
    for (const m of this.carSigns) {
      this.car.remove(m);
      disposeTree(m);
    }
    this.carSigns = [];
    // Their name on both doors and across the hood.
    const px = drawSign(text, color, '#ffffff', true);
    const dots = px.w / (px.k ?? 1);
    const w = Math.min(5.4, (1.0 * dots) / 11 + 0.4);
    const h = (w * px.h) / px.w;
    const L = CAR_Z[1] - CAR_Z[0];
    const tex = ledTexture(px);
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 }));
      m.position.set(sx * (2.6 + 0.03), 1.7, L / 2);
      m.rotation.y = (sx * Math.PI) / 2;
      this.car.add(m);
      this.carSigns.push(m);
    }
  }

  // ── The judges: five hounds at a table on the left sideline ──

  private buildJudges() {
    const coats: [string, string, string][] = [
      ['#c98b4a', '#6a4422', '#f1d7b0'],
      ['#3b3430', '#1c1815', '#d9c9b8'],
      ['#f2e6d0', '#b08a5a', '#ffffff'],
      ['#9a6a3a', '#4a2f1a', '#e8cba0'],
      ['#7d7f8a', '#3d3f48', '#e6e6ea'],
    ];
    const X = -29;
    const Z0 = 13;
    const g = new THREE.Group();
    // The table: a long top, a skirt in Hound purple with JUDGES on it.
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 15), std('#e8e6ee', 0.5));
    top.position.set(X + 0.6, 2.6, Z0 + 6);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.45, 15), std('#6b4ad6', 0.7));
    skirt.position.set(X + 2.1, 1.25, Z0 + 6);
    g.add(top, skirt);
    const px = drawSign('JUDGES', '#6b4ad6', '#ffffff', true);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, (6 * px.h) / px.w), new THREE.MeshBasicMaterial({ map: ledTexture(px) }));
    sign.position.set(X + 2.22, 1.4, Z0 + 6);
    sign.rotation.y = Math.PI / 2;
    g.add(sign);
    // Shared shapes for the five.
    const bodyGeo = new THREE.CapsuleGeometry(0.62, 0.9, 6, 12);
    const headGeo = new THREE.SphereGeometry(0.55, 16, 12);
    const snoutGeo = new THREE.CapsuleGeometry(0.22, 0.3, 4, 10);
    snoutGeo.rotateX(Math.PI / 2);
    const noseGeo = new THREE.SphereGeometry(0.12, 10, 8);
    const eyeGeo = new THREE.SphereGeometry(0.1, 10, 8);
    const pupilGeo = new THREE.SphereGeometry(0.06, 8, 6);
    const earGeo = new THREE.CapsuleGeometry(0.14, 0.55, 4, 8);
    const armGeo = new THREE.CylinderGeometry(0.15, 0.13, 1.3, 8);
    armGeo.translate(0, 0.65, 0);
    const pawGeo = new THREE.SphereGeometry(0.18, 8, 6);
    const cardGeo = new THREE.PlaneGeometry(2.0, 1.5);
    const ink = std('#1b1612', 0.4);
    const white = std('#ffffff', 0.3);
    const tie = std('#c8102e', 0.6);
    const tieGeo = new THREE.ConeGeometry(0.16, 0.7, 4);
    tieGeo.rotateX(Math.PI);
    coats.forEach(([coat, dark, light], i) => {
      const j = new THREE.Group();
      j.position.set(X - 0.4, 0, Z0 + 1 + i * 2.75);
      j.rotation.y = Math.PI / 2; // facing +x, the court
      const fur = std(coat, 0.85);
      const darkM = std(dark, 0.9);
      const lightM = std(light, 0.85);
      const body = new THREE.Mesh(bodyGeo, fur);
      body.position.y = 2.9;
      const tieM = new THREE.Mesh(tieGeo, tie);
      tieM.position.set(0, 3.25, 0.58);
      j.add(body, tieM);
      const head = new THREE.Group();
      head.position.set(0, 4.35, 0.1);
      const skull = new THREE.Mesh(headGeo, fur);
      const snout = new THREE.Mesh(snoutGeo, lightM);
      snout.position.set(0, -0.12, 0.52);
      const nose = new THREE.Mesh(noseGeo, ink);
      nose.position.set(0, -0.06, 0.85);
      head.add(skull, snout, nose);
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(eyeGeo, white);
        eye.position.set(sx * 0.21, 0.1, 0.44);
        const pupil = new THREE.Mesh(pupilGeo, ink);
        pupil.position.set(sx * 0.22, 0.1, 0.52);
        const ear = new THREE.Mesh(earGeo, darkM);
        ear.position.set(sx * 0.5, -0.05, -0.05);
        ear.rotation.z = sx * 0.3;
        ear.scale.set(1, 1, 1.6);
        head.add(eye, pupil, ear);
      }
      j.add(head);
      // The card arm (their right), resting on the table until the cards go up.
      const arm = new THREE.Group();
      arm.position.set(-0.55, 3.35, 0.2);
      const fore = new THREE.Mesh(armGeo, fur);
      const paw = new THREE.Mesh(pawGeo, lightM);
      paw.position.y = 1.3;
      arm.add(fore, paw);
      const card = new THREE.Mesh(cardGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }));
      card.position.set(0, 2.05, 0.05);
      card.visible = false;
      arm.add(card);
      j.add(arm);
      // The other paw on the table.
      const rest = new THREE.Mesh(pawGeo, lightM);
      rest.position.set(0.5, 2.8, 0.75);
      j.add(rest);
      g.add(j);
      this.judges.push({ g: j, arm, card, head });
    });
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    this.root.add(g);
  }

  // A card: the number in the smooth font, dark on white (red under 7).
  private cardTexture(n: number): THREE.Texture {
    const color = n < 7 ? '#c0392b' : '#161826';
    const key = `${n}|${color}`;
    let t = this.cardTex.get(key);
    if (t) return t;
    const k = SMOOTH_PX;
    const text = String(Math.max(0, Math.min(10, Math.round(n))));
    const W = 18 * k;
    const H = 13 * k;
    const data = new Uint8Array(W * H * 4).fill(255);
    const glyphs = [...text].map((c) => drawGlyph(c, '#ffffff', color, true));
    const gw = glyphs.reduce((a, gl) => a + gl.w, 0);
    let x0 = Math.floor((W - gw) / 2);
    const y0 = Math.floor((H - glyphs[0].h) / 2);
    for (const gl of glyphs) {
      for (let y = 0; y < gl.h; y++) data.set(gl.data.subarray(y * gl.w * 4, (y + 1) * gl.w * 4), ((y0 + y) * W + x0) * 4);
      x0 += gl.w;
    }
    const px: Pixels = { w: W, h: H, data, smooth: true, k };
    t = ledTexture(px);
    this.cardTex.set(key, t);
    return t;
  }

  private setCards(cards: number[] | null, landAt: number | null, now: number) {
    const key = cards ? cards.join(',') : '';
    if (key !== this.cardKey) {
      this.cardKey = key;
      this.cardsAt = cards ? Math.max(now, (landAt ?? now) + 700) : 0;
      this.judges.forEach((j, i) => {
        const n = cards?.[i];
        const m = j.card.material as THREE.MeshBasicMaterial;
        if (n == null) {
          j.card.visible = false;
          return;
        }
        m.map = this.cardTexture(n);
        m.needsUpdate = true;
      });
    }
    this.judges.forEach((j, i) => {
      const up = cards ? smooth((now - this.cardsAt - 180 * i) / 260) : 0;
      j.card.visible = up > 0.02;
      // From resting on the table to straight up, the card toward the court.
      j.arm.rotation.set(mix(1.45, 0.05, up), 0, mix(0, -0.12, up));
      j.head.rotation.x = up > 0 ? -0.15 * up : Math.sin(this.t * 0.8 + i) * 0.05;
      j.head.rotation.y = up > 0 ? 0 : Math.sin(this.t * 0.5 + i * 1.7) * 0.25;
    });
  }

  // A stand of fans behind the judges along the left wall.
  private buildSideStand() {
    const step = std('#3a4262', 0.9);
    for (let r = 0; r < 6; r++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6 * (r + 1), 46), step);
      b.position.set(-33.5 - r * 2.6, 0.8 * (r + 1), 22);
      b.receiveShadow = true;
      this.root.add(b);
    }
    const cols = ['#e5484d', '#ffd24a', '#7fe8ff', '#f2f1f8', '#8fe36b', '#b98cff', '#f08a24', '#6b4ad6'];
    const n = 6 * 17;
    this.side = new THREE.InstancedMesh(new THREE.SphereGeometry(0.7, 8, 6), std('#ffffff', 0.7), n);
    let i = 0;
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 17; c++) {
        this.sideBase.push({ x: -33.5 - r * 2.6, y: 1.6 * (r + 1) + 1.2, z: 1 + c * 2.6 + (r % 2) * 1.2, k: ((c * 5 + r * 11) % 17) / 2.7 });
        this.side.setColorAt(i++, new THREE.Color(cols[(c * 5 + r * 3) % cols.length]));
      }
    this.root.add(this.side);
  }

  private fansCheer() {
    const place = (mesh: THREE.InstancedMesh, base: { x: number; y: number; z: number; k: number }[], off: number) => {
      base.forEach((f, i) => {
        const up = this.cheerT > 0 && hash(i + off) < this.cheerFrac;
        const y = f.y + (up ? Math.abs(Math.sin(this.t * 11 + f.k)) * 1.3 : Math.abs(Math.sin(this.t * 1.5 + f.k)) * 0.1);
        this.dummy.position.set(f.x, y, f.z);
        this.dummy.scale.set(1, 1.4, 1);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    place(this.fans, this.fanBase, 0);
    place(this.side, this.sideBase, 500);
  }

  // ── The sponsor: their name at centre court, banners from the rafters ──

  private setSponsor(sp: DunkView['sponsor']) {
    const key = sp ? JSON.stringify(sp) : '';
    if (key === this.sponsorKey) return;
    this.sponsorKey = key;
    for (const c of [...this.sponsorGroup.children]) {
      this.sponsorGroup.remove(c);
      disposeTree(c);
    }
    this.banners = [];
    if (!sp) return;
    const color = /^#[0-9a-f]{6}$/i.test(sp.color) ? sp.color : '#2f80d1';
    const text = (sp.sign || sp.name || '').trim().toUpperCase().slice(0, 24) || 'SPONSOR';
    // Painted between the free-throw line and the arc, reading the right way
    // up from behind the top of the key (the 3-Point Contest's way).
    if (sp.court) {
      const px = drawSign(text, color, '#ffffff', true);
      const dots = px.w / (px.k ?? 1);
      const W = Math.min(22, (5.8 * dots) / 11);
      const H = Math.min(9, ((W * 11) / dots) * 1.55);
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(W, H),
        new THREE.MeshStandardMaterial({ map: ledTexture(px), roughness: 0.5, transparent: true, opacity: 0.9, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, 0.014, 24.5);
      m.receiveShadow = true;
      this.sponsorGroup.add(m);
    }
    if (sp.rafters) {
      const px = stacked(text.replace(/\s+/g, ' ').slice(0, 14), color, '#ffffff');
      const n = px.h / px.w;
      const H = Math.min(26, 4.4 * n);
      const W = H / n;
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * 15.5, 43.3, -2);
        pivot.rotation.y = Math.atan2(-sx * 15.5, 30);
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: ledTexture(px), roughness: 0.9, side: THREE.DoubleSide }));
        cloth.position.y = -H / 2 - 0.2;
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, W + 0.8, 8), std('#d8dce6', 0.4));
        rod.rotation.z = Math.PI / 2;
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, W + 0.4, 8), std('#d8dce6', 0.4));
        foot.rotation.z = Math.PI / 2;
        foot.position.y = -H - 0.3;
        pivot.add(cloth, rod, foot);
        this.sponsorGroup.add(pivot);
        this.banners.push(pivot);
      }
    }
  }

  // ── The plan of a dunk, from the view ──

  private planOf(v: DunkView, now: number): Plan | null {
    if (v.phase === 'idle' || v.takeAt == null) return null;
    const d = dunkDef(v.dunk);
    const car = !!v.car;
    // The beat in the air: from the beats, else from the hang, else the rules'.
    let beat = DEFAULT_DUNK_RULES.beatMs;
    if (v.beats.length > 1) beat = v.beats[1].at - v.beats[0].at;
    else if (v.landAt != null && d.seq.length > 1) {
      const b = (v.landAt - v.takeAt - leadMs(d, car) - SLAM) / (d.seq.length - 1);
      if (b > 300 && b < 1200) beat = b;
    }
    const landAt = v.landAt ?? v.takeAt + hangMs(d, car, beat);
    const key = `${v.t0}|${v.takeAt}|${landAt}|${v.dunk}|${car}`;
    let p = this.plan;
    if (!p || p.key !== key) {
      const zt = takeZ(d, car);
      const z0 = this.runZ(v.takeAt - v.t0, zt, car);
      // Late has run on and goes up under the front of the rim, too low.
      const late = v.take === 'miss' && !v.early;
      let z1 = z0 - (zt - (RIM.z + 1.3));
      if (!car) z1 = Math.max(z1, RIM.z + 0.95);
      const T = Math.max(400, landAt - v.takeAt);
      const R = Math.max(200, Math.min(leadMs(d, car), T - SLAM));
      p = { key, d, car, beat, t0: v.t0, takeAt: v.takeAt, landAt, T, R, z0, z1, A: apexFt(d, car, v.take) * (late ? 0.62 : 1), made: false, miss: null, moves: [], off: [] };
      this.plan = p;
    }
    // What each swipe did (they keep coming in while it flies).
    p.moves = d.seq.map((_, i) => {
      const h = v.hits[i];
      if (h) return h.at - p!.takeAt;
      const b = v.beats[i]?.at ?? p!.takeAt + leadMs(d, car) + i * beat;
      return now > b + 420 ? b + 420 - p!.takeAt : null;
    });
    p.off = d.seq.map((k, i) => !!v.hits[i] && (v.hits[i].k !== k || v.hits[i].g === 'miss'));
    const made = v.made ?? (v.take != null && madeDunk(v.take, d.seq.map((_, i) => v.hits[i]?.g ?? 'miss')));
    p.made = made;
    p.miss = made ? null : v.take === 'miss' ? (v.early ? 'short' : 'under') : 'clang';
    return p;
  }

  private runZ(ms: number, zt: number, car: boolean) {
    const z = RUN_FROM_Z - (RUN_FROM_Z - zt) * runF(ms / RUN_MS);
    return Math.max(car ? 17.3 : 4.6, z);
  }

  // The root (the feet) in the air, ms after the jump.
  private flight(p: Plan, tau: number) {
    const u = clamp01(tau / p.T);
    const z = p.z0 + (p.z1 - p.z0) * (0.55 * u + 0.45 * (1 - (1 - u) * (1 - u)));
    const A = this.dunker ? p.A : p.A + 1.1;
    const R = p.R;
    const s0 = p.T - SLAM;
    let y: number;
    if (tau < R) y = A * (1 - (1 - tau / R) ** 2);
    else if (tau < s0) y = A * (1 + 0.05 * Math.sin(Math.PI * clamp01((tau - R) / Math.max(1, s0 - R))));
    else y = A - 0.35 * smooth((tau - s0) / SLAM);
    // Clearing the car: never through its roof.
    y = Math.max(y, this.carTop(z) - (tau < 120 ? 3 : 0.4));
    return { y, z };
  }

  // The pose at tau ms after the jump (the person's units, their frame).
  private trick(p: Plan, tau: number): Pose {
    const keys = DANCE[p.d.id];
    const dur = Math.min(0.8 * p.beat, 460);
    const R = p.R;
    // Rising from the gather at the chest into the first key.
    const k0 = keys[0];
    let cur: Key = k0;
    let ball: P3 = lerpP(CHEST, k0.ball, smooth(tau / R));
    let hold: Hold = k0.hold;
    let free: P3 | null = k0.free ?? null;
    let yaw = 0;
    let lean = mix(0.15, k0.lean, smooth(tau / R));
    let look = mix(0, k0.look, smooth(tau / R));
    let legsName = k0.legs;
    let legsK = 1;
    let prevLegs = k0.legs;
    for (let i = 0; i < p.moves.length; i++) {
      const m = p.moves[i];
      if (m == null || tau < m) break;
      const nk = keys[i + 1];
      const e = smooth((tau - m) / dur);
      const kk = clamp01((tau - m) / dur);
      const off = p.off[i] ? 1 : 0;
      prevLegs = cur.legs;
      if (p.d.id === 'windmill' && i === 0) {
        // The arm all the way round: from up front, forward, down, back, up.
        const a0 = 0.3;
        const a1 = Math.PI * 2 - 0.45;
        const a = a0 + (a1 - a0) * (kk < 1 ? kk * kk * (3 - 2 * kk) : 1);
        ball = millAt(a);
        hold = 'R';
        free = nk.free ?? null;
      } else if (p.d.id === 'legs' && i === 1) {
        // Under the left thigh to the left hand, then up.
        const under: P3 = [0.14, 0.42, 0.08];
        ball = kk < 0.45 ? lerpP(cur.ball, under, smooth(kk / 0.45)) : lerpP(under, nk.ball, smooth((kk - 0.45) / 0.55));
        hold = kk < 0.3 ? 'R' : 'L';
        free = hold === 'L' ? nk.free ?? null : cur.free ?? null;
      } else {
        ball = lerpP(cur.ball, nk.ball, e);
        hold = e < 0.5 ? cur.hold : nk.hold;
        free = (e < 0.5 ? cur.free : nk.free) ?? null;
      }
      // A swipe the wrong way still plays, but wobbly.
      if (off) ball = [ball[0] + Math.sin(tau / 70) * 0.03, ball[1] - 0.04, ball[2]];
      yaw = mix(cur.yaw, nk.yaw, e);
      lean = mix(cur.lean, nk.lean, e);
      look = mix(cur.look, nk.look, e);
      legsName = nk.legs;
      legsK = e;
      cur = nk;
    }
    // The legs: driving the knee up off the floor, then the dunk's own.
    let legs = legMix(LEGS[prevLegs], LEGS[legsName], legsK);
    legs = legMix(LEGS.drive, legs, smooth((tau - 90) / (R + 120)));
    if (p.car) legs = legMix(legs, LEGS.tuck, smooth((tau - 60) / 200) * (1 - smooth((tau - p.T * 0.7) / 250)));
    // The slam: the legs kick back, the body crunches.
    const s0 = p.T - SLAM;
    const sk = smooth((tau - s0) / SLAM);
    legs = legMix(legs, LEGS.kick, sk * 0.85);
    lean = mix(lean, 0.38, sk);
    look = mix(look, 0.25, sk);
    if (p.d.id === 'reverse') look = mix(look, -0.5, sk);
    return { ball, hold, free, yaw, lean, look, legs, toe: 0.6 };
  }

  // ── A frame ──

  step(dt: number, camera: THREE.PerspectiveCamera, view: DunkView | HorseView3D, w: number, h: number) {
    if (!('dunkNo' in view)) return super.step(dt, camera, view, w, h);
    const v = view;
    this.t += dt;
    const now = Date.now();
    this.setSponsor(v.sponsor);
    this.setCar(v.carShown || v.car, v.sponsor);
    const bk = `${v.dunkNo}|${v.score}`;
    if (bk !== this.boardKeyD) {
      this.boardKeyD = bk;
      this.setBoard([`DUNK ${Math.max(1, Math.min(3, v.dunkNo))} OF 3`, `SCORE ${v.score}`]);
    }
    this.banners.forEach((b, i) => {
      b.rotation.x = Math.sin(this.t * 0.7 + i * 1.7) * 0.035;
      b.rotation.z = Math.sin(this.t * 0.5 + i) * 0.02;
    });
    if (v.phase === 'idle' && this.lastPhase !== 'idle') {
      this.idleSince = now;
      this.restFrom = { ...this.lastPos };
    }
    this.lastPhase = v.phase;

    const p = this.planOf(v, now);
    const d = dunkDef(v.dunk);
    const car = !!v.car;

    // Where the dunker is and how they stand.
    let x = 0;
    let z = RUN_FROM_Z;
    let y = 0;
    let yaw = 0;
    let pose: Pose;
    let stage: 'idle' | 'run' | 'air' | 'hang' | 'fall' | 'down' = 'idle';
    let runK = 0; // 0..1 how fast
    let dist = 0; // run distance, for the stride
    let ballFree: V3 | null = null;
    let rimHands = false;
    let camStage: 'rest' | 'run' | 'air' | 'slam' | 'after' | 'judges' = 'rest';
    let tau = 0;
    let after = 0;

    if (v.phase === 'idle') {
      // Back to the top of the key with a fresh ball, dribbling.
      const back = clamp01((now - this.idleSince) / 1300);
      const walking = this.idleSince > 0 && back < 1 && Math.hypot(this.restFrom.x, this.restFrom.z - RUN_FROM_Z) > 1;
      x = mix(this.restFrom.x, 0, walking ? smooth(back) : 1);
      z = mix(this.restFrom.z, RUN_FROM_Z, walking ? smooth(back) : 1);
      yaw = walking ? Math.PI : 0;
      runK = walking ? 0.45 : 0;
      dist = walking ? (RUN_FROM_Z - this.restFrom.z) * smooth(back) : this.t * 1.4;
      pose = this.dribble(this.t * 1.15, walking ? 0.5 : 0);
      stage = walking ? 'run' : 'idle';
    } else if (!p || now < p.takeAt) {
      // The run-up.
      const ms = Math.max(0, now - v.t0);
      const zt = takeZ(d, car);
      z = this.runZ(ms, zt, car);
      dist = RUN_FROM_Z - z;
      const pr = ms / RUN_MS;
      const moving = z > (car ? 17.3 : 4.6) + 0.01;
      runK = moving ? Math.min(1, pr / ACC) : 0;
      const toTake = v.t0 + RUN_MS - now;
      pose = this.dribble(dist / 7.5, runK);
      // Gather the ball at the chest over the last steps, and dip.
      const gk = smooth(1 - toTake / 300);
      pose = this.gather(pose, gk);
      stage = 'run';
      camStage = 'run';
      this.showTakeMark(zt, toTake);
    } else {
      tau = now - p.takeAt;
      if (tau < p.T) {
        const f = this.flight(p, tau);
        y = f.y;
        z = f.z;
        pose = this.trick(p, tau);
        yaw = pose.yaw;
        stage = 'air';
        camStage = tau > p.T - SLAM - 250 ? 'slam' : 'air';
        // The slam: the ball from where the trick left it, over and down
        // through the rim (or onto it on a miss).
        const s0 = p.T - SLAM;
        if (tau >= s0) {
          const sk = clamp01((tau - s0) / SLAM);
          const start = this.ballWorld(p, s0);
          const endPt = this.slamEnd(p);
          const ctrl =
            p.miss === 'under'
              ? this.v4.set((start.x + endPt.x) / 2, Math.max(start.y, endPt.y) + 0.2, Math.max(start.z, endPt.z) + 0.6)
              : this.v4.set(mix(start.x, RIM.x, 0.6), Math.max(start.y, RIM.y + 1.3) + 0.5, mix(start.z, RIM.z, 0.45));
          const e = sk * sk;
          const a = this.v1.copy(start).lerp(ctrl, e);
          const b = this.v2.copy(ctrl).lerp(endPt, e);
          const bp = a.lerp(b, e);
          ballFree = { x: bp.x, y: bp.y, z: bp.z };
          pose.hold = DANCE[p.d.id][DANCE[p.d.id].length - 1].hold;
        }
      } else {
        // After the slam.
        after = now - p.landAt;
        const end = this.flight(p, p.T);
        const lastKey = DANCE[p.d.id][DANCE[p.d.id].length - 1];
        const hangs = p.made && p.d.id !== 'reverse';
        const hangY = this.dunker ? RIM.y + 0.05 - (0.825 + 0.35) * PH : RIM.y - 6.6;
        const hangZ = RIM.z + 0.75 + (this.dunker ? 0.55 : 0.9);
        let y0 = end.y;
        let z0 = end.z;
        let tFall = after;
        let vz = 0;
        if (hangs) {
          if (after < HANG) {
            const kk = smooth(after / 140);
            y = mix(end.y, hangY, kk) + Math.sin(after / 90) * 0.06 * kk;
            z = mix(end.z, hangZ, kk) + Math.sin(after / 160) * 0.25 * kk;
            stage = 'hang';
            rimHands = true;
          }
          y0 = hangY;
          z0 = hangZ;
          tFall = after - HANG;
          vz = 1.2;
        } else {
          vz = p.miss === 'short' ? -1.5 : 1.5;
        }
        if (stage !== 'hang') {
          const ts = tFall / 1000;
          const floor = this.carTop(z0);
          const vy0 = hangs ? 0 : -3;
          const yy = y0 + vy0 * ts - 16 * ts * ts;
          const tLand = (vy0 + Math.sqrt(vy0 * vy0 + 64 * Math.max(0, y0 - floor))) / 32;
          if (ts < tLand) {
            y = yy;
            z = z0 + vz * ts;
            stage = 'fall';
          } else {
            y = floor;
            z = z0 + vz * tLand;
            stage = 'down';
          }
          tFall = (ts - tLand) * 1000;
        }
        yaw = lastKey.yaw;
        pose = this.afterPose(p, stage, tFall);
        camStage = after < 900 ? 'slam' : 'after';
        if (v.cards && now > this.cardsAt - 400 && this.cardsAt > 0) camStage = 'judges';
        // The ball: through the net, or off the rim.
        ballFree = this.ballAfter(p, after);
      }
    }
    this.lastPos = { x, z };
    if (stage !== 'run' || v.phase === 'idle') this.showTakeMark(0, null);

    // The make, as the ball goes through: the net, the rim, the fans.
    if (p && now >= p.landAt && this.landedKey !== p.key) {
      this.landedKey = p.key;
      if (now - p.landAt < 600) {
        if (p.made) {
          this.netT = p.landAt;
          this.cheerT = 2.6;
          this.cheerFrac = 1;
          this.rimShake = 0.6;
        } else {
          this.rimShake = 1;
          this.cheerT = 0;
        }
      }
    }

    // Lay the dunker out.
    const face = Math.PI + yaw; // the dunker's +z toward the rim (-z)
    const ballPos = this.placeDunker(x, y, z, face, pose!, stage, runK, dist, ballFree, rimHands);
    this.ball.visible = true;
    this.ball.position.copy(ballPos);
    if (ballFree || pose!.hold == null) this.ball.rotation.x -= dt * 8;
    this.shadow.visible = true;
    this.shadow.position.set(ballPos.x, 0.04 + this.carTop(ballPos.z), ballPos.z);
    this.shadow.scale.setScalar(Math.max(0.35, 1 - ballPos.y * 0.05));

    // The rim: a slam bends it down, a clang shakes it.
    this.rimShake = Math.max(0, this.rimShake - dt * 1.8);
    this.rimBend = mix(this.rimBend, stage === 'hang' ? 1 : 0, 1 - Math.exp(-dt * (stage === 'hang' ? 30 : 9)));
    for (const r of this.rim) {
      const b = r.userData.base as { y: number; z: number; rx: number };
      const wob = Math.sin(this.t * 38) * 0.04 * this.rimShake;
      r.rotation.x = b.rx - (0.09 * this.rimBend + wob);
      r.position.y = b.y - 0.1 * this.rimBend + wob * 0.6;
    }
    // The net: pulled down through by the ball, then it snaps back.
    const nt = (now - this.netT) / 1000;
    const pull = nt >= 0 && nt < 1.6 ? Math.exp(-nt * 3.2) * (nt < 0.08 ? nt / 0.08 : 1) : 0;
    const flick = nt >= 0 && nt < 1.6 ? Math.exp(-nt * 4) * Math.sin(nt * 26) : 0;
    const pos = this.net.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const depth = RIM.y - this.netBase[i + 1];
      const out = 1 + 0.25 * pull * Math.min(1, depth);
      arr[i] = RIM.x + (this.netBase[i] - RIM.x) * out;
      arr[i + 2] = RIM.z + (this.netBase[i + 2] - RIM.z) * out;
      arr[i + 1] = this.netBase[i + 1] - depth * (0.55 * pull - 0.18 * flick) - 0.1 * this.rimBend * (1 - depth / 1.6);
    }
    pos.needsUpdate = true;

    this.cheerT = Math.max(0, this.cheerT - dt);
    this.fansCheer();
    this.setCards(v.cards, p?.landAt ?? v.landAt, now);

    this.camera(dt, camera, w, h, camStage, p, x, y, z, tau, after);
  }

  // The take-off spot: faint as the run starts, brighter as the dunker nears
  // it, pulsing, and green in the window either side of the beat.
  private showTakeMark(z: number, toTake: number | null) {
    const on = toTake != null && toTake > -250;
    this.takeMark.visible = on;
    this.takeDot.visible = on;
    if (!on) return;
    const near = smooth(1 - toTake! / 1200);
    const inWin = Math.abs(toTake!) < 175;
    const col = inWin ? '#3ddc84' : '#ffd24a';
    for (const m of [this.takeMark, this.takeDot]) {
      m.position.z = z;
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(col);
      mat.opacity = (m === this.takeDot ? 0.45 : 0.9) * (0.3 + 0.7 * near);
    }
    // The ring closes onto the dot as the beat comes, like the screen's.
    const k = 1 + 1.4 * clamp01(toTake! / 900);
    this.takeMark.scale.setScalar(k * (1 + 0.04 * Math.sin(this.t * 14)));
  }

  // A point of the choreography (the person's units, the dunker's frame) in
  // the world. The hound's paws reach less high and its head is in the way,
  // so its ball is held lower and out in front of its snout.
  private bodyPt(pt: P3, x: number, y: number, z: number, face: number, out = new THREE.Vector3()): THREE.Vector3 {
    const c = Math.cos(face);
    const sn = Math.sin(face);
    const hound = !this.dunker;
    const lx = pt[0] * PH * (hound ? 0.7 : 1);
    const lz = hound ? pt[2] * PH * 0.6 + 2.7 : pt[2] * PH;
    const ly = hound ? pt[1] * PH * 0.86 - 0.2 : pt[1] * PH;
    return out.set(x + lx * c + lz * sn, y + ly, z - lx * sn + lz * c);
  }

  // The ball's world position at tau (the trick's), for the slam to start from.
  private ballWorld(p: Plan, tau: number): THREE.Vector3 {
    const f = this.flight(p, tau);
    const pose = this.trick(p, tau);
    return this.bodyPt(pose.ball, 0, f.y, f.z, Math.PI + pose.yaw, this.v3);
  }

  // Where the slam ends: down through the middle of the rim, or onto it.
  private slamEnd(p: Plan): THREE.Vector3 {
    if (p.made) return new THREE.Vector3(RIM.x, RIM.y - 0.45, RIM.z);
    if (p.miss === 'under') return new THREE.Vector3(RIM.x + 0.2, RIM.y - 0.42, RIM.z + 0.62);
    return new THREE.Vector3(RIM.x - 0.25, RIM.y + 0.35, RIM.z + 0.7);
  }

  // The ball after landAt: through the net and bouncing away, or off the rim.
  private ballAfter(p: Plan, ms: number): V3 {
    const t = ms / 1000;
    const start = this.slamEnd(p);
    const v = p.made ? { x: 0.4, y: -13, z: 2.2 } : p.miss === 'under' ? { x: 1.5, y: -5, z: 6 } : { x: -2.5, y: 9, z: 8 };
    // Gravity and the floor: a few bounces, each 0.55 as high.
    let px = start.x;
    let py = start.y;
    let pz = start.z;
    let vx = v.x;
    let vy = v.y;
    let vz = v.z;
    let left = t;
    for (let b = 0; b < 6 && left > 0; b++) {
      const floor = BALL_R;
      const disc = vy * vy + 64 * (py - floor);
      const tHit = (vy + Math.sqrt(Math.max(0, disc))) / 32;
      if (left < tHit) {
        px += vx * left;
        pz += vz * left;
        py += vy * left - 16 * left * left;
        left = 0;
        break;
      }
      px += vx * tHit;
      pz += vz * tHit;
      py = floor;
      vy = -(vy - 32 * tHit) * 0.6;
      vx *= 0.8;
      vz *= 0.8;
      left -= tHit;
    }
    if (left > 0) {
      // Rolling to a stop.
      const r = Math.min(left, 2.5);
      px += vx * (r - (r * r) / 5);
      pz += vz * (r - (r * r) / 5);
      py = BALL_R;
    }
    pz = Math.min(44, pz);
    return { x: px, y: py, z: pz };
  }

  // The dribble (idle and the run-up): the right hand pushes the ball down
  // beside the right foot, a bounce a stride.
  private dribble(cycle: number, run: number): Pose {
    const ph = cycle - Math.floor(cycle);
    const handY = 0.46 + 0.04 * run;
    const bx = -0.17;
    const bz = 0.1 + 0.14 * run;
    const r = BALL_R / PH;
    const by = r + (handY - r) * (1 - Math.sin(Math.PI * ph));
    return {
      ball: [bx, by, bz],
      hold: null,
      free: [0.17 - 0.03 * run, 0.48 + 0.06 * run, 0.02],
      yaw: 0,
      lean: 0.08 + 0.22 * run,
      look: 0.1,
      legs: LEGS.stand,
      toe: 0,
    };
  }

  // Gathering the ball into both hands at the chest for the jump.
  private gather(p: Pose, k: number): Pose {
    if (k <= 0) return p;
    return { ...p, ball: lerpP(p.ball, CHEST, k), hold: k > 0.35 ? 'B' : null, free: p.free, lean: mix(p.lean, 0.2, k) };
  }

  // After landAt: hanging on the rim, dropping, landing, standing.
  private afterPose(p: Plan, stage: string, ms: number): Pose {
    const last = DANCE[p.d.id][DANCE[p.d.id].length - 1];
    if (stage === 'hang') return { ball: [0, 1.15, 0.12], hold: null, free: null, yaw: last.yaw, lean: 0.05, look: -0.2, legs: LEGS.rim, toe: 0.5 };
    if (stage === 'fall') return { ball: [0, 1, 0], hold: null, free: null, yaw: last.yaw, lean: 0.15, look: 0.1, legs: legMix(LEGS.rim, LEGS.stand, 0.5), toe: 0.3 };
    // Landing: a crouch to soak it up, then up, arms raised on a make.
    const c = ms < 0 ? 1 : Math.max(0, 1 - ms / 420);
    const legs = legMix(LEGS.stand, LEGS.crouch, Math.sin(Math.min(1, 1 - c) * Math.PI) * 0.9 + (ms < 60 ? 0.6 : 0));
    return { ball: [0, 1, 0], hold: null, free: null, yaw: last.yaw, lean: 0.1 + 0.25 * c, look: 0.05, legs, toe: 0 };
  }

  // Places the dunker (person or hound) and returns where the ball is: in
  // the hands when held, else where the world put it.
  private placeDunker(x: number, y: number, z: number, face: number, pose: Pose, stage: string, runK: number, dist: number, ballFree: V3 | null, rimHands: boolean): THREE.Vector3 {
    const out = new THREE.Vector3();
    const toWorld = (pt: P3, s: number, yOff = 0) => {
      const c = Math.cos(face);
      const sn = Math.sin(face);
      const lx = pt[0] * s;
      const lz = pt[2] * s;
      return new THREE.Vector3(x + lx * c + lz * sn, y + pt[1] * s + yOff, z - lx * sn + lz * c);
    };
    if (this.dunker) {
      const g = this.dunker.g;
      g.position.set(x, y, z);
      g.rotation.set(0, face, 0);
      g.updateMatrixWorld(true);
      const P = this.dPose;
      const r = BALL_R / PH;
      // The legs: running strides, or the pose's.
      if (stage === 'run' && runK > 0.02) {
        const a = (dist / 7.5) * Math.PI * 2;
        const amp = 0.2 * Math.min(1, runK * 1.4);
        for (const [side, foot, ph] of [
          [1, P.footL, 0],
          [-1, P.footR, Math.PI],
        ] as const) {
          const s = Math.sin(a + ph);
          const c = Math.cos(a + ph);
          foot.set(side * 0.08, DUNKER.ankle + Math.max(0, c) * 0.16 * Math.min(1, runK * 1.4), s * amp);
        }
        P.pelvis.set(0, 0.49 - 0.025 * Math.abs(Math.cos(a)) * runK, 0.02 * runK);
      } else {
        P.footL.set(...pose.legs.l);
        P.footR.set(...pose.legs.r);
        P.pelvis.set(0, pose.legs.hip, 0);
        if (stage === 'idle') {
          P.footL.set(0.09, DUNKER.ankle, 0.02);
          P.footR.set(-0.09, DUNKER.ankle, -0.03);
          P.pelvis.set(0, 0.5, 0);
        }
      }
      // Standing on the floor (or the car's roof).
      if (stage === 'down' || stage === 'idle') {
        P.footL.y = Math.max(P.footL.y, DUNKER.ankle);
        P.footR.y = Math.max(P.footR.y, DUNKER.ankle);
      }
      P.lean = pose.lean;
      P.twist = pose.hold === 'R' ? 0.15 : pose.hold === 'L' ? -0.15 : 0;
      P.bend = 0;
      P.look = pose.look;
      P.toe = stage === 'air' || stage === 'hang' || stage === 'fall' ? pose.toe : 0;
      // The hands.
      const ballL = ballFree ? g.worldToLocal(this.v1.set(ballFree.x, ballFree.y, ballFree.z)).clone() : new THREE.Vector3(...pose.ball);
      const sideOff = r + 0.024;
      if (rimHands) {
        // Gripping the front of the rim.
        const a = g.worldToLocal(this.v1.set(RIM.x + 0.4, RIM.y + 0.04, RIM.z + 0.62)).clone();
        const b = g.worldToLocal(this.v1.set(RIM.x - 0.4, RIM.y + 0.04, RIM.z + 0.62)).clone();
        P.handL.copy(a.x > b.x ? a : b);
        P.handR.copy(a.x > b.x ? b : a);
      } else if (pose.hold === 'B') {
        const over = ballL.y > 0.95;
        P.handL.set(ballL.x + sideOff, ballL.y - (over ? 0.03 : 0.01), ballL.z - 0.012);
        P.handR.set(ballL.x - sideOff, ballL.y - (over ? 0.03 : 0.01), ballL.z - 0.012);
      } else if (pose.hold === 'L' || pose.hold === 'R') {
        const s = pose.hold === 'L' ? 'L' : 'R';
        this.dunker.shoulder(s, this.v2);
        const toSh = this.v2.sub(ballL).normalize().multiplyScalar(r + 0.022);
        const hnd = s === 'L' ? P.handL : P.handR;
        hnd.copy(ballL).add(toSh);
        const o = s === 'L' ? P.handR : P.handL;
        if (pose.free) o.set(...pose.free);
        else o.set(s === 'L' ? -0.2 : 0.2, 0.8, 0.1);
      } else if (stage === 'run' || stage === 'idle') {
        // Dribbling: the right hand on top of the ball, the left swinging.
        const top = ballL.y + r + 0.01;
        P.handR.set(ballL.x, Math.max(top, 0.4 + 0.04 * runK), ballL.z);
        const a = (dist / 7.5) * Math.PI * 2;
        if (pose.free) P.handL.set(pose.free[0], pose.free[1] + Math.sin(a) * 0.02 * runK, pose.free[2] + Math.sin(a) * 0.12 * runK);
      } else if (stage === 'down' && this.plan?.made && this.cheerT > 0) {
        // Arms up: the crowd's on its feet.
        P.handL.set(0.2, 1.12, 0.04);
        P.handR.set(-0.2, 1.12, 0.04);
      } else {
        P.handL.set(0.17, 0.52, 0.05);
        P.handR.set(-0.17, 0.52, 0.05);
        if (stage === 'fall') {
          P.handL.set(0.22, 0.9, 0.1);
          P.handR.set(-0.22, 0.9, 0.1);
        }
      }
      this.dunker.pose(P);
      // The ball: in the hands when held.
      if (!ballFree && pose.hold === 'B') {
        this.dunker.hand('L', this.v2);
        this.dunker.hand('R', this.v3);
        const mid = this.v2.add(this.v3).multiplyScalar(0.5);
        const over = ballL.y > 0.95;
        mid.y += over ? 0.03 : 0.01;
        mid.z += 0.012;
        out.copy(g.localToWorld(mid));
      } else if (!ballFree && (pose.hold === 'L' || pose.hold === 'R')) {
        const s = pose.hold;
        this.dunker.hand(s, this.v2);
        this.dunker.shoulder(s, this.v3);
        // Palming it: the ball just past the palm, away from the shoulder.
        const away = this.v3.sub(this.v2).normalize().multiplyScalar(-(r + 0.022));
        out.copy(g.localToWorld(this.v2.add(away)));
      } else if (ballFree && pose.hold) {
        // The slam: the hands bring it down; once it's out of reach it's thrown.
        const hs = pose.hold === 'B' ? null : pose.hold;
        if (hs) {
          this.dunker.hand(hs, this.v2);
          this.dunker.shoulder(hs, this.v3);
          const away = this.v3.sub(this.v2).normalize().multiplyScalar(-(r + 0.022));
          const held = g.localToWorld(this.v2.add(away)).clone();
          out.set(ballFree.x, ballFree.y, ballFree.z);
          const err = held.distanceTo(out);
          out.lerp(held, 1 - clamp01((err - 0.15) / 0.5));
        } else {
          this.dunker.hand('L', this.v2);
          this.dunker.hand('R', this.v3);
          const mid = this.v2.add(this.v3).multiplyScalar(0.5);
          mid.y += 0.02;
          const held = g.localToWorld(mid).clone();
          out.set(ballFree.x, ballFree.y, ballFree.z);
          const err = held.distanceTo(out);
          out.lerp(held, 1 - clamp01((err - 0.15) / 0.5));
        }
      } else if (ballFree) {
        out.set(ballFree.x, ballFree.y, ballFree.z);
      } else {
        out.copy(toWorld(pose.ball, PH));
      }
      return out;
    }
    return this.placeHound(x, y, z, face, pose, stage, runK, dist, ballFree, rimHands);
  }

  // The hound: on four legs with the ball in its mouth on the run-up, up on
  // its hind legs for the jump, dunking with its front paws.
  private placeHound(x: number, y: number, z: number, face: number, pose: Pose, stage: string, runK: number, dist: number, ballFree: V3 | null, rimHands: boolean): THREE.Vector3 {
    const H = this.hound;
    const out = new THREE.Vector3();
    // How far up on its hind legs: all the way in the air, down on landing.
    let rear = 0;
    if (stage === 'air' || stage === 'hang' || stage === 'fall') rear = 1;
    this.houndLift = mix(this.houndLift, rear, stage === 'down' ? 0.12 : 0.35);
    if (stage === 'air') this.houndLift = 1;
    if (stage === 'idle') this.houndLift = 0;
    const lift = this.houndLift;
    const theta = -mix(0, stage === 'hang' ? 1.4 : 1.15 - 0.2 * clamp01(pose.lean * 2), lift);
    H.g.position.set(x, y, z);
    H.g.rotation.set(0, face, 0);
    // Pitch the body about its hind hips, the hips over the feet.
    H.rig.rotation.set(theta, 0, 0);
    const hip = this.v1.set(0, 0.85, -0.5).applyAxisAngle(this.v2.set(1, 0, 0), theta);
    H.rig.position.set(0, 0.85 - hip.y, mix(-0.5, 0, lift) - hip.z);
    // The legs: a gallop on the run-up, hanging or tucked in the air.
    if (stage === 'run' && runK > 0.02) {
      animateHound(H, dist / 11, Math.min(1, runK * 1.3));
    } else {
      animateHound(H, this.t * 0.6, 0);
    }
    const legs = H.legs;
    if (lift > 0.01) {
      // Hind legs (2, 3): straight down in the world, tucked forward in the air.
      const tuck = stage === 'air' ? (pose.legs === LEGS.tuck || pose.legs.l[1] > 0.3 ? 0.9 : 0.25) : 0;
      for (const i of [2, 3]) legs[i].rotation.set(-theta - tuck + (i === 2 ? 0.1 : -0.1) * Math.sin(this.t * 3), 0, 0);
    }
    H.g.updateMatrixWorld(true);
    // The head looks at the rim as it rears.
    H.head.rotation.x = (-theta * 0.35 + Math.min(0, pose.look) * 0.6) * lift;
    const r = BALL_R;
    // The front paws.
    const aim = (i: number, target: THREE.Vector3) => {
      const leg = legs[i];
      leg.rotation.set(0, 0, 0);
      leg.updateMatrixWorld(true);
      const piv = leg.getWorldPosition(this.v3);
      const dir = target.clone().sub(piv).normalize();
      H.rig.getWorldQuaternion(this.tq).invert();
      dir.applyQuaternion(this.tq);
      const b = Math.asin(Math.max(-1, Math.min(1, dir.x)));
      const a = Math.atan2(-dir.z, -dir.y);
      leg.rotation.set(a, 0, b);
      leg.updateMatrixWorld(true);
    };
    const pawTip = (i: number) => legs[i].localToWorld(new THREE.Vector3(0, -0.86, 0.03));
    const toWorld = (pt: P3) => this.bodyPt(pt, x, y, z, face);
    // Which paw is which: the hound's right is -x (leg 0), its left +x (leg 1).
    const right = 0;
    const left = 1;
    const sideVec = new THREE.Vector3(Math.cos(face), 0, -Math.sin(face)); // its left
    if (lift < 0.3 && !ballFree && pose.hold !== 'L' && pose.hold !== 'R') {
      // In its mouth.
      H.head.updateMatrixWorld(true);
      out.copy(H.head.localToWorld(new THREE.Vector3(0, -0.1, 0.62)));
      return out;
    }
    if (rimHands) {
      aim(left, new THREE.Vector3(RIM.x, RIM.y, RIM.z + 0.62).addScaledVector(sideVec, 0.45));
      aim(right, new THREE.Vector3(RIM.x, RIM.y, RIM.z + 0.62).addScaledVector(sideVec, -0.45));
      return out.set(ballFree?.x ?? RIM.x, ballFree?.y ?? RIM.y, ballFree?.z ?? RIM.z);
    }
    const target = ballFree ? new THREE.Vector3(ballFree.x, ballFree.y, ballFree.z) : toWorld(pose.ball);
    if (!pose.hold || stage === 'down' || stage === 'fall') {
      if (lift > 0.3) {
        aim(left, toWorld([0.15, 0.75, 0.2]));
        aim(right, toWorld([-0.15, 0.75, 0.2]));
      }
      return out.copy(ballFree ? target : toWorld(pose.ball));
    }
    if (pose.hold === 'B') {
      aim(left, target.clone().addScaledVector(sideVec, r + 0.25));
      aim(right, target.clone().addScaledVector(sideVec, -(r + 0.25)));
      const held = pawTip(left).add(pawTip(right)).multiplyScalar(0.5);
      held.y += 0.15;
      if (!ballFree) return out.copy(held);
      out.copy(target);
      const err = held.distanceTo(out);
      return out.lerp(held, 1 - clamp01((err - 0.3) / 0.8));
    }
    const hi = pose.hold === 'L' ? left : right;
    const lo = hi === left ? right : left;
    aim(hi, target);
    if (pose.free) aim(lo, toWorld(pose.free));
    else aim(lo, toWorld([hi === left ? -0.15 : 0.15, 0.8, 0.2]));
    const tip = pawTip(hi);
    const piv = legs[hi].getWorldPosition(new THREE.Vector3());
    const held = tip.clone().add(tip.clone().sub(piv).normalize().multiplyScalar(r * 0.8));
    if (!ballFree) return out.copy(held);
    out.copy(target);
    const err = held.distanceTo(out);
    return out.lerp(held, 1 - clamp01((err - 0.3) / 0.8));
  }

  // ── The camera ──

  private camera(dt: number, camera: THREE.PerspectiveCamera, w: number, h: number, stage: string, p: Plan | null, x: number, y: number, z: number, tau: number, after: number) {
    const aspect = w > 0 && h > 0 ? w / h : 1;
    const fov = fovFor(aspect);
    // How wide the side view must be: the whole flight across.
    const span = p ? Math.abs(p.z0 - RIM.z) + 4 : 10;
    const halfW = Math.tan((fov * Math.PI) / 360) * Math.min(1, aspect);
    const sideD = Math.max(13, Math.min(30, (span * 0.62) / halfW));
    const rest = { pos: [3.5, 10.5, RUN_FROM_Z + 17], look: [0, 6.5, 12] };
    let cp: number[];
    let cl: number[];
    let rate = 3.5;
    const sideCam = (zc: number, d: number, yc = 6.2): [number[], number[]] => [[d, yc, zc + 1.2], [0, 8.2, zc]];
    if (stage === 'rest') {
      cp = rest.pos;
      cl = rest.look;
    } else if (stage === 'run' && p == null) {
      // Behind the dunker, then round to the side as the take-off nears.
      const behind = [x + 3, 8.8, z + 15];
      const look = [0, 7, Math.min(z - 6, RIM.z + 6)];
      cp = behind;
      cl = look;
      rate = 5;
    } else if (stage === 'run' || stage === 'air') {
      const zc = p ? mix(z, RIM.z + 0.5, 0.45) : z;
      const [sp, sl] = sideCam(zc, sideD);
      // The swing: from behind round to the side over the jump's first 450 ms.
      const k = smooth(tau / 450);
      const ang = mix(0, Math.PI / 2, k);
      const r0 = 15;
      const c = { x: 0, z: zc };
      const rr = mix(r0, sideD, k);
      cp = [c.x + Math.sin(ang) * rr + mix(3, 0, k), mix(8.8, sp[1], k), c.z + Math.cos(ang) * rr + mix(0, 1.2, k)];
      cl = [0, mix(7.5, sl[1], k), mix(z - 6, sl[2], k)];
      rate = 6;
    } else if (stage === 'slam') {
      // In close on the rim, a little in front of it and low.
      cp = [9.5, 8.6, RIM.z + 6.2];
      cl = [0, 9.2, RIM.z + 1.2];
      rate = after > 0 ? 3 : 7;
    } else if (stage === 'after') {
      const [sp, sl] = sideCam(mix(z, RIM.z + 2, 0.5), Math.max(sideD, 17), 6);
      cp = sp;
      cl = [sl[0], 5.5, sl[2]];
      rate = 2.5;
    } else {
      // The judges, from the court.
      cp = [-13.5, 6.4, 19];
      cl = [-29, 4.9, 18.5];
      rate = 2.5;
    }
    const first = !this.snapped;
    this.snapped = true;
    const ke = first ? 1 : 1 - Math.exp(-dt * rate);
    this.camTarget.pos.set(cp[0], cp[1], cp[2]);
    this.camTarget.look.set(cl[0], cl[1], cl[2]);
    this.camPos.lerp(this.camTarget.pos, ke);
    this.camLook.lerp(this.camTarget.look, ke);
    if (Math.abs(camera.fov - fov) > 0.1 || Math.abs(camera.aspect - aspect) > 0.001) {
      camera.fov = fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
  }

  dispose() {
    disposeTree(this.root);
    for (const t of this.cardTex.values()) t.dispose();
    this.cardTex.clear();
  }
}

// Letters stacked top to bottom on a cloth of colour bg (a banner hanging
// from the rafters), in the smooth font: the 3-Point Contest's.
function stacked(text: string, bg: string, fg: string): Pixels {
  const kk = SMOOTH_PX;
  const chars = [...text.slice(0, 14)];
  const W = 9 * kk;
  const H = (9 * chars.length + 3) * kk;
  const data = new Uint8Array(W * H * 4);
  const hex = bg.replace('#', '');
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let i = 0; i < W * H; i++) data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  chars.forEach((ch, i) => {
    if (ch === ' ') return;
    const g = drawGlyph(ch, bg, fg, true);
    for (let gy = 0; gy < g.h; gy++) {
      const top = (1.5 + 9 * i) * kk + gy;
      const dst = (H - 1 - top) * W + kk;
      const src = (g.h - 1 - gy) * g.w;
      data.set(g.data.subarray(src * 4, (src + g.w) * 4), dst * 4);
    }
  });
  return { w: W, h: H, data, smooth: true, k: kk };
}
