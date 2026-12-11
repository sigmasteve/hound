import * as THREE from 'three';
import type { GolferTone } from './golferPref';

// A person who golfs, for the 3D golf games (Golf, Putt-Putt, Hound Range;
// Steve, Dec 2026: "some users want a more human-centric experience
// potential with the club moving as well"). Plain three.js, so only a world
// loaded behind HAS_3D may import it. Original figures, a man or a woman
// (Steve: "we should also have a woman with a cap"): a cap, a polo, shoes,
// trousers for him, a skort and her ponytail out the back of the cap for
// her, a skin tone of the player's pick. The swing is the same for both.
//
// Built one unit tall, facing +z with the ball in front (local z =
// reachFor(club)) and the target to its left (+x), so a world stands it
// beside the ball like its hound and scales it to a person's height. The
// club swings in a real swing plane: a pivot between the shoulders tilted
// down at the ball, the arms and the club turning about it, the wrists
// hinging, the shoulders and hips turning, the head staying down until
// after impact. pose(phase) is the swing from address (0) through the top
// (0.42) and impact (0.58) to the finish (1); a putt is a short pendulum.

export type ClubKind = 'putter' | 'wedge' | 'iron' | 'driver';

export const SKIN: Record<GolferTone, string> = {
  1: '#f3d2b6',
  2: '#e0b08a',
  3: '#c58a5f',
  4: '#8f5b3a',
  5: '#5e3a24',
};

// Where the ball sits in front of the golfer, a share of their height.
export function reachFor(club: ClubKind): number {
  return club === 'putter' ? 0.34 : club === 'wedge' ? 0.42 : club === 'iron' ? 0.47 : 0.55;
}

const std = (c: string, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: r });

// A piecewise smooth curve through keyframes [t, value].
function curve(keys: [number, number][], t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, v0] = keys[i - 1];
      const [t1, v1] = keys[i];
      const k = (t - t0) / (t1 - t0);
      const e = k * k * (3 - 2 * k);
      return v0 + (v1 - v0) * e;
    }
  }
  return keys[keys.length - 1][1];
}

// The swing, shared with the hound's club: how far round the arms have gone
// in the swing plane (negative is back, away from the target), the wrists'
// hinge, and the turn of the shoulders and hips.
const ARMS: [number, number][] = [[0, 0], [0.42, -2.05], [0.5, -1.2], [0.58, 0.05], [0.75, 1.9], [1, 2.45]];
const HINGE: [number, number][] = [[0, 0], [0.2, -0.3], [0.42, -1.35], [0.52, -1.0], [0.58, 0], [0.75, 0.9], [1, 1.45]];
const TURN: [number, number][] = [[0, 0], [0.42, 1.25], [0.58, -0.25], [1, -1.45]];
const HIPS: [number, number][] = [[0, 0], [0.42, 0.55], [0.58, -0.45], [1, -1.2]];
const HEAD: [number, number][] = [[0, 0], [0.62, 0], [1, -1.0]];
const PUTT_ARMS: [number, number][] = [[0, 0], [0.4, -0.32], [0.58, 0.02], [0.8, 0.3], [1, 0.3]];
// Batting (the 3D ballpark: the Home Run Derby and Baseball's at-bat): the
// stance with the bat up behind (0), the load (0.3), contact (0.58) and the
// finish (1), the swing plane flatter and belt-high.
const BAT_ARMS: [number, number][] = [[0, -1.7], [0.3, -1.95], [0.58, 0], [0.8, 1.6], [1, 2.3]];
const BAT_HINGE: [number, number][] = [[0, -1.3], [0.3, -1.45], [0.5, -0.7], [0.58, 0], [0.8, 0.6], [1, 1.0]];
const BAT_TURN: [number, number][] = [[0, 0.5], [0.3, 0.8], [0.58, -0.3], [1, -1.2]];
const BAT_HIPS: [number, number][] = [[0, 0.2], [0.3, 0.35], [0.58, -0.4], [1, -0.9]];
// A jump shot (H-O-R-S-E in 3D): the arms' lift from hanging, the ball at
// the chest (0), up over the head (0.35-0.55), the release with a flick
// (0.7), and the follow-through held (1).
const SHOOT_ARMS: [number, number][] = [[0, -1.35], [0.35, -2.8], [0.55, -2.95], [0.7, -2.35], [1, -2.3]];

// The club's angle in the swing plane at a phase (arms + hinge): what the
// hound's club turns by too, so both swing the same.
export function clubAngle(phase: number, putt: boolean): number {
  if (putt) return curve(PUTT_ARMS, phase);
  return curve(ARMS, phase) + curve(HINGE, phase);
}

export interface Golfer {
  g: THREE.Group;
  setClub(club: ClubKind): void;
  // phase: 0..1 of the swing, or null standing at address (a waggle).
  pose(phase: number | null, t: number, putt: boolean): void;
  reach(): number;
  // Hold a bat instead of a club, standing up to the plate (the ballpark);
  // pose() then swings it. The plate is in front (+z), the pitcher to the
  // left (+x), as the target is in golf.
  setBat(on: boolean): void;
  // Shoot a basketball (H-O-R-S-E): upright, facing the basket (+z), pose()
  // is the jump shot. hands() is where the ball is held, for the world.
  setShoot(on: boolean): void;
  hands(): THREE.Object3D;
}

export function makeGolfer(tone: GolferTone, style: 'man' | 'woman' = 'man'): Golfer {
  const woman = style === 'woman';
  const shirt = woman ? '#e86a5a' : '#2f80d1';
  const g = new THREE.Group();
  const skin = std(SKIN[tone] ?? SKIN[3], 0.6);
  const polo = std(shirt, 0.75);
  const pants = std(woman ? '#2c3a55' : '#3a4250', 0.8);
  const sock = std('#ffffff', 0.7);
  const cap = std(woman ? '#ffffff' : '#20262f', 0.6);
  const shoe = std('#f4f4f4', 0.4);
  const hair = std('#2b211b', 0.9);

  // The hips (they turn a little), the legs under them, the chest over them.
  const hips = new THREE.Group();
  hips.position.set(0, 0.5, -0.02);
  g.add(hips);
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(woman ? 0.19 : 0.2, 0.1, 0.12), pants);
  hips.add(pelvis);
  if (woman) {
    // The skort: a short flared skirt over the hips.
    const skort = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.135, 0.17, 16, 1, true), std('#2c3a55', 0.8));
    skort.material.side = THREE.DoubleSide;
    skort.position.set(0, -0.07, 0.01);
    hips.add(skort);
  }
  for (const s of [-1, 1]) {
    // A little flex at the knee, feet shoulder width apart.
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(woman ? 0.04 : 0.045, 0.036, 0.26, 10), woman ? skin : pants);
    thigh.position.set(s * 0.07, -0.14, 0.03);
    thigh.rotation.x = 0.22;
    hips.add(thigh);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.028, 0.25, 10), woman ? skin : pants);
    shin.position.set(s * 0.08, -0.38, 0.04);
    shin.rotation.x = -0.12;
    hips.add(shin);
    if (woman) {
      const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 10), sock);
      ankle.position.set(s * 0.083, -0.47, 0.055);
      hips.add(ankle);
    }
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.035, 0.12), shoe);
    foot.position.set(s * 0.085, -0.49, 0.07);
    hips.add(foot);
  }
  // The chest leans over the ball from the hips.
  const chest = new THREE.Group();
  chest.position.set(0, 0.05, 0);
  chest.rotation.x = 0.42;
  hips.add(chest);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(woman ? 0.09 : 0.1, woman ? 0.078 : 0.085, 0.3, 14), polo);
  torso.scale.z = 0.72;
  torso.position.y = 0.15;
  chest.add(torso);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 14), polo);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.31;
  chest.add(collar);
  // The head (it turns to watch the ball go after impact).
  const head = new THREE.Group();
  head.position.y = 0.38;
  chest.add(head);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), skin);
  face.scale.set(0.92, 1.05, 0.95);
  head.add(face);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.067, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), hair);
  hairCap.position.y = 0.005;
  hairCap.rotation.x = -0.2;
  head.add(hairCap);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), cap);
  crown.position.y = 0.02;
  head.add(crown);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.008, 14, 1, false, -Math.PI / 2, Math.PI), cap);
  brim.position.set(0, 0.03, 0.05);
  brim.scale.z = 1.3;
  head.add(brim);
  if (woman) {
    // Her ponytail, out through the back of the cap.
    const tie = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), hair);
    tie.position.set(0, 0.03, -0.065);
    head.add(tie);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.09, 4, 8), hair);
    tail.position.set(0, -0.025, -0.085);
    tail.rotation.x = 0.35;
    head.add(tail);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), skin);
  nose.position.set(0, -0.005, 0.064);
  head.add(nose);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), skin);
    ear.position.set(s * 0.062, -0.005, 0);
    head.add(ear);
  }

  // The swing: a pivot between the shoulders whose local -Y points down at
  // the ball and whose local X is the target line; the arms and the club
  // turn about its Z in the swing plane.
  const pivot = new THREE.Group();
  g.add(pivot);
  const arms = new THREE.Group();
  pivot.add(arms);
  const hands = new THREE.Group();
  const ARM = 0.3;
  hands.position.y = -ARM;
  arms.add(hands);
  const glove = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), std('#ffffff', 0.6));
  hands.add(glove);
  const club = new THREE.Group();
  hands.add(club);
  // The bat (setBat): the handle in the hands, the barrel out along the club.
  const batMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.024, 0.5, 12), std('#d8b27a', 0.5));
  batMesh.position.y = -0.25;
  batMesh.visible = false;
  club.add(batMesh);
  let bat = false;
  let shoot = false;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.005, 1, 8), std('#c9ccd6', 0.25));
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.009, 0.09, 8), std('#1d1f24', 0.8));
  const clubHead = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.03), std('#3a3a44', 0.35));
  club.add(shaft, grip, clubHead);
  // Two arms, shoulder to hands, laid along the two points each frame.
  const armGeo = new THREE.CylinderGeometry(0.028, 0.024, 1, 10);
  const armL = new THREE.Mesh(armGeo, polo);
  const armR = new THREE.Mesh(armGeo, polo);
  const foreL = new THREE.Mesh(armGeo, skin);
  const foreR = new THREE.Mesh(armGeo, skin);
  g.add(armL, armR, foreL, foreR);

  let kind: ClubKind = 'iron';
  let reach = reachFor(kind);
  const ball = new THREE.Vector3();
  const S = new THREE.Vector3();

  // Point the pivot at the ball for this club and size the club to reach it.
  const setClub = (c: ClubKind) => {
    kind = c;
    reach = reachFor(c);
    ball.set(0, 0.02, reach);
    // The swing centre: between the shoulders, over the toes.
    S.set(0, 0.76, 0.1);
    pivot.position.copy(S);
    const down = ball.clone().sub(S).normalize();
    const y = down.clone().negate();
    const x = new THREE.Vector3(1, 0, 0).sub(y.clone().multiplyScalar(y.x)).normalize();
    const z = new THREE.Vector3().crossVectors(x, y).normalize();
    pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    const len = ball.distanceTo(S) - ARM;
    shaft.scale.y = len;
    shaft.position.y = -len / 2;
    grip.position.y = -0.04;
    clubHead.position.set(c === 'putter' ? 0.012 : 0.018, -len, 0);
    clubHead.scale.set(c === 'driver' ? 1.6 : c === 'putter' ? 1.5 : 1, c === 'driver' ? 1.5 : 1, c === 'driver' ? 1.5 : c === 'putter' ? 0.7 : 1);
  };
  setClub('iron');

  // Batting: upright, the swing plane aimed belt-high over the plate.
  // The jump shot: the pivot at the shoulders with the arms hanging, lifted
  // forward and up about the shoulders' line (pose()).
  const setShoot = (on: boolean) => {
    shoot = on;
    if (!on) {
      arms.rotation.x = 0;
      setBat(bat);
      return;
    }
    shaft.visible = grip.visible = clubHead.visible = batMesh.visible = false;
    chest.rotation.x = 0.06;
    pivot.position.set(0, 0.78, 0.02);
    pivot.quaternion.identity();
  };

  const setBat = (on: boolean) => {
    bat = on;
    shaft.visible = grip.visible = clubHead.visible = !on;
    batMesh.visible = on;
    if (!on) {
      chest.rotation.x = 0.42;
      setClub(kind);
      return;
    }
    chest.rotation.x = 0.12;
    ball.set(0, 0.52, 0.42);
    S.set(0, 0.8, 0.04);
    pivot.position.copy(S);
    const down = ball.clone().sub(S).normalize();
    const y = down.clone().negate();
    const x = new THREE.Vector3(1, 0, 0).sub(y.clone().multiplyScalar(y.x)).normalize();
    const z = new THREE.Vector3().crossVectors(x, y).normalize();
    pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    reach = 0.42;
  };

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const place = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    const d = tmpB.copy(b).sub(a);
    const len = d.length();
    m.position.copy(a).addScaledVector(d, 0.5);
    m.scale.set(1, len, 1);
    m.quaternion.setFromUnitVectors(up, d.normalize());
  };
  const shoulderL = new THREE.Vector3();
  const shoulderR = new THREE.Vector3();
  const handPos = new THREE.Vector3();
  const elbow = new THREE.Vector3();

  const pose = (phase: number | null, t: number, putt: boolean) => {
    const p = phase ?? 0;
    if (shoot) {
      arms.rotation.set(curve(SHOOT_ARMS, p) + (phase == null ? Math.sin(t * 2.2) * 0.04 : 0), 0, 0);
      club.rotation.z = 0;
      chest.rotation.y = 0;
      hips.rotation.y = 0;
      hips.position.x = 0;
      head.rotation.set(-0.15 * Math.min(1, p * 2), 0, 0);
    }
    const armsA = bat ? curve(BAT_ARMS, p) : putt ? curve(PUTT_ARMS, p) : curve(ARMS, p);
    const hinge = bat ? curve(BAT_HINGE, p) : putt ? 0 : curve(HINGE, p);
    const turn = bat ? curve(BAT_TURN, p) : putt ? 0 : curve(TURN, p);
    const hipTurn = bat ? curve(BAT_HIPS, p) : putt ? 0 : curve(HIPS, p);
    // At address, a small waggle and breathing.
    const idle = phase == null ? Math.sin(t * 2.2) * 0.05 : 0;
    if (!shoot) {
      arms.rotation.z = armsA + idle;
      club.rotation.z = hinge + idle * 0.5;
      chest.rotation.y = turn * 0.75;
      hips.rotation.y = hipTurn * 0.5;
    }
    // A batter watches the pitcher (to the left), a golfer the ball.
    head.rotation.y = shoot ? 0 : -chest.rotation.y + (bat ? 1.25 : putt ? 0 : curve(HEAD, p));
    // Weight onto the front foot through the swing.
    hips.position.x = putt || bat || shoot ? 0 : curve([[0, 0], [0.42, -0.02], [0.7, 0.04], [1, 0.05]], p);
    g.updateMatrixWorld(true);
    // The arms: from each shoulder (they turn with the chest) to the hands,
    // the elbow a little off the line.
    for (const s of [-1, 1]) {
      const sh = s > 0 ? shoulderL : shoulderR;
      sh.set(s * (woman ? 0.108 : 0.12), 0.29, 0);
      chest.localToWorld(sh);
      g.worldToLocal(sh);
    }
    hands.getWorldPosition(handPos);
    g.worldToLocal(handPos);
    for (const [sh, upper, fore, s] of [[shoulderL, armL, foreL, 1], [shoulderR, armR, foreR, -1]] as const) {
      elbow.copy(sh).lerp(handPos, 0.5);
      elbow.x += s * 0.015;
      elbow.z += 0.02;
      place(upper, sh, elbow);
      tmpA.copy(elbow);
      place(fore, tmpA, handPos);
    }
  };

  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true;
  });
  pose(null, 0, false);
  return { g, setClub, pose, reach: () => reach, setBat, setShoot, hands: () => hands };
}
