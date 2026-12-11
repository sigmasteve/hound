import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { drawSign } from '../components/lanes/ledBoard';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { makeGolfer, type Golfer } from '../three/golfer3d';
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

export class HorseWorld {
  readonly root = new THREE.Group();
  readonly sky = '#1b2236';
  private t = 0;
  private hound: Hound3D;
  private person: Golfer | null = null;
  private personKey = 'hound';
  private ball: THREE.Group;
  private shadow: THREE.Mesh;
  private net: THREE.LineSegments;
  private netBase: Float32Array;
  private swish = 0;
  private chair: THREE.Group;
  private spotRing: THREE.Mesh;
  private farRings = new Map<'stands' | 'rafters', THREE.Mesh>();
  private ghost: THREE.InstancedMesh;
  private ghostKey = '';
  private boardPlanes: THREE.Mesh[] = [];
  private boardKey = '';
  private fans!: THREE.InstancedMesh;
  private fanBase: { x: number; y: number; z: number; k: number }[] = [];
  private cheer = 0;
  private flightKey = '';
  private landed = false;
  private camPos = new THREE.Vector3(OVERVIEW.pos.x, OVERVIEW.pos.y, OVERVIEW.pos.z);
  private camLook = new THREE.Vector3(OVERVIEW.look.x, OVERVIEW.look.y, OVERVIEW.look.z);
  private flash: THREE.Mesh;
  private trail: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private tmp = new THREE.Vector3();

  constructor(look: HoundLook) {
    const hemi = new THREE.HemisphereLight('#fff4e0', '#5a4a3a', 1.1);
    const key = new THREE.DirectionalLight('#ffffff', 1.0);
    key.position.set(10, 46, 30);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 5, far: 120 });
    key.target.position.set(0, 0, 20);
    const sun = new THREE.DirectionalLight('#ffe3b8', 1.2);
    sun.position.set(EXT.x - 80, 120, EXT.z + 160);
    sun.target.position.set(EXT.x, 0, EXT.z);
    this.root.add(hemi, key, key.target, sun, sun.target);
    this.buildGym();
    this.buildBasket();
    this.buildStand();
    this.buildStreet();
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
    this.trail = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffcf86', transparent: true, opacity: 0.45, depthWrite: false }), 14);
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

  private flat(w: number, d: number, color: string | THREE.Material, x: number, y: number, z: number, rot = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), typeof color === 'string' ? std(color, 0.6) : color);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rot;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    this.root.add(m);
    return m;
  }

  // A flat band along an arc on the floor, centre (cx, cz), angles from +z.
  private arc(cx: number, cz: number, r: number, a0: number, a1: number, mat: THREE.Material, w = 0.17, y = 0.03) {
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

  private buildGym() {
    // The wood floor in boards, the apron round it a darker stain.
    this.flat(96, 120, '#8a5a32', 0, -0.01, 10);
    for (let i = 0; i < 20; i++) this.flat(2.5, LEN + 6, i % 2 ? '#c99a5c' : '#c2915a', -HALF_W + 1.25 + i * 2.5, 0, LEN / 2 - 1);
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
    const wall = std('#2a3148', 0.95);
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y, z);
      b.receiveShadow = true;
      this.root.add(b);
      return b;
    };
    box(1, 52, 130, -46, 26, 10, wall);
    box(1, 52, 130, 46, 26, 10, wall);
    box(94, 52, 1, 0, 26, -52, wall);
    box(94, 52, 1, 0, 26, 74, wall);
    box(94, 1, 130, 0, 52, 10, std('#1d2336', 0.95));
    const steel = std('#55607e', 0.6);
    for (let z = -30; z <= 70; z += 20) box(92, 1.2, 1.2, 0, 44, z, steel);
    box(1.2, 1.2, 120, -14, 44.6, 10, steel);
    box(1.2, 1.2, 120, 14, 44.6, 10, steel);
    const lamp = new THREE.MeshBasicMaterial({ color: '#fff8e0' });
    for (const x of [-24, 0, 24]) for (const z of [-10, 20, 50]) box(6, 0.4, 3, x, 50.8, z, lamp);
    // The rafters' catwalk, for the rafters spot.
    box(8, 0.6, 30, 14, 39.6, 48, steel);
    // Banners on the far wall.
    const banner = (text: string, x: number, color: string) => {
      const px = drawSign(text, color, '#ffffff');
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14, (14 * px.h) / px.w), new THREE.MeshBasicMaterial({ map: ledTexture(px) }));
      m.position.set(x, 34, 73.4);
      m.rotation.y = Math.PI;
      this.root.add(m);
    };
    banner('HOUND', -20, '#6b4ad6');
    banner('H-O-R-S-E', 20, '#c8102e');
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

  private buildBasket() {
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

  private buildNet() {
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

  private buildStand() {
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

  private placeFans(jump: number) {
    this.fanBase.forEach((f, i) => {
      const y = f.y + (jump > 0 ? Math.abs(Math.sin(this.t * 11 + f.k)) * 1.2 : Math.abs(Math.sin(this.t * 1.5 + f.k)) * 0.1);
      this.dummy.position.set(f.x, y, f.z);
      this.dummy.scale.set(1, 1.4, 1);
      this.dummy.updateMatrix();
      this.fans.setMatrixAt(i, this.dummy.matrix);
    });
    this.fans.instanceMatrix.needsUpdate = true;
  }

  // The street: the gym's brick wall and lit window (a hoop just inside), the
  // HOUND billboard, the lot and the building across the road, under a warm sky.
  private buildStreet() {
    const g = new THREE.Group();
    const at = (o: THREE.Object3D, x: number, y: number, z: number) => {
      o.position.set(EXT.x + x, EXT.y + y, EXT.z + z);
      g.add(o);
      return o;
    };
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
    const ground = at(new THREE.Mesh(new THREE.PlaneGeometry(600, 500), std('#3a3e52', 0.95)), 0, 0, 150);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    const road = at(new THREE.Mesh(new THREE.PlaneGeometry(600, 30), std('#2a2d3a', 0.95)), 0, 0.02, 138);
    road.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 16; i++) {
      const dash = at(new THREE.Mesh(new THREE.PlaneGeometry(6, 0.5), new THREE.MeshBasicMaterial({ color: '#f0c24a' })), -120 + i * 16, 0.04, 138);
      dash.rotation.x = -Math.PI / 2;
    }
    for (let i = 0; i < 9; i++) {
      const bay = at(new THREE.Mesh(new THREE.PlaneGeometry(0.4, 16), new THREE.MeshBasicMaterial({ color: '#e8e8ee' })), -40 + i * 10, 0.03, 100);
      bay.rotation.x = -Math.PI / 2;
    }
    for (const [x, col] of [
      [-25, '#e5484d'],
      [5, '#3f8fd0'],
      [25, '#e0b04a'],
    ] as [number, string][]) {
      at(new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 12), std(col, 0.5)), x, 1.6, 100);
      at(new THREE.Mesh(new THREE.BoxGeometry(5.4, 2, 6), std('#202434', 0.3)), x, 4, 101);
    }
    // The gym: brick, its sign, the lit window and a hoop seen through it.
    at(new THREE.Mesh(new THREE.BoxGeometry(80, 34, 40), std('#8a4b3a', 0.95)), 0, 17, -20);
    at(new THREE.Mesh(new THREE.BoxGeometry(84, 2, 44), std('#5a2f25', 0.9)), 0, 35, -20);
    const win = at(new THREE.Mesh(new THREE.PlaneGeometry(14, 9), new THREE.MeshBasicMaterial({ color: '#ffe9b0' })), WINDOW.x - EXT.x, WINDOW.y, 0.05);
    win.renderOrder = 1;
    at(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(14.8, 9.8, 0.4)), new THREE.LineBasicMaterial({ color: '#5a2f25' })), WINDOW.x - EXT.x, WINDOW.y, 0.1);
    const rimIn = at(new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 8, 24), std('#f08a24', 0.4)), RIM_IN.x - EXT.x, RIM_IN.y, 0.3);
    rimIn.rotation.x = Math.PI / 2.4;
    at(new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.2), new THREE.MeshBasicMaterial({ color: '#ffffff' })), RIM_IN.x - EXT.x, RIM_IN.y + 1.4, 0.2);
    const gym = drawSign('GYM', '#161826', '#f0c24a');
    at(new THREE.Mesh(new THREE.PlaneGeometry(12, (12 * gym.h) / gym.w), new THREE.MeshBasicMaterial({ map: ledTexture(gym) })), 0, 26, 0.3);
    // The billboard on its pole, facing the lot.
    at(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, BILLBOARD.y, 8), std('#55607e', 0.5)), BILLBOARD.x - EXT.x, BILLBOARD.y / 2, BILLBOARD.z - EXT.z - 0.6);
    const hound = drawSign('HOUND', '#f2f2f6', '#6b4ad6');
    const bb = at(new THREE.Mesh(new THREE.PlaneGeometry(22, 7), new THREE.MeshBasicMaterial({ map: ledTexture(hound) })), BILLBOARD.x - EXT.x, BILLBOARD.y + 1.5, BILLBOARD.z - EXT.z);
    bb.lookAt(EXT.x - 6, BILLBOARD.y, EXT.z + 118);
    const tag = drawSign('WALK MORE. SHOOT FARTHER.', '#f2f2f6', '#161826');
    const tg = at(new THREE.Mesh(new THREE.PlaneGeometry(22, (22 * tag.h) / tag.w), new THREE.MeshBasicMaterial({ map: ledTexture(tag) })), BILLBOARD.x - EXT.x, BILLBOARD.y - 2.6, BILLBOARD.z - EXT.z);
    tg.quaternion.copy(bb.quaternion);
    // The building across the road, the rooftop spot on it.
    at(new THREE.Mesh(new THREE.BoxGeometry(40, 40, 30), std('#3b3f58', 0.9)), 30, 20, 168);
    for (let r = 0; r < 5; r++)
      for (let k = 0; k < 6; k++) at(new THREE.Mesh(new THREE.PlaneGeometry(3, 4), new THREE.MeshBasicMaterial({ color: '#ffe9b0' })), 14 + k * 6, 6 + r * 7, 152.9);
    this.root.add(g);
  }

  private makeChair() {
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

  private setBoard(lines: [string, string]) {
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
      for (let i = 1; i <= 14; i++) {
        const tt = ft - i * 24;
        if (tt < 0 || (cut != null && tt < cut && ft >= cut)) break;
        const p = ballAt(v.legs, tt);
        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.scale.setScalar(1 - i / 15);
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
