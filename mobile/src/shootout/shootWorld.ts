import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { drawSign } from '../components/lanes/ledBoard';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { concrete, faceMat, groundTint, padTint, seatsTint, tintTex, type Tint } from '../three/texKit';
import type { ShootView } from './shoot3d';

// The Hound Shootout in 3D (mock-up claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9,
// the Shootout board): plain three.js, loaded only behind HAS_3D through
// Shootout3D.tsx's React Three Fiber canvas. Seen from behind your hound at
// the spot: the box and the spot on a striped pitch, the goal and its net
// (one set of lines, so it ripples where a goal goes in), the keeper hound
// in the sponsor's shirt, the sponsor's boards and a stand of fans behind
// the goal who jump at a goal. The server decides every kick (0221,
// shootout_kick): the world only plays it back, the ball to where you
// swiped in the zone the server judged and the keeper's dive to the side it
// picked. A goal or a save can be watched again in slow motion from beside
// the goal.
//
// Metres, the goal line at z = 0 and the spot at z = -11; the camera looks
// up +z, so the screen's right is -x: the kicker's left post is at +x.

export const GW = 7.32;
export const GH = 2.44;
const HALF = GW / 2;
const SPOT_Z = -11;
const ND = 1.8;
const RUN = 0.35;

const std = (c: string, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
// A tinted surface (three/texKit.ts) on a w × h metre face: the colour tints
// the light grey pattern, so the pitch keeps its greens.
const tinted = (t: Tint, color: string, w: number, h: number, r = 0.95) => {
  const m = std(color, r);
  m.map = tintTex(t.map, w / t.m, h / t.m);
  return m;
};

export type ShootEvent =
  | { type: 'landed'; id: number }
  | { type: 'over'; id: number }
  | { type: 'replayed' }
  | { type: 'goal'; rect: { l: number; t: number; w: number; h: number } };

export class ShootWorld {
  readonly root = new THREE.Group();
  readonly sky = '#a9cdf0';
  private me: Hound3D;
  private keeper: Hound3D;
  private ball: THREE.Mesh;
  private ballMat: THREE.MeshStandardMaterial;
  private shadow: THREE.Mesh;
  private fans!: THREE.InstancedMesh;
  private fanBase: { x: number; y: number; z: number; k: number }[] = [];
  private net!: THREE.LineSegments;
  private netBase!: Float32Array;
  private ripple: { t: number; x: number; y: number } | null = null;
  private cheer = 0;
  private t = 0;
  // The kick being played: since when (world time), and its numbers.
  private kick: {
    id: number;
    t: number;
    struck: number | null;
    landed: boolean;
    v: NonNullable<ShootView['kick']>;
  } | null = null;
  private replay: { t: number; v: NonNullable<ShootView['kick']> } | null = null;
  private replayId = 0;
  private lastKick: NonNullable<ShootView['kick']> | null = null;
  private camPos = new THREE.Vector3(-0.5, 2.2, SPOT_Z - 5.4);
  private camLook = new THREE.Vector3(0, 1.0, 0);
  private rectKey = '';
  private dummy = new THREE.Object3D();

  constructor(
    look: HoundLook,
    shirt: string,
    board: string,
    private emit: (e: ShootEvent) => void,
  ) {
    const hemi = new THREE.HemisphereLight('#eef4ff', '#3f6a3a', 1.15);
    const sun = new THREE.DirectionalLight('#fff6e0', 1.5);
    sun.position.set(-8, 18, -14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, {
      left: -14,
      right: 14,
      top: 14,
      bottom: -14,
      far: 60,
    });
    sun.target.position.set(0, 0, -4);
    this.root.add(hemi, sun, sun.target);
    this.buildPitch();
    this.buildGoal();
    this.buildStand(board);
    this.me = makeHound3D(look);
    this.me.g.scale.setScalar(0.55);
    this.keeper = makeHound3D(
      {
        coat: '#5a4032',
        dark: '#2b211c',
        light: '#e8d3b0',
        ears: 'perky',
        neck: null,
        neckKind: null,
      },
      { shirt, gloves: true },
    );
    this.keeper.g.scale.setScalar(0.72);
    this.root.add(this.me.g, this.keeper.g);
    // The ball: white with dark patches, gold for the golden ball.
    this.ballMat = std('#ffffff', 0.45);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), this.ballMat);
    this.ball.castShadow = true;
    const patch = std('#1d1c2b', 0.6);
    const ico = new THREE.IcosahedronGeometry(0.15, 0).attributes.position;
    const seen = new Set<string>();
    for (let i = 0; i < ico.count; i++) {
      const v = new THREE.Vector3(ico.getX(i), ico.getY(i), ico.getZ(i));
      const key = v
        .toArray()
        .map((n) => n.toFixed(2))
        .join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      const p = new THREE.Mesh(new THREE.CircleGeometry(0.045, 5), patch);
      p.position.copy(v.clone().multiplyScalar(1.01));
      p.lookAt(v.clone().multiplyScalar(2));
      this.ball.add(p);
    }
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.17, 16),
      new THREE.MeshBasicMaterial({
        color: '#000000',
        transparent: true,
        opacity: 0.3,
      }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.root.add(this.ball, this.shadow);
    this.setUp();
  }

  // ── The scene ──

  private buildPitch() {
    // Mown stripes across the pitch, grass with its grain (texKit's ground).
    const turf = [tinted(groundTint(), '#55ad61', 70, 5), tinted(groundTint(), '#74cc80', 70, 5)];
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(70, 5), turf[i % 2]);
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, 0, 8 - i * 5);
      s.receiveShadow = true;
      this.root.add(s);
    }
    const lineMat = new THREE.MeshBasicMaterial({ color: '#f4f6f2' });
    const line = (x0: number, z0: number, x1: number, z1: number) => {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(0.12, Math.abs(x1 - x0)), Math.max(0.12, Math.abs(z1 - z0))), lineMat);
      l.rotation.x = -Math.PI / 2;
      l.position.set((x0 + x1) / 2, 0.012, (z0 + z1) / 2);
      this.root.add(l);
    };
    line(-26, 0, 26, 0);
    line(-20.16, -16.5, 20.16, -16.5);
    line(-20.16, 0, -20.16, -16.5);
    line(20.16, 0, 20.16, -16.5);
    line(-9.16, -5.5, 9.16, -5.5);
    line(-9.16, 0, -9.16, -5.5);
    line(9.16, 0, 9.16, -5.5);
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.15, 16), lineMat);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(0, 0.013, SPOT_Z);
    this.root.add(spot);
  }

  private buildGoal() {
    const white = std('#fbfbf7', 0.4);
    for (const x of [-HALF, HALF]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, GH, 12), white);
      p.position.set(x, GH / 2, 0);
      p.castShadow = true;
      this.root.add(p);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, GW + 0.13, 12), white);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, GH, 0);
    this.root.add(bar);
    // The net: every line in one geometry, so a ripple is one update.
    const segs: number[] = [];
    const poly = (pts: number[][]) => {
      for (let i = 1; i < pts.length; i++) segs.push(...pts[i - 1], ...pts[i]);
    };
    const backY = (y: number) => y * 0.85;
    for (let x = -HALF; x <= HALF + 0.01; x += 0.3) poly(Array.from({ length: 9 }, (_, i) => [x, backY((GH * i) / 8), ND]));
    for (let y = 0; y <= GH + 0.01; y += 0.3) poly(Array.from({ length: 25 }, (_, i) => [-HALF + (GW * i) / 24, backY(y), ND]));
    for (let x = -HALF; x <= HALF + 0.01; x += 0.3)
      poly([
        [x, GH, 0],
        [x, backY(GH), ND],
      ]);
    for (const s of [-1, 1]) {
      for (let y = 0; y <= GH + 0.01; y += 0.3)
        poly([
          [s * HALF, y, 0],
          [s * HALF, backY(y), ND],
        ]);
      for (let z = 0; z <= ND + 0.01; z += 0.3)
        poly([
          [s * HALF, 0, z],
          [s * HALF, GH - ((GH - backY(GH)) * z) / ND, z],
        ]);
    }
    this.netBase = new Float32Array(segs);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    this.net = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({
        color: '#eef2f5',
        transparent: true,
        opacity: 0.6,
      }),
    );
    this.root.add(this.net);
  }

  private buildStand(board: string) {
    // The boards behind the goal: the sponsor's and HOUND SHOOTOUT, in dots.
    const words = [board.toUpperCase(), 'HOUND SHOOTOUT'];
    for (let i = 0; i < 6; i++) {
      const tex = ledTexture(drawSign(words[i % 2], '#1d1c2b', i % 2 ? '#8fe36b' : '#ffd24a'));
      const b = new THREE.Mesh(new THREE.PlaneGeometry(6, 1), new THREE.MeshBasicMaterial({ map: tex }));
      b.position.set(15 - i * 6, 0.5, 4.2);
      b.rotation.y = Math.PI;
      this.root.add(b);
    }
    // Behind the boards a padded wall, then the rows of seats.
    const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 1.6, 0.3), tinted(padTint(), '#2f4a7a', 40, 1.6, 0.9));
    wall.position.set(0, 0.8, 5.2);
    this.root.add(wall);
    // A box's own UVs: a seat a metre along and one row on each step.
    const standMat = std('#4a5480', 0.9);
    standMat.map = tintTex(seatsTint().map, 40 / seatsTint().m, 0.5);
    for (let r = 0; r < 6; r++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(40, 0.9, 1.2), standMat);
      s.position.set(0, 0.45 + r * 0.8, 6 + r * 1.2);
      this.root.add(s);
    }
    // The crowd: one shape drawn 204 times, each fan its own colour.
    const cols = ['#e5484d', '#ffd24a', '#7fe8ff', '#f2f1f8', '#8fe36b', '#b98cff', '#f08a24'];
    const n = 6 * 34;
    this.fans = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 8, 6), std('#ffffff', 0.7), n);
    let i = 0;
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 34; c++) {
        this.fanBase.push({
          x: -17 + c + (r % 2) * 0.5,
          y: 1.25 + r * 0.8,
          z: 6 + r * 1.2,
          k: ((c * 7 + r * 13) % 17) / 2.7,
        });
        this.fans.setColorAt(i++, new THREE.Color(cols[(c * 7 + r * 3) % cols.length]));
      }
    this.root.add(this.fans);
    const poleMat = faceMat(concrete(), 3, 52, { color: '#b9bfcc' });
    for (const x of [-19, 19]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 16, 8), poleMat);
      pole.position.set(x, 8, 12);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(3, 1.4, 0.4), new THREE.MeshBasicMaterial({ color: '#fffbe0' }));
      lamp.position.set(x, 16.4, 12);
      this.root.add(pole, lamp);
    }
    // Low hills beyond, so the sky meets something.
    for (let k = 0; k < 7; k++) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 10), tinted(groundTint(), k % 2 ? '#7bb576' : '#88c280', 88, 44, 1));
      hill.scale.y = 0.35;
      hill.position.set(-45 + k * 15, 0, 40 + (k % 3) * 6);
      this.root.add(hill);
    }
  }

  // ── At the spot ──

  private setUp() {
    this.me.g.position.set(1.05, 0, SPOT_Z - 0.9);
    this.me.g.rotation.set(0, -0.6, 0);
    this.keeper.g.position.set(0, 0, 0.35);
    this.keeper.g.rotation.set(0, Math.PI, 0);
    this.ball.position.set(0, 0.15, SPOT_Z);
  }

  // The ball's path, s from 0 (the spot) to 1 (the goal line), then after.
  private ballAt(k: NonNullable<ShootView['kick']>, s: number) {
    const col = k.zone % 3;
    let ex = k.tx;
    let ey = k.ty;
    if (k.result === 'over') ey = GH + 0.9;
    if (k.result === 'wide') ex = (col === 0 ? 1 : -1) * (HALF + 0.9);
    if (k.result === 'held') {
      ex = k.tx * 0.3;
      ey = 0.35;
    }
    // A curl to the screen's right sets off to its left (+x) and comes back in.
    const bend = k.curve * 1.8 * Math.sin(Math.PI * Math.min(1, s));
    if (s <= 1)
      return {
        x: ex * s + bend,
        y: 0.15 + (ey - 0.15) * s + Math.sin(Math.PI * s) * 0.35,
        z: SPOT_Z * (1 - s),
      };
    const a = s - 1;
    if (k.result === 'goal') {
      const d = Math.min(1, a * 3);
      return { x: ex, y: Math.max(0.15, ey - d * ey * 0.7), z: d * (ND - 0.2) };
    }
    if (k.result === 'over' || k.result === 'wide') return { x: ex * (1 + a * 0.4), y: ey + a * 2.2, z: a * 9 };
    if (k.result === 'held') return { x: ex, y: ey, z: -0.25 };
    const side = col === 0 ? 1 : col === 2 ? -1 : 1;
    return {
      x: ex + side * a * 4,
      y: Math.max(0.15, ey + a * 1.5 - a * a * 6),
      z: -a * 3,
    };
  }

  // The keeper's dive: to the side the server picked, or to the ball he gets to.
  private keeperAt(k: NonNullable<ShootView['kick']>, d: number) {
    const e = 1 - Math.pow(1 - Math.min(1, Math.max(0, d)), 3);
    const top = k.zone < 3;
    let x: number;
    let y: number;
    let roll: number;
    if (k.result === 'saved' || k.result === 'held') {
      x = k.result === 'held' ? k.tx * 0.3 : k.tx * 0.9;
      y = k.result === 'held' ? 0 : Math.max(0, k.ty - 1.3);
      roll = -x * 0.32;
    } else {
      x = k.dive === 0 ? 2.6 : k.dive === 2 ? -2.6 : 0;
      y = k.dive === 1 ? 0.6 : top ? 0.9 : 0.15;
      roll = -x * 0.38;
    }
    return {
      x: x * e,
      y: y * Math.sin(Math.PI * Math.min(1, e * 0.9 + 0.1)) + (k.result === 'held' ? 0 : y * e * 0.4),
      roll: roll * e,
    };
  }

  // The goal mouth on the screen, for the meter's six spots.
  private reportGoal(camera: THREE.Camera, w: number, h: number) {
    if (!w || !h || this.kick || this.replay) return;
    const p = (x: number, y: number) => {
      const v = new THREE.Vector3(x, y, 0).project(camera);
      return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
    };
    const a = p(HALF, GH);
    const b = p(-HALF, 0);
    const rect = {
      l: Math.round(Math.min(a.x, b.x)),
      t: Math.round(Math.min(a.y, b.y)),
      w: Math.round(Math.abs(b.x - a.x)),
      h: Math.round(Math.abs(b.y - a.y)),
    };
    const key = `${rect.l},${rect.t},${rect.w},${rect.h}`;
    if (key !== this.rectKey) {
      this.rectKey = key;
      this.emit({ type: 'goal', rect });
    }
  }

  // ── A frame ──

  step(dt: number, camera: THREE.PerspectiveCamera, v: ShootView, w: number, h: number) {
    this.t += dt;
    this.cheer = Math.max(0, this.cheer - dt);
    this.ballMat.color.set(v.golden ? '#ffd24a' : '#ffffff');
    this.ballMat.emissive.set(v.golden ? '#6b4f00' : '#000000');
    // The fans: a gentle sway, a jump for a goal.
    this.fanBase.forEach((f, i) => {
      const y = f.y + (this.cheer > 0 ? Math.abs(Math.sin(this.t * 11 + f.k)) * 0.45 : Math.abs(Math.sin(this.t * 1.5 + f.k)) * 0.04);
      this.dummy.position.set(f.x, y, f.z);
      this.dummy.scale.set(1, 1.3, 1);
      this.dummy.updateMatrix();
      this.fans.setMatrixAt(i, this.dummy.matrix);
    });
    this.fans.instanceMatrix.needsUpdate = true;
    animateHound(this.me, this.t);
    animateHound(this.keeper, this.t * 0.8);
    if (this.ripple) {
      const r = this.ripple;
      r.t += dt;
      const amp = 0.45 * Math.exp(-r.t * 2.2);
      const pos = this.net.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const bz = this.netBase[i + 2];
        const d2 = (this.netBase[i] - r.x) ** 2 + (this.netBase[i + 1] - r.y) ** 2;
        arr[i + 2] = bz + (bz > 0.5 ? amp * Math.exp(-d2 / 0.9) * Math.cos(r.t * 9) : 0);
      }
      pos.needsUpdate = true;
      if (r.t > 2.5) this.ripple = null;
    }

    // A new kick: the run-up starts now, the strike once the server's answered.
    if (v.kick && (!this.kick || this.kick.id !== v.kick.id)) {
      this.replay = null;
      this.setUp();
      this.kick = {
        id: v.kick.id,
        t: 0,
        struck: null,
        landed: false,
        v: v.kick,
      };
    } else if (!v.kick && this.kick) {
      this.kick = null;
      this.setUp();
    }
    if (this.kick && v.kick) this.kick.v = v.kick;
    if (v.replayId !== this.replayId) {
      this.replayId = v.replayId;
      if (this.lastKick && !this.kick) this.replay = { t: 0, v: this.lastKick };
    }

    const slow = this.replay ? 0.45 : 1;
    const play = this.kick ?? (this.replay ? { t: this.replay.t, struck: 0, v: this.replay.v } : null);
    if (!play) {
      // Waiting: the keeper bounces on his line, leaning the way he's read you.
      this.keeper.g.position.x = Math.sin(this.t * 1.3) * 0.45 + v.lean * 0.6;
      this.keeper.rig.position.y = Math.abs(Math.sin(this.t * 2.6)) * 0.06;
      this.keeper.g.rotation.set(0, Math.PI, 0);
      this.camPos.set(-0.5, 2.2, SPOT_Z - 5.4);
      this.camLook.set(0, 1.25, 0);
      this.place(camera, w, h);
      this.reportGoal(camera, w, h);
      return;
    }
    if (this.kick) this.kick.t += dt;
    else if (this.replay) this.replay.t += dt * slow;
    const t = this.kick ? this.kick.t : this.replay!.t;
    // Your hound steps in; the strike waits for the server's answer.
    const r = Math.min(1, t / RUN);
    this.me.g.position.set(1.05 - r * 0.6, 0, SPOT_Z - 0.9 + r * 0.5);
    const k = play.v;
    if (this.kick && this.kick.struck == null && r >= 1 && k.result) this.kick.struck = this.kick.t;
    const struck = this.kick ? this.kick.struck : RUN;
    this.me.legs[1].rotation.x = struck == null ? -Math.sin(r * Math.PI * 0.5) * 1.1 : 0.4;
    if (struck == null || !k.result) {
      this.place(camera, w, h);
      return;
    }
    const fly = 0.95 - (k.power / 100) * 0.45;
    const s = Math.max(0, (t - struck) / fly);
    const b = this.ballAt(k, s);
    this.ball.position.set(b.x, b.y, b.z);
    this.ball.rotation.x += dt * slow * 18;
    this.ball.rotation.y -= dt * slow * k.curve * 14;
    const kp = this.keeperAt(k, (t - struck - 0.05) / Math.min(0.5, fly * 0.75));
    this.keeper.g.position.set(kp.x, kp.y, 0.35);
    this.keeper.g.rotation.set(0, Math.PI, kp.roll);
    if (k.result === 'held' && s > 1) this.ball.position.set(kp.x, 0.95, 0.05);
    if (s > 1 && this.kick && !this.kick.landed) {
      this.kick.landed = true;
      if (k.result === 'goal') {
        this.ripple = { t: 0, x: k.tx, y: k.ty * 0.85 };
        this.cheer = 2.2;
      }
      this.emit({ type: 'landed', id: this.kick.id });
    }
    if (s > 1 && this.replay && k.result === 'goal' && !this.ripple) this.ripple = { t: 0, x: k.tx, y: k.ty * 0.85 };
    // The camera: behind your hound, easing along with the ball; a replay watches from beside the goal.
    if (this.replay) {
      this.camPos.set(8.5, 2.6, 2.2);
      this.camLook.set(-1, 1.1, -3.5);
    } else {
      this.camPos.set(-0.5, 2.2, SPOT_Z - 5.4 + Math.min(1, s) * 0.7);
      this.camLook.set(b.x * 0.15, 1.25, 0);
    }
    this.place(camera, w, h);
    if (s > 2.2) {
      if (this.kick) {
        const id = this.kick.id;
        this.lastKick = k;
        this.kick = null;
        this.setUp();
        this.emit({ type: 'over', id });
      } else if (this.replay) {
        this.replay = null;
        this.setUp();
        this.emit({ type: 'replayed' });
      }
    }
  }

  private place(camera: THREE.PerspectiveCamera, w: number, h: number) {
    // Wide enough across for the whole goal, on a tall field too.
    const aspect = w > 0 && h > 0 ? w / h : 1;
    const fov = Math.max(46, (2 * Math.atan(Math.tan((40 * Math.PI) / 360) / aspect) * 180) / Math.PI);
    if (Math.abs(camera.fov - fov) > 0.1 || Math.abs(camera.aspect - aspect) > 0.001) {
      camera.fov = fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    this.shadow.position.set(this.ball.position.x, 0.006, this.ball.position.z);
    this.shadow.scale.setScalar(Math.max(0.3, 1 - this.ball.position.y * 0.25));
  }

  dispose() {
    disposeTree(this.root);
  }
}
