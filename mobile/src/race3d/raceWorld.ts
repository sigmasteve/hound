import * as THREE from 'three';
import { makeHound3D, animateHound, disposeTree, ledTexture, type Hound3D } from '../three/hound3d';
import { drawSign } from '../components/lanes/ledBoard';
import { groundTint, leafTint, barkTint, tintTex } from '../three/texKit';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { LEAD_S, TRAIL_W, laneOffsets, markerLabel, markerStep, scaleFor, trailAt, trailDir, trailPoint } from './raceTrail';

// A Most steps race in 3D (MR2-MR6 on the design canvas; Steve, Dec 2026):
// the trail winds through the trees, your hound with an orange ring and the
// camera behind it, the person you chase in red with their trail of paw
// dots, the leader in gold. Plain three.js behind Race3D.tsx's lazy require
// (HAS_3D). The screen hands it the runners and reads back where each named
// one is on screen for its tags (labels()).
//
// Cameras: 'me' (behind you; leading, it stands ahead and looks back at who's
// chasing), 'leader' (behind the leader) and 'field' (high over the whole
// field). Leader and Field pan out and come back to you by themselves after
// HOLD_S (Steve: "camera pans to show the field or leader and then comes
// back").

const HOUND_SCALE = 0.62;

export type RaceCam = 'me' | 'leader' | 'field';

export interface WorldRunner {
  id: string;
  from: number;
  to: number;
  look: HoundLook;
  me?: boolean;
  target?: boolean;
  chaser?: boolean;
  // A full hound and a tag; the rest are small tokens.
  named: boolean;
}

export interface RaceLabel {
  id: string;
  x: number;
  y: number;
  // Distance to the camera, for which tag wins when two overlap.
  d: number;
}

const HOLD_S = 3.6;
const PAN_S = 1.3;
const SKY = '#a9cdef';
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

interface Placed {
  r: WorldRunner;
  lat: number;
  hound?: Hound3D;
  token?: number;
  s: number;
}

export class RaceWorld {
  readonly root = new THREE.Group();
  readonly sky = SKY;
  private runners: Placed[] = [];
  private runnerGroup = new THREE.Group();
  private decor = new THREE.Group();
  private scale = 1;
  private k = 1;
  private playing = false;
  private playT = 0;
  private playDur = 2.6;
  private t = 0;
  private cam: RaceCam = 'me';
  private camHold = 0;
  private from = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  private cur = { pos: new THREE.Vector3(0, 6, 12), look: new THREE.Vector3(0, 0, -10) };
  private pan = 1;
  private tokenBody?: THREE.InstancedMesh;
  private tokenHead?: THREE.InstancedMesh;
  private scent?: THREE.InstancedMesh;
  private rings: { mesh: THREE.Mesh; id: string }[] = [];
  private finishArch?: THREE.Group;
  private placed = new Map<string, Placed>();
  private camera?: THREE.PerspectiveCamera;
  private size = { w: 1, h: 1 };
  private still = false;
  // The runners drawn bigger while the camera is out over the whole field,
  // so a hound 200 m off still reads as one.
  private grow = 1;
  onCam?: (c: RaceCam) => void;

  constructor() {
    this.root.add(this.decor, this.runnerGroup);
    this.buildScenery();
  }

  // Reduce Motion: no running legs, no camera pans (it cuts).
  setStill(still: boolean) {
    this.still = still;
  }

  private buildScenery() {
    const hemi = new THREE.HemisphereLight('#e4f1ff', '#4d6b3a', 1.05);
    const sun = new THREE.DirectionalLight('#fff3e0', 1.9);
    sun.position.set(-40, 60, 30);
    this.decor.add(hemi, sun);

    const gt = groundTint();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshStandardMaterial({ color: '#5e9a52', map: tintTex(gt.map, 900 / gt.m, 900 / gt.m), roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.9, -LEAD_S / 2);
    this.decor.add(ground);

    // The trail: a dirt edge, the track, and its lane lines, as ribbons.
    const len = LEAD_S + 70;
    this.decor.add(this.ribbon(-20, len, TRAIL_W + 1.3, new THREE.MeshStandardMaterial({ color: '#7d5e3f', roughness: 1 }), 0.01));
    this.decor.add(this.ribbon(-20, len, TRAIL_W, new THREE.MeshStandardMaterial({ color: '#b8613e', roughness: 0.95 }), 0.03));
    const line = new THREE.MeshBasicMaterial({ color: '#f3e6dc' });
    for (const lat of [-TRAIL_W / 2, -TRAIL_W / 6, TRAIL_W / 6, TRAIL_W / 2]) this.decor.add(this.ribbon(-20, len, 0.1, line, 0.05, lat));

    // Trees, instanced: trunks and two tiers of leaves.
    const N = 220;
    const lt = leafTint();
    const bt = barkTint();
    const trunk = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.2, 0.28, 1.6, 7),
      new THREE.MeshStandardMaterial({ color: '#6b4a2f', map: tintTex(bt.map, 1, 1) }),
      N,
    );
    const leaves = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1.5, 3.4, 9),
      new THREE.MeshStandardMaterial({ color: '#4f8a46', map: tintTex(lt.map, 1, 1), roughness: 0.9 }),
      N,
    );
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    let seed = 17;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < N; i++) {
      const s = -20 + rnd() * len;
      const side = rnd() < 0.5 ? -1 : 1;
      const p = trailPoint(s, side * (TRAIL_W / 2 + 4 + rnd() * 24));
      const sc = 0.8 + rnd() * 1.1;
      m.compose(new THREE.Vector3(p.x, -0.9 + 0.8 * sc, p.z), q, new THREE.Vector3(sc, sc, sc));
      trunk.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(p.x, -0.9 + 2.9 * sc, p.z), q, new THREE.Vector3(sc, sc, sc));
      leaves.setMatrixAt(i, m);
      leaves.setColorAt(i, col.setHSL(0.27 + rnd() * 0.06, 0.45, 0.33 + rnd() * 0.12));
    }
    this.decor.add(trunk, leaves);
  }

  // A strip along the trail from s0 for len, width w, lat across.
  private ribbon(s0: number, len: number, w: number, mat: THREE.Material, y: number, lat = 0): THREE.Mesh {
    const segs = Math.ceil(len / 1.5);
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const s = s0 + (i / segs) * len;
      for (const side of [-1, 1]) {
        const p = trailPoint(s, lat + (side * w) / 2);
        pos.push(p.x, p.y + y, p.z);
      }
      if (i < segs) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  }

  // The field: places everyone, builds the named hounds and the tokens.
  // leaderTotal sets the scale (the leader LEAD_S along); finish draws the
  // finish arch just past the winner.
  setRunners(rs: WorldRunner[], opts: { finish?: boolean } = {}) {
    disposeTree(this.runnerGroup);
    this.root.remove(this.runnerGroup);
    this.runnerGroup = new THREE.Group();
    this.root.add(this.runnerGroup);
    this.rings = [];
    this.placed.clear();
    const lead = Math.max(1000, ...rs.map((r) => r.to));
    this.scale = scaleFor(lead);
    const lats = laneOffsets(rs.map((r) => r.to * this.scale));
    this.runners = rs.map((r, i) => ({ r, lat: lats[i], s: r.from * this.scale }));

    // Markers: real totals along the side.
    const step = markerStep(lead);
    for (let v = step; v <= lead * 1.05; v += step) {
      const s = v * this.scale;
      const px = drawSign(markerLabel(v), '#161826', '#ffffff', true);
      const tex = ledTexture({ ...px, smooth: true });
      const h = 0.9;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry((px.w / px.h) * h, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      const p = trailPoint(s, TRAIL_W / 2 + 1.3);
      const d = trailDir(s);
      sign.position.set(p.x, p.y + 1.5, p.z);
      sign.lookAt(p.x - d.x * 10, p.y + 1.5, p.z - d.z * 10);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6), new THREE.MeshStandardMaterial({ color: '#cfcfcf' }));
      post.position.set(p.x, p.y + 0.5, p.z);
      // A line across the track at the marker.
      const line = this.ribbon(s - 0.06, 0.12, TRAIL_W, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6 }), 0.06);
      this.runnerGroup.add(sign, post, line);
    }

    if (opts.finish) {
      const s = LEAD_S + 4;
      const g = new THREE.Group();
      const px = drawSign('FINISH', '#161826', '#ffffff', true);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(TRAIL_W + 1.4, (TRAIL_W + 1.4) * (px.h / px.w)), new THREE.MeshBasicMaterial({ map: ledTexture({ ...px, smooth: true }), side: THREE.DoubleSide }));
      banner.position.y = 3.4;
      g.add(banner);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4, 8), new THREE.MeshStandardMaterial({ color: '#e5e5e5' }));
        post.position.set((side * (TRAIL_W + 1.4)) / 2, 2, 0);
        g.add(post);
      }
      const p = trailAt(s);
      const d = trailDir(s);
      g.position.set(p.x, p.y, p.z);
      g.lookAt(p.x - d.x, p.y, p.z - d.z);
      this.finishArch = g;
      this.runnerGroup.add(g);
    }

    // Named runners: full hounds in their Kennel looks.
    for (const pl of this.runners) {
      if (!pl.r.named) continue;
      const h = makeHound3D(pl.r.look, { shirt: null });
      h.g.scale.setScalar(HOUND_SCALE);
      pl.hound = h;
      this.runnerGroup.add(h.g);
      const ringCol = pl.r.me ? '#ff8a3d' : pl.r.target ? '#e5484d' : null;
      if (ringCol) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.75, 0.95, 32),
          new THREE.MeshBasicMaterial({ color: ringCol, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
        );
        ring.rotation.x = -Math.PI / 2;
        this.rings.push({ mesh: ring, id: pl.r.id });
        this.runnerGroup.add(ring);
      }
    }
    // The leader's gold ring.
    const leader = this.runners.reduce<Placed | null>((a, b) => (!a || b.r.to > a.r.to ? b : a), null);
    if (leader && !leader.r.me) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.7, 0.88, 32),
        new THREE.MeshBasicMaterial({ color: '#f5c542', transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      this.rings.push({ mesh: ring, id: leader.r.id });
      this.runnerGroup.add(ring);
    }

    // Everyone else: one body and one head each, instanced, in their coat.
    const rest = this.runners.filter((p) => !p.r.named);
    if (rest.length) {
      this.tokenBody = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 8), new THREE.MeshStandardMaterial({ roughness: 0.85 }), rest.length);
      this.tokenHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.85 }), rest.length);
      const c = new THREE.Color();
      rest.forEach((pl, i) => {
        pl.token = i;
        this.tokenBody!.setColorAt(i, c.set(pl.r.look.coat));
        this.tokenHead!.setColorAt(i, c.set(pl.r.look.coat));
      });
      this.runnerGroup.add(this.tokenBody, this.tokenHead);
    } else {
      this.tokenBody = this.tokenHead = undefined;
    }

    // The chase: paw dots from you to whom you chase.
    const me = this.runners.find((p) => p.r.me);
    const tg = this.runners.find((p) => p.r.target);
    this.scent = undefined;
    if (me && tg) {
      const dots = new THREE.InstancedMesh(
        new THREE.CircleGeometry(0.17, 10),
        new THREE.MeshBasicMaterial({ color: '#ff5252', transparent: true, opacity: 0.85, depthWrite: false }),
        14,
      );
      this.scent = dots;
      this.runnerGroup.add(dots);
    }
    for (const pl of this.runners) this.placed.set(pl.r.id, pl);
    this.k = 1;
    this.place();
  }

  // Run everyone from `from` to `to` (the day so far, or yesterday).
  play(seconds = 2.6) {
    this.playDur = seconds;
    this.playT = 0;
    this.playing = true;
    this.k = 0;
    this.place();
  }

  get playingNow(): boolean {
    return this.playing;
  }

  // 0..1 through the play.
  get progress(): number {
    return this.k;
  }

  setCam(c: RaceCam) {
    this.from.pos.copy(this.cur.pos);
    this.from.look.copy(this.cur.look);
    this.cam = c;
    this.pan = this.still ? 1 : 0;
    this.camHold = c === 'me' ? 0 : HOLD_S;
    this.onCam?.(c);
  }

  private sOf(pl: Placed): number {
    return (pl.r.from + (pl.r.to - pl.r.from) * ease(this.k)) * this.scale;
  }

  private place() {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    for (const pl of this.runners) {
      pl.s = this.sOf(pl);
      const p = trailPoint(pl.s, pl.lat);
      const d = trailDir(pl.s);
      const yaw = Math.atan2(d.x, d.z);
      if (pl.hound) {
        pl.hound.g.position.set(p.x, p.y, p.z);
        pl.hound.g.scale.setScalar(HOUND_SCALE * this.grow);
        pl.hound.g.rotation.y = yaw;
      } else if (pl.token != null && this.tokenBody && this.tokenHead) {
        q.setFromAxisAngle(up, yaw);
        const bodyQ = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
        const g = this.grow;
        const big = new THREE.Vector3(g, g, g);
        m.compose(new THREE.Vector3(p.x, p.y + 0.5 * g, p.z), bodyQ, big);
        this.tokenBody.setMatrixAt(pl.token, m);
        m.compose(new THREE.Vector3(p.x + d.x * 0.45 * g, p.y + 0.78 * g, p.z + d.z * 0.45 * g), q, big);
        this.tokenHead.setMatrixAt(pl.token, m);
      }
    }
    if (this.tokenBody && this.tokenHead) {
      this.tokenBody.instanceMatrix.needsUpdate = true;
      this.tokenHead.instanceMatrix.needsUpdate = true;
    }
    for (const r of this.rings) {
      const pl = this.placed.get(r.id) ?? this.runners.find((x) => x.r.id === r.id);
      if (!pl) continue;
      const p = trailPoint(pl.s, pl.lat);
      r.mesh.position.set(p.x, p.y + 0.07, p.z);
    }
    const me = this.runners.find((p) => p.r.me);
    const tg = this.runners.find((p) => p.r.target);
    if (this.scent && me && tg) {
      const n = 14;
      const a = Math.min(me.s, tg.s);
      const b = Math.max(me.s, tg.s);
      for (let i = 0; i < n; i++) {
        const s = a + ((i + 1) / (n + 1)) * (b - a);
        const lat = me.lat + (tg.lat - me.lat) * ((s - me.s) / (tg.s - me.s || 1)) + Math.sin(i * 1.7) * 0.15;
        const p = trailPoint(s, lat);
        m.compose(new THREE.Vector3(p.x, p.y + 0.08, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), one);
        this.scent.setMatrixAt(i, m);
      }
      this.scent.instanceMatrix.needsUpdate = true;
    }
  }

  // From the last runner to the first, along the trail.
  private span(): number {
    if (!this.runners.length) return 30;
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of this.runners) {
      lo = Math.min(lo, p.s);
      hi = Math.max(hi, p.s);
    }
    return Math.max(30, hi - lo);
  }

  // Where the camera wants to be for a mode.
  private shot(c: RaceCam): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const me = this.runners.find((p) => p.r.me);
    const sorted = [...this.runners].sort((a, b) => b.s - a.s);
    const lead = sorted[0];
    const at = (s: number, lat: number, y: number) => {
      const p = trailPoint(s, lat);
      return new THREE.Vector3(p.x, p.y + y, p.z);
    };
    if (c === 'field' && sorted.length) {
      const back = sorted[sorted.length - 1].s;
      const mid = (back + lead.s) / 2;
      const span = this.span();
      return { pos: at(back - span * 0.32, 0, 8 + span * 0.62), look: at(mid + span * 0.06, 0, 0) };
    }
    const focus = c === 'leader' || !me ? lead : me;
    if (!focus) return { pos: new THREE.Vector3(0, 6, 12), look: new THREE.Vector3(0, 0, -10) };
    // Leading: stand ahead and look back at who's chasing.
    if (focus === lead && c === 'me' && sorted.length > 1) {
      return { pos: at(focus.s + 9, focus.lat * 0.5, 4.6), look: at(focus.s - 14, 0, 0.4) };
    }
    return { pos: at(focus.s - 9, focus.lat * 0.5, 4.6), look: at(focus.s + 14, 0, 0.4) };
  }

  step(dt: number, camera: THREE.PerspectiveCamera, w: number, h: number) {
    this.camera = camera;
    this.size = { w, h };
    this.t += dt;
    if (this.playing) {
      this.playT += dt;
      this.k = Math.min(1, this.playT / this.playDur);
      if (this.k >= 1) this.playing = false;
      this.place();
    }
    // Legs: running while they move, an easy trot after.
    for (const pl of this.runners) if (pl.hound) animateHound(pl.hound, this.t + pl.lat, this.still ? 0 : this.playing ? 1 : 0.55);
    // Out over the field, everyone grows with the span; back to life size with you.
    const span = this.span();
    const growTo = this.cam === 'field' ? Math.max(1, Math.min(6, span / 35)) : 1;
    if (Math.abs(growTo - this.grow) > 0.002) {
      this.grow = this.still ? growTo : this.grow + (growTo - this.grow) * Math.min(1, dt * 3);
      if (!this.playing) this.place();
    }
    for (const r of this.rings) r.mesh.scale.setScalar(this.grow * (this.still ? 1 : 1 + Math.sin(this.t * 3) * 0.06));

    if (this.camHold > 0) {
      this.camHold -= dt;
      if (this.camHold <= 0) this.setCam('me');
    }
    const want = this.shot(this.cam);
    if (this.pan < 1) {
      this.pan = Math.min(1, this.pan + dt / PAN_S);
      const e = ease(this.pan);
      this.cur.pos.lerpVectors(this.from.pos, want.pos, e);
      this.cur.look.lerpVectors(this.from.look, want.look, e);
    } else {
      // Follow as the runners move.
      this.cur.pos.lerp(want.pos, Math.min(1, dt * 6));
      this.cur.look.lerp(want.look, Math.min(1, dt * 6));
    }
    // The haze starts past what the camera is looking at, wherever it is.
    const fog = (this.root.parent as THREE.Scene | null)?.fog;
    if (fog instanceof THREE.Fog) {
      const dist = this.cur.pos.distanceTo(this.cur.look);
      fog.near = dist + 50;
      fog.far = dist + 260;
    }
    camera.position.copy(this.cur.pos);
    camera.lookAt(this.cur.look);
    camera.fov = 50;
    camera.far = 600;
    if (w > 0 && h > 0) camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // Snap the camera to you (the first frame, so it doesn't fly in).
  snap() {
    const s = this.shot(this.cam);
    this.cur.pos.copy(s.pos);
    this.cur.look.copy(s.look);
    this.pan = 1;
  }

  // Where each named runner's head is on screen.
  labels(): RaceLabel[] {
    const cam = this.camera;
    if (!cam) return [];
    const out: RaceLabel[] = [];
    const v = new THREE.Vector3();
    for (const pl of this.runners) {
      if (!pl.r.named) continue;
      const p = trailPoint(pl.s, pl.lat);
      v.set(p.x, p.y + 1.55, p.z);
      const d = v.distanceTo(cam.position);
      v.project(cam);
      if (v.z > 1 || v.z < -1) continue;
      const x = ((v.x + 1) / 2) * this.size.w;
      const y = ((1 - v.y) / 2) * this.size.h;
      if (x < -20 || x > this.size.w + 20 || y < -10 || y > this.size.h + 10) continue;
      out.push({ id: pl.r.id, x, y, d });
    }
    return out;
  }

  dispose() {
    disposeTree(this.root);
  }
}
