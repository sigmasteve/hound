import * as THREE from 'three';
import { drawSign } from '../components/lanes/ledBoard';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { barkTint, boxMats, boxUV, brick, concrete, faceMat, groundTint, leafTint, tintTex, woodTint } from '../three/texKit';

// Today as your hound's yard (0441; Steve, Dec 2026: "I want to add the Hound's
// yard with each category there"; "The Yard will have to be less child-like and
// more-realistic"; "Only 3D phones get this"; the design canvas's Yard1-4).
// Plain three.js, loaded only behind HAS_3D through Yard3D.tsx's lazy require.
//
// A back yard seen from the back door: a lawn with mown stripes, a wooden fence
// across the back with trees past it, the house's brick wall on the right with a
// hoop on it (Your games), an LED scoreboard on the fence (the Move board, a
// pennant for the league), the doghouse with the hound's name and the hound
// itself (Your hound), a friend's dog at the gate while you have a pair streak,
// and running shoes on the patio on a training day. Your day is drawn by the
// screen, over the sky.
//
// Feet: x to the right, y up, z toward the camera; the lawn's middle near the
// origin. The light follows the time of day (morning and day, evening, night:
// the window lit, the hound asleep). A tap is read with pick(); the screen puts
// its labels where screenOf() says; focus() moves the camera to a thing.

export type YardKey = 'day' | 'board' | 'games' | 'hound' | 'pair' | 'train';
export type YardTime = 'day' | 'evening' | 'night';

export interface YardFacts {
  name: string;
  look: HoundLook;
  // The Move board: your place today, of how many; the league's colour.
  place: number | null;
  people: number | null;
  pennant: string | null;
  // Turns waiting: the ball glows.
  turns: number;
  pair: boolean;
  train: boolean;
  time: YardTime;
}

// Where the camera rests, and where it goes for each thing.
// Closer and lower than at first (Steve's staging review, Dec 2026: half the
// picture was empty grass and the hound was tiny).
const REST = { pos: new THREE.Vector3(-1.5, 11.5, 29), look: new THREE.Vector3(-1, 5.5, -6) };
const FOCUS: Record<YardKey, { pos: THREE.Vector3; look: THREE.Vector3 }> = {
  day: { pos: new THREE.Vector3(0, 8, 30), look: new THREE.Vector3(0, 20, -12) },
  board: { pos: new THREE.Vector3(-3, 7.5, -3), look: new THREE.Vector3(-3, 6.5, -16) },
  games: { pos: new THREE.Vector3(0, 9, 5), look: new THREE.Vector3(11, 9.5, -4) },
  hound: { pos: new THREE.Vector3(-1, 6, 17), look: new THREE.Vector3(-4, 2.2, 2) },
  pair: { pos: new THREE.Vector3(-14, 5, -3), look: new THREE.Vector3(-18, 2, -15) },
  train: { pos: new THREE.Vector3(5, 6, 18), look: new THREE.Vector3(8, 0.3, 8.5) },
};
// Where each thing's label points: the top of the thing, so the label sits
// just over it.
const ANCHOR: Record<Exclude<YardKey, 'day'>, THREE.Vector3> = {
  board: new THREE.Vector3(-3, 10.4, -15.6),
  games: new THREE.Vector3(10.6, 14, -4),
  hound: new THREE.Vector3(-2.5, 3.7, 5),
  pair: new THREE.Vector3(-18, 2.6, -14.5),
  train: new THREE.Vector3(7.6, 1.4, 8.6),
};

const LIGHT: Record<YardTime, { skyTop: string; sky: string; hemiSky: string; hemiGround: string; hemi: number; sun: string; sunI: number; sunAt: [number, number, number]; grass: string; stripe: string; leaves: string }> = {
  day: { skyTop: '#4f93d8', sky: '#cfe6f7', hemiSky: '#d8ecff', hemiGround: '#5b7a43', hemi: 0.95, sun: '#fff4e0', sunI: 1.7, sunAt: [-18, 30, 14], grass: '#6aa253', stripe: '#86bb68', leaves: '#4f7d3c' },
  evening: { skyTop: '#5b6aa8', sky: '#f6bd8a', hemiSky: '#ffd9b0', hemiGround: '#4d5a32', hemi: 0.7, sun: '#ffb070', sunI: 1.2, sunAt: [-30, 10, 6], grass: '#5f8a45', stripe: '#759c55', leaves: '#4a6334' },
  night: { skyTop: '#0a1026', sky: '#2a3a66', hemiSky: '#3b4f86', hemiGround: '#141c18', hemi: 0.55, sun: '#9fb4ff', sunI: 0.6, sunAt: [16, 30, 10], grass: '#28442f', stripe: '#305239', leaves: '#1d2d24' },
};

const std = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });

export function yardTimeNow(d = new Date()): YardTime {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 21 || h < 6) return 'night';
  if (h >= 17.5) return 'evening';
  return 'day';
}

export class YardWorld {
  readonly root = new THREE.Group();
  sky = LIGHT.day.sky;
  private things = new Map<YardKey, THREE.Object3D>();
  private hemi = new THREE.HemisphereLight('#ffffff', '#445533', 1);
  private skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: new THREE.Color(LIGHT.day.skyTop) }, bottom: { value: new THREE.Color(LIGHT.day.sky) } },
    vertexShader: 'varying float vy; void main() { vy = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float vy; void main() { float k = smoothstep(0.0, 0.55, vy); gl_FragColor = vec4(mix(bottom, top, k), 1.0); }',
  });
  private skyDome = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 12), this.skyMat);
  private sun = new THREE.DirectionalLight('#ffffff', 1.5);
  private lamp = new THREE.PointLight('#ffcf80', 0, 40, 1.6);
  private grassMat: THREE.MeshStandardMaterial;
  private stripeMat: THREE.MeshStandardMaterial;
  private leafMat: THREE.MeshStandardMaterial;
  private windowMat = new THREE.MeshStandardMaterial({ color: '#9cc3dd', roughness: 0.2, emissive: '#000000' });
  private ballMat = new THREE.MeshStandardMaterial({ color: '#d4651f', roughness: 0.7, emissive: '#000000' });
  private board: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private boardKey = '';
  private pennant: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private sign: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private signKey = '';
  private hound: Hound3D | null = null;
  private houndKey = '';
  private friend: Hound3D;
  private shoes = new THREE.Group();
  private camera: THREE.PerspectiveCamera | null = null;
  private w = 0;
  private h = 0;
  private camPos = REST.pos.clone();
  private camLook = REST.look.clone();
  private from = { pos: REST.pos.clone(), look: REST.look.clone() };
  private to = { pos: REST.pos.clone(), look: REST.look.clone() };
  private moveT = 1;
  private t = 0;
  private facts: YardFacts | null = null;
  private raycaster = new THREE.Raycaster();

  constructor() {
    const L = LIGHT.day;
    this.root.add(this.hemi, this.sun, this.sun.target, this.lamp);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -40;
    sc.right = 40;
    sc.top = 40;
    sc.bottom = -40;
    sc.far = 120;
    this.lamp.position.set(11.5, 9, 8);

    // The sky: a dome shading from the horizon up, not one flat colour.
    this.skyDome.renderOrder = -1;
    this.skyDome.frustumCulled = false;
    this.root.add(this.skyDome);

    // The lawn, and lighter mown stripes running away from you.
    const g = groundTint();
    this.grassMat = new THREE.MeshStandardMaterial({ color: L.grass, roughness: 1, map: tintTex(g.map, 90 / (g.m * 3.28), 80 / (g.m * 3.28)) });
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(90, 80), this.grassMat);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, 0, 0);
    lawn.receiveShadow = true;
    this.root.add(lawn);
    this.stripeMat = new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 1, transparent: true, opacity: 0.55, map: tintTex(g.map, 6 / (g.m * 3.28), 60 / (g.m * 3.28)) });
    for (let i = -3; i <= 2; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 44), this.stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(i * 9 + 2, 0.02, 6);
      s.receiveShadow = true;
      this.root.add(s);
    }

    // Trees past the fence.
    const bark = barkTint();
    const leaf = leafTint();
    const barkMat = new THREE.MeshStandardMaterial({ color: '#7a5a3e', roughness: 1, map: tintTex(bark.map, 1, 2) });
    this.leafMat = new THREE.MeshStandardMaterial({ color: L.leaves, roughness: 1, map: tintTex(leaf.map, 2, 2) });
    const trees: [number, number, number][] = [
      [-34, -26, 1.2], [-24, -30, 1.5], [-12, -27, 1.1], [-2, -33, 1.6], [8, -28, 1.0], [-40, -34, 1.4], [20, -38, 1.5],
    ];
    const crownGeo = new THREE.SphereGeometry(1, 20, 14);
    // Jostle the sphere's points so each lump is uneven.
    const cp = crownGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const n = 1 + Math.sin(cp.getX(i) * 7.3 + cp.getY(i) * 5.1) * 0.06 + Math.sin(cp.getZ(i) * 9.7) * 0.05;
      cp.setXYZ(i, cp.getX(i) * n, cp.getY(i) * n, cp.getZ(i) * n);
    }
    crownGeo.computeVertexNormals();
    for (const [x, z, k] of trees) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5 * k, 0.7 * k, 9 * k, 8), barkMat);
      trunk.position.set(x, 4.5 * k, z);
      // A crown of soft lumps, not one faceted ball (it read as a toy).
      const lumps: [number, number, number, number][] = [
        [0, 11, 0, 5.2], [2.8, 9.6, 1.2, 3.6], [-2.6, 10, 0.8, 3.4], [0.6, 13.6, -0.4, 3.4], [-1.2, 8.6, 2.2, 2.8],
      ];
      for (const [dx, y, dz, r] of lumps) {
        const lump = new THREE.Mesh(crownGeo, this.leafMat);
        lump.position.set(x + dx * k, y * k, z + dz * k);
        lump.scale.set(r * k, r * k * 0.92, r * k);
        lump.castShadow = true;
        this.root.add(lump);
      }
      this.root.add(trunk);
    }

    // The fence: boards on two rails, a gap for the gate on the left.
    const wood = woodTint();
    const fenceMat = new THREE.MeshStandardMaterial({ color: '#b18a60', roughness: 0.95, map: tintTex(wood.map, 0.6, 6) });
    const plank = new THREE.BoxGeometry(0.55, 6.2, 0.18);
    boxUV(plank, 1);
    const xs: number[] = [];
    for (let x = -44; x < 13; x += 0.6) if (x < -20.5 || x > -15.5) xs.push(x);
    const fence = new THREE.InstancedMesh(plank, fenceMat, xs.length);
    const m = new THREE.Matrix4();
    xs.forEach((x, i) => {
      m.makeTranslation(x, 3.1 + Math.sin(x * 7.1) * 0.06, -16);
      fence.setMatrixAt(i, m);
    });
    fence.castShadow = true;
    fence.receiveShadow = true;
    this.root.add(fence);
    for (const y of [1.4, 4.8]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(57, 0.4, 0.3), new THREE.MeshStandardMaterial({ color: '#8c6a47', roughness: 1 }));
      rail.position.set(-15.5, y, -16.25);
      this.root.add(rail);
    }

    // The gate, ajar, and a friend's dog in it (a pair streak).
    const gate = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6, 0.2), fenceMat);
    gate.position.set(-20.4, 3, -14.2);
    gate.rotation.y = -1.1;
    gate.castShadow = true;
    this.root.add(gate);
    this.friend = makeHound3D({ coat: '#3d3a38', dark: '#1f1d1c', light: '#cfc8c0', ears: 'perky', neck: '#3b82f6', neckKind: 'collar' });
    this.friend.g.scale.setScalar(1.15);
    this.friend.g.position.set(-18, 0, -14.5);
    this.friend.g.rotation.y = 0.35;
    this.friend.g.userData.key = 'pair';
    this.things.set('pair', this.friend.g);
    this.root.add(this.friend.g);

    // The house's back wall on the right: brick, a roof edge, a window, the hoop.
    const walls = new THREE.Mesh(new THREE.BoxGeometry(28, 22, 52), boxMats(brick('#9a4a36'), 28, 22, 52, { roughness: 0.95 }));
    walls.position.set(27, 11, -6);
    walls.receiveShadow = true;
    walls.castShadow = true;
    this.root.add(walls);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(3, 0.8, 54), std('#3f454d', 0.8));
    eave.position.set(12.5, 22.2, -6);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(30, 0.8, 54), std('#4a5058', 0.9));
    roof.position.set(26, 23.5, -6);
    roof.rotation.z = -0.12;
    this.root.add(eave, roof);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6, 5), std('#ece6da', 0.6));
    frame.position.set(12.9, 9.5, 9);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 5.2), this.windowMat);
    win.position.set(12.74, 9.5, 9);
    win.rotation.y = -Math.PI / 2;
    this.root.add(frame, win);

    const hoop = new THREE.Group();
    const backboard = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.6, 6), std('#f5f5f2', 0.4));
    backboard.position.set(12.7, 12, -4);
    const red = std('#c8321f', 0.6);
    // The shooter's square over the rim.
    for (const [y, z, hy, wz] of [[11.55, -4, 0.12, 2], [10.65, -4, 0.12, 2], [11.1, -4.95, 0.9, 0.12], [11.1, -3.05, 0.9, 0.12]] as const) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, hy, wz), red);
      b.position.set(12.56, y, z);
      hoop.add(b);
    }
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.15, 0.15), std('#c45a1a', 0.5));
    arm.position.set(12.2, 10.1, -4);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 8, 24), std('#e0571c', 0.4));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(11.0, 10.1, -4);
    const net = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.45, 1.3, 12, 3, true),
      new THREE.MeshStandardMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.85 }),
    );
    net.position.set(11.0, 9.45, -4);
    hoop.add(backboard, arm, rim, net);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 16), this.ballMat);
    ball.position.set(8.5, 0.45, -0.5);
    ball.castShadow = true;
    hoop.add(ball);
    // Off the wall on a steel bracket, as a garage hoop is mounted (Steve's
    // staging review, Dec 2026: "a hoop on the wall with no pole").
    hoop.position.x = -1.4;
    ball.position.x += 1.4;
    const steel = std('#5d646c', 0.5);
    for (const y of [11, 13]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 0.18), steel);
      strut.position.set(13.75, y, -4);
      for (const dz of [-1.6, 1.6]) {
        const s2 = strut.clone();
        s2.position.z = -4 + dz;
        hoop.add(s2);
      }
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3, 4), steel);
    plate.position.set(14.38, 12, -4);
    hoop.add(plate);
    hoop.traverse((o) => (o.castShadow = true));
    hoop.userData.key = 'games';
    this.things.set('games', hoop);
    this.root.add(hoop);

    // The Move board on the fence: an LED panel on two posts, and a pennant.
    const boardG = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(7.4, 3.4, 0.4), std('#171a21', 0.5));
    box.position.set(-6, 6.9, -15.7);
    this.board = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 2.1), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    this.board.position.set(-6, 6.6, -15.48);
    const title = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 0.6),
      new THREE.MeshBasicMaterial({ map: ledTexture(drawSign('MOVE BOARD', '#171a21', '#ffb648')), toneMapped: false }),
    );
    title.position.set(-6, 8.15, -15.48);
    for (const px of [-8.9, -3.1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 9, 0.35), std('#3a3d45', 0.7));
      post.position.set(px, 4.5, -15.6);
      boardG.add(post);
    }
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.7, 0, 0, -0.7, 0, 2.2, 0, 0], 3));
    tri.computeVertexNormals();
    this.pennant = new THREE.Mesh(tri, new THREE.MeshStandardMaterial({ color: '#e0b84f', side: THREE.DoubleSide, roughness: 0.7 }));
    this.pennant.position.set(-2.4, 8.1, -15.45);
    boardG.add(box, this.board, title, this.pennant);
    boardG.traverse((o) => (o.castShadow = true));
    // Right of the gate, so the pair streak's label doesn't cover it.
    boardG.position.x = 3;
    boardG.userData.key = 'board';
    this.things.set('board', boardG);
    this.root.add(boardG);

    // The doghouse: boards, a shingled roof, a dark door, the hound's name.
    const dh = new THREE.Group();
    const dhWood = new THREE.MeshStandardMaterial({ color: '#c49a6c', roughness: 0.95, map: tintTex(wood.map, 2, 4) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 5.5), dhWood);
    boxUV(body.geometry, 1);
    body.position.y = 2;
    const roofMat = std('#4b3a33', 0.9);
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.25, 6.3), roofMat);
      r.position.set(s * 1.45, 5.15, 0);
      r.rotation.z = -s * 0.68;
      dh.add(r);
    }
    const gable = new THREE.BufferGeometry();
    gable.setAttribute('position', new THREE.Float32BufferAttribute([-2.5, 4, 2.76, 2.5, 4, 2.76, 0, 6.4, 2.76], 3));
    gable.computeVertexNormals();
    const front = new THREE.Mesh(gable, dhWood);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.6), std('#1b120c', 1));
    door.position.set(0, 1.3, 2.77);
    this.sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.55), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    this.sign.position.set(0, 4.5, 2.8);
    dh.add(body, front, door, this.sign);
    dh.position.set(-10, 0, -7);
    dh.rotation.y = 0.35;
    dh.traverse((o) => {
      o.castShadow = true;
      o.receiveShadow = true;
    });
    dh.userData.key = 'hound';
    this.root.add(dh);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.55, 0.4, 20), std('#a7b0b8', 0.3));
    bowl.position.set(1.8, 0.2, -2.5);
    this.root.add(bowl);
    this.things.set('hound', dh);

    // The patio, and running shoes on it (a training day).
    const c = concrete();
    const patio = new THREE.Mesh(new THREE.BoxGeometry(12, 0.15, 10), boxMats(c, 12, 0.15, 10, { top: faceMat(c, 12, 10) }));
    patio.position.set(8, 0.075, 9);
    patio.receiveShadow = true;
    // Only on a training day: a bare slab was dead space (Steve's review).
    this.shoes.add(patio);
    patio.position.set(8, 0.075, 9);
    const orange = std('#e8643a', 0.6);
    const sole = std('#f4f4f4', 0.5);
    for (const [x, z, r] of [[7, 8.4, 0.3], [8.3, 8.9, 0.1]] as const) {
      const shoe = new THREE.Group();
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 1.2), sole);
      s.position.y = 0.06;
      const u = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.7, 4, 8), orange);
      u.rotation.x = Math.PI / 2;
      u.position.set(0, 0.3, 0);
      u.scale.set(1, 1, 0.7);
      shoe.add(s, u);
      shoe.position.set(x, 0.15, z);
      shoe.rotation.y = r;
      this.shoes.add(shoe);
    }
    this.shoes.traverse((o) => (o.castShadow = true));
    this.shoes.userData.key = 'train';
    this.things.set('train', this.shoes);
    this.root.add(this.shoes);
  }

  // What the yard shows. Cheap to call often: textures change only when
  // their words do.
  setFacts(f: YardFacts) {
    this.facts = f;
    const boardKey = f.place && f.people ? `#${f.place}/${f.people}` : '--';
    if (boardKey !== this.boardKey) {
      this.boardKey = boardKey;
      this.board.material.map?.dispose();
      this.board.material.map = ledTexture(drawSign(boardKey, '#0d0f14', '#ffd45e'));
      this.board.material.needsUpdate = true;
    }
    this.pennant.visible = !!f.pennant;
    if (f.pennant) this.pennant.material.color.set(f.pennant);
    const signKey = f.name.toUpperCase().slice(0, 12);
    if (signKey !== this.signKey) {
      this.signKey = signKey;
      this.sign.material.map?.dispose();
      this.sign.material.map = ledTexture(drawSign(signKey, '#3b2a1c', '#f4e6cc', true));
      this.sign.material.needsUpdate = true;
    }
    const hk = JSON.stringify(f.look);
    if (hk !== this.houndKey) {
      this.houndKey = hk;
      if (this.hound) {
        this.root.remove(this.hound.g);
        disposeTree(this.hound.g);
      }
      this.hound = makeHound3D(f.look);
      this.hound.g.scale.setScalar(2);
      this.hound.g.position.set(-2.5, 0, 5);
      this.hound.g.rotation.y = 0.55;
      this.hound.g.userData.key = 'hound';
      this.root.add(this.hound.g);
    }
    this.friend.g.visible = f.pair;
    this.shoes.visible = f.train;
    this.light(f.time);
  }

  private light(time: YardTime) {
    const L = LIGHT[time];
    this.sky = L.sky;
    this.skyMat.uniforms.top.value.set(L.skyTop);
    this.skyMat.uniforms.bottom.value.set(L.sky);
    this.hemi.color.set(L.hemiSky);
    this.hemi.groundColor.set(L.hemiGround);
    this.hemi.intensity = L.hemi;
    this.sun.color.set(L.sun);
    this.sun.intensity = L.sunI;
    this.sun.position.set(...L.sunAt);
    this.grassMat.color.set(L.grass);
    this.stripeMat.color.set(L.stripe);
    this.leafMat.color.set(L.leaves);
    const night = time === 'night';
    this.windowMat.color.set(night || time === 'evening' ? '#ffd98a' : '#9cc3dd');
    this.windowMat.emissive.set(night ? '#ffb84a' : time === 'evening' ? '#5a3a10' : '#000000');
    this.lamp.intensity = night ? 4 : 0;
    if (this.hound) {
      // Asleep at night, by the doghouse.
      const h = this.hound;
      h.rig.position.y = night ? -0.55 : 0;
      h.rig.rotation.x = 0;
      h.head.position.y = night ? 1.25 : 1.72;
      h.legs.forEach((l) => (l.rotation.x = night ? -1.35 : 0));
    }
  }

  // Which thing is under (x, y) on the picture, if any.
  pick(x: number, y: number): YardKey | null {
    const cam = this.camera;
    if (!cam || !this.w || !this.h) return null;
    this.raycaster.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), cam);
    const objs = [...this.things.values(), ...(this.hound ? [this.hound.g] : [])].filter((o) => o.visible);
    const hits = this.raycaster.intersectObjects(objs, true);
    for (const hit of hits) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.key) o = o.parent;
      if (o) return o.userData.key as YardKey;
    }
    // Above the trees is the sky: Your day.
    return y < this.h * 0.18 ? 'day' : null;
  }

  // Where each thing's label goes on the picture (null: hidden or off it).
  screenOf(key: Exclude<YardKey, 'day'>): { x: number; y: number } | null {
    const cam = this.camera;
    if (!cam || !this.w || !this.h) return null;
    const t = this.things.get(key);
    if (!t || !t.visible) return null;
    const v = ANCHOR[key].clone().project(cam);
    if (v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1) return null;
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h };
  }

  // Move the camera to a thing, or back (null).
  focus(key: YardKey | null) {
    const target = key ? FOCUS[key] : REST;
    this.from = { pos: this.camPos.clone(), look: this.camLook.clone() };
    this.to = { pos: target.pos.clone(), look: target.look.clone() };
    this.moveT = 0;
  }

  moving() {
    return this.moveT < 1;
  }

  step(dt: number, camera: THREE.PerspectiveCamera, w: number, h: number) {
    this.camera = camera;
    this.t += dt;
    if (w > 0 && h > 0 && (w !== this.w || h !== this.h)) {
      this.w = w;
      this.h = h;
      camera.aspect = w / h;
      // A narrow picture sees less across: widen the view to keep the
      // house's hoop and the gate in.
      camera.fov = w / h < 0.8 ? 56 : w / h < 1 ? 50 : 44;
      camera.updateProjectionMatrix();
    }
    if (this.moveT < 1) {
      this.moveT = Math.min(1, this.moveT + dt / 0.75);
      const k = this.moveT;
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.camPos.lerpVectors(this.from.pos, this.to.pos, e);
      this.camLook.lerpVectors(this.from.look, this.to.look, e);
    }
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    const f = this.facts;
    if (this.hound && f && f.time !== 'night') animateHound(this.hound, this.t, 0);
    if (this.friend.g.visible) animateHound(this.friend, this.t + 1.3, 0);
    // The ball glows while turns wait.
    const glow = f && f.turns > 0 ? 0.35 + Math.sin(this.t * 3) * 0.25 : 0;
    this.ballMat.emissive.setRGB(glow, glow * 0.45, 0);
    this.pennant.rotation.y = Math.sin(this.t * 2.2) * 0.25;
  }

  dispose() {
    disposeTree(this.root);
  }
}
