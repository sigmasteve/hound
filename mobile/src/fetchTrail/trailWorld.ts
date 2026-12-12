import * as THREE from 'three';
import { POWER_SECONDS, type PowerKind } from './powers';
import { board as boardLook, rocket as rocketLook, trail as trailTheme, type HoundLook, type TrailLooks } from './trailLooks';
import { drawSign } from '../components/lanes/ledBoard';
import { barkTint, dirtTint, facade, groundTint, leafTint, tintTex, tuftTint, waterTint } from '../three/texKit';
import {
  CAUGHT_TREATS,
  CHASE_SECONDS,
  DEFAULT_SPEED,
    DOORS,
  LANE_SIGNS,
  bridgeAmount,
  halfWidth,
  laneCenters,
  laneCount,
  lanesChangeNear,
  lanesSmooth,
  nearestIndex,
  type LaneCount,
  ROOM_SECONDS,
  SKIP_METERS,
  trailCx,
  trailCy,
  trailPace,
  trailSlope,
  type DoorKind,
  type DoorsUsed,
  type TrailSpeed,
} from './trailPath';

// Fetch Trail's world (0325; the mock-up claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9):
// your hound runs a trail in three lanes, seen from behind. Plain three.js,
// driven a frame at a time by FetchTrail3D (React Three Fiber), loaded only
// behind HAS_3D. The world moves toward the hound: logs to jump, bushes to
// go round, treats to grab, a stick every 200 m. The gear (a hoverboard, a
// rocket, spring paws, a treat magnet) is the screen's to hand out; it only
// says what happened through onEvent.
//
// Since 0327 (Steve, Dec 2026, the mock-up's Fetch Trail board) the trail
// winds and rolls over hills (trailPath.ts): the lanes stay straight
// underneath and everything is drawn through bend(), so swiping and the
// checks don't change. Every 300 m a fence crosses it with two dog doors:
// +150 m, a treat room, or a squirrel to chase. Its pace is Admin's
// (setSpeed).
//
// The lanes change along the trail (trailPath.ts, Steve: "or at least
// different"): mostly 3, a meadow of 4 with three dog doors, a log bridge of
// 2 over a stream. Lanes are their centers across the trail (laneCenters),
// so a row, a door or the hound's target is a position, not an index; a
// sign by the trail says what's coming, and your hound moves to the nearest
// lane when they change.

import type { GearKey } from './gear';
import { FLAG, SALT, SPAWN_Z, TraceRecorder, TrailPlan, ghostAt, newSeed, rngFor } from './ghost';

export type { GearKey, DoorKind, DoorsUsed, TrailSpeed };
export type CrashKind = 'log' | 'bush' | 'fence' | 'root';
export type TrailEvent =
  | { type: 'meters'; m: number }
  | { type: 'treat'; n: number }
  | { type: 'crash'; kind: CrashKind }
  | { type: 'boardLost' }
  | { type: 'gearDone'; key: GearKey }
  // Power-ups (0338): picked up, run out, a shield that saved you.
  | { type: 'power'; kind: PowerKind }
  | { type: 'powerDone'; kind: PowerKind }
  | { type: 'shieldUsed' }
  | { type: 'door'; kind: DoorKind }
  | { type: 'roomEnd' }
  | { type: 'downhill' }
  // The lanes changed under your hound: how many now, and how many before.
  | { type: 'lanes'; n: LaneCount; from: LaneCount }
  // The squirrel chase: seconds left and how close you are (0 to 1).
  | { type: 'chase'; secs: number; close: number }
  | { type: 'chaseEnd'; caught: boolean }
  // A sponsor's bone picked up (0363): worth SPONSOR_BONE_TREATS.
  | { type: 'sponsorBone' }
  // Ghost mode (0372): you passed the ghost, it passed you, or its run ended
  // (where it stopped).
  | { type: 'ghost'; what: 'passed' | 'passedBy' | 'done'; at?: number };

const LANE = 1.45;
const TREES = 34;
// The drawn trail: from just behind the camera to past the fog.
const ZFROM = -10;
const ZTO = 100;
const RN = 90;
const TEX_M = 200 / 12;
const GX = 24;
const GZ = 40;

type ItemKind = 'log' | 'bush' | 'treat' | 'stick' | 'door' | 'fence' | 'root' | 'deco' | 'power';
type Item = {
  obj: THREE.Object3D;
  kind: ItemKind;
  lanes: number[];
  x: number;
  y: number;
  z: number;
  spin: number;
  door?: DoorKind;
  flap?: THREE.MeshBasicMaterial;
  power?: PowerKind;
  // A sponsor's piece (0363): its placement, and whether it's been seen yet.
  sponsor?: SponsorPiece;
  seen?: boolean;
};
// What a sponsor shows on the trail (Admin's placements), and what was seen.
export type SponsorPiece = 'arch' | 'billboards' | 'bones';
export interface TrailSponsor {
  color: string;
  sign: string;
  arch: boolean;
  billboards: boolean;
  bones: boolean;
}
export type SponsorSeen = Record<SponsorPiece, { views: number; seconds: number }>;
// A sponsor's sign and pieces count as seen while they're this close ahead.
const SPONSOR_VIEW_Z = 45;
const SPONSOR_BONE_TREATS = 5;
type Bend = { X: number; Y: number; yaw: number };
// A ribbon's sides from the trail's half width (w) and how much bridge (b).
type Ribbon = { geo: THREE.BufferGeometry; sides: (w: number, b: number) => [number, number]; lift: number; colors: boolean };

// How long each timed gear lasts, in seconds (the buttons count them down;
// Steve, Dec 2026). The Hoverboard isn't timed: it lasts until it takes a
// crash. Spring paws is 10 seconds or 2 big jumps, whichever comes first.
export const GEAR_SECONDS = { rocket: 7, magnet: 12, jump: 10 } as const;
export const SPRING_JUMPS = 2;

function std(color: string, roughness = 0.8) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}
function glow(color: string) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.4 });
}

export class TrailWorld {
  root = new THREE.Group();
  onEvent: (e: TrailEvent) => void = () => {};
  running = false;
  sky = '#9fd3ff';
  private t = 0;
  // Where the hound is heading across the trail: a lane's center.
  private lx = 0;
  private zone: LaneCount = 3;
  private aheadZone: LaneCount = 3;
  private nextDeco = 0;
  private x = 0;
  private y = 0;
  private vy = 0;
  private speed = 0;
  private dist = 0;
  // The trail's plan from the run's seed (ghost.ts): the row slots and
  // fences, and the numbers each draws from, so a ghost race runs the same
  // trail as the run it races.
  private seed = 1;
  private plan = new TrailPlan();
  private nextStick = 200;
  private nextPower = 150;
  private powerN = 0;
  private sponsorN = 0;
  private nextRoomRow = 0;
  // The run's time (running only: not paused, not at a crash), its treats,
  // and the trace a ghost of it plays back.
  private runT = 0;
  private treatsN = 0;
  private rec = new TraceRecorder();
  private ghost: {
    trace: number[];
    obj: THREE.Group;
    legs: THREE.Group[];
    tail: THREE.Group;
    rig: THREE.Group;
    tag: THREE.Mesh;
    mats: THREE.Material[];
    ahead: number;
    doneSaid: boolean;
  } | null = null;
  // A sponsor's billboards (every 500 m) and bones (every ~350 m), 0363.
  private sponsor: TrailSponsor | null = null;
  private nextBillboard = 80;
  private nextSponsorBone = 160;
  private sponsorSeenNow: SponsorSeen = { arch: { views: 0, seconds: 0 }, billboards: { views: 0, seconds: 0 }, bones: { views: 0, seconds: 0 } };
  private powerT: Record<PowerKind, number> = { double: 0, slow: 0, shield: 0 };
  private boardT = 0;
  private rocketT = 0;
  private magnetT = 0;
  private springT = 0;
  private springJumps = 0;
  // A jump in the air (Steve, Dec 2026: "my daughter testing said you can't
  // double jump and she crashes"): one more each time you leave the ground,
  // and a tap just before landing jumps as you land.
  private airJumps = 0;
  // Paused (Steve, Dec 2026: "Can we add a pause button?"): the world holds
  // still and ignores swipes, taps and gear until it's resumed.
  paused = false;
  private jumpBuf = 0;
  private flipT = 0;
  private safeT = 0;
  private items: Item[] = [];
  private lastMeters = -1;
  private pace: TrailSpeed = DEFAULT_SPEED;
  private roomT = 0;
  private chase: { t: number; gap: number; idx: number; tx: number; x: number; y: number; hopT: number; rootT: number; crumbT: number; hop: number; run: number; secs: number; close: number } | null = null;
  private doors: DoorsUsed = { skip: 0, room: 0, squirrel: 0, caught: 0 };
  private downSaid = false;
  // The bend measured from where the hound is: its side offset, heading and height.
  private c0 = 0;
  private tx = 0;
  private y0 = 0;
  private ribbons: Ribbon[] = [];
  private groundGeo!: THREE.BufferGeometry;
  private squirrel = new THREE.Group();
  private signMats: Partial<Record<string, THREE.MeshBasicMaterial>> = {};
  private railMat = std('#7a5230', 0.9);
  private flowerMats = ['#ff7eb6', '#ffd24a', '#ffffff', '#b98cff'].map((c) => std(c, 0.6));
  private postMat = std('#f4efe6', 0.7);
  private acornMat = std('#b07a3c', 0.5);
  private capMat = std('#6b4a2a', 0.9);
  private theme = trailTheme('trail_woodland');
  private camPos = new THREE.Vector3(0, 3, -5.5);
  private camLook = new THREE.Vector3(0, 1, 6);

  private hound = new THREE.Group();
  private rig = new THREE.Group();
  private legs: THREE.Group[] = [];
  private tail = new THREE.Group();
  private board = new THREE.Group();
  private rocket = new THREE.Group();
  private flame!: THREE.Mesh;
  private bubble!: THREE.Mesh;
  private springs: THREE.Mesh[] = [];
  private buddy = new THREE.Group();
  private sparkles: THREE.Mesh[] = [];
  private dust: THREE.Mesh[] = [];
  private props = new THREE.Group();
  private trees: THREE.Object3D[] = [];
  private ground!: THREE.Mesh;
  private path!: THREE.Mesh;
  private edges: THREE.Mesh[] = [];
  private pathMat!: THREE.MeshStandardMaterial;
  private dirtTex!: THREE.Texture;
  // Textures that slide with the run (Steve, Dec 2026: "more texture"):
  // offset.y moves k per meter run; water also flows across (flow per s).
  private scrolls: { tex: THREE.Texture; k: number; flow?: number }[] = [];
  // The props' materials, made once a world and shared (a theme's trees
  // used to make new ones each time it was put on).
  private propMats = new Map<string, THREE.Material | THREE.Material[]>();
  private logMat = std('#8a5a32');
  // The logs you jump (Steve, Dec 2026: "I hit it because the road is
  // brown, my hound is brown, and the log is brown"): birch bark, pale
  // with dark marks, cut ends with rings, moss on top and a dark outline, so one stands
  // out from the trail and the hound at speed. Built by logObj.
  private barkMat!: THREE.MeshStandardMaterial;
  private ringMat!: THREE.MeshStandardMaterial;
  private mossMat = std('#5fb043', 0.95);
  private inkMat = new THREE.MeshBasicMaterial({ color: '#1a120b', side: THREE.BackSide });
  private logGeos = new Map<string, THREE.CylinderGeometry>();
  // Every shape is made once and shared (Steve's daughter's iPad, Dec 2026:
  // a long run closed the app; each treat, bush, sign and door built its own
  // shapes and nothing freed them, so the memory grew until iOS stopped
  // Hound). Shared shapes are never freed while the world lives; a thing
  // with its own material marks it userData.own, and take() frees it.
  private shared = new Map<string, THREE.BufferGeometry>();
  private sg<T extends THREE.BufferGeometry>(kind: string, args: (number | boolean)[], make: () => T): T {
    const k = kind + ':' + args.join(',');
    let g = this.shared.get(k) as T | undefined;
    if (!g) {
      g = make();
      this.shared.set(k, g);
    }
    return g;
  }
  private powerMats = new Map<string, THREE.Material>();
  private powerMat(key: string, make: () => THREE.Material) {
    let m = this.powerMats.get(key);
    if (!m) {
      m = make();
      this.powerMats.set(key, m);
    }
    return m;
  }
  private bushMat = new THREE.MeshStandardMaterial({ color: '#2f7a36', roughness: 0.9, map: tintTex(leafTint().map, 2, 1) });
  // Treats: gold bones that glow a little, so they read at speed (a tester's
  // video, Dec 2026: the pale ones were hard to see in the grass).
  private treatMat = new THREE.MeshStandardMaterial({ color: '#ffcf3a', emissive: '#b07400', emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.15 });
  private looks: TrailLooks;
  // The shop's preview: what your hound shows off (Steve, Dec 2026: "The
  // rocket isn't appearing in the preview"; it only showed mid-run).
  private previewGear: 'board' | 'rocket' = 'board';

  constructor(look: HoundLook, looks: TrailLooks, private preview = false) {
    this.looks = looks;
    this.buildGround();
    this.buildHound(look);
    this.buildGear();
    this.buildSquirrel();
    this.root.add(this.props);
    this.setLooks(looks);
    this.root.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = true;
    });
  }

  // ── Building ──

  private buildGround() {
    const sun = new THREE.DirectionalLight('#fff3d6', 1.6);
    sun.position.set(-6, 14, -4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 20, bottom: -10, far: 60 });
    sun.target.position.set(0, 0, 8);
    this.root.add(sun, sun.target, new THREE.HemisphereLight('#ffffff', '#6a8f4a', 1.1));
    // The ground: a grid that follows the hills.
    const gPos = new Float32Array((GX + 1) * (GZ + 1) * 3);
    const gIdx: number[] = [];
    for (let j = 0; j <= GZ; j++)
      for (let i = 0; i <= GX; i++) {
        const k = (j * (GX + 1) + i) * 3;
        gPos[k] = -80 + (160 * i) / GX;
        gPos[k + 2] = -14 + (124 * j) / GZ;
      }
    for (let j = 0; j < GZ; j++)
      for (let i = 0; i < GX; i++) {
        const a = j * (GX + 1) + i;
        gIdx.push(a, a + GX + 1, a + 1, a + 1, a + GX + 1, a + GX + 2);
      }
    // Its texture coordinates in tiles of the ground texture (8 m), the
    // texture sliding as the run goes so the grass moves with the trail.
    const g = groundTint();
    const gUv = new Float32Array((GX + 1) * (GZ + 1) * 2);
    for (let j = 0; j <= GZ; j++)
      for (let i = 0; i <= GX; i++) {
        const k = (j * (GX + 1) + i) * 3;
        gUv.set([gPos[k] / g.m, gPos[k + 2] / g.m], (j * (GX + 1) + i) * 2);
      }
    this.groundGeo = new THREE.BufferGeometry();
    this.groundGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
    this.groundGeo.setAttribute('uv', new THREE.BufferAttribute(gUv, 2));
    this.groundGeo.setIndex(gIdx);
    const groundTex = tintTex(g.map, 1, 1);
    this.scrolls.push({ tex: groundTex, k: 1 / g.m });
    this.ground = new THREE.Mesh(this.groundGeo, new THREE.MeshStandardMaterial({ color: '#7fbf5a', roughness: 0.95, side: THREE.DoubleSide, map: groundTex }));
    this.ground.receiveShadow = true;
    this.ground.frustumCulled = false;
    this.root.add(this.ground);
    // Packed dirt: grain, pebbles, two ruts, now and then paw prints; a
    // tile 2 m along (ribbons' v is meters / TEX_M). Mipmapped (texKit), or
    // the far trail shimmers in stripes.
    const along = (m: number) => TEX_M / m;
    this.dirtTex = tintTex(dirtTint(), 1, along(2));
    this.scrolls.push({ tex: this.dirtTex, k: along(2) / TEX_M });
    // The path and its grass edges: ribbons along the bend.
    this.pathMat = new THREE.MeshStandardMaterial({ map: this.dirtTex, roughness: 0.95, side: THREE.DoubleSide, vertexColors: true });
    this.barkMat = new THREE.MeshStandardMaterial({ map: this.dataTex(this.barkData(), 32, 64, true), roughness: 0.95 });
    this.ringMat = new THREE.MeshStandardMaterial({ map: this.dataTex(this.ringData(), 64, 64, false), roughness: 0.8 });
    this.path = this.ribbon(this.pathMat, (w) => [-w, w], 0.02, true);
    const tuft = tuftTint();
    const edgeTex = tintTex(tuft.map, 1, along(tuft.m));
    this.scrolls.push({ tex: edgeTex, k: along(tuft.m) / TEX_M });
    const edgeMat = () => new THREE.MeshStandardMaterial({ color: '#5d8f3e', roughness: 0.95, map: edgeTex });
    this.edges.push(this.ribbon(edgeMat(), (w) => [-w - 0.35, -w], 0.06), this.ribbon(edgeMat(), (w) => [w, w + 0.35], 0.06));
    for (const e of this.edges) (e.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    // The stream either side of a log bridge.
    const wt = waterTint();
    const waterTex = tintTex(wt.map, 1, along(wt.m));
    this.scrolls.push({ tex: waterTex, k: along(wt.m) / TEX_M, flow: 0.12 });
    const water = new THREE.MeshStandardMaterial({ color: '#4aa3df', roughness: 0.25, side: THREE.DoubleSide, map: waterTex });
    this.ribbon(water, (w, b) => [-w - 0.35 - 2.4 * b, -w - 0.35], 0.035);
    this.ribbon(water, (w, b) => [w + 0.35, w + 0.35 + 2.4 * b], 0.035);
    for (let k = 0; k < 6; k++) {
      const c = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const p = new THREE.Mesh(this.sg('Sphere', [1.6 - j * 0.3, 12, 10], () => new THREE.SphereGeometry(1.6 - j * 0.3, 12, 10)), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
        p.position.set(j * 1.5, (j % 2) * 0.4, 0);
        c.add(p);
      }
      c.position.set(-30 + k * 12, 16 + (k % 2) * 3, 80);
      this.root.add(c);
    }
  }

  private ribbon(material: THREE.Material, sides: Ribbon['sides'], lift: number, colors = false) {
    const pos = new Float32Array((RN + 1) * 6);
    const uv = new Float32Array((RN + 1) * 4);
    const nrm = new Float32Array((RN + 1) * 6);
    const idx: number[] = [];
    for (let i = 0; i <= RN; i++) {
      const v = (i * (ZTO - ZFROM)) / RN / TEX_M;
      uv.set([0, v, 1, v], i * 4);
      nrm.set([0, 1, 0, 0, 1, 0], i * 6);
    }
    for (let i = 0; i < RN; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    if (colors) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array((RN + 1) * 6).fill(1), 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.ribbons.push({ geo, sides, lift, colors });
    return mesh;
  }

  // The squirrel to chase: seen from behind as it runs, its bushy tail up.
  private buildSquirrel() {
    const fur = std('#a46b45', 0.85);
    const body = new THREE.Mesh(this.sg('Sphere', [0.24, 14, 10], () => new THREE.SphereGeometry(0.24, 14, 10)), fur);
    body.scale.set(0.9, 1, 1.3);
    body.position.set(0, 0.32, 0);
    const head = new THREE.Mesh(this.sg('Sphere', [0.16, 12, 10], () => new THREE.SphereGeometry(0.16, 12, 10)), fur);
    head.position.set(0, 0.5, 0.26);
    this.squirrel.add(body, head);
    for (const x of [-0.08, 0.08]) {
      const e = new THREE.Mesh(this.sg('Cone', [0.05, 0.12, 6], () => new THREE.ConeGeometry(0.05, 0.12, 6)), fur);
      e.position.set(x, 0.66, 0.24);
      this.squirrel.add(e);
    }
    const tailMat = std('#b97f55', 0.95);
    for (const [r, y, z, sx] of [[0.2, 0.42, -0.34, 1.1], [0.25, 0.74, -0.46, 1.25], [0.21, 1.02, -0.3, 1.2], [0.12, 1.16, -0.1, 1.1]]) {
      const t = new THREE.Mesh(this.sg('Sphere', [r, 14, 10], () => new THREE.SphereGeometry(r, 14, 10)), tailMat);
      t.scale.set(sx, 1.3, 1);
      t.position.set(0, y, z);
      this.squirrel.add(t);
    }
    const tip = new THREE.Mesh(this.sg('Sphere', [0.1, 10, 8], () => new THREE.SphereGeometry(0.1, 10, 8)), std('#f1dcc0', 0.9));
    tip.position.set(0, 1.2, -0.02);
    this.squirrel.add(tip);
    this.squirrel.scale.setScalar(2);
    this.squirrel.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = true;
    });
  }

  // A sign in LED dots (a phone's 3D can't draw text): over a dog door, or
  // by the trail before the lanes change.
  private ghostName = '';
  private signMat(kind: DoorKind | `lanes${LaneCount}` | 'sponsor' | 'ghost') {
    if (!this.signMats[kind]) {
      const lanes = kind.startsWith('lanes') ? (Number(kind.slice(5)) as LaneCount) : null;
      const p =
        kind === 'sponsor'
          ? drawSign(ledText(this.sponsor?.sign ?? ''), '#14141f', '#ffffff')
          : kind === 'ghost'
            ? drawSign(ledText(this.ghostName) || 'GHOST', '#241a4a', '#d9ccff')
          : lanes
            ? drawSign(LANE_SIGNS[lanes], '#5a3d22', lanes === 4 ? '#8fe36b' : lanes === 2 ? '#7fe8ff' : '#ffd24a')
            : drawSign(DOORS[kind as DoorKind].sign, '#1b1a2b', DOORS[kind as DoorKind].color);
      const tex = new THREE.DataTexture(p.data, p.w, p.h, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      const m = new THREE.MeshBasicMaterial({ map: tex, fog: false });
      m.userData.w = p.w;
      m.userData.h = p.h;
      this.signMats[kind] = m;
    }
    return this.signMats[kind]!;
  }

  // Grey speckles over white: tinted by the path's colour, so one texture
  // serves every trail theme. A phone's 3D can't draw a canvas, so pixels.
  private dataTex(data: Uint8Array, w: number, h: number, wrap: boolean) {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  }

  // Bark: birch, pale with dark marks (lenticels) running round the log
  // and a few darker knots, so it never reads as the brown trail or a
  // brown hound (u goes round the log, v along it).
  private barkData() {
    const W = 32, H = 64;
    const d = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      const n = 0.92 + Math.random() * 0.1;
      d.set([236 * n, 230 * n, 218 * n, 255].map((c) => Math.min(255, c)), i * 4);
    }
    const dark = (u: number, v: number, c: number) => d.set([c, c * 0.92, c * 0.85, 255], ((((v % H) + H) % H) * W + (((u % W) + W) % W)) * 4);
    // Dashes: 3-9 texels round the log, 1-2 along it.
    for (let k = 0; k < 46; k++) {
      const u0 = Math.floor(Math.random() * W), v0 = Math.floor(Math.random() * H);
      const len = 3 + Math.floor(Math.random() * 7), thick = Math.random() < 0.35 ? 2 : 1;
      for (let t = 0; t < len; t++) for (let q = 0; q < thick; q++) dark(u0 + t, v0 + q, 40 + Math.random() * 30);
    }
    // Knots.
    for (let k = 0; k < 4; k++) {
      const u0 = Math.floor(Math.random() * W), v0 = Math.floor(Math.random() * H);
      for (let du = -1; du <= 1; du++) for (let dv = -2; dv <= 2; dv++) if (Math.abs(du) + Math.abs(dv) < 3) dark(u0 + du, v0 + dv, 55);
    }
    return d;
  }

  // A cut end: pale wood with darker growth rings and a bark rim.
  private ringData() {
    const W = 64;
    const d = new Uint8Array(W * W * 4);
    for (let j = 0; j < W; j++)
      for (let i = 0; i < W; i++) {
        const dx = (i + 0.5) / W - 0.5, dy = (j + 0.5) / W - 0.5;
        const r = Math.sqrt(dx * dx + dy * dy) * 2;
        let c: number[];
        if (r > 0.86) c = [70, 52, 38];
        else {
          const ring = Math.abs(Math.sin(r * 26 + Math.sin(dx * 9) * 0.6)) > 0.86;
          c = ring ? [196, 146, 86] : r < 0.08 ? [205, 160, 100] : [244, 214, 160];
        }
        d.set([c[0], c[1], c[2], 255], (j * W + i) * 4);
      }
    return d;
  }

  // A log lying across the trail, len long and r thick, its middle at the
  // group's origin, along x.
  private logObj(len: number, r = 0.28) {
    const key = `${len.toFixed(2)}:${r}`;
    let geo = this.logGeos.get(key);
    if (!geo) {
      geo = new THREE.CylinderGeometry(r, r, len, 14, 1, true);
      // The bark's grooves at about the same size on every log.
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * len * 0.7);
      this.logGeos.set(key, geo);
    }
    const o = new THREE.Group();
    const body = new THREE.Group();
    body.rotation.z = Math.PI / 2;
    const bark = new THREE.Mesh(geo, this.barkMat);
    bark.castShadow = true;
    const ink = new THREE.Mesh(geo, this.inkMat);
    ink.scale.set(1.12, 1.02, 1.12);
    body.add(bark, ink);
    for (const s of [-1, 1]) {
      const end = new THREE.Mesh(this.sg('Circle', [r * 0.99, 18], () => new THREE.CircleGeometry(r * 0.99, 18)), this.ringMat);
      end.position.y = (s * len) / 2;
      end.rotation.x = -s * Math.PI / 2;
      body.add(end);
    }
    o.add(body);
    // Moss along the top.
    for (let k = 0, n = Math.max(1, Math.round(len / 1.1)); k < n; k++) {
      const m = new THREE.Mesh(this.sg('Sphere', [r * 0.55, 8, 6], () => new THREE.SphereGeometry(r * 0.55, 8, 6)), this.mossMat);
      m.scale.set(1.3, 0.35, 0.9);
      m.position.set(-len / 2 + ((k + 0.5) * len) / n + (Math.random() - 0.5) * 0.3, r * 0.92, (Math.random() - 0.5) * 0.12);
      o.add(m);
    }
    return o;
  }

  // Your hound (Steve's tester, Dec 2026: it "looks too round", and in the
  // Trail shop it had no eyes). A slimmer body, longer than it is wide, with
  // a chest and haunches; the head up on a neck so it shows over the back
  // from the chase camera; ears that hang at the sides of the head; a tail
  // that curls up from the top of the rump and wags; eyes, a nose and
  // eyebrows on the face, which the shop's turning preview shows.
  private buildHound(look: HoundLook) {
    const p = this.houndParts(look);
    this.rig = p.rig;
    this.legs = p.legs;
    this.tail = p.tail;
    this.hound.add(this.rig);
    this.root.add(this.hound);
  }

  // A hound's body in its Kennel look: yours, or a ghost's (0372).
  private houndParts(look: HoundLook) {
    const rig = new THREE.Group();
    const legs: THREE.Group[] = [];
    const tail = new THREE.Group();
    const fur = std(look.coat, 0.85);
    const dark = std(look.dark, 0.9);
    const light = std(look.light, 0.85);
    const ink = std('#1b1612', 0.4);
    const white = std('#ffffff', 0.3);
    const body = new THREE.Mesh(this.sg('Capsule', [0.34, 0.95, 6, 14], () => new THREE.CapsuleGeometry(0.34, 0.95, 6, 14)), fur);
    body.rotation.x = Math.PI / 2;
    // Narrower than it is tall, so from behind it's a dog's back, not a ball.
    body.scale.set(0.82, 1, 1.05);
    body.position.set(0, 1.0, 0);
    const chest = new THREE.Mesh(this.sg('Sphere', [0.36, 16, 12], () => new THREE.SphereGeometry(0.36, 16, 12)), light);
    chest.scale.set(0.85, 1, 0.8);
    chest.position.set(0, 1.05, 0.52);
    rig.add(body, chest);
    for (const sx of [-1, 1]) {
      const haunch = new THREE.Mesh(this.sg('Sphere', [0.17, 12, 10], () => new THREE.SphereGeometry(0.17, 12, 10)), fur);
      haunch.scale.set(0.8, 1.2, 1.25);
      haunch.position.set(sx * 0.17, 0.95, -0.42);
      rig.add(haunch);
    }
    const neck = new THREE.Mesh(this.sg('Cylinder', [0.17, 0.22, 0.5, 12], () => new THREE.CylinderGeometry(0.17, 0.22, 0.5, 12)), fur);
    neck.position.set(0, 1.38, 0.62);
    neck.rotation.x = 0.55;
    rig.add(neck);
    const head = new THREE.Group();
    head.position.set(0, 1.72, 0.78);
    rig.add(head);
    const skull = new THREE.Mesh(this.sg('Sphere', [0.3, 18, 14], () => new THREE.SphereGeometry(0.3, 18, 14)), fur);
    skull.scale.set(1, 0.95, 1.05);
    const snout = new THREE.Mesh(this.sg('Capsule', [0.13, 0.16, 6, 12], () => new THREE.CapsuleGeometry(0.13, 0.16, 6, 12)), light);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, -0.08, 0.3);
    const nose = new THREE.Mesh(this.sg('Sphere', [0.07, 12, 10], () => new THREE.SphereGeometry(0.07, 12, 10)), ink);
    nose.scale.set(1.2, 0.85, 0.9);
    nose.position.set(0, -0.04, 0.5);
    head.add(skull, snout, nose);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(this.sg('Sphere', [0.065, 12, 10], () => new THREE.SphereGeometry(0.065, 12, 10)), white);
      eye.position.set(sx * 0.12, 0.06, 0.25);
      const pupil = new THREE.Mesh(this.sg('Sphere', [0.04, 10, 8], () => new THREE.SphereGeometry(0.04, 10, 8)), ink);
      pupil.position.set(sx * 0.125, 0.06, 0.305);
      const shine = new THREE.Mesh(this.sg('Sphere', [0.012, 6, 4], () => new THREE.SphereGeometry(0.012, 6, 4)), white);
      shine.position.set(sx * 0.115, 0.08, 0.34);
      const brow = new THREE.Mesh(this.sg('Box', [0.1, 0.025, 0.03], () => new THREE.BoxGeometry(0.1, 0.025, 0.03)), dark);
      brow.position.set(sx * 0.12, 0.15, 0.26);
      brow.rotation.z = sx * -0.25;
      head.add(eye, pupil, shine, brow);
    }
    if (look.ears === 'perky') {
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(this.sg('Cone', [0.12, 0.36, 8], () => new THREE.ConeGeometry(0.12, 0.36, 8)), dark);
        e.position.set(sx * 0.18, 0.34, -0.02);
        e.rotation.z = sx * -0.2;
        head.add(e);
      }
    } else {
      // Floppy or short: hanging at the sides of the head, a little out.
      const len = look.ears === 'short' ? 0.24 : 0.42;
      for (const sx of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(sx * 0.27, 0.16, -0.02);
        pivot.rotation.z = sx * 0.35;
        const e = new THREE.Mesh(this.sg('Capsule', [0.075, len, 4, 8], () => new THREE.CapsuleGeometry(0.075, len, 4, 8)), dark);
        e.scale.set(1, 1, 1.8);
        e.position.y = -len / 2;
        pivot.add(e);
        head.add(pivot);
      }
    }
    if (look.neck) {
      const neckMat = std(look.neck, 0.6);
      const ring = new THREE.Mesh(this.sg('Torus', [0.22, look.neckKind === 'bandana' ? 0.08 : 0.045, 8, 20], () => new THREE.TorusGeometry(0.22, look.neckKind === 'bandana' ? 0.08 : 0.045, 8, 20)), neckMat);
      ring.position.set(0, 1.42, 0.6);
      ring.rotation.x = 1.1;
      rig.add(ring);
      if (look.neckKind === 'bandana') {
        const knot = new THREE.Mesh(this.sg('Cone', [0.14, 0.26, 4], () => new THREE.ConeGeometry(0.14, 0.26, 4)), neckMat);
        knot.position.set(0, 1.24, 0.74);
        knot.rotation.x = Math.PI + 0.4;
        rig.add(knot);
      }
    }
    for (const [x, z] of [[-0.2, 0.5], [0.2, 0.5], [-0.2, -0.5], [0.2, -0.5]]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.85, z);
      const leg = new THREE.Mesh(this.sg('Cylinder', [0.095, 0.08, 0.8, 8], () => new THREE.CylinderGeometry(0.095, 0.08, 0.8, 8)), fur);
      leg.position.y = -0.4;
      const paw = new THREE.Mesh(this.sg('Sphere', [0.11, 8, 6], () => new THREE.SphereGeometry(0.11, 8, 6)), light);
      paw.scale.set(1, 0.7, 1.3);
      paw.position.set(0, -0.8, 0.03);
      pivot.add(leg, paw);
      legs.push(pivot);
      rig.add(pivot);
    }
    // The tail: from the top of the rump, curling up, with a light tip.
    tail.position.set(0, 1.22, -0.78);
    const t1 = new THREE.Mesh(this.sg('Cylinder', [0.05, 0.075, 0.32, 8], () => new THREE.CylinderGeometry(0.05, 0.075, 0.32, 8)), fur);
    t1.position.y = 0.16;
    const t2 = new THREE.Mesh(this.sg('Cylinder', [0.035, 0.05, 0.26, 8], () => new THREE.CylinderGeometry(0.035, 0.05, 0.26, 8)), fur);
    t2.position.set(0, 0.4, 0.06);
    t2.rotation.x = 0.45;
    const tip = new THREE.Mesh(this.sg('Sphere', [0.05, 8, 6], () => new THREE.SphereGeometry(0.05, 8, 6)), light);
    tip.position.set(0, 0.52, 0.12);
    tail.add(t1, t2, tip);
    tail.rotation.x = -0.55;
    rig.add(tail);
    return { rig, legs, tail };
  }

  private buildGear() {
    const deck = new THREE.Mesh(this.sg('Box', [1.0, 0.08, 2.1], () => new THREE.BoxGeometry(1.0, 0.08, 2.1)), std('#6a4fd3', 0.4));
    this.board.add(deck);
    for (const x of [-0.5, 0.5]) {
      const e = new THREE.Mesh(this.sg('Box', [0.06, 0.1, 2.1], () => new THREE.BoxGeometry(0.06, 0.1, 2.1)), glow('#7fe8ff'));
      e.position.x = x;
      this.board.add(e);
    }
    this.hound.add(this.board);
    const tube = new THREE.Mesh(this.sg('Cylinder', [0.18, 0.18, 0.9, 12], () => new THREE.CylinderGeometry(0.18, 0.18, 0.9, 12)), std('#e5484d', 0.4));
    const nose = new THREE.Mesh(this.sg('Cone', [0.18, 0.35, 12], () => new THREE.ConeGeometry(0.18, 0.35, 12)), std('#f2f1f8', 0.4));
    nose.position.y = 0.62;
    this.flame = new THREE.Mesh(this.sg('Cone', [0.14, 0.7, 10], () => new THREE.ConeGeometry(0.14, 0.7, 10)), new THREE.MeshBasicMaterial({ color: '#ffb347' }));
    this.flame.rotation.x = Math.PI;
    this.flame.position.y = -0.8;
    this.rocket.add(tube, nose, this.flame);
    this.rocket.position.set(0, 1.4, -0.3);
    this.rocket.rotation.x = -0.5;
    this.rig.add(this.rocket);
    this.bubble = new THREE.Mesh(this.sg('Sphere', [1.5, 16, 12], () => new THREE.SphereGeometry(1.5, 16, 12)), new THREE.MeshBasicMaterial({ color: '#ffd24a', wireframe: true, transparent: true, opacity: 0.35 }));
    this.bubble.position.y = 1;
    this.hound.add(this.bubble);
    for (const x of [-0.24, 0.24]) {
      const s = new THREE.Mesh(this.sg('Torus', [0.1, 0.035, 6, 12], () => new THREE.TorusGeometry(0.1, 0.035, 6, 12)), glow('#7fd6b0'));
      s.position.set(x, 0.06, 0.5);
      s.rotation.x = Math.PI / 2;
      this.springs.push(s);
      this.rig.add(s);
    }
    // The extras: a squirrel buddy, sparkles, paw-print dust.
    const sq = std('#a0522d');
    const sb = new THREE.Mesh(this.sg('Sphere', [0.22, 12, 10], () => new THREE.SphereGeometry(0.22, 12, 10)), sq);
    sb.scale.set(1, 1.2, 1);
    sb.position.y = 0.25;
    const sh = new THREE.Mesh(this.sg('Sphere', [0.14, 12, 10], () => new THREE.SphereGeometry(0.14, 12, 10)), sq);
    sh.position.set(0, 0.55, 0.08);
    const st = new THREE.Mesh(this.sg('Sphere', [0.2, 12, 10], () => new THREE.SphereGeometry(0.2, 12, 10)), std('#c27a4a'));
    st.scale.set(0.7, 1.6, 0.7);
    st.position.set(0, 0.45, -0.25);
    this.buddy.add(sb, sh, st);
    this.buddy.position.set(1.3, 0, 0.6);
    this.hound.add(this.buddy);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(this.sg('Sphere', [0.06, 8, 6], () => new THREE.SphereGeometry(0.06, 8, 6)), new THREE.MeshBasicMaterial({ color: '#ffd24a' }));
      this.sparkles.push(m);
      this.hound.add(m);
    }
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(this.sg('Cylinder', [0.09, 0.09, 0.02, 10], () => new THREE.CylinderGeometry(0.09, 0.09, 0.02, 10)), new THREE.MeshBasicMaterial({ color: '#8a6a40' }));
      m.position.set(i % 2 ? 0.25 : -0.25, 0.03, -1.4 - i * 0.35);
      this.dust.push(m);
      this.hound.add(m);
    }
  }

  // The shop's preview on the Rockets tab wears the rocket; elsewhere the board.
  setPreviewGear(g: 'board' | 'rocket') {
    this.previewGear = g;
  }

  // The Trail shop's looks: the board, the rocket, the trail, the extra.
  setLooks(looks: TrailLooks) {
    this.looks = looks;
    const b = boardLook(looks.board);
    const r = rocketLook(looks.rocket);
    const th = trailTheme(looks.trail);
    (this.board.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.color.set(b.deck);
    for (const e of this.board.children.slice(1) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]) {
      e.material.color.set(b.edge);
      e.material.emissive.set(b.edge);
    }
    const [tube, nose] = this.rocket.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
    tube.material.color.set(r.body);
    nose.material.color.set(r.nose);
    (this.flame.material as THREE.MeshBasicMaterial).color.set(r.fire);
    this.theme = th;
    this.sky = th.sky;
    (this.ground.material as THREE.MeshStandardMaterial).color.set(th.ground);
    this.pathMat.color.set(th.path);
    for (const e of this.edges) (e.material as THREE.MeshStandardMaterial).color.set(th.edge);
    this.buildProps(th.prop);
  }

  // A prop material, made once a world: bark on trunks, leaves on trees and
  // palms (snow is the leaves in white), windows on the city's buildings.
  private pm<T extends THREE.Material | THREE.Material[]>(key: string, make: () => T): T {
    let m = this.propMats.get(key);
    if (!m) {
      m = make();
      this.propMats.set(key, m);
    }
    return m as T;
  }
  private barkOf(color: string, ry: number) {
    return this.pm(`bark:${color}:${ry}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.95, map: tintTex(barkTint().map, 2, ry) }));
  }
  private leavesOf(color: string) {
    return this.pm(`leaf:${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.9, map: tintTex(leafTint().map, 2, 2) }));
  }

  private buildProps(kind: string) {
    for (const t of this.trees) this.props.remove(t);
    this.trees = [];
    for (let i = 0; i < TREES; i++) {
      const p = new THREE.Group();
      const side = i % 2 ? 1 : -1;
      if (kind === 'tree' || kind === 'snowtree') {
        const trunk = new THREE.Mesh(this.sg('Cylinder', [0.18, 0.25, 1.4, 8], () => new THREE.CylinderGeometry(0.18, 0.25, 1.4, 8)), this.barkOf('#7a5230', 1.5));
        trunk.position.y = 0.7;
        p.add(trunk);
        for (let j = 0; j < 3; j++) {
          const c = new THREE.Mesh(this.sg('Cone', [1.3 - j * 0.3, 1.6, 10], () => new THREE.ConeGeometry(1.3 - j * 0.3, 1.6, 10)), this.leavesOf(kind === 'snowtree' && j === 2 ? '#ffffff' : i % 3 ? '#3f8a3a' : '#2f7a36'));
          c.position.y = 1.7 + j * 0.8;
          p.add(c);
        }
      } else if (kind === 'palm') {
        const trunk = new THREE.Mesh(this.sg('Cylinder', [0.14, 0.2, 3.2, 8], () => new THREE.CylinderGeometry(0.14, 0.2, 3.2, 8)), this.barkOf('#a0784a', 4));
        trunk.position.y = 1.6;
        trunk.rotation.z = side * 0.12;
        p.add(trunk);
        for (let j = 0; j < 5; j++) {
          const leaf = new THREE.Mesh(this.sg('Sphere', [0.7, 10, 6], () => new THREE.SphereGeometry(0.7, 10, 6)), this.leavesOf('#3fa055'));
          leaf.scale.set(1.4, 0.15, 0.4);
          leaf.position.set(Math.cos(j * 1.25) * 0.7, 3.2, Math.sin(j * 1.25) * 0.7);
          leaf.rotation.y = -j * 1.25;
          p.add(leaf);
        }
      } else if (kind === 'building') {
        const h = 2.5 + (i % 4) * 1.4;
        // A bay of windows a side, a floor every 3 m (texKit's facade is 4
        // bays by 4 floors of 3 m).
        const col = ['#c9a27a', '#8fa3c0', '#d9d4c7', '#b9867a'][i % 4];
        const mats = this.pm(`bld:${col}:${h}`, () => {
          const side = new THREE.MeshStandardMaterial({ roughness: 0.8, map: tintTex(facade(col, 21 + (i % 4), 0.3).map, 0.25, h / 12.2) });
          const top = std(col);
          return [side, side, top, top, side, side];
        });
        const b = new THREE.Mesh(this.sg('Box', [2.2, h, 2.2], () => new THREE.BoxGeometry(2.2, h, 2.2)), mats);
        b.position.y = h / 2;
        p.add(b);
      } else {
        const pk = new THREE.Mesh(this.sg('Sphere', [0.45, 14, 10], () => new THREE.SphereGeometry(0.45, 14, 10)), this.pm('pumpkin', () => glow('#f08a24')));
        pk.scale.y = 0.75;
        pk.position.y = 0.34;
        const stem = new THREE.Mesh(this.sg('Cylinder', [0.05, 0.06, 0.2, 6], () => new THREE.CylinderGeometry(0.05, 0.06, 0.2, 6)), this.pm('stem', () => std('#3a6a2a')));
        stem.position.y = 0.72;
        p.add(pk, stem);
      }
      p.userData = { x: side * (4 + ((i * 37) % 60) / 10), z: i * 3.2 - 6 };
      p.scale.setScalar(0.8 + ((i * 13) % 6) / 10);
      p.traverse((m) => {
        if ((m as THREE.Mesh).isMesh) m.castShadow = true;
      });
      this.trees.push(p);
      this.props.add(p);
    }
  }

  // ── A run ──

  // Admin's pace (fetch_state's speed): start, faster every 100 m, top.
  setSpeed(speed: TrailSpeed) {
    this.pace = speed;
  }

  // seed: the trail to run (a ghost's, to race it on its own trail), or a
  // new one. The seed it ran is `seedOf`.
  start(seed?: number) {
    for (const it of this.items.slice()) this.take(it);
    this.items = [];
    if (this.chase) this.root.remove(this.squirrel);
    this.chase = null;
    this.seed = seed && seed > 0 ? Math.floor(seed) : newSeed();
    this.plan = new TrailPlan(this.pace);
    Object.assign(this, { lx: 0, x: 0, y: 0, vy: 0, dist: 0, nextStick: 200, powerN: 0, sponsorN: 0, nextRoomRow: 0, runT: 0, treatsN: 0, powerT: { double: 0, slow: 0, shield: 0 }, nextDeco: 0, zone: 3, aheadZone: 3, roomT: 0, boardT: 0, rocketT: 0, magnetT: 0, springT: 0, springJumps: 0, airJumps: 0, jumpBuf: 0, flipT: 0, safeT: 0, lastMeters: -1, downSaid: false });
    this.nextPower = 120 + rngFor(this.seed, 0, SALT.powerGap)() * 80;
    this.rec.reset();
    if (this.ghost) {
      this.ghost.ahead = 0;
      this.ghost.doneSaid = false;
    }
    this.doors = { skip: 0, room: 0, squirrel: 0, caught: 0 };
    this.nextBillboard = 80;
    this.nextSponsorBone = 160 + rngFor(this.seed, 0, SALT.sponsor)() * 60;
    this.sponsorSeenNow = { arch: { views: 0, seconds: 0 }, billboards: { views: 0, seconds: 0 }, bones: { views: 0, seconds: 0 } };
    if (this.sponsor?.arch) this.addSponsorArch(16);
    this.paused = false;
    this.tint(null);
    this.running = true;
  }

  get meters() {
    return Math.floor(this.dist);
  }

  get seedOf() {
    return this.seed;
  }

  // The run's trace so far, with a last sample for where it ended (ghost.ts).
  trace(): number[] {
    this.sample(true);
    return this.rec.data.slice();
  }

  // Ghost mode (0372): a run to race, its hound see-through on the trail,
  // its name over it. null takes it away.
  setGhost(g: { trace: number[]; look: HoundLook; name: string } | null) {
    if (this.ghost) {
      this.root.remove(this.ghost.obj);
      for (const m of this.ghost.mats) m.dispose();
      this.ghost = null;
    }
    const old = this.signMats.ghost;
    if (old) {
      old.map?.dispose();
      old.dispose();
      delete this.signMats.ghost;
    }
    if (!g || g.trace.length < 5) return;
    this.ghostName = g.name;
    const p = this.houndParts(g.look);
    const obj = new THREE.Group();
    obj.add(p.rig);
    // See-through and a little lilac: a ghost, not a second hound.
    const mats: THREE.Material[] = [];
    const made = new Set<THREE.Material>();
    p.rig.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      made.add(src);
      const m = new THREE.MeshStandardMaterial({ color: src.color, emissive: '#8f7bff', emissiveIntensity: 0.35, transparent: true, opacity: 0.45, depthWrite: false, roughness: 0.6 });
      mats.push(m);
      mesh.material = m;
      mesh.castShadow = false;
    });
    for (const m of made) m.dispose();
    const sm = this.signMat('ghost');
    const tw = sm.userData.w * 0.022;
    const th = sm.userData.h * 0.022;
    const tag = new THREE.Mesh(this.sg('Plane', [tw, th], () => new THREE.PlaneGeometry(tw, th)), sm);
    tag.position.y = 2.6;
    tag.rotation.y = Math.PI;
    obj.add(tag);
    obj.visible = false;
    this.root.add(obj);
    this.ghost = { trace: g.trace, obj, legs: p.legs, tail: p.tail, rig: p.rig, tag, mats, ahead: 0, doneSaid: false };
  }

  // Where the ghost is against you: meters ahead (+) or behind (-), its
  // treats so far, and whether its run has ended.
  ghostInfo(): { gap: number; dist: number; treats: number; done: boolean } | null {
    if (!this.ghost) return null;
    const g = ghostAt(this.ghost.trace, this.runT);
    if (!g) return null;
    return { gap: g.dist - this.dist, dist: g.dist, treats: g.treats, done: g.done };
  }

  private stepGhost(dt: number, run: boolean) {
    const gh = this.ghost;
    if (!gh) return;
    const g = ghostAt(gh.trace, this.runT);
    if (!g) return;
    const z = g.dist - this.dist;
    gh.obj.visible = z > -9 && z < 80;
    // Side by side with yours: nudged over so both show.
    const x = Math.abs(z) < 2.5 && Math.abs(g.x - this.x) < 0.6 ? g.x + (this.x <= 0 ? 0.75 : -0.75) : g.x;
    const down = g.done || (g.flags & FLAG.down) !== 0;
    const air = (g.flags & FLAG.air) !== 0;
    const ph = this.t * (run && !down ? this.speed * 1.1 : 3);
    gh.legs.forEach((l, i) => {
      l.rotation.x = down ? 0.9 : Math.sin(ph + (i < 2 ? 0 : Math.PI)) * (run ? 0.8 : 0.15) * (air ? 0.3 : 1);
    });
    gh.tail.rotation.z = Math.sin(this.t * (down ? 3 : 14)) * 0.5;
    const ride = (g.flags & FLAG.rocket) !== 0 ? 4 : (g.flags & FLAG.board) !== 0 ? 0.3 : 0;
    const y = ride + (air && !ride ? 0.9 + Math.sin(this.t * 9) * 0.25 : 0);
    this.place(gh.obj, x, y, Math.max(-9, z));
    // Its run ended: it lies down where it stopped, and the name stays up.
    gh.rig.rotation.z = down ? 1.25 : 0;
    gh.rig.position.y = down ? 0.35 : 0;
    gh.tag.position.y = down ? 1.6 : 2.6;
    if (!run || this.preview) return;
    // Passing and being passed (2 m either way, so it doesn't flicker).
    if (gh.ahead >= 0 && z < -2) {
      gh.ahead = -1;
      this.onEvent({ type: 'ghost', what: 'passed' });
    } else if (gh.ahead <= 0 && z > 2) {
      if (gh.ahead < 0) this.onEvent({ type: 'ghost', what: 'passedBy' });
      gh.ahead = 1;
    }
    if (g.done && !gh.doneSaid) {
      gh.doneSaid = true;
      this.onEvent({ type: 'ghost', what: 'done', at: Math.floor(g.dist) });
    }
    void dt;
  }

  private flags() {
    return (this.boardT > 0 ? FLAG.board : 0) | (this.rocketT > 0 ? FLAG.rocket : 0) | (this.y > 0.05 ? FLAG.air : 0) | (this.running ? 0 : FLAG.down);
  }

  private sample(force = false) {
    this.rec.add(this.runT, this.dist, this.x, this.treatsN, this.flags(), force);
  }

  private gotTreats(n: number) {
    this.treatsN += n;
    this.onEvent({ type: 'treat', n });
  }

  private stepPower() {
    this.powerN += 1;
    this.nextPower += 250 + rngFor(this.seed, this.powerN, SALT.powerGap)() * 100;
  }

  private stepSponsorBone() {
    this.sponsorN += 1;
    this.nextSponsorBone += 320 + rngFor(this.seed, this.sponsorN, SALT.sponsor)() * 80;
  }

  // The dog doors this run went through, for fetch_run_finish.
  // The live sponsor's pieces on the trail (0363), or none.
  setSponsor(s: TrailSponsor | null) {
    this.sponsor = s;
    delete this.signMats.sponsor;
  }

  // What the run showed of the sponsor: views and seconds on screen.
  sponsorSeen(): SponsorSeen {
    return this.sponsorSeenNow;
  }

  doorsUsed(): DoorsUsed {
    return { ...this.doors };
  }

  pause(on: boolean) {
    this.paused = on;
  }

  jump() {
    if (!this.running || this.paused || this.rocketT > 0) return;
    if (this.y > 0) {
      // In the air: the double jump, a flip and a lift that keeps you over a
      // second log (at most about 1.56 m, so bushes still need going round
      // or Spring paws); else remember the tap for the landing.
      if (this.airJumps > 0) {
        this.airJumps -= 1;
        this.vy = 5;
        this.flipT = 0.4;
      } else this.jumpBuf = 0.15;
      return;
    }
    this.airJumps = 1;
    if (this.springT > 0 && this.springJumps > 0) {
      this.springJumps -= 1;
      this.vy = 13;
      if (this.springJumps === 0) {
        this.springT = 0;
        this.onEvent({ type: 'gearDone', key: 'jump' });
      }
    } else this.vy = 7.5;
  }

  // dir and l are the screen's: +1 is right. The camera sits behind the
  // hound looking down +Z, so the world's +X is on the screen's left and
  // lanes are flipped here (Steve, Dec 2026: "Left goes right").
  shift(dir: number) {
    if (!this.running || this.paused) return;
    const c = laneCenters(this.dist);
    this.lx = c[Math.max(0, Math.min(c.length - 1, nearestIndex(c, this.lx) - dir))];
  }

  // Tilt: -1 (screen left) to 1 (screen right), over however many lanes there are.
  setLane(l: number) {
    if (!this.running || this.paused) return;
    const c = laneCenters(this.dist);
    const f = (1 - Math.max(-1, Math.min(1, l))) / 2;
    this.lx = c[Math.round(f * (c.length - 1))];
  }

  use(key: GearKey) {
    if (!this.running || this.paused) return false;
    if (key === 'board') {
      if (this.boardT > 0) return false;
      // Until it takes a crash: not counted down.
      this.boardT = 1;
    } else if (key === 'rocket') {
      if (this.rocketT > 0 || this.chase) return false;
      this.rocketT = GEAR_SECONDS.rocket;
    } else if (key === 'jump') {
      if (this.springT > 0) return false;
      this.springT = GEAR_SECONDS.jump;
      this.springJumps = SPRING_JUMPS;
    } else {
      if (this.magnetT > 0) return false;
      this.magnetT = GEAR_SECONDS.magnet;
    }
    return true;
  }

  // The timed gear's seconds left, and how long it lasts (for the
  // buttons' countdown; Steve, Dec 2026). Spring paws isn't timed: one jump.
  gearTimes(): Partial<Record<GearKey, { left: number; total: number; jumps?: number }>> {
    const t: Partial<Record<GearKey, { left: number; total: number; jumps?: number }>> = {};
    if (this.springT > 0) t.jump = { left: this.springT, total: GEAR_SECONDS.jump, jumps: this.springJumps };
    if (this.rocketT > 0) t.rocket = { left: this.rocketT, total: GEAR_SECONDS.rocket };
    if (this.magnetT > 0) t.magnet = { left: this.magnetT, total: GEAR_SECONDS.magnet };
    return t;
  }

  // The power-ups running now, with their seconds left.
  powerTimes(): Partial<Record<PowerKind, { left: number; total: number }>> {
    const t: Partial<Record<PowerKind, { left: number; total: number }>> = {};
    for (const k of ['double', 'slow', 'shield'] as PowerKind[]) if (this.powerT[k] > 0) t[k] = { left: this.powerT[k], total: POWER_SECONDS[k] };
    return t;
  }

  active(): Record<GearKey, boolean> {
    return { board: this.boardT > 0, rocket: this.rocketT > 0, jump: this.springT > 0, magnet: this.magnetT > 0 };
  }

  // A Golden Bone: clear what's just ahead and run on.
  revive() {
    for (const it of this.items.slice()) if (it.kind !== 'treat' && it.z < 9) this.take(it);
    this.safeT = 1.6;
    this.y = 0;
    this.vy = 0;
    this.running = true;
  }

  private take(it: Item) {
    this.root.remove(it.obj);
    // Its own materials (a door's flap) go with it; shared shapes and
    // materials stay for the next one.
    it.obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) if (m?.userData?.own) m.dispose();
    });
    this.items = this.items.filter((x) => x !== it);
  }

  private add(obj: THREE.Object3D, kind: ItemKind, lanes: number[], x: number, y: number, z: number, extra?: Partial<Item>) {
    this.root.add(obj);
    this.items.push({ obj, kind, lanes, x, y, z, spin: 0, ...extra });
  }

  // The sky and the path for a treat room or the woods of a squirrel
  // chase; null puts the trail's own theme back.
  private tint(k: 'room' | 'woods' | null) {
    this.sky = k === 'room' ? '#ffe39a' : k === 'woods' ? '#6f9f7a' : this.theme.sky;
    this.pathMat.color.set(k === 'woods' ? '#b8956a' : this.theme.path);
  }

  private treatObj() {
    const b = new THREE.Group();
    const s = new THREE.Mesh(this.sg('Cylinder', [0.07, 0.07, 0.5, 8], () => new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8)), this.treatMat);
    s.rotation.z = Math.PI / 2;
    b.add(s);
    for (const x of [-0.27, 0.27])
      for (const y of [-0.07, 0.07]) {
        const k = new THREE.Mesh(this.sg('Sphere', [0.09, 8, 6], () => new THREE.SphereGeometry(0.09, 8, 6)), this.treatMat);
        k.position.set(x, y, 0);
        b.add(k);
      }
    // Half as big again as before.
    b.scale.setScalar(1.5);
    return b;
  }

  private acornObj() {
    const b = new THREE.Group();
    const n = new THREE.Mesh(this.sg('Sphere', [0.15, 10, 8], () => new THREE.SphereGeometry(0.15, 10, 8)), this.acornMat);
    n.scale.y = 1.25;
    const c = new THREE.Mesh(this.sg('Sphere', [0.16, 10, 6], () => new THREE.SphereGeometry(0.16, 10, 6)), this.capMat);
    c.scale.y = 0.55;
    c.position.y = 0.13;
    b.add(n, c);
    return b;
  }

  private addTreat(x: number, z: number, y: number, acorn = false) {
    this.add(acorn ? this.acornObj() : this.treatObj(), 'treat', [x], x, y, z);
  }

  private bushObj() {
    const obj = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const m = new THREE.Mesh(this.sg('Sphere', [0.6 - j * 0.08, 12, 10], () => new THREE.SphereGeometry(0.6 - j * 0.08, 12, 10)), this.bushMat);
      m.position.set((j - 1) * 0.35, 0.55 + (j % 2) * 0.4, 0);
      m.castShadow = true;
      obj.add(m);
    }
    return obj;
  }

  // A row over however many lanes there are there; on a bridge, logs only.
  private spawnRow(z: number, rnd: () => number) {
    const c = laneCenters(this.dist + z);
    const n = c.length;
    const pick = (a: number[]) => a[Math.floor(rnd() * a.length)];
    if (this.rocketT > 0.6) {
      for (let k = 0; k < 5; k++) this.addTreat(c[(Math.floor(this.dist) + k) % n], z + k * 1.4, 4.6);
      return;
    }
    if (n === 2 || rnd() < 0.45) {
      const span = 1 + Math.floor(rnd() * n);
      const first = Math.floor(rnd() * (n - span + 1));
      const covers = c.slice(first, first + span);
      const obj = this.logObj(span * LANE);
      this.add(obj, 'log', covers, (covers[0] + covers[covers.length - 1]) / 2, 0.28, z);
      const free = c.filter((x) => !covers.includes(x));
      const at = free.length ? pick(free) : covers[0];
      for (let k = 0; k < 3; k++) this.addTreat(at, z - 1 + k * 1.1, free.length ? 0.6 : 1.1 + Math.sin((k / 2) * Math.PI) * 0.3);
    } else {
      const gi = Math.floor(rnd() * n);
      let blocked = c.filter((_, i) => i !== gi && rnd() < 0.8);
      if (!blocked.length) blocked = [c[gi === n - 1 ? gi - 1 : gi + 1]];
      for (const x of blocked) this.add(this.bushObj(), 'bush', [x], x, 0, z);
      for (let k = 0; k < 4; k++) this.addTreat(c[gi], z - 2 + k * 1.1, 0.6);
    }
  }

  // A sign by the trail (on the screen's right) before the lanes change.
  private addLaneSign(n: LaneCount, z: number) {
    const o = new THREE.Group();
    const post = new THREE.Mesh(this.sg('Box', [0.14, 1.9, 0.14], () => new THREE.BoxGeometry(0.14, 1.9, 0.14)), this.railMat);
    post.position.y = 0.95;
    const sm = this.signMat(`lanes${n}`);
    const board = new THREE.Mesh(this.sg('Plane', [sm.userData.w * 0.024, sm.userData.h * 0.024], () => new THREE.PlaneGeometry(sm.userData.w * 0.024, sm.userData.h * 0.024)), sm);
    board.position.y = 1.95;
    board.rotation.y = Math.PI;
    o.add(post, board);
    // At a bridge's edge, so it isn't standing in the stream.
    this.add(o, 'deco', [], -(halfWidth(n) + (n === 2 ? 0.3 : 1.0)), 0, z);
  }

  // A sponsor's arch over the start of the trail, in its colour, its name in
  // LED dots across the top (0363).
  private addSponsorArch(z: number) {
    if (!this.sponsor) return;
    const o = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: this.sponsor.color, roughness: 0.5 });
    mat.userData.own = true;
    const w = halfWidth(3) + 0.9;
    for (const x of [-w, w]) {
      const post = new THREE.Mesh(this.sg('Box', [0.3, 3.4, 0.3], () => new THREE.BoxGeometry(0.3, 3.4, 0.3)), mat);
      post.position.set(x, 1.7, 0);
      post.castShadow = true;
      o.add(post);
    }
    const beam = new THREE.Mesh(this.sg('Box', [1, 0.9, 0.3], () => new THREE.BoxGeometry(1, 0.9, 0.3)), mat);
    beam.scale.x = w * 2 + 0.3;
    beam.position.y = 3.45;
    o.add(beam);
    const sm = this.signMat('sponsor');
    const aw = Math.min(sm.userData.w * 0.045, w * 2 - 0.2);
    const ah = (aw / sm.userData.w) * sm.userData.h;
    const sign = new THREE.Mesh(this.sg('Plane', [aw, ah], () => new THREE.PlaneGeometry(aw, ah)), sm);
    sign.position.set(0, 3.45, -0.17);
    sign.rotation.y = Math.PI;
    o.add(sign);
    this.add(o, 'deco', [], 0, 0, z, { sponsor: 'arch' });
  }

  // A sponsor's billboard beside the trail (the screen's left), its name in
  // LED dots on a board in its colour.
  private addSponsorBillboard(z: number) {
    if (!this.sponsor) return;
    const o = new THREE.Group();
    for (const x of [-0.9, 0.9]) {
      const post = new THREE.Mesh(this.sg('Box', [0.14, 2.4, 0.14], () => new THREE.BoxGeometry(0.14, 2.4, 0.14)), this.railMat);
      post.position.set(x, 1.2, 0);
      o.add(post);
    }
    const frameMat = new THREE.MeshStandardMaterial({ color: this.sponsor.color, roughness: 0.6 });
    frameMat.userData.own = true;
    const sm = this.signMat('sponsor');
    const bw = sm.userData.w * 0.045;
    const bh = sm.userData.h * 0.045;
    const frame = new THREE.Mesh(this.sg('Box', [1, 1, 0.1], () => new THREE.BoxGeometry(1, 1, 0.1)), frameMat);
    frame.scale.set(bw + 0.3, bh + 0.3, 1);
    frame.position.y = 2.6;
    o.add(frame);
    const board = new THREE.Mesh(this.sg('Plane', [bw, bh], () => new THREE.PlaneGeometry(bw, bh)), sm);
    board.position.set(0, 2.6, -0.06);
    board.rotation.y = Math.PI;
    o.add(board);
    const n = laneCount(this.dist + z);
    this.add(o, 'deco', [], halfWidth(n) + (n === 2 ? 0.6 : 1.6), 0, z, { sponsor: 'billboards' });
  }

  // A sponsor's bone: a treat in its colour, worth SPONSOR_BONE_TREATS.
  private addSponsorBone(z: number, rnd: () => number) {
    if (!this.sponsor) return;
    const mat = glow(this.sponsor.color);
    mat.userData.own = true;
    const b = this.treatObj();
    b.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).material = mat;
    });
    b.scale.setScalar(2);
    const c = laneCenters(this.dist + z);
    const x = c[Math.floor(rnd() * c.length)];
    this.add(b, 'treat', [x], x, 0.8, z, { sponsor: 'bones' });
  }

  // The meadow's flowers beside the trail, the bridge's posts along its edges.
  private addDeco(z: number) {
    const n = laneCount(this.dist + z);
    const w = halfWidth(n);
    if (n === 4)
      for (const side of [-1, 1]) {
        const o = new THREE.Group();
        for (let k = 0; k < 3; k++) {
          const f = new THREE.Mesh(this.sg('Sphere', [0.13, 8, 6], () => new THREE.SphereGeometry(0.13, 8, 6)), this.flowerMats[Math.floor(Math.random() * this.flowerMats.length)]);
          f.position.set((Math.random() - 0.5) * 0.8, 0.13, (Math.random() - 0.5) * 0.8);
          o.add(f);
        }
        this.add(o, 'deco', [], side * (w + 0.8 + Math.random() * 3), 0, z);
      }
    if (n === 2)
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(this.sg('Box', [0.12, 0.9, 0.12], () => new THREE.BoxGeometry(0.12, 0.9, 0.12)), this.railMat);
        post.castShadow = true;
        this.add(post, 'deco', [], side * (w + 0.18), 0.45, z);
      }
  }

  // The treat room: arcs of treats in every lane, nothing to hit.
  private spawnTreatRow(z: number) {
    for (const x of laneCenters(this.dist + z)) for (let k = 0; k < 4; k++) this.addTreat(x, z + k * 1.2, 0.6 + Math.sin((k / 3) * Math.PI) * 0.9);
  }

  // A fence across the trail with two dog doors in it: run through one, or
  // jump the fence in the third lane.
  private spawnDoors(z: number, rnd: () => number) {
    const shuffle = <T,>(a: T[]) => a.map((v) => [rnd(), v] as const).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
    // One door fewer than lanes (two on 3 lanes, all three in a meadow's 4), and a fence.
    const lanes = shuffle(laneCenters(this.dist + z));
    const kinds = shuffle<DoorKind>(['skip', 'room', 'squirrel']).slice(0, lanes.length - 1);
    kinds.forEach((k, i) => {
      const o = new THREE.Group();
      for (const x of [-0.66, 0.66]) {
        const post = new THREE.Mesh(this.sg('Box', [0.14, 2.1, 0.14], () => new THREE.BoxGeometry(0.14, 2.1, 0.14)), this.postMat);
        post.position.set(x, 1.05, 0);
        o.add(post);
      }
      const beam = new THREE.Mesh(this.sg('Box', [1.46, 0.16, 0.16], () => new THREE.BoxGeometry(1.46, 0.16, 0.16)), this.postMat);
      beam.position.y = 2.1;
      o.add(beam);
      const flap = new THREE.MeshBasicMaterial({ color: DOORS[k].color, transparent: true, opacity: 0.7, side: THREE.DoubleSide });
      flap.userData.own = true;
      const pane = new THREE.Mesh(this.sg('Plane', [1.18, 1.95], () => new THREE.PlaneGeometry(1.18, 1.95)), flap);
      pane.position.y = 1;
      o.add(pane);
      const sm = this.signMat(k);
      const sign = new THREE.Mesh(this.sg('Plane', [sm.userData.w * 0.034, sm.userData.h * 0.034], () => new THREE.PlaneGeometry(sm.userData.w * 0.034, sm.userData.h * 0.034)), sm);
      sign.position.y = 2.55;
      sign.rotation.y = Math.PI;
      o.add(sign);
      this.add(o, 'door', [lanes[i]], lanes[i], 0, z, { door: k, flap });
    });
    const f = new THREE.Group();
    for (const y of [0.22, 0.48]) {
      const rail = new THREE.Mesh(this.sg('Box', [1.4, 0.09, 0.07], () => new THREE.BoxGeometry(1.4, 0.09, 0.07)), this.postMat);
      rail.position.y = y;
      f.add(rail);
    }
    for (let i = 0; i < 5; i++) {
      const pk = new THREE.Mesh(this.sg('Box', [0.1, 0.66, 0.06], () => new THREE.BoxGeometry(0.1, 0.66, 0.06)), this.postMat);
      pk.position.set(-0.56 + i * 0.28, 0.33, 0.02);
      pk.castShadow = true;
      f.add(pk);
    }
    const fl = lanes[lanes.length - 1];
    this.add(f, 'fence', [fl], fl, 0, z);
  }

  // A power-up: a glowing token over a lane, with a beam of light so it shows
  // from far off. 2× Treats is a gold pair of coins, Slow-mo a blue hourglass,
  // Shield a green bubble.
  private addPower(z: number, rnd: () => number) {
    const kinds: PowerKind[] = ['double', 'slow', 'shield'];
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    const c = laneCenters(this.dist + z);
    const x = c[Math.floor(rnd() * c.length)];
    const color = { double: '#ffd24a', slow: '#6cc6ff', shield: '#5ee0c1' }[kind];
    const o = new THREE.Group();
    const mat = this.powerMat(kind, () => glow(color)) as THREE.MeshStandardMaterial;
    if (kind === 'double') {
      for (const dx of [-0.16, 0.16]) {
        const coin = new THREE.Mesh(this.sg('Cylinder', [0.24, 0.24, 0.07, 18], () => new THREE.CylinderGeometry(0.24, 0.24, 0.07, 18)), mat);
        coin.rotation.x = Math.PI / 2;
        coin.position.set(dx, 0, dx * 0.4);
        o.add(coin);
      }
    } else if (kind === 'slow') {
      const top = new THREE.Mesh(this.sg('Cylinder', [0.26, 0.02, 0.34, 14], () => new THREE.CylinderGeometry(0.26, 0.02, 0.34, 14)), mat);
      top.position.y = 0.17;
      const bot = new THREE.Mesh(this.sg('Cylinder', [0.02, 0.26, 0.34, 14], () => new THREE.CylinderGeometry(0.02, 0.26, 0.34, 14)), mat);
      bot.position.y = -0.17;
      o.add(top, bot);
    } else {
      const bubble = new THREE.Mesh(this.sg('Sphere', [0.32, 18, 14], () => new THREE.SphereGeometry(0.32, 18, 14)), this.powerMat('bubble', () => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0.7, roughness: 0.2 })));
      const ring = new THREE.Mesh(this.sg('Torus', [0.4, 0.04, 8, 28], () => new THREE.TorusGeometry(0.4, 0.04, 8, 28)), mat);
      ring.rotation.x = Math.PI / 2;
      o.add(bubble, ring);
    }
    // A third bigger than a treat's size, so it reads at speed.
    for (const ch of o.children) {
      ch.scale.multiplyScalar(1.35);
      ch.position.multiplyScalar(1.35);
    }
    const beam = new THREE.Mesh(this.sg('Cylinder', [0.12, 0.12, 7, 10, 1, true], () => new THREE.CylinderGeometry(0.12, 0.12, 7, 10, 1, true)), this.powerMat('beam:' + kind, () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false })));
    beam.position.y = 3.2;
    o.add(beam);
    this.add(o, 'power', [x], x, 1.0, z, { power: kind });
  }

  private addStick(z: number, rnd: () => number) {
    const s = new THREE.Mesh(this.sg('Cylinder', [0.06, 0.08, 1.2, 8], () => new THREE.CylinderGeometry(0.06, 0.08, 1.2, 8)), this.logMat);
    s.rotation.z = Math.PI / 2.4;
    const c = laneCenters(this.dist + z);
    const x = c[Math.floor(rnd() * c.length)];
    this.add(s, 'stick', [x], x, 0.6, z);
  }

  // A root across all three lanes, which the squirrel hops: jump it.
  private addRoot(z: number) {
    const c = laneCenters(this.dist + z);
    const o = this.logObj(c.length * LANE + 0.4, 0.17);
    this.add(o, 'root', c, 0, 0.17, z);
  }

  private enterDoor(kind: DoorKind) {
    for (const it of this.items.slice()) this.take(it);
    this.doors[kind] += 1;
    if (kind === 'skip') {
      this.dist += SKIP_METERS;
      // What was on the 150 m skipped, and up to the horizon, is gone: the
      // trail picks up where the plan has it (the same for everyone).
      while (this.plan.peek() <= this.dist + SPAWN_Z) this.plan.next();
      this.nextStick = Math.ceil(this.dist / 200) * 200;
      while (this.nextPower < this.dist + 60) this.stepPower();
      while (this.nextSponsorBone < this.dist) this.stepSponsorBone();
    } else if (kind === 'room') {
      this.roomT = ROOM_SECONDS;
      this.nextRoomRow = 6;
      this.tint('room');
      for (let z = 6; z < SPAWN_Z; z += 6) this.spawnTreatRow(z);
    } else {
      const c = laneCenters(this.dist + 18);
      const idx = Math.floor(Math.random() * c.length);
      this.chase = { t: CHASE_SECONDS, gap: 12, idx, tx: c[idx], x: c[idx], y: 0, hopT: 1, rootT: 2, crumbT: 0.3, hop: 0, run: 0, secs: CHASE_SECONDS, close: 0.25 };
      this.root.add(this.squirrel);
      this.tint('woods');
    }
    this.onEvent({ type: 'door', kind });
  }

  // The squirrel chase: it hops lane to lane and over roots, dropping
  // acorns. Stay in its lane to close the gap; catch it in time for 25
  // treats and a Treat magnet that turns on there and then.
  private stepChase(dt: number) {
    const q = this.chase!;
    q.t -= dt;
    q.hopT -= dt;
    q.rootT -= dt;
    q.crumbT -= dt;
    q.run += dt;
    q.hop = Math.max(0, q.hop - dt);
    const c = laneCenters(this.dist + 3 + q.gap * 1.3);
    q.idx = Math.min(q.idx, c.length - 1);
    if (q.hopT <= 0) {
      const o = [q.idx - 1, q.idx + 1].filter((i) => i >= 0 && i < c.length);
      q.idx = o[Math.floor(Math.random() * o.length)];
      q.hopT = 0.7 + Math.random() * 0.6;
    }
    q.tx = c[q.idx];
    q.x += (q.tx - q.x) * Math.min(1, dt * 7);
    q.gap = Math.max(0, Math.min(16, q.gap + (Math.abs(this.x - q.x) < 0.8 ? -1.8 : 1.2) * dt));
    if (q.rootT <= 0 && q.gap > 4) {
      this.addRoot(3 + q.gap * 1.3 + 0.9);
      q.rootT = 1.8 + Math.random() * 0.9;
      q.hop = 0.4;
    }
    if (q.crumbT <= 0) {
      this.addTreat(q.tx, 3 + q.gap * 1.3, 0.35, true);
      q.crumbT = 0.3;
    }
    q.y = q.hop > 0 ? Math.sin((1 - q.hop / 0.4) * Math.PI) * 0.9 : Math.abs(Math.sin(q.run * 14)) * 0.22;
    if (q.gap < 1) return this.endChase(true);
    if (q.t <= 0) return this.endChase(false);
    const secs = Math.ceil(q.t);
    const close = Math.round((1 - q.gap / 16) * 20) / 20;
    if (secs !== q.secs || close !== q.close) {
      q.secs = secs;
      q.close = close;
      this.onEvent({ type: 'chase', secs, close });
    }
  }

  private endChase(caught: boolean, quiet = false) {
    if (!this.chase) return;
    this.root.remove(this.squirrel);
    this.chase = null;
    this.tint(null);
    for (const it of this.items.slice()) if (it.kind === 'root') this.take(it);
    if (caught) {
      this.doors.caught += 1;
      this.magnetT = GEAR_SECONDS.magnet;
      this.gotTreats(CAUGHT_TREATS);
    }
    if (!quiet) this.onEvent({ type: 'chaseEnd', caught });
  }

  // Where a point z ahead of the hound is drawn: the turn is measured from
  // the hound's own heading, so the camera turns with the trail; the hills
  // keep their slope, so the climb shows against the sky.
  private bend(z: number): Bend {
    const s = this.dist + z;
    return { X: trailCx(s) - this.c0 - z * this.tx, Y: trailCy(s) - this.y0, yaw: Math.atan(trailCx(s + 0.5) - trailCx(s - 0.5) - this.tx) };
  }

  private place(obj: THREE.Object3D, x: number, y: number, z: number, spin = 0) {
    const b = this.bend(z);
    const c = Math.cos(b.yaw);
    const sn = Math.sin(b.yaw);
    obj.position.set(b.X + x * c, b.Y + y, z - x * sn);
    obj.rotation.y = b.yaw + spin;
  }

  // The ground, the path, the props, the items and the squirrel, through the bend.
  private draw() {
    const d = this.dist;
    this.c0 = trailCx(d);
    this.tx = (trailCx(d + 1) - trailCx(d - 1)) / 2;
    this.y0 = trailCy(d);
    const bends: Bend[] = [];
    const widths: number[] = [];
    const bridges: number[] = [];
    for (let i = 0; i <= RN; i++) {
      const z = ZFROM + (i * (ZTO - ZFROM)) / RN;
      bends.push(this.bend(z));
      widths.push(halfWidth(lanesSmooth(d + z)));
      bridges.push(bridgeAmount(d + z));
    }
    for (const r of this.ribbons) {
      const p = r.geo.attributes.position.array as Float32Array;
      const col = r.colors ? (r.geo.attributes.color.array as Float32Array) : null;
      for (let i = 0; i <= RN; i++) {
        const b = bends[i];
        const z = ZFROM + (i * (ZTO - ZFROM)) / RN;
        const c = Math.cos(b.yaw);
        const sn = Math.sin(b.yaw);
        const [x0, x1] = r.sides(widths[i], bridges[i]);
        p.set([b.X + x0 * c, b.Y + r.lift, z - x0 * sn, b.X + x1 * c, b.Y + r.lift, z - x1 * sn], i * 6);
        // Planks on a bridge: the path darkened to wood.
        if (col) {
          const k = bridges[i];
          col.set([1 - 0.5 * k, 1 - 0.66 * k, 1 - 0.78 * k, 1 - 0.5 * k, 1 - 0.66 * k, 1 - 0.78 * k], i * 6);
        }
      }
      r.geo.attributes.position.needsUpdate = true;
      if (col) r.geo.attributes.color.needsUpdate = true;
    }
    const gp = this.groundGeo.attributes.position.array as Float32Array;
    for (let j = 0; j <= GZ; j++) {
      const y = this.bend(-14 + (124 * j) / GZ).Y - 0.04;
      for (let i = 0; i <= GX; i++) gp[(j * (GX + 1) + i) * 3 + 1] = y;
    }
    this.groundGeo.attributes.position.needsUpdate = true;
    this.groundGeo.computeVertexNormals();
    // Props step back from a bridge's stream.
    for (const t of this.trees) this.place(t, t.userData.x + Math.sign(t.userData.x) * 2.6 * bridgeAmount(d + t.userData.z), 0, t.userData.z);
    // Treats bob as they turn, so the eye catches them.
    for (const it of this.items) this.place(it.obj, it.x, it.y + (it.kind === 'treat' ? Math.sin(it.spin * 1.6) * 0.12 : 0), it.z, it.spin);
    const q = this.chase;
    if (q) {
      this.place(this.squirrel, q.x, q.y, 3 + q.gap * 1.3);
      this.squirrel.rotation.z = Math.sin(q.run * 14) * 0.12;
      this.squirrel.rotation.y += (q.tx - q.x) * -0.4;
    }
  }

  // One frame: move the world, check what your hound meets, animate, and
  // put the camera behind it.
  step(dt: number, camera: THREE.Camera) {
    this.t += dt;
    const base = this.boardT > 0 ? 0.3 : 0;
    if (this.running && !this.paused && !this.preview) this.advance(dt, base);
    this.draw();
    const run = this.running && !this.preview && !this.paused;
    this.stepGhost(dt, run);
    const riding = this.boardT > 0 || this.rocketT > 0;
    const pace = run ? this.speed * 1.1 : 3;
    const ph = this.t * pace;
    this.legs.forEach((l, i) => {
      l.rotation.x = riding ? (i < 2 ? -0.3 : 0.3) : Math.sin(ph + (i < 2 ? 0 : Math.PI)) * (run ? 0.8 : 0.15) * (this.y > 0 ? 0.3 : 1);
    });
    this.tail.rotation.z = Math.sin(this.t * (run ? 14 : 8)) * 0.5;
    this.board.visible = this.boardT > 0 || (this.preview && this.previewGear === 'board');
    this.rocket.visible = this.rocketT > 0 || (this.preview && this.previewGear === 'rocket');
    // A little bigger in the shop, so its colours read.
    this.rocket.scale.setScalar(this.preview ? 1.5 : 1);
    this.flame.scale.set(1, 0.7 + Math.random() * 0.6, 1);
    this.bubble.visible = this.magnetT > 0;
    this.bubble.rotation.y += dt;
    for (const s of this.springs) s.visible = this.springT > 0;
    const extra = this.looks.extra;
    this.buddy.visible = extra === 'extra_squirrel';
    this.buddy.position.y = Math.abs(Math.sin(this.t * (run ? 10 : 5))) * 0.25;
    this.sparkles.forEach((m, i) => {
      m.visible = extra === 'extra_sparkle';
      const a = this.t * 1.5 + i * 0.63;
      m.position.set(Math.cos(a) * 1.1, 1.2 + Math.sin(a * 2) * 0.4, Math.sin(a) * 1.1);
    });
    this.dust.forEach((m) => (m.visible = extra === 'extra_dust'));
    this.rig.position.y = (this.preview ? (this.previewGear === 'board' ? 0.32 : 0) : base) + (run && this.y === 0 && !riding ? Math.abs(Math.sin(ph)) * 0.08 : 0);
    // The double jump's twirl.
    this.flipT = Math.max(0, this.flipT - dt);
    this.rig.rotation.y = this.flipT > 0 ? (1 - this.flipT / 0.4) * Math.PI * 2 : 0;
    this.hound.position.set(this.x, this.y, 0);
    this.hound.visible = this.safeT === 0 || Math.floor(this.t * 12) % 2 === 0;
    if (this.preview) {
      this.hound.rotation.y += dt * 0.5;
      this.board.position.y = 0.22;
      camera.position.set(0, 2.6, 6.2);
      camera.lookAt(0, 1.2, 0);
      return;
    }
    // Lean into a lane change and into the bend; nose up the hills.
    const curve = (2 * this.bend(6).X) / 36;
    this.hound.rotation.z = (this.lx - this.x) * -0.12 - Math.max(-0.25, Math.min(0.25, curve * 25));
    this.hound.rotation.x = (this.rocketT > 0 ? -0.15 : this.vy * -0.03) - Math.atan(trailSlope(this.dist));
    // The camera follows the bend; it rises a little in a squirrel chase to
    // see the squirrel over your hound.
    const up = this.chase ? 0.9 : 0;
    const bc = this.bend(-5.8);
    const bl = this.bend(9.5);
    const ease = 1 - Math.pow(0.01, dt);
    // A little higher and further back than it was, looking further up the
    // trail, so a log shows sooner (the same video: one came up late).
    this.camPos.lerp(new THREE.Vector3(bc.X + this.x * 0.6, bc.Y + 3.3 + up + this.y * 0.6, -5.8), ease);
    this.camLook.lerp(new THREE.Vector3(bl.X + this.x * 0.5, bl.Y + 0.9 + up * 0.4 + this.y * 0.5, 9.5), ease);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
  }

  private advance(dt: number, base: number) {
    this.runT += dt;
    // The Hoverboard isn't timed (until a crash); Spring paws is.
    if (this.springT > 0) {
      this.springT = Math.max(0, this.springT - dt);
      if (this.springT === 0) {
        this.springJumps = 0;
        this.onEvent({ type: 'gearDone', key: 'jump' });
      }
    }
    for (const k of ['double', 'slow', 'shield'] as PowerKind[]) {
      if (this.powerT[k] <= 0) continue;
      this.powerT[k] = Math.max(0, this.powerT[k] - dt);
      if (this.powerT[k] === 0) this.onEvent({ type: 'powerDone', kind: k });
    }
    const magnetWas = this.magnetT > 0;
    this.magnetT = Math.max(0, this.magnetT - dt);
    if (magnetWas && this.magnetT === 0) this.onEvent({ type: 'gearDone', key: 'magnet' });
    this.safeT = Math.max(0, this.safeT - dt);
    const rocketWas = this.rocketT > 0;
    this.rocketT = Math.max(0, this.rocketT - dt);
    if (rocketWas && this.rocketT === 0) {
      this.vy = 0;
      this.safeT = 1.2;
      this.onEvent({ type: 'gearDone', key: 'rocket' });
    }
    // Admin's pace (0327): up steadily from the start to the top speed;
    // downhill a little faster, uphill a little slower. A rocket is half
    // again, held under 25 so a run stays under the server's cap
    // (fetch_run_finish: 26 m a second).
    const pace = trailPace(this.dist, this.pace);
    const slope = trailSlope(this.dist);
    this.speed = this.rocketT > 0 ? Math.min(25, pace * 1.5) : pace * (1 - Math.max(-0.15, Math.min(0.15, slope * 2)));
    // Slow-mo (a power-up): the trail at 60% for a few seconds.
    if (this.powerT.slow > 0 && this.rocketT === 0) this.speed *= 0.6;
    // "Downhill: faster!" once a hill.
    if (slope > 0) this.downSaid = false;
    else if (slope < -0.07 && !this.downSaid && !this.chase && this.roomT === 0 && this.rocketT === 0) {
      this.downSaid = true;
      this.onEvent({ type: 'downhill' });
    }
    const mv = this.speed * dt;
    this.dist += mv;
    for (const sc of this.scrolls) {
      sc.tex.offset.y += mv * sc.k;
      if (sc.flow) sc.tex.offset.x += dt * sc.flow;
    }
    for (const t of this.trees) {
      t.userData.z -= mv;
      if (t.userData.z < -10) t.userData.z += TREES * 3.2;
    }
    // What's coming: a sign where the lanes change, and a door in each meadow.
    const ahead = laneCount(this.dist + SPAWN_Z);
    if (ahead !== this.aheadZone) {
      this.aheadZone = ahead;
      this.addLaneSign(ahead, SPAWN_Z + 6);
    }
    this.nextDeco -= mv;
    if (this.nextDeco <= 0) {
      this.addDeco(SPAWN_Z);
      this.nextDeco = 2.4;
    }
    // A treat room: a row of treats every 6 m in every lane while it lasts.
    if (this.roomT > 0) {
      this.nextRoomRow -= mv;
      if (this.nextRoomRow <= 0) {
        this.spawnTreatRow(SPAWN_Z);
        this.nextRoomRow = 6;
      }
    }
    // The rows and fences come from the plan (ghost.ts): fixed along the
    // trail by the run's seed, so a ghost race meets the same ones. In a
    // treat room or a squirrel chase the slots that come up go unused, as
    // the rows did before.
    while (this.plan.peek() <= this.dist + SPAWN_Z) {
      const slot = this.plan.next();
      const z = slot.at - this.dist;
      if (this.chase || this.roomT > 0 || z < 8) continue;
      const rnd = rngFor(this.seed, slot.k, slot.kind === 'doors' ? SALT.doors : SALT.row);
      if (slot.kind === 'doors') this.spawnDoors(z, rnd);
      else this.spawnRow(z, rnd);
    }
    if (this.dist >= this.nextStick) {
      if (!this.chase && this.roomT === 0) this.addStick(this.nextStick + SPAWN_Z - this.dist, rngFor(this.seed, Math.round(this.nextStick / 200), SALT.stick));
      this.nextStick += 200;
    }
    // A power-up about every 250-350 m, never in a door's way.
    if (this.dist >= this.nextPower) {
      if (!this.chase && this.roomT === 0 && this.rocketT === 0 && Math.abs(this.plan.doorDue - this.nextPower) > 25)
        this.addPower(this.nextPower + SPAWN_Z - this.dist, rngFor(this.seed, this.powerN, SALT.power));
      this.stepPower();
    }
    // The sponsor's billboards every 500 m and bones about every 350 m.
    if (this.sponsor?.billboards && this.dist >= this.nextBillboard) {
      if (!lanesChangeNear(this.dist + SPAWN_Z)) this.addSponsorBillboard(SPAWN_Z);
      this.nextBillboard += 500;
    }
    if (this.sponsor?.bones && this.dist >= this.nextSponsorBone) {
      if (!this.chase && this.roomT === 0 && this.rocketT === 0 && Math.abs(this.plan.doorDue - this.nextSponsorBone) > 25)
        this.addSponsorBone(this.nextSponsorBone + SPAWN_Z - 3 - this.dist, rngFor(this.seed, this.sponsorN, SALT.sponsor + 10));
      this.stepSponsorBone();
    }
    if (this.rocketT > 0) {
      this.y += (4 - this.y) * Math.min(1, dt * 4);
      this.vy = 0;
    } else {
      this.vy -= 26 * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y === 0) this.vy = 0;
      // A tap just before landing jumps as you land.
      if (this.jumpBuf > 0) {
        this.jumpBuf = Math.max(0, this.jumpBuf - dt);
        if (this.y === 0) {
          this.jumpBuf = 0;
          this.jump();
        }
      }
    }
    // When the lanes change under your hound, it moves to the nearest one.
    const here = laneCount(this.dist);
    const hc = laneCenters(this.dist);
    if (!hc.some((x) => Math.abs(x - this.lx) < 0.01)) this.lx = hc[nearestIndex(hc, this.lx)];
    if (here !== this.zone) {
      const from = this.zone;
      this.zone = here;
      this.onEvent({ type: 'lanes', n: here, from });
    }
    this.x += (this.lx - this.x) * Math.min(1, dt * 12);
    if (this.roomT > 0) {
      this.roomT = Math.max(0, this.roomT - dt);
      if (this.roomT === 0) {
        this.tint(null);
        this.onEvent({ type: 'roomEnd' });
      }
    }
    if (this.chase) this.stepChase(dt);
    const h = base + this.y;
    const seenNow = new Set<SponsorPiece>();
    for (const it of this.items.slice()) {
      it.z -= mv;
      if (it.sponsor && it.z > 0 && it.z < SPONSOR_VIEW_Z) {
        seenNow.add(it.sponsor);
        if (!it.seen) {
          it.seen = true;
          this.sponsorSeenNow[it.sponsor].views += 1;
        }
      }
      const pickup = it.kind === 'treat' || it.kind === 'stick';
      if (it.kind === 'power') it.spin += dt * 2;
      if (pickup) {
        it.spin += dt * 3;
        if (this.magnetT > 0 && it.z < 9 && it.z > -1) {
          it.x += (this.x - it.x) * Math.min(1, dt * 8);
          it.y += (h + 0.6 - it.y) * Math.min(1, dt * 8);
        }
      }
      if (it.flap) it.flap.opacity = 0.55 + Math.sin(this.t * 6) * 0.2;
      const low = it.kind === 'log' || it.kind === 'fence' || it.kind === 'root';
      const near = Math.abs(it.z) < (low ? 0.45 : 0.6);
      const inLane = pickup && this.magnetT > 0 ? Math.abs(it.x - this.x) < 0.6 : it.lanes.some((x) => Math.abs(x - this.x) < 0.75);
      if (near && inLane) {
        if (pickup && Math.abs(it.y - (h + 0.6)) < (it.kind === 'stick' ? 1.2 : 0.9)) {
          this.take(it);
          const worth = it.sponsor === 'bones' ? SPONSOR_BONE_TREATS : it.kind === 'stick' ? 5 : 1;
          this.gotTreats(worth * (this.powerT.double > 0 ? 2 : 1));
          if (it.sponsor === 'bones') this.onEvent({ type: 'sponsorBone' });
          continue;
        }
        if (it.kind === 'power') {
          if (Math.abs(it.y - (h + 0.6)) < 1.4 && it.power) {
            this.take(it);
            this.powerT[it.power] = POWER_SECONDS[it.power];
            this.onEvent({ type: 'power', kind: it.power });
          }
          continue;
        }
        if (it.kind === 'door') {
          if (this.rocketT === 0 && h < 1.8) {
            this.enterDoor(it.door!);
            break;
          }
          continue;
        }
        const hit = (it.kind === 'log' || it.kind === 'fence') ? h < 0.55 : it.kind === 'root' ? h < 0.4 : it.kind === 'bush' ? h < 1.6 : false;
        if (!pickup && hit && this.rocketT === 0 && this.safeT === 0) {
          if (this.powerT.shield > 0) {
            this.powerT.shield = 0;
            this.safeT = 1.2;
            this.take(it);
            this.onEvent({ type: 'shieldUsed' });
            this.onEvent({ type: 'powerDone', kind: 'shield' });
            continue;
          }
          if (this.boardT > 0) {
            this.boardT = 0;
            this.safeT = 1.2;
            this.take(it);
            this.onEvent({ type: 'boardLost' });
            this.onEvent({ type: 'gearDone', key: 'board' });
            continue;
          }
          this.running = false;
          this.sample(true);
          this.endChase(false, true);
          if (this.roomT > 0) {
            this.roomT = 0;
            this.tint(null);
          }
          this.onEvent({ type: 'crash', kind: it.kind as CrashKind });
          return;
        }
      }
      if (it.z < -6) this.take(it);
    }
    for (const k of seenNow) this.sponsorSeenNow[k].seconds += dt;
    this.sample();
    if (this.meters !== this.lastMeters) {
      this.lastMeters = this.meters;
      this.onEvent({ type: 'meters', m: this.meters });
    }
  }
}

// What the LED font can draw: capitals, digits and a few marks; a middle dot
// becomes a dash.
function ledText(t: string): string {
  return t
    .toUpperCase()
    .replace(/[·•|]/g, '-')
    .replace(/[^A-Z0-9 \-/.:!+&_]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}
