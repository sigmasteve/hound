import * as THREE from 'three';
import { board as boardLook, rocket as rocketLook, trail as trailTheme, type HoundLook, type TrailLooks } from './trailLooks';

// Fetch Trail's world (0325; the mock-up claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9):
// your hound runs a trail in three lanes, seen from behind. Plain three.js,
// driven a frame at a time by FetchTrail3D (React Three Fiber), loaded only
// behind HAS_3D. The world moves toward the hound: logs to jump, bushes to
// go round, treats to grab, a stick every 200 m. The gear (a hoverboard, a
// rocket, spring paws, a treat magnet) is the screen's to hand out; it only
// says what happened through onEvent.

import type { GearKey } from './gear';

export type { GearKey };
export type TrailEvent =
  | { type: 'meters'; m: number }
  | { type: 'treat'; n: number }
  | { type: 'crash'; kind: 'log' | 'bush' }
  | { type: 'boardLost' }
  | { type: 'gearDone'; key: GearKey };

const LANE = 1.45;
const SPAWN_Z = 48;
const TREES = 34;

type Item = { obj: THREE.Object3D; kind: 'log' | 'bush' | 'treat' | 'stick'; lanes: number[]; z: number; y: number };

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
  private lane = 0;
  private x = 0;
  private y = 0;
  private vy = 0;
  private speed = 0;
  private dist = 0;
  private nextRow = 22;
  private nextStick = 200;
  private boardT = 0;
  private rocketT = 0;
  private magnetT = 0;
  private spring = false;
  private safeT = 0;
  private items: Item[] = [];
  private lastMeters = -1;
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
  private dirtTex!: THREE.CanvasTexture;
  private logGeo = new THREE.CylinderGeometry(0.28, 0.28, 1, 12);
  private logMat = std('#8a5a32');
  private bushMat = std('#2f7a36');
  private treatMat = std('#fffaf0', 0.4);
  private looks: TrailLooks;

  constructor(look: HoundLook, looks: TrailLooks, private preview = false) {
    this.looks = looks;
    this.buildGround();
    this.buildHound(look);
    this.buildGear();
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
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 200), std('#7fbf5a'));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.z = 60;
    this.ground.receiveShadow = true;
    this.root.add(this.ground);
    const dirt = new THREE.DataTexture(this.dirtData(), 64, 128, THREE.RGBAFormat);
    dirt.needsUpdate = true;
    this.dirtTex = dirt as unknown as THREE.CanvasTexture;
    this.dirtTex.wrapS = this.dirtTex.wrapT = THREE.RepeatWrapping;
    this.dirtTex.repeat.set(1, 12);
    this.path = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 200), new THREE.MeshStandardMaterial({ map: this.dirtTex, roughness: 0.95 }));
    this.path.rotation.x = -Math.PI / 2;
    this.path.position.set(0, 0.01, 60);
    this.path.receiveShadow = true;
    this.root.add(this.path);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.12, 200), std('#5d8f3e'));
      e.position.set(s * 2.4, 0.06, 60);
      this.edges.push(e);
      this.root.add(e);
    }
    for (let k = 0; k < 6; k++) {
      const c = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(1.6 - j * 0.3, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
        p.position.set(j * 1.5, (j % 2) * 0.4, 0);
        c.add(p);
      }
      c.position.set(-30 + k * 12, 16 + (k % 2) * 3, 80);
      this.root.add(c);
    }
  }

  // Grey speckles over white: tinted by the path's colour, so one texture
  // serves every trail theme. A phone's 3D can't draw a canvas, so pixels.
  private dirtData() {
    const d = new Uint8Array(64 * 128 * 4);
    for (let i = 0; i < 64 * 128; i++) {
      const x = i % 64;
      const track = x === 20 || x === 21 || x === 42 || x === 43;
      const r = Math.random();
      const v = track ? 200 : r < 0.12 ? 215 : r > 0.9 ? 255 : 238;
      d.set([v, v, v, 255], i * 4);
    }
    return d;
  }

  private buildHound(look: HoundLook) {
    const fur = std(look.coat, 0.85);
    const dark = std(look.dark, 0.9);
    const light = std(look.light, 0.85);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.9, 6, 14), fur);
    body.rotation.x = Math.PI / 2;
    body.position.set(0, 0.95, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 18, 14), fur);
    head.position.set(0, 1.45, 0.78);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), light);
    snout.scale.set(1, 0.8, 1.3);
    snout.position.set(0, 1.35, 1.08);
    this.rig.add(body, head, snout);
    const earGeo = look.ears === 'perky' ? new THREE.ConeGeometry(0.14, 0.42, 8) : new THREE.BoxGeometry(0.14, look.ears === 'short' ? 0.26 : 0.5, 0.28);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(earGeo, dark);
      if (look.ears === 'perky') e.position.set(s * 0.22, 1.82, 0.72);
      else {
        e.position.set(s * 0.38, 1.4, 0.72);
        e.rotation.z = -s * 0.25;
      }
      this.rig.add(e);
    }
    if (look.neck) {
      const neckMat = std(look.neck, 0.6);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, look.neckKind === 'bandana' ? 0.09 : 0.05, 8, 20), neckMat);
      ring.position.set(0, 1.22, 0.62);
      ring.rotation.x = 0.4;
      this.rig.add(ring);
      if (look.neckKind === 'bandana') {
        const knot = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), neckMat);
        knot.position.set(0, 1.05, 0.5);
        knot.rotation.x = Math.PI;
        this.rig.add(knot);
      }
    }
    for (const [x, z] of [[-0.24, 0.5], [0.24, 0.5], [-0.24, -0.45], [0.24, -0.45]]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.85, z);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.8, 8), fur);
      leg.position.y = -0.4;
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), light);
      paw.position.y = -0.8;
      pivot.add(leg, paw);
      this.legs.push(pivot);
      this.rig.add(pivot);
    }
    this.tail.position.set(0, 1.15, -0.85);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.6, 8), fur);
    t.position.y = 0.3;
    this.tail.add(t);
    this.tail.rotation.x = -0.7;
    this.rig.add(this.tail);
    this.hound.add(this.rig);
    this.root.add(this.hound);
  }

  private buildGear() {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 2.1), std('#6a4fd3', 0.4));
    this.board.add(deck);
    for (const x of [-0.5, 0.5]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 2.1), glow('#7fe8ff'));
      e.position.x = x;
      this.board.add(e);
    }
    this.hound.add(this.board);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.9, 12), std('#e5484d', 0.4));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.35, 12), std('#f2f1f8', 0.4));
    nose.position.y = 0.62;
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.7, 10), new THREE.MeshBasicMaterial({ color: '#ffb347' }));
    this.flame.rotation.x = Math.PI;
    this.flame.position.y = -0.8;
    this.rocket.add(tube, nose, this.flame);
    this.rocket.position.set(0, 1.4, -0.3);
    this.rocket.rotation.x = -0.5;
    this.rig.add(this.rocket);
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffd24a', wireframe: true, transparent: true, opacity: 0.35 }));
    this.bubble.position.y = 1;
    this.hound.add(this.bubble);
    for (const x of [-0.24, 0.24]) {
      const s = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 6, 12), glow('#7fd6b0'));
      s.position.set(x, 0.06, 0.5);
      s.rotation.x = Math.PI / 2;
      this.springs.push(s);
      this.rig.add(s);
    }
    // The extras: a squirrel buddy, sparkles, paw-print dust.
    const sq = std('#a0522d');
    const sb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), sq);
    sb.scale.set(1, 1.2, 1);
    sb.position.y = 0.25;
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), sq);
    sh.position.set(0, 0.55, 0.08);
    const st = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), std('#c27a4a'));
    st.scale.set(0.7, 1.6, 0.7);
    st.position.set(0, 0.45, -0.25);
    this.buddy.add(sb, sh, st);
    this.buddy.position.set(1.3, 0, 0.6);
    this.hound.add(this.buddy);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd24a' }));
      this.sparkles.push(m);
      this.hound.add(m);
    }
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 10), new THREE.MeshBasicMaterial({ color: '#8a6a40' }));
      m.position.set(i % 2 ? 0.25 : -0.25, 0.03, -1.4 - i * 0.35);
      this.dust.push(m);
      this.hound.add(m);
    }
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
    this.sky = th.sky;
    (this.ground.material as THREE.MeshStandardMaterial).color.set(th.ground);
    (this.path.material as THREE.MeshStandardMaterial).color.set(th.path);
    for (const e of this.edges) (e.material as THREE.MeshStandardMaterial).color.set(th.edge);
    this.buildProps(th.prop);
  }

  private buildProps(kind: string) {
    for (const t of this.trees) this.props.remove(t);
    this.trees = [];
    for (let i = 0; i < TREES; i++) {
      const p = new THREE.Group();
      const side = i % 2 ? 1 : -1;
      if (kind === 'tree' || kind === 'snowtree') {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.4, 8), std('#7a5230'));
        trunk.position.y = 0.7;
        p.add(trunk);
        for (let j = 0; j < 3; j++) {
          const c = new THREE.Mesh(new THREE.ConeGeometry(1.3 - j * 0.3, 1.6, 10), std(kind === 'snowtree' && j === 2 ? '#ffffff' : i % 3 ? '#3f8a3a' : '#2f7a36'));
          c.position.y = 1.7 + j * 0.8;
          p.add(c);
        }
      } else if (kind === 'palm') {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 3.2, 8), std('#a0784a'));
        trunk.position.y = 1.6;
        trunk.rotation.z = side * 0.12;
        p.add(trunk);
        for (let j = 0; j < 5; j++) {
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 6), std('#3fa055'));
          leaf.scale.set(1.4, 0.15, 0.4);
          leaf.position.set(Math.cos(j * 1.25) * 0.7, 3.2, Math.sin(j * 1.25) * 0.7);
          leaf.rotation.y = -j * 1.25;
          p.add(leaf);
        }
      } else if (kind === 'building') {
        const h = 2.5 + (i % 4) * 1.4;
        const b = new THREE.Mesh(new THREE.BoxGeometry(2.2, h, 2.2), std(['#c9a27a', '#8fa3c0', '#d9d4c7', '#b9867a'][i % 4]));
        b.position.y = h / 2;
        p.add(b);
      } else {
        const pk = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 10), glow('#f08a24'));
        pk.scale.y = 0.75;
        pk.position.y = 0.34;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 6), std('#3a6a2a'));
        stem.position.y = 0.72;
        p.add(pk, stem);
      }
      p.position.set(side * (4 + ((i * 37) % 60) / 10), 0, i * 3.2);
      p.scale.setScalar(0.8 + ((i * 13) % 6) / 10);
      p.traverse((m) => {
        if ((m as THREE.Mesh).isMesh) m.castShadow = true;
      });
      this.trees.push(p);
      this.props.add(p);
    }
  }

  // ── A run ──

  start() {
    for (const it of this.items) this.root.remove(it.obj);
    this.items = [];
    Object.assign(this, { lane: 0, x: 0, y: 0, vy: 0, dist: 0, nextRow: 22, nextStick: 200, boardT: 0, rocketT: 0, magnetT: 0, spring: false, safeT: 0, lastMeters: -1 });
    this.running = true;
  }

  get meters() {
    return Math.floor(this.dist);
  }

  jump() {
    if (!this.running || this.rocketT > 0 || this.y > 0) return;
    if (this.spring) {
      this.spring = false;
      this.vy = 13;
      this.onEvent({ type: 'gearDone', key: 'jump' });
    } else this.vy = 7.5;
  }

  // dir and l are the screen's: +1 is right. The camera sits behind the
  // hound looking down +Z, so the world's +X is on the screen's left and
  // lanes are flipped here (Steve, Dec 2026: "Left goes right").
  shift(dir: number) {
    if (this.running) this.lane = Math.max(-1, Math.min(1, this.lane - dir));
  }

  setLane(l: number) {
    if (this.running) this.lane = Math.max(-1, Math.min(1, -l));
  }

  use(key: GearKey) {
    if (!this.running) return false;
    if (key === 'board') {
      if (this.boardT > 0) return false;
      this.boardT = 12;
    } else if (key === 'rocket') {
      if (this.rocketT > 0) return false;
      this.rocketT = 5;
      this.nextRow = 0;
    } else if (key === 'jump') {
      if (this.spring) return false;
      this.spring = true;
    } else {
      if (this.magnetT > 0) return false;
      this.magnetT = 9;
    }
    return true;
  }

  active(): Record<GearKey, boolean> {
    return { board: this.boardT > 0, rocket: this.rocketT > 0, jump: this.spring, magnet: this.magnetT > 0 };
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
    this.items = this.items.filter((x) => x !== it);
  }

  private treatObj() {
    const b = new THREE.Group();
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8), this.treatMat);
    s.rotation.z = Math.PI / 2;
    b.add(s);
    for (const x of [-0.27, 0.27])
      for (const y of [-0.07, 0.07]) {
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), this.treatMat);
        k.position.set(x, y, 0);
        b.add(k);
      }
    return b;
  }

  private addTreat(lane: number, z: number, y: number) {
    const b = this.treatObj();
    b.position.set(lane * LANE, y, z);
    this.root.add(b);
    this.items.push({ obj: b, kind: 'treat', lanes: [lane], z, y });
  }

  private spawnRow(z: number) {
    const lanes = [-1, 0, 1];
    if (this.rocketT > 0.6) {
      for (let k = 0; k < 5; k++) this.addTreat(lanes[(Math.floor(this.dist) + k) % 3], z + k * 1.4, 4.6);
      return;
    }
    if (Math.random() < 0.45) {
      const span = 1 + Math.floor(Math.random() * 3);
      const first = span === 3 ? -1 : lanes[Math.floor(Math.random() * (4 - span))];
      const obj = new THREE.Mesh(this.logGeo, this.logMat);
      obj.scale.y = span * LANE;
      obj.rotation.z = Math.PI / 2;
      obj.position.set((first + (span - 1) / 2) * LANE, 0.28, z);
      obj.castShadow = true;
      this.root.add(obj);
      const covers = lanes.filter((l) => l >= first && l < first + span);
      this.items.push({ obj, kind: 'log', lanes: covers, z, y: 0.28 });
      const free = lanes.filter((l) => !covers.includes(l));
      for (let k = 0; k < 3; k++) this.addTreat(free.length ? free[0] : covers[0], z - 1 + k * 1.1, free.length ? 0.6 : 1.1 + Math.sin((k / 2) * Math.PI) * 0.3);
    } else {
      const gap = lanes[Math.floor(Math.random() * 3)];
      let blocked = lanes.filter((l) => l !== gap && Math.random() < 0.8);
      if (!blocked.length) blocked = [gap === 1 ? 0 : gap + 1];
      for (const l of blocked) {
        const obj = new THREE.Group();
        for (let j = 0; j < 3; j++) {
          const s = new THREE.Mesh(new THREE.SphereGeometry(0.6 - j * 0.08, 12, 10), this.bushMat);
          s.position.set((j - 1) * 0.35, 0.55 + (j % 2) * 0.4, 0);
          s.castShadow = true;
          obj.add(s);
        }
        obj.position.set(l * LANE, 0, z);
        this.root.add(obj);
        this.items.push({ obj, kind: 'bush', lanes: [l], z, y: 0 });
      }
      for (let k = 0; k < 4; k++) this.addTreat(gap, z - 2 + k * 1.1, 0.6);
    }
  }

  private addStick(z: number) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.2, 8), this.logMat);
    s.rotation.z = Math.PI / 2.4;
    const lane = [-1, 0, 1][Math.floor(Math.random() * 3)];
    s.position.set(lane * LANE, 0.6, z);
    this.root.add(s);
    this.items.push({ obj: s, kind: 'stick', lanes: [lane], z, y: 0.6 });
  }

  // One frame: move the world, check what your hound meets, animate, and
  // put the camera behind it.
  step(dt: number, camera: THREE.Camera) {
    this.t += dt;
    const base = this.boardT > 0 ? 0.3 : 0;
    if (this.running && !this.preview) this.advance(dt, base);
    const run = this.running && !this.preview;
    const riding = this.boardT > 0 || this.rocketT > 0;
    const pace = run ? this.speed * 1.1 : 3;
    const ph = this.t * pace;
    this.legs.forEach((l, i) => {
      l.rotation.x = riding ? (i < 2 ? -0.3 : 0.3) : Math.sin(ph + (i < 2 ? 0 : Math.PI)) * (run ? 0.8 : 0.15) * (this.y > 0 ? 0.3 : 1);
    });
    this.tail.rotation.z = Math.sin(this.t * (run ? 14 : 8)) * 0.5;
    this.board.visible = this.boardT > 0 || this.preview;
    this.rocket.visible = this.rocketT > 0;
    this.flame.scale.set(1, 0.7 + Math.random() * 0.6, 1);
    this.bubble.visible = this.magnetT > 0;
    this.bubble.rotation.y += dt;
    for (const s of this.springs) s.visible = this.spring;
    const extra = this.looks.extra;
    this.buddy.visible = extra === 'extra_squirrel';
    this.buddy.position.y = Math.abs(Math.sin(this.t * (run ? 10 : 5))) * 0.25;
    this.sparkles.forEach((m, i) => {
      m.visible = extra === 'extra_sparkle';
      const a = this.t * 1.5 + i * 0.63;
      m.position.set(Math.cos(a) * 1.1, 1.2 + Math.sin(a * 2) * 0.4, Math.sin(a) * 1.1);
    });
    this.dust.forEach((m) => (m.visible = extra === 'extra_dust'));
    this.rig.position.y = (this.preview ? 0.32 : base) + (run && this.y === 0 && !riding ? Math.abs(Math.sin(ph)) * 0.08 : 0);
    this.hound.position.set(this.x, this.y, 0);
    this.hound.visible = this.safeT === 0 || Math.floor(this.t * 12) % 2 === 0;
    this.hound.rotation.z = (this.lane * LANE - this.x) * -0.12;
    this.hound.rotation.x = this.rocketT > 0 ? -0.15 : this.vy * -0.03;
    if (this.preview) {
      this.hound.rotation.y += dt * 0.5;
      this.board.position.y = 0.22;
      camera.position.set(0, 2.6, 6.2);
      camera.lookAt(0, 1.2, 0);
      return;
    }
    const ease = 1 - Math.pow(0.01, dt);
    this.camPos.lerp(new THREE.Vector3(this.x * 0.6, 2.7 + this.y * 0.6, -5.2), ease);
    this.camLook.lerp(new THREE.Vector3(this.x * 0.5, 1.1 + this.y * 0.5, 7), ease);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
  }

  private advance(dt: number, base: number) {
    const boardWas = this.boardT > 0;
    this.boardT = Math.max(0, this.boardT - dt);
    if (boardWas && this.boardT === 0) this.onEvent({ type: 'gearDone', key: 'board' });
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
    // Faster the further you go (Steve, Dec 2026): 9 to 17 m/s over the
    // first 480 m, then 1 m/s more every 300 m up to 22 (at about 2 km).
    // A rocket is half again, held under 25 so a run stays under the
    // server's cap (fetch_run_finish: 26 m a second).
    const pace = this.dist < 480 ? 9 + this.dist / 60 : Math.min(22, 17 + (this.dist - 480) / 300);
    this.speed = this.rocketT > 0 ? Math.min(25, pace * 1.5) : pace;
    const mv = this.speed * dt;
    this.dist += mv;
    this.dirtTex.offset.y -= mv / (200 / 12);
    for (const t of this.trees) {
      t.position.z -= mv;
      if (t.position.z < -8) t.position.z += TREES * 3.2;
    }
    this.nextRow -= mv;
    if (this.nextRow <= 0) {
      this.spawnRow(SPAWN_Z);
      // Rows close up to 8 m, but never under 0.45 s apart at this speed.
      this.nextRow = Math.max(8, 13 - this.dist / 120, this.speed * 0.45);
    }
    if (this.dist >= this.nextStick) {
      this.addStick(SPAWN_Z);
      this.nextStick += 200;
    }
    if (this.rocketT > 0) {
      this.y += (4 - this.y) * Math.min(1, dt * 4);
      this.vy = 0;
    } else {
      this.vy -= 26 * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y === 0) this.vy = 0;
    }
    this.x += (this.lane * LANE - this.x) * Math.min(1, dt * 12);
    const h = base + this.y;
    for (const it of this.items.slice()) {
      it.z -= mv;
      it.obj.position.z = it.z;
      const pickup = it.kind === 'treat' || it.kind === 'stick';
      if (pickup) {
        it.obj.rotation.y += dt * 3;
        if (this.magnetT > 0 && it.z < 9 && it.z > -1) {
          it.obj.position.x += (this.x - it.obj.position.x) * Math.min(1, dt * 8);
          it.obj.position.y += (h + 0.6 - it.obj.position.y) * Math.min(1, dt * 8);
        }
      }
      const near = Math.abs(it.z) < (it.kind === 'log' ? 0.45 : 0.6);
      const inLane = pickup && this.magnetT > 0 ? Math.abs(it.obj.position.x - this.x) < 0.6 : it.lanes.includes(this.lane) && Math.abs(this.x - this.lane * LANE) < 0.8;
      if (near && inLane) {
        if (pickup && Math.abs(it.obj.position.y - (h + 0.6)) < (it.kind === 'stick' ? 1.2 : 0.9)) {
          this.take(it);
          this.onEvent({ type: 'treat', n: it.kind === 'stick' ? 5 : 1 });
          continue;
        }
        if (!pickup && this.rocketT === 0 && this.safeT === 0 && ((it.kind === 'log' && h < 0.55) || (it.kind === 'bush' && h < 1.3))) {
          if (this.boardT > 0) {
            this.boardT = 0;
            this.safeT = 1.2;
            this.take(it);
            this.onEvent({ type: 'boardLost' });
            this.onEvent({ type: 'gearDone', key: 'board' });
            continue;
          }
          this.running = false;
          this.onEvent({ type: 'crash', kind: it.kind });
          return;
        }
      }
      if (it.z < -6) this.take(it);
    }
    if (this.meters !== this.lastMeters) {
      this.lastMeters = this.meters;
      this.onEvent({ type: 'meters', m: this.meters });
    }
  }
}
