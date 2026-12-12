import * as THREE from 'three';
import { LANES, LENGTH, START_LANE } from '../challenges/breakawayRun';
import type { BkView } from './useBkRun';
import { boxUV, groundTint, padTint, seatsTint, tintTex, type Tint } from '../three/texKit';

// Breakaway in 3D (0334; mock-up claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9,
// the Breakaway 3D board): plain three.js, loaded only behind HAS_3D through
// Breakaway3D.tsx's React Three Fiber canvas. A stadium seen from behind
// your hound: striped turf, yard lines and numbers, the end zone with HOUND
// in it, the posts, the stands and a crowd that jumps at a touchdown, and
// the big screen over the end zone with your yards. Your hound in your
// jersey with the ball, the two blockers in gold, the tacklers in red (a
// ring under the ones who dive low), the water bottles. The world only
// draws useBkRun's view each frame; the rules are breakawayRun.ts's.
//
// The camera looks up +z, so +x is the screen's left: lane 0 (left) is
// at +2 * LANE_W.

const LANE_W = 2.2;
const laneX = (l: number) => (START_LANE - l) * LANE_W;
// No text in a phone's 3D scene: numbers and words are drawn as 5×7 dots.
const FONT: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// A texture with text in dots: w×h texels, the text centred, dot size px.
function dotText(text: string, w: number, h: number, px: number, fg: [number, number, number], bg: [number, number, number, number]) {
  const d = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set(bg, i * 4);
  const tw = text.length * 6 * px - px;
  const x0 = Math.floor((w - tw) / 2);
  const y0 = Math.floor((h - 7 * px) / 2);
  [...text].forEach((ch, n) => {
    const g = FONT[ch] ?? FONT[' '];
    for (let r = 0; r < 7; r++)
      for (let c = 0; c < 5; c++) {
        if (g[r][c] !== '1') continue;
        for (let a = 0; a < px - 1; a++)
          for (let b = 0; b < px - 1; b++) {
            const x = x0 + (n * 6 + c) * px + b;
            // DataTexture rows run bottom up.
            const y = h - 1 - (y0 + r * px + a);
            if (x >= 0 && x < w && y >= 0 && y < h) d.set([...fg, 255], (y * w + x) * 4);
          }
      }
  });
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const std = (c: string, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
// A tinted surface (three/texKit.ts) on a w × h face: the colour tints the
// light grey pattern, so the turf keeps its greens.
const tinted = (t: Tint, color: string, w: number, h: number, r = 0.95) => {
  const m = std(color, r);
  m.map = tintTex(t.map, w / t.m, h / t.m);
  return m;
};

type Rig = { rig: THREE.Group; legs: THREE.Group[]; arms: THREE.Group[] };
type Fig = THREE.Group & { userData: Rig };

export interface BkLook {
  coat: string;
  jersey: string;
}

export class BkWorld {
  root = new THREE.Group();
  sky = '#0d1430';
  private sun: THREE.DirectionalLight;
  private crowd: { f: THREE.Mesh; base: number; ph: number }[] = [];
  private runner: Fig;
  private tacklers: Fig[] = [];
  private rings: THREE.Mesh[] = [];
  private blockers: Fig[] = [];
  private bottles: THREE.Group[] = [];
  private screen: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private screenText = '';
  private camPos = new THREE.Vector3(0, 4.2, -7);
  private camLook = new THREE.Vector3(0, 1, 10);
  private t = 0;
  private fieldKey = '';
  private runnerX = laneX(START_LANE);
  private stiffT = 0;
  private lastBroken = 0;

  constructor(private look: BkLook) {
    const r = this.root;
    r.add(new THREE.HemisphereLight('#c9d6ff', '#24402a', 0.9));
    this.sun = new THREE.DirectionalLight('#ffffff', 1.4);
    this.sun.position.set(-10, 30, -10);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -20, right: 20, top: 40, bottom: -20, far: 120 });
    r.add(this.sun, this.sun.target);
    this.buildStadium();
    this.runner = this.hound(look.coat, look.jersey, true);
    r.add(this.runner);
    for (let i = 0; i < 2; i++) {
      const b = this.hound('#e8d3b0', '#e0b04a', false);
      this.blockers.push(b);
      r.add(b);
    }
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), new THREE.MeshBasicMaterial({ map: dotText('0', 128, 64, 6, [255, 255, 255], [11, 10, 20, 255]) }));
    this.screen.position.set(0, 12, LENGTH + 22);
    this.screen.rotation.y = Math.PI;
    r.add(this.screen);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(15, 8, 0.6), std('#ffd24a', 0.5));
    frame.position.set(0, 12, LENGTH + 22.4);
    r.add(frame);
  }

  private buildStadium() {
    const r = this.root;
    // Striped turf with its grain (texKit's ground), two materials shared.
    const turf = [tinted(groundTint(), '#2e8a40', 40, 5), tinted(groundTint(), '#3a9a4c', 40, 5)];
    for (let z = -20; z < 95; z += 5) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(40, 5), turf[(z / 5) % 2 ? 0 : 1]);
      s.rotation.x = -Math.PI / 2;
      s.position.set(0, 0, z + 2.5);
      s.receiveShadow = true;
      r.add(s);
    }
    const white = new THREE.MeshBasicMaterial({ color: '#f4f4f0' });
    for (let z = 0; z <= LENGTH; z += 5) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(26, z % 10 ? 0.12 : 0.2), white);
      l.rotation.x = -Math.PI / 2;
      l.position.set(0, 0.01, z);
      r.add(l);
    }
    for (const x of [-13, 13]) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 110), white);
      l.rotation.x = -Math.PI / 2;
      l.position.set(x, 0.01, 35);
      r.add(l);
    }
    const faint = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.12 });
    for (let i = 0; i <= LANES; i++) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.06, LENGTH), faint);
      l.rotation.x = -Math.PI / 2;
      l.position.set(laneX(i - 0.5), 0.012, LENGTH / 2);
      r.add(l);
    }
    // The end zone with HOUND in it (read from the field: turned to face you).
    const ez = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 10),
      new THREE.MeshStandardMaterial({ map: dotText('HOUND', 256, 100, 8, [255, 210, 74], [75, 63, 168, 255]), roughness: 0.9 }),
    );
    ez.rotation.x = -Math.PI / 2;
    ez.rotation.z = Math.PI;
    ez.position.set(0, 0.008, LENGTH + 5);
    r.add(ez);
    for (const n of [10, 20, 30, 40, 50, 60]) {
      const label = String(n <= 50 ? n : 100 - n);
      const m = new THREE.MeshBasicMaterial({ transparent: true, map: dotText(label, 64, 32, 4, [244, 244, 240], [0, 0, 0, 0]) });
      for (const sx of [-9, 9]) {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), m);
        p.rotation.x = -Math.PI / 2;
        p.rotation.z = Math.PI;
        p.position.set(sx, 0.012, n);
        r.add(p);
      }
    }
    const gold = std('#ffd24a', 0.4);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3, 8), gold);
    post.position.set(0, 1.5, LENGTH + 10);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 8), gold);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 3, LENGTH + 10);
    r.add(post, bar);
    for (const sx of [-3, 3]) {
      const u = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6, 8), gold);
      u.position.set(sx, 6, LENGTH + 10);
      r.add(u);
    }
    const rnd = rng(7);
    const fans = ['#e5484d', '#7b6ee0', '#ffd24a', '#46b37a', '#f08a24', '#ffffff', '#8fe3ff'].map((c) => std(c));
    const head = new THREE.SphereGeometry(0.35, 6, 5);
    // Rows of seats (boxUV: a seat a metre along, a row on the face and two
    // on the step), and a padded wall along each sideline in front of them.
    const stand = std('#3c4170', 0.9);
    stand.map = tintTex(seatsTint().map, 1, 1);
    const pad = tinted(padTint(), '#4b3fa8', 115, 1.4, 0.9);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(115, 1.4, 0.4), pad);
      wall.position.set(side * 14.9, 0.7, 37);
      wall.rotation.y = Math.PI / 2;
      r.add(wall);
      for (let row = 0; row < 6; row++) {
        const st = new THREE.Mesh(boxUV(new THREE.BoxGeometry(2, 1, 115), seatsTint().m), stand);
        st.position.set(side * (16 + row * 1.6), row * 0.9 + 0.5, 37);
        r.add(st);
        for (let z = -18; z < 92; z += 1.3) {
          if (rnd() < 0.18) continue;
          const f = new THREE.Mesh(head, fans[Math.floor(rnd() * fans.length)]);
          f.position.set(side * (16 + row * 1.6), row * 0.9 + 1.35, z + rnd() * 0.4);
          r.add(f);
          this.crowd.push({ f, base: f.position.y, ph: rnd() * 6 });
        }
      }
    }
  }

  private hound(coat: string, jersey: string, ball: boolean): Fig {
    const h = new THREE.Group() as Fig;
    const rig = new THREE.Group();
    h.add(rig);
    const fur = std(coat, 0.85);
    const shirt = std(jersey, 0.6);
    const dark = std('#2b211c', 0.9);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), shirt);
    body.scale.set(0.85, 1.25, 0.8);
    body.position.y = 1.3;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), fur);
    head.position.set(0, 2.05, 0.12);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), shirt);
    helmet.position.set(0, 2.1, 0.08);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.8), std('#ffffff'));
    stripe.position.set(0, 2.5, 0.05);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), std('#e8d3b0'));
    snout.scale.set(1, 0.8, 1.3);
    snout.position.set(0, 1.95, 0.45);
    rig.add(body, head, helmet, stripe, snout);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.24), dark);
      e.position.set(s * 0.4, 1.95, 0.05);
      e.rotation.z = -s * 0.3;
      rig.add(e);
    }
    const legs: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const p = new THREE.Group();
      p.position.set(s * 0.22, 0.9, 0);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.9, 8), fur);
      l.position.y = -0.45;
      p.add(l);
      rig.add(p);
      legs.push(p);
    }
    const arms: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const p = new THREE.Group();
      p.position.set(s * 0.5, 1.55, 0);
      const a = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.75, 8), fur);
      a.position.y = -0.35;
      p.add(a);
      rig.add(p);
      arms.push(p);
    }
    if (ball) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), std('#7a3f1d', 0.6));
      b.scale.set(0.7, 0.7, 1.2);
      b.position.set(-0.45, 1.25, 0.25);
      rig.add(b);
    }
    h.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = true;
    });
    h.userData = { rig, legs, arms };
    return h;
  }

  private bottle() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 12), new THREE.MeshStandardMaterial({ color: '#3fa9f5', emissive: '#0b5c99', emissiveIntensity: 0.5, roughness: 0.3 }));
    body.position.y = 0.4;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.16, 12), std('#ffffff'));
    band.position.y = 0.42;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 10), std('#ffffff'));
    cap.position.y = 0.78;
    g.add(body, band, cap);
    g.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = true;
    });
    return g;
  }

  // A new run's people and bottles (built again only when the field changes).
  private setField(v: BkView) {
    const key = v.s.tacklers.map((t) => `${t.y}.${t.lane}.${t.dive ? 1 : 0}`).join(',') + '|' + v.s.bottles.map((b) => `${b.y}.${b.lane}`).join(',');
    if (key === this.fieldKey) return;
    this.fieldKey = key;
    for (const o of [...this.tacklers, ...this.rings, ...this.bottles]) this.root.remove(o);
    this.tacklers = v.s.tacklers.map(() => {
      const o = this.hound('#8a8f99', '#c4453a', false);
      o.rotation.y = Math.PI;
      this.root.add(o);
      return o;
    });
    const ringMat = new THREE.MeshBasicMaterial({ color: '#8fe3ff', transparent: true, opacity: 0.85 });
    this.rings = v.s.tacklers.map((t) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 24), ringMat);
      m.rotation.x = -Math.PI / 2;
      m.visible = t.dive;
      this.root.add(m);
      return m;
    });
    this.bottles = v.s.bottles.map(() => {
      const b = this.bottle();
      this.root.add(b);
      return b;
    });
    this.runnerX = laneX(START_LANE);
    this.lastBroken = 0;
    this.setScreen('0');
  }

  private setScreen(text: string) {
    if (text === this.screenText) return;
    this.screenText = text;
    const old = this.screen.material.map;
    this.screen.material.map = dotText(text, 128, 64, text.length > 3 ? 4 : 6, [255, 255, 255], [11, 10, 20, 255]);
    this.screen.material.needsUpdate = true;
    old?.dispose();
  }

  step(dt: number, camera: THREE.Camera, v: BkView | null) {
    this.t += dt;
    if (!v) return;
    this.setField(v);
    const { s, pos, phase, end } = v;
    const td = end?.end === 'td' ? (v.now - v.endAt) / 1000 : 0;
    const down = end?.end === 'tackled' ? Math.min(1.5, (v.now - v.endAt) / 1000 + 1) : 0;
    for (const c of this.crowd) c.f.position.y = c.base + Math.max(0, Math.sin(this.t * (td ? 12 : 3) + c.ph)) * (td ? 0.5 : 0.08);

    // You: toward your lane, leaning into the cut, spinning, hurdling.
    const R = this.runner.userData;
    const tx = laneX(v.shownLane);
    this.runnerX = tx;
    this.runner.position.set(tx, 0, Math.min(pos, LENGTH + 4));
    const moving = phase === 'run';
    const stride = moving ? Math.sin(this.t * 16) : 0;
    R.legs[0].rotation.x = stride * 0.8;
    R.legs[1].rotation.x = -stride * 0.8;
    R.arms[1].rotation.x = -stride * 0.6;
    R.rig.rotation.set(0, 0, 0);
    if (s.broken.length > this.lastBroken) {
      if (s.broken[s.broken.length - 1].how === 'stiff') this.stiffT = 0.4;
      this.lastBroken = s.broken.length;
    }
    this.stiffT = Math.max(0, this.stiffT - dt);
    R.arms[0].rotation.x = this.stiffT > 0 ? -1.5 : moving ? stride * 0.6 : 0;
    if (v.spinning) R.rig.rotation.y = ((pos % 2) / 2) * Math.PI * 2;
    if (v.hurdling >= 0) {
      const k = Math.max(0, Math.min(1, v.hurdling));
      this.runner.position.y = Math.sin(k * Math.PI) * 1.6;
      R.legs[0].rotation.x = -1.2;
      R.legs[1].rotation.x = 0.6;
    }
    if (down > 0) R.rig.rotation.x = Math.min(1.45, (down - 1) * 4 + 0.2);
    if (td > 0) {
      R.rig.rotation.y = Math.sin(td * 6) * 0.6;
      R.arms[0].rotation.x = R.arms[1].rotation.x = -2.8;
      this.runner.position.y = Math.abs(Math.sin(td * 6)) * 0.6;
    }

    // The tacklers: sliding when they react, diving low, falling when beaten.
    const tackledBy = end?.end === 'tackled' ? s.tacklers.findIndex((t) => t.y === end.yards && !t.broken && t.lane === s.lane) : -1;
    s.tacklers.forEach((t, i) => {
      const o = this.tacklers[i];
      if (!o) return;
      const U = o.userData;
      let x = laneX(t.lane);
      if (t.reactedAt != null) {
        const k = Math.min(1, (pos - t.reactedAt) / 1.5);
        x = laneX(t.from) + (laneX(t.lane) - laneX(t.from)) * k;
      }
      const near = t.y - pos;
      o.position.set(x, 0, t.y - (near < 6 && !t.broken && moving ? (6 - near) * 0.25 : 0));
      o.rotation.z = 0;
      U.rig.rotation.set(0, 0, 0);
      const ring = this.rings[i];
      ring.position.set(x, 0.02, o.position.z);
      ring.visible = t.dive && !t.broken && near > -0.5;
      if (t.dive && near < 2.5 && near > -1 && !t.broken && phase !== 'ready') U.rig.rotation.x = -1.1;
      U.legs[0].rotation.x = moving && near < 8 && near > 0 ? Math.sin(this.t * 14) * 0.7 : 0;
      U.legs[1].rotation.x = -U.legs[0].rotation.x;
      U.arms[0].rotation.x = U.arms[1].rotation.x = 0;
      if (t.broken) {
        const at = v.beatenAt[i];
        const fall = at != null ? Math.min(1, (v.now - at) / 400) : 1;
        U.rig.rotation.x = (t.broken === 'stiff' ? -1 : 1) * fall * 1.5;
        o.rotation.z = t.broken === 'spin' ? fall * 0.8 : 0;
        // Out of the lane as he goes down, away from you, so he's never in
        // the camera's way once you're past.
        o.position.x += (x >= tx ? 1 : -1) * fall * 1.1;
      }
      if (i === tackledBy) {
        o.position.set(tx, 0, pos - 0.4);
        U.rig.rotation.x = 1.2;
        U.arms[0].rotation.x = U.arms[1].rotation.x = -1.6;
      }
    });

    // The blockers: out in front in their lanes, holding up at the next
    // tackler in their lane; once one makes his block he stays with it.
    s.blockers.forEach((b, i) => {
      const o = this.blockers[i];
      const U = o.userData;
      let y: number;
      if (b.usedAt != null) y = b.usedAt - 1.1;
      else {
        const next = s.tacklers.filter((t) => t.lane === b.lane && !t.broken && t.y > pos).sort((a, c) => a.y - c.y)[0];
        y = phase === 'ready' ? 3 : Math.min(pos + 3.5, next ? next.y - 1.1 : pos + 3.5);
      }
      // Once he's made his block he goes down on his man, out of the lane.
      const down = b.usedAt != null ? Math.min(1, Math.max(0, pos - b.usedAt) / 1.5) : 0;
      const bx = laneX(b.lane);
      o.position.set(bx + (bx >= tx ? 1 : -1) * down * 1.2, 0, y);
      U.legs[0].rotation.x = moving && b.usedAt == null ? Math.sin(this.t * 15 + i) * 0.7 : 0;
      U.legs[1].rotation.x = -U.legs[0].rotation.x;
      U.rig.rotation.x = b.usedAt != null ? 0.6 + down * 0.9 : 0;
      U.arms[0].rotation.x = U.arms[1].rotation.x = b.usedAt != null ? -1.4 : 0;
    });

    // Bottles: bobbing a little; once taken, up and gone.
    s.bottles.forEach((b, i) => {
      const o = this.bottles[i];
      if (!o) return;
      const at = v.takenAt[i];
      const age = at != null ? (v.now - at) / 1000 : -1;
      o.visible = age < 0.35;
      o.position.set(laneX(b.lane), age >= 0 ? age * 6 : Math.sin(this.t * 3 + i) * 0.08, b.y);
      o.rotation.y = this.t * 1.5 + i;
    });

    this.setScreen(end ? (end.end === 'td' ? 'TD!' : String(end.yards)) : String(Math.floor(pos)));

    // The camera: behind and above, easing; down low and round at a TD.
    let cp: THREE.Vector3;
    let cl: THREE.Vector3;
    const rz = this.runner.position.z;
    if (td > 0) {
      const a = td * 0.6;
      cp = new THREE.Vector3(tx + Math.sin(a) * 7, 2.6, rz - Math.cos(a) * 7);
      cl = new THREE.Vector3(tx, 1.6, rz);
    } else {
      cp = new THREE.Vector3(tx * 0.85, 4.2, rz - 7);
      cl = new THREE.Vector3(tx * 0.7, 1, rz + 10);
    }
    const e = 1 - Math.pow(0.02, dt);
    this.camPos.lerp(cp, e);
    this.camLook.lerp(cl, e);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    this.sun.position.set(tx - 10, 30, rz - 10);
    this.sun.target.position.set(tx, 0, rz + 10);
  }

  dispose() {
    this.root.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const x of mats) {
          (x as THREE.MeshStandardMaterial).map?.dispose();
          x.dispose();
        }
      }
    });
  }
}
