import * as THREE from 'three';

// Your Kennel garden in the yard (0162's three plots; Steve, Dec 2026: "maybe
// the garden if they have one"): a raised wooden bed along the fence, each
// plot's plant at its stage (0 just planted, 1 sprouting, 2 nearly there, 3
// bloomed) in the seed's own look, like garden/PlantArt.tsx draws it. Plain
// three.js in the yard's feet, the bed's middle at the origin, its long side
// along x. A seed it doesn't know blooms as a flower in its bud colour.

export interface GardenPlot3D {
  seedId: string;
  stage: 0 | 1 | 2 | 3;
}

const BUD: Record<string, string> = {
  daisy: '#f4f1e6',
  sunflower: '#f2c443',
  tulip: '#e2525c',
  lavender: '#9b7fd6',
  strawberry: '#f4f1e6',
  rose: '#e04f6f',
  giant_sunflower: '#f2c443',
  pumpkin: '#f0a04b',
  holly: '#c8323c',
  bluebell: '#6f8fe0',
  watermelon: '#7fbf5a',
};

const std = (c: string, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const at = (o: THREE.Object3D, x: number, y: number, z: number) => {
  o.position.set(x, y, z);
  return o;
};

export function buildGarden(plots: (GardenPlot3D | null)[]): THREE.Group {
  const g = new THREE.Group();
  const plank = std('#8c6a47', 0.95);
  const W = 6.6;
  const D = 1.8;
  for (const z of [-D / 2, D / 2]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W, 0.7, 0.18), plank), 0, 0.35, z));
  for (const x of [-W / 2, W / 2]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, D), plank), x, 0.35, 0));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.5, D - 0.2), std('#4a3324', 1)), 0, 0.3, 0));
  const leaf = std('#5fb456', 0.8);
  const stem = std('#4f9a48', 0.8);
  plots.slice(0, 3).forEach((p, i) => {
    if (!p) return;
    const x = (i - 1) * 2.1;
    const base = new THREE.Group();
    base.position.set(x, 0.55, 0);
    g.add(base);
    if (p.stage === 0) {
      const mound = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), std('#5c3f2b', 1));
      mound.scale.y = 0.5;
      base.add(mound);
      return;
    }
    const big = p.seedId === 'giant_sunflower' ? 1.5 : p.seedId === 'sunflower' ? 1.25 : 1;
    const h = (p.stage === 1 ? 0.4 : p.stage === 2 ? 1.0 : 1.4) * big;
    const kind = p.seedId;
    // Low plants: a leafy mound, fruit on it once bloomed.
    if (kind === 'strawberry' || kind === 'holly' || kind === 'pumpkin' || kind === 'watermelon') {
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.55 * Math.min(1, h), 12, 8), kind === 'holly' ? std('#2f6b3a', 0.7) : leaf);
      bush.scale.y = 0.6;
      base.add(bush);
      if (p.stage === 3) {
        if (kind === 'pumpkin' || kind === 'watermelon') {
          const fruit = new THREE.Mesh(new THREE.SphereGeometry(kind === 'pumpkin' ? 0.42 : 0.4, 14, 10), std(kind === 'pumpkin' ? '#e8862f' : '#3f8a3a', 0.6));
          fruit.scale.set(kind === 'watermelon' ? 1.35 : 1.1, 0.8, 1);
          base.add(at(fruit, 0.35, 0.25, 0.3));
        } else {
          const berry = std(kind === 'holly' ? '#c8323c' : '#e0303f', 0.4);
          for (let k = 0; k < 6; k++) base.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), berry), Math.cos(k * 1.1) * 0.35, 0.25 + (k % 2) * 0.08, Math.sin(k * 1.1) * 0.3 + 0.1));
        }
      }
      return;
    }
    base.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, h, 6), stem), 0, h / 2, 0));
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.16 * big, 8, 6), leaf);
      l.scale.set(1.8, 0.4, 0.9);
      l.rotation.z = s * 0.5;
      base.add(at(l, s * 0.2 * big, h * 0.4, 0));
    }
    if (p.stage === 1) return;
    const color = BUD[kind] ?? '#e2525c';
    if (p.stage === 2) {
      base.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.12 * big, 10, 8), std(color, 0.6)), 0, h + 0.05, 0));
      return;
    }
    const top = new THREE.Group();
    top.position.y = h;
    base.add(top);
    if (kind === 'sunflower' || kind === 'giant_sunflower' || kind === 'daisy') {
      const r = (kind === 'daisy' ? 0.2 : 0.3) * big;
      const petal = std(kind === 'daisy' ? '#f8f6ee' : '#f2c443', 0.6);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const pt = new THREE.Mesh(new THREE.SphereGeometry(r * 0.45, 8, 6), petal);
        pt.scale.set(0.45, 1, 0.2);
        pt.position.set(Math.sin(a) * r, Math.cos(a) * r, 0);
        pt.rotation.z = -a;
        top.add(pt);
      }
      top.add(at(new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 12, 8), std(kind === 'daisy' ? '#f2c443' : '#7a4a24', 0.8)), 0, 0, 0.03));
      top.rotation.x = -0.25;
    } else if (kind === 'lavender') {
      for (let k = 0; k < 7; k++) top.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), std(color, 0.7)), 0, k * 0.08 - 0.25, 0));
    } else if (kind === 'bluebell') {
      for (const s of [-1, 0, 1]) {
        const bell = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.18, 10, 1, true), std(color, 0.6));
        (bell.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
        top.add(at(bell, s * 0.14, -0.08 - Math.abs(s) * 0.12, 0));
      }
    } else {
      // A tulip's or a rose's cup, and any flower not drawn yet.
      const cup = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), std(color, 0.55));
      cup.rotation.x = Math.PI;
      cup.scale.y = kind === 'rose' ? 0.8 : 1.3;
      top.add(at(cup, 0, 0.15, 0));
    }
  });
  g.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return g;
}

export function gardenKey(plots: (GardenPlot3D | null)[] | null | undefined): string {
  return plots ? plots.map((p) => (p ? `${p.seedId}:${p.stage}` : '-')).join(',') : '';
}
