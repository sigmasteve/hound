import * as THREE from 'three';
import type { HoundLook } from '../fetchTrail/trailLooks';

// Your hound in a 3D sports scene (the Shootout and Golf in 3D): Fetch
// Trail's slim model (trailWorld.ts's buildHound: a body longer than it is
// wide, a chest, haunches, the head up on a neck, eyes, a nose and brows,
// ears that hang or stand, a curled tail), in its Kennel look (houndLookOf).
// Plain three.js, so only a world loaded behind HAS_3D may import it.
// Facing +z, standing on y = 0, about 2 units tall; scale the group to fit.
// Its shapes and materials are its own: the world frees them with the rest
// of its scene (disposeTree).

export interface Hound3D {
  g: THREE.Group;
  // The body, for leans and hops, inside g.
  rig: THREE.Group;
  // Front left, front right, back left, back right: pivots at the hip.
  legs: THREE.Group[];
  tail: THREE.Group;
  head: THREE.Group;
  // A keeper's gloves, when asked for.
  gloves: THREE.Mesh[];
  // The shapes a dressed hound changes (yard3d/houndDress.ts).
  parts: { body: THREE.Mesh; chest: THREE.Mesh; skull: THREE.Mesh; snout: THREE.Mesh; ears: THREE.Object3D[]; paws: THREE.Mesh[] };
}

const std = (c: string, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });

export function makeHound3D(look: HoundLook, opts: { shirt?: string | null; gloves?: boolean } = {}): Hound3D {
  const g = new THREE.Group();
  const rig = new THREE.Group();
  g.add(rig);
  const fur = std(look.coat, 0.85);
  const dark = std(look.dark, 0.9);
  const light = std(look.light, 0.85);
  const ink = std('#1b1612', 0.4);
  const white = std('#ffffff', 0.3);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.95, 6, 14), opts.shirt ? std(opts.shirt, 0.6) : fur);
  body.rotation.x = Math.PI / 2;
  body.scale.set(0.82, 1, 1.05);
  body.position.set(0, 1.0, 0);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), opts.shirt ? std(opts.shirt, 0.6) : light);
  chest.scale.set(0.85, 1, 0.8);
  chest.position.set(0, 1.05, 0.52);
  rig.add(body, chest);
  for (const sx of [-1, 1]) {
    const haunch = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), fur);
    haunch.scale.set(0.8, 1.2, 1.25);
    haunch.position.set(sx * 0.17, 0.95, -0.42);
    rig.add(haunch);
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.5, 12), fur);
  neck.position.set(0, 1.38, 0.62);
  neck.rotation.x = 0.55;
  rig.add(neck);
  const head = new THREE.Group();
  head.position.set(0, 1.72, 0.78);
  rig.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), fur);
  skull.scale.set(1, 0.95, 1.05);
  const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.16, 6, 12), light);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.08, 0.3);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), ink);
  nose.scale.set(1.2, 0.85, 0.9);
  nose.position.set(0, -0.04, 0.5);
  head.add(skull, snout, nose);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), white);
    eye.position.set(sx * 0.12, 0.06, 0.25);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), ink);
    pupil.position.set(sx * 0.125, 0.06, 0.305);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, 0.03), dark);
    brow.position.set(sx * 0.12, 0.15, 0.26);
    brow.rotation.z = sx * -0.25;
    head.add(eye, pupil, brow);
  }
  const ears: THREE.Object3D[] = [];
  if (look.ears === 'perky') {
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 8), dark);
      e.position.set(sx * 0.18, 0.34, -0.02);
      e.rotation.z = sx * -0.2;
      head.add(e);
      ears.push(e);
    }
  } else {
    const len = look.ears === 'short' ? 0.24 : 0.42;
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.27, 0.16, -0.02);
      pivot.rotation.z = sx * 0.35;
      const e = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, len, 4, 8), dark);
      e.scale.set(1, 1, 1.8);
      e.position.y = -len / 2;
      pivot.add(e);
      head.add(pivot);
      ears.push(pivot);
    }
  }
  if (look.neck && !opts.shirt) {
    const neckMat = std(look.neck, 0.6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, look.neckKind === 'bandana' ? 0.08 : 0.045, 8, 20), neckMat);
    ring.position.set(0, 1.42, 0.6);
    ring.rotation.x = 1.1;
    rig.add(ring);
  }
  const legs: THREE.Group[] = [];
  const paws: THREE.Mesh[] = [];
  for (const [x, z] of [
    [-0.2, 0.5],
    [0.2, 0.5],
    [-0.2, -0.5],
    [0.2, -0.5],
  ]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.85, z);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.08, 0.8, 8), fur);
    leg.position.y = -0.4;
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), light);
    paw.scale.set(1, 0.7, 1.3);
    paw.position.set(0, -0.8, 0.03);
    pivot.add(leg, paw);
    paws.push(paw);
    legs.push(pivot);
    rig.add(pivot);
  }
  const tail = new THREE.Group();
  tail.position.set(0, 1.22, -0.78);
  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.32, 8), fur);
  t1.position.y = 0.16;
  const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.26, 8), fur);
  t2.position.set(0, 0.4, 0.06);
  t2.rotation.x = 0.45;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), light);
  tip.position.set(0, 0.52, 0.12);
  tail.add(t1, t2, tip);
  tail.rotation.x = -0.55;
  rig.add(tail);
  const gloves: THREE.Mesh[] = [];
  if (opts.gloves) {
    for (const s of [-1, 1]) {
      const gl = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), std('#fbfbf7', 0.5));
      gl.position.set(s * 0.55, 1.5, 0.45);
      rig.add(gl);
      gloves.push(gl);
    }
  }
  g.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) m.castShadow = true;
  });
  return { g, rig, legs, tail, head, gloves, parts: { body, chest, skull, snout, ears, paws } };
}

// A trotting or idle step: the legs swing, the tail wags.
export function animateHound(h: Hound3D, t: number, run = 0) {
  h.legs.forEach((l, i) => {
    const ph = i === 0 || i === 3 ? 0 : Math.PI;
    l.rotation.x = run > 0 ? Math.sin(t * 14 + ph) * 0.6 * run : Math.sin(t * 2 + i) * 0.04;
  });
  h.tail.rotation.z = Math.sin(t * 8) * 0.45;
}

// Frees every shape and material under an object (a world's root).
export function disposeTree(o: THREE.Object3D) {
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    // Each material's own textures too (a box can have one a face, and a
    // surface a normal map: three/texKit.ts).
    for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      const sm = x as THREE.MeshStandardMaterial;
      sm.map?.dispose();
      sm.normalMap?.dispose();
      x.dispose();
    }
  });
}

// An LED texture from ledBoard.ts's pixels.
export function ledTexture(p: { w: number; h: number; data: Uint8Array; smooth?: boolean }): THREE.DataTexture {
  const t = new THREE.DataTexture(p.data, p.w, p.h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  // LED dots stay sharp; the smooth font is filtered, with mipmaps so it
  // stays clean far off.
  t.magFilter = p.smooth ? THREE.LinearFilter : THREE.NearestFilter;
  t.minFilter = p.smooth ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = !!p.smooth;
  if (p.smooth) t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
