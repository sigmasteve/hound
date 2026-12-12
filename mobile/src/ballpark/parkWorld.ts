import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { drawSign } from '../components/lanes/ledBoard';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { makeGolfer, type Golfer } from '../three/golfer3d';
import { clayTint, gravelTint, groundTint, padTint, seatsTint, tintTex, type Tint } from '../three/texKit';
import type { GolferPref } from '../three/golferPref';
import { FIREWORKS_FT, hitTiming, SPOTS, wallAt, type Fielder, type ParkEvent, type ParkHit, type ParkView } from './hit';

// The 3D ballpark (the Home Run Derby and Baseball's at-bat on 1.3.0;
// Steve, Dec 2026; mock-up claude.ai/artifact/LoiCnXGnL7LUr3fHgzipPH): plain
// three.js, loaded only behind HAS_3D through Ballpark3D.tsx's React Three
// Fiber canvas. A park at dusk seen from behind home plate: the wall at
// 330 / 375 / 410 in LED dots, foul poles, the warning track, the stands and
// their fans, light towers, the center-field board in dots (the sponsor's,
// the score, a homer's distance) and the Derby's sponsor sign on the wall.
// The batter is the golf games' pick (golferPref.ts: your hound with a bat,
// or a man or a woman, golfer3d.ts's batting mode). The server decides every
// swing; the world only draws the pitch the screen was given and the hit it
// was told (hit.ts), with the camera behind the plate for the pitch and, after
// contact, following the ball (or the Plate or Side camera). A homer of 450
// ft or more sets off fireworks over the board.
//
// Feet: home plate at the origin, center field down -z, first base +x; the
// camera looks down -z, so the screen's right is +x.

const DEG = Math.PI / 180;
const std = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
// Surfaces with texture (Steve, Dec 2026): a tinted surface tiled over w x h
// feet of a face whose UVs run 0..1 (texKit's tiles are in meters).
const FT_M = 3.281;
const tinted = (t: Tint, color: string, w: number, h: number, r = 0.95) =>
  new THREE.MeshStandardMaterial({ color, roughness: r, map: tintTex(t.map, w / (t.m * FT_M), h / (t.m * FT_M)) });
const at = (deg: number, d: number, y = 0) => new THREE.Vector3(Math.sin(deg * DEG) * d, y, -Math.cos(deg * DEG) * d);
// The stands rise from just behind the wall, 0.65 ft a foot back.
const standY = (deg: number, d: number) => 14 + Math.max(0, d - wallAt(deg) - 6) * 0.65;

// The strike zone over the plate, and where a pitch crosses it: drawn bigger
// than life, as the 2D one is (zoneBox), so a thumb can find the ball in it.
const ZONE = { y: 2.9, hw: 1.4, hh: 1.6 };
const RELEASE = new THREE.Vector3(1.2, 5.6, -56);
const MITT = new THREE.Vector3(0.6, 2.4, 5.2);

const PLATE_CAM = { pos: new THREE.Vector3(0, 10, 20), look: new THREE.Vector3(0, 4, -150) };
// After a homer comes down: back to the board, for the distance and the fireworks.
const BOARD_CAM = { pos: new THREE.Vector3(0, 60, -170), look: new THREE.Vector3(0, 120, -545) };
const SIDE_CAM = { pos: new THREE.Vector3(210, 65, -20), look: new THREE.Vector3(-30, 25, -200) };


type Spark = { p: THREE.Vector3; v: THREE.Vector3; born: number; life: number };

export class ParkWorld {
  readonly root = new THREE.Group();
  readonly sky = '#1c2c4f';
  private t = 0;
  private hound: Hound3D;
  private batPivot = new THREE.Group();
  private batTilt = new THREE.Group();
  private person: Golfer | null = null;
  private personKey = 'hound';
  private pitcher: Hound3D;
  private catcher: Hound3D;
  private catcherMats: THREE.Material[] = [];
  private fielders = new Map<Fielder, { h: Hound3D; home: THREE.Vector3 }>();
  private fielderMode: 'derby' | 'game' | null = null;
  private ball: THREE.Mesh;
  private ballMat: THREE.MeshStandardMaterial;
  private glow: THREE.Mesh;
  private shadow: THREE.Mesh;
  private trail: THREE.Line;
  private trailPts: THREE.Vector3[] = [];
  private zone: THREE.LineSegments;
  private fans!: THREE.InstancedMesh;
  private fanBase: { x: number; y: number; z: number; k: number }[] = [];
  private fanTick = 0;
  private cheer = 0;
  private sparks: Spark[] = [];
  private sparkMesh: THREE.InstancedMesh;
  private boardPlanes: THREE.Mesh[] = [];
  private boardKey = '';
  private sign: THREE.Mesh | null = null;
  private signKey = '';
  private camPos = PLATE_CAM.pos.clone();
  private camLook = PLATE_CAM.look.clone();
  private hitId = -1;
  private landed = false;
  private lastHit: (ParkHit & { id: number }) | null = null;
  private replay: { t0: number; hit: ParkHit } | null = null;
  private replayId = 0;
  private zoneKey = '';
  private dummy = new THREE.Object3D();

  constructor(
    look: HoundLook,
    private emit: (e: ParkEvent) => void,
  ) {
    const hemi = new THREE.HemisphereLight('#bcd2ff', '#2a4a2a', 1.0);
    const sun = new THREE.DirectionalLight('#fff1d6', 1.3);
    sun.position.set(-120, 260, 140);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -80, near: 10, far: 600 });
    sun.target.position.set(0, 0, -20);
    this.root.add(hemi, sun, sun.target);
    this.buildSky();
    this.buildField();
    this.buildWall();
    this.buildStands();

    // Your hound at the plate with a bat on its shoulder (a person instead, by the pick).
    this.hound = makeHound3D(look);
    this.hound.g.scale.setScalar(1.7);
    this.hound.g.position.set(-3.6, 0, 0.2);
    this.hound.g.rotation.y = Math.PI / 2;
    const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, 1.5, 12), std('#d8b27a', 0.5));
    bat.rotation.z = -Math.PI / 2;
    bat.position.x = -0.75;
    bat.castShadow = true;
    this.batTilt.add(bat);
    this.batPivot.add(this.batTilt);
    this.batPivot.position.set(0, 1.55, 0.55);
    this.hound.rig.add(this.batPivot);
    this.root.add(this.hound.g);

    const keeper = (shirt: string) =>
      makeHound3D({ coat: '#8a6a4a', dark: '#4a3a2a', light: '#e8d3b0', ears: 'floppy', neck: null, neckKind: null }, { shirt });
    this.pitcher = keeper('#c8102e');
    this.pitcher.g.scale.setScalar(1.7);
    this.pitcher.g.position.set(0, 1, -60.5);
    this.pitcher.g.lookAt(0, 1, 0);
    this.catcher = keeper('#3a3f5c');
    this.catcher.g.scale.setScalar(1.3);
    this.catcher.g.position.set(1.3, 0, 5.6);
    this.catcher.g.lookAt(0, 0, -60);
    // The catcher fades while a pitch comes in, so the plate is never hidden.
    this.catcher.g.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) {
        m.transparent = true;
        this.catcherMats.push(m);
      }
    });
    this.root.add(this.pitcher.g, this.catcher.g);

    this.ballMat = std('#fbfaf5', 0.45);
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), this.ballMat);
    this.ball.castShadow = true;
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.35, depthWrite: false }));
    this.ball.add(this.glow);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 14), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(30 * 3), 3));
    this.trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: '#ffe7a0', transparent: true, opacity: 0.7 }));
    this.trail.frustumCulled = false;
    const zg = new THREE.EdgesGeometry(new THREE.PlaneGeometry(ZONE.hw * 2, ZONE.hh * 2));
    this.zone = new THREE.LineSegments(zg, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 }));
    this.zone.position.set(0, ZONE.y, 0);
    this.sparkMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(2.6, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }), 180);
    this.sparkMesh.frustumCulled = false;
    const palette = ['#ffd24a', '#ff6b6b', '#7fe8ff', '#b98cff', '#8fe36b', '#ffffff'];
    for (let i = 0; i < 180; i++) {
      this.sparkMesh.setColorAt(i, new THREE.Color(palette[i % palette.length]));
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.root.add(this.ball, this.shadow, this.trail, this.zone, this.sparkMesh);
  }

  // ── The park ──

  private buildSky() {
    // Dusk: deep blue overhead, warm at the horizon, in the dome's own colours.
    const geo = new THREE.SphereGeometry(2400, 32, 16);
    const pos = geo.attributes.position;
    const cols: number[] = [];
    const top = new THREE.Color('#0a1430');
    const mid = new THREE.Color('#2a3f78');
    const warm = new THREE.Color('#f0a35a');
    const low = new THREE.Color('#1c2c4f');
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 2400;
      if (y > 0.25) c.copy(mid).lerp(top, Math.min(1, (y - 0.25) / 0.6));
      else if (y > 0.03) c.copy(warm).lerp(mid, (y - 0.03) / 0.22);
      else c.copy(low).lerp(warm, Math.max(0, (y + 0.05) / 0.08));
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
    this.root.add(dome);
  }

  private flat(geo: THREE.BufferGeometry, color: string, y: number, mat?: THREE.Material) {
    const m = new THREE.Mesh(geo, mat ?? std(color, 0.95));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.receiveShadow = true;
    this.root.add(m);
    return m;
  }

  private buildField() {
    // Mown stripes across the outfield, out past the wall (the stands hide the ends).
    for (let i = 0; i < 16; i++) {
      const col = i % 2 ? '#2f7f3d' : '#2a7337';
      const s = this.flat(new THREE.PlaneGeometry(1100, 40), col, 0, tinted(groundTint(), col, 1100, 40));
      s.position.z = 40 - i * 40;
    }
    // The infield: a fan of dirt from home, the grass square inside the bases, the mound.
    const dirt = this.flat(new THREE.CircleGeometry(160, 48, Math.PI * 0.25, Math.PI * 0.5), '#b9784a', 0.04, tinted(clayTint(), '#c98654', 320, 320));
    dirt.position.z = 0;
    const square = this.flat(new THREE.PlaneGeometry(80, 80), '#2e7d3c', 0.06, tinted(groundTint(), '#2e7d3c', 80, 80));
    square.rotation.z = Math.PI / 4;
    square.position.set(0, 0.06, -63.6);
    this.flat(new THREE.CircleGeometry(13, 24), '#b9784a', 0.05, tinted(clayTint(), '#c98654', 26, 26));
    const mound = new THREE.Mesh(new THREE.CylinderGeometry(6, 9, 1, 24), tinted(clayTint(), '#c98654', 40, 18));
    mound.position.set(0, 0.5, -60.5);
    mound.receiveShadow = true;
    this.root.add(mound);
    const white = new THREE.MeshBasicMaterial({ color: '#f4f4ee' });
    for (const [x, z] of [
      [63.6, -63.6],
      [0, -127.3],
      [-63.6, -63.6],
    ]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 1.5), white);
      b.position.set(x, 0.25, z);
      b.rotation.y = Math.PI / 4;
      this.root.add(b);
    }
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.15, 5), white);
    plate.position.set(0, 0.1, 0.2);
    plate.rotation.y = -Math.PI / 2;
    this.root.add(plate);
    // The foul lines and the batter's boxes.
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 330), white);
      l.rotation.x = -Math.PI / 2;
      l.rotation.z = -s * 45 * DEG;
      l.position.copy(at(s * 45, 165, 0.08));
      this.root.add(l);
      for (const [w, h, x, z] of [
        [4, 0.25, s * 3.5, -3],
        [4, 0.25, s * 3.5, 3],
        [0.25, 6, s * 1.5, 0],
        [0.25, 6, s * 5.5, 0],
      ]) {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), white);
        b.rotation.x = -Math.PI / 2;
        b.position.set(x, 0.09, z);
        this.root.add(b);
      }
    }
  }

  // A band between two curves across the outfield, from line to line.
  // uv: how many tiles of its texture along (u) and across (v).
  private ribbon(a: (deg: number) => THREE.Vector3, b: (deg: number) => THREE.Vector3, mat: THREE.Material, n = 90, uvs?: [number, number]) {
    const pos: number[] = [];
    const idx: number[] = [];
    const uv: number[] = [];
    for (let i = 0; i <= n; i++) {
      const deg = -47 + (94 * i) / n;
      const p = a(deg);
      const q = b(deg);
      pos.push(p.x, p.y, p.z, q.x, q.y, q.z);
      if (uvs) uv.push((i / n) * uvs[0], 0, (i / n) * uvs[0], uvs[1]);
      if (i < n) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    this.root.add(m);
    return m;
  }

  private led(label: string, bg: string, fg: string, h: number, maxW: number) {
    const px = drawSign(label, bg, fg);
    let w = (h * px.w) / px.h;
    let hh = h;
    if (w > maxW) {
      hh = (h * maxW) / w;
      w = maxW;
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: ledTexture(px), fog: false }));
    return m;
  }

  private buildWall() {
    const side = THREE.DoubleSide;
    // Along the wall is about 600 ft line to line: a warning track of crushed
    // stone, the wall in padded panels.
    const tile = (t: Tint, ft: number) => ft / (t.m * FT_M);
    const tex = (t: Tint) => tintTex(t.map, 1, 1);
    this.ribbon((d) => at(d, wallAt(d) - 15, 0.07), (d) => at(d, wallAt(d), 0.07), new THREE.MeshStandardMaterial({ color: '#b07048', roughness: 0.95, side, map: tex(gravelTint()) }), 90, [tile(gravelTint(), 600), tile(gravelTint(), 15)]);
    this.ribbon((d) => at(d, wallAt(d), 0), (d) => at(d, wallAt(d), 10), new THREE.MeshStandardMaterial({ color: '#15452f', roughness: 0.9, side, map: tex(padTint()) }), 90, [tile(padTint(), 600), tile(padTint(), 10)]);
    this.ribbon((d) => at(d, wallAt(d) - 0.2, 9.4), (d) => at(d, wallAt(d) - 0.2, 10.1), new THREE.MeshBasicMaterial({ color: '#ffc93c', side }));
    // The distances on the wall, in dots.
    for (const [deg, ft] of [
      [-45, 330],
      [-22.5, 375],
      [0, 410],
      [22.5, 375],
      [45, 330],
    ]) {
      const m = this.led(String(ft), '#123b2a', '#ffffff', 5.5, 40);
      const p = at(deg, wallAt(deg) - 0.4, 4.6);
      m.position.copy(p);
      m.lookAt(0, 4.6, 0);
      this.root.add(m);
    }
    // The foul poles.
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 70, 8), new THREE.MeshBasicMaterial({ color: '#ffc93c' }));
      p.position.copy(at(s * 45, 330, 35));
      this.root.add(p);
    }
  }

  private buildStands() {
    const side = THREE.DoubleSide;
    // Rows of seats, a row about every 3 ft up the stand.
    this.ribbon(
      (d) => at(d, wallAt(d) + 6, 14),
      (d) => at(d, wallAt(d) + 100, 75),
      new THREE.MeshStandardMaterial({ color: '#33406a', roughness: 0.85, side, map: tintTex(seatsTint().map, 1, 1) }),
      90,
      [700 / (seatsTint().m * FT_M), 112 / (seatsTint().m * FT_M)],
    );
    this.ribbon((d) => at(d, wallAt(d), 10), (d) => at(d, wallAt(d) + 6, 14), Object.assign(std('#1d2538', 0.95), { side }));
    // The fans: one shape drawn many times, each its own colour.
    const cols = ['#e8e3d9', '#d94a3d', '#2f6fd1', '#f0c24a', '#7a4fbf', '#2a9d6a', '#f08a24', '#0f172a'];
    const rows = 10;
    const per = 72;
    this.fans = new THREE.InstancedMesh(new THREE.SphereGeometry(1.7, 6, 5), std('#ffffff', 0.8), rows * per);
    let i = 0;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < per; c++) {
        const deg = -46 + (92 * (c + (r % 2) * 0.5)) / per;
        const d = wallAt(deg) + 12 + r * 9;
        const p = at(deg, d, standY(deg, d) + 1.6);
        this.fanBase.push({ x: p.x, y: p.y, z: p.z, k: ((c * 7 + r * 13) % 17) / 2.7 });
        this.fans.setColorAt(i++, new THREE.Color(cols[(c * 7 + r * 3) % cols.length]));
      }
    this.root.add(this.fans);
    this.placeFans(0);
    // Light towers beyond the stands.
    for (const deg of [-40, -14, 14, 40]) {
      const b = at(deg, wallAt(deg) + 112, 0);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.5, 150, 8), std('#5a6478'));
      pole.position.set(b.x, 75, b.z);
      const bank = new THREE.Mesh(new THREE.BoxGeometry(28, 14, 3), new THREE.MeshBasicMaterial({ color: '#fff6d8', fog: false }));
      bank.position.set(b.x, 152, b.z);
      bank.lookAt(0, 100, 0);
      this.root.add(pole, bank);
    }
    // The center-field board: a frame on a post, its lines drawn by setBoard().
    const frame = new THREE.Mesh(new THREE.BoxGeometry(176, 70, 3), std('#1b2438'));
    frame.position.set(0, 122, -547);
    const post = new THREE.Mesh(new THREE.BoxGeometry(10, 90, 3), std('#1b2438'));
    post.position.set(0, 45, -547);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(170, 64), new THREE.MeshBasicMaterial({ color: '#05070d', fog: false }));
    face.position.set(0, 122, -545.4);
    this.root.add(frame, post, face);
  }

  private placeFans(jump: number) {
    this.fanBase.forEach((f, i) => {
      const y = f.y + (jump > 0 ? Math.abs(Math.sin(this.t * 11 + f.k)) * 3.2 : Math.abs(Math.sin(this.t * 1.5 + f.k)) * 0.3);
      this.dummy.position.set(f.x, y, f.z);
      this.dummy.scale.set(1, 1.4, 1);
      this.dummy.updateMatrix();
      this.fans.setMatrixAt(i, this.dummy.matrix);
    });
    this.fans.instanceMatrix.needsUpdate = true;
  }

  private setBoard(lines: [string, string, string], flash: boolean) {
    const blink = flash && Math.floor(this.t * 4) % 2 === 0;
    const key = `${lines.join('|')}|${blink}`;
    if (key === this.boardKey) return;
    this.boardKey = key;
    for (const p of this.boardPlanes) {
      this.root.remove(p);
      disposeTree(p);
    }
    this.boardPlanes = [];
    const rows: [string, string, number, number][] = [
      [lines[0], '#ffc93c', 13, 143],
      [lines[1], blink ? '#ffffff' : '#7fe0ff', 26, 122],
      [lines[2], '#9fb3d6', 10, 100],
    ];
    rows.forEach(([text, fg, h, y]) => {
      if (!text) return;
      const m = this.led(text.toUpperCase(), '#05070d', fg, h, 162);
      m.position.set(0, y, -545);
      this.boardPlanes.push(m);
      this.root.add(m);
    });
  }

  private setSign(name: string | null, color: string, lit: boolean) {
    const key = `${name}|${color}|${lit}`;
    if (key === this.signKey) return;
    this.signKey = key;
    if (this.sign) {
      this.root.remove(this.sign);
      disposeTree(this.sign);
      this.sign = null;
    }
    if (!name) return;
    this.sign = this.led(name.toUpperCase(), lit ? '#ffd8b0' : '#f2f2f6', lit ? '#161826' : color, 7, 60);
    this.sign.position.set(0, 14.2, -409.6);
    this.sign.lookAt(0, 14.2, 0);
    this.root.add(this.sign);
  }

  private setFielders(mode: 'derby' | 'game') {
    if (mode === this.fielderMode) return;
    this.fielderMode = mode;
    for (const { h } of this.fielders.values()) {
      this.root.remove(h.g);
      disposeTree(h.g);
    }
    this.fielders.clear();
    for (const [pos, spot] of Object.entries(SPOTS[mode]) as [Fielder, [number, number]][]) {
      const h = makeHound3D({ coat: '#9a7a5a', dark: '#4a3a2a', light: '#e8d3b0', ears: 'perky', neck: null, neckKind: null }, { shirt: '#2f5fb3' });
      h.g.scale.setScalar(1.7);
      const home = at(spot[0], spot[1]);
      h.g.position.copy(home);
      h.g.lookAt(0, 0, 0);
      this.root.add(h.g);
      this.fielders.set(pos, { h, home });
    }
  }

  // Who bats: your hound, or a person (a person's height, 6 ft).
  setBatter(p: GolferPref) {
    const key = p.kind === 'hound' ? 'hound' : `${p.kind}:${p.tone}`;
    if (key === this.personKey) return;
    this.personKey = key;
    if (this.person) {
      this.root.remove(this.person.g);
      disposeTree(this.person.g);
      this.person = null;
    }
    this.hound.g.visible = p.kind === 'hound';
    if (p.kind !== 'hound') {
      this.person = makeGolfer(p.tone, p.kind);
      this.person.setBat(true);
      this.person.g.scale.setScalar(6);
      // Facing the plate (+x), the pitcher to their left (-z), the zone at arm's length.
      this.person.g.rotation.y = Math.PI / 2;
      this.person.g.position.set(-this.person.reach() * 6, 0, 0.3);
      this.root.add(this.person.g);
    }
  }

  // ── The ball ──

  private pitchAt(v: ParkView, k: number) {
    const p = v.pitch!;
    const end = new THREE.Vector3(p.px * ZONE.hw, ZONE.y + p.py * ZONE.hh, 0);
    if (k <= 1) {
      const hump = p.kind === 'curveball' ? 2.2 : p.kind === 'changeup' ? 1.2 : 0.8;
      const b = RELEASE.clone().lerp(end, k);
      b.y += Math.sin(Math.PI * k) * hump;
      return b;
    }
    return end.clone().lerp(MITT, Math.min(1, (k - 1) / 0.3));
  }

  private contact(v: ParkView) {
    const p = v.pitch;
    return p ? new THREE.Vector3(p.px * ZONE.hw, ZONE.y + p.py * ZONE.hh, -0.3) : new THREE.Vector3(0, ZONE.y, -0.3);
  }

  // Where a hit's ball is at k (0 contact, 1 it comes down), and where it ends.
  private flight(h: ParkHit, from: THREE.Vector3, k: number): { p: THREE.Vector3; end: THREE.Vector3 } {
    let end: THREE.Vector3;
    let top: number;
    switch (h.kind) {
      case 'hr':
        end = h.moonshot ? at(h.deg, h.ft + 80, 150) : at(h.deg, h.ft, standY(h.deg, h.ft) + 2);
        top = h.ft * 0.24;
        break;
      case 'sign':
        end = new THREE.Vector3(0, 14.2, -409);
        top = 115;
        break;
      case 'fly':
        end = at(h.deg, h.ft, 6);
        top = h.ft * 0.3;
        break;
      case 'line':
        end = at(h.deg, h.ft, 3);
        top = 9;
        break;
      case 'foul':
        end = new THREE.Vector3(h.deg < 0 ? -45 : 45, 55, 70);
        top = 45;
        break;
      case 'ground': {
        end = at(h.deg, h.ft, 0.3);
        const p = from.clone().lerp(end, k);
        p.y = Math.max(0.3, (from.y + 1.5) * Math.abs(Math.cos(k * Math.PI * 3)) * (1 - k)) ;
        return { p, end };
      }
      default:
        end = MITT.clone();
        top = 0;
    }
    const p = from.clone().lerp(end, k);
    p.y = from.y + (end.y - from.y) * k + 4 * top * k * (1 - k);
    return { p, end };
  }

  private burst(now: number) {
    for (const [x, y, delay] of [
      [-55, 185, 0],
      [50, 200, 350],
      [0, 220, 700],
    ]) {
      for (let i = 0; i < 60; i++) {
        const a = Math.random() * Math.PI * 2;
        const e = Math.acos(2 * Math.random() - 1);
        const sp = 32 + Math.random() * 22;
        this.sparks.push({
          p: new THREE.Vector3(x, y, -560),
          v: new THREE.Vector3(Math.sin(e) * Math.cos(a) * sp, Math.cos(e) * sp, Math.sin(e) * Math.sin(a) * sp * 0.4),
          born: now + delay,
          life: 1500 + Math.random() * 500,
        });
      }
    }
    this.sparks = this.sparks.slice(-180);
  }

  private stepSparks(now: number, dt: number) {
    for (let i = 0; i < 180; i++) {
      const s = this.sparks[i];
      if (s && now >= s.born && now - s.born < s.life) {
        s.p.addScaledVector(s.v, dt);
        s.v.y -= 22 * dt;
        s.v.multiplyScalar(0.985);
        const k = 1 - (now - s.born) / s.life;
        this.dummy.position.copy(s.p);
        this.dummy.scale.setScalar(Math.max(0.05, k));
      } else this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.sparks = this.sparks.filter((s) => now - s.born < s.life);
  }

  // The swing, a phase of the batter's pose: the stance (null), then from the
  // load through contact (0.58), about 60 ms after the swing, to the finish.
  private swingPhase(swingAt: number | null, now: number): number | null {
    if (swingAt == null) return null;
    return Math.min(1, 0.45 + Math.max(0, now - swingAt) / 440);
  }

  // ── A frame ──

  step(dt: number, camera: THREE.PerspectiveCamera, v: ParkView, w: number, h: number) {
    this.t += dt;
    const now = Date.now();
    this.setFielders(v.mode);
    this.setBoard(v.board, v.flash);
    this.setSign(v.signName, v.signColor, v.signLit);
    this.cheer = Math.max(0, this.cheer - dt);
    if (this.cheer > 0 || ++this.fanTick % 8 === 0) this.placeFans(this.cheer);
    this.stepSparks(now, dt);
    for (const { h: f } of this.fielders.values()) animateHound(f, this.t * 0.7);
    animateHound(this.hound, this.t * 0.6);

    // A new hit: remember it for Replay.
    if (v.hit && v.hit.id !== this.hitId) {
      this.hitId = v.hit.id;
      this.landed = false;
      this.trailPts = [];
      this.lastHit = v.hit;
      this.replay = null;
    }
    if (v.replayId !== this.replayId) {
      this.replayId = v.replayId;
      if (this.lastHit && !v.hit && !v.pitch) this.replay = { t0: now, hit: this.lastHit };
    }

    // The batter: the swing, or the stance with a little waggle.
    const phase = this.replay ? this.swingPhase(this.replay.t0, now) : this.swingPhase(v.swingAt, now);
    const sw = phase ?? 0;
    if (this.person) this.person.pose(phase, this.t, false);
    const swing =
      sw < 0.3 ? 0.15 - (sw / 0.3) * 0.3 : sw < 0.58 ? -0.15 + ((sw - 0.3) / 0.28) * (Math.PI / 2 + 0.15) : Math.PI / 2 + ((sw - 0.58) / 0.42) * 1.45;
    this.batPivot.rotation.y = phase == null ? 0.15 + Math.sin(this.t * 2.2) * 0.06 : swing;
    this.batTilt.rotation.z = -(phase == null ? 1.0 : sw < 0.58 ? 1.05 - (Math.max(0, sw - 0.3) / 0.28) * 0.95 : 0.1 + ((sw - 0.58) / 0.42) * 0.5);

    // The pitcher winds up and lets go.
    const p = v.pitch;
    const pr = this.pitcher.rig;
    if (p && now >= p.countEnd && now < p.releaseAt) pr.rotation.x = -Math.sin(((now - p.countEnd) / Math.max(1, p.releaseAt - p.countEnd)) * Math.PI) * 0.35;
    else if (p && now >= p.releaseAt && now < p.releaseAt + 300) pr.rotation.x = 0.25 * (1 - (now - p.releaseAt) / 300);
    else pr.rotation.x = 0;

    // The catcher fades out of the way while the pitch comes in.
    const pitching = !!p && !v.hit && now < p.releaseAt + p.ms + 250;
    const target = pitching ? 0.18 : 1;
    for (const m of this.catcherMats) m.opacity += (target - m.opacity) * 0.2;
    this.zone.visible = v.tap && !v.hit && !this.replay;

    // The ball.
    const golden = !!p?.golden;
    this.ballMat.color.set(golden ? '#ffd24a' : '#fbfaf5');
    this.ballMat.emissive.set(golden ? '#6b4f00' : '#000000');
    this.glow.visible = golden;
    let ballOn = false;
    let cam: { pos: THREE.Vector3; look: THREE.Vector3 } = PLATE_CAM;
    let ease = 0.08;
    const hit = this.replay ? { ...this.replay.hit, startAt: this.replay.t0 + 400, id: -2 } : v.hit;
    const slow = this.replay ? 0.5 : 1;
    if (hit && hit.kind !== 'miss' && hit.kind !== 'take' && now >= hit.startAt) {
      const { landMs } = hitTiming(hit);
      const k = Math.min(1, ((now - hit.startAt) * slow) / landMs);
      const from = this.contact(v);
      const f = this.flight(hit, from, k);
      this.ball.position.copy(f.p);
      ballOn = !(k >= 1 && (hit.kind === 'hr' || hit.kind === 'foul') && (now - hit.startAt) * slow > landMs + 700);
      // Whoever's chasing it runs to where it comes down.
      const who = hit.fielder ? this.fielders.get(hit.fielder) : null;
      for (const [pos, x] of this.fielders) {
        const chase = who && pos === hit.fielder ? Math.min(1, Math.max(0, (k - 0.15) / 0.85)) : 0;
        x.h.g.position.copy(x.home).lerp(new THREE.Vector3(f.end.x, 0, f.end.z), chase * 0.92);
        if (chase > 0 && chase < 1) animateHound(x.h, this.t, 1);
      }
      if (who && k >= 1) this.ball.position.set(who.h.g.position.x, 4.5, who.h.g.position.z);
      if (k >= 1 && !this.landed && !this.replay) {
        this.landed = true;
        if (hit.kind === 'hr' || hit.kind === 'sign') {
          this.cheer = 2.4;
          if (hit.ft >= FIREWORKS_FT) this.burst(now);
        }
      }
      this.trailPts.push(this.ball.position.clone());
      if (this.trailPts.length > 30) this.trailPts.shift();
      // The camera after contact: follow the ball (kept over the field), or Plate, or Side.
      const camMode = this.replay ? 'side' : v.cam;
      if (camMode === 'side') cam = SIDE_CAM;
      else if (camMode === 'follow' && k >= 1 && (hit.kind === 'hr' || hit.kind === 'sign') && (now - hit.startAt) * slow > landMs + 350) {
        cam = BOARD_CAM;
        ease = 0.05;
      } else if (camMode === 'follow' && hit.kind !== 'foul') {
        const b = this.ball.position;
        const dir = new THREE.Vector3(f.end.x, 0, f.end.z).normalize();
        const cd = Math.max(0, Math.min(Math.hypot(b.x, b.z) - 95, wallAt(hit.deg) - 70));
        cam = { pos: new THREE.Vector3(dir.x * cd, Math.max(22, b.y * 0.7 + 22), dir.z * cd + 30), look: b.clone() };
        ease = 0.1;
      }
      if (this.replay && (now - this.replay.t0) * slow > landMs + 1600) {
        this.replay = null;
        this.emit({ type: 'replayed' });
      }
    } else {
      for (const x of this.fielders.values()) x.h.g.position.copy(x.home);
      if (p && now >= p.releaseAt) {
        // The pitch: from the hand to the plate, and on into the mitt.
        const k = (now - p.releaseAt) / p.ms;
        this.ball.position.copy(this.pitchAt(v, Math.min(k, 1.3)));
        ballOn = k < 1.6;
        this.trailPts = [];
      }
    }
    this.ball.visible = ballOn;
    this.shadow.visible = ballOn;
    this.shadow.position.set(this.ball.position.x, 0.12, this.ball.position.z);
    this.shadow.scale.setScalar(Math.max(0.3, 1 - this.ball.position.y * 0.02));
    const pts = this.trail.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 30; i++) {
      const q = this.trailPts[Math.max(0, this.trailPts.length - 30 + i)] ?? this.ball.position;
      pts.setXYZ(i, q.x, q.y, q.z);
    }
    pts.needsUpdate = true;
    this.trail.visible = ballOn && this.trailPts.length > 2;

    this.camPos.lerp(cam.pos, ease);
    this.camLook.lerp(cam.look, ease);
    this.place(camera, w, h);
    if (!v.hit && !this.replay) this.reportZone(camera, w, h);
  }

  private place(camera: THREE.PerspectiveCamera, w: number, h: number) {
    // Wide enough across for the infield and the gaps, on a tall field too.
    const aspect = w > 0 && h > 0 ? w / h : 1;
    const fov = Math.min(72, Math.max(42, (2 * Math.atan(Math.tan((44 * DEG) / 2) / aspect)) / DEG));
    if (Math.abs(camera.fov - fov) > 0.1 || Math.abs(camera.aspect - aspect) > 0.001) {
      camera.fov = fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
  }

  // The strike zone on the screen, for tap-the-ball (tapToZone's box).
  private reportZone(camera: THREE.Camera, w: number, h: number) {
    if (!w || !h) return;
    camera.updateMatrixWorld();
    const s = (x: number, y: number) => {
      const q = new THREE.Vector3(x, y, 0).project(camera);
      return { x: ((q.x + 1) / 2) * w, y: ((1 - q.y) / 2) * h };
    };
    const a = s(-ZONE.hw, ZONE.y + ZONE.hh);
    const b = s(ZONE.hw, ZONE.y - ZONE.hh);
    const rect = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2), hw: Math.round(Math.abs(b.x - a.x) / 2), hh: Math.round(Math.abs(b.y - a.y) / 2) };
    const key = `${rect.x},${rect.y},${rect.hw},${rect.hh}`;
    if (key !== this.zoneKey) {
      this.zoneKey = key;
      this.emit({ type: 'zone', rect });
    }
  }

  dispose() {
    disposeTree(this.root);
  }
}
