import * as THREE from 'three';
import type { Hound3D } from '../three/hound3d';
import type { HoundOutfit, Worn } from './outfit';

// The yard's hound in its Kennel clothes (Steve, Dec 2026: the Kennel shows
// Calliope in antlers, a sweater and booties; the yard showed a plain dog).
// Plain three.js on makeHound3D's model, in its own units (about 2 tall,
// facing +z, the head at (0, 1.72, 0.78), the body along z at y = 1). Every
// kind the Kennel sells has a shape here; a kind it doesn't know gets its
// slot's stand-in in the item's colour (a beanie, a sweater, booties), so a
// new Kennel item still shows. The breeds change the model's proportions.
// Shapes and materials are the hound's own, freed with it (disposeTree).

const mat = (c: string, r = 0.75, metal = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: metal });
const glossy = (c: string) => mat(c, 0.25);
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  return o;
};

export function dressHound(h: Hound3D, o: HoundOutfit | null | undefined) {
  if (!o) return;
  if (o.breed) breed(h, o.breed, !!o.head);
  if (o.body) body(h, o.body);
  if (o.head) head(h, o.head);
  if (o.face) face(h, o.face);
  if (o.feet) feet(h, o.feet);
  if (o.neck && (o.neck.kind === 'luckytag' || o.neck.kind === 'goldhound')) tag(h, o.neck);
  if (o.neck && o.neck.kind === 'bell') bell(h, o.neck);
  h.g.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) m.castShadow = true;
  });
}

// Corgis are long and low, frenchies stocky with a short face and bat
// ears, poodles have puffs.
function breed(h: Hound3D, b: NonNullable<HoundOutfit['breed']>, hat: boolean) {
  const { body, chest, snout, ears, skull } = h.parts;
  if (b === 'corgi') {
    const s = 0.55;
    for (const l of h.legs) l.scale.y = s;
    h.rig.position.y = -0.8 * (1 - s);
    body.scale.z *= 1.15;
    for (const e of ears) e.scale.multiplyScalar(1.15);
  } else if (b === 'frenchie') {
    snout.scale.set(1.25, 1.1, 0.45);
    snout.position.z = 0.24;
    skull.scale.set(1.12, 1, 1);
    body.scale.x *= 1.18;
    chest.scale.x *= 1.15;
    for (const l of h.legs) l.scale.y = 0.85;
    h.rig.position.y = -0.12;
  } else if (b === 'poodle') {
    const puff = mat(((skull.material as THREE.MeshStandardMaterial).color as THREE.Color).getStyle(), 0.95);
    // The topknot, unless a hat sits there.
    if (!hat) h.head.add(mesh(new THREE.SphereGeometry(0.22, 14, 10), puff, 0, 0.3, -0.04));
    for (const l of h.legs) l.add(mesh(new THREE.SphereGeometry(0.15, 12, 8), puff, 0, -0.62, 0));
    h.tail.add(mesh(new THREE.SphereGeometry(0.14, 12, 8), puff, 0, 0.55, 0.12));
    h.rig.add(mesh(new THREE.SphereGeometry(0.42, 14, 10), puff, 0, 1.12, 0.42));
  }
}

// A garment over the body: the body's own capsule, a little bigger, from the
// chest to the hips.
function sleeve(h: Hound3D, m: THREE.Material, len = 0.75, z = 0.12, grow = 1.08) {
  const s = mesh(new THREE.CapsuleGeometry(0.34 * grow, len, 6, 14), m, 0, 1.0, z);
  s.rotation.x = Math.PI / 2;
  s.scale.set(0.82 * grow, 1, 1.05);
  h.rig.add(s);
  return s;
}
// A band round the body (the torus's axis is z, the body's).
function band(h: Hound3D, m: THREE.Material, z: number, tube = 0.05, r = 0.41) {
  const b = mesh(new THREE.TorusGeometry(r, tube, 8, 24), m, 0, 1.0, z);
  b.scale.x = 0.84;
  h.rig.add(b);
  return b;
}
function hood(h: Hound3D, m: THREE.Material) {
  const hd = mesh(new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, 1.5, 0.42);
  hd.rotation.x = -1.2;
  hd.scale.set(1, 1, 0.7);
  h.rig.add(hd);
}

function body(h: Hound3D, w: Worn) {
  const c = mat(w.color, 0.85);
  const acc = w.accent ? mat(w.accent, 0.8) : c;
  switch (w.kind) {
    case 'belt': {
      band(h, mat(w.color, 0.35, 0.6), 0.05, 0.07);
      h.rig.add(mesh(new THREE.BoxGeometry(0.26, 0.2, 0.06), mat(w.accent ?? w.color, 0.3, 0.7), 0, 0.68, 0.05));
      return;
    }
    case 'cape': {
      const cape = mesh(new THREE.CylinderGeometry(0.4, 0.5, 1.25, 20, 1, true, -Math.PI / 2 - 1.2, 2.4), mat(w.color, 0.7), 0, 1.06, -0.15);
      cape.rotation.x = Math.PI / 2;
      (cape.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      h.rig.add(cape);
      // The clasp at the neck, in the accent.
      h.rig.add(mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(w.accent ?? '#f2c430', 0.3, 0.5), 0, 1.36, 0.74));
      return;
    }
    case 'tutu': {
      const t = mesh(new THREE.CylinderGeometry(0.34, 0.5, 0.12, 24, 1, true), mat(w.color, 0.9), 0, 1.0, -0.3);
      t.rotation.x = Math.PI / 2;
      (t.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      h.rig.add(t);
      const t2 = t.clone();
      t2.material = mat(w.accent ?? w.color, 0.9);
      (t2.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      t2.position.z = -0.42;
      t2.scale.setScalar(0.9);
      h.rig.add(t2);
      return;
    }
    case 'tux': {
      sleeve(h, mat(w.color, 0.55));
      h.rig.add(mesh(new THREE.SphereGeometry(0.33, 14, 10), mat(w.accent ?? '#ffffff', 0.6), 0, 1.05, 0.58));
      const bow = mesh(new THREE.BoxGeometry(0.26, 0.09, 0.05), mat('#d12f3f', 0.5), 0, 1.38, 0.82);
      h.rig.add(bow);
      // Tails behind.
      for (const s of [-1, 1]) {
        const tl = mesh(new THREE.BoxGeometry(0.14, 0.04, 0.45), mat(w.color, 0.55), s * 0.12, 0.88, -0.78);
        tl.rotation.x = 0.5;
        h.rig.add(tl);
      }
      return;
    }
    case 'puffer': {
      sleeve(h, mat(w.color, 0.45), 0.75, 0.12, 1.16);
      for (const z of [-0.2, 0.12, 0.44]) band(h, mat(w.accent ?? w.color, 0.5), z, 0.035, 0.44);
      return;
    }
    case 'hoodie':
    case 'raincoat': {
      const m = w.kind === 'raincoat' ? glossy(w.color) : c;
      sleeve(h, m);
      hood(h, m);
      h.rig.add(mesh(new THREE.SphereGeometry(0.37, 14, 10), m, 0, 1.06, 0.5));
      if (w.kind === 'hoodie') h.rig.add(mesh(new THREE.BoxGeometry(0.3, 0.14, 0.04), acc, 0, 0.92, 0.82));
      return;
    }
    case 'trench': {
      sleeve(h, mat(w.color, 0.8), 0.95, 0.02);
      band(h, mat(w.accent ?? '#8a6a3f', 0.7), 0.1, 0.045, 0.39);
      h.rig.add(mesh(new THREE.SphereGeometry(0.37, 14, 10), mat(w.color, 0.8), 0, 1.06, 0.5));
      return;
    }
    default: {
      // A sweater, and every body item not drawn yet: a knit body with
      // bands of the accent (Calliope's green one with red zigzags).
      sleeve(h, c);
      h.rig.add(mesh(new THREE.SphereGeometry(0.37, 14, 10), c, 0, 1.06, 0.5));
      for (const z of [-0.12, 0.22]) band(h, acc, z, 0.06, 0.42);
      band(h, acc, 0.56, 0.06, 0.36);
    }
  }
}

function pompom(c: string, y: number, x = 0, z = 0) {
  return mesh(new THREE.SphereGeometry(0.075, 10, 8), mat(c, 0.95), x, y, z);
}

function head(h: Hound3D, w: Worn) {
  const hd = h.head;
  const c = mat(w.color, 0.8);
  const acc = mat(w.accent ?? '#ffffff', 0.8);
  switch (w.kind) {
    case 'antlers': {
      const horn = mat(w.color, 0.85);
      for (const s of [-1, 1]) {
        const g = new THREE.Group();
        g.position.set(s * 0.13, 0.24, -0.02);
        g.rotation.z = -s * 0.35;
        const beam = mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.42, 6), horn, 0, 0.21, 0);
        const t1 = mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.2, 6), horn, s * 0.07, 0.24, 0.02);
        t1.rotation.z = -s * 0.9;
        const t2 = mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.16, 6), horn, -s * 0.05, 0.36, 0);
        t2.rotation.z = s * 0.7;
        g.add(beam, t1, t2);
        hd.add(g);
      }
      // The headband and its bell.
      const bandG = mesh(new THREE.TorusGeometry(0.29, 0.025, 6, 20, Math.PI), mat(w.accent ?? '#d12f3f', 0.6), 0, 0.02, 0);
      hd.add(bandG);
      hd.add(mesh(new THREE.SphereGeometry(0.045, 10, 8), mat('#e0b84f', 0.3, 0.7), 0, 0.3, 0.08));
      return;
    }
    case 'miner': {
      // Hound Legends' Miner's Helmet (0500; the game's own shape, hound-game
      // PR 62): a hard hat sat on top so the eyes show, its lamp at the front.
      const dome = mesh(new THREE.SphereGeometry(0.27, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(w.color, 0.35), 0, 0.2, -0.02);
      dome.scale.set(1, 0.95, 1.1);
      const brim = mesh(new THREE.CylinderGeometry(0.33, 0.34, 0.035, 24), mat(w.color, 0.35), 0, 0.2, 0);
      brim.scale.z = 1.12;
      const ridge = mesh(new THREE.TorusGeometry(0.27, 0.03, 6, 18, Math.PI), mat(w.color, 0.5), 0, 0.2, -0.02);
      ridge.rotation.y = Math.PI / 2;
      ridge.scale.set(1.1, 0.95, 1);
      const rim = mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 16), mat('#6b5320', 0.5, 0.4), 0, 0.33, 0.26);
      rim.rotation.x = Math.PI / 2;
      const lamp = mesh(new THREE.SphereGeometry(0.07, 14, 10), new THREE.MeshBasicMaterial({ color: w.accent ?? '#fff3c0' }), 0, 0.33, 0.3);
      lamp.scale.z = 0.5;
      hd.add(dome, brim, ridge, rim, lamp);
      return;
    }
    case 'party': {
      const cone = mesh(new THREE.ConeGeometry(0.14, 0.42, 16), c, 0.04, 0.48, 0);
      cone.rotation.z = -0.2;
      hd.add(cone, pompom('#ffffff', 0.7, 0.08));
      return;
    }
    case 'crown': {
      const gold = mat(w.color, 0.25, 0.8);
      hd.add(mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.12, 20, 1, true), gold, 0, 0.32, 0));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        hd.add(mesh(new THREE.ConeGeometry(0.035, 0.1, 6), gold, Math.sin(a) * 0.16, 0.42, Math.cos(a) * 0.16));
      }
      hd.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), mat('#d12f3f', 0.2), 0, 0.33, 0.17));
      return;
    }
    case 'santa': {
      const cone = mesh(new THREE.ConeGeometry(0.22, 0.46, 16), c, 0, 0.5, -0.04);
      cone.rotation.x = -0.45;
      const brim = mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 20), acc, 0, 0.29, 0);
      brim.rotation.x = Math.PI / 2;
      hd.add(cone, brim, pompom(w.accent ?? '#ffffff', 0.68, 0, -0.24));
      return;
    }
    case 'witch':
    case 'pilgrim': {
      const brim = mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.025, 24), c, 0, 0.27, 0);
      const top =
        w.kind === 'witch'
          ? mesh(new THREE.ConeGeometry(0.18, 0.58, 16), c, 0, 0.56, -0.03)
          : mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.34, 18), c, 0, 0.45, 0);
      if (w.kind === 'witch') top.rotation.x = -0.18;
      const bandM = mesh(new THREE.CylinderGeometry(w.kind === 'witch' ? 0.17 : 0.185, w.kind === 'witch' ? 0.18 : 0.19, 0.06, 18, 1, true), acc, 0, 0.32, 0);
      hd.add(brim, top, bandM);
      if (w.kind === 'pilgrim') hd.add(mesh(new THREE.BoxGeometry(0.09, 0.07, 0.02), mat(w.accent ?? '#e0b84f', 0.3, 0.7), 0, 0.32, 0.19));
      return;
    }
    case 'pumpkin': {
      const p = mesh(new THREE.SphereGeometry(0.24, 16, 12), mat(w.color, 0.7), 0, 0.33, 0);
      p.scale.set(1, 0.65, 1);
      hd.add(p, mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.1, 6), mat('#4f7a2c', 0.8), 0, 0.53, 0));
      return;
    }
    case 'turkey': {
      const t = mesh(new THREE.SphereGeometry(0.22, 14, 10), mat(w.color, 0.7), 0, 0.36, -0.02);
      t.scale.set(1.1, 0.7, 0.9);
      hd.add(t);
      for (const s of [-1, 1]) {
        const leg = mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.22, 6), mat(w.accent ?? '#e07b2a', 0.7), s * 0.12, 0.5, -0.12);
        leg.rotation.x = -0.6;
        leg.rotation.z = -s * 0.3;
        hd.add(leg, mesh(new THREE.SphereGeometry(0.04, 8, 6), mat('#f5ecd8', 0.8), s * 0.15, 0.6, -0.2));
      }
      return;
    }
    default: {
      // A beanie, and every hat not drawn yet.
      const dome = mesh(new THREE.SphereGeometry(0.31, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), c, 0, 0.1, -0.01);
      dome.scale.set(1, 0.85, 1.05);
      const cuff = mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 22), c, 0, 0.11, -0.01);
      cuff.rotation.x = Math.PI / 2;
      hd.add(dome, cuff, pompom(w.accent ?? w.color, 0.38));
    }
  }
}

function face(h: Hound3D, w: Worn) {
  const hd = h.head;
  if (w.kind === 'mask') {
    const m = mesh(new THREE.TorusGeometry(0.28, 0.06, 6, 20, Math.PI * 0.75), mat(w.color, 0.5), 0, 0.06, 0.02);
    m.rotation.set(Math.PI / 2, 0, Math.PI * 0.125);
    m.rotation.order = 'XZY';
    // Two eye panels over the band, edged in the accent.
    for (const s of [-1, 1]) {
      const p = mesh(new THREE.CircleGeometry(0.085, 16), mat(w.color, 0.5), s * 0.12, 0.07, 0.3);
      const e = mesh(new THREE.TorusGeometry(0.085, 0.012, 6, 16), mat(w.accent ?? '#e0b84f', 0.3, 0.6), s * 0.12, 0.07, 0.305);
      hd.add(p, e);
    }
    return;
  }
  const frame = mat(w.color, 0.35, 0.3);
  for (const s of [-1, 1]) {
    hd.add(mesh(new THREE.TorusGeometry(0.075, 0.013, 6, 18), frame, s * 0.125, 0.06, 0.315));
    if (w.kind === 'sun') hd.add(mesh(new THREE.CircleGeometry(0.072, 16), mat('#14161e', 0.1, 0.2), s * 0.125, 0.06, 0.318));
  }
  hd.add(mesh(new THREE.BoxGeometry(0.1, 0.015, 0.015), frame, 0, 0.07, 0.32));
}

function feet(h: Hound3D, w: Worn) {
  for (const l of h.legs) {
    switch (w.kind) {
      case 'rainboots': {
        l.add(mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.32, 12), glossy(w.color), 0, -0.66, 0.01));
        break;
      }
      case 'gripboots': {
        // Hound Legends' Grip Boots (0500; the game's shape): tall work boots
        // on thick, toothed soles.
        l.add(mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.28, 12), mat(w.color, 0.85), 0, -0.68, 0.01));
        const toe = mesh(new THREE.SphereGeometry(0.13, 12, 8), mat(w.color, 0.85), 0, -0.77, 0.08);
        toe.scale.set(1, 0.65, 1.15);
        const dark = mat(w.accent ?? '#3a2c22', 0.95);
        const top = mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 14), dark, 0, -0.54, 0.01);
        top.rotation.x = Math.PI / 2;
        l.add(toe, top, mesh(new THREE.BoxGeometry(0.27, 0.05, 0.36), dark, 0, -0.83, 0.05));
        break;
      }
      case 'sneakers': {
        const shoe = mesh(new THREE.SphereGeometry(0.13, 12, 8), mat(w.color, 0.6), 0, -0.78, 0.05);
        shoe.scale.set(1, 0.7, 1.4);
        const sole = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 14), mat(w.accent ?? '#ffffff', 0.7), 0, -0.83, 0.05);
        sole.scale.z = 1.4;
        l.add(shoe, sole);
        break;
      }
      default: {
        // Booties, and every shoe not drawn yet: a soft boot with a white cuff.
        l.add(mesh(new THREE.CylinderGeometry(0.12, 0.135, 0.2, 12), mat(w.color, 0.9), 0, -0.72, 0.02));
        const cuff = mesh(new THREE.TorusGeometry(0.12, 0.04, 6, 14), mat('#fbfbf7', 0.95), 0, -0.61, 0.02);
        cuff.rotation.x = Math.PI / 2;
        l.add(cuff);
      }
    }
  }
}

function tag(h: Hound3D, w: Worn) {
  const t = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 16), mat(w.accent ?? '#f0c24a', 0.3, 0.7), 0, 1.24, 0.86);
  t.rotation.x = Math.PI / 2 - 0.3;
  h.rig.add(t);
}

// Hound Legends' Brass Bell (0500; the game's shape): a strap with a brass
// bell on it, over the collar ring makeHound3D draws in the strap's colour
// (houndLookOf counts the bell as a collar).
function bell(h: Hound3D, w: Worn) {
  const strap = mesh(new THREE.TorusGeometry(0.22, 0.09, 8, 20), mat(w.color, 0.8), 0, 1.42, 0.6);
  strap.rotation.x = 1.1;
  const brass = mat(w.accent ?? '#e2b23c', 0.35, 0.15);
  const b = new THREE.Group();
  b.position.set(0, 1.36, 0.9);
  b.add(
    mesh(new THREE.SphereGeometry(0.075, 12, 8), brass, 0, 0.05, 0),
    mesh(new THREE.CylinderGeometry(0.075, 0.13, 0.13, 16), brass, 0, -0.02, 0),
    mesh(new THREE.SphereGeometry(0.035, 8, 6), mat('#6b5320', 0.5, 0.4), 0, -0.1, 0),
  );
  h.rig.add(strap, b);
}
