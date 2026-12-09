import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { drawGlyph, drawSign } from '../components/lanes/ledBoard';
import type { PinballLook } from '../challenges/pinballApi';
import { BALL_R, TABLE, type PbEvent, type PbState } from './sim';
import type { PinballGame } from './game';

// Hound Pinball's table in 3D (0353): plain three.js, loaded only behind
// HAS_3D through Pinball3D.tsx. Everything stands where the table's rules
// (sim.ts's TABLE) say it is, so what you see is what the ball hits: the
// cabinet and its arch, the lanes' guides, the slingshots, three bumpers,
// the bone drop targets, the dog house, the Fetch ramp, the squirrel
// spinner, H-O-U-N-D's lights, two flippers and the shooter lane. The
// backglass at the far end is LED dots (Kennel Lanes' ledBoard.ts): the
// score and the moment's word. Your hound in its Kennel look sits on the
// apron below the flippers and guards the drain while a Ball save runs.
//
// The table in inches (x across, y up it) becomes metres here: X = (x -
// 10) / 10 and Z = -y / 10, so the far end is away from the camera. The
// camera sits behind the flippers, a little up, and holds still on the
// whole table, so the flippers are always in view. Every look has the same shapes in its own colours.

const S = 0.1;
// The plunger's spring, from its head back to the knob, in metres.
const COIL_LEN = 0.17;
const WALL_H = 0.11;
const X = (x: number) => (x - 10) * S;
const Z = (y: number) => -y * S;

interface Look {
  bg: string;
  field: string;
  field2: string;
  wall: string;
  bumper: string;
  cap: string;
  sling: string;
  ramp: string;
  lit: string;
  unlit: string;
  feature: 'doghouse' | 'tree' | 'lighthouse' | 'igloo' | 'crater' | 'gift';
  night?: boolean;
}

export const LOOKS: Record<PinballLook, Look> = {
  kennel: { bg: '#1b1d3a', field: '#2f6b4a', field2: '#3f8a5c', wall: '#c0874f', bumper: '#e8553c', cap: '#ffd166', sling: '#f0a04b', ramp: '#9fd2ff', lit: '#ffb36b', unlit: '#3c6b55', feature: 'doghouse', night: true },
  park: { bg: '#9fd3ff', field: '#5fae4a', field2: '#7fc45f', wall: '#8a5a32', bumper: '#e04b3a', cap: '#ffffff', sling: '#ffd166', ramp: '#ffd166', lit: '#ffd166', unlit: '#4d8a40', feature: 'tree' },
  beach: { bg: '#8fd3ff', field: '#e9d3a0', field2: '#f3e2b8', wall: '#fbf6ea', bumper: '#ff8a5b', cap: '#fff1c2', sling: '#4fb3e8', ramp: '#4fb3e8', lit: '#ff8a5b', unlit: '#c9b07a', feature: 'lighthouse' },
  snow: { bg: '#d3e7f6', field: '#dcecf7', field2: '#eef6fb', wall: '#9cc3e8', bumper: '#ffffff', cap: '#e5484d', sling: '#7b6ee0', ramp: '#7b6ee0', lit: '#e5484d', unlit: '#b7cde0', feature: 'igloo' },
  moon: { bg: '#120f2a', field: '#3b2f78', field2: '#4a3c8f', wall: '#8a7fe0', bumper: '#8a7fe0', cap: '#fff3c4', sling: '#ffd24a', ramp: '#fff3c4', lit: '#fff3c4', unlit: '#4a3f86', feature: 'crater', night: true },
  holiday: { bg: '#2a0f14', field: '#b8323f', field2: '#c9474f', wall: '#ffd166', bumper: '#ffffff', cap: '#2f8f4e', sling: '#2f8f4e', ramp: '#ffd166', lit: '#ffd166', unlit: '#7a1f2b', feature: 'gift', night: true },
};

const std = (c: string, r = 0.6, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });

function box(w: number, h: number, d: number, mat: THREE.Material) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

// The Fetch ramp's path, table inches with a height (in inches): up from
// its gate on the left, round the top and down the right to the inlane.
const RAMP_PATH: [number, number, number][] = [
  [3.5, 20.3, 0],
  [3.4, 25, 1.6],
  [3.6, 31, 2.8],
  [5.4, 35.2, 3.3],
  [9.5, 36.6, 3.4],
  [13.6, 35.4, 3.2],
  [16.2, 30, 2.8],
  [16.8, 20, 2.2],
  [16.6, 13.5, 1.2],
  [16.4, 10.5, 0],
];

export class PinballWorld {
  root = new THREE.Group();
  sky: string;
  game: PinballGame | null = null;
  private look: Look;
  private ball: THREE.Mesh[] = [];
  private ballMat: THREE.MeshStandardMaterial;
  private ballGeo: THREE.SphereGeometry;
  private flippers: THREE.Group[] = [];
  private bumpers: { cap: THREE.Mesh; base: THREE.Mesh; flash: number }[] = [];
  private slings: { mesh: THREE.Mesh; flash: number }[] = [];
  private targets: THREE.Group[] = [];
  private lanes: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  // The kickbacks: a paw at the foot of each outlane, lit while it's ready.
  private kicks: { mat: THREE.MeshBasicMaterial; flash: number }[] = [];
  private spinner: THREE.Mesh;
  private spin = 0;
  private rampCurve: THREE.CatmullRomCurve3;
  private hound: Hound3D;
  private houndGlow: THREE.Mesh;
  private stopGlow: THREE.Mesh;
  private plunger: THREE.Group;
  private plungerHead: THREE.Group;
  private coil: THREE.Mesh;
  // The plunger: how far it's pulled back (0-1), and its spring after a launch.
  private charge = 0;
  private snap = 0;
  private houndRise = 0;
  private glass: THREE.Mesh;
  private glassMat: THREE.MeshBasicMaterial;
  private wordMat: THREE.MeshBasicMaterial;
  private shownScore = '';
  private shownWord = '';
  private word = '';
  private wordUntil = 0;
  private t = 0;
  private readonly lookZ = -1.6;
  private houndHop = 0;
  private sponsor: string | null;

  constructor(lookId: PinballLook, hound: HoundLook, sponsor: string | null = null) {
    this.look = LOOKS[lookId] ?? LOOKS.kennel;
    this.sky = this.look.bg;
    this.sponsor = sponsor;
    const L = this.look;

    // Light.
    this.root.add(new THREE.AmbientLight('#ffffff', L.night ? 0.45 : 0.75));
    const sun = new THREE.DirectionalLight('#ffffff', L.night ? 0.7 : 1.1);
    sun.position.set(-1.5, 4, 1.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -1.6;
    sc.right = 1.6;
    sc.top = 2.6;
    sc.bottom = -2.6;
    sun.target.position.set(0, 0, -2);
    this.root.add(sun, sun.target);
    if (L.night) {
      const lamp = new THREE.PointLight(L.lit, 0.8, 4);
      lamp.position.set(0, 1.2, -2.2);
      this.root.add(lamp);
    }

    // The playfield, with a big paw print in the middle.
    const field = new THREE.Mesh(new THREE.PlaneGeometry(TABLE.width * S, TABLE.length * S + 0.4), std(L.field, 0.75));
    field.rotation.x = -Math.PI / 2;
    field.position.set(0, 0, Z(TABLE.length / 2) + 0.2);
    field.receiveShadow = true;
    this.root.add(field);
    const paw = std(L.field2, 0.8);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.16, 28), paw);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(X(9.3), 0.002, Z(13.4));
    this.root.add(pad);
    for (const [dx, dy] of [[-1.7, 2.1], [-0.6, 2.9], [0.6, 2.9], [1.7, 2.1]]) {
      const toe = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), paw);
      toe.rotation.x = -Math.PI / 2;
      toe.position.set(X(9.3 + dx), 0.002, Z(13.4 + dy));
      this.root.add(toe);
    }

    // The cabinet's sides and back, and the apron under the flippers.
    const wood = std(L.night ? '#3a2a1e' : '#6b4426', 0.7);
    const side = box(0.08, 0.28, TABLE.length * S + 0.6, wood);
    side.position.set(X(0) - 0.04, 0.1, Z(TABLE.length / 2) + 0.1);
    const side2 = side.clone();
    side2.position.x = X(20) + 0.04;
    const back = box(TABLE.width * S + 0.16, 0.28, 0.08, wood);
    back.position.set(0, 0.1, Z(42.4));
    this.root.add(side, side2, back);
    // The apron stops at the shooter lane, so the plunger and its spring show.
    const apron = box(18.6 * S, 0.06, 0.32, std('#16131f', 0.6));
    apron.position.set(X(9.3), 0.03, Z(-1.8));
    this.root.add(apron);

    // Walls and guides, each segment a rail.
    const wallMat = std(L.wall, 0.55);
    for (const g of [...TABLE.walls, TABLE.gate]) {
      const len = Math.sqrt((g.bx - g.ax) ** 2 + (g.by - g.ay) ** 2) * S;
      const m = box(len + 0.012, WALL_H, 0.022, wallMat);
      m.position.set(X((g.ax + g.bx) / 2), WALL_H / 2, Z((g.ay + g.by) / 2));
      m.rotation.y = Math.atan2(g.by - g.ay, g.bx - g.ax);
      m.castShadow = true;
      this.root.add(m);
    }
    for (const c of TABLE.posts) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(c.r * S, c.r * S, WALL_H, 14), std('#ffffff', 0.4));
      post.position.set(X(c.x), WALL_H / 2, Z(c.y));
      this.root.add(post);
    }

    // The slingshots: a triangle each, its kicking face in rubber.
    for (const sl of TABLE.slings) {
      const left = sl.id === 0;
      const pts: [number, number][] = left ? [[2.9, 11.2], [2.9, 9.6], [4.7, 8.2]] : [[18.6 - 2.9, 11.2], [18.6 - 2.9, 9.6], [18.6 - 4.7, 8.2]];
      const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(X(x), -Z(y))));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: WALL_H, bevelEnabled: false });
      const mesh = new THREE.Mesh(geo, std(L.sling, 0.5));
      mesh.rotation.x = -Math.PI / 2;
      mesh.castShadow = true;
      this.root.add(mesh);
      this.slings.push({ mesh, flash: 0 });
    }

    // The pop bumpers.
    for (const c of TABLE.bumpers) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(c.r * S, c.r * S * 1.05, 0.1, 28), std(L.bumper, 0.45));
      base.position.set(X(c.x), 0.05, Z(c.y));
      base.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(c.r * S * 0.72, c.r * S * 0.8, 0.03, 28), new THREE.MeshStandardMaterial({ color: L.cap, emissive: L.cap, emissiveIntensity: 0.15, roughness: 0.4 }));
      cap.position.set(X(c.x), 0.115, Z(c.y));
      this.root.add(base, cap);
      this.bumpers.push({ cap, base, flash: 0 });
    }

    // The bone drop targets.
    for (const tg of TABLE.targets) {
      const g = new THREE.Group();
      const bone = std('#f4ecd8', 0.5);
      const mid = box((tg.bx - tg.ax) * S * 0.8, 0.06, 0.02, bone);
      mid.position.y = 0.05;
      g.add(mid);
      for (const sx of [-0.04, 0.04]) for (const sy of [0.03, 0.07]) {
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), bone);
        knob.position.set(sx, sy, 0);
        g.add(knob);
      }
      g.position.set(X((tg.ax + tg.bx) / 2), 0, Z(tg.ay));
      this.root.add(g);
      this.targets.push(g);
    }

    // H-O-U-N-D: a light in each top lane.
    'HOUND'.split('').forEach((ch, i) => {
      const tex = ledTexture(drawGlyph(ch, '#3a3a3a', '#ffffff'));
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: L.unlit });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.17), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(X(TABLE.lanesX[i]), 0.004, Z(TABLE.lanesY - 1.6));
      this.root.add(m);
      this.lanes.push({ mesh: m, mat });
    });

    // The kickbacks: a paw print at the foot of each outlane.
    for (const k of TABLE.kick) {
      const mat = new THREE.MeshBasicMaterial({ color: L.unlit });
      const g = new THREE.Group();
      const pad = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20), mat);
      pad.scale.set(1.15, 0.9, 1);
      g.add(pad);
      for (const [tx, ty] of [[-0.06, 0.05], [-0.022, 0.085], [0.022, 0.085], [0.06, 0.05]]) {
        const toe = new THREE.Mesh(new THREE.CircleGeometry(0.022, 14), mat);
        toe.position.set(tx, ty, 0);
        g.add(toe);
      }
      g.rotation.x = -Math.PI / 2;
      g.position.set(X(k.x), 0.004, Z(k.y));
      this.root.add(g);
      this.kicks.push({ mat, flash: 0 });
    }

    // The dog house (in this look's dress), where the ball is kicked back.
    this.root.add(this.feature(L));

    // The squirrel's spinner, between its lane's walls.
    this.spinner = box((TABLE.spinner.x1 - TABLE.spinner.x0) * S * 0.9, 0.08, 0.006, std('#d9d4ff', 0.3, 0.6));
    this.spinner.position.set(X((TABLE.spinner.x0 + TABLE.spinner.x1) / 2), 0.07, Z(TABLE.spinner.y));
    this.root.add(this.spinner);
    const squirrel = new THREE.Group();
    const fur = std('#a8683e', 0.8);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), fur);
    body.scale.set(1, 1.3, 1);
    body.position.y = 0.04;
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), fur);
    tail.scale.set(0.8, 1.6, 0.8);
    tail.position.set(-0.03, 0.07, 0.02);
    squirrel.add(body, tail);
    squirrel.position.set(X(17.6), 0, Z(23.5));
    this.root.add(squirrel);

    // The Fetch ramp, see-through so the ball shows on it.
    this.rampCurve = new THREE.CatmullRomCurve3(RAMP_PATH.map(([x, y, h]) => new THREE.Vector3(X(x), h * S + 0.02, Z(y))));
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(this.rampCurve, 80, 0.055, 10, false),
      new THREE.MeshStandardMaterial({ color: L.ramp, transparent: true, opacity: 0.42, roughness: 0.2, side: THREE.DoubleSide }),
    );
    this.root.add(tube);

    // The flippers.
    for (const f of TABLE.flippers) {
      const pivot = new THREE.Group();
      pivot.position.set(X(f.px), 0.04, Z(f.py));
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(f.radius * S, f.length * S, 6, 12), std('#ffffff', 0.35));
      arm.rotation.z = Math.PI / 2;
      arm.position.x = (f.length * S) / 2;
      arm.castShadow = true;
      const band = new THREE.Mesh(new THREE.CapsuleGeometry(f.radius * S * 1.04, f.length * S * 0.7, 4, 10), std('#7b6ee0', 0.4));
      band.rotation.z = Math.PI / 2;
      band.position.x = (f.length * S) / 2;
      band.scale.set(1, 1, 0.5);
      pivot.add(arm, band);
      this.root.add(pivot);
      this.flippers.push(pivot);
    }

    // The plunger and its spring (Steve, Dec 2026: "a spring where the ball
    // shoots out"): the head the ball sits on, the rod, and a coil that
    // squeezes as Launch is held and springs back when it's let go.
    this.plunger = new THREE.Group();
    this.plunger.position.set(X(TABLE.shooter.x), 0.04, Z(0.8));
    const steel = std('#c9c5dc', 0.25, 0.8);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 14), std('#f08a24', 0.4));
    head.rotation.x = Math.PI / 2;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 8), steel);
    rod.rotation.x = Math.PI / 2;
    rod.position.z = 0.15;
    this.plungerHead = new THREE.Group();
    this.plungerHead.add(head, rod);
    const coilPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 160; i++) {
      const a = (i / 160) * Math.PI * 2 * 9;
      coilPts.push(new THREE.Vector3(Math.cos(a) * 0.03, Math.sin(a) * 0.03, i / 160));
    }
    this.coil = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 320, 0.0065, 6, false), steel);
    this.coil.position.z = 0.015;
    this.coil.scale.z = COIL_LEN;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), std('#e5484d', 0.4));
    knob.position.z = 0.32;
    this.plunger.add(this.plungerHead, this.coil, knob);
    this.root.add(this.plunger);

    // Balls: a few, shared, shown as needed (multiball has three).
    this.ballGeo = new THREE.SphereGeometry(BALL_R * S, 20, 16);
    this.ballMat = new THREE.MeshStandardMaterial({ color: '#f2f4f8', roughness: 0.22, metalness: 0.35, emissive: '#3a3f4a', emissiveIntensity: 0.35 });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(this.ballGeo, this.ballMat);
      b.castShadow = true;
      b.visible = false;
      this.root.add(b);
      this.ball.push(b);
    }

    // Your hound on the apron, and the ring that shows a Ball save.
    this.hound = makeHound3D(hound);
    this.hound.g.scale.setScalar(0.11);
    this.hound.g.position.set(0, 0.06, Z(-1.3));
    this.hound.g.rotation.y = Math.PI;
    this.root.add(this.hound.g);
    this.houndGlow = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.09, 32), new THREE.MeshBasicMaterial({ color: '#8fe0ad', transparent: true, opacity: 0.8 }));
    this.houndGlow.rotation.x = -Math.PI / 2;
    this.houndGlow.position.set(0, 0.065, Z(-1.3));
    this.houndGlow.visible = false;
    this.root.add(this.houndGlow);
    // The Hound stopper's ring between the flippers.
    this.stopGlow = new THREE.Mesh(new THREE.RingGeometry(TABLE.hound.r * S, TABLE.hound.r * S + 0.02, 32), new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0.9 }));
    this.stopGlow.rotation.x = -Math.PI / 2;
    this.stopGlow.position.set(X(TABLE.hound.x), 0.004, Z(TABLE.hound.y));
    this.stopGlow.visible = false;
    this.root.add(this.stopGlow);

    // The backglass: the score, and under it the word of the moment.
    this.glassMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.glass = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.17), this.glassMat);
    this.glass.position.set(0, 0.62, Z(43.2));
    this.wordMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const wordPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.17), this.wordMat);
    wordPlane.position.set(0, 0.42, Z(43.2));
    const frame = box(1.78, 0.5, 0.04, std('#0b0a14', 0.5));
    frame.position.set(0, 0.52, Z(43.45));
    this.root.add(frame, this.glass, wordPlane);
    this.setGlass(0, sponsor ? sponsor.toUpperCase() : 'HOUND PINBALL');
  }

  private feature(L: Look): THREE.Object3D {
    const g = new THREE.Group();
    g.position.set(X(TABLE.hole.x) - 0.04, 0, Z(TABLE.hole.y) - 0.05);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(TABLE.hole.r * S, 20), new THREE.MeshBasicMaterial({ color: '#0b0a14' }));
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(0.04, 0.003, 0.05);
    g.add(hole);
    if (L.feature === 'doghouse' || L.feature === 'gift') {
      const body = box(0.2, 0.15, 0.16, std(L.feature === 'gift' ? '#2f8f4e' : '#e2c48e', 0.7));
      body.position.set(-0.07, 0.075, -0.09);
      g.add(body);
      if (L.feature === 'doghouse') {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.1, 4), std('#c0503a', 0.6));
        roof.rotation.y = Math.PI / 4;
        roof.position.set(-0.07, 0.2, -0.09);
        g.add(roof);
      } else {
        const ribbon = box(0.03, 0.16, 0.17, std('#ffd166', 0.4));
        ribbon.position.set(-0.07, 0.08, -0.09);
        g.add(ribbon);
      }
    } else if (L.feature === 'igloo') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), std('#ffffff', 0.9));
      dome.position.set(-0.08, 0, -0.1);
      g.add(dome);
    } else if (L.feature === 'lighthouse') {
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.05 - i * 0.006, 0.055 - i * 0.006, 0.06, 14), std(i % 2 ? '#e5484d' : '#ffffff', 0.5));
        ring.position.set(-0.1, 0.03 + i * 0.06, -0.1);
        g.add(ring);
      }
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff3c4' }));
      lamp.position.set(-0.1, 0.27, -0.1);
      g.add(lamp);
    } else if (L.feature === 'tree') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.14, 8), std('#7a4e2e', 0.9));
      trunk.position.set(-0.1, 0.07, -0.1);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), std('#3d8a3a', 0.9));
      top.position.set(-0.1, 0.2, -0.1);
      g.add(trunk, top);
    } else {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 24), std('#8a7fe0', 0.8));
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(0.04, 0.02, 0.05);
      g.add(rim);
    }
    return g;
  }

  private setGlass(score: number, word: string) {
    const sc = score.toLocaleString('en-US').replace(/,/g, ' ');
    if (sc !== this.shownScore) {
      this.shownScore = sc;
      this.glassMat.map?.dispose();
      this.glassMat.map = ledTexture(drawSign(sc.padStart(14, ' ').padEnd(16, ' '), '#000000', '#ff9b3d'));
      this.glassMat.needsUpdate = true;
    }
    if (word !== this.shownWord) {
      this.shownWord = word;
      this.wordMat.map?.dispose();
      const w = word.slice(0, 16);
      const padL = Math.floor((16 - w.length) / 2);
      this.wordMat.map = ledTexture(drawSign(' '.repeat(padL) + w + ' '.repeat(16 - w.length - padL), '#000000', '#ffd24a'));
      this.wordMat.needsUpdate = true;
    }
  }

  // The moment's word on the backglass, for a couple of seconds.
  say(word: string, seconds = 2) {
    this.word = word;
    this.wordUntil = this.t + seconds;
  }

  // How far Launch is pulled back, 0 to 1, while it's held.
  setCharge(p: number) {
    this.charge = Math.max(0, Math.min(1, p));
  }

  // What the table does when something happens (the game's events).
  hear(events: PbEvent[], s: PbState) {
    for (const e of events) {
      if (e.k === 'bumper' && e.i != null) this.bumpers[e.i].flash = 1;
      else if (e.k === 'sling' && e.i != null) this.slings[e.i].flash = 1;
      else if (e.k === 'spinner') this.spin += (e.n ?? 1) * Math.PI;
      else if (e.k === 'jackpot') this.say(`JACKPOT ${(e.pts ?? 0).toLocaleString('en-US').replace(/,/g, ' ')}`, 3);
      else if (e.k === 'jackpotLit') this.say('JACKPOT IS LIT');
      else if (e.k === 'multiball') this.say('MULTIBALL', 3);
      else if (e.k === 'ramp') this.say('FETCH');
      else if (e.k === 'hole') this.say('GOOD DOG');
      else if (e.k === 'hound') this.say('H O U N D');
      else if (e.k === 'targets') this.say(`BONUS X${e.n ?? s.mult}`);
      else if (e.k === 'kickback' && e.i != null) {
        this.kicks[e.i].flash = 1;
        this.say('KICKBACK');
      } else if (e.k === 'kickLit') this.say('KICKBACK IS LIT');
      else if (e.k === 'launch') {
        this.snap = 1;
        this.charge = 0;
      } else if (e.k === 'houndUp') this.say(e.i === 0 ? 'HOUND IS UP' : 'GOOD BOY STAYS UP', 2.5);
      else if (e.k === 'houndSave') {
        this.say('SAVED BY THE HOUND');
        this.houndHop = 1;
      } else if (e.k === 'houndDown') this.say('HOUND IS DOWN', 1.5);
      else if (e.k === 'save') {
        this.say('BALL SAVED');
        this.houndHop = 1;
      } else if (e.k === 'drain') this.say(s.balls.some((b) => b.mode !== 'gone') ? '' : 'DRAINED');
    }
  }

  dispose() {
    this.glassMat.map?.dispose();
    this.wordMat.map?.dispose();
    for (const l of this.lanes) l.mat.map?.dispose();
    disposeTree(this.root);
  }

  // Each frame: play the game forward, then draw it.
  step(dt: number, camera: THREE.Camera) {
    this.t += dt;
    const g = this.game;
    g?.advance(dt);
    const s = g?.state;
    if (s) this.draw(s, dt);

    // The camera holds still on the whole table (Steve's recordings, Dec
    // 2026: leaning up after the ball pushed the flippers off the screen
    // just as it came back down), backed off as far as the screen's shape
    // needs to show all of it, the shooter lane at the bottom right included.
    this.fit(camera);
  }

  private fitAspect = 0;
  private fitPose = { a: 0.685, d: 3.87, shift: 0 };
  // The camera's pose for this screen's shape (Steve, Dec 2026: "Is there a
  // way to make this fit more of the screen and still keep everything
  // intact"): it looks down a little more steeply on a tall screen, between
  // the old 39° and MAX_TILT, so the table reads taller and fills the height
  // as well as the width, backs off only as far as every corner needs (the
  // scoreboard, the apron, the shooter lane), and the picture is centred
  // with a lens shift (setViewOffset) instead of leaving a band at one end.
  private static readonly MIN_TILT = 39;
  private static readonly MAX_TILT = 56;
  private fit(camera: THREE.Camera) {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = cam.aspect || 0.65;
    const look = new THREE.Vector3(0, 0, this.lookZ);
    const place = (a: number, d: number) => {
      cam.position.set(0, d * Math.sin(a), this.lookZ + d * Math.cos(a));
      cam.lookAt(look);
    };
    if (Math.abs(aspect - this.fitAspect) > 0.001) {
      this.fitAspect = aspect;
      const corners = [
        // The front of the apron and the wooden frame (nearest the camera, so
        // they grow fastest as it comes closer), the back of the frame, and
        // the scoreboard's top.
        new THREE.Vector3(X(0) - 0.09, 0.24, Z(-4.0)),
        new THREE.Vector3(X(20) + 0.09, 0.24, Z(-4.0)),
        new THREE.Vector3(X(0) - 0.09, 0, Z(-4.0)),
        new THREE.Vector3(X(20) + 0.09, 0, Z(-4.0)),
        new THREE.Vector3(X(0) - 0.09, 0.25, Z(42.4)),
        new THREE.Vector3(X(20) + 0.09, 0.25, Z(42.4)),
        new THREE.Vector3(0, 0.72, Z(43.2)),
      ];
      const p = new THREE.Vector3();
      cam.clearViewOffset?.();
      let best = { a: 0.685, d: 3.87, shift: 0, fill: -1 };
      for (let deg = PinballWorld.MIN_TILT; deg <= PinballWorld.MAX_TILT; deg += 1) {
        const a = (deg * Math.PI) / 180;
        for (let d = 2; d < 14; d += 0.04) {
          place(a, d);
          cam.updateMatrixWorld();
          cam.updateProjectionMatrix?.();
          let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
          for (const c of corners) {
            p.copy(c).project(cam);
            x0 = Math.min(x0, p.x);
            x1 = Math.max(x1, p.x);
            y0 = Math.min(y0, p.y);
            y1 = Math.max(y1, p.y);
          }
          // Fits once centred: the width within the edges, the height within the frame.
          if (Math.max(-x0, x1) <= 0.97 && y1 - y0 <= 1.94) {
            const fill = (x1 - x0) * (y1 - y0);
            if (fill > best.fill + 0.01) best = { a, d, shift: (y0 + y1) / 2, fill };
            break;
          }
        }
      }
      this.fitPose = { a: best.a, d: best.d, shift: best.shift };
    }
    place(this.fitPose.a, this.fitPose.d);
    // Centre the picture: shift the lens by half the gap (NDC y up, view y down).
    const H = 1000;
    const W = H * aspect;
    cam.setViewOffset?.(W, H, 0, -(this.fitPose.shift * H) / 2, W, H);
  }

  private draw(s: PbState, dt: number) {
    // Flippers.
    s.flip.forEach((fl, i) => {
      const side = TABLE.flippers[i].side;
      this.flippers[i].rotation.y = side > 0 ? fl.a : Math.PI - fl.a;
    });
    // Balls.
    let shown = 0;
    for (const b of s.balls) {
      if (b.mode === 'gone' || shown >= this.ball.length) continue;
      const m = this.ball[shown++];
      m.visible = true;
      if (b.mode === 'ramp') {
        const p = this.rampCurve.getPointAt(Math.max(0, Math.min(1, 1 - b.t / TABLE.rampTicks)));
        m.position.set(p.x, p.y + BALL_R * S, p.z);
      } else if (b.mode === 'hole') {
        m.position.set(X(TABLE.hole.x), -0.03, Z(TABLE.hole.y));
      } else {
        m.position.set(X(b.x), BALL_R * S, Z(b.y));
      }
    }
    for (let i = shown; i < this.ball.length; i++) this.ball[i].visible = false;
    // Lights and things that move.
    s.lanes.forEach((on, i) => {
      this.lanes[i].mat.color.set(on ? this.look.lit : this.look.unlit);
    });
    s.kick.forEach((on, i) => {
      const k = this.kicks[i];
      k.flash = Math.max(0, k.flash - dt * 3);
      k.mat.color.set(k.flash > 0 ? '#ffffff' : on ? this.look.lit : this.look.unlit);
    });
    s.targets.forEach((down, i) => {
      const tg = this.targets[i];
      tg.position.y += ((down ? -0.12 : 0) - tg.position.y) * Math.min(1, dt * 12);
    });
    for (const bm of this.bumpers) {
      bm.flash = Math.max(0, bm.flash - dt * 5);
      const cap = bm.cap.material as THREE.MeshStandardMaterial;
      cap.emissiveIntensity = 0.15 + bm.flash * 1.4;
      bm.base.scale.setScalar(1 + bm.flash * 0.08);
    }
    for (const sl of this.slings) {
      sl.flash = Math.max(0, sl.flash - dt * 6);
      (sl.mesh.material as THREE.MeshStandardMaterial).emissive.set(sl.flash > 0 ? '#ffffff' : '#000000');
      (sl.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = sl.flash * 0.6;
    }
    const spinNow = Math.min(this.spin, dt * 40);
    this.spin -= spinNow;
    this.spinner.rotation.x += spinNow;
    // Your hound: a wag, a hop on a save, and the ring while the save runs.
    const saving = s.saves > s.saveUsed && s.savedUntil > s.tick;
    this.houndGlow.visible = saving;
    if (saving) (this.houndGlow.material as THREE.MeshBasicMaterial).opacity = 0.5 + 0.3 * Math.sin(this.t * 6);
    this.houndHop = Math.max(0, this.houndHop - dt * 1.5);
    // The Hound stopper: your hound comes up from the apron to stand
    // between the flippers while it's up, and goes back down after.
    const stop = s.houndUntil > s.tick;
    this.houndRise += ((stop ? 1 : 0) - this.houndRise) * Math.min(1, dt * 6);
    const r = this.houndRise;
    this.hound.g.position.set(
      0,
      0.06 + Math.sin(this.houndHop * Math.PI) * 0.05 + Math.sin(r * Math.PI) * 0.08,
      Z(-1.3) + (Z(TABLE.hound.y) - Z(-1.3)) * r,
    );
    this.hound.g.scale.setScalar(0.11 + 0.05 * r);
    this.houndGlow.position.z = this.hound.g.position.z;
    this.stopGlow.visible = stop;
    if (stop) {
      const left = (s.houndUntil - s.tick) / 120;
      (this.stopGlow.material as THREE.MeshBasicMaterial).opacity = left < 3 ? 0.4 + 0.5 * Math.abs(Math.sin(this.t * 8)) : 0.9;
    }
    animateHound(this.hound, this.t, saving || stop ? 0.3 : 0);
    // The plunger: pulled back as Launch is held; after a launch the spring
    // overshoots and settles.
    this.snap = Math.max(0, this.snap - dt * 3);
    const back = this.charge - Math.sin(this.snap * Math.PI * 3) * this.snap * 0.25;
    this.plungerHead.position.z = back * 0.1;
    this.coil.scale.z = COIL_LEN * (1 - 0.55 * Math.max(0, back));
    // The backglass.
    const word = this.t < this.wordUntil ? this.word : s.multiball ? 'MULTIBALL' : s.jackpotLit ? 'JACKPOT IS LIT' : this.sponsor ? this.sponsor.toUpperCase() : 'HOUND PINBALL';
    this.setGlass(s.score, word);
  }
}
