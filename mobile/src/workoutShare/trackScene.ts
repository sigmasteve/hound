import * as THREE from 'three';
import { makeHound3D, type Hound3D } from '../three/hound3d';
import { dressHound } from '../yard3d/houndDress';
import type { HoundOutfit } from '../yard3d/outfit';
import type { HoundLook } from '../fetchTrail/trailLooks';
import type { Precip, Sky } from './weather';

// The workout share card's 3D pictures (Steve, Dec 2026: "I want to be able to
// see my 3D Hound around a track"; WS1-WS6 on the design canvas). Plain
// three.js, so only TrackStill3D, loaded behind HAS_3D, imports it.
//
//   track    your hound in lane 1 of a 400 m track, the lavender trail behind
//            it how far round the last lap went (the card says the laps)
//   route    your route raised off the ground, your hound at its end
//   sticker  see-through: the whole track with your hound big in front, for
//            pasting over a photo or video in a story
//   hound    see-through: your hound alone, for the corner of a photo
//
// The sky is the run's own (dawn, day or night, and rain or snow when it
// really fell), or the one picked. Metres, y up.

export type StillMode = 'track' | 'route' | 'sticker' | 'hound';

export interface SceneOpts {
  mode: StillMode;
  sky: Sky;
  precip: Precip;
  look: HoundLook;
  outfit: HoundOutfit | null;
  // How far round the last lap the trail goes, 0..1 (1 is a whole lap).
  lap: number;
  // The route, flat, in metres (route mode).
  route: { x: number; z: number }[];
}

const STRAIGHT = 84.39;
export const HALF = STRAIGHT / 2;
const R1 = 36.5;
const LANE_W = 1.22;
export const LANE1 = R1 + LANE_W / 2;

export const SKY: Record<Sky, { top: string; horizon: string; ground: string; apron: string }> = {
  dawn: { top: '#33406e', horizon: '#f2a27a', ground: '#4f6a4a', apron: '#6c6670' },
  day: { top: '#5d9be0', horizon: '#d4e7f8', ground: '#5f8f55', apron: '#7d8a74' },
  night: { top: '#0b0d1b', horizon: '#2a3057', ground: '#232842', apron: '#2a2f45' },
};

export function stadiumShape(r: number): THREE.Shape {
  const sh = new THREE.Shape();
  sh.moveTo(-HALF, -r);
  sh.lineTo(HALF, -r);
  sh.absarc(HALF, 0, r, -Math.PI / 2, Math.PI / 2, false);
  sh.lineTo(-HALF, r);
  sh.absarc(-HALF, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  return sh;
}

function ring(r0: number, r1: number, color: string, y: number): THREE.Mesh {
  const outer = stadiumShape(r1);
  outer.holes.push(new THREE.Path(stadiumShape(r0).getPoints(80).reverse()));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(outer, 40), new THREE.MeshStandardMaterial({ color, roughness: 0.95 }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

// A point t (0..1) round a lane, counter-clockwise from the start of the home
// straight, and the way it faces (rotation.y for a model facing +z).
export function trackAt(t: number, r: number): { x: number; z: number; a: number } {
  const cu = Math.PI * r;
  const L = 2 * STRAIGHT + 2 * cu;
  let d = (((t % 1) + 1) % 1) * L;
  if (d < STRAIGHT) return { x: -HALF + d, z: r, a: Math.PI / 2 };
  d -= STRAIGHT;
  if (d < cu) {
    const a = d / r;
    return { x: HALF + Math.sin(a) * r, z: Math.cos(a) * r, a: Math.PI / 2 + a };
  }
  d -= cu;
  if (d < STRAIGHT) return { x: HALF - d, z: -r, a: -Math.PI / 2 };
  d -= STRAIGHT;
  const a = d / r;
  return { x: -HALF - Math.sin(a) * r, z: -Math.cos(a) * r, a: a - Math.PI / 2 };
}

export function skyDome(sky: Sky): THREE.Mesh {
  const g = new THREE.SphereGeometry(450, 24, 12);
  const top = new THREE.Color(SKY[sky].top);
  const hor = new THREE.Color(SKY[sky].horizon);
  const pos = g.getAttribute('position');
  const cols: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const k = Math.min(1, Math.max(0, pos.getY(i) / 450));
    c.copy(hor).lerp(top, Math.pow(k, 0.6));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
}

export function lights(s: THREE.Scene, sky: Sky, wet: boolean) {
  const dim = wet ? 0.75 : 1;
  let sun: THREE.DirectionalLight;
  if (sky === 'day') {
    s.add(new THREE.HemisphereLight('#dfe8ff', '#4a5a3a', 1.1 * dim));
    sun = new THREE.DirectionalLight('#fff4e0', 2.4 * dim);
    sun.position.set(30, 60, 25);
  } else if (sky === 'dawn') {
    s.add(new THREE.HemisphereLight('#ffd9c0', '#4a3a4a', 0.8 * dim));
    sun = new THREE.DirectionalLight('#ffb27a', 2.1 * dim);
    sun.position.set(80, 22, 40);
  } else {
    // Moonlight and the stadium's floodlights.
    s.add(new THREE.HemisphereLight('#8a98d0', '#101420', 0.6 * dim));
    sun = new THREE.DirectionalLight('#fff3d6', 1.9 * dim);
    sun.position.set(20, 70, 30);
  }
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const cam = sun.shadow.camera as THREE.OrthographicCamera;
  cam.left = -90;
  cam.right = 90;
  cam.top = 90;
  cam.bottom = -90;
  cam.far = 300;
  s.add(sun);
}

export function precipitation(kind: Precip, at: THREE.Vector3, span: number): THREE.Object3D | null {
  if (!kind) return null;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (kind === 'rain') {
    const v: number[] = [];
    for (let i = 0; i < 900; i++) {
      const x = at.x + (rnd() - 0.5) * span;
      const z = at.z + (rnd() - 0.5) * span;
      const y = rnd() * span * 0.5;
      v.push(x, y, z, x - 0.3, y - 2.4, z + 0.2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#c9d6ef', transparent: true, opacity: 0.55 }));
  }
  const v: number[] = [];
  for (let i = 0; i < 1400; i++) v.push(at.x + (rnd() - 0.5) * span, rnd() * span * 0.5, at.z + (rnd() - 0.5) * span);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 0.45, transparent: true, opacity: 0.9 }));
}

export function hound(o: SceneOpts): Hound3D {
  const h = makeHound3D(o.look);
  dressHound(h, o.outfit);
  // Mid-stride.
  h.legs[0].rotation.x = -0.7;
  h.legs[1].rotation.x = 0.5;
  h.legs[2].rotation.x = 0.6;
  h.legs[3].rotation.x = -0.5;
  h.rig.rotation.x = 0.06;
  h.tail.rotation.x = -0.4;
  h.g.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) m.castShadow = true;
  });
  return h;
}

export function addTrack(s: THREE.Scene, o: SceneOpts, apron: boolean) {
  const snow = o.precip === 'snow';
  s.add(ring(R1, R1 + 8 * LANE_W, '#c4553d', 0.02));
  for (let i = 0; i <= 8; i++) s.add(ring(R1 + i * LANE_W - 0.05, R1 + i * LANE_W + 0.05, '#f4efe6', 0.03));
  const infield = new THREE.Mesh(new THREE.ShapeGeometry(stadiumShape(R1 - 0.1), 40), new THREE.MeshStandardMaterial({ color: snow ? '#dfe7ec' : '#4f9a4a', roughness: 1 }));
  infield.rotation.x = -Math.PI / 2;
  infield.receiveShadow = true;
  s.add(infield);
  if (!snow) {
    const stripe = new THREE.MeshStandardMaterial({ color: '#5aa853', roughness: 1 });
    for (let i = -6; i <= 6; i += 2) {
      const st = new THREE.Mesh(new THREE.PlaneGeometry(6, 72), stripe);
      st.rotation.x = -Math.PI / 2;
      st.position.set(i * 6, 0.01, 0);
      st.receiveShadow = true;
      s.add(st);
    }
  }
  if (apron) s.add(ring(R1 + 8 * LANE_W, 75, snow ? '#cfd6dc' : SKY[o.sky].apron, 0));
}

export function trail(fromT: number, toT: number): THREE.Mesh | null {
  if (toT - fromT < 0.004) return null;
  const n = Math.max(8, Math.ceil((toT - fromT) * 240));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const p = trackAt(fromT + ((toT - fromT) * i) / n, LANE1);
    pts.push(new THREE.Vector3(p.x, 0.12, p.z));
  }
  return new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.8, 8),
    new THREE.MeshStandardMaterial({ color: '#9d8ff0', emissive: '#6f5fd0', emissiveIntensity: 0.6 }),
  );
}

// The scene and its camera for a picture w × h.
export function buildScene(o: SceneOpts, w: number, h: number): { scene: THREE.Scene; camera: THREE.PerspectiveCamera; clear: boolean } {
  const s = new THREE.Scene();
  const clear = o.mode === 'sticker' || o.mode === 'hound';
  const cam = new THREE.PerspectiveCamera(40, w / h, 0.5, 1200);
  lights(s, clear ? 'day' : o.sky, !clear && o.precip != null);
  if (!clear) s.add(skyDome(o.sky));

  if (o.mode === 'hound') {
    const hd = hound(o);
    hd.g.rotation.y = 1.0;
    s.add(hd.g);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.4, 40), new THREE.ShadowMaterial({ opacity: 0.3 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.receiveShadow = true;
    s.add(shadow);
    cam.fov = 30;
    cam.position.set(2.2, 2.6, 6.2);
    cam.lookAt(0, 1.05, 0);
  } else if (o.mode === 'sticker') {
    addTrack(s, o, false);
    const at = trackAt(0.12, LANE1);
    const lap = Math.max(0.02, Math.min(1, o.lap));
    const t = trail(0.12 - lap, 0.12);
    if (t) s.add(t);
    const hd = hound(o);
    hd.g.scale.setScalar(15);
    hd.g.position.set(at.x, 0.05, at.z + 4);
    hd.g.rotation.y = at.a - 0.35;
    s.add(hd.g);
    // Back far enough that the whole oval fits across, whatever the
    // picture's shape (Steve, Dec 2026: the Story sticker cut off both ends).
    const halfW = HALF + R1 + 8 * LANE_W + 6;
    const hHalf = Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect);
    const dist = Math.max(196, (halfW * 1.12) / Math.tan(hHalf));
    const dir = new THREE.Vector3(0, 100, 162).normalize();
    cam.position.set(dir.x * dist, dir.y * dist, 6 + dir.z * dist);
    cam.lookAt(0, 0, 6);
  } else if (o.mode === 'track') {
    addTrack(s, o, true);
    const u = 0.19;
    const lap = Math.max(0.02, Math.min(1, o.lap));
    const t = trail(u - lap, u - 0.004);
    if (t) s.add(t);
    const p = trackAt(u, LANE1);
    const hd = hound(o);
    hd.g.scale.setScalar(4.2);
    hd.g.position.set(p.x, 0.05, p.z);
    hd.g.rotation.y = p.a;
    s.add(hd.g);
    cam.position.set(p.x + 30, 27, p.z + 42);
    cam.lookAt(p.x - 26, 0, p.z - 34);
    const fx = precipitation(o.precip, new THREE.Vector3(p.x + 10, 0, p.z + 10), 90);
    if (fx) s.add(fx);
  } else {
    // The route, scaled so its longest side is 140 m on the ground.
    const g = new THREE.Mesh(new THREE.CircleGeometry(320, 48), new THREE.MeshStandardMaterial({ color: o.precip === 'snow' ? '#dfe7ec' : SKY[o.sky].ground, roughness: 1 }));
    g.rotation.x = -Math.PI / 2;
    g.receiveShadow = true;
    s.add(g);
    const xs = o.route.map((p) => p.x);
    const zs = o.route.map((p) => p.z);
    const span = Math.max(1, Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    const k = 110 / span;
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cz = (Math.max(...zs) + Math.min(...zs)) / 2;
    const pts = o.route.map((p) => new THREE.Vector3((p.x - cx) * k, 0.9, (p.z - cz) * k));
    if (pts.length >= 2) {
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
      s.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(curve, Math.min(1200, pts.length * 4), 1.1, 8),
          new THREE.MeshStandardMaterial({ color: '#b3a9f3', emissive: '#8371d1', emissiveIntensity: 0.55 }),
        ),
      );
      const end = pts[pts.length - 1];
      const prev = pts[Math.max(0, pts.length - 4)];
      const hd = hound(o);
      hd.g.scale.setScalar(6);
      hd.g.position.set(end.x, 0.9, end.z);
      hd.g.rotation.y = Math.atan2(end.x - prev.x, end.z - prev.z);
      s.add(hd.g);
    }
    cam.position.set(0, 150, 150);
    cam.lookAt(0, -8, 4);
    const fx = precipitation(o.precip, new THREE.Vector3(0, 0, 30), 200);
    if (fx) s.add(fx);
  }
  if (!clear && o.sky === 'night') s.fog = new THREE.Fog(SKY.night.top, 330, 900);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  return { scene: s, camera: cam, clear };
}
