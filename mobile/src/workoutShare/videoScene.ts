import * as THREE from 'three';
import { disposeTree } from '../three/hound3d';
import { addTrack, HALF, hound, LANE1, lights, precipitation, skyDome, SKY, trackAt, type SceneOpts } from './trackScene';
import { RUN_FROM, RUN_TO, runPace, runShare, smooth } from './videoTimeline';

// The workout share video's 3D world (Steve, Dec 2026; the night sample he
// liked, WS6): your hound in its Kennel look running lane 1 of the share
// card's 400 m track, a lavender trail growing behind it, the floodlights and
// a low stand, in the run's own sky (or the one picked), rain or snow falling
// when it really did. frame(t) poses everything for second t of the video;
// nothing depends on the frame before, so any frame can be drawn on its own.
// Plain three.js, behind HAS_3D (TrackVideo3D's lazy require).

export interface VideoScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  frame(t: number): void;
  dispose(): void;
}

// Where the run starts round the track, and how far it goes (a lap and a bit,
// so the trail closes into a ring as the counting ends).
const START = 0.64;
const TRAVEL = 1.25;
// The chase camera, in metres from the hound: behind it, out past the bend
// and up; and the end shot's.
const CHASE_BACK = 20;
const CHASE_OUT = 40;
const CHASE_UP = 15;
const END_OUT = 80;
const END_UP = 75;
const END_IN = 10;
const END_LOOK_Y = -40;
const HOUND_SCALE = 4;

export function buildVideoScene(o: SceneOpts, w: number, h: number): VideoScene {
  const s = new THREE.Scene();
  const wet = o.precip != null;
  lights(s, o.sky, wet);
  s.add(skyDome(o.sky));
  addTrack(s, o, true);
  // The ground past the apron, so a high camera never sees under the world.
  const ground = new THREE.Mesh(new THREE.CircleGeometry(420, 48), new THREE.MeshStandardMaterial({ color: o.precip === 'snow' ? '#cfd6dc' : SKY[o.sky].ground, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  s.add(ground);
  if (o.sky === 'night') s.fog = new THREE.Fog(SKY.night.top, 330, 900);

  // Floodlights at the corners, their heads lit at night, and a low stand of
  // seats behind the far straight.
  const poleM = new THREE.MeshStandardMaterial({ color: '#555b70' });
  const lampM = new THREE.MeshBasicMaterial({ color: o.sky === 'night' ? '#fff3c4' : '#c9ccd6' });
  for (const [x, z] of [
    [-60, -58],
    [60, -58],
    [-60, 58],
    [60, 58],
  ]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 34, 8), poleM);
    p.position.set(x, 17, z);
    s.add(p);
    const l = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 1), lampM);
    l.position.set(x, 34, z);
    l.lookAt(0, 0, 0);
    s.add(l);
  }
  const stand = new THREE.Mesh(new THREE.BoxGeometry(150, 10, 16), new THREE.MeshStandardMaterial({ color: o.sky === 'day' ? '#6b7390' : '#3b4160', roughness: 0.9 }));
  stand.position.set(0, 4, -102);
  stand.receiveShadow = true;
  s.add(stand);

  // Rain or snow: two sheets, one above the other, falling and wrapping.
  const SPAN = 140;
  const fall: THREE.Object3D[] = [];
  for (let i = 0; i < 2; i++) {
    const fx = precipitation(o.precip, new THREE.Vector3(0, 0, 0), SPAN);
    if (fx) {
      s.add(fx);
      fall.push(fx);
    }
  }
  const fallH = SPAN * 0.5;
  const fallSpeed = o.precip === 'snow' ? 6 : 38;

  const hd = hound(o);
  hd.g.scale.setScalar(HOUND_SCALE);
  s.add(hd.g);
  const cam = new THREE.PerspectiveCamera(40, w / h, 1, 1200);
  let trailMesh: THREE.Mesh | null = null;
  const trailM = new THREE.MeshStandardMaterial({ color: '#9d8ff0', emissive: '#6f5fd0', emissiveIntensity: o.sky === 'night' ? 0.9 : 0.6 });

  const over = new THREE.Vector3(150, 215, 0);
  const overLook = new THREE.Vector3(-10, 0, 0);
  const chase = new THREE.Vector3();
  const chaseLook = new THREE.Vector3();
  const endCam = new THREE.Vector3();
  const endLook = new THREE.Vector3();
  const look = new THREE.Vector3();

  const frame = (t: number) => {
    const e = runShare(t);
    const u = START + e * TRAVEL;
    const p = trackAt(u, LANE1);
    hd.g.position.set(p.x, 0.05, p.z);
    hd.g.rotation.y = p.a;

    // A gallop while running; standing, a wagging tail.
    const pace = runPace(t);
    const ph = (t - RUN_FROM) * 14 * (0.3 + 0.7 * pace);
    const swing = pace > 0 ? 1 : 0;
    hd.legs[0].rotation.x = Math.sin(ph) * 0.7 * swing;
    hd.legs[1].rotation.x = Math.sin(ph + 0.6) * 0.7 * swing;
    hd.legs[2].rotation.x = -Math.sin(ph) * 0.6 * swing;
    hd.legs[3].rotation.x = -Math.sin(ph + 0.6) * 0.6 * swing;
    hd.rig.position.y = Math.abs(Math.sin(ph)) * 0.08 * swing;
    hd.rig.rotation.x = 0.06 * swing;
    hd.tail.rotation.z = Math.sin(t * (swing ? 7 : 14)) * (swing ? 0.4 : 0.6);

    // The trail: from the start to just behind the hound, a lap at most.
    if (trailMesh) {
      s.remove(trailMesh);
      trailMesh.geometry.dispose();
      trailMesh = null;
    }
    const from = Math.max(START, u - 0.999);
    const to = u - 0.006;
    if (to - from > 0.004) {
      const n = Math.max(4, Math.ceil((to - from) * 200));
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const q = trackAt(from + ((to - from) * i) / n, LANE1);
        pts.push(new THREE.Vector3(q.x, 0.12, q.z));
      }
      trailMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.7, 8), trailM);
      s.add(trailMesh);
    }

    // The camera: the whole stadium from above at the start, a chase from
    // the outside of the bend while it runs, and at the end up high on the
    // outside with the hound in the top half, over the card's numbers.
    const fx = Math.sin(p.a);
    const fz = Math.cos(p.a);
    const cx = p.x - Math.max(-HALF, Math.min(HALF, p.x));
    const ol = Math.hypot(cx, p.z) || 1;
    const ox = cx / ol;
    const oz = p.z / ol;
    chase.set(p.x - fx * CHASE_BACK + ox * CHASE_OUT, CHASE_UP, p.z - fz * CHASE_BACK + oz * CHASE_OUT);
    chaseLook.set(p.x + fx * 5, 9, p.z + fz * 5);
    endCam.set(p.x - fx * 8 + ox * END_OUT, END_UP, p.z - fz * 8 + oz * END_OUT);
    endLook.set(p.x - ox * END_IN, END_LOOK_Y, p.z - oz * END_IN);
    const into = smooth((t - RUN_FROM) / 1.8);
    const outof = smooth((t - RUN_TO + 0.8) / 2.2);
    cam.position.copy(over).lerp(chase, into).lerp(endCam, outof);
    look.copy(overLook).lerp(chaseLook, into).lerp(endLook, outof);
    cam.lookAt(look);

    for (let i = 0; i < fall.length; i++) {
      const y = -((t * fallSpeed) % fallH) + i * fallH;
      fall[i].position.set(p.x * 0.6, y, p.z * 0.6);
    }
  };

  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  frame(0);
  return {
    scene: s,
    camera: cam,
    frame,
    dispose: () => {
      disposeTree(s);
      trailM.dispose();
    },
  };
}
