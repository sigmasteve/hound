import * as THREE from 'three';
import { drawSign } from '../components/lanes/ledBoard';
import { ledTexture } from '../three/hound3d';
import { signLines, type YardProp } from './yardGlobals';

// The featured Global's prop on the driveway (0448, the design canvas's FG2):
// a garden globe on a pedestal, a putting green with its flag, a ball cart, or
// a yard sign with the game's name. Feet, standing on the ground at the
// group's origin, about the hound's height. No sponsor's name (Steve: "No
// sponsor name on the prop, yet").

const std = (c: string, r = 0.8, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });

export type GlobalProp = { g: THREE.Group; spin: THREE.Object3D | null };

// Land and sea painted on the sphere's vertices: no texture, so nothing to load.
function globeBall(r: number): THREE.Mesh {
  const geo = new THREE.SphereGeometry(r, 40, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const sea = new THREE.Color('#2f7fd6');
  const land = new THREE.Color('#58b25a');
  const ice = new THREE.Color('#eef4f8');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const lat = Math.asin(v.y);
    const lon = Math.atan2(v.z, v.x);
    const n = Math.sin(lon * 2 + 0.6) * Math.cos(lat * 3) + Math.sin(lon * 3.3 - lat * 2.1) * 0.6 + Math.cos(lon * 5.1 + lat * 4) * 0.25;
    const c = Math.abs(v.y) > 0.9 ? ice : n > 0.45 ? land : sea;
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 }));
  m.castShadow = true;
  return m;
}

function globe(): GlobalProp {
  const g = new THREE.Group();
  const stone = std('#cfc7b8', 0.9);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.25, 20), stone);
  foot.position.y = 0.125;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.5, 16), stone);
  post.position.y = 1;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.18, 20), stone);
  cap.position.y = 1.84;
  const brass = std('#c9a34a', 0.35, 0.7);
  // The tilted axis: the ball and its meridian ring turn on it.
  const axis = new THREE.Group();
  axis.position.y = 2.65;
  axis.rotation.z = 0.41;
  const spin = new THREE.Group();
  spin.add(globeBall(0.7));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.035, 8, 48), brass);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.8, 6), brass);
  axis.add(spin, ring, stem);
  [foot, post, cap].forEach((m) => (m.castShadow = true));
  g.add(foot, post, cap, axis);
  return { g, spin };
}

function green(): GlobalProp {
  const g = new THREE.Group();
  const fringe = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.1, 40), std('#3f8f3a', 0.95));
  fringe.scale.z = 0.72;
  fringe.position.y = 0.05;
  const turf = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.13, 40), std('#68c552', 0.7));
  turf.scale.z = 0.72;
  turf.position.y = 0.07;
  fringe.receiveShadow = turf.receiveShadow = true;
  const cupAt = new THREE.Vector3(0.55, 0.141, -0.2);
  const cup = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), std('#14181f', 1));
  cup.rotation.x = -Math.PI / 2;
  cup.position.copy(cupAt);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.6, 6), std('#f4f4f4', 0.5));
  stick.position.set(cupAt.x, 1.4, cupAt.z);
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.75, -0.22, 0, 0, -0.45, 0], 3));
  cloth.computeVertexNormals();
  const flagMat = std('#ffd25a', 0.7);
  flagMat.side = THREE.DoubleSide;
  const flag = new THREE.Mesh(cloth, flagMat);
  flag.position.set(cupAt.x, 2.68, cupAt.z);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), std('#ffffff', 0.4));
  ball.position.set(-0.7, 0.22, 0.35);
  stick.castShadow = flag.castShadow = ball.castShadow = true;
  g.add(fringe, turf, cup, stick, flag, ball);
  return { g, spin: flag };
}

function cart(): GlobalProp {
  const g = new THREE.Group();
  const wire = std('#9aa3ad', 0.4, 0.8);
  const W = 1.5, D = 0.95, y0 = 0.45, y1 = 1.35;
  const bar = (len: number, axis: 'x' | 'y' | 'z', x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 6), wire);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
  };
  // The basket: rims top and bottom, posts at the corners and along the sides.
  for (const y of [y0, (y0 + y1) / 2, y1]) {
    bar(W, 'x', 0, y, -D / 2);
    bar(W, 'x', 0, y, D / 2);
    bar(D, 'z', -W / 2, y, 0);
    bar(D, 'z', W / 2, y, 0);
  }
  for (const x of [-W / 2, -W / 6, W / 6, W / 2]) for (const z of [-D / 2, D / 2]) bar(y1 - y0, 'y', x, (y0 + y1) / 2, z);
  for (const x of [-W / 2, 0, W / 2]) bar(D, 'z', x, y0, 0);
  // Legs and wheels, and a handle out the back.
  for (const x of [-W / 2 + 0.1, W / 2 - 0.1]) for (const z of [-D / 2 + 0.05, D / 2 - 0.05]) {
    bar(y0 - 0.18, 'y', x, (y0 + 0.18) / 2, z);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 14), std('#2b2b30', 0.9));
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(x, 0.17, z);
    g.add(wheel);
  }
  bar(0.5, 'y', -W / 2 - 0.05, y1 + 0.25, -0.3);
  bar(0.5, 'y', -W / 2 - 0.05, y1 + 0.25, 0.3);
  bar(0.6, 'z', -W / 2 - 0.05, y1 + 0.5, 0);
  // The balls, poking over the top: a basketball, a soccer ball, a football.
  const bball = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 14), std('#e0742a', 0.75));
  bball.position.set(-0.32, y1 - 0.02, 0.05);
  const soccer = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), std('#f5f5f5', 0.6));
  (soccer.material as THREE.MeshStandardMaterial).flatShading = true;
  soccer.position.set(0.3, y1 - 0.08, -0.15);
  const foot = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 10), std('#7a4424', 0.7));
  foot.scale.set(1.5, 0.95, 0.95);
  foot.position.set(0.25, y1 + 0.12, 0.22);
  foot.rotation.z = 0.4;
  const lace = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.05), std('#ffffff', 0.6));
  lace.position.set(0, 0.29, 0);
  foot.add(lace);
  const stripes = std('#1c1c1c', 0.8);
  for (const r of [0, Math.PI / 2]) {
    const s = new THREE.Mesh(new THREE.TorusGeometry(0.362, 0.012, 6, 32), stripes);
    s.rotation.y = r;
    bball.add(s);
  }
  [bball, soccer, foot].forEach((m) => (m.castShadow = true));
  g.add(bball, soccer, foot);
  return { g, spin: null };
}

function sign(name: string): GlobalProp {
  const g = new THREE.Group();
  const wood = std('#8a6440', 0.95);
  for (const x of [-0.85, 0.85]) {
    const stake = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 0.12), wood);
    stake.position.set(x, 1.2, -0.11);
    stake.castShadow = true;
    g.add(stake);
  }
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 0.1), std('#f6f1e6', 0.8));
  board.position.y = 1.75;
  board.castShadow = true;
  // A purple band across the top: games.
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.26, 0.12), std('#7a5cc7', 0.7));
  band.position.y = 2.2;
  // The Global's name, on two lines when it's long (signLines).
  const lines = signLines(name);
  const faces: THREE.Mesh[] = [];
  const rowH = lines.length === 1 ? 0.75 : 0.4;
  lines.forEach((line, i) => {
    const px = drawSign(line.toUpperCase(), '#f6f1e6', '#2a2340', true);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, Math.min(rowH, (2.1 * px.h) / px.w)),
      new THREE.MeshBasicMaterial({ map: ledTexture(px), toneMapped: false }),
    );
    face.position.set(0, lines.length === 1 ? 1.65 : 1.84 - i * 0.4, 0.056);
    faces.push(face);
  });
  g.add(board, band, ...faces);
  return { g, spin: null };
}

export function buildGlobalProp(prop: YardProp, name: string): GlobalProp {
  if (prop === 'globe') return globe();
  if (prop === 'green') return green();
  if (prop === 'cart') return cart();
  return sign(name);
}
