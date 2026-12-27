import * as THREE from 'three';
import { boxUV, tintTex } from '../three/texKit';

// The yard's doghouse is the house your hound has in the Kennel (Steve, Dec
// 2026: "Let's do users dog and house at a minimum"): the Hound House, the Red
// Barn, the Log Cabin, the Beach Bungalow, the Modern Glass House, the
// Treehouse, the Castle, the Doghouse Mansion, the Arcade Doghouse, the
// Gingerbread House and the Igloo (kennel/yardItems.ts's house slot). Plain
// three.js, in the yard's feet: the house stands on y = 0, its front facing
// +z, about 5 across; the world puts the hound's name where `sign` says. A
// house id it doesn't know is the Hound House.

export interface House {
  g: THREE.Group;
  // Where the name sign goes on the front, and how wide it may be.
  sign: { y: number; z: number; max: number };
  // Where the hound sleeps at night, in the house's own space: bed is where
  // it lies (z, and y for a raised floor), its nose just out of the door so
  // its head shows; step is the doorstep on the ground it goes in from.
  bed: { z: number; y: number; step: number };
}

// In by a door whose front is at z (its floor at y): lying there, its head
// and front paws are out of the door and the rest is inside.
const inDoor = (z: number, y = 0, step = z + 2.4) => ({ z: z - 1.0, y, step });

const std = (c: string, r = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: metal });
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  return b;
};
// A pitched roof: two slabs meeting at the ridge, over a body w wide and d
// deep whose walls end at y.
function roof(g: THREE.Group, w: number, d: number, y: number, rise: number, m: THREE.Material, over = 0.4) {
  const half = w / 2 + over;
  const len = Math.hypot(half, rise);
  const ang = Math.atan2(rise, half);
  for (const s of [-1, 1]) {
    const r = box(len, 0.25, d + over * 1.6, m, (s * half) / 2, y + rise / 2, 0);
    r.rotation.z = -s * ang;
    g.add(r);
  }
}
// The triangle under the roof, front and back.
function gables(g: THREE.Group, w: number, d: number, y: number, rise: number, m: THREE.Material) {
  for (const s of [1, -1]) {
    const z = s * (d / 2 + 0.01);
    const t = new THREE.BufferGeometry();
    // Wound so each faces outward.
    t.setAttribute('position', new THREE.Float32BufferAttribute([(-s * w) / 2, y, z, (s * w) / 2, y, z, 0, y + rise, z], 3));
    t.computeVertexNormals();
    g.add(new THREE.Mesh(t, m));
  }
}
function door(g: THREE.Group, w: number, h: number, z: number, y0 = 0, arch = false) {
  const m = std('#1b120c', 1);
  g.add(box(w, h, 0.05, m, 0, y0 + h / 2, z));
  if (arch) {
    const a = new THREE.Mesh(new THREE.CircleGeometry(w / 2, 16, 0, Math.PI), m);
    a.position.set(0, y0 + h, z + 0.03);
    g.add(a);
  }
}

export function buildHouse(id: string | null | undefined, wood: THREE.Texture): House {
  const g = new THREE.Group();
  const woodMat = (c: string, rx = 2, ry = 4) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, map: tintTex(wood, rx, ry) });
  let sign = { y: 3.3, z: 2.79, max: 4.6 };
  let bed = inDoor(2.77);
  switch (id) {
    case 'house_barn': {
      const red = woodMat('#b8392e');
      const body = box(5, 3.6, 5.5, red, 0, 1.8, 0);
      boxUV(body.geometry, 1);
      g.add(body);
      gables(g, 5, 5.5, 3.6, 2.2, red);
      roof(g, 5, 5.5, 3.6, 2.2, std('#3d3a3a', 0.8));
      const trim = std('#f4efe6', 0.7);
      for (const sx of [-1, 1]) g.add(box(0.18, 3.6, 0.1, trim, sx * 2.45, 1.8, 2.78));
      door(g, 2, 2.4, 2.78);
      for (const s of [-1, 1]) {
        const x = box(0.14, 2.9, 0.06, trim, 0, 1.2, 2.82);
        x.rotation.z = s * 0.69;
        g.add(x);
      }
      g.add(box(2.3, 0.14, 0.06, trim, 0, 2.45, 2.82));
      sign = { y: 4.25, z: 2.82, max: 3 };
      bed = inDoor(2.78);
      break;
    }
    case 'house_cabin': {
      const log = std('#7a4e2c', 0.9);
      g.add(box(4.8, 3.6, 5.3, std('#5e3c22', 0.95), 0, 1.8, 0));
      for (let i = 0; i < 6; i++) {
        const y = 0.3 + i * 0.6;
        const f = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 5.6, 10), log);
        f.rotation.z = Math.PI / 2;
        f.position.set(0, y, 2.65);
        const b = f.clone();
        b.position.z = -2.65;
        g.add(f, b);
        for (const sx of [-1, 1]) {
          const s = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 6, 10), log);
          s.rotation.x = Math.PI / 2;
          s.position.set(sx * 2.45, y + 0.3, 0);
          g.add(s);
        }
      }
      gables(g, 5.4, 5.6, 3.6, 2, std('#6a4428', 0.95));
      roof(g, 5.4, 5.6, 3.6, 2, std('#3f4a33', 0.9));
      door(g, 1.7, 2.4, 2.97);
      sign = { y: 2.95, z: 3.0, max: 4 };
      bed = inDoor(2.97);
      break;
    }
    case 'house_bungalow': {
      const stilt = std('#8a6a4a', 0.9);
      for (const [x, z] of [[-2.3, -2.4], [2.3, -2.4], [-2.3, 2.4], [2.3, 2.4]]) g.add(box(0.3, 1, 0.3, stilt, x, 0.5, z));
      g.add(box(5.8, 0.25, 6.2, woodMat('#c49a6c', 3, 3), 0, 1.1, 0.2));
      g.add(box(4.8, 3, 5, woodMat('#7fc4c9'), 0, 2.7, 0));
      const thatch = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.6, 4), std('#d9b56a', 1));
      thatch.rotation.y = Math.PI / 4;
      thatch.position.y = 5.5;
      thatch.scale.z = 1.05;
      g.add(thatch);
      door(g, 1.6, 2.3, 2.52, 1.22);
      sign = { y: 3.2, z: 2.55, max: 3.6 };
      bed = inDoor(2.52, 0.62); // the chin on the sill, under the sign
      break;
    }
    case 'house_glass': {
      g.add(box(5.8, 0.4, 6, std('#b9b9b4', 0.9), 0, 0.2, 0));
      const glass = new THREE.MeshStandardMaterial({ color: '#a9d6ee', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.45 });
      g.add(box(5, 3.2, 5.2, glass, 0, 2, 0));
      const frame = std('#2b2e36', 0.4, 0.5);
      for (const x of [-2.5, -0.85, 0.85, 2.5]) g.add(box(0.12, 3.2, 0.12, frame, x, 2, 2.6));
      for (const x of [-2.5, 2.5]) g.add(box(0.12, 3.2, 0.12, frame, x, 2, -2.6));
      g.add(box(6.4, 0.35, 6.6, std('#f2f2ef', 0.6), 0, 3.75, 0));
      // A cushion inside, seen through the glass.
      g.add(box(2.6, 0.4, 2, std('#e07b5a', 0.9), 0, 0.6, -0.8));
      sign = { y: 3.75, z: 3.32, max: 4.4 };
      bed = { z: -0.4, y: 0.8, step: 3.6 };
      break;
    }
    case 'house_treehouse': {
      const bark = std('#6b4a2e', 0.95);
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 3.2, 12), bark).translateY(1.6));
      g.add(box(6, 0.3, 6, woodMat('#a77c52', 3, 3), 0, 3.3, 0));
      const body = box(4, 2.6, 4, woodMat('#c49a6c'), 0, 4.75, 0);
      boxUV(body.geometry, 1);
      g.add(body);
      gables(g, 4, 4, 6.05, 1.6, woodMat('#c49a6c'));
      roof(g, 4, 4, 6.05, 1.6, std('#4f6b3a', 0.9));
      door(g, 1.3, 1.8, 2.02, 3.45);
      // The ladder.
      const rung = std('#8a6a4a', 0.9);
      for (const sx of [-0.5, 0.5]) {
        const rail = box(0.12, 3.6, 0.12, rung, sx, 1.7, 3.4);
        rail.rotation.x = -0.18;
        g.add(rail);
      }
      for (let i = 0; i < 5; i++) g.add(box(1.0, 0.1, 0.1, rung, 0, 0.5 + i * 0.65, 3.62 - i * 0.12));
      sign = { y: 5.75, z: 2.04, max: 3.4 };
      bed = inDoor(2.02, 2.85, 3.9); // the chin on the sill, under the sign
      break;
    }
    case 'house_castle': {
      const stone = std('#a7a49c', 0.95);
      g.add(box(5, 3.6, 5, stone, 0, 1.8, 0));
      for (let i = 0; i < 5; i++) {
        g.add(box(0.6, 0.6, 0.5, stone, -2.1 + i * 1.05, 3.9, 2.3));
        g.add(box(0.6, 0.6, 0.5, stone, -2.1 + i * 1.05, 3.9, -2.3));
      }
      for (const sx of [-1, 1]) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 5.2, 14), stone);
        t.position.set(sx * 2.6, 2.6, 2.4);
        const c = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.8, 14), std('#3b5aa8', 0.7));
        c.position.set(sx * 2.6, 6.1, 2.4);
        g.add(t, c);
      }
      door(g, 1.6, 1.8, 2.52, 0, true);
      sign = { y: 3.05, z: 2.53, max: 3.2 };
      bed = inDoor(2.52);
      break;
    }
    case 'house_mansion': {
      const wall = std('#f1ece2', 0.85);
      g.add(box(7, 4.6, 5.5, wall, 0, 2.3, 0));
      gables(g, 7, 5.5, 4.6, 2.2, wall);
      roof(g, 7, 5.5, 4.6, 2.2, std('#3a3f4a', 0.8));
      const col = std('#ffffff', 0.6);
      for (const x of [-1.6, 1.6]) g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 4.4, 12), col).translateX(x).translateY(2.2).translateZ(3.3));
      g.add(box(4.4, 0.3, 1.4, wall, 0, 4.5, 3.1));
      const win = std('#ffe3a0', 0.4);
      for (const x of [-2.6, 2.6]) for (const y of [1.4, 3.3]) g.add(box(0.9, 1.0, 0.05, win, x, y, 2.78));
      door(g, 1.4, 2.4, 2.78);
      sign = { y: 3.45, z: 2.8, max: 3 };
      bed = inDoor(2.78);
      break;
    }
    case 'house_arcade': {
      g.add(box(5, 4, 5.5, std('#2a1f45', 0.6), 0, 2, 0));
      const neon = (c: string) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: 0.4 });
      for (const [x, y, w, h] of [[0, 4, 5.1, 0.12], [0, 0.06, 5.1, 0.12], [-2.5, 2, 0.12, 4], [2.5, 2, 0.12, 4]] as const) g.add(box(w, h, 0.08, neon('#ff4fd8'), x, y, 2.78));
      g.add(box(5.4, 1.1, 0.6, std('#14101f', 0.5), 0, 4.6, 2.4));
      g.add(box(5.4, 0.1, 0.62, neon('#3fe6ff'), 0, 4.05, 2.4));
      door(g, 1.8, 2.5, 2.78);
      sign = { y: 4.6, z: 2.72, max: 4.8 };
      bed = inDoor(2.78);
      break;
    }
    case 'house_gingerbread': {
      const ginger = std('#a8642f', 0.9);
      g.add(box(5, 3.6, 5.5, ginger, 0, 1.8, 0));
      gables(g, 5, 5.5, 3.6, 2.3, ginger);
      roof(g, 5, 5.5, 3.6, 2.3, std('#7a4520', 0.9));
      const icing = std('#fbf7f0', 0.6);
      g.add(box(5.2, 0.2, 0.15, icing, 0, 3.6, 2.8));
      for (const s of [-1, 1]) {
        const e = box(3.5, 0.18, 0.18, icing, s * 1.35, 4.72, 2.9);
        e.rotation.z = -s * 0.74;
        g.add(e);
      }
      const candy = ['#d12f3f', '#2f9e5a', '#f0c24a'];
      for (let i = 0; i < 6; i++) g.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), std(candy[i % 3], 0.4)).translateX(-2.1 + i * 0.84).translateY(3.35).translateZ(2.82));
      door(g, 1.6, 2.3, 2.78, 0, true);
      sign = { y: 4.2, z: 2.82, max: 2.4 };
      bed = inDoor(2.78);
      break;
    }
    case 'house_igloo': {
      const snow = std('#eef5fb', 0.6);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(3, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), snow);
      g.add(dome);
      const seam = std('#c9dbea', 0.7);
      for (const y of [0.8, 1.6, 2.3]) {
        const r = Math.sqrt(9 - y * y);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.04, 6, 40), seam);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = y;
        g.add(ring);
      }
      const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1.8, 18, 1, false, -Math.PI / 2, Math.PI), snow);
      tunnel.rotation.x = Math.PI / 2;
      tunnel.rotation.z = Math.PI / 2;
      tunnel.position.set(0, 0, 3);
      g.add(tunnel);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.85, 16, 0, Math.PI), std('#1b2430', 1));
      hole.position.set(0, 0, 3.91);
      g.add(hole);
      sign = { y: 2.05, z: 2.25, max: 3.2 };
      bed = { z: 0.4, y: 0, step: 5.4 };
      break;
    }
    default: {
      // The Hound House.
      const dhWood = woodMat('#c49a6c');
      const body = box(5, 4, 5.5, dhWood, 0, 2, 0);
      boxUV(body.geometry, 1);
      g.add(body);
      gables(g, 5, 5.5, 4, 2.4, dhWood);
      roof(g, 5, 5.5, 4, 2.4, std('#4b3a33', 0.9), 0.4);
      door(g, 1.8, 2.6, 2.77);
    }
  }
  g.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return { g, sign, bed };
}
