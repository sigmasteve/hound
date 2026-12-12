import * as THREE from 'three';
import type { ChessColor, ChessPiece } from '../challenges/chess';
import { drawGlyph } from '../components/lanes/ledBoard';
import { disposeTree, ledTexture } from '../three/hound3d';
import { groundTint, marbleTex, planarUV, tintTex, woodTint } from '../three/texKit';
import { PIECE_H, PieceKit, type ChessSet } from './pieces';

// Hound Chess in 3D (Steve, Dec 2026: "Can we make Chess more 3D as well";
// "ability to switch between Hound and Marble, build 3D Chess"): plain
// three.js, loaded only behind HAS_3D through Chess3D.tsx's lazy require.
// The board seen from behind your side, like the 2D board: a stand of fans
// past the far end (the screen's clock sits over its top), the board in its
// frame on the grass, files and ranks on the frame. The Hound set is on a
// wooden board, the Marble set on a marble one (pieces.ts).
//
// A square is 1 unit: x across (+x is the screen's left, as the camera
// looks up +z), z away from you, the board's middle at the origin. The
// server decides every move (chess_legal); the world only shows the
// position it's given, sliding the piece that moved (a knight hops) and
// knocking a taken one off the board. A tap is read with pick(): your
// pieces first, then the square under the finger.

export interface ChessMark3D {
  sq: number;
  fill: string;
}

// An rgba() or #hex string as a colour and an opacity.
function paint(fill: string): { c: THREE.Color; a: number } {
  const m = fill.match(/rgba?\(([^)]+)\)/);
  if (!m) return { c: new THREE.Color(fill), a: 1 };
  const [r, g, b, a] = m[1].split(',').map((x) => parseFloat(x));
  return { c: new THREE.Color(r / 255, g / 255, b / 255), a: Number.isFinite(a) ? a : 1 };
}

type Anim = { g: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; hop: number; out?: boolean; swap?: THREE.Group };

const EL = (46 * Math.PI) / 180;

export class ChessWorld {
  readonly root = new THREE.Group();
  readonly sky = '#1c2034';
  private kit = new PieceKit();
  private set: ChessSet;
  private me: ChessColor = 'w';
  private bySq = new Map<number, THREE.Group>();
  private anims: Anim[] = [];
  private boardMats: { light: THREE.MeshStandardMaterial; dark: THREE.MeshStandardMaterial; frame: THREE.MeshStandardMaterial };
  private markPool: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private dotPool: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[] = [];
  private ringPool: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];
  private labels = new THREE.Group();
  private fans!: THREE.InstancedMesh;
  private fanBase: { x: number; y: number; z: number; k: number }[] = [];
  private dummy = new THREE.Object3D();
  private dim = new Map<THREE.Material, THREE.Material>();
  private resting = new Set<number>();
  private t = 0;
  private cheer = 0;
  private raycaster = new THREE.Raycaster();
  private fitKey = '';
  private camera: THREE.PerspectiveCamera | null = null;

  constructor(set: ChessSet) {
    this.set = set;
    const hemi = new THREE.HemisphereLight('#eef0ff', '#2d3a30', 1.1);
    const key = new THREE.DirectionalLight('#fff3dc', 1.6);
    key.position.set(4, 14, -8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, far: 40 });
    key.shadow.bias = -0.0005;
    this.root.add(hemi, key, key.target);
    this.boardMats = {
      light: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
      dark: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
      frame: new THREE.MeshStandardMaterial({ roughness: 0.55 }),
    };
    this.buildScene();
    this.applySet();
  }

  // ── The scene ──

  private buildScene() {
    const R = this.root;
    const grass = new THREE.MeshStandardMaterial({ color: '#3a6e48', roughness: 1, map: tintTex(groundTint().map, 60 / 8, 40 / 8) });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), grass);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.3, 6);
    ground.receiveShadow = true;
    R.add(ground);
    // The frame and the squares, one mesh a colour (texture laid flat, so
    // each square shows its own part of the grain or the veins).
    const frame = new THREE.Mesh(new THREE.BoxGeometry(9, 0.3, 9), this.boardMats.frame);
    frame.position.y = -0.15;
    frame.receiveShadow = true;
    R.add(frame);
    for (const light of [true, false]) {
      const pos: number[] = [];
      for (let r = 0; r < 8; r++)
        for (let f = 0; f < 8; f++) {
          // From your side a1 (or h8) is the near left and dark; x runs
          // the other way to the files here, so light is f + r even.
          if (((f + r) % 2 === 0) !== light) continue;
          const x0 = f - 4;
          const z0 = r - 4;
          pos.push(x0, 0, z0, x0, 0, z0 + 1, x0 + 1, 0, z0, x0 + 1, 0, z0, x0, 0, z0 + 1, x0 + 1, 0, z0 + 1);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      planarUV(geo, 2.3);
      const m = new THREE.Mesh(geo, light ? this.boardMats.light : this.boardMats.dark);
      m.position.y = 0.002;
      m.receiveShadow = true;
      R.add(m);
    }
    R.add(this.labels);
    // Marks, dots and rings, pooled.
    const plane = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 1;
      this.markPool.push(m);
      R.add(m);
    }
    const disc = new THREE.CircleGeometry(0.15, 20);
    const ring = new THREE.RingGeometry(0.36, 0.45, 32);
    for (let i = 0; i < 32; i++) {
      const d = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: '#1e223c', transparent: true, opacity: 0.6, depthWrite: false }));
      d.rotation.x = -Math.PI / 2;
      d.visible = false;
      d.renderOrder = 2;
      this.dotPool.push(d);
      const rg = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: '#4f7be0', transparent: true, opacity: 0.95, depthWrite: false }));
      rg.rotation.x = -Math.PI / 2;
      rg.visible = false;
      rg.renderOrder = 2;
      this.ringPool.push(rg);
      R.add(d, rg);
    }
    // The stand past the far end: tiers and a crowd that cheers a mate.
    const tier = new THREE.MeshStandardMaterial({ color: '#2a2f4a', roughness: 0.9 });
    for (let r = 0; r < 6; r++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(30, 0.7, 1.1), tier);
      s.position.set(0, -0.3 + 0.35 + r * 0.7, 7 + r * 1.1);
      R.add(s);
    }
    const cols = ['#e5484d', '#ffd24a', '#7fe8ff', '#f2f1f8', '#8fe36b', '#b98cff', '#f08a24'];
    const n = 6 * 26;
    this.fans = new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 8, 6), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 }), n);
    let i = 0;
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 26; c++) {
        this.fanBase.push({ x: -13 + c + (r % 2) * 0.5, y: 0.62 + r * 0.7, z: 7 + r * 1.1, k: ((c * 7 + r * 13) % 17) / 2.7 });
        this.fans.setColorAt(i++, new THREE.Color(cols[(c * 7 + r * 3) % cols.length]));
      }
    R.add(this.fans);
  }

  // The board's look for the set: wood for the hounds, marble for marble.
  private applySet() {
    const { light, dark, frame } = this.boardMats;
    for (const m of [light, dark, frame]) m.map?.dispose();
    if (this.set === 'hound') {
      light.map = tintTex(woodTint().map, 1, 1);
      light.color.set('#f3e3c0');
      dark.map = tintTex(woodTint().map, 1, 1);
      dark.color.set('#a27c56');
      frame.map = tintTex(woodTint().map, 9, 1);
      frame.color.set('#6b4a2e');
      light.roughness = dark.roughness = 0.6;
    } else {
      light.map = tintTex(marbleTex(false), 1, 1);
      light.color.set('#ffffff');
      // Green marble for the dark squares, so Black's pieces show on them.
      dark.map = tintTex(marbleTex(false), 1, 1);
      dark.color.set('#4f7d66');
      frame.map = tintTex(marbleTex(true), 4, 4);
      frame.color.set('#ffffff');
      light.roughness = dark.roughness = 0.25;
    }
    for (const m of [light, dark, frame]) m.needsUpdate = true;
  }

  // Files along the near edge and ranks down the left, from your side.
  private buildLabels() {
    for (const c of [...this.labels.children]) {
      this.labels.remove(c);
      disposeTree(c);
    }
    const fg = this.set === 'hound' ? '#f3e3c0' : '#e9eef0';
    for (let i = 0; i < 8; i++) {
      const fileCh = 'abcdefgh'[this.me === 'w' ? i : 7 - i];
      const rankCh = String(this.me === 'w' ? i + 1 : 8 - i);
      for (const [ch, x, z] of [
        [fileCh, 3.5 - i, -4.25],
        [rankCh, 4.25, i - 3.5],
      ] as [string, number, number][]) {
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(0.32, 0.41),
          new THREE.MeshBasicMaterial({ map: ledTexture(drawGlyph(ch, 'none', fg, true)), transparent: true, depthWrite: false }),
        );
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = Math.PI;
        m.position.set(x, 0.004, z);
        this.labels.add(m);
      }
    }
  }

  // ── The position ──

  // A square's middle from your side.
  at(sq: number): THREE.Vector3 {
    const file = sq % 8;
    const rank = Math.floor(sq / 8);
    const col = this.me === 'b' ? 7 - file : file;
    const near = this.me === 'b' ? 7 - rank : rank;
    return new THREE.Vector3(3.5 - col, 0, near - 3.5);
  }

  private squareAt(x: number, z: number): number | null {
    const col = Math.floor(4 - x);
    const near = Math.floor(z + 4);
    if (col < 0 || col > 7 || near < 0 || near > 7) return null;
    const file = this.me === 'b' ? 7 - col : col;
    const rank = this.me === 'b' ? 7 - near : near;
    return rank * 8 + file;
  }

  private place(g: THREE.Group, sq: number) {
    g.position.copy(this.at(sq));
    g.userData.sq = sq;
    const { type, color } = g.userData as { type: string; color: ChessColor };
    // Knights look across the board at the other side, a little toward you.
    g.rotation.y = type === 'N' ? (color === this.me ? Math.PI - 0.9 : 0.9) * (g.position.x > 0 ? 1 : -1) : 0;
  }

  // The set: every piece made again in its new look.
  setSet(set: ChessSet) {
    if (set === this.set) return;
    this.set = set;
    this.applySet();
    this.buildLabels();
    const now = [...this.bySq.entries()].map(([sq, g]) => ({ sq, ...(g.userData as { type: ChessPiece['type']; color: ChessColor }) }));
    this.clearPieces();
    for (const p of now) this.addPiece(p);
    this.applyResting();
  }

  private addPiece(p: ChessPiece) {
    const g = this.kit.make(this.set, p.type, p.color);
    this.place(g, p.sq);
    this.bySq.set(p.sq, g);
    this.root.add(g);
    return g;
  }

  private clearPieces() {
    for (const a of this.anims) {
      this.root.remove(a.g);
      if (a.swap) this.root.remove(a.swap);
    }
    this.anims = [];
    for (const g of this.bySq.values()) this.root.remove(g);
    this.bySq.clear();
  }

  // The position to show. With animate, what changed moves: a piece of the
  // same side and kind that left one square and reached another slides (a
  // knight hops; castling's rook too), one that's gone is knocked off the
  // board, a pawn that became a queen slides and turns into it.
  setPosition(pieces: ChessPiece[], me: ChessColor, animate: boolean) {
    if (me !== this.me || this.bySq.size === 0 || !animate) {
      const meChanged = me !== this.me || !this.labels.children.length;
      this.me = me;
      if (meChanged) this.buildLabels();
      // Without animation: keep pieces already right, make the rest.
      const want = new Map(pieces.map((p) => [p.sq, p]));
      for (const a of this.anims) {
        this.root.remove(a.g);
        if (a.swap) this.root.remove(a.swap);
      }
      this.anims = [];
      for (const [sq, g] of [...this.bySq.entries()]) {
        const p = want.get(sq);
        if (meChanged || !p || p.type !== g.userData.type || p.color !== g.userData.color) {
          this.root.remove(g);
          this.bySq.delete(sq);
        } else this.place(g, sq);
      }
      for (const p of pieces) if (!this.bySq.has(p.sq)) this.addPiece(p);
      this.applyResting();
      return;
    }
    const kept = new Set<number>();
    const want = new Map(pieces.map((p) => [p.sq, p]));
    for (const [sq, g] of this.bySq) {
      const p = want.get(sq);
      if (p && p.type === g.userData.type && p.color === g.userData.color) kept.add(sq);
    }
    const gone = [...this.bySq.entries()].filter(([sq]) => !kept.has(sq)).map(([sq, g]) => ({ sq, g }));
    const added = pieces.filter((p) => !kept.has(p.sq));
    // Finish anything still moving.
    for (const a of this.anims) this.finish(a);
    this.anims = [];
    const next = new Map<number, THREE.Group>();
    for (const sq of kept) next.set(sq, this.bySq.get(sq)!);
    const dist = (a: number, b: number) => Math.abs((a % 8) - (b % 8)) + Math.abs(Math.floor(a / 8) - Math.floor(b / 8));
    for (const p of added) {
      let i = gone.findIndex((o) => o.g.userData.color === p.color && o.g.userData.type === p.type);
      let best = i >= 0 ? dist(gone[i].sq, p.sq) : Infinity;
      gone.forEach((o, j) => {
        if (o.g.userData.color === p.color && o.g.userData.type === p.type && dist(o.sq, p.sq) < best) {
          i = j;
          best = dist(o.sq, p.sq);
        }
      });
      // A pawn reaching the last rank becomes something else.
      let swap: THREE.Group | undefined;
      if (i < 0) {
        i = gone.findIndex((o) => o.g.userData.color === p.color && o.g.userData.type === 'P');
        if (i >= 0) swap = this.kit.make(this.set, p.type, p.color);
      }
      if (i < 0) {
        // Nothing to bring: it appears.
        const g = this.addPiece(p);
        next.set(p.sq, g);
        g.scale.setScalar(0.01);
        this.anims.push({ g, from: g.position.clone(), to: g.position.clone(), t: 0, dur: 0.3, hop: 0 });
        continue;
      }
      const { g, sq: from } = gone.splice(i, 1)[0];
      const to = this.at(p.sq);
      const isKnight = g.userData.type === 'N';
      this.anims.push({ g, from: this.at(from), to, t: 0, dur: isKnight ? 0.55 : 0.42 + dist(from, p.sq) * 0.025, hop: isKnight ? 0.9 : 0.12, swap });
      if (swap) {
        swap.userData.sq = p.sq;
        next.set(p.sq, swap);
      } else {
        g.userData.sq = p.sq;
        next.set(p.sq, g);
      }
    }
    // Taken: knocked off toward your right (their side's left), tumbling.
    for (const { g } of gone) {
      const from = g.position.clone();
      const side = from.x > 0 ? 1 : -1;
      this.anims.push({ g, from, to: new THREE.Vector3(from.x + side * 3.2, -0.3, from.z + 0.6), t: -0.25, dur: 0.7, hop: 1.1, out: true });
    }
    this.bySq = next;
    this.applyResting();
  }

  private finish(a: Anim) {
    if (a.out) {
      this.root.remove(a.g);
      return;
    }
    a.g.position.copy(a.to);
    a.g.scale.setScalar(1);
    a.g.rotation.x = a.g.rotation.z = 0;
    if (a.swap) {
      this.root.remove(a.g);
      this.root.add(a.swap);
      this.place(a.swap, a.swap.userData.sq);
      this.applyResting();
    } else this.place(a.g, a.g.userData.sq);
  }

  // Your pieces that rest (Move points free them): see-through.
  setResting(sqs: number[]) {
    const key = sqs.join(',');
    if (key === [...this.resting].join(',')) return;
    this.resting = new Set(sqs);
    this.applyResting();
  }

  private applyResting() {
    for (const [sq, g] of this.bySq) {
      const rest = this.resting.has(sq);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const base = (m.userData.base as THREE.Material | undefined) ?? (m.material as THREE.Material);
        m.userData.base = base;
        if (rest) {
          let d = this.dim.get(base);
          if (!d) {
            d = base.clone();
            d.transparent = true;
            d.opacity = 0.42;
            d.depthWrite = false;
            this.dim.set(base, d);
          }
          m.material = d;
        } else m.material = base;
      });
    }
  }

  // Marked squares (the last move, the one picked, a king in check) and
  // where the picked piece can go (a dot, or a ring round a piece to take).
  setMarks(marks: ChessMark3D[], dots: { sq: number; cap: boolean }[]) {
    this.markPool.forEach((m, i) => {
      const k = marks[i];
      m.visible = !!k;
      if (!k) return;
      const { c, a } = paint(k.fill);
      m.material.color.copy(c);
      m.material.opacity = Math.min(0.85, a + 0.1);
      const p = this.at(k.sq);
      m.position.set(p.x, 0.006 + i * 0.0004, p.z);
    });
    let di = 0;
    let ri = 0;
    for (const d of dots) {
      const p = this.at(d.sq);
      const m = d.cap ? this.ringPool[ri++] : this.dotPool[di++];
      if (!m) continue;
      m.visible = true;
      m.position.set(p.x, 0.012, p.z);
    }
    for (; di < this.dotPool.length; di++) this.dotPool[di].visible = false;
    for (; ri < this.ringPool.length; ri++) this.ringPool[ri].visible = false;
  }

  // The crowd jumps (a mate).
  cheerNow() {
    this.cheer = 2.4;
  }

  // ── The camera ──

  // Fit the whole board (and the far pieces' tops) to the width, below the
  // screen's clock (top, in pixels), the board's middle a little low.
  private fit(camera: THREE.PerspectiveCamera, w: number, h: number, top: number, bottom: number) {
    const key = `${w}x${h}:${top}:${bottom}`;
    if (key === this.fitKey) return;
    this.fitKey = key;
    camera.fov = 40;
    camera.aspect = w / h;
    camera.near = 0.1;
    camera.far = 120;
    camera.clearViewOffset();
    const look = new THREE.Vector3(0, 0, 0.35);
    const pts = [
      [-4.5, 0, -4.5],
      [4.5, 0, -4.5],
      [-4.5, 0, 4.5],
      [4.5, 0, 4.5],
      [-4, PIECE_H.K, 3.5],
      [4, PIECE_H.K, 3.5],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const avail = Math.max(0.3, (h - top - bottom - 10) / h);
    const place = (d: number) => {
      camera.position.set(0, Math.sin(EL) * d, -Math.cos(EL) * d).add(look);
      camera.lookAt(look);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      let minY = Infinity;
      let maxY = -Infinity;
      let maxX = 0;
      for (const p of pts) {
        const v = p.clone().project(camera);
        maxX = Math.max(maxX, Math.abs(v.x));
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
      }
      return { maxX, span: (maxY - minY) / 2, minY, maxY };
    };
    let lo = 4;
    let hi = 60;
    for (let i = 0; i < 30; i++) {
      const d = (lo + hi) / 2;
      const r = place(d);
      if (r.maxX > 0.97 || r.span > avail * 0.97) lo = d;
      else hi = d;
    }
    const r = place(hi);
    // Centre the board in the room under the clock (a view offset, so the
    // picture moves without the camera turning).
    const cy = ((1 - (r.minY + r.maxY) / 2) / 2) * h;
    const want = top + (h - top - bottom) / 2;
    camera.setViewOffset(w, h, 0, cy - want, w, h);
    camera.updateProjectionMatrix();
  }

  // Where a square (or a piece's head, up) is on the screen, for tags.
  screenOf(sq: number, up = 0): { x: number; y: number } | null {
    const cam = this.camera;
    if (!cam) return null;
    const v = this.at(sq);
    v.y = up;
    v.project(cam);
    const w = cam.view?.fullWidth ?? 0;
    const h = cam.view?.fullHeight ?? 0;
    if (!w || !h) return null;
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  }

  // Over the head of the piece on a square, for its tag.
  headOf(sq: number): { x: number; y: number } | null {
    const g = this.bySq.get(sq);
    if (!g) return null;
    return this.screenOf(sq, PIECE_H[g.userData.type as keyof typeof PIECE_H] + 0.12);
  }

  // A tap at (x, y) on the w × h picture: the piece hit (a tall one covers
  // the square behind it) and the square under the finger.
  pick(x: number, y: number, w: number, h: number): { piece: number | null; sq: number | null } {
    const cam = this.camera;
    if (!cam || !w || !h) return { piece: null, sq: null };
    this.raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), cam);
    const groups = [...this.bySq.values()];
    const hits = this.raycaster.intersectObjects(groups, true);
    let piece: number | null = null;
    if (hits.length) {
      let o: THREE.Object3D | null = hits[0].object;
      while (o && !groups.includes(o as THREE.Group)) o = o.parent;
      if (o) piece = o.userData.sq as number;
    }
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const p = new THREE.Vector3();
    const sq = this.raycaster.ray.intersectPlane(plane, p) ? this.squareAt(p.x, p.z) : null;
    return { piece, sq };
  }

  // ── A frame ──

  step(dt: number, camera: THREE.PerspectiveCamera, w: number, h: number, top: number, bottom = 0) {
    this.camera = camera;
    this.t += dt;
    this.cheer = Math.max(0, this.cheer - dt);
    if (w > 0 && h > 0) this.fit(camera, w, h, top, bottom);
    this.fanBase.forEach((f, i) => {
      const y = f.y + (this.cheer > 0 ? Math.abs(Math.sin(this.t * 11 + f.k)) * 0.4 : Math.abs(Math.sin(this.t * 1.4 + f.k)) * 0.035);
      this.dummy.position.set(f.x, y, f.z);
      this.dummy.scale.set(1, 1.3, 1);
      this.dummy.updateMatrix();
      this.fans.setMatrixAt(i, this.dummy.matrix);
    });
    this.fans.instanceMatrix.needsUpdate = true;
    for (const a of this.anims) {
      a.t += dt;
      const k = Math.max(0, Math.min(1, a.t / a.dur));
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      if (a.from.equals(a.to) && !a.out) {
        // Appearing: grows in with a little bounce.
        a.g.scale.setScalar(Math.max(0.01, 1 + Math.sin(k * Math.PI) * 0.15 - (1 - k)));
        continue;
      }
      a.g.position.lerpVectors(a.from, a.to, a.out ? k : e);
      a.g.position.y += Math.sin(Math.PI * k) * a.hop;
      if (a.out) {
        a.g.rotation.z = k * 2.6 * (a.to.x > a.from.x ? -1 : 1);
        a.g.rotation.x = k * 1.2;
        a.g.scale.setScalar(Math.max(0.01, 1 - k * 0.6));
      }
    }
    const done = this.anims.filter((a) => a.t >= a.dur);
    if (done.length) {
      done.forEach((a) => this.finish(a));
      this.anims = this.anims.filter((a) => a.t < a.dur);
    }
  }

  dispose() {
    this.clearPieces();
    disposeTree(this.root);
    this.kit.dispose();
    this.dim.forEach((m) => m.dispose());
  }
}
