import * as THREE from 'three';
import { DUNKER, SKIN } from './golfer3d';

// A crowd of people for a stand (Steve, Dec 2026, after the craps table's
// people: the gym's egg-shaped fans looked "weird"). The same person as
// golfer3d.ts's figure (DUNKER's proportions: a shirt with short sleeves,
// trousers, shoes, hair), built low-poly for hundreds at once: two poses,
// sitting with hands on their knees and on their feet with their arms up,
// each a mesh a part (skin, shirt, trousers, shoes, hair) instanced over every
// seat with its own colours, so a whole stand is ten draws. Plain three.js,
// so only a world loaded behind HAS_3D may import it.
//
// A seat is where the person's hips go, on the step's top (y), facing yaw
// (0 faces +z). Nothing moves until a cheer: update() rewrites the matrices
// only while someone is up, and once as they sit back down.

export interface Seat {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

type Part = 'skin' | 'shirt' | 'pants' | 'shoe' | 'hair';
const PARTS: Part[] = ['skin', 'shirt', 'pants', 'shoe', 'hair'];
const COLOURED = ['skin', 'shirt', 'pants', 'hair'] as const;

const SHIRTS = ['#e5484d', '#ffd24a', '#7fe8ff', '#f2f1f8', '#8fe36b', '#b98cff', '#f08a24', '#6b4ad6', '#2f80d1', '#1d1d24', '#c9653a', '#3f8f6b'];
const PANTS = ['#2c3440', '#3b3226', '#1f2a44', '#4a4f57', '#5b4636', '#22252b', '#6a7b8c'];
const HAIR = ['#2b211b', '#5a3b22', '#151515', '#a8743a', '#d9c08a', '#8a8a8a'];
const TONES = [SKIN[1], SKIN[2], SKIN[3], SKIN[4], SKIN[5]];

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// ── A low-poly person, one unit tall, built from shapes laid between joints ──

type Bits = Record<Part, THREE.BufferGeometry[]>;
const up = new THREE.Vector3(0, 1, 0);

function limb(out: THREE.BufferGeometry[], a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) {
  const d = b.clone().sub(a);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, 5, 1, true);
  const q = new THREE.Quaternion().setFromUnitVectors(up, d.normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), q, new THREE.Vector3(1, 1, 1)));
  out.push(g);
}

function ball(out: THREE.BufferGeometry[], at: THREE.Vector3, r: number, sx = 1, sy = 1, sz = 1, w = 7, h = 5) {
  const g = new THREE.SphereGeometry(r, w, h);
  g.scale(sx, sy, sz);
  g.translate(at.x, at.y, at.z);
  out.push(g);
}

interface Joints {
  pelvis: THREE.Vector3;
  neck: THREE.Vector3;
  head: THREE.Vector3;
  sh: [THREE.Vector3, THREE.Vector3];
  el: [THREE.Vector3, THREE.Vector3];
  ha: [THREE.Vector3, THREE.Vector3];
  hip: [THREE.Vector3, THREE.Vector3];
  kn: [THREE.Vector3, THREE.Vector3];
  an: [THREE.Vector3, THREE.Vector3];
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const pair = (f: (s: number) => THREE.Vector3): [THREE.Vector3, THREE.Vector3] => [f(1), f(-1)];

// Sitting: the hips on the seat (y 0), thighs forward, shins down, hands on
// the knees.
const SIT: Joints = {
  pelvis: V(0, 0.06, 0),
  neck: V(0, 0.34, -0.02),
  head: V(0, 0.42, 0),
  sh: pair((s) => V(s * 0.11, 0.31, -0.02)),
  el: pair((s) => V(s * 0.14, 0.16, 0.04)),
  ha: pair((s) => V(s * 0.1, 0.1, 0.2)),
  hip: pair((s) => V(s * 0.075, 0.05, 0)),
  kn: pair((s) => V(s * 0.085, 0.07, DUNKER.thigh)),
  an: pair((s) => V(s * 0.085, 0.07 - DUNKER.shin + 0.01, DUNKER.thigh + 0.04)),
};

// On their feet on the seat, arms up.
const STAND: Joints = {
  pelvis: V(0, DUNKER.hip, 0),
  neck: V(0, DUNKER.hip + 0.3, 0),
  head: V(0, DUNKER.hip + 0.38, 0.01),
  sh: pair((s) => V(s * 0.11, DUNKER.hip + 0.27, 0)),
  el: pair((s) => V(s * 0.17, DUNKER.hip + 0.41, 0.03)),
  ha: pair((s) => V(s * 0.2, DUNKER.hip + 0.57, 0.05)),
  hip: pair((s) => V(s * 0.075, DUNKER.hip - 0.01, 0)),
  kn: pair((s) => V(s * 0.08, DUNKER.ankle + DUNKER.shin, 0.02)),
  an: pair((s) => V(s * 0.08, DUNKER.ankle, 0)),
};

function personBits(j: Joints): Bits {
  const b: Bits = { skin: [], shirt: [], pants: [], shoe: [], hair: [] };
  // The torso, a little flattened front to back.
  const t = new THREE.CylinderGeometry(0.095, 0.082, j.neck.distanceTo(j.pelvis) + 0.03, 7, 1, true);
  t.scale(1, 1, 0.68);
  const q = new THREE.Quaternion().setFromUnitVectors(up, j.neck.clone().sub(j.pelvis).normalize());
  t.applyMatrix4(new THREE.Matrix4().compose(j.pelvis.clone().lerp(j.neck, 0.5), q, new THREE.Vector3(1, 1, 1)));
  b.shirt.push(t);
  ball(b.pants, j.pelvis, 0.09, 1, 0.6, 0.75, 6, 3);
  ball(b.skin, j.head, 0.065, 0.92, 1.05, 0.95, 7, 5);
  // Hair over the top and back of the head.
  const hair = new THREE.SphereGeometry(0.068, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  hair.rotateX(-0.25);
  hair.translate(j.head.x, j.head.y + 0.006, j.head.z - 0.004);
  b.hair.push(hair);
  limb(b.skin, j.neck, j.head, 0.03, 0.03);
  for (const i of [0, 1]) {
    // Short sleeves, then the forearm and hand.
    const mid = j.sh[i].clone().lerp(j.el[i], 0.55);
    limb(b.shirt, j.sh[i], mid, 0.036, 0.032);
    limb(b.skin, mid, j.el[i], 0.027, 0.025);
    limb(b.skin, j.el[i], j.ha[i], 0.024, 0.02);
    ball(b.skin, j.ha[i], 0.026, 1, 1, 1, 4, 3);
    ball(b.shirt, j.sh[i], 0.036, 1, 1, 1, 4, 3);
    // Trousers down to the ankle, a shoe pointing forward.
    limb(b.pants, j.hip[i], j.kn[i], 0.05, 0.04);
    ball(b.pants, j.kn[i], 0.04, 1, 1, 1, 4, 3);
    limb(b.pants, j.kn[i], j.an[i], 0.037, 0.03);
    const shoe = new THREE.BoxGeometry(0.055, 0.045, 0.12);
    shoe.translate(j.an[i].x, j.an[i].y - 0.02, j.an[i].z + 0.03);
    b.shoe.push(shoe);
  }
  return b;
}

// Shapes into one geometry: positions and normals, indexed.
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (const g of parts) {
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    const base = pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      nor.push(N.getX(i), N.getY(i), N.getZ(i));
    }
    const I = g.getIndex();
    if (I) for (let i = 0; i < I.count; i++) idx.push(base + I.getX(i));
    else for (let i = 0; i < P.count; i++) idx.push(base + i);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

// ── The crowd ──

export class Crowd {
  readonly group = new THREE.Group();
  private seats: Seat[];
  private h: number;
  private sit: Record<Part, THREE.InstancedMesh>;
  private stand: Record<Part, THREE.InstancedMesh>;
  private phase: number[];
  private colours: Record<Exclude<Part, 'shoe'>, Float32Array>;
  private upNow: boolean[];
  private dirty = true;
  private first = true;

  // height: a person's height in the world's units.
  constructor(seats: Seat[], height: number, seed = 0) {
    this.seats = seats;
    this.h = height;
    const n = seats.length;
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' });
    const shoe = new THREE.MeshLambertMaterial({ color: '#2a2420' });
    const build = (j: Joints) => {
      const bits = personBits(j);
      const out = {} as Record<Part, THREE.InstancedMesh>;
      for (const p of PARTS) {
        const m = new THREE.InstancedMesh(merge(bits[p]), p === 'shoe' ? shoe : mat, n);
        m.frustumCulled = false;
        if (p !== 'shoe') m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        this.group.add(m);
        out[p] = m;
      }
      return out;
    };
    this.sit = build(SIT);
    this.stand = build(STAND);
    const c = new THREE.Color();
    this.colours = { skin: new Float32Array(n * 3), shirt: new Float32Array(n * 3), pants: new Float32Array(n * 3), hair: new Float32Array(n * 3) };
    for (let i = 0; i < n; i++) {
      const r = (k: number) => hash(i * 7.31 + k * 13.7 + seed * 101);
      const pick: Record<Exclude<Part, 'shoe'>, string> = {
        skin: TONES[Math.floor(r(1) * TONES.length)],
        shirt: SHIRTS[Math.floor(r(2) * SHIRTS.length)],
        pants: PANTS[Math.floor(r(3) * PANTS.length)],
        hair: HAIR[Math.floor(r(4) * HAIR.length)],
      };
      for (const p of COLOURED) c.set(pick[p]).toArray(this.colours[p], i * 3);
    }
    this.phase = seats.map((_, i) => hash(i * 3.7 + seed) * 6.28);
    this.upNow = seats.map(() => false);
    this.update(0, null);
  }

  // isUp: who's on their feet this frame (null: everyone sitting). Each pose
  // draws only its own people, packed at the front (its count), so nobody is
  // drawn twice; the colours move with them.
  update(t: number, isUp: ((i: number) => boolean) | null) {
    if (!isUp && !this.dirty && !this.first) return;
    this.dirty = !!isUp;
    const s = this.h;
    let ns = 0;
    let nu = 0;
    let moved = this.first;
    for (let i = 0; i < this.seats.length; i++) {
      const on = isUp ? isUp(i) : false;
      if (on !== this.upNow[i]) moved = true;
      this.upNow[i] = on;
    }
    for (let i = 0; i < this.seats.length; i++) {
      const st = this.seats[i];
      const on = this.upNow[i];
      // Sitting people only need writing when someone changed pose.
      if (!on && !moved) {
        ns++;
        continue;
      }
      const set = on ? this.stand : this.sit;
      const slot = on ? nu++ : ns++;
      const y = st.y + (on ? Math.abs(Math.sin(t * 11 + this.phase[i])) * 0.12 * s : 0);
      const cs = Math.cos(st.yaw) * s;
      const sn = Math.sin(st.yaw) * s;
      const o = slot * 16;
      for (const p of PARTS) {
        const a = set[p].instanceMatrix.array as Float32Array;
        a[o] = cs; a[o + 1] = 0; a[o + 2] = -sn; a[o + 3] = 0;
        a[o + 4] = 0; a[o + 5] = s; a[o + 6] = 0; a[o + 7] = 0;
        a[o + 8] = sn; a[o + 9] = 0; a[o + 10] = cs; a[o + 11] = 0;
        a[o + 12] = st.x; a[o + 13] = y; a[o + 14] = st.z; a[o + 15] = 1;
      }
      if (moved)
        for (const p of COLOURED) {
          const col = set[p].instanceColor!.array as Float32Array;
          col[slot * 3] = this.colours[p][i * 3];
          col[slot * 3 + 1] = this.colours[p][i * 3 + 1];
          col[slot * 3 + 2] = this.colours[p][i * 3 + 2];
        }
    }
    this.first = false;
    for (const [set, count] of [[this.sit, ns], [this.stand, nu]] as const)
      for (const p of PARTS) {
        set[p].count = count;
        set[p].instanceMatrix.needsUpdate = true;
        if (moved && set[p].instanceColor) set[p].instanceColor!.needsUpdate = true;
      }
  }
}
