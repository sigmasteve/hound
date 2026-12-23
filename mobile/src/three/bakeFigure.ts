import * as THREE from 'three';
import type { Dunker } from './golfer3d';

// Drawing many people cheaply (Dec 2026, Breakaway and Punt, Pass & Kick in
// 3D: about 20 golfer3d figures on the field were ~600 draws a frame, and
// each one's IK pose ran every frame). A figure is posed once per pose and
// baked into one vertex-coloured geometry (its textured bits, the jersey's
// number, kept apart), and a Squad draws every player in that pose as one
// InstancedMesh. Only the one you control stays a live figure.

// A football player's kit on golfer3d's dunker: a helmet with a stripe and a
// face mask in the jersey's colour, and shoulder pads. `mat` hands out shared
// materials by colour and roughness.
export function dressFootball(d: Dunker, jersey: string, mat: (c: string, r: number) => THREE.Material, castShadow = false) {
  let head: THREE.Object3D | null = null;
  d.g.traverse((o) => {
    const geo = (o as THREE.Mesh).geometry as THREE.SphereGeometry | undefined;
    if (!head && (o as THREE.Mesh).isMesh && (geo?.parameters as { radius?: number } | undefined)?.radius === 0.065) head = o.parent;
  });
  const h = head as THREE.Object3D | null;
  if (!h) return;
  const shell = mat(jersey, 0.35);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), shell);
  helmet.position.y = 0.012;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, 0.15), mat('#ffffff', 0.4));
  stripe.position.set(0, 0.092, 0);
  h.add(helmet, stripe);
  const grey = mat('#c8ccd4', 0.4);
  for (const [y, r] of [
    [-0.012, 0.066],
    [-0.035, 0.06],
  ]) {
    const bar = new THREE.Mesh(new THREE.TorusGeometry(r, 0.005, 4, 12, Math.PI * 0.9), grey);
    bar.rotation.set(Math.PI / 2, 0, Math.PI * 0.05);
    bar.position.set(0, y, 0.022);
    h.add(bar);
  }
  for (const sd of [-1, 1]) {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6), shell);
    pad.scale.set(1.1, 0.55, 1.05);
    pad.position.set(sd * 0.1, 0.285, 0);
    h.parent?.add(pad);
  }
  h.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = castShadow;
  });
}

interface Part {
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

const newPart = (): Part => ({ pos: [], nor: [], uv: [], col: [], idx: [] });

function partGeo(p: Part, colour: boolean, uv: boolean) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
  if (colour) g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
  g.setIndex(p.idx);
  g.computeBoundingSphere();
  return g;
}

// Every visible mesh under `src`, in src's own frame, into `pick(mesh)`'s part.
function gather(src: THREE.Object3D, pick: (mesh: THREE.Mesh) => Part | null) {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  src.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    const part = pick(mesh);
    if (!part) return;
    const geo = mesh.geometry;
    const P = geo.getAttribute('position');
    const N = geo.getAttribute('normal');
    const U = geo.getAttribute('uv');
    if (!P || !N) return;
    c.copy((mesh.material as THREE.MeshStandardMaterial).color ?? new THREE.Color('#ffffff'));
    m.multiplyMatrices(inv, mesh.matrixWorld);
    nm.getNormalMatrix(m);
    // A mirrored mesh (a negative scale) turns its triangles inside out.
    const flip = m.determinant() < 0;
    const base = part.pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m);
      part.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      part.nor.push(v.x, v.y, v.z);
      part.uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      part.col.push(c.r, c.g, c.b);
    }
    const I = geo.getIndex();
    const n = I ? I.count : P.count;
    for (let i = 0; i < n; i += 3) {
      const a = base + (I ? I.getX(i) : i);
      const b = base + (I ? I.getX(i + 1) : i + 1);
      const d = base + (I ? I.getX(i + 2) : i + 2);
      if (flip) part.idx.push(a, d, b);
      else part.idx.push(a, b, d);
    }
  });
}

// A posed figure as it stands now: its plain-coloured meshes as one
// vertex-coloured geometry, and each textured material's meshes (the
// jersey's number) as a geometry of their own with that material.
export interface BakedFigure {
  coloured: THREE.BufferGeometry;
  textured: { geo: THREE.BufferGeometry; mat: THREE.Material }[];
}

export function bakeFigure(src: THREE.Object3D): BakedFigure {
  const plain = newPart();
  const byMat = new Map<THREE.Material, Part>();
  gather(src, (mesh) => {
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (!mat.map) return plain;
    let p = byMat.get(mat);
    if (!p) byMat.set(mat, (p = newPart()));
    return p;
  });
  return {
    coloured: partGeo(plain, true, false),
    textured: [...byMat].map(([mat, p]) => ({ geo: partGeo(p, false, true), mat })),
  };
}

// Things that never move (a stadium's stripes, lines, stands): every mesh
// under `src` merged into one mesh a material, in src's frame. The meshes'
// own geometries are freed; the materials are kept.
export function mergeByMaterial(src: THREE.Object3D): THREE.Group {
  const parts = new Map<THREE.Material, { part: Part; shadow: boolean }>();
  const used: THREE.BufferGeometry[] = [];
  gather(src, (mesh) => {
    const mat = mesh.material as THREE.Material;
    let p = parts.get(mat);
    if (!p) parts.set(mat, (p = { part: newPart(), shadow: false }));
    p.shadow ||= mesh.receiveShadow;
    used.push(mesh.geometry);
    return p.part;
  });
  for (const g of new Set(used)) g.dispose();
  const out = new THREE.Group();
  for (const [mat, { part, shadow }] of parts) {
    const m = new THREE.Mesh(partGeo(part, false, true), mat);
    m.receiveShadow = shadow;
    out.add(m);
  }
  return out;
}

// One pose of one team, drawn as instances: begin() each frame, add() each
// player in that pose, end(). The textured parts share the instance matrices.
export class Squad {
  meshes: THREE.InstancedMesh[] = [];
  private n = 0;
  private max: number;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(baked: BakedFigure, vertexColours: THREE.Material, max: number) {
    this.max = max;
    const main = new THREE.InstancedMesh(baked.coloured, vertexColours, max);
    main.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.meshes.push(main);
    for (const t of baked.textured) {
      const im = new THREE.InstancedMesh(t.geo, t.mat, max);
      im.instanceMatrix = main.instanceMatrix;
      this.meshes.push(im);
    }
    for (const im of this.meshes) {
      im.frustumCulled = false;
      im.count = 0;
    }
  }

  begin() {
    this.n = 0;
  }

  // A player at (x, y, z), turned by the Euler angles (XYZ, as a Group's
  // rotation), scaled to `scale`.
  add(x: number, y: number, z: number, rx: number, ry: number, rz: number, scale: number) {
    if (this.n >= this.max) return;
    this.e.set(rx, ry, rz);
    this.q.setFromEuler(this.e);
    this.p.set(x, y, z);
    this.s.setScalar(scale);
    this.m.compose(this.p, this.q, this.s);
    this.meshes[0].setMatrixAt(this.n++, this.m);
  }

  // A player by its own matrix (for a turn inside a turn).
  addMatrix(m: THREE.Matrix4) {
    if (this.n >= this.max) return;
    this.meshes[0].setMatrixAt(this.n++, m);
  }

  end() {
    for (const im of this.meshes) {
      im.count = this.n;
      // Nobody in this pose: no draw at all.
      im.visible = this.n > 0;
    }
    this.meshes[0].instanceMatrix.needsUpdate = true;
  }

  // Frees the baked geometries (and the textured parts' materials and maps,
  // which came from the figure that was baked).
  dispose() {
    for (const im of this.meshes) im.geometry.dispose();
    for (const im of this.meshes.slice(1)) {
      const mat = im.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
  }
}
