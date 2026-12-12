import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { drawSign } from '../components/lanes/ledBoard';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { makeGolfer, type Golfer } from '../three/golfer3d';
import { asphalt, block, boxMats, brick, concrete, facade, faceMat, hardwood } from '../three/texKit';
import type { GolferPref } from '../three/golferPref';
import { isOutside, type HorseSpot } from '../challenges/horseLive';
import {
  BILLBOARD,
  BOARD_Z,
  EXT,
  HALF_W,
  IN_WIN,
  LEN,
  OVERVIEW,
  RIM,
  RIM_IN,
  SCOREBOARD,
  WINDOW,
  ballAt,
  ballOnLeg,
  fovFor,
  legsTiming,
  outsideCam,
  windowAt,
  shotCam,
  spot3D,
  type Leg3,
  type V3,
} from './geom';

// H-O-R-S-E in 3D (Steve, Dec 2026: "Now do H-O-R-S-E in 3D"): plain
// three.js, loaded only behind HAS_3D through Horse3D.tsx's React Three
// Fiber canvas. The gym's half court as the 2D one has it (geom.ts): a wood
// floor with its lines and the painted lane, the basket on its stanchion
// with the glass, rim and net, the stand behind the basket full of fans, the
// scoreboard hanging over the baseline with both players' letters in dots,
// the bench on the right sideline, the day's chair in the lane, the rafters'
// catwalk. The parking lot and the rooftop look at the gym from the street
// (EXT): its brick wall and lit window, the HOUND billboard, the lot and the
// building across the road. The shooter is the golf games' pick (your hound
// with the ball, or a man or a woman in golfer3d.ts's jump shot). The server
// decides every shot; the world only flies the path the screen gives it
// (legs3D), with the camera behind the shooter for the shot. From the lot or
// the roof the camera flies with a make across the street and in through the
// lit window, then rides it down from the window high on the gym's far wall
// to the rim (outsideCam).

const std = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const v3 = (p: V3) => new THREE.Vector3(p.x, p.y, p.z);

export type HorseRing = 'on' | 'open' | 'locked';

export interface HorseView3D {
  spot: HorseSpot;
  // 'aim': the overview (tap the floor); 'shot': behind the shooter (the meter, then the flight).
  phase: 'aim' | 'shot';
  // The flight the server's answer gave, and when it started (Date.now()).
  legs: Leg3[] | null;
  startAt: number;
  made: boolean;
  // Matching: the setter's make, as dots.
  ghost: Leg3[] | null;
  board: [string, string];
  obstacle: { u: number; v: number } | null;
  rings: { stands: HorseRing; rafters: HorseRing };
}

// What the gym is built with: H-O-R-S-E's by default. The 3-Point Contest
// (threept/threeptWorld.ts) builds the same gym without the street outside
// and with its own banners on the far wall.
export interface GymOpts {
  // The parking lot and the rooftop's street scene, and its sun (H-O-R-S-E's).
  street?: boolean;
  // The banners on the far wall, left and right: [text, colour].
  banners?: [string, string][];
}

const HORSE_BANNERS: [string, string][] = [
  ['HOUND', '#6b4ad6'],
  ['H-O-R-S-E', '#c8102e'],
];

export class HorseWorld {
  readonly root = new THREE.Group();
  readonly sky = '#1b2236';
  protected t = 0;
  protected hound: Hound3D;
  protected person: Golfer | null = null;
  protected personKey = 'hound';
  protected ball: THREE.Group;
  protected shadow: THREE.Mesh;
  protected net: THREE.LineSegments;
  protected netBase: Float32Array;
  protected swish = 0;
  protected chair: THREE.Group;
  protected spotRing: THREE.Mesh;
  protected farRings = new Map<'stands' | 'rafters', THREE.Mesh>();
  protected ghost: THREE.InstancedMesh;
  protected ghostKey = '';
  protected boardPlanes: THREE.Mesh[] = [];
  protected boardKey = '';
  protected fans!: THREE.InstancedMesh;
  protected fanBase: { x: number; y: number; z: number; k: number }[] = [];
  protected cheer = 0;
  protected flightKey = '';
  protected landed = false;
  protected camPos = new THREE.Vector3(OVERVIEW.pos.x, OVERVIEW.pos.y, OVERVIEW.pos.z);
  protected camLook = new THREE.Vector3(OVERVIEW.look.x, OVERVIEW.look.y, OVERVIEW.look.z);
  protected flash: THREE.Mesh;
  protected trail: THREE.InstancedMesh;
  protected dummy = new THREE.Object3D();
  protected tmp = new THREE.Vector3();

  constructor(look: HoundLook, opts: GymOpts = {}) {
    const street = opts.street !== false;
    const hemi = new THREE.HemisphereLight('#fff4e0', '#5a4a3a', 1.1);
    const key = new THREE.DirectionalLight('#ffffff', 1.0);
    key.position.set(10, 46, 30);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 5, far: 120 });
    key.target.position.set(0, 0, 20);
    const sun = new THREE.DirectionalLight('#ffe3b8', 1.2);
    sun.position.set(EXT.x - 80, 120, EXT.z + 160);
    sun.target.position.set(EXT.x, 0, EXT.z + 60);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 10, far: 500 });
    sun.shadow.bias = -0.0005;
    this.root.add(hemi, key, key.target);
    if (street) this.root.add(sun, sun.target);
    this.buildGym(opts.banners ?? HORSE_BANNERS);
    this.buildBasket();
    this.buildStand();
    if (street) this.buildStreet();
    const nb = this.buildNet();
    this.net = nb.net;
    this.netBase = nb.base;

    this.chair = this.makeChair();
    this.root.add(this.chair);

    this.hound = makeHound3D(look);
    this.hound.g.scale.setScalar(2.2);
    this.root.add(this.hound.g);

    // The ball: orange with its black seams.
    this.ball = new THREE.Group();
    const leather = new THREE.Mesh(new THREE.SphereGeometry(0.4, 20, 14), std('#e8742a', 0.7));
    leather.castShadow = true;
    this.ball.add(leather);
    const seam = std('#1d1410', 0.6);
    for (const [rx, ry] of [
      [0, 0],
      [Math.PI / 2, 0],
      [0, Math.PI / 2],
    ]) {
      const s = new THREE.Mesh(new THREE.TorusGeometry(0.402, 0.018, 6, 28), seam);
      s.rotation.set(rx, ry, 0);
      this.ball.add(s);
    }
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;

    // The spot rings: where you stand, and the stands and rafters to tap.
    const ringGeo = new THREE.TorusGeometry(1.6, 0.16, 8, 32);
    this.spotRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#f08a24' }));
    this.spotRing.rotation.x = Math.PI / 2;
    for (const k of ['stands', 'rafters'] as const) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true }));
      m.rotation.x = Math.PI / 2;
      const p = spot3D({ kind: k });
      m.position.set(p.x, p.y + 0.12, p.z);
      this.farRings.set(k, m);
      this.root.add(m);
    }
    this.ghost = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd8b0', transparent: true, opacity: 0.8 }), 80);
    this.ghost.count = 0;
    // A comet tail behind the ball on a shot from outside.
    // Many small steps close together, so it reads as one streak, not a
    // string of balls (Steve's screenshots, Dec 2026).
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffb766', transparent: true, opacity: 0.28, depthWrite: false }), 28);
    this.trail.count = 0;
    this.trail.frustumCulled = false;
    // The window's light filling the picture as the camera goes through it.
    this.flash = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: '#fff1cf', transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }),
    );
    this.flash.renderOrder = 999;
    this.flash.frustumCulled = false;
    this.flash.visible = false;
    this.root.add(this.ball, this.shadow, this.spotRing, this.ghost, this.trail, this.flash);
  }

  // ── The gym ──

  protected flat(w: number, d: number, color: string | THREE.Material, x: number, y: number, z: number, rot = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), typeof color === 'string' ? std(color, 0.6) : color);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rot;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    this.root.add(m);
    return m;
  }

  // A flat band along an arc on the floor, centre (cx, cz), angles from +z.
  protected arc(cx: number, cz: number, r: number, a0: number, a1: number, mat: THREE.Material, w = 0.17, y = 0.03) {
    const pos: number[] = [];
    const idx: number[] = [];
    const n = 48;
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      for (const rr of [r - w / 2, r + w / 2]) pos.push(cx + Math.sin(a) * rr, y, cz + Math.cos(a) * rr);
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.material.side = THREE.DoubleSide;
    this.root.add(m);
  }

  protected buildGym(banners: [string, string][]) {
    // The wood floor in boards, the apron round it a darker stain.
    const maple = hardwood(13);
    this.flat(96, 120, faceMat(maple, 96, 120, { color: '#a8784e', roughness: 0.6 }), 0, -0.01, 10);
    this.flat(HALF_W * 2, LEN + 6, faceMat(maple, HALF_W * 2, LEN + 6, { roughness: 0.45 }), 0, 0, LEN / 2 - 1);
    const line = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const L = (w: number, d: number, x: number, z: number) => this.flat(w, d, line, x, 0.03, z);
    L(HALF_W * 2, 0.17, 0, 0);
    L(HALF_W * 2, 0.17, 0, LEN);
    L(0.17, LEN, -HALF_W, LEN / 2);
    L(0.17, LEN, HALF_W, LEN / 2);
    // The lane, painted, and the free-throw circle.
    this.flat(16, 19, std('#6b4ad6', 0.6), 0, 0.02, 9.5);
    L(16, 0.17, 0, 19);
    L(0.17, 19, -8, 9.5);
    L(0.17, 19, 8, 9.5);
    this.arc(0, 19, 6, -Math.PI / 2, Math.PI / 2, line);
    // The three-point line: straight in the corners, then the arc.
    const corner = Math.asin(22 / 23.75);
    this.arc(RIM.x, RIM.z, 23.75, -corner, corner, line);
    const cz = RIM.z + 23.75 * Math.cos(corner);
    L(0.17, cz, -22, cz / 2);
    L(0.17, cz, 22, cz / 2);
    // Centre circle at half court, and HOUND in it.
    this.arc(0, LEN, 6, Math.PI / 2, (3 * Math.PI) / 2, line);
    // The walls and the roof, dim, with the rafters' trusses and lights.
    const blk = block(11);
    const wallTop = std('#1d2336', 0.95);
    const wallMats = (w: number, h: number, d: number) => boxMats(blk, w, h, d, { color: '#59647f', top: wallTop });
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material | THREE.Material[]) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.receiveShadow = true;
      this.root.add(b);
      return b;
    };
    box(1, 52, 130, -46, 26, 10, wallMats(1, 52, 130));
    box(1, 52, 130, 46, 26, 10, wallMats(1, 52, 130));
    box(94, 52, 1, 0, 26, -52, wallMats(94, 52, 1));
    box(94, 52, 1, 0, 26, 74, wallMats(94, 52, 1));
    box(94, 1, 130, 0, 52, 10, std('#1d2336', 0.95));
    const steel = std('#55607e', 0.6);
    // Clear of the rafters spot (14, 40, 48): a beam over it hid the shooter
    // (Steve's screenshot, Dec 2026).
    for (let z = -40; z <= 60; z += 20) box(92, 1.2, 1.2, 0, 44, z, steel);
    box(1.2, 1.2, 120, -22, 44.6, 10, steel);
    box(1.2, 1.2, 120, 22, 44.6, 10, steel);
    const lamp = new THREE.MeshBasicMaterial({ color: '#fff8e0' });
    for (const x of [-24, 0, 24]) for (const z of [-10, 20, 50]) box(6, 0.4, 3, x, 50.8, z, lamp);
    // The rafters' catwalk, for the rafters spot: a narrow grate with rails,
    // hung from the roof, so the floor shows past it.
    const grate = new THREE.MeshStandardMaterial({ color: '#7a849e', roughness: 0.5, metalness: 0.3 });
    // It ends at the shooter's feet, a rail across, and runs back behind
    // them: ahead of them it hid the basket from the camera.
    box(4, 0.25, 26, 14, 39.85, 59.5, grate);
    for (const sx of [-1, 1]) {
      box(0.15, 0.15, 26, 14 + sx * 2, 43, 59.5, steel);
      box(0.15, 0.15, 26, 14 + sx * 2, 41.5, 59.5, steel);
      for (let z = 47; z <= 71; z += 4) box(0.15, 3.2, 0.15, 14 + sx * 2, 41.5, z, steel);
      for (const z of [60, 70]) box(0.1, 12, 0.1, 14 + sx * 2, 46, z, steel);
    }
    box(4, 0.15, 0.15, 14, 43, 46.6, steel);
    box(4, 0.15, 0.15, 14, 41.5, 46.6, steel);
    // Banners on the far wall.
    const banner = (text: string, x: number, color: string) => {
      const px = drawSign(text, color, '#ffffff');
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14, (14 * px.h) / px.w), new THREE.MeshBasicMaterial({ map: ledTexture(px) }));
      m.position.set(x, 34, 73.4);
      m.rotation.y = Math.PI;
      this.root.add(m);
    };
    banners.slice(0, 2).forEach(([text, color], i) => banner(text, i === 0 ? -20 : 20, color));
    // The window between them, the street's daylight in it, and its shaft of
    // light down across the court: a make from outside comes in here.
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(14, 9), new THREE.MeshBasicMaterial({ color: '#bfe0f7' }));
    sky.position.set(IN_WIN.x, IN_WIN.y, IN_WIN.z + 0.3);
    sky.rotation.y = Math.PI;
    this.root.add(sky);
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(14.8, 9.8, 0.4)), new THREE.LineBasicMaterial({ color: '#d9c7a0' }));
    frame.position.set(IN_WIN.x, IN_WIN.y, IN_WIN.z + 0.2);
    this.root.add(frame);
    box(0.4, 9, 0.3, IN_WIN.x, IN_WIN.y, IN_WIN.z + 0.1, std('#d9c7a0', 0.6));
    const shaftGeo = new THREE.CylinderGeometry(5, 11, 70, 4, 1, true);
    shaftGeo.rotateY(Math.PI / 4);
    const shaft = new THREE.Mesh(
      shaftGeo,
      new THREE.MeshBasicMaterial({ color: '#fff2c8', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    shaft.position.set(IN_WIN.x, IN_WIN.y / 2 + 1, IN_WIN.z - 26);
    shaft.lookAt(IN_WIN.x, IN_WIN.y, IN_WIN.z);
    shaft.rotateX(Math.PI / 2);
    this.root.add(shaft);
    // The bench on the right sideline.
    const wood = std('#7a4e2c', 0.7);
    box(3, 1.5, 14, 28.3, 0.75, 28, wood);
    box(3, 0.3, 14, 28.3, 1.5, 28, std('#c9a06a', 0.6));
  }

  protected buildBasket() {
    const pad = std('#1d2336', 0.6);
    const base = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 4), pad);
    base.position.set(0, 1.5, -6);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 12, 10), std('#3a4262', 0.5));
    pole.position.set(0, 7.5, -5);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 9), std('#3a4262', 0.5));
    arm.position.set(0, 12.6, -0.6);
    arm.rotation.x = -0.12;
    // The glass, its frame and the square over the rim.
    const glass = new THREE.Mesh(new THREE.BoxGeometry(6, 3.5, 0.1), new THREE.MeshStandardMaterial({ color: '#dff2ff', transparent: true, opacity: 0.28, roughness: 0.05 }));
    glass.position.set(0, 11.25, BOARD_Z);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6, 3.5, 0.12)), new THREE.LineBasicMaterial({ color: '#ffffff' }));
    edge.position.copy(glass.position);
    const sq = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(2, 1.5)), new THREE.LineBasicMaterial({ color: '#ffffff' }));
    sq.position.set(0, 10.75, BOARD_Z + 0.07);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 8, 32), std('#f08a24', 0.4));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(RIM.x, RIM.y, RIM.z);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.6), std('#f08a24', 0.4));
    neck.position.set(0, RIM.y, BOARD_Z + 0.35);
    this.root.add(base, pole, arm, glass, edge, sq, rim, neck);
    // The scoreboard, hung over the baseline on its chains; its lines by setBoard().
    const sb = new THREE.Mesh(new THREE.BoxGeometry(18, 7, 3), std('#14182a', 0.6));
    sb.position.set(SCOREBOARD.x, SCOREBOARD.y, SCOREBOARD.z - 1.5);
    this.root.add(sb);
    for (const x of [-7, 7]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 28, 6), std('#8a92a6', 0.5));
      chain.position.set(x, SCOREBOARD.y + 17.5, SCOREBOARD.z - 1.5);
      this.root.add(chain);
    }
  }

  protected buildNet() {
    const segs: number[] = [];
    const ring = (r: number, y: number) => Array.from({ length: 13 }, (_, i) => [RIM.x + Math.cos((i / 12) * Math.PI * 2) * r, y, RIM.z + Math.sin((i / 12) * Math.PI * 2) * r]);
    const top = ring(0.72, RIM.y);
    const mid = ring(0.58, RIM.y - 0.8);
    const low = ring(0.46, RIM.y - 1.6);
    for (let i = 0; i < 12; i++) {
      segs.push(...top[i], ...mid[i + 1], ...top[i + 1], ...mid[i], ...mid[i], ...low[i + 1], ...mid[i + 1], ...low[i]);
      segs.push(...low[i], ...low[i + 1]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    const net = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#f4f4f4' }));
    this.root.add(net);
    return { net, base: new Float32Array(segs) };
  }

  protected buildStand() {
    // Bleachers behind the basket, rising back to the wall, full of fans.
    const step = std('#3a4262', 0.9);
    for (let r = 0; r < 12; r++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(80, 1.9 * (r + 1), 3), step);
      b.position.set(0, 0.95 * (r + 1), -10 - r * 3);
      b.receiveShadow = true;
      this.root.add(b);
    }
    const cols = ['#e5484d', '#ffd24a', '#7fe8ff', '#f2f1f8', '#8fe36b', '#b98cff', '#f08a24', '#6b4ad6'];
    const n = 12 * 30;
    this.fans = new THREE.InstancedMesh(new THREE.SphereGeometry(0.7, 8, 6), std('#ffffff', 0.7), n);
    let i = 0;
    for (let r = 0; r < 12; r++)
      for (let c = 0; c < 30; c++) {
        this.fanBase.push({ x: -37 + c * 2.5 + (r % 2) * 1.2, y: 1.9 * (r + 1) + 1.2, z: -10 - r * 3, k: ((c * 7 + r * 13) % 17) / 2.7 });
        this.fans.setColorAt(i++, new THREE.Color(cols[(c * 7 + r * 3) % cols.length]));
      }
    this.root.add(this.fans);
    this.placeFans(0);
  }

  protected placeFans(jump: number) {
    this.fanBase.forEach((f, i) => {
      const y = f.y + (jump > 0 ? Math.abs(Math.sin(this.t * 11 + f.k)) * 1.2 : Math.abs(Math.sin(this.t * 1.5 + f.k)) * 0.1);
      this.dummy.position.set(f.x, y, f.z);
      this.dummy.scale.set(1, 1.4, 1);
      this.dummy.updateMatrix();
      this.fans.setMatrixAt(i, this.dummy.matrix);
    });
    this.fans.instanceMatrix.needsUpdate = true;
  }

  // The street (Steve, Dec 2026: "more texture, lanes on parking lot,
  // buildings looking like it"; surfaces from three/texKit.ts): the gym in
  // brick on a concrete base, its lit window framed in stone with mullions,
  // glass doors under an awning; the lot in asphalt with painted stalls,
  // wheel stops, aisle arrows, light poles and parked cars; curbs and
  // sidewalks, the road with its double yellow and a crosswalk; the HOUND
  // billboard; the building across the road (the rooftop spot) and a skyline
  // behind the gym, every front with windows. The sun casts shadows here.
  protected buildStreet() {
    const g = new THREE.Group();
    const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, shadow = false): T => {
      o.position.set(EXT.x + x, EXT.y + y, EXT.z + z);
      if (shadow) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
      g.add(o);
      return o;
    };
    const B = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, shadow = true) =>
      at(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z, shadow);
    const paintM = new THREE.MeshBasicMaterial({ color: '#f2f2ee' });
    const yellowM = new THREE.MeshBasicMaterial({ color: '#f0c24a' });
    const flatOn = (w: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
      const p = at(new THREE.Mesh(new THREE.PlaneGeometry(w, d), m), x, y, z);
      p.rotation.x = -Math.PI / 2;
      p.receiveShadow = true;
      return p;
    };

    // Sky.
    const skyGeo = new THREE.SphereGeometry(700, 24, 12);
    const cols: number[] = [];
    const top = new THREE.Color('#7fb2e0');
    const low = new THREE.Color('#f3c98e');
    const c = new THREE.Color();
    for (let i = 0; i < skyGeo.attributes.position.count; i++) {
      const y = skyGeo.attributes.position.getY(i) / 700;
      c.copy(low).lerp(top, Math.max(0, Math.min(1, y * 2.2)));
      cols.push(c.r, c.g, c.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    at(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })), 0, 0, 80);

    // The ground: the lot's asphalt, the road a darker strip, concrete walks.
    const lot = asphalt(3, 12);
    flatOn(600, 500, faceMat(lot, 600, 500, { roughness: 0.95 }), 0, 0, 150);
    const road = asphalt(8, -6);
    flatOn(600, 24, faceMat(road, 600, 24, { roughness: 0.9 }), 0, 0.03, 138);
    const walk = concrete(5);
    const curbM = std('#b9b6ae', 0.85);
    const sidewalk = (z0: number, z1: number) => {
      const d = z1 - z0;
      B(600, 0.5, d, [curbM, curbM, faceMat(walk, 600, d, { roughness: 0.9 }), curbM, curbM, curbM], 0, 0.25, (z0 + z1) / 2, false);
    };
    sidewalk(0, 9); // along the gym
    sidewalk(120, 126);
    sidewalk(150, 156);
    // The road's lines: edge lines, a double yellow, a crosswalk to the lot.
    flatOn(600, 0.5, paintM, 0, 0.05, 127.2);
    flatOn(600, 0.5, paintM, 0, 0.05, 148.8);
    flatOn(600, 0.35, yellowM, 0, 0.05, 137.6);
    flatOn(600, 0.35, yellowM, 0, 0.05, 138.4);
    for (let i = 0; i < 7; i++) flatOn(1.6, 22, paintM, -15 + i * 3.2, 0.06, 138);

    // The lot: three rows of stalls, 9 ft wide and 18 deep, with wheel stops;
    // aisles with arrows; the two stalls by the doors painted blue.
    const stopM = std('#c7c3ba', 0.9);
    const stalls = (zHead: number, dir: 1 | -1) => {
      for (let i = 0; i <= 12; i++) flatOn(0.4, 18, paintM, -54 + i * 9, 0.05, zHead + dir * 9);
      for (let i = 0; i < 12; i++) B(5.5, 0.45, 0.7, stopM, -49.5 + i * 9, 0.22, zHead + dir * 2, true);
    };
    stalls(10, 1);
    stalls(70, -1);
    stalls(70, 1);
    flatOn(108, 0.4, paintM, 0, 0.05, 70);
    flatOn(18, 18, new THREE.MeshBasicMaterial({ color: '#2f6fbf' }), 18, 0.04, 19);
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(-0.7, -4);
    arrowShape.lineTo(0.7, -4);
    arrowShape.lineTo(0.7, 1);
    arrowShape.lineTo(2, 1);
    arrowShape.lineTo(0, 4);
    arrowShape.lineTo(-2, 1);
    arrowShape.lineTo(-0.7, 1);
    const arrowGeo = new THREE.ShapeGeometry(arrowShape);
    for (const [x, z, a] of [
      [-30, 40, Math.PI / 2],
      [30, 40, -Math.PI / 2],
      [-30, 100, -Math.PI / 2],
      [30, 100, Math.PI / 2],
    ] as [number, number, number][]) {
      const m = at(new THREE.Mesh(arrowGeo, paintM), x, 0.06, z);
      m.rotation.set(-Math.PI / 2, 0, a);
    }
    // Light poles in the islands, their lamps on.
    const poleM = std('#4a5064', 0.5);
    const lampM = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
    for (const x of [-48, 48]) {
      B(3, 0.6, 12, curbM, x, 0.3, 70);
      at(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 26, 8), poleM), x, 13, 70, true);
      B(6, 0.4, 0.5, poleM, x, 26, 70);
      for (const s of [-1, 1]) B(2.2, 0.6, 1.2, lampM, x + s * 3, 25.6, 70, false);
    }
    // Parked cars: a body, a cabin of dark glass, wheels, lights.
    const glassM = std('#1d2433', 0.2);
    const tyreM = std('#16171c', 0.8);
    const tailM = new THREE.MeshBasicMaterial({ color: '#d8333a' });
    const headM = new THREE.MeshBasicMaterial({ color: '#fff3c8' });
    const wheelGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.8, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const car = (x: number, z: number, col: string, face: 1 | -1) => {
      const k = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(6, 2.3, 14.5), std(col, 0.35));
      body.position.y = 2.15;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(5.3, 1.9, 7.4), glassM);
      cab.position.set(0, 4.2, -0.6);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.25, 6.2), std(col, 0.35));
      roof.position.set(0, 5.2, -0.6);
      k.add(body, cab, roof);
      for (const sx of [-2.9, 2.9])
        for (const sz of [-4.6, 4.6]) {
          const w = new THREE.Mesh(wheelGeo, tyreM);
          w.position.set(sx, 1.15, sz);
          k.add(w);
        }
      for (const sx of [-2.1, 2.1]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.1), headM);
        hl.position.set(sx, 2.5, 7.28);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.1), tailM);
        tl.position.set(sx, 2.6, -7.28);
        k.add(hl, tl);
      }
      k.traverse((o) => {
        o.castShadow = true;
        o.receiveShadow = true;
      });
      k.rotation.y = face > 0 ? 0 : Math.PI;
      at(k, x, 0, z);
    };
    const carCols = ['#c8102e', '#3f8fd0', '#e0b04a', '#e8e8ee', '#2b2f3a', '#3e8e5a', '#8a8f9c', '#f08a24'];
    const parked: [number, number, 1 | -1][] = [
      [-49.5, 19, -1],
      [-31.5, 19, -1],
      [-4.5, 19, -1],
      [40.5, 19, -1],
      [-40.5, 61, 1],
      [-4.5, 61, 1],
      [31.5, 61, 1],
      [-49.5, 79, -1],
      [4.5, 79, -1],
      [22.5, 79, -1],
      [49.5, 79, -1],
    ];
    parked.forEach(([x, z, f], i) => car(x, z, carCols[i % carCols.length], f));
    // Street trees along the walk.
    const trunkM = std('#5b3d2a', 0.9);
    const leafM = new THREE.MeshStandardMaterial({ color: '#4f8a3c', roughness: 0.9, flatShading: true });
    for (const x of [-70, -40, 30, 60, 90]) {
      at(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 10, 7), trunkM), x, 5, 123, true);
      const crown = at(new THREE.Mesh(new THREE.IcosahedronGeometry(6, 1), leafM), x, 14, 123, true);
      crown.scale.set(1, 0.85, 1);
    }

    // The gym: brick on a concrete base, a stone cornice.
    const brk = brick('#9a4a36', 7);
    const roofM = std('#45403e', 0.95);
    B(80, 34, 40, boxMats(brk, 80, 34, 40, { top: roofM }), 0, 17, -20);
    const stone = std('#cfc6b4', 0.8);
    B(80.6, 3, 40.6, stone, 0, 1.5, -20);
    B(82, 1.6, 42, stone, 0, 34.8, -20);
    B(80.6, 1.2, 40.6, stone, 0, 33.4, -20);
    // The window: its light, mullions, a sill and a lintel in stone.
    const win = at(new THREE.Mesh(new THREE.PlaneGeometry(14, 9), new THREE.MeshBasicMaterial({ color: '#ffe9b0' })), WINDOW.x - EXT.x, WINDOW.y, 0.05);
    win.renderOrder = 1;
    const frameM = std('#2e2a2a', 0.6);
    const wx = WINDOW.x - EXT.x;
    for (const s of [-1, 1]) B(0.6, 9.6, 0.9, frameM, wx + s * 7.1, WINDOW.y, 0.3);
    B(14.8, 0.6, 0.9, frameM, wx, WINDOW.y + 4.7, 0.3);
    B(0.35, 9, 0.5, frameM, wx - 3.5, WINDOW.y, 0.25, false);
    B(0.35, 9, 0.5, frameM, wx + 3.5, WINDOW.y, 0.25, false);
    B(15.6, 0.7, 1.6, stone, wx, WINDOW.y - 4.9, 0.6);
    B(15.6, 1.2, 0.8, stone, wx, WINDOW.y + 5.4, 0.3);
    const rimIn = at(new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 8, 24), std('#f08a24', 0.4)), RIM_IN.x - EXT.x, RIM_IN.y, 0.3);
    rimIn.rotation.x = Math.PI / 2.4;
    at(new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2), new THREE.MeshBasicMaterial({ color: '#ffffff' })), RIM_IN.x - EXT.x, RIM_IN.y + 1.4, 0.2);
    const gym = drawSign('GYM', '#161826', '#f0c24a');
    at(new THREE.Mesh(new THREE.PlaneGeometry(12, (12 * gym.h) / gym.w), new THREE.MeshBasicMaterial({ map: ledTexture(gym) })), 0, 26, 0.3);
    // The doors: glass in dark frames, an awning, a lamp each side.
    const doorGlass = std('#24304a', 0.15);
    for (const s of [-1, 1]) {
      B(3.6, 8, 0.3, doorGlass, 24 + s * 1.9, 4.5, 0.1, false);
      B(0.4, 8.4, 0.6, frameM, 24 + s * 3.8, 4.7, 0.2);
      B(1, 1.2, 0.8, lampM, 24 + s * 5.2, 9.6, 0.4, false);
    }
    B(8, 0.4, 0.6, frameM, 24, 8.7, 0.2);
    const awn = B(11, 0.5, 5, std('#6b4ad6', 0.6), 24, 10.6, 2.6);
    awn.rotation.x = 0.18;
    // Downpipes at the corners.
    for (const s of [-1, 1]) at(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 33, 8), std('#6d6a66', 0.5)), s * 39.4, 17, 0.4, true);

    // The billboard on its pole, facing the lot.
    at(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, BILLBOARD.y, 8), poleM), BILLBOARD.x - EXT.x, BILLBOARD.y / 2, BILLBOARD.z - EXT.z - 1.2, true);
    const hound = drawSign('HOUND', '#f2f2f6', '#6b4ad6', true);
    const bb = at(new THREE.Mesh(new THREE.PlaneGeometry(22, 7), new THREE.MeshBasicMaterial({ map: ledTexture(hound) })), BILLBOARD.x - EXT.x, BILLBOARD.y + 1.5, BILLBOARD.z - EXT.z);
    bb.lookAt(EXT.x - 6, BILLBOARD.y, EXT.z + 118);
    const tag = drawSign('WALK MORE. SHOOT FARTHER.', '#f2f2f6', '#161826', true);
    const tg = at(new THREE.Mesh(new THREE.PlaneGeometry(22, (22 * tag.h) / tag.w), new THREE.MeshBasicMaterial({ map: ledTexture(tag) })), BILLBOARD.x - EXT.x, BILLBOARD.y - 2.6, BILLBOARD.z - EXT.z);
    tg.quaternion.copy(bb.quaternion);
    const bbBack = at(new THREE.Mesh(new THREE.BoxGeometry(23, 13, 0.8), std('#3a3f52', 0.6)), BILLBOARD.x - EXT.x, BILLBOARD.y - 0.2, BILLBOARD.z - EXT.z, true);
    bbBack.quaternion.copy(bb.quaternion);
    bbBack.translateZ(-0.5);

    // Buildings with windows: across the road (the rooftop spot stands on
    // it), beside the gym, and a skyline behind.
    const building = (w: number, h: number, d: number, x: number, z: number, wall: string, seed: number, lit = 0.2) => {
      const f = facade(wall, seed, lit);
      B(w, h, d, boxMats(f, w, h, d, { top: faceMat(walk, w, d, { color: '#77777e', roughness: 0.95 }), roughness: 0.75 }), x, h / 2, z);
      B(w + 0.8, 1.6, d + 0.8, std('#2f3340', 0.8), x, h + 0.8, z);
    };
    building(40, 40, 30, 30, 168, '#5d6478', 21, 0.3);
    // On its roof: the AC units and a water tank.
    B(5, 3, 4, std('#9aa0ad', 0.5), 44, 41.5, 176);
    B(4, 2.5, 6, std('#9aa0ad', 0.5), 18, 41.3, 178);
    at(new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 7, 12), std('#7a5a3c', 0.8)), 40, 47.5, 180, true);
    building(50, 52, 50, -95, -30, '#6e5b4e', 31, 0.15);
    building(46, 40, 44, 90, -25, '#4d5a6e', 41, 0.25);
    building(60, 140, 50, -60, -140, '#56607a', 51, 0.35);
    building(50, 110, 50, 40, -170, '#7a6a5a', 61, 0.3);
    building(44, 180, 44, 120, -150, '#465068', 71, 0.4);
    building(70, 90, 50, -160, -120, '#5f6a7f', 81, 0.25);
    this.root.add(g);
  }

  protected makeChair() {
    const g = new THREE.Group();
    const m = std('#c8102e', 0.6);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, 1.6), m);
    seat.position.y = 1.5;
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 0.15), m);
    back.position.set(0, 2.3, -0.75);
    g.add(seat, back);
    for (const [x, z] of [
      [-0.7, -0.7],
      [0.7, -0.7],
      [-0.7, 0.7],
      [0.7, 0.7],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6), std('#8a92a6', 0.4));
      leg.position.set(x, 0.75, z);
      g.add(leg);
    }
    g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    return g;
  }

  protected setBoard(lines: [string, string]) {
    const key = lines.join('|');
    if (key === this.boardKey) return;
    this.boardKey = key;
    for (const p of this.boardPlanes) {
      this.root.remove(p);
      disposeTree(p);
    }
    this.boardPlanes = [];
    lines.forEach((text, i) => {
      const px = drawSign(text.toUpperCase(), '#05070d', i === 0 ? '#ffd8b0' : '#7fe0ff');
      let w = (2.6 * px.w) / px.h;
      let h = 2.6;
      if (w > 17) {
        h = (h * 17) / w;
        w = 17;
      }
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: ledTexture(px) }));
      m.position.set(SCOREBOARD.x, SCOREBOARD.y + 1.5 - i * 3, SCOREBOARD.z + 0.02);
      this.boardPlanes.push(m);
      this.root.add(m);
    });
  }

  // Who shoots: your hound, or a person (6 ft).
  setShooter(p: GolferPref) {
    const key = p.kind === 'hound' ? 'hound' : `${p.kind}:${p.tone}`;
    if (key === this.personKey) return;
    this.personKey = key;
    if (this.person) {
      this.root.remove(this.person.g);
      disposeTree(this.person.g);
      this.person = null;
    }
    this.hound.g.visible = p.kind === 'hound';
    if (p.kind !== 'hound') {
      this.person = makeGolfer(p.tone, p.kind);
      this.person.setShoot(true);
      this.person.g.scale.setScalar(6);
      this.root.add(this.person.g);
    }
  }

  // ── A frame ──

  step(dt: number, camera: THREE.PerspectiveCamera, v: HorseView3D, w: number, h: number) {
    this.t += dt;
    const now = Date.now();
    this.setBoard(v.board);
    this.cheer = Math.max(0, this.cheer - dt);
    this.placeFans(this.cheer);

    // The chair, today's, in the lane.
    this.chair.visible = !!v.obstacle;
    if (v.obstacle) this.chair.position.set(v.obstacle.u * HALF_W, 0, v.obstacle.v * LEN);

    // The shooter at the spot, facing the rim (or the window).
    const out = isOutside(v.spot);
    const feet = spot3D(v.spot);
    const goal = out ? WINDOW : RIM;
    const face = Math.atan2(goal.x - feet.x, goal.z - feet.z);
    const flying = !!v.legs && now >= v.startAt;
    const ft = flying ? now - v.startAt : 0;
    const hop = flying ? Math.sin(Math.PI * Math.min(1, ft / 600)) : 0;
    const phase = v.phase === 'aim' ? null : flying ? Math.min(1, 0.55 + (ft / 320) * 0.45) : 0.35;
    if (this.person) {
      this.person.g.position.set(feet.x, feet.y + hop * 1.2, feet.z);
      this.person.g.rotation.y = face;
      this.person.pose(phase, this.t, false);
    }
    this.hound.g.position.set(feet.x, feet.y + hop * 0.9, feet.z);
    this.hound.g.rotation.y = face;
    animateHound(this.hound, this.t * 0.6);

    // The rings: your spot (on the floor or the bench), and the far ones to tap.
    this.spotRing.visible = v.phase === 'aim' && (v.spot.kind === 'floor' || v.spot.kind === 'bench');
    this.spotRing.position.set(feet.x, feet.y + 0.08, feet.z);
    for (const [k, m] of this.farRings) {
      const r = v.rings[k];
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(r === 'on' ? '#f08a24' : r === 'open' ? '#ffffff' : '#8a92a6');
      mat.opacity = r === 'locked' ? 0.45 : 1;
      m.visible = v.phase === 'aim' && !out;
    }

    // The setter's make, as dots, while you match it.
    const gk = v.ghost ? JSON.stringify(v.ghost.map((l) => [l.a, l.b])) : '';
    if (gk !== this.ghostKey) {
      this.ghostKey = gk;
      let i = 0;
      for (const l of v.ghost?.slice(0, -1) ?? []) {
        for (let k = 1; k <= 8 && i < 80; k++) {
          const p = ballOnLeg(l, k / 9);
          this.dummy.position.set(p.x, p.y, p.z);
          this.dummy.scale.setScalar(1);
          this.dummy.updateMatrix();
          this.ghost.setMatrixAt(i++, this.dummy.matrix);
        }
      }
      this.ghost.count = i;
      this.ghost.instanceMatrix.needsUpdate = true;
    }
    this.ghost.visible = v.phase === 'aim';

    // The ball: in the shooter's hands, or on its way.
    const fk = v.legs ? JSON.stringify([v.startAt, v.legs.length]) : '';
    if (fk !== this.flightKey) {
      this.flightKey = fk;
      this.landed = false;
    }
    if (flying && v.legs) {
      const p = ballAt(v.legs, ft);
      this.ball.position.set(p.x, p.y, p.z);
      this.ball.rotation.x += dt * 9;
      const { landAt, total } = legsTiming(v.legs);
      if (ft >= landAt && !this.landed) {
        this.landed = true;
        if (v.made) {
          this.cheer = 2;
          this.swish = 1;
        }
      }
      this.ball.visible = ft <= total + 1500;
    } else {
      this.ball.visible = true;
      if (this.person) {
        this.person.hands().getWorldPosition(this.tmp);
        this.ball.position.copy(this.tmp).add(new THREE.Vector3(0, 0.35, 0));
      } else {
        this.hound.head.getWorldPosition(this.tmp);
        this.ball.position.copy(this.tmp).add(new THREE.Vector3(0, 1.2, 0));
      }
    }
    this.shadow.visible = this.ball.visible;
    // The tail, from outside only, never across the cut through the window.
    let n = 0;
    if (out && flying && v.legs) {
      const cut = windowAt(v.legs);
      for (let i = 1; i <= 28; i++) {
        const tt = ft - i * 7;
        if (tt < 0 || (cut != null && tt < cut && ft >= cut)) break;
        const p = ballAt(v.legs, tt);
        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.scale.setScalar(Math.pow(1 - i / 29, 1.5));
        this.dummy.updateMatrix();
        this.trail.setMatrixAt(n++, this.dummy.matrix);
      }
    }
    this.trail.count = n;
    this.trail.instanceMatrix.needsUpdate = true;
    const groundY = out ? 0 : 0;
    this.shadow.position.set(this.ball.position.x, groundY + 0.05, this.ball.position.z);
    this.shadow.scale.setScalar(Math.max(0.3, 1 - this.ball.position.y * 0.05));

    // The net: a swish shakes it.
    this.swish = Math.max(0, this.swish - dt * 1.4);
    const pos = this.net.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const depth = RIM.y - this.netBase[i + 1];
      arr[i + 1] = this.netBase[i + 1] - depth * 0.25 * this.swish * Math.abs(Math.sin(this.t * 18));
    }
    pos.needsUpdate = true;

    // The camera: the overview to aim, behind the shooter for the shot.
    let cp: V3;
    let cl: V3;
    let roll = 0;
    let flash = 0;
    let cine = false;
    if (out && flying && v.legs) {
      // From outside: the camera flies with the ball (outsideCam).
      const oc = outsideCam(v.spot, v.legs, ft);
      cp = oc.pos;
      cl = oc.look;
      roll = oc.roll;
      flash = oc.flash;
      cine = true;
    } else if (v.phase === 'aim' && !out) {
      cp = OVERVIEW.pos;
      cl = OVERVIEW.look;
    } else {
      const sc = shotCam(v.spot);
      cp = sc.pos;
      cl = flying ? { x: (sc.look.x + this.ball.position.x) / 2, y: (sc.look.y + this.ball.position.y) / 2, z: (sc.look.z + this.ball.position.z) / 2 } : sc.look;
      // From the floor or the bench, the camera swings round the court as the
      // ball arcs, ending close on the rim (Steve: "as the camera moves around
      // the court, and the ball arcs into the rim").
      if (flying && v.legs && (v.spot.kind === 'floor' || v.spot.kind === 'bench')) {
        const { landAt } = legsTiming(v.legs);
        const k0 = Math.max(0, Math.min(1, ft / (landAt + 250)));
        const k = k0 * k0 * (3 - 2 * k0);
        const a0 = Math.atan2(sc.pos.x - RIM.x, sc.pos.z - RIM.z);
        const r0 = Math.hypot(sc.pos.x - RIM.x, sc.pos.z - RIM.z);
        const a = a0 + (feet.x >= 0 ? -1 : 1) * 1.05 * k;
        const rr = r0 + (11 - r0) * k;
        cp = { x: RIM.x + Math.sin(a) * rr, y: sc.pos.y + (13 - sc.pos.y) * k, z: RIM.z + Math.cos(a) * rr };
        cl = { x: this.ball.position.x + (RIM.x - this.ball.position.x) * k * 0.6, y: this.ball.position.y + (RIM.y - this.ball.position.y) * k * 0.6, z: this.ball.position.z + (RIM.z - this.ball.position.z) * k * 0.6 };
      } else if (flying && v.legs && (v.spot.kind === 'stands' || v.spot.kind === 'rafters')) {
        // From the stands or the rafters the camera comes down beside the
        // rim as the ball drops, so you see it go in or not (a player, Dec
        // 2026: "I couldn't see it go in").
        const { landAt } = legsTiming(v.legs);
        const k0 = Math.max(0, Math.min(1, (ft - landAt * 0.3) / (landAt * 0.7 + 150)));
        const k = k0 * k0 * (3 - 2 * k0);
        const side = feet.x >= 0 ? -1 : 1;
        const rimCam = { x: RIM.x + side * 8, y: 8.5, z: RIM.z + 10 };
        // From the stands (behind the basket) it arcs up over the backboard
        // on its way round, rather than through it.
        const lift = v.spot.kind === 'stands' ? 10 * Math.sin(Math.PI * k) : 0;
        cp = { x: sc.pos.x + (rimCam.x - sc.pos.x) * k, y: sc.pos.y + (rimCam.y - sc.pos.y) * k + lift, z: sc.pos.z + (rimCam.z - sc.pos.z) * k };
        const toward = 0.3 + 0.5 * k;
        cl = { x: this.ball.position.x + (RIM.x - this.ball.position.x) * toward, y: this.ball.position.y + (RIM.y - 0.5 - this.ball.position.y) * toward, z: this.ball.position.z + (RIM.z - this.ball.position.z) * toward };
      }
    }
    // A jump to or from the street is a cut, not a fly-over.
    const far = this.camPos.distanceTo(v3(cp)) > 300;
    const k = far || cine ? 1 : 0.08;
    this.camPos.lerp(v3(cp), k);
    this.camLook.lerp(v3(cl), far || cine ? 1 : 0.1);
    const aspect = w > 0 && h > 0 ? w / h : 1;
    const fov = fovFor(aspect);
    if (Math.abs(camera.fov - fov) > 0.1 || Math.abs(camera.aspect - aspect) > 0.001) {
      camera.fov = fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    if (roll) camera.rotateZ(roll);
    // The flash: a sheet just in front of the lens, the window's light.
    this.flash.visible = flash > 0.01;
    if (this.flash.visible) {
      camera.updateMatrixWorld();
      const d = camera.near * 2;
      const fh = 2 * d * Math.tan((camera.fov * Math.PI) / 360) * 1.2;
      camera.getWorldDirection(this.tmp);
      this.flash.position.copy(camera.position).addScaledVector(this.tmp, d);
      this.flash.quaternion.copy(camera.quaternion);
      this.flash.scale.set(fh * camera.aspect, fh, 1);
      (this.flash.material as THREE.MeshBasicMaterial).opacity = Math.min(1, flash) * 0.92;
    }
  }

  dispose() {
    disposeTree(this.root);
  }
}
