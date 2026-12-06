import * as THREE from 'three';
import type { GolfHole, GolfSpot } from '../challenges/golfApi';
import type { GolfCourseId } from '../challenges/golf';
import { PUTT_CUP_YD } from '../challenges/golfPutt';
import { drawSign } from '../components/lanes/ledBoard';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';

// Golf in 3D (Steve, Dec 2026: "Let's do ... Golf in 3D"; mock-up
// claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9, the Golf 3D board): plain
// three.js, loaded only behind HAS_3D through Golf3D.tsx's React Three Fiber
// canvas. The hole the server sends (golf_course: the centreline, the
// fairway, the green and its pin, bunkers, water, waste and trees, out of
// bounds), drawn in yards: d from the tee is +z, lat across is -x (the
// camera looks up +z, so the screen's right is -x, and lat's right is
// right). Your hound in its Kennel look with a club beside the ball; the
// sponsor's boards behind the green and their sign by the tee. The camera
// sits behind the ball looking at the pin, rides behind the ball while it
// flies (Steve: "I want the camera to follow the ball") and settles behind
// it where it stops; within 30 yards it comes down to read the putt. The
// server decides every shot (golf_shot); the world only plays it back.

const std = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const X = (lat: number) => -lat;

export interface GolfStyle {
  sky: string;
  far: string;
  sea: string | null;
  rough: string;
  fairway: string;
  fairwayStripe: string;
  tree: string;
}

export const GOLF_STYLES: Record<GolfCourseId, GolfStyle> = {
  links: {
    sky: '#a9d0f0',
    far: '#6f9b78',
    sea: '#5aa0c8',
    rough: '#3d7f3e',
    fairway: '#68b04f',
    fairwayStripe: '#5fa548',
    tree: '#24573a',
  },
  desert: {
    sky: '#f6d3a6',
    far: '#c47c4c',
    sea: null,
    rough: '#c9a46a',
    fairway: '#7cb35a',
    fairwayStripe: '#73aa52',
    tree: '#6b7a3a',
  },
  park: {
    sky: '#a8d4f2',
    far: '#5c8a60',
    sea: '#6fb0d8',
    rough: '#3f8040',
    fairway: '#6ab552',
    fairwayStripe: '#61aa4a',
    tree: '#1f5029',
  },
  mountain: {
    sky: '#b4cfea',
    far: '#7d8ea3',
    sea: null,
    rough: '#3e7b45',
    fairway: '#69ad55',
    fairwayStripe: '#60a24d',
    tree: '#22472d',
  },
};

export interface GolfFlight3D {
  from: GolfSpot;
  to: GolfSpot;
  putt: boolean;
  carry: number;
  key: number;
}

export interface GolfView {
  ball: GolfSpot;
  plan: { to: GolfSpot; putt: boolean } | null;
  flight: GolfFlight3D | null;
  trail: { from: GolfSpot; to: GolfSpot }[];
  cameraAt: GolfSpot | null;
  // The putt's line, to draw as dots (the slingshot's aim).
  puttLine: GolfSpot[] | null;
  holed: boolean;
}

export interface GolfSponsor3D {
  name: string;
  color: string;
  boards: boolean;
  holeSign: boolean;
  holeLabel?: string;
}

// The fairway's centre across at a distance (GolfHole.tsx's centerAt).
function centerAt(hole: GolfHole, d: number): number {
  const c = hole.center;
  if (!c.length) return 0;
  if (d <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (d <= c[i][0]) {
      const t = (d - c[i - 1][0]) / Math.max(1, c[i][0] - c[i - 1][0]);
      return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t;
    }
  }
  return c[c.length - 1][1];
}

// How long a shot takes on screen, in seconds.
export function flightSeconds(f: { putt: boolean; carry: number }): number {
  return f.putt ? 1.3 : Math.min(3.2, 1.5 + f.carry / 160);
}

const GREEN_VIEW_YD = 30;

export class GolfWorld {
  readonly root = new THREE.Group();
  sky: string;
  private holeGroup = new THREE.Group();
  private hound: Hound3D;
  private club = new THREE.Group();
  private ball: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private pole = new THREE.Group();
  private flag: THREE.Mesh;
  private cupRing: THREE.Mesh;
  private dots: THREE.InstancedMesh;
  private landing: THREE.Mesh;
  private beam: THREE.Mesh;
  private trailLines = new THREE.Group();
  private trailKey = '';
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private hole: GolfHole | null = null;
  private t = 0;
  private fly: {
    key: number;
    t: number;
    dur: number;
    f: GolfFlight3D;
    done: boolean;
  } | null = null;
  private swing = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camReady = false;
  private dummy = new THREE.Object3D();
  private wind = { mph: 0, deg: 0 };

  constructor(
    look: HoundLook,
    private onLanded: (key: number) => void,
  ) {
    this.sky = GOLF_STYLES.links.sky;
    this.hemi = new THREE.HemisphereLight('#ffffff', '#4f7f3e', 1.1);
    this.sun = new THREE.DirectionalLight('#fff3d6', 1.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, {
      left: -12,
      right: 12,
      top: 12,
      bottom: -12,
      near: 1,
      far: 80,
    });
    this.root.add(this.hemi, this.sun, this.sun.target, this.holeGroup, this.trailLines);
    // Your hound with its club.
    this.hound = makeHound3D(look);
    this.hound.g.scale.setScalar(0.55);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 8), std('#c9ccd6', 0.3));
    shaft.position.y = -0.8;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.34), std('#3a3a44', 0.4));
    head.position.set(0, -1.6, 0.1);
    this.club.add(shaft, head);
    this.club.position.set(0.32, 1.45, 0.75);
    // Leaning forward, so the head sits behind the ball.
    this.club.rotation.x = -0.55;
    this.hound.rig.add(this.club);
    this.root.add(this.hound.g);
    // The ball, a little big so it reads from behind.
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 18, 12),
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.35,
        emissive: '#3a3a3a',
      }),
    );
    this.ball.castShadow = true;
    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.2, 16),
      new THREE.MeshBasicMaterial({
        color: '#000000',
        transparent: true,
        opacity: 0.3,
      }),
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.root.add(this.ball, this.ballShadow);
    // The pin: a pole and a flag that flies with the wind.
    const p = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 2.4, 8),
      new THREE.MeshStandardMaterial({
        color: '#f4f4f4',
        roughness: 0.4,
        transparent: true,
      }),
    );
    p.position.y = 1.2;
    this.flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75, 0.45),
      new THREE.MeshStandardMaterial({
        color: '#e5484d',
        side: THREE.DoubleSide,
        roughness: 0.7,
      }),
    );
    this.flag.geometry.translate(0.375, 0, 0);
    this.flag.position.y = 2.15;
    this.pole.add(p, this.flag);
    this.root.add(this.pole);
    this.cupRing = new THREE.Mesh(
      new THREE.RingGeometry(PUTT_CUP_YD - 0.09, PUTT_CUP_YD, 32),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.8,
      }),
    );
    this.cupRing.rotation.x = -Math.PI / 2;
    this.root.add(this.cupRing);
    // The plan's dots and where it should land.
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffe066' }), 24);
    this.dots.count = 0;
    // Its bounds change with every plan: never cull it.
    this.dots.frustumCulled = false;
    this.landing = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 1, 40),
      new THREE.MeshBasicMaterial({
        color: '#ffe066',
        transparent: true,
        opacity: 0.9,
      }),
    );
    this.landing.rotation.x = -Math.PI / 2;
    // A beam of light over where it should land, so it shows from the tee.
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.7, 9, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ffe066',
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.root.add(this.dots, this.landing, this.beam);
  }

  setWind(w: { mph: number; deg: number }) {
    this.wind = w;
  }

  // ── A hole ──

  setHole(hole: GolfHole, course: GolfCourseId, sponsor: GolfSponsor3D | null) {
    const st = GOLF_STYLES[course] ?? GOLF_STYLES.links;
    this.sky = st.sky;
    this.hole = hole;
    this.camReady = false;
    this.root.remove(this.holeGroup);
    disposeTree(this.holeGroup);
    this.holeGroup = new THREE.Group();
    this.root.add(this.holeGroup);
    const g = this.holeGroup;
    const len = Math.max(hole.length, hole.green.d) + 60;
    const flat = (geo: THREE.BufferGeometry, color: string, y: number) => {
      const m = new THREE.Mesh(geo, std(color, 0.95));
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    // The rough, well past the edges.
    const rough = flat(new THREE.PlaneGeometry(hole.ob * 2 + 400, len + 400), st.rough, 0);
    rough.position.z = len / 2 - 40;
    // The fairway: a strip along the centreline, mown in bands.
    const hw = hole.fairwayW;
    const bands: [number[], number[]] = [[], []];
    let band = 0;
    for (let d = hole.fairwayFrom; d < hole.fairwayTo; d += 18) {
      const e = Math.min(hole.fairwayTo, d + 18);
      for (let a = d; a < e; a += 6) {
        const b = Math.min(e, a + 6);
        const ca = centerAt(hole, a);
        const cb = centerAt(hole, b);
        const q = bands[band % 2];
        // Two triangles: x = -lat, y = 0, z = d.
        q.push(X(ca - hw), 0, a, X(ca + hw), 0, a, X(cb + hw), 0, b, X(ca - hw), 0, a, X(cb + hw), 0, b, X(cb - hw), 0, b);
      }
      band++;
    }
    bands.forEach((q, i) => {
      if (!q.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(q, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, std(i ? st.fairwayStripe : st.fairway, 0.9));
      m.material.side = THREE.DoubleSide;
      m.position.y = 0.02;
      m.receiveShadow = true;
      g.add(m);
    });
    // The tee box and its markers.
    const tee = new THREE.Mesh(new THREE.BoxGeometry(14, 0.12, 16), std(st.fairway, 0.9));
    tee.position.set(0, 0.03, 4);
    tee.receiveShadow = true;
    g.add(tee);
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), std('#e5484d', 0.5));
      m.position.set(s * 4.5, 0.2, 2);
      g.add(m);
    }
    // The green, its fringe, the cup.
    const gr = hole.green;
    const fringe = flat(new THREE.CircleGeometry(gr.r + 3, 48), st.fairway, 0.035);
    fringe.position.set(X(gr.lat), 0.035, gr.d);
    const green = flat(new THREE.CircleGeometry(gr.r, 48), '#7fcf6a', 0.05);
    green.position.set(X(gr.lat), 0.05, gr.d);
    const cup = flat(new THREE.CircleGeometry(0.32, 20), '#141a14', 0.06);
    cup.position.set(X(hole.pin.lat), 0.06, hole.pin.d);
    // The green's slope: chevrons pointing downhill (+ break runs right).
    const brk = gr.break || 0;
    if (Math.abs(brk) >= 0.02) {
      const fall = brk > 0 ? -1 : 1;
      const chevMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.2,
      });
      const chev = new THREE.ConeGeometry(0.22, 0.5, 3);
      for (let dd = -gr.r + 3; dd < gr.r; dd += 4.5)
        for (let ll = -gr.r + 3; ll < gr.r; ll += 4.5) {
          if (dd * dd + ll * ll > (gr.r - 1.5) ** 2) continue;
          const c = new THREE.Mesh(chev, chevMat);
          c.rotation.set(-Math.PI / 2, 0, (fall * Math.PI) / 2);
          c.scale.y = 0.6;
          c.position.set(X(gr.lat + ll), 0.07, gr.d + dd);
          g.add(c);
        }
    }
    // Hazards.
    const trees: { x: number; z: number; s: number }[] = [];
    hole.hazards.forEach((z) => {
      if (z.type === 'trees') {
        for (let i = 0; i < 6; i++)
          trees.push({
            x: X(z.lat + z.rl * Math.sin(i * 1.3) * 0.7),
            z: z.d + z.rd * Math.cos(i * 1.3) * 0.7,
            s: 0.8 + (i % 3) * 0.15,
          });
        return;
      }
      const color = z.type === 'water' ? '#3f8fc8' : z.type === 'bunker' ? '#ecd9a6' : '#cdb07a';
      const y = z.type === 'water' ? 0.045 : 0.055;
      const m = flat(new THREE.CircleGeometry(1, 40), color, y);
      m.scale.set(z.rl, z.rd, 1);
      m.position.set(X(z.lat), y, z.d);
      if (z.type === 'water') {
        (m.material as THREE.MeshStandardMaterial).roughness = 0.2;
        (m.material as THREE.MeshStandardMaterial).metalness = 0.1;
      }
    });
    // Trees along both sides beyond the rough, and out-of-bounds stakes.
    for (let d = 40; d <= gr.d + 50; d += 22) {
      for (const side of [-1, 1]) {
        trees.push({
          x: X(side * (hole.ob + 6 + ((d * 7) % 13))),
          z: d,
          s: 1 + ((d * 3) % 5) * 0.08,
        });
        trees.push({
          x: X(side * (hole.ob + 18 + ((d * 5) % 11))),
          z: d + 11,
          s: 1.15,
        });
      }
    }
    const stake = new THREE.CylinderGeometry(0.08, 0.08, 1.2, 6);
    const stakeMat = std('#ffffff', 0.5);
    for (let d = 20; d <= gr.d + 30; d += 25)
      for (const side of [-1, 1]) {
        const s = new THREE.Mesh(stake, stakeMat);
        s.position.set(X(side * hole.ob), 0.6, d);
        g.add(s);
      }
    const foliage = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 7, 9), std(st.tree, 0.9), trees.length);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.45, 2.4, 6), std('#6b4a2e', 0.9), trees.length);
    trees.forEach((tr, i) => {
      this.dummy.position.set(tr.x, 1.2 * tr.s, tr.z);
      this.dummy.scale.setScalar(tr.s);
      this.dummy.updateMatrix();
      trunks.setMatrixAt(i, this.dummy.matrix);
      this.dummy.position.set(tr.x, (2.4 + 3.5) * tr.s, tr.z);
      this.dummy.updateMatrix();
      foliage.setMatrixAt(i, this.dummy.matrix);
    });
    foliage.castShadow = true;
    g.add(foliage, trunks);
    // Yardage stakes: red 100, white 150, blue 200, beside the fairway.
    [
      [100, '#e5484d'],
      [150, '#ffffff'],
      [200, '#3f6fd8'],
    ].forEach(([yd, c]) => {
      const dTo = gr.d - (yd as number);
      if (dTo < 20) return;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.4, 8), std(c as string, 0.5));
      m.position.set(X(centerAt(hole, dTo) + hw + 2), 0.7, dTo);
      g.add(m);
    });
    // Far scenery: hills, mesas or peaks, the sea on the links.
    const farMat = std(st.far, 1);
    for (let k = 0; k < 9; k++) {
      const x = -260 + k * 65;
      const z = gr.d + 180 + (k % 3) * 40;
      let m: THREE.Mesh;
      if (course === 'mountain') {
        m = new THREE.Mesh(new THREE.ConeGeometry(55, 110 + (k % 3) * 30, 7), farMat);
        m.position.set(x, 45, z + 60);
      } else if (course === 'desert') {
        m = new THREE.Mesh(new THREE.CylinderGeometry(30, 38, 40 + (k % 2) * 20, 7), farMat);
        m.position.set(x, 18, z);
      } else {
        m = new THREE.Mesh(new THREE.SphereGeometry(60, 14, 10), farMat);
        m.scale.y = 0.3;
        m.position.set(x, 0, z);
      }
      g.add(m);
    }
    if (st.sea) {
      const sea = flat(new THREE.PlaneGeometry(500, 400), st.sea, -0.02);
      sea.position.set(hole.ob + 300, -0.02, gr.d);
    }
    // The sponsor's boards behind the green, and their sign by the tee.
    if (sponsor?.boards) {
      for (let i = 0; i < 5; i++) {
        const name = i % 2 ? 'HOUND' : sponsor.name;
        const tex = ledTexture(drawSign(name, i % 2 ? '#f7f3ea' : sponsor.color, i % 2 ? '#2a2540' : '#ffffff'));
        const b = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.6), new THREE.MeshBasicMaterial({ map: tex }));
        b.position.set(X(gr.lat + (i - 2) * 11), 0.8, gr.d + gr.r + 9);
        b.rotation.y = Math.PI;
        g.add(b);
      }
    }
    if (sponsor?.holeSign) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 8), std('#5a4632'));
      post.position.set(X(14), 1.3, 3);
      g.add(post);
      const top = ledTexture(drawSign(sponsor.holeLabel ?? 'HOUND', '#1d1c2b', '#ffd24a'));
      const name = ledTexture(drawSign(sponsor.name, sponsor.color, '#ffffff'));
      const a = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.9), new THREE.MeshBasicMaterial({ map: top }));
      a.position.set(X(14), 2.9, 3);
      a.rotation.y = Math.PI;
      const b = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.9), new THREE.MeshBasicMaterial({ map: name }));
      b.position.set(X(14), 2.0, 3);
      b.rotation.y = Math.PI;
      g.add(a, b);
    }
    // The pin and the drop ring.
    this.pole.position.set(X(hole.pin.lat), 0, hole.pin.d);
    this.cupRing.position.set(X(hole.pin.lat), 0.075, hole.pin.d);
    // The sun's shadows follow the ball (set each frame); its light from behind the tee.
    this.trailKey = '';
  }

  // ── A frame ──

  private at(s: GolfSpot, y = 0) {
    return new THREE.Vector3(X(s.lat), y, s.d);
  }

  step(dt: number, camera: THREE.PerspectiveCamera, v: GolfView, w: number, h: number) {
    this.t += dt;
    const hole = this.hole;
    if (!hole) return;
    animateHound(this.hound, this.t);
    // The flag flies with the wind (deg: 0 is toward the green, clockwise).
    const wr = (this.wind.deg * Math.PI) / 180;
    this.flag.rotation.y = Math.atan2(-Math.cos(wr), -Math.sin(wr)) + Math.sin(this.t * 3) * 0.15 * Math.min(1, this.wind.mph / 10 + 0.2);

    // A new shot.
    if (v.flight && (!this.fly || this.fly.key !== v.flight.key)) {
      this.fly = {
        key: v.flight.key,
        t: 0,
        dur: flightSeconds(v.flight),
        f: v.flight,
        done: false,
      };
      this.swing = 0;
    } else if (!v.flight) this.fly = null;

    // The ball: flying, rolling, or lying.
    let pos = v.ball;
    let lift = 0;
    let dir = { d: hole.pin.d - v.ball.d, lat: hole.pin.lat - v.ball.lat };
    if (this.fly) {
      const f = this.fly.f;
      this.fly.t += dt;
      // The swing first: back and through in a third of a second.
      this.swing = Math.min(1, this.fly.t / 0.35);
      const k = Math.max(0, Math.min(1, (this.fly.t - 0.25) / this.fly.dur));
      dir = { d: f.to.d - f.from.d, lat: f.to.lat - f.from.lat };
      if (f.putt) {
        const e = 1 - (1 - k) * (1 - k);
        const brk = hole.green.break * Math.hypot(dir.d, dir.lat);
        pos = {
          d: f.from.d + dir.d * e,
          lat: f.from.lat + (dir.lat - brk) * e + brk * e * e,
        };
      } else {
        // Carry, then a short roll in the last tenth.
        const c = Math.min(1, k / 0.9);
        pos = { d: f.from.d + dir.d * c, lat: f.from.lat + dir.lat * c };
        lift = Math.sin(Math.PI * c) * Math.max(2, f.carry * 0.13) * (1 - 0.25 * c);
      }
      if (k >= 1 && !this.fly.done) {
        this.fly.done = true;
        this.onLanded(this.fly.key);
      }
    } else this.swing = 0;
    const holedNow = v.holed && !this.fly;
    this.ball.visible = !holedNow;
    this.ball.position.set(X(pos.lat), 0.18 + lift, pos.d);
    this.ballShadow.position.set(X(pos.lat), 0.09, pos.d);
    this.ballShadow.scale.setScalar(Math.max(0.4, 1 - lift * 0.02));

    // Your hound stands left of the ball, facing it, the club swinging.
    const eye = v.cameraAt ?? (this.fly ? this.fly.f.from : v.ball);
    const toPin = { d: hole.pin.d - eye.d, lat: hole.pin.lat - eye.lat };
    const dist = Math.max(0.5, Math.hypot(toPin.d, toPin.lat));
    const fd = toPin.d / dist;
    const fl = toPin.lat / dist;
    const stand = this.fly ? this.fly.f.from : v.ball;
    this.hound.g.visible = !holedNow || !!v.cameraAt;
    this.hound.g.position.set(X(stand.lat - fd * 0.95), 0, stand.d + fl * 0.95);
    // Facing across the line, toward the ball.
    this.hound.g.rotation.y = Math.atan2(-fd, -fl);
    const sw = this.swing;
    this.club.rotation.z = sw > 0 ? (sw < 0.45 ? (sw / 0.45) * 2.2 : 2.2 - ((sw - 0.45) / 0.55) * 4.2) : Math.sin(this.t * 2) * 0.06;

    // Putting: the flag's out (a faint pole still marks the cup) and the
    // ring shows where the ball has to stop to drop.
    const putting = Math.hypot(hole.pin.d - eye.d, hole.pin.lat - eye.lat) <= GREEN_VIEW_YD;
    this.flag.visible = !putting;
    (this.pole.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.opacity = putting ? 0.45 : 1;
    this.cupRing.visible = putting;

    // The plan: dots to where it should land, a ring there; or the putt's line.
    let n = 0;
    const dot = (p: THREE.Vector3, r: number) => {
      if (n >= 24) return;
      this.dummy.position.copy(p);
      this.dummy.scale.setScalar(r);
      this.dummy.updateMatrix();
      this.dots.setMatrixAt(n++, this.dummy.matrix);
    };
    this.landing.visible = false;
    this.beam.visible = false;
    if (!this.fly && v.plan && !v.plan.putt) {
      const c = Math.hypot(v.plan.to.d - v.ball.d, v.plan.to.lat - v.ball.lat);
      for (let i = 1; i <= 16; i++) {
        const k = i / 16;
        // On the ground, bigger further out so every dot reads.
        const p = this.at(
          {
            d: v.ball.d + (v.plan.to.d - v.ball.d) * k,
            lat: v.ball.lat + (v.plan.to.lat - v.ball.lat) * k,
          },
          0.15,
        );
        dot(p, 0.15 + c * k * 0.012);
      }
      this.landing.visible = true;
      this.landing.position.set(X(v.plan.to.lat), 0.09, v.plan.to.d);
      this.landing.scale.set(7, 8, 1);
      this.beam.visible = true;
      this.beam.position.set(X(v.plan.to.lat), 4.5, v.plan.to.d);
      this.beam.scale.set(1 + c / 120, 1 + c / 150, 1 + c / 120);
    } else if (!this.fly && v.puttLine && v.puttLine.length) {
      v.puttLine.forEach((q, i) => i > 0 && dot(this.at(q, 0.12), 0.1));
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;

    // Shots so far on this hole: thin arcs.
    const key = v.trail.map((s) => `${s.from.d},${s.from.lat},${s.to.d},${s.to.lat}`).join('|');
    if (key !== this.trailKey) {
      this.trailKey = key;
      this.root.remove(this.trailLines);
      disposeTree(this.trailLines);
      this.trailLines = new THREE.Group();
      v.trail.forEach((s) => {
        const c = Math.hypot(s.to.d - s.from.d, s.to.lat - s.from.lat);
        const pts = Array.from({ length: 21 }, (_, i) => {
          const k = i / 20;
          return this.at(
            {
              d: s.from.d + (s.to.d - s.from.d) * k,
              lat: s.from.lat + (s.to.lat - s.from.lat) * k,
            },
            0.15 + (c > 25 ? Math.sin(Math.PI * k) * c * 0.13 : 0),
          );
        });
        this.trailLines.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineBasicMaterial({
              color: '#ffffff',
              transparent: true,
              opacity: 0.55,
            }),
          ),
        );
      });
      this.root.add(this.trailLines);
    }

    // The camera: behind the ball looking at the pin; riding behind it in
    // flight; down low to read a putt.
    const want = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (this.fly && !this.fly.f.putt && !this.fly.done) {
      const dl = Math.max(1, Math.hypot(dir.d, dir.lat));
      const ud = dir.d / dl;
      const ul = dir.lat / dl;
      want.set(X(pos.lat - ul * 9), 2.4 + lift, pos.d - ud * 9);
      look.set(X(pos.lat + ul * 14), Math.max(0.3, lift * 0.75), pos.d + ud * 14);
    } else if (putting) {
      const back = 2.4 + dist * 0.3;
      want.set(X(eye.lat - fl * back), 1.6 + dist * 0.22, eye.d - fd * back);
      look.set(X(eye.lat + fl * dist * 0.7), 0, eye.d + fd * dist * 0.7);
    } else {
      // High enough behind to see the fairway open out toward the pin.
      want.set(X(eye.lat - fl * 8), 5.2, eye.d - fd * 8);
      const ahead = Math.min(dist * 0.6, 34);
      look.set(X(eye.lat + fl * ahead), 0, eye.d + fd * ahead);
    }
    const k = this.camReady ? 1 - Math.exp(-dt * (this.fly && !this.fly.done ? 8 : 3.5)) : 1;
    this.camReady = true;
    this.camPos.lerp(want, k);
    this.camLook.lerp(look, k);
    const aspect = w > 0 && h > 0 ? w / h : 1;
    const fov = aspect < 0.8 ? 60 : 52;
    if (Math.abs(camera.aspect - aspect) > 0.001 || camera.fov !== fov || camera.far < 900) {
      camera.aspect = aspect;
      camera.fov = fov;
      camera.far = 1200;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    // Shadows near where we're looking.
    this.sun.target.position.set(X(pos.lat), 0, pos.d);
    this.sun.position.set(X(pos.lat) + 10, 30, pos.d - 14);
  }

  dispose() {
    disposeTree(this.root);
  }
}
