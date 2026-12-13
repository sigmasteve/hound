import * as THREE from 'three';
import { RINGS, POCKETS } from './rampTarget';
import { drawSign } from '../lanes/ledBoard';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../../three/hound3d';
import type { HoundLook } from '../../fetchTrail/trailLooks';
import {
  B0, BALL_R, BL, BN, BX, BY, HOP_Z, HW, LANE_LEN, LANE_W, READY, REST_LOOK, REST_POS, SLOPE,
  ball3DAt, boardPt, camera3D, laneY, type Ball3D, type Roll3D, type V3,
} from './ramp3dGeom';

// Ramp Roll in 3D (Steve, Dec 2026: "build Ramp Roll 3D into the app";
// mock-up claude.ai/artifact/VTRzGvYgVKAkmHqV7yyHZ3): a skee-ball cabinet in
// a night arcade, plain three.js behind Ramp3D.tsx's lazy require (HAS_3D).
// The lane, the hop and the tilted board with the server's rings and
// pockets (RampArt's RINGS and POCKETS, ramp_land's own numbers), neon
// rails, the RAMP ROLL marquee and the score in LED dots, two more cabinets
// either side, your hound on a step beside the lane watching the ball.
// Every position comes from ramp3dGeom.ts; the server decides every ball.

export interface RampView {
  // A ball in your hand (FlickSurface draws it): the lane's own hides.
  holding: boolean;
  // The perk on the next ball.
  perk: 'hot' | 'big' | null;
  // The ball being played back, from when it started (ms, Date.now()).
  play: { roll: Roll3D; angle: number; speed: number; perk: 'hot' | 'big' | null; at: number } | null;
  // The ring to light up (the result).
  lit: number | null;
  // While you drag: the ring the live marker is on (0 off the rings).
  aimRing?: number | null;
  // The LED line: this game's score and the next ball.
  score: number;
  ballNo: number | null;
}

const RAIL_A = '#ff3d8b';
const RAIL_B = '#3de0ff';
const SKY = '#120a24';
const v3 = (p: V3) => new THREE.Vector3(p[0], p[1], p[2]);

function dataTex(w: number, h: number, px: (x: number, y: number) => [number, number, number], repeat?: [number, number]) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...px(x, y), 255], (y * w + x) * 4);
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.needsUpdate = true;
  return t;
}

export class RampWorld {
  root = new THREE.Group();
  sky = SKY;
  private ball: THREE.Mesh;
  private ballMat: THREE.MeshStandardMaterial;
  private glow: THREE.PointLight;
  private hound: Hound3D;
  private rings: { pts: number; m: THREE.MeshStandardMaterial; base: number }[] = [];
  private walls: { m: THREE.MeshBasicMaterial; color: string }[] = [];
  private score: THREE.Mesh;
  private scoreKey = '';
  private camPos = v3(REST_POS);
  private camLook = v3(REST_LOOK);
  private t = 0;
  private wallFlash = 0;
  private shared: THREE.BufferGeometry[] = [];

  constructor(look: HoundLook) {
    const R = this.root;
    R.add(new THREE.HemisphereLight('#b9a2ff', '#2a1b4a', 1.6));
    const key = new THREE.DirectionalLight('#fff1dc', 1.6);
    key.position.set(-3, 9, -2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 12, bottom: -2, near: 1, far: 30 });
    R.add(key);
    const spot = new THREE.PointLight('#ffd9a8', 6, 7, 1.4);
    spot.position.set(0, 3.2, 9.4);
    R.add(spot);

    // The room: carpet, the back wall, the Prize Counter sign and string lights.
    let s = 11;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const confetti: [number, number, number][] = [[255, 61, 139], [61, 224, 255], [255, 210, 63], [139, 111, 214]];
    const carpet = dataTex(32, 32, () => (rnd() < 0.12 ? confetti[Math.floor(rnd() * 4)] : [26, 16, 54]), [18, 18]);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: carpet, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 8;
    floor.receiveShadow = true;
    R.add(floor);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(40, 10), new THREE.MeshStandardMaterial({ color: '#241544', roughness: 1 }));
    back.position.set(0, 5, 14);
    back.rotation.y = Math.PI;
    R.add(back);
    R.add(this.sign('PRIZE COUNTER', '#3de0ff', 6, [0, 6.2, 13.9]));
    const bulb = new THREE.SphereGeometry(0.06, 8, 6);
    this.shared.push(bulb);
    ['#ff3d8b', '#ffd23f', '#3de0ff'].forEach((c, k) => {
      const m = new THREE.MeshBasicMaterial({ color: c });
      for (let i = k; i < 26; i += 3) {
        const b = new THREE.Mesh(bulb, m);
        b.position.set(-9 + i * 0.72, 7.1 - Math.sin((i / 25) * Math.PI) * 0.5, 13.8);
        R.add(b);
      }
    });

    // Your cabinet, and one either side.
    this.cabinet(0, RAIL_A, RAIL_B, true);
    this.cabinet(3.6, '#ffd23f', RAIL_A, false);
    this.cabinet(-3.6, RAIL_B, '#8b6fd6', false);
    this.score = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, 0.42), new THREE.MeshBasicMaterial({ toneMapped: false }));
    this.score.position.set(0, laneY(HOP_Z) + 3.0, HOP_Z + 0.09);
    this.score.rotation.y = Math.PI;
    R.add(this.score);

    // Your hound on a step beside the lane (screen left is +x).
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.9), new THREE.MeshStandardMaterial({ color: '#33225f', roughness: 0.6 }));
    step.position.set(1.12, 0.275, 2.2);
    step.receiveShadow = true;
    R.add(step);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.92), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
    edge.position.set(1.12, 0.55, 2.2);
    R.add(edge);
    this.hound = makeHound3D(look);
    this.hound.g.scale.setScalar(0.62);
    this.hound.g.position.set(1.08, 0.57, READY[2] + 0.9);
    this.hound.g.rotation.y = -0.45;
    R.add(this.hound.g);

    // The ball.
    this.ballMat = new THREE.MeshStandardMaterial({ color: '#c98a4a', roughness: 0.35, metalness: 0.1 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 28, 20), this.ballMat);
    this.ball.castShadow = true;
    this.glow = new THREE.PointLight('#ff7a2f', 0, 2.2);
    this.ball.add(this.glow);
    this.ball.position.copy(v3(READY));
    R.add(this.ball);
  }

  private sign(text: string, color: string, width: number, at: V3, height?: number) {
    const px = drawSign(text, '#07040f', color);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height ?? (width * px.h) / px.w),
      new THREE.MeshBasicMaterial({ map: ledTexture(px), toneMapped: false }),
    );
    mesh.position.set(at[0], at[1], at[2]);
    mesh.rotation.y = Math.PI;
    return mesh;
  }

  private cabinet(x: number, railA: string, railB: string, mine: boolean) {
    const g = new THREE.Group();
    g.position.x = x;
    const tilt = -Math.atan(SLOPE);
    const wood = dataTex(16, 1, (bx) => (bx % 2 ? [221, 178, 122] : [235, 200, 150]));
    const lane = new THREE.Mesh(new THREE.BoxGeometry(LANE_W, 0.08, LANE_LEN), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.72 }));
    lane.position.set(0, laneY(LANE_LEN / 2) - 0.04, LANE_LEN / 2);
    lane.rotation.x = tilt;
    lane.receiveShadow = true;
    g.add(lane);
    const body = new THREE.Mesh(new THREE.BoxGeometry(LANE_W + 0.5, 0.78, LANE_LEN), new THREE.MeshStandardMaterial({ color: '#2a1a52', roughness: 0.6 }));
    body.position.set(0, laneY(LANE_LEN / 2) - 0.47, LANE_LEN / 2);
    body.rotation.x = tilt;
    g.add(body);
    // Arrows and dots on the lane, like an arcade's.
    if (mine) {
      const tri = new THREE.Shape();
      tri.moveTo(0, 0.12);
      tri.lineTo(-0.09, -0.08);
      tri.lineTo(0.09, -0.08);
      const arrow = new THREE.ShapeGeometry(tri);
      const pink = new THREE.MeshBasicMaterial({ color: RAIL_A });
      for (const ax of [-0.35, 0, 0.35]) {
        const a = new THREE.Mesh(arrow, pink);
        a.rotation.x = -Math.PI / 2 + tilt;
        a.position.set(ax, laneY(5.9) + 0.005, 5.9);
        g.add(a);
      }
      const dotG = new THREE.CircleGeometry(0.035, 12);
      const cyan = new THREE.MeshBasicMaterial({ color: RAIL_B });
      for (const dx of [-0.45, -0.15, 0.15, 0.45]) {
        const d = new THREE.Mesh(dotG, cyan);
        d.rotation.x = -Math.PI / 2 + tilt;
        d.position.set(dx, laneY(6.9) + 0.005, 6.9);
        g.add(d);
      }
    }
    for (const sd of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.32, LANE_LEN + 2.6), new THREE.MeshStandardMaterial({ color: '#33225f', roughness: 0.5 }));
      rail.position.set(sd * (LANE_W / 2 + 0.1), laneY(LANE_LEN / 2) + 0.1, LANE_LEN / 2 + 1.3);
      rail.rotation.x = tilt;
      g.add(rail);
      const neon = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, LANE_LEN + 2.6), new THREE.MeshBasicMaterial({ color: sd < 0 ? railA : railB }));
      neon.position.set(sd * (LANE_W / 2 + 0.1), laneY(LANE_LEN / 2) + 0.28, LANE_LEN / 2 + 1.3);
      neon.rotation.x = tilt;
      g.add(neon);
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.2, 2.9), new THREE.MeshStandardMaterial({ color: '#2a1a52', roughness: 0.7 }));
      side.position.set(sd * (HW + 0.16), laneY(HOP_Z) + 1.45, HOP_Z + 1.45);
      g.add(side);
      const stripMat = new THREE.MeshBasicMaterial({ color: sd < 0 ? railA : railB });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 3.2, 0.04), stripMat);
      strip.position.set(sd * (HW + 0.23), laneY(HOP_Z) + 1.45, HOP_Z + 0.02);
      g.add(strip);
      if (mine) this.walls.push({ m: stripMat, color: sd < 0 ? railA : railB });
    }
    // The hop: a curved lip at the top of the lane.
    const lip = new THREE.Shape();
    lip.moveTo(0, 0);
    lip.quadraticCurveTo(0.42, 0, 0.5, 0.2);
    lip.lineTo(0.5, -0.2);
    lip.lineTo(0, -0.2);
    const hop = new THREE.Mesh(new THREE.ExtrudeGeometry(lip, { depth: LANE_W, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: '#d9b07a', roughness: 0.5 }));
    hop.rotation.y = Math.PI / 2;
    hop.position.set(LANE_W / 2, laneY(HOP_Z), HOP_Z - 0.5);
    g.add(hop);
    const pit = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, 0.1, 1.2), new THREE.MeshStandardMaterial({ color: '#07040f' }));
    pit.position.set(0, laneY(HOP_Z) - 0.25, HOP_Z + 0.4);
    g.add(pit);

    // The board, tilted back, the server's rings and pockets on it.
    const board = new THREE.Group();
    board.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(BX), v3(BY), v3(BN)));
    board.position.copy(v3(B0));
    g.add(board);
    const felt = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, BL), new THREE.MeshStandardMaterial({ color: '#221a3d', roughness: 0.95 }));
    felt.position.set(0, BL / 2, 0);
    felt.receiveShadow = true;
    board.add(felt);
    [...RINGS].reverse().forEach((r, i) => {
      const pts = [10, 20, 30, 40, 50][i];
      const th = 0.045;
      const cy = r.v * BL;
      const rx = r.ru * HW;
      const ry = r.rv * BL;
      const sh = new THREE.Shape();
      sh.absellipse(0, cy, rx + th, ry + th, 0, Math.PI * 2, false, 0);
      const hole = new THREE.Path();
      hole.absellipse(0, cy, rx, ry, 0, Math.PI * 2, true, 0);
      sh.holes.push(hole);
      // The cabinets either side are dim, so yours is the target that reads.
      const base = mine ? 0.3 : 0.06;
      const m = new THREE.MeshStandardMaterial({ color: r.color, emissive: new THREE.Color(r.color), emissiveIntensity: base, roughness: 0.3 });
      const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 40 }), m);
      rim.castShadow = true;
      board.add(rim);
      const band = new THREE.Mesh(new THREE.ShapeGeometry(sh, 40), new THREE.MeshStandardMaterial({ color: new THREE.Color(r.color).multiplyScalar(0.22), roughness: 1 }));
      band.position.z = 0.002;
      board.add(band);
      if (mine) {
        this.rings.push({ pts, m, base });
        const label = this.sign(String(pts), '#ffffff', 0.36, [0, 0, 0]);
        label.rotation.set(0, 0, 0);
        label.position.set(0, cy - ry + 0.1, 0.08);
        board.add(label);
      }
    });
    const cup = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ color: '#000' }));
    cup.scale.set(RINGS[0].ru * HW * 0.62, RINGS[0].rv * BL * 0.62, 1);
    cup.position.set(0, RINGS[0].v * BL, 0.08);
    board.add(cup);
    for (const p of POCKETS) {
      const m = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: new THREE.Color(railA), emissiveIntensity: 1.2 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 10, 32), m);
      ring.position.set(p.u * HW, p.v * BL, 0.05);
      board.add(ring);
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), new THREE.MeshBasicMaterial({ color: '#000' }));
      h.position.set(p.u * HW, p.v * BL, 0.04);
      board.add(h);
      if (mine) {
        this.rings.push({ pts: 100, m, base: 1.2 });
        const label = this.sign('100', '#ffffff', 0.4, [0, 0, 0]);
        label.rotation.set(0, 0, 0);
        label.position.set(p.u * HW, p.v * BL - 0.22, 0.06);
        board.add(label);
      }
    }
    // The net over the top, and the marquee.
    const net = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(HW * 2, 0.01, 3.2, 8, 1, 10)),
      new THREE.LineBasicMaterial({ color: '#8b7bb8', transparent: true, opacity: 0.35 }),
    );
    net.position.set(0, laneY(HOP_Z) + 3.05, HOP_Z + 1.4);
    g.add(net);
    g.add(this.sign('RAMP ROLL', mine ? railA : '#4a3a70', HW * 2 + 0.4, [0, laneY(HOP_Z) + 3.5, HOP_Z + 0.1], 0.62));
    this.root.add(g);
  }

  step(dt: number, camera: THREE.PerspectiveCamera, view: RampView, w: number, h: number) {
    this.t += dt;
    const now = Date.now();
    // The LED line.
    const key = `SCORE ${view.score}  BALL ${view.ballNo ?? '-'}`;
    if (key !== this.scoreKey) {
      this.scoreKey = key;
      const m = this.score.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.map = ledTexture(drawSign(key, '#07040f', '#ffd23f'));
      m.needsUpdate = true;
    }
    // The ball: in your hand (hidden), being played back, or waiting at the start.
    let b: Ball3D | null = null;
    const perk = view.play ? view.play.perk : view.perk;
    if (view.play) {
      b = ball3DAt(view.play.roll, view.play.angle, view.play.speed, now - view.play.at);
      this.ball.position.copy(v3(b.p));
      this.ball.rotation.x += (b.vel * dt) / BALL_R;
      if (b.wallHit) this.wallFlash = now + 250;
    } else {
      this.ball.position.copy(v3(READY));
    }
    this.ball.visible = !view.holding;
    this.ballMat.color.set(perk === 'hot' ? '#ff6a1f' : '#c98a4a');
    this.ballMat.emissive.set(perk === 'hot' ? '#ff4a00' : '#000000');
    this.ballMat.emissiveIntensity = perk === 'hot' ? 0.6 : 0;
    this.glow.intensity = perk === 'hot' ? 3 : 0;
    this.ball.scale.setScalar(perk === 'big' ? 1.25 : 1);
    // The ring that scored pulses; the wall flashes when it's hit.
    const pulse = 0.5 + 0.5 * Math.sin(now / 70);
    this.rings.forEach((r) => {
      if (view.lit != null && r.pts === view.lit) r.m.emissiveIntensity = 0.4 + 1.6 * pulse;
      else if (view.lit == null && view.aimRing != null && view.aimRing > 0 && r.pts === view.aimRing) r.m.emissiveIntensity = 1.6;
      else r.m.emissiveIntensity = r.base;
    });
    this.walls.forEach((x) => x.m.color.set(now < this.wallFlash ? '#ffffff' : x.color));
    // The camera.
    const c = camera3D(b, view.play?.roll.landing.u ?? 0, view.holding);
    const k = 1 - Math.exp(-dt * c.rate);
    this.camPos.lerp(v3(c.pos), k);
    this.camLook.lerp(v3(c.look), k);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    if (Math.abs(camera.aspect - w / h) > 0.001) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    // Your hound watches the ball and wags.
    const hp = this.hound.g.position;
    const bp = this.ball.position;
    this.hound.head.rotation.y = Math.max(-0.9, Math.min(0.9, Math.atan2(bp.x - hp.x, bp.z - hp.z) + 0.45)) * 0.8;
    animateHound(this.hound, this.t * (view.lit ? 2.5 : 1));
  }

  dispose() {
    disposeTree(this.root);
    this.shared.forEach((g) => g.dispose());
  }
}
