import * as THREE from 'three';
import { disposeTree } from '../three/hound3d';
import { addTrack, HALF, hound, LANE1, lights, precipitation, skyDome, SKY, trackAt, type SceneOpts } from './trackScene';
import { RUN_FROM, RUN_TO, runPace, runShare, smooth } from './videoTimeline';
import { routeAt, routeSlice, SPAN, videoRoute, type VideoRoute } from './videoRoute';

// The workout share video's 3D world (Steve, Dec 2026; the night sample he
// liked, WS6): your hound in its Kennel look running lane 1 of the share
// card's 400 m track, a lavender trail growing behind it, the floodlights and
// a low stand, in the run's own sky (or the one picked), rain or snow falling
// when it really did. frame(t) poses everything for second t of the video;
// nothing depends on the frame before, so any frame can be drawn on its own.
// With the Route picture (Steve, Dec 2026: "have my Hound run the purple
// line") the hound runs the walk's own trimmed route instead, the whole line
// faint ahead of it and lavender behind, on open ground with trees
// (videoRoute.ts makes the path).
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
const END_BACK = 14;
const END_OUT = 34;
const END_UP = 14;
// The front shot partway through: ahead of the hound, low, its face to us.
const FRONT_AHEAD = 44;
const FRONT_SIDE = 9;
const FRONT_UP = 6;
const FRONT_IN = 5.0;
const FRONT_OUT = 8.6;
// The picture slides down (a lens shift) while it runs and at the end, so
// the hound sits in the top half, clear of the numbers over the bottom
// (Dec 2026, the first video from a phone: the MILES covered its legs).
const SHIFT = 0.19;
const FRONT_SHIFT_LESS = 0.06;
// After it stops: two hops, a spin on the first (seconds after RUN_TO).
const PARTY_FROM = 0.25;
const HOP_S = 0.75;
// Low enough that a tall hat stays under the brand line at the top.
const HOP_M = 1.5;
const HOUND_SCALE = 4;
// A route's open field at dawn, greener and lighter than the track's infield.
const DAWN_FIELD = '#6d9a5f';
// And at night, moonlit: the track's dark blue infield read as black.
const NIGHT_FIELD = '#2f3b55';
// Trees stand at least this far from the route, so the chase and front
// cameras (40 m out and 30 m ahead) never end up inside one.
const TREE_CLEAR = 55;

export function buildVideoScene(o: SceneOpts, w: number, h: number): VideoScene {
  const s = new THREE.Scene();
  const wet = o.precip != null;
  lights(s, o.sky, wet);
  // Dawn's sun is low, so the open ground and trees went dark olive on a
  // phone (Dec 2026, the first route video): a warm fill lifts them.
  if (o.sky === 'dawn') s.add(new THREE.HemisphereLight('#ffe0c4', '#6d5c4a', wet ? 0.45 : 0.6));
  s.add(skyDome(o.sky));
  const vr = o.mode === 'route' ? videoRoute(o.route) : null;
  if (vr) addRouteWorld(s, o, vr);
  else addTrackWorld(s, o);
  // The ground past the apron, so a high camera never sees under the world.
  const ground = new THREE.Mesh(new THREE.CircleGeometry(vr ? 900 : 420, 48), new THREE.MeshStandardMaterial({ color: o.precip === 'snow' ? '#cfd6dc' : vr && o.sky === 'dawn' ? DAWN_FIELD : vr && o.sky === 'night' ? NIGHT_FIELD : SKY[o.sky].ground, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.receiveShadow = true;
  s.add(ground);
  if (o.sky === 'night') s.fog = vr ? new THREE.Fog(SKY.night.top, 700, 1500) : new THREE.Fog(SKY.night.top, 330, 900);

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
  const cam = new THREE.PerspectiveCamera(40, w / h, 1, 2000);
  let trailMesh: THREE.Mesh | null = null;
  const trailM = new THREE.MeshStandardMaterial({ color: '#9d8ff0', emissive: '#6f5fd0', emissiveIntensity: o.sky === 'night' ? 0.9 : 0.6 });

  const over = new THREE.Vector3(150, 215, 0);
  const overLook = new THREE.Vector3(-10, 0, 0);
  const chase = new THREE.Vector3();
  const chaseLook = new THREE.Vector3();
  const endCam = new THREE.Vector3();
  const look = new THREE.Vector3();

  // Where the hound is at second t: round the track, or along the route.
  const at = (t: number) => {
    const e = runShare(t);
    if (vr) {
      const d = vr.from + e * (vr.length - vr.from);
      return { d, u: 0, p: routeAt(vr, d, 4), cam: routeAt(vr, d, 18) };
    }
    const u = START + e * TRAVEL;
    const p = trackAt(u, LANE1);
    return { d: 0, u, p, cam: p };
  };
  const routeFit = vr ? fitRoute(vr, cam.fov, w / h) : null;

  const capG = new THREE.SphereGeometry(vr ? 1.3 : 0.7, 12, 8);
  const caps = [new THREE.Mesh(capG, trailM), new THREE.Mesh(capG, trailM)];
  caps.forEach((c) => s.add(c));
  const capAt = (i: number, v: THREE.Vector3) => {
    caps[i].position.copy(v);
    caps[i].visible = true;
  };
  const endLook = new THREE.Vector3();
  const front = new THREE.Vector3();
  const frontLook = new THREE.Vector3();
  const mid = new THREE.Vector3();

  const frame = (t: number) => {
    const { d, u, p, cam: ch } = at(t);
    // Once it's stopped, a little party: two hops, spinning round on the first.
    const pt = t - RUN_TO - PARTY_FROM;
    const hop = pt > 0 && pt < HOP_S * 2 ? Math.abs(Math.sin((pt / HOP_S) * Math.PI)) * HOP_M : 0;
    const spin = pt > 0 ? smooth(pt / HOP_S) * Math.PI * 2 : 0;
    hd.g.position.set(p.x, 0.05 + hop, p.z);
    hd.g.rotation.y = p.a + spin;

    // A gallop while running; standing, a wagging tail.
    const pace = runPace(t);
    const ph = (t - RUN_FROM) * 14 * (0.3 + 0.7 * pace);
    const swing = pace > 0 ? 1 : 0;
    hd.legs[0].rotation.x = Math.sin(ph) * 0.7 * swing;
    hd.legs[1].rotation.x = Math.sin(ph + 0.6) * 0.7 * swing;
    hd.legs[2].rotation.x = -Math.sin(ph) * 0.6 * swing;
    hd.legs[3].rotation.x = -Math.sin(ph + 0.6) * 0.6 * swing;
    hd.rig.position.y = Math.abs(Math.sin(ph)) * 0.08 * swing;
    hd.rig.rotation.x = 0.06 * swing + (hop > 0 ? -0.25 : 0);
    if (hop > 0) {
      // Legs tucked in the air.
      hd.legs[0].rotation.x = -0.9;
      hd.legs[1].rotation.x = -0.9;
      hd.legs[2].rotation.x = 0.8;
      hd.legs[3].rotation.x = 0.8;
    }
    hd.tail.rotation.z = Math.sin(t * (swing ? 7 : 18)) * (swing ? 0.4 : 0.7);

    // The trail: from the start to just behind the hound, a lap at most.
    if (trailMesh) {
      s.remove(trailMesh);
      trailMesh.geometry.dispose();
      trailMesh = null;
    }
    // Right up to the hound (a gap showed under it once it stopped), with a
    // round cap on each end rather than the tube's open, stepped edge.
    caps[0].visible = false;
    caps[1].visible = false;
    if (vr) {
      const pts = routeSlice(vr, vr.from, d).map((q) => new THREE.Vector3(q.x, 0.2, q.z));
      if (pts.length >= 2) {
        trailMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(1000, pts.length * 2), 1.3, 8), trailM);
        s.add(trailMesh);
        capAt(0, pts[0]);
        capAt(1, pts[pts.length - 1]);
      }
    }
    const from = Math.max(START, u - 0.999);
    const to = u;
    if (!vr && to - from > 0.004) {
      const n = Math.max(4, Math.ceil((to - from) * 200));
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const q = trackAt(from + ((to - from) * i) / n, LANE1);
        pts.push(new THREE.Vector3(q.x, 0.12, q.z));
      }
      trailMesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.7, 8), trailM);
      s.add(trailMesh);
      capAt(0, pts[0]);
      capAt(1, pts[pts.length - 1]);
    }

    // The camera: the whole stadium (or route) from above at the start, a
    // chase from the side while it runs, a low shot from in front partway
    // (its face; Dec 2026: the chase alone hardly changed), and at the end in
    // close from behind and to the side for its hops. Off to the side is the
    // outside of the bend on the track, the hound's right on a route (its
    // heading looked at over 36 m, so the camera swings gently).
    const fx = Math.sin(ch.a);
    const fz = Math.cos(ch.a);
    let ox: number;
    let oz: number;
    if (vr) {
      ox = -fz;
      oz = fx;
    } else {
      const cx = p.x - Math.max(-HALF, Math.min(HALF, p.x));
      const ol = Math.hypot(cx, p.z) || 1;
      ox = cx / ol;
      oz = p.z / ol;
    }
    chase.set(p.x - fx * CHASE_BACK + ox * CHASE_OUT, CHASE_UP, p.z - fz * CHASE_BACK + oz * CHASE_OUT);
    chaseLook.set(p.x, 2.5, p.z);
    const hx = Math.sin(p.a);
    const hz = Math.cos(p.a);
    front.set(p.x + hx * FRONT_AHEAD + ox * FRONT_SIDE, FRONT_UP, p.z + hz * FRONT_AHEAD + oz * FRONT_SIDE);
    frontLook.set(p.x, 3.4, p.z);
    endCam.set(p.x - hx * END_BACK + ox * END_OUT, END_UP, p.z - hz * END_BACK + oz * END_OUT);
    if (routeFit) {
      over.copy(routeFit.pos);
      overLook.copy(routeFit.look);
    }
    const into = smooth((t - RUN_FROM) / 1.8);
    const toFront = smooth((t - FRONT_IN) / 1.0) * (1 - smooth((t - FRONT_OUT) / 1.0));
    const outof = smooth((t - RUN_TO + 0.8) / 2.0);
    // Into the front shot the camera swings round the hound at its distance
    // rather than cutting across, which passed close enough for the head to
    // reach the brand line (Dec 2026, the first route video, at 5 s).
    orbit(chase, front, p.x, p.z, toFront, mid);
    cam.position.copy(over).lerp(mid, into).lerp(endCam, outof);
    endLook.set(p.x, 5, p.z);
    look.copy(overLook).lerp(chaseLook, into).lerp(frontLook, toFront).lerp(endLook, outof);
    cam.lookAt(look);
    // Less shift in the front shot, so a tall hat stays under the brand line.
    const shift = SHIFT * Math.max(into, outof) - FRONT_SHIFT_LESS * toFront * (1 - outof);
    cam.setViewOffset(w, h, 0, shift * h, w, h);

    for (let i = 0; i < fall.length; i++) {
      const y = -((t * fallSpeed) % fallH) + i * fallH;
      fall[i].position.set(vr ? p.x : p.x * 0.6, y, vr ? p.z : p.z * 0.6);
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
      capG.dispose();
    },
  };
}

// The track's floodlights at the corners, their heads lit at night, and a low
// stand of seats behind the far straight.
function addTrackWorld(s: THREE.Scene, o: SceneOpts) {
  addTrack(s, o, true);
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

}

// From a to b round (cx, cz): the angle, the distance and the height each
// eased on their own, the angle the short way round.
function orbit(a: THREE.Vector3, b: THREE.Vector3, cx: number, cz: number, k: number, out: THREE.Vector3) {
  const aa = Math.atan2(a.z - cz, a.x - cx);
  let ba = Math.atan2(b.z - cz, b.x - cx);
  if (ba - aa > Math.PI) ba -= 2 * Math.PI;
  else if (aa - ba > Math.PI) ba += 2 * Math.PI;
  const ang = aa + (ba - aa) * k;
  const r = Math.hypot(a.x - cx, a.z - cz) * (1 - k) + Math.hypot(b.x - cx, b.z - cz) * k;
  out.set(cx + Math.cos(ang) * r, a.y + (b.y - a.y) * k, cz + Math.sin(ang) * r);
}

// The route's world: the whole line faint, and trees scattered round it (never
// on it), so the ground moves past as the camera follows.
function addRouteWorld(s: THREE.Scene, o: SceneOpts, vr: VideoRoute) {
  const pts = routeSlice(vr, 0, vr.length, 1500).map((q) => new THREE.Vector3(q.x, 0.08, q.z));
  s.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(3000, pts.length * 2), vr.laps > 2.5 ? 0.6 : 1.1, 6),
      new THREE.MeshStandardMaterial({ color: '#d6d0fa', emissive: '#6f63b8', emissiveIntensity: o.sky === 'night' ? 0.7 : 0.25, roughness: 0.9 }),
    ),
  );
  if (o.precip === 'snow') return addTrees(s, vr, '#e9eef2');
  addTrees(s, vr, o.sky === 'night' ? '#244a35' : o.sky === 'dawn' ? '#3f8a4c' : '#2f6b3f');
}

function addTrees(s: THREE.Scene, vr: VideoRoute, leaf: string) {
  // A fixed generator, so the same route always gets the same trees.
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const near = vr.pts.filter((_, i) => i % 3 === 0);
  const spots: { x: number; z: number; k: number }[] = [];
  const R = SPAN * 1.6;
  for (let i = 0; i < 2000 && spots.length < 260; i++) {
    const x = (rnd() * 2 - 1) * R;
    const z = (rnd() * 2 - 1) * R;
    if (near.some((q) => Math.abs(q.x - x) < TREE_CLEAR && Math.abs(q.z - z) < TREE_CLEAR)) continue;
    spots.push({ x, z, k: 0.7 + rnd() * 0.8 });
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.5, 3, 6), new THREE.MeshStandardMaterial({ color: '#5a4030', roughness: 1 }), spots.length);
  const top = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 7, 7), new THREE.MeshStandardMaterial({ color: leaf, roughness: 1 }), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach((p, i) => {
    m.compose(new THREE.Vector3(p.x, 1.5 * p.k, p.z), q, new THREE.Vector3(p.k, p.k, p.k));
    trunk.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(p.x, 6 * p.k, p.z), q, new THREE.Vector3(p.k, p.k, p.k));
    top.setMatrixAt(i, m);
  });
  trunk.castShadow = true;
  top.castShadow = true;
  s.add(trunk, top);
}

// The opening shot: high over the route, back far enough that all of it fits.
function fitRoute(vr: VideoRoute, fov: number, aspect: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const p of vr.pts) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  const half = Math.max((x1 - x0) / 2, ((z1 - z0) / 2) * aspect) * 1.25;
  const hHalf = Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect);
  const dist = half / Math.tan(hHalf);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  return { pos: new THREE.Vector3(cx, dist * 0.9, cz + dist * 0.45), look: new THREE.Vector3(cx, 0, cz + 6) };
}
