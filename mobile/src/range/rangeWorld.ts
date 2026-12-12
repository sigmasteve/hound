import * as THREE from 'three';
import { drawFlag, drawSign } from '../components/lanes/ledBoard';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { clubAngle, makeGolfer, type Golfer } from '../three/golfer3d';
import type { GolferPref } from '../three/golferPref';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { DECK_Y, FAR_YD, HALF_W_YD, TARGET_COLORS, flightAt, flightTimes, restPose, type RangeLevel } from './rangeGeom';
import { grassTexture, matTexture, netTexture, roughTexture, turfTexture, wallTexture } from './rangeTex';
import { barkTint, boxUV, concrete, faceMat, feltTint, groundTint, leafTint, padTint, tintTex, woodTint, type Tint } from '../three/texKit';
import type { RangeFlight, RangeTarget } from './rangeApi';

// Hound Range in 3D, the flagship (on a 1.3.0 build, HAS_3D; plain three.js
// behind Range3D.tsx's lazy require; Steve, Dec 2026: "a flagship game with
// good depth for the holes, and maybe some texture as well"). A sunny range
// seen from behind your hound in its bay. Yards are world units: z down the
// range, y up, and a yard right is -x (the camera looks down +z).
//
//   the targets  real bowls sunk into the grass (the fairway has a hole
//                for each): a raised lip in the target's colour, the
//                rings painted down the slopes (outer, middle, the bull)
//                to a cup in the middle, a flagstick in the cup with its
//                yards in LED dots. A ball that stops in one rolls down
//                its slope (surfaceY). Scoring is the server's, by the
//                flat distance from the middle, so the rings sit where
//                range_where says they are.
//   texture      mown grass with blades (rangeTex.ts, made on the phone),
//                turf on the targets, the bay's rubber mat, painted
//                partitions, net mesh down both sides, the back wall's
//                panels, a sky that fades to the horizon, hills and trees.
//   the level    the ground floor, or the upper deck (DECK_Y up: a slab on
//                pillars, a rail, the bays either side); the ball starts up
//                there and falls to the range. Only the picture.
//   the camera   rests where rangeGeom's restPose(level) says (the
//                screen reads a drag through the same numbers), rides
//                behind the ball in flight and settles over where it stops.

export interface RangeSponsor3D {
  color: string;
  sign: string;
  target: number | null;
  wall: boolean;
  // What their target multiplies by (range_config.sponsor_mult), for its flag.
  mult?: number;
}

export interface RangeView3D {
  aim: { d: number; x: number } | null;
  play: { flight: RangeFlight; at: number; golden: boolean } | null;
  marks: { d: number; x: number }[];
  lit: number | null;
  next: number | null;
  flash: number | null;
  goldenNext: boolean;
  // The club in hand (the caddie's pick, or yours).
  club: 'wedge' | 'iron' | 'driver';
  // A finger is pulling to aim: the camera rises and moves in toward the
  // spot (Steve, Dec 2026: "zoom in, a little, while aiming ... at least
  // have the camera overhead a little"), then eases back for the swing.
  aiming?: boolean;
}

const SKY_TOP = '#5fb4f0';
// The bay's partitions: waist high and short.
const PART_H = 1.15;
const PART_D = 4.2;
const PART_Z = 0.1;
const SKY_LOW = '#d6eefc';
const v3 = (p: [number, number, number]) => new THREE.Vector3(p[0], p[1], p[2]);
// The bay building's surfaces (three/texKit.ts; Steve, Dec 2026: texturing
// the 3D games). texKit sizes its tinted tiles in metres and concrete in
// feet; the range is in yards.
const YD_M = 0.9144;
const tintYd = (t: Tint, color: string, w: number, h: number, rough = 0.9) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, map: tintTex(t.map, (w * YD_M) / t.m, (h * YD_M) / t.m) });
// A box in yards with texture coordinates to its size, one per tile of t
// (boxUV), and a material for it with no repeat of its own.
const boxYd = (t: Tint, w: number, h: number, d: number) => boxUV(new THREE.BoxGeometry(w, h, d), t.m / YD_M);
const tileMat = (t: Tint, color: string, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough, map: tintTex(t.map, 1, 1) });
// Concrete on a box in yards, each face fitted (texKit's feet).
const concreteBox = (w: number, h: number, d: number, color = '#c9ccd0') => {
  const f = (a: number, b: number) => faceMat(concrete(), a * 3, b * 3, { color, roughness: 0.95 });
  const x = f(d, h);
  const y = f(w, d);
  const z = f(w, h);
  return [x, x, y, y, z, z];
};

// A target's bowl, by the share of its radius out from the middle (r / R):
// the cup at the bottom, the slopes up to the lip, the lip, then down the
// outside to the grass at 1.25.
export const OUTER = 1.25;
export function bowlDims(R: number) {
  return { depth: 0.8 + R * 0.09, lip: 0.3 + R * 0.03, cup: Math.max(0.35, R * 0.09) };
}
export function bowlY(R: number, k: number): number {
  const { depth, lip, cup } = bowlDims(R);
  const c = cup / R;
  if (k <= c) return -depth;
  if (k <= 1) {
    const t = (k - c) / (1 - c);
    return -depth + (depth + lip) * Math.pow(t, 1.7);
  }
  if (k <= 1.06) return lip;
  if (k <= OUTER) {
    const t = (k - 1.06) / (OUTER - 1.06);
    return lip * (1 - t * t * (3 - 2 * t));
  }
  return 0;
}

export class RangeWorld {
  root = new THREE.Group();
  sky = SKY_LOW;
  private targets: RangeTarget[];
  private hound: Hound3D;
  private houndClub = new THREE.Group();
  private bay = new THREE.Group();
  // A person in place of your hound, when that's the pick (golferPref.ts).
  private person: Golfer | null = null;
  private personKey = 'hound';
  private ball: THREE.Mesh;
  private ballMat: THREE.MeshStandardMaterial;
  private shadow: THREE.Mesh;
  private trail: THREE.Line;
  private trailPts: THREE.Vector3[] = [];
  private aimDots: THREE.Mesh[] = [];
  private aimRing: THREE.Mesh;
  private glows = new Map<number, THREE.Mesh>();
  private flags = new Map<number, THREE.Group>();
  // Each flag's sign width, to keep it readable from afar.
  private flagH = new Map<number, number>();
  private flagPos = new THREE.Vector3();
  private marks = new THREE.Group();
  private marksKey = '';
  private level: RangeLevel;
  private lift: number;
  private camPos: THREE.Vector3;
  private camLook: THREE.Vector3;
  private t = 0;
  private shared: THREE.BufferGeometry[] = [];
  private golden: string;
  // The sponsor's hot air balloon over the range, drifting (Steve, Dec 2026).
  private balloon: THREE.Group | null = null;

  constructor(look: HoundLook, targets: RangeTarget[], sponsor: RangeSponsor3D | null, level: RangeLevel = 'ground') {
    const R = this.root;
    this.level = level;
    this.lift = level === 'deck' ? DECK_Y : 0;
    this.camPos = v3(restPose(level).pos);
    this.camLook = v3(restPose(level).look);
    this.targets = targets;
    this.golden = sponsor?.color ?? '#ffcf3a';
    R.add(new THREE.HemisphereLight('#eaf6ff', '#4f7d3e', 1.35));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.1);
    sun.position.set(-24, 40, -14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 90 });
    sun.target.position.set(0, 0, 2);
    R.add(sun, sun.target);

    this.skyDome();

    // The fairway with a hole for each target, and the rough around it.
    const len = FAR_YD + 30;
    const shape = new THREE.Shape();
    shape.moveTo(-HALF_W_YD, 20);
    shape.lineTo(HALF_W_YD, 20);
    shape.lineTo(HALF_W_YD, -len);
    shape.lineTo(-HALF_W_YD, -len);
    shape.closePath();
    for (const t of targets) {
      const hole = new THREE.Path();
      // Shape coords (sx, sy) lie at world (sx, 0, -sy) once laid flat.
      hole.absarc(-t.x, -t.yd, t.r * OUTER, 0, Math.PI * 2, false);
      shape.holes.push(hole);
    }
    const grassTex = grassTexture(25, 25);
    grassTex.repeat.set(1 / 25, 1 / 25);
    const fairway = new THREE.Mesh(new THREE.ShapeGeometry(shape, 48), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 }));
    fairway.rotation.x = -Math.PI / 2;
    fairway.receiveShadow = true;
    R.add(fairway);
    const roughTex = roughTexture(700);
    roughTex.repeat.set(1 / 12, 1 / 12);
    // Around the fairway, not under it (the bowls go below the grass).
    const roughShape = new THREE.Shape();
    roughShape.moveTo(-350, 150);
    roughShape.lineTo(350, 150);
    roughShape.lineTo(350, -550);
    roughShape.lineTo(-350, -550);
    roughShape.closePath();
    const cut = new THREE.Path();
    cut.moveTo(-HALF_W_YD, 20);
    cut.lineTo(-HALF_W_YD, -len);
    cut.lineTo(HALF_W_YD, -len);
    cut.lineTo(HALF_W_YD, 20);
    cut.closePath();
    roughShape.holes.push(cut);
    const rough = new THREE.Mesh(new THREE.ShapeGeometry(roughShape), new THREE.MeshStandardMaterial({ map: roughTex, roughness: 1 }));
    rough.rotation.x = -Math.PI / 2;
    rough.position.y = -0.03;
    R.add(rough);
    // Yardage lines across the fairway every 25 yards, the 50s stronger;
    // the screen labels them down both edges (Steve, Dec 2026: "i cannot
    // see the distance markers ... add distance on the sides").
    const lineMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false });
    const faintMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.18, depthWrite: false });
    for (let d = 25; d <= 200; d += 25) {
      const ln = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W_YD * 2, 0.3 + d / 400), d % 50 === 0 ? lineMat : faintMat);
      ln.rotation.x = -Math.PI / 2;
      ln.position.set(0, 0.015, d);
      R.add(ln);
    }

    // The nets: posts and a diamond mesh.
    const post = new THREE.CylinderGeometry(0.22, 0.28, 18, 8);
    this.shared.push(post);
    const postMat = new THREE.MeshStandardMaterial({ color: '#dfe5ea', roughness: 0.4, metalness: 0.3 });
    const netMat = new THREE.MeshBasicMaterial({ map: netTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false });
    for (const side of [-1, 1]) {
      for (let d = -5; d <= FAR_YD; d += 30) {
        const p = new THREE.Mesh(post, postMat);
        p.position.set(side * HALF_W_YD, 9, d);
        R.add(p);
      }
      const net = new THREE.Mesh(new THREE.PlaneGeometry(FAR_YD + 5, 18), netMat);
      net.rotation.y = Math.PI / 2;
      net.position.set(side * HALF_W_YD, 9, FAR_YD / 2);
      R.add(net);
    }

    // The back wall: HOUND RANGE in the middle, the sponsor's boards either side.
    const wallTex = wallTexture();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(HALF_W_YD * 2 + 10, 10, 1.5), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8 }));
    wall.position.set(0, 5, FAR_YD + 2);
    R.add(wall);
    R.add(this.sign('HOUND RANGE', '#ffd23f', 26, [0, 5.4, FAR_YD + 1.1]));
    if (sponsor?.wall) {
      for (const sx of [-1, 1]) R.add(this.sign(sponsor.sign, '#ffffff', 22, [sx * 26, 5.4, FAR_YD + 1.1], undefined, sponsor.color));
      // The back wall is 235 yards off and the far flags stand in front of
      // it, so in 3D the name also flies over the range on a hot air
      // balloon, a banner under its basket (Steve, Dec 2026: "the 2D
      // version does a good job at displaying the sponsor names. The 3D
      // version isn't really clear. Can we add a hot air balloon").
      this.balloon = this.makeBalloon(sponsor);
      R.add(this.balloon);
    }
    // Hills and trees behind it.
    const hillMat = tintYd(groundTint(), '#6aa85e', 120, 40, 1);
    for (let i = 0; i < 6; i++) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(60 + (i % 3) * 18, 18, 10), hillMat);
      hill.scale.y = 0.28;
      hill.position.set(-170 + i * 68, -6, FAR_YD + 70 + (i % 2) * 30);
      R.add(hill);
    }
    const cone = new THREE.ConeGeometry(4, 14, 7);
    const trunk = new THREE.CylinderGeometry(0.5, 0.7, 3, 6);
    this.shared.push(cone, trunk);
    // Leaves and bark (texKit's tinted surfaces) on the cone's own UVs:
    // round it (25 yards) and up it (14).
    const treeMats = [tintYd(leafTint(), '#3b8c49', 25, 14, 1), tintYd(leafTint(), '#4a9c55', 25, 14, 1)];
    const bark = tintYd(barkTint(), '#7a5634', 4, 3, 1);
    for (let i = 0; i < 26; i++) {
      const g = new THREE.Group();
      const top = new THREE.Mesh(cone, treeMats[i % 2]);
      top.position.y = 9;
      const tr = new THREE.Mesh(trunk, bark);
      tr.position.y = 1.5;
      g.add(top, tr);
      g.position.set(-84 + i * 6.7, 0, FAR_YD + 10 + ((i * 13) % 11));
      g.scale.setScalar(0.9 + ((i * 17) % 5) / 7);
      R.add(g);
    }
    // Trees down the sides past the nets, for depth.
    for (const side of [-1, 1]) {
      for (let d = 10; d < FAR_YD; d += 22) {
        const g = new THREE.Group();
        const top = new THREE.Mesh(cone, treeMats[(d / 22) % 2 | 0]);
        top.position.y = 9;
        const tr = new THREE.Mesh(trunk, bark);
        tr.position.y = 1.5;
        g.add(top, tr);
        g.position.set(side * (HALF_W_YD + 10 + ((d * 7) % 9)), 0, d);
        R.add(g);
      }
    }

    // Real blades of grass up close (the texture can't hold up there),
    // swaying in the breeze in the shader.
    this.blades();

    // The targets.
    const turf = turfTexture();
    for (const t of targets) this.target(t, sponsor, turf);

    // The bay: the rubber mat, painted partitions, a roof edge, your hound,
    // all lifted onto the upper deck when that's the level.
    const bay = this.bay;
    bay.position.y = this.lift;
    R.add(bay);
    if (this.lift > 0) this.deck(bay);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(5, 0.08, 5), new THREE.MeshStandardMaterial({ map: matTexture(), roughness: 0.95 }));
    mat.position.set(0, 0.04, 0.5);
    mat.receiveShadow = true;
    bay.add(mat);
    // The hitting mat on the rubber, like a real range's (Steve, Dec 2026:
    // "put a little textured mat, like on driving ranges"): a strip of
    // bristly turf, lighter than the rubber, on a dark edge, the tee in it.
    const edge = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 1.96), new THREE.MeshStandardMaterial({ color: '#173b22', roughness: 0.9 }));
    edge.position.set(-0.08, 0.1, 0.15);
    edge.receiveShadow = true;
    bay.add(edge);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 1.8), tintYd(feltTint(), '#6cc35e', 1.2, 1.8, 1));
    strip.position.set(-0.08, 0.11, 0.15);
    strip.receiveShadow = true;
    bay.add(strip);
    // Wooden partitions (texKit's wood, the planks along them) under a padded cap.
    const partMat = tileMat(woodTint(), '#d6a774', 0.7);
    const capMat = tileMat(padTint(), '#2f6b3a', 0.8);
    // Low partitions, waist high and short, so the field shows past them
    // (Steve, Dec 2026: "lower the walls of the bay and show more of the field").
    for (const sx of [-1, 1]) {
      const part = new THREE.Mesh(boxYd(woodTint(), 0.2, PART_H, PART_D), partMat);
      part.position.set(sx * 3.6, PART_H / 2, PART_Z);
      part.castShadow = true;
      bay.add(part);
      const cap = new THREE.Mesh(boxYd(padTint(), 0.32, 0.14, PART_D + 0.1), capMat);
      cap.position.set(sx * 3.6, PART_H + 0.05, PART_Z);
      bay.add(cap);
    }
    const tee = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.02, 0.14, 8), new THREE.MeshStandardMaterial({ color: '#f2e6c9' }));
    tee.position.set(0, 0.13, 0);
    bay.add(tee);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.25, 0.42, 14, 1, true), new THREE.MeshStandardMaterial({ color: '#e34b4b', roughness: 0.6, side: THREE.DoubleSide }));
    bucket.position.set(-1.6, 0.29, -0.6);
    bay.add(bucket);
    const ballGeo = new THREE.SphereGeometry(0.12, 10, 8);
    this.shared.push(ballGeo);
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(ballGeo, white);
      b.position.set(-1.6 + Math.cos(i * 2.4) * 0.15, 0.46 + (i % 2) * 0.06, -0.6 + Math.sin(i * 2.4) * 0.15);
      bay.add(b);
    }
    this.hound = makeHound3D(look);
    this.hound.g.scale.setScalar(0.5);
    // Left of the tee (screen left is +x), facing it, side-on like a golfer.
    this.hound.g.position.set(0.95, 0.08, 0.1);
    this.hound.g.rotation.y = -Math.PI / 2;
    // Its club, held like Golf 3D's hound holds one.
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 8), new THREE.MeshStandardMaterial({ color: '#c9ccd6', roughness: 0.3 }));
    shaft.position.y = -0.8;
    const cHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.34), new THREE.MeshStandardMaterial({ color: '#3a3a44', roughness: 0.4 }));
    cHead.position.set(0, -1.6, 0.1);
    this.houndClub.add(shaft, cHead);
    this.houndClub.position.set(0.32, 1.45, 0.75);
    this.houndClub.rotation.x = -0.55;
    this.hound.rig.add(this.houndClub);
    this.hound.g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    bay.add(this.hound.g);

    // The ball, its shadow and its trail.
    this.ballMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, emissive: '#000000' });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), this.ballMat);
    this.ball.castShadow = true;
    R.add(this.ball);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.14, 14), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    R.add(this.shadow);
    this.trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
    R.add(this.trail);

    // The aim: dots from the tee and a ring where it stops.
    const dot = new THREE.SphereGeometry(0.12, 8, 6);
    this.shared.push(dot);
    const dotMat = new THREE.MeshBasicMaterial({ color: '#fff7a8' });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(dot, dotMat);
      m.visible = false;
      this.aimDots.push(m);
      R.add(m);
    }
    this.aimRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32), new THREE.MeshBasicMaterial({ color: '#fff7a8', side: THREE.DoubleSide, depthTest: false, transparent: true }));
    this.aimRing.rotation.x = -Math.PI / 2;
    this.aimRing.renderOrder = 5;
    this.aimRing.visible = false;
    R.add(this.aimRing);
    R.add(this.marks);
  }

  // About 14,000 blades from beside the bay to 30 yards out, one draw call;
  // each sways by its own phase (the vertex shader, time in uTime).
  private bladeTime = { value: 0 };
  private blades() {
    const blade = new THREE.BufferGeometry();
    // A thin tapered blade: two triangles, 0.09 yd wide, the tip at y = 1.
    blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.045, 0, 0, 0.045, 0, 0, 0.02, 0.55, 0, -0.045, 0, 0, 0.02, 0.55, 0, 0, 1, 0], 3));
    blade.computeVertexNormals();
    this.shared.push(blade);
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide });
    const time = this.bladeTime;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.45;
          float sway = sin(uTime * 1.6 + ph) * 0.12 + sin(uTime * 3.1 + ph * 1.7) * 0.04;
          transformed.x += sway * position.y * position.y;
          transformed.z += sway * 0.5 * position.y * position.y;`,
        );
    };
    const COUNT = 14000;
    const mesh = new THREE.InstancedMesh(blade, mat, COUNT);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let n = 0;
    while (n < COUNT) {
      const z = -4 + Math.pow(rnd(), 1.6) * 34;
      const x = (rnd() * 2 - 1) * (10 + z * 0.6);
      // Not on the mat, the bowl of the 25, or under the partitions.
      if (Math.abs(x) < 2.8 && z < 3.2) continue;
      if (this.targets.some((t) => Math.hypot(z - t.yd, -x - t.x) < t.r * OUTER + 0.3)) continue;
      const h = 0.16 + rnd() * 0.16;
      e.set((rnd() - 0.5) * 0.5, rnd() * Math.PI, (rnd() - 0.5) * 0.5);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1 + rnd() * 0.4, h, 1));
      mesh.setMatrixAt(n, m);
      const stripe = Math.floor((z + 20) / 12.5) % 2 === 0;
      c.setHSL(0.27 + (rnd() - 0.5) * 0.04, 0.48 + rnd() * 0.12, (stripe ? 0.4 : 0.35) + rnd() * 0.08);
      mesh.setColorAt(n, c);
      n++;
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  // Who swings: your hound, or a person (a person's height, 1.95 yards),
  // standing at the club's reach left of the tee, facing it.
  setGolfer(p: GolferPref) {
    const key = p.kind === 'hound' ? 'hound' : `${p.kind}:${p.tone}`;
    if (key === this.personKey) return;
    this.personKey = key;
    if (this.person) {
      this.bay.remove(this.person.g);
      disposeTree(this.person.g);
      this.person = null;
    }
    if (p.kind !== 'hound') {
      this.person = makeGolfer(p.tone, p.kind);
      this.person.g.scale.setScalar(1.95);
      this.person.g.rotation.y = -Math.PI / 2;
      this.bay.add(this.person.g);
    }
    this.hound.g.visible = !this.person;
  }

  // The upper deck: a slab on pillars under the bay, a rail along its front,
  // the next bays' partitions either side, and the ground floor's roof edge.
  private deck(bay: THREE.Group) {
    const lift = this.lift;
    // Concrete, each face fitted (texKit's), and a padded fascia in the bay's green.
    const slab = new THREE.Mesh(new THREE.BoxGeometry(60, 0.6, 9), concreteBox(60, 0.6, 9));
    slab.position.set(0, -0.3, -1.3);
    slab.receiveShadow = true;
    bay.add(slab);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(60, 1.2, 0.3), tintYd(padTint(), '#2f6b3a', 60, 1.2, 0.8));
    fascia.position.set(0, -0.6, 3.2);
    bay.add(fascia);
    const pillar = new THREE.BoxGeometry(0.6, lift, 0.6);
    this.shared.push(pillar);
    const pillarMats = concreteBox(0.6, lift, 0.6, '#bfc3c8');
    for (let x = -24; x <= 24; x += 8) {
      const pl = new THREE.Mesh(pillar, pillarMats);
      pl.position.set(x, -lift / 2, 2.6);
      bay.add(pl);
    }
    // The rail: a top bar and posts, low enough to see over.
    const railMat = new THREE.MeshStandardMaterial({ color: '#dfe5ea', roughness: 0.4, metalness: 0.4 });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 60, 8), railMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.95, 3.15);
    bay.add(bar);
    const rp = new THREE.CylinderGeometry(0.04, 0.04, 0.95, 6);
    this.shared.push(rp);
    for (let x = -29; x <= 29; x += 1.5) {
      if (Math.abs(x) < 1.6) continue;
      const pst = new THREE.Mesh(rp, railMat);
      pst.position.set(x, 0.47, 3.15);
      bay.add(pst);
    }
    // The next bays along, with their own buckets.
    const partMat = tileMat(woodTint(), '#d6a774', 0.7);
    const capMat = tileMat(padTint(), '#2f6b3a', 0.8);
    for (const x of [-10.8, -18, 10.8, 18]) {
      const cap = new THREE.Mesh(boxYd(padTint(), 0.32, 0.14, PART_D + 0.1), capMat);
      cap.position.set(x, PART_H + 0.05, PART_Z);
      bay.add(cap);
      const part = new THREE.Mesh(boxYd(woodTint(), 0.2, PART_H, PART_D), partMat);
      part.position.set(x, PART_H / 2, PART_Z);
      bay.add(part);
    }
  }

  // A sky that fades from blue overhead to pale at the horizon.
  private skyDome() {
    const geo = new THREE.SphereGeometry(600, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const top = new THREE.Color(SKY_TOP);
    const low = new THREE.Color(SKY_LOW);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = Math.pow(Math.max(0, pos.getY(i) / 600), 0.6);
      const c = low.clone().lerp(top, k);
      cols.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    dome.position.set(0, -10, 100);
    this.root.add(dome);
  }

  // A hot air balloon in the sponsor's colour: an envelope of gores, the
  // sponsor's colour and white, a skirt, a wicker basket on its ropes and,
  // hanging under it, a banner with their name as wide as can be read from
  // the bay. It stands high over the far half of the range, in the sky
  // either camera sees above the targets, and drifts (step()).
  private makeBalloon(sponsor: RangeSponsor3D): THREE.Group {
    const g = new THREE.Group();
    const R = 11;
    // A balloon's shape: rounder up top, narrowing down to the skirt.
    const shape = new THREE.SphereGeometry(R, 24, 16);
    const sp = shape.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const y = sp.getY(i);
      const k = y < 0 ? 1 - 0.38 * Math.pow(-y / R, 1.6) : 1;
      sp.setXYZ(i, sp.getX(i) * k, y * 1.12, sp.getZ(i) * k);
    }
    // Gores: 12 stripes round, the sponsor's colour and white, each face
    // one colour (shared corners would blur them together).
    const env = shape.toNonIndexed();
    shape.dispose();
    const ep = env.attributes.position;
    const ec = new Float32Array(ep.count * 3);
    const main = new THREE.Color(sponsor.color);
    const white = new THREE.Color('#fbfbf6');
    for (let f = 0; f < ep.count; f += 3) {
      const cx = (ep.getX(f) + ep.getX(f + 1) + ep.getX(f + 2)) / 3;
      const cz = (ep.getZ(f) + ep.getZ(f + 1) + ep.getZ(f + 2)) / 3;
      const gore = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (2 * Math.PI)) * 12) % 2;
      const c = gore ? white : main;
      for (let j = 0; j < 3; j++) ec.set([c.r, c.g, c.b], (f + j) * 3);
    }
    env.setAttribute('color', new THREE.BufferAttribute(ec, 3));
    env.computeVertexNormals();
    const skirt = new THREE.CylinderGeometry(R * 0.36, R * 0.22, 3, 16, 1, true);
    const basket = new THREE.BoxGeometry(3.4, 2.6, 3.4);
    this.shared.push(env, skirt, basket);
    const envelope = new THREE.Mesh(env, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
    envelope.position.y = R * 1.12;
    g.add(envelope);
    const sk = new THREE.Mesh(skirt, new THREE.MeshStandardMaterial({ color: main.clone().multiplyScalar(0.7), roughness: 0.8, side: THREE.DoubleSide }));
    sk.position.y = 1.2 - R * 0.05;
    g.add(sk);
    const bk = new THREE.Mesh(basket, new THREE.MeshStandardMaterial({ color: '#8a5a2b', roughness: 1 }));
    bk.position.y = -6.4;
    g.add(bk);
    // Ropes from the skirt to the basket's corners, and down to the banner.
    const ropes: THREE.Vector3[] = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ropes.push(new THREE.Vector3(sx * R * 0.22, 0, sz * R * 0.22), new THREE.Vector3(sx * 1.6, -5.1, sz * 1.6));
    }
    const px = drawSign(sponsor.sign.toUpperCase(), sponsor.color, '#ffffff', true);
    const bh = 6.4;
    const bw = Math.min(48, (bh * px.w) / px.h);
    const bannerY = -11.6;
    ropes.push(new THREE.Vector3(-1.6, -7.7, -1.6), new THREE.Vector3(-bw / 2 + 0.8, bannerY + bh / 2, -0.2));
    ropes.push(new THREE.Vector3(1.6, -7.7, -1.6), new THREE.Vector3(bw / 2 - 0.8, bannerY + bh / 2, -0.2));
    const rope = new THREE.BufferGeometry().setFromPoints(ropes);
    this.shared.push(rope);
    g.add(new THREE.LineSegments(rope, new THREE.LineBasicMaterial({ color: '#3b2a1a' })));
    const bannerGeo = new THREE.PlaneGeometry(bw, bh);
    this.shared.push(bannerGeo);
    const banner = new THREE.Mesh(bannerGeo, new THREE.MeshBasicMaterial({ map: ledTexture(px), toneMapped: false, side: THREE.DoubleSide }));
    banner.rotation.y = Math.PI;
    banner.position.set(0, bannerY, -0.2);
    g.add(banner);
    g.position.set(0, 38, 170);
    return g;
  }

  private sign(text: string, fg: string, width: number, at: [number, number, number], height?: number, bg = '#07040f') {
    const px = drawSign(text, bg, fg, true);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height ?? (width * px.h) / px.w),
      new THREE.MeshBasicMaterial({ map: ledTexture(px), toneMapped: false }),
    );
    mesh.position.set(at[0], at[1], at[2]);
    mesh.rotation.y = Math.PI;
    return mesh;
  }

  // A sunk target: the bowl (a lathe of bowlY) with its rings in vertex
  // colours over the turf, the cup, and a flagstick with its yards.
  private target(t: RangeTarget, sponsor: RangeSponsor3D | null, turf: THREE.Texture) {
    const g = new THREE.Group();
    g.position.set(-t.x, 0, t.yd);
    const mine = sponsor?.target === t.yd;
    const col = new THREE.Color(mine ? sponsor!.color : TARGET_COLORS[t.yd] ?? '#ef5a5a');
    const dark = col.clone().multiplyScalar(0.72);
    const white = new THREE.Color('#f7f7f2');
    const { depth, cup } = bowlDims(t.r);
    const pts: THREE.Vector2[] = [];
    const N = 72;
    for (let i = 0; i <= N; i++) {
      const k = (cup / t.r) + (OUTER - cup / t.r) * (i / N);
      pts.push(new THREE.Vector2(k * t.r, bowlY(t.r, k)));
    }
    const geo = new THREE.LatheGeometry(pts, 64);
    const p = geo.attributes.position;
    const cols = new Float32Array(p.count * 3);
    const band = 0.18 / t.r + 0.012;
    for (let i = 0; i < p.count; i++) {
      const k = Math.hypot(p.getX(i), p.getZ(i)) / t.r;
      const c =
        k > 1.08 ? dark
        : k > 0.97 ? white
        : Math.abs(k - 2 / 3) < band || Math.abs(k - 1 / 3) < band ? white
        : k < 1 / 3 ? col.clone().lerp(white, 0.12)
        : k < 2 / 3 ? col.clone().multiplyScalar(0.9)
        : col;
      cols.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const turfMap = turf.clone();
    turfMap.repeat.set(Math.max(4, Math.round(t.r * 1.4)), 3);
    turfMap.needsUpdate = true;
    const bowl = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: turfMap, roughness: 0.85, side: THREE.DoubleSide }));
    bowl.receiveShadow = true;
    g.add(bowl);
    // The cup: a dark well at the bottom.
    const well = new THREE.Mesh(new THREE.CylinderGeometry(cup, cup, 1.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#1b1f24', roughness: 1, side: THREE.DoubleSide }));
    well.position.y = -depth - 0.6;
    g.add(well);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(cup, 24), new THREE.MeshBasicMaterial({ color: '#0d1013' }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -depth - 1.1;
    g.add(floor);
    // The glow for the lit target, the next one, a hit: a ring over the lip.
    const glow = new THREE.Mesh(
      new THREE.RingGeometry(t.r * 1.02, t.r * 1.3, 48),
      new THREE.MeshBasicMaterial({ color: '#fff27a', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = bowlDims(t.r).lip + 0.05;
    glow.visible = false;
    g.add(glow);
    this.glows.set(t.yd, glow);
    // The flagstick in the cup, its flag the yards (or the sponsor's name).
    const tall = 2.6 + t.yd * 0.03;
    const flag = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.06 + t.yd / 2500, 0.06 + t.yd / 2500, tall + depth, 6), new THREE.MeshStandardMaterial({ color: '#f4f4f4' }));
    stick.position.y = (tall - depth) / 2;
    flag.add(stick);
    // Dark yards on white, framed in the target's colour, tight round the
    // number so it fills the flag (Steve, Dec 2026: "Flags can be a little
    // larger with the number/distance on it ... make it so the contrast
    // sticks out").
    // The sponsor's target says what it's worth ("150 X2"); their name is on
    // the balloon, where it has room (a long name made the flag cover the
    // flags beside it).
    const label = mine ? `${t.yd} X${sponsor!.mult ?? 2}` : String(t.yd);
    const px = drawFlag(label, '#' + col.getHexString());
    const fh = 0.8 + t.yd * 0.008;
    const fw = (fh * px.w) / px.h;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), new THREE.MeshBasicMaterial({ map: ledTexture(px), toneMapped: false, side: THREE.DoubleSide }));
    sign.rotation.y = Math.PI;
    sign.position.set(fw / 2 - 0.05, tall - fh / 2, 0);
    flag.add(sign);
    g.add(flag);
    this.flags.set(t.yd, flag);
    this.flagH.set(t.yd, fh);
    this.root.add(g);
  }

  // The ground's height under a spot (yards), in a target's bowl or not.
  surfaceY(d: number, x: number): number {
    for (const t of this.targets) {
      const k = Math.hypot(d - t.yd, x - t.x) / t.r;
      if (k <= OUTER) return bowlY(t.r, k);
    }
    return 0;
  }

  step(dt: number, camera: THREE.PerspectiveCamera, view: RangeView3D, w: number, h: number) {
    this.t += dt;
    this.bladeTime.value = this.t;
    animateHound(this.hound, this.t, 0);
    // The swing: back and down before the ball leaves (SWING_LEAD), then
    // through to the finish.
    const playMs = view.play ? Date.now() - view.play.at : null;
    const lead = view.play ? flightTimes(view.play.flight).lead : 250;
    const phase = playMs == null ? null : playMs < lead ? (0.58 * Math.max(0, playMs)) / lead : Math.min(1, 0.58 + (0.42 * (playMs - lead)) / 600);
    if (this.person) {
      this.person.setClub(view.club);
      this.person.g.position.set(this.person.reach() * 1.95, 0.08, 0);
      this.person.pose(phase, this.t, false);
    } else {
      this.houndClub.rotation.z = phase == null ? Math.sin(this.t * 2) * 0.06 : -clubAngle(phase, false) * 0.6;
    }

    // Glows: the lit target, the next in Around the Range, a hit flashing.
    for (const [yd, m] of this.glows) {
      const on = yd === view.flash || yd === view.lit || yd === view.next;
      m.visible = on;
      if (on) (m.material as THREE.MeshBasicMaterial).opacity = yd === view.flash ? 0.6 + 0.4 * Math.sin(this.t * 14) : 0.45 + 0.25 * Math.sin(this.t * 3);
    }
    // The balloon drifts: a slow bob and a sway across, turning a little.
    if (this.balloon) {
      this.balloon.position.set(Math.sin(this.t * 0.07) * 6, 38 + Math.sin(this.t * 0.45) * 0.9, 170 + Math.sin(this.t * 0.05) * 4);
      this.balloon.rotation.y = Math.sin(this.t * 0.11) * 0.18;
    }
    // The flags wave a little, and grow with distance from the camera (up to
    // 4x, as Golf's pin does) so the far ones' yards still read.
    for (const [yd, f] of this.flags) {
      f.rotation.y = Math.sin(this.t * 1.3 + yd) * 0.08;
      f.getWorldPosition(this.flagPos);
      const dist = camera.position.distanceTo(this.flagPos);
      f.scale.setScalar(Math.max(1, Math.min(4, (dist * 0.03) / (this.flagH.get(yd) ?? 1.5))));
    }

    // Today's balls where they stopped (rebuilt only when they change).
    const key = view.marks.map((m) => `${m.d.toFixed(1)},${m.x.toFixed(1)}`).join(';');
    if (key !== this.marksKey) {
      this.marksKey = key;
      this.marks.clear();
      const geo = new THREE.SphereGeometry(0.3, 8, 6);
      this.shared.push(geo);
      const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.65 });
      for (const m of view.marks) {
        const s = new THREE.Mesh(geo, mat);
        s.position.set(-m.x, this.surfaceY(m.d, m.x) + 0.2, m.d);
        this.marks.add(s);
      }
    }

    // The ball: on the tee, or played back (rolling down a bowl's slope).
    const p = view.play;
    let bx = 0;
    let by = this.lift + 0.27;
    let bz = 0;
    let landed = false;
    let done = false;
    if (p) {
      const ms = Date.now() - p.at;
      const f = flightAt(p.flight, Math.max(0, ms), this.lift);
      bx = -f.x;
      bz = f.d;
      by = 0.12 + Math.max(f.h, 0) + (f.landed ? this.surfaceY(f.d, f.x) : f.h > 0.5 ? 0 : Math.max(0, this.surfaceY(f.d, f.x)));
      if (ms <= 0) by = this.lift + 0.27;
      landed = f.landed;
      done = f.done || ms > flightTimes(p.flight).total;
      const last = this.trailPts[this.trailPts.length - 1];
      if (!landed && (!last || last.distanceTo(new THREE.Vector3(bx, by, bz)) > 0.8)) {
        this.trailPts.push(new THREE.Vector3(bx, by, bz));
        if (this.trailPts.length > 160) this.trailPts.shift();
        this.trail.geometry.dispose();
        this.trail.geometry = new THREE.BufferGeometry().setFromPoints(this.trailPts);
      }
      this.ballMat.color.set(p.golden ? this.golden : '#ffffff');
      this.ballMat.emissive.set(p.golden ? this.golden : '#000000');
      this.ballMat.emissiveIntensity = p.golden ? 0.5 : 0;
    } else {
      if (this.trailPts.length) {
        this.trailPts = [];
        this.trail.geometry.dispose();
        this.trail.geometry = new THREE.BufferGeometry();
      }
      this.ballMat.color.set(view.goldenNext ? this.golden : '#ffffff');
      this.ballMat.emissive.set(view.goldenNext ? this.golden : '#000000');
      this.ballMat.emissiveIntensity = view.goldenNext ? 0.4 : 0;
    }
    this.ball.position.set(bx, by, bz);
    // Bigger the farther from the camera, so it reads down the range.
    const far = Math.max(1, camera.position.distanceTo(this.ball.position) / 14);
    this.ball.scale.setScalar(far);
    const onDeck = this.lift > 0 && bz < 3.2;
    this.shadow.position.set(bx, (onDeck ? this.lift : this.surfaceY(bz, -bx)) + 0.06, bz);
    this.shadow.scale.setScalar(far);
    this.shadow.visible = !p || !landed;

    // The aim line (only at rest).
    const aim = !p ? view.aim : null;
    this.aimRing.visible = !!aim;
    this.aimDots.forEach((m, i) => {
      m.visible = !!aim;
      if (!aim) return;
      // Farther apart down the range, so they're even on screen.
      const k = Math.pow((i + 1) / this.aimDots.length, 1.9);
      // From the tee (up on the deck, or on the mat) down to the spot.
      const up = this.lift * (1 - k) * (1 - k);
      m.position.set(-aim.x * k, 0.15 + up + Math.max(0, this.surfaceY(aim.d * k, aim.x * k)), aim.d * k);
      // One size on screen, near or far (Golf's fix: "the yellow line is also thick").
      m.scale.setScalar(Math.max(0.6, camera.position.distanceTo(m.position) * 0.045));
    });
    if (aim) {
      this.aimRing.position.set(-aim.x, this.surfaceY(aim.d, aim.x) + 0.12, aim.d);
      this.aimRing.scale.setScalar(1.2 + aim.d / 40);
    }

    // The camera: at rest, riding behind the ball, then over where it stops.
    const rest = restPose(this.level);
    let wantPos = v3(rest.pos);
    let wantLook = v3(rest.look);
    // Still on the tee (the swing): the camera holds, so you see it.
    const struck = playMs != null && playMs >= lead;
    if (!p && view.aim && view.aiming) {
      // Up and in toward the spot, looking down on it a little more.
      const a = view.aim;
      wantPos = new THREE.Vector3(-a.x * 0.3, rest.pos[1] + 5 + a.d * 0.05, rest.pos[2] + a.d * 0.38);
      wantLook = new THREE.Vector3(-a.x * 0.95, 0, a.d + 10);
    } else if (p && struck && !landed && !done) {
      wantPos = new THREE.Vector3(bx * 0.6, Math.max(rest.pos[1], by * 0.7 + 3.5), Math.max(rest.pos[2], bz - 18));
      wantLook = new THREE.Vector3(bx, by * 0.6, bz + 30);
    } else if (p && struck) {
      wantPos = new THREE.Vector3(bx * 0.8, 11, bz - 26);
      wantLook = new THREE.Vector3(bx, -0.5, bz + 1);
    }
    const k = 1 - Math.exp(-dt * (p ? 3.2 : 4));
    this.camPos.lerp(wantPos, k);
    this.camLook.lerp(wantLook, k);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    if (Math.abs(camera.aspect - w / h) > 0.001) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }

  dispose() {
    disposeTree(this.root);
    this.shared.forEach((g) => g.dispose());
  }
}
