import * as THREE from 'three';
import { marbleTex } from '../three/texKit';
import type { ChessColor, ChessPieceType } from '../challenges/chess';

// Hound Chess's pieces in 3D (Steve, Dec 2026: "ability to switch between
// Hound and Marble, build 3D Chess"). Two sets, the same sizes:
//   hound   the 2D board's hounds made solid: puppy pawns, leaping-hound
//           knights, a doghouse for the rook, a bishop in a pointed hat,
//           and a queen and king in gold crowns. White is cream with tan
//           ears, Black slate with dark ears.
//   marble  turned pieces like a club set's, in veined white and black
//           marble (texKit's marbleTex), the knight a carved horse's head.
// A square is 1 unit; a piece stands on y = 0, its front to -z (the camera
// looks up +z from behind your side). Plain three.js, so only the 3D world
// (behind HAS_3D) may import it. Geometries and materials are shared, made
// once a set (PieceKit), so a capture frees nothing but the piece's group.

export type ChessSet = 'hound' | 'marble';

// Pieces a little bigger than a square holds, like a real set, so they
// read on a phone.
export const PIECE_SCALE = 1.25;
// How tall each piece stands, for the screen's tags and the camera's fit.
export const PIECE_H: Record<ChessPieceType, number> = { P: 0.78 * PIECE_SCALE, N: 1.0 * PIECE_SCALE, B: 1.2 * PIECE_SCALE, R: 0.9 * PIECE_SCALE, Q: 1.2 * PIECE_SCALE, K: 1.36 * PIECE_SCALE };

type Mats = { body: THREE.MeshStandardMaterial; ear: THREE.MeshStandardMaterial; muzzle: THREE.MeshStandardMaterial; eye: THREE.MeshStandardMaterial };

export class PieceKit {
  readonly geos: THREE.BufferGeometry[] = [];
  readonly mats: THREE.Material[] = [];
  private sphere: THREE.SphereGeometry;
  private cyl: THREE.CylinderGeometry;
  private cone: THREE.ConeGeometry;
  private box: THREE.BoxGeometry;
  private gold: THREE.MeshStandardMaterial;
  private hound: Record<ChessColor, Mats>;
  private marble: Record<ChessColor, THREE.MeshStandardMaterial>;
  private lathes = new Map<string, THREE.BufferGeometry>();

  constructor() {
    this.sphere = this.g(new THREE.SphereGeometry(1, 18, 14));
    this.cyl = this.g(new THREE.CylinderGeometry(1, 1, 1, 24));
    this.cone = this.g(new THREE.ConeGeometry(1, 1, 18));
    this.box = this.g(new THREE.BoxGeometry(1, 1, 1));
    this.gold = this.m(new THREE.MeshStandardMaterial({ color: '#f0c24a', roughness: 0.3, metalness: 0.7 }));
    const hm = (body: string, ear: string, muzzle: string, eye: string): Mats => ({
      body: this.m(new THREE.MeshStandardMaterial({ color: body, roughness: 0.55 })),
      ear: this.m(new THREE.MeshStandardMaterial({ color: ear, roughness: 0.6 })),
      muzzle: this.m(new THREE.MeshStandardMaterial({ color: muzzle, roughness: 0.6 })),
      eye: this.m(new THREE.MeshStandardMaterial({ color: eye, roughness: 0.25 })),
    });
    this.hound = { w: hm('#f6efe2', '#c08a52', '#fffaf0', '#2a1f18'), b: hm('#414869', '#1f2338', '#8a90b0', '#0b0d16') };
    const mm = (dark: boolean) => {
      const t = marbleTex(dark).clone();
      t.repeat.set(2, 1);
      t.needsUpdate = true;
      return this.m(new THREE.MeshStandardMaterial({ map: t, roughness: 0.22, metalness: 0.05, color: dark ? '#ffffff' : '#fbf8f2' }));
    };
    this.marble = { w: mm(false), b: mm(true) };
  }

  private g<T extends THREE.BufferGeometry>(geo: T): T {
    this.geos.push(geo);
    return geo;
  }
  private m<T extends THREE.Material>(mat: T): T {
    this.mats.push(mat);
    return mat;
  }

  // A piece of a set, its own group (shapes and looks shared).
  make(set: ChessSet, type: ChessPieceType, color: ChessColor): THREE.Group {
    const inner = set === 'hound' ? this.houndPiece(type, this.hound[color]) : this.marblePiece(type, this.marble[color]);
    inner.scale.setScalar(PIECE_SCALE);
    const g = new THREE.Group();
    g.add(inner);
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    g.userData = { type, color };
    return g;
  }

  // ── The hounds ──

  private part(parent: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, s: [number, number, number], p: [number, number, number], r?: [number, number, number]) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(...s);
    mesh.position.set(...p);
    if (r) mesh.rotation.set(...r);
    parent.add(mesh);
    return mesh;
  }

  // A face at (0, y, z) looking down -z: muzzle, nose, eyes.
  private face(g: THREE.Group, M: Mats, y: number, z: number, k = 1) {
    this.part(g, this.sphere, M.muzzle, [0.085 * k, 0.065 * k, 0.085 * k], [0, y - 0.035 * k, z - 0.06 * k]);
    this.part(g, this.sphere, M.eye, [0.03 * k, 0.026 * k, 0.03 * k], [0, y - 0.015 * k, z - 0.14 * k]);
    for (const s of [-1, 1]) this.part(g, this.sphere, M.eye, [0.024 * k, 0.026 * k, 0.02 * k], [s * 0.065 * k, y + 0.04 * k, z - 0.075 * k]);
  }

  private ears(g: THREE.Group, M: Mats, y: number, k = 1) {
    for (const s of [-1, 1]) this.part(g, this.sphere, M.ear, [0.05 * k, 0.12 * k, 0.04 * k], [s * 0.15 * k, y, 0.01], [0, 0, s * 0.22]);
  }

  private houndPiece(type: ChessPieceType, M: Mats): THREE.Group {
    const g = new THREE.Group();
    this.part(g, this.cyl, M.body, [0.37, 0.1, 0.37], [0, 0.05, 0]);
    this.part(g, this.cyl, M.ear, [0.3, 0.03, 0.3], [0, 0.11, 0]);
    if (type === 'P') {
      this.part(g, this.sphere, M.body, [0.21, 0.23, 0.2], [0, 0.33, 0]);
      this.part(g, this.sphere, M.body, [0.165, 0.155, 0.155], [0, 0.6, 0]);
      this.face(g, M, 0.6, -0.08);
      this.ears(g, M, 0.57);
    } else if (type === 'N') {
      // The leaping hound: a long head forward on a raised neck, perky ears.
      this.part(g, this.sphere, M.body, [0.24, 0.27, 0.22], [0, 0.37, 0.03]);
      this.part(g, this.sphere, M.body, [0.13, 0.2, 0.13], [0, 0.6, -0.04], [0.35, 0, 0]);
      this.part(g, this.sphere, M.body, [0.16, 0.14, 0.24], [0, 0.78, -0.12], [0.15, 0, 0]);
      this.part(g, this.sphere, M.muzzle, [0.09, 0.075, 0.13], [0, 0.74, -0.33]);
      this.part(g, this.sphere, M.eye, [0.035, 0.03, 0.03], [0, 0.77, -0.46]);
      for (const s of [-1, 1]) {
        this.part(g, this.sphere, M.eye, [0.025, 0.028, 0.02], [s * 0.08, 0.83, -0.24]);
        this.part(g, this.cone, M.ear, [0.055, 0.2, 0.04], [s * 0.08, 0.95, -0.02], [0, 0, s * -0.2]);
      }
    } else if (type === 'B') {
      this.part(g, this.sphere, M.body, [0.2, 0.32, 0.19], [0, 0.42, 0]);
      this.part(g, this.sphere, M.body, [0.15, 0.145, 0.145], [0, 0.82, 0]);
      this.face(g, M, 0.82, -0.075, 0.95);
      this.ears(g, M, 0.79, 0.95);
      this.part(g, this.cone, M.ear, [0.13, 0.28, 0.13], [0, 1.04, 0]);
      this.part(g, this.sphere, this.gold, [0.045, 0.045, 0.045], [0, 1.19, 0]);
    } else if (type === 'R') {
      // The doghouse: walls, a pyramid roof and the door facing you.
      this.part(g, this.box, M.body, [0.5, 0.42, 0.5], [0, 0.33, 0]);
      this.part(g, this.cone, M.ear, [0.44, 0.32, 0.44], [0, 0.7, 0], [0, Math.PI / 4, 0]);
      this.part(g, this.box, M.eye, [0.2, 0.2, 0.02], [0, 0.24, -0.251]);
      this.part(g, this.cyl, M.eye, [0.1, 0.02, 0.1], [0, 0.34, -0.251], [Math.PI / 2, 0, 0]);
      this.part(g, this.box, this.gold, [0.12, 0.05, 0.02], [0, 0.48, -0.252]);
    } else {
      const k = type === 'K' ? 1.08 : 1;
      this.part(g, this.sphere, M.body, [0.23 * k, 0.36 * k, 0.22 * k], [0, 0.45 * k, 0]);
      this.part(g, this.sphere, M.body, [0.16 * k, 0.155 * k, 0.155 * k], [0, 0.88 * k, 0]);
      this.face(g, M, 0.88 * k, -0.08 * k, k);
      this.ears(g, M, 0.84 * k, k);
      const cy = 1.04 * k;
      this.part(g, this.cyl, this.gold, [0.12, 0.08, 0.12], [0, cy, 0]);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        this.part(g, this.cone, this.gold, [0.03, 0.09, 0.03], [Math.sin(a) * 0.1, cy + 0.08, Math.cos(a) * 0.1]);
      }
      if (type === 'K') {
        this.part(g, this.box, this.gold, [0.045, 0.17, 0.045], [0, cy + 0.2, 0]);
        this.part(g, this.box, this.gold, [0.13, 0.045, 0.045], [0, cy + 0.22, 0]);
      }
    }
    return g;
  }

  // ── Marble ──

  // A turned shape from its outline (radius, height) pairs, made once.
  private lathe(key: string, pts: number[][]): THREE.BufferGeometry {
    let geo = this.lathes.get(key);
    if (!geo) {
      geo = this.g(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 32));
      this.lathes.set(key, geo);
    }
    return geo;
  }

  private marblePiece(type: ChessPieceType, mat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const base = [
      [0, 0],
      [0.36, 0],
      [0.37, 0.04],
      [0.34, 0.08],
      [0.34, 0.11],
      [0.28, 0.14],
    ];
    // An arc of an ellipse round (0, cy), from a0 to a1 degrees (90 is the top).
    const arc = (cy: number, rx: number, ry: number, a0: number, a1: number, n = 8) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
        return [Math.max(0, rx * Math.cos(a)), cy + ry * Math.sin(a)];
      });
    const add = (geo: THREE.BufferGeometry, p: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(...p);
      mesh.scale.set(...s);
      g.add(mesh);
    };
    if (type === 'P') {
      add(this.lathe('P', [...base, [0.17, 0.22], [0.12, 0.36], [0.2, 0.4], [0.2, 0.42], [0.1, 0.46], ...arc(0.59, 0.14, 0.14, -55, 90)]));
    } else if (type === 'R') {
      add(this.lathe('R', [...base, [0.25, 0.2], [0.2, 0.3], [0.2, 0.6], [0.27, 0.68], [0.27, 0.82], [0.18, 0.82], [0.18, 0.76], [0, 0.76]]));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const m = new THREE.Mesh(this.box, mat);
        m.scale.set(0.1, 0.09, 0.08);
        m.position.set(Math.sin(a) * 0.225, 0.86, Math.cos(a) * 0.225);
        m.rotation.y = a;
        g.add(m);
      }
    } else if (type === 'B') {
      add(this.lathe('B', [...base, [0.18, 0.24], [0.1, 0.52], [0.19, 0.56], [0.19, 0.58], [0.1, 0.62], ...arc(0.8, 0.15, 0.22, -60, 90)]));
      add(this.sphere, [0, 1.07, 0], [0.05, 0.05, 0.05]);
    } else if (type === 'Q') {
      add(this.lathe('Q', [...base, [0.2, 0.24], [0.11, 0.66], [0.21, 0.7], [0.21, 0.72], [0.12, 0.76], [0.15, 0.9], [0.22, 0.99], [0.15, 0.97], [0, 1.0]]));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        add(this.sphere, [Math.sin(a) * 0.2, 1.01, Math.cos(a) * 0.2], [0.035, 0.035, 0.035]);
      }
      add(this.sphere, [0, 1.08, 0], [0.065, 0.065, 0.065]);
    } else if (type === 'K') {
      add(this.lathe('K', [...base, [0.21, 0.24], [0.12, 0.76], [0.22, 0.8], [0.22, 0.82], [0.13, 0.86], [0.17, 1.03], [0.21, 1.08], [0, 1.1]]));
      add(this.box, [0, 1.2, 0], [0.06, 0.2, 0.06]);
      add(this.box, [0, 1.22, 0], [0.18, 0.06, 0.06]);
    } else {
      add(this.lathe('N', [...base, [0.27, 0.2], [0.25, 0.24], [0, 0.24]]));
      add(this.knightHead());
    }
    return g;
  }

  // The horse's head: an outline (forward is -z, as the pieces face)
  // carved out to a thickness with rounded edges.
  private knightHead(): THREE.BufferGeometry {
    let geo = this.lathes.get('Nhead');
    if (!geo) {
      const s = new THREE.Shape();
      // (u forward, v up)
      s.moveTo(-0.21, 0.23);
      s.lineTo(0.17, 0.23);
      s.quadraticCurveTo(0.1, 0.36, 0.16, 0.46);
      s.quadraticCurveTo(0.3, 0.56, 0.3, 0.66);
      s.quadraticCurveTo(0.29, 0.73, 0.2, 0.73);
      s.lineTo(0.1, 0.74);
      s.lineTo(0.08, 0.88);
      s.lineTo(0.02, 0.8);
      s.lineTo(-0.05, 0.88);
      s.quadraticCurveTo(-0.12, 0.8, -0.16, 0.7);
      s.quadraticCurveTo(-0.27, 0.52, -0.21, 0.23);
      geo = this.g(new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 3, curveSegments: 8 }));
      geo.translate(0, 0, -0.08);
      // u along -z: turn so the head faces forward.
      geo.rotateY(Math.PI / 2);
      this.lathes.set('Nhead', geo);
    }
    return geo;
  }

  dispose() {
    this.geos.forEach((x) => x.dispose());
    this.mats.forEach((m) => {
      (m as THREE.MeshStandardMaterial).map?.dispose();
      m.dispose();
    });
  }
}
