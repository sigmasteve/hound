import * as THREE from 'three';
import { drawScore, drawSign } from '../components/lanes/ledBoard';
import type { BoardPlace } from '../rank/boardPlace';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { HoundLife, type LifeFacts, type LifeSpots } from './houndLife';
import { animateHound, disposeTree, ledTexture, makeHound3D, type Hound3D } from '../three/hound3d';
import { barkTint, boxMats, boxUV, brick, concrete, faceMat, groundTint, leafTint, tintTex, woodTint } from '../three/texKit';
import { buildGarden, gardenKey, type GardenPlot3D } from './garden3d';
import { buildHouse } from './houses';
import { dressHound } from './houndDress';
import { outfitKey, type HoundOutfit } from './outfit';
import { buildGlobalProp } from './globalProps';
import type { YardProp } from './yardGlobals';

// Today as your hound's yard (0441; Steve, Dec 2026: "I want to add the Hound's
// yard with each category there"; "The Yard will have to be less child-like and
// more-realistic"; "Only 3D phones get this"; the design canvas's Yard1-4).
// Plain three.js, loaded only behind HAS_3D through Yard3D.tsx's lazy require.
//
// A back yard seen from the back door: a lawn with mown stripes, a wooden fence
// across the back with trees past it, the house's brick wall on the right with a
// hoop on it (Your games), an LED scoreboard on the fence (the Move board, a
// pennant for the league), the doghouse with the hound's name and the hound
// itself (Your hound), a friend's dog at the gate while you have a pair streak
// (or one's been asked), a flagpole in your side's colour during a rivalry,
// running shoes on the driveway on a training day, a small heart on a stake
// at the front left that fills with today's Breathless minutes and the water bowl that fills with
// today's water. Your day is drawn by the screen, over the sky.
//
// Feet: x to the right, y up, z toward the camera; the lawn's middle near the
// origin. The light follows the time of day (morning and day, evening, night:
// the window lit, the hound asleep). A tap is read with pick(); the screen puts
// its labels where screenOf() says; focus() moves the camera to a thing.

export type YardKey = 'day' | 'board' | 'games' | 'hound' | 'pair' | 'train' | 'heart' | 'water' | 'team' | 'stick' | 'pile' | 'toys' | 'global' | 'gift' | 'paper' | 'legends';
// The things with a label. The stick and the bone pile have none (Steve, Dec
// 2026: "We don't need labels on it, because it will add too many words").
export type LabelKey = Exclude<YardKey, 'day' | 'stick' | 'pile' | 'toys' | 'gift' | 'legends'>;
export type YardTime = 'day' | 'evening' | 'night';

export interface YardFacts {
  name: string;
  look: HoundLook;
  // The Move board: your place today (the count only from 50 people) and
  // the gap to the next place (rank/boardPlace.ts); the league's colour.
  board: BoardPlace | null;
  pennant: string | null;
  // Turns waiting: the ball glows.
  turns: number;
  pair: boolean;
  train: boolean;
  // Breathless minutes against the goal, 0..1; null: not counting them.
  heart?: number | null;
  // Today's water against the goal, 0..1; null: no water goal.
  water?: number | null;
  // A rivalry: the flag flies in your side's colour (#rrggbb); null: none.
  team?: string | null;
  time: YardTime;
  // The Kennel's look (Steve, Dec 2026: "the Kennel view of the Hound ... on
  // Today's new view"): what the hound wears and its breed, its house (a
  // yardItems.ts house id; the Hound House when unknown or not loaded) and
  // its garden's three plots (null: no garden).
  outfit?: HoundOutfit | null;
  house?: string | null;
  garden?: (GardenPlot3D | null)[] | null;
  // The hound's life in the yard (houndLife.ts): wandering, moments from your
  // day and its nags. Missing: it stands at its spot as before.
  life?: LifeFacts | null;
  // A stick on the lawn (Fetch Trail) and a small pile of bones (Bone Pile),
  // where each game is open; a soft glow while its day's Bones wait (0414).
  // Steve's daughter's idea, Dec 2026; Steve: "half the size, so it's there and
  // can be clicked on, but not super obvious ... I like small glow".
  stick?: { glow: boolean } | null;
  pile?: { glow: boolean } | null;
  // A toy box between them (Pup Up, 0449), for the people it's open to.
  toys?: { glow: boolean } | null;
  // 2026 in Hound (0453): a wrapped gift by the doghouse from Dec 26 to Jan 7,
  // no label, glowing until the recap's been opened. null: none.
  gift?: { glow: boolean } | null;
  // The Daily Sniff (0455): today's paper, rolled on the front lawn by the
  // heart, until it's been read. null: read (or not out).
  paper?: { glow: boolean } | null;
  // A featured Global challenge on the driveway (0448): its prop and the
  // game's short name (a yard sign shows it); a glow while it's new to you
  // (yours and never opened, or one you could join). null: none.
  global?: { prop: YardProp; name: string; glow: boolean } | null;
  // Hound Legends (the separate game app): a mossy signpost by the back fence,
  // LEGENDS pointing out of the yard, only for people who play it on this kind
  // of phone (Steve, Dec 2026: "Today should stay uncluttered and only show
  // Legends for those who have it"). No label, a soft glow. null: none.
  legends?: { glow: boolean } | null;
}

// Where the camera rests, and where it goes for each thing.
// Closer and lower than at first (Steve's staging review, Dec 2026: half the
// picture was empty grass and the hound was tiny).
// Half the view across on a tall picture: 50 degrees high at 1:1.12.
const HALF_ACROSS = Math.atan(Math.tan((25 * Math.PI) / 180) / 1.12);
// The featured Global's spot: on the driveway, past the shoes, under the hoop's end, clear
// of the hoop's ball and the labels' eye in the corner.
const GLOBAL_X = 5.0;
const GLOBAL_Z = 14.4;
const REST = { pos: new THREE.Vector3(-1.5, 12.5, 34), look: new THREE.Vector3(-1.5, 5.5, -6) };
const FOCUS: Record<YardKey, { pos: THREE.Vector3; look: THREE.Vector3 }> = {
  day: { pos: new THREE.Vector3(0, 8, 30), look: new THREE.Vector3(0, 20, -12) },
  board: { pos: new THREE.Vector3(-3, 7.5, -3), look: new THREE.Vector3(-3, 6.5, -16) },
  games: { pos: new THREE.Vector3(0, 9, 5), look: new THREE.Vector3(11, 9.5, -4) },
  hound: { pos: new THREE.Vector3(-1, 6, 17), look: new THREE.Vector3(-4, 2.2, 2) },
  pair: { pos: new THREE.Vector3(-8, 4.5, 12), look: new THREE.Vector3(-12, 1.8, -1) },
  train: { pos: new THREE.Vector3(5, 6, 13.7), look: new THREE.Vector3(8, 0.3, 4.2) },
  heart: { pos: new THREE.Vector3(-7, 4, 22), look: new THREE.Vector3(-9, 1.6, 13) },
  water: { pos: new THREE.Vector3(3.6, 2.6, 7.6), look: new THREE.Vector3(3.6, 0.5, 3) },
  team: { pos: new THREE.Vector3(-10, 9, 6), look: new THREE.Vector3(-14, 9, -12) },
  // A tap on these opens their game at once; the camera stays.
  stick: REST,
  pile: REST,
  toys: REST,
  gift: REST,
  paper: REST,
  legends: REST,
  global: { pos: new THREE.Vector3(GLOBAL_X - 2, 4.5, GLOBAL_Z + 8), look: new THREE.Vector3(GLOBAL_X, 1.4, GLOBAL_Z) },
};
// A tap on the hound while it sleeps: in close on the doghouse's door.
const HOUND_ASLEEP = { pos: new THREE.Vector3(-3.5, 5.5, 9), look: new THREE.Vector3(-9.4, 1.8, -5.2) };
// The stick at the lawn's front left, the bone pile at the front right by the
// driveway (option A of the mock-up), half the size they were drawn there.
const STICK_AT: [number, number, number] = [-4.6, 0, 15.2];
const PILE_AT: [number, number, number] = [2.4, 0, 14.4];
const PROP_SCALE = 0.65;
// Pup Up's toy box, between the stick and the pile at the front of the lawn.
const TOYS_AT: [number, number, number] = [-1.2, 0, 16.0];
// The year's gift, on the lawn to the right of the doghouse's door, clear of
// the hound's spot by the door and of the friend's dog on the other side.
const GIFT_AT: [number, number, number] = [-6.0, 0, -3.4];
// The Daily Sniff's paper, on the front lawn between the heart and the stick
// (Steve, Dec 2026: "I like the location of the newspaper because most people
// don't use the heart today").
const PAPER_AT: [number, number, number] = [-7.3, 0, 15.6];
// Hound Legends' signpost: by the back fence, right of the Move Board at the
// top of the driveway, past the garden bed and clear of the hound's spot by it;
// the lawn on the left is where a pair streak's friend stands (Steve, Dec 2026).
const LEGENDS_AT: [number, number, number] = [7.0, 0, -9.5];
// The heart for Breathless minutes stands small on a stake at the lawn's
// front left: there, not loud (Steve, Dec 2026: "Move the heart to the lower
// left, since not everyone is going to use it. Make it present but not
// obvious").
const HEART_AT: [number, number, number] = [-9, 1.6, 13];
// The water bowl, out in front of your hound so its chip sits over it, clear
// of Your hound's label.
const BOWL_AT: [number, number, number] = [3.6, 0, 3];
// The hound's own spot, and the tub that comes out when it's muddy.
const HOME = new THREE.Vector3(-2.5, 0, 5);
const TUB_AT: [number, number, number] = [-7.2, 0, 9];
// Where the hound goes for each thing in the yard (houndLife.ts), all in view
// of the resting camera.
const SPOTS: LifeSpots = {
  home: { p: HOME, face: 0.55 },
  bowl: { p: new THREE.Vector3(BOWL_AT[0] - 2.7, 0, BOWL_AT[2] + 0.3), face: Math.PI / 2 },
  garden: { p: new THREE.Vector3(3.4, 0, -9.3), face: Math.PI },
  ball: { p: new THREE.Vector3(5.9, 0, 0.6), face: 1.9 },
  door: { p: new THREE.Vector3(-8.7, 0, -3.6), face: 0.35 },
  // Set from the Kennel house by setHouse (houses.ts's bed).
  bed: { p: new THREE.Vector3(-9.8, 0, -6.4), face: 0.35 },
  doorstep: { p: new THREE.Vector3(-8.2, 0, -2.2), face: 0.35 + Math.PI },
  gate: { p: new THREE.Vector3(-8.5, 0, 3.5), face: 0.6 },
  out: new THREE.Vector3(-23, 0, -9),
  tub: { p: new THREE.Vector3(TUB_AT[0] + 2.8, 0, TUB_AT[2] + 0.4), face: 0 },
  front: new THREE.Vector3(-1, 0, 13),
  // Its mouth is about 2.5 ft ahead of where it stands.
  stick: { p: new THREE.Vector3(STICK_AT[0], 0, STICK_AT[2] - 2.4), face: 0 },
  pile: { p: new THREE.Vector3(PILE_AT[0], 0, PILE_AT[2] - 2.6), face: 0 },
  lawn: { x0: -7, x1: 6.5, z0: -7, z1: 12 },
  cam: REST.pos,
};
// Where each thing's label points: the top of the thing, so the label sits
// just over it.
const ANCHOR: Record<LabelKey, THREE.Vector3> = {
  board: new THREE.Vector3(-3, 10.4, -15.6),
  games: new THREE.Vector3(10.6, 14, -4),
  hound: new THREE.Vector3(-2.5, 3.7, 5),
  pair: new THREE.Vector3(-12, 2.8, -1),
  train: new THREE.Vector3(7.6, 0, 5.5),
  heart: new THREE.Vector3(HEART_AT[0], 2, HEART_AT[2]),
  water: new THREE.Vector3(BOWL_AT[0], 1.2, BOWL_AT[2]),
  team: new THREE.Vector3(-13.5, 12.4, -12),
  global: new THREE.Vector3(GLOBAL_X, 3.2, GLOBAL_Z),
  paper: new THREE.Vector3(PAPER_AT[0], 0.9, PAPER_AT[2]),
};

// How bright the night's wash and pools are.
const TORCH = 90;
const POOL = 0.35;

const LIGHT: Record<YardTime, { skyTop: string; sky: string; hemiSky: string; hemiGround: string; hemi: number; sun: string; sunI: number; sunAt: [number, number, number]; grass: string; stripe: string; leaves: string }> = {
  day: { skyTop: '#4f93d8', sky: '#cfe6f7', hemiSky: '#d8ecff', hemiGround: '#5b7a43', hemi: 0.95, sun: '#fff4e0', sunI: 1.7, sunAt: [-18, 30, 14], grass: '#6aa253', stripe: '#86bb68', leaves: '#4f7d3c' },
  evening: { skyTop: '#5b6aa8', sky: '#f6bd8a', hemiSky: '#ffd9b0', hemiGround: '#4d5a32', hemi: 0.7, sun: '#ffb070', sunI: 1.2, sunAt: [-30, 10, 6], grass: '#5f8a45', stripe: '#759c55', leaves: '#4a6334' },
  night: { skyTop: '#0a1026', sky: '#2a3a66', hemiSky: '#3b4f86', hemiGround: '#141c18', hemi: 0.55, sun: '#9fb4ff', sunI: 0.6, sunAt: [16, 30, 10], grass: '#28442f', stripe: '#305239', leaves: '#1d2d24' },
};

const std = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });

export function yardTimeNow(d = new Date()): YardTime {
  const h = d.getHours() + d.getMinutes() / 60;
  // Bedtime at 8 (Steve, Dec 2026: at night the hound "should be in it's
  // doghouse sleeping for the majority of the time").
  if (h >= 20 || h < 6) return 'night';
  if (h >= 17.5) return 'evening';
  return 'day';
}

export class YardWorld {
  readonly root = new THREE.Group();
  sky = LIGHT.day.sky;
  private things = new Map<YardKey, THREE.Object3D>();
  private hemi = new THREE.HemisphereLight('#ffffff', '#445533', 1);
  private skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: new THREE.Color(LIGHT.day.skyTop) }, bottom: { value: new THREE.Color(LIGHT.day.sky) } },
    vertexShader: 'varying float vy; void main() { vy = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float vy; void main() { float k = smoothstep(0.0, 0.55, vy); gl_FragColor = vec4(mix(bottom, top, k), 1.0); }',
  });
  private skyDome = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 12), this.skyMat);
  private sun = new THREE.DirectionalLight('#ffffff', 1.5);
  private lamp = new THREE.PointLight('#ffcf80', 0, 40, 1.6);
  // At night a soft warm wash over the front of the lawn, from over your
  // shoulder, wide and fading at its edges (Steve, Dec 2026: "make it seem
  // like a flashlight is on them, but not a spotlight"), and a faint warm pool
  // on the ground under each thing you can tap there.
  private torch = new THREE.SpotLight('#ffe2b0', 0, 45, 0.55, 1, 1.2);
  private poolMat!: THREE.ShaderMaterial;
  private pools: { m: THREE.Mesh; of: THREE.Object3D }[] = [];
  private grassMat: THREE.MeshStandardMaterial;
  private stripeMat: THREE.MeshStandardMaterial;
  private leafMat: THREE.MeshStandardMaterial;
  private windowMat = new THREE.MeshStandardMaterial({ color: '#9cc3dd', roughness: 0.2, emissive: '#000000' });
  private ballMat = new THREE.MeshStandardMaterial({ color: '#d4651f', roughness: 0.7, emissive: '#000000' });
  private board: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private boardBox: THREE.Mesh;
  private boardKey = '';
  private pennant: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private sign: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private signKey = '';
  private signMax = 4.6;
  private dh!: THREE.Group;
  private houseG: THREE.Group | null = null;
  private houseId: string | null | undefined = undefined;
  private woodMap!: THREE.Texture;
  private gardenG: THREE.Group | null = null;
  private gardenKey = '';
  private hound: Hound3D | null = null;
  private houndKey = '';
  private life: HoundLife | null = null;
  // Where the hound last rested: its label and keep-out box follow it there
  // (Steve, Dec 2026: the label sat over the fence while Alfie was at the
  // doghouse). It stays put while the hound trots, so the label doesn't chase it.
  private houndAt = HOME.clone();
  private ball!: THREE.Mesh;
  private ballX = 0;
  private tub = new THREE.Group();
  private friend: Hound3D;
  private shoes = new THREE.Group();
  // The heart fills from the bottom (fill 0..1 of its height).
  private heartMat = new THREE.ShaderMaterial({
    uniforms: { fill: { value: 0 }, lo: { value: -1.6 }, hi: { value: 1.5 }, full: { value: new THREE.Color('#e5484d') }, empty: { value: new THREE.Color('#8f7377') }, light: { value: 1 } },
    vertexShader:
      'varying float vy; varying vec3 vn; void main() { vy = position.y; vn = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'uniform float fill; uniform float lo; uniform float hi; uniform vec3 full; uniform vec3 empty; uniform float light; varying float vy; varying vec3 vn; void main() { float t = (vy - lo) / (hi - lo); vec3 c = t <= fill ? full : empty; float l = 0.55 + 0.45 * max(0.0, dot(vn, normalize(vec3(-0.3, 0.6, 0.8)))); gl_FragColor = vec4(c * l * light, 1.0); }',
  });
  private heart = new THREE.Group();
  private bowlG = new THREE.Group();
  private water: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>;
  // The water's level eases to today's (0..1), and a drop falls in on a tap.
  private waterLevel = -1;
  private waterTo = 0;
  private drop: THREE.Mesh;
  private dropT = -1;
  // A cup poured: the camera goes in close on the bowl, the drop falls once
  // it's there, and it comes back once the water has risen.
  private pourWait = -1;
  private pourHold = -1;
  // A rivalry's flag on its pole; the cloth waves (its vertices moved each frame).
  private flagG = new THREE.Group();
  private flag: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private flagBase: Float32Array;
  // The stick and the bone pile, each with a soft glow on the grass under it.
  private stickG = new THREE.Group();
  private pileG = new THREE.Group();
  private stickGlow: THREE.ShaderMaterial;
  private pileGlow: THREE.ShaderMaterial;
  private toysG = new THREE.Group();
  private toysGlow: THREE.ShaderMaterial;
  private paperG = new THREE.Group();
  private legendsG = new THREE.Group();
  private legendsGlow: THREE.ShaderMaterial;
  private paperGlow: THREE.ShaderMaterial;
  private giftG = new THREE.Group();
  private giftGlow: THREE.ShaderMaterial;
  private giftLid = new THREE.Group();
  // Each bone stacked and fallen flat; how far the pile has fallen (0..1).
  private bones: { m: THREE.Mesh; up: THREE.Vector3; upR: number; flat: THREE.Vector3; flatR: number; d: number; tip: number }[] = [];
  private pileFall = 0;
  // The featured Global's prop, rebuilt when the prop or its name changes.
  private globalG = new THREE.Group();
  private globalProp: THREE.Group | null = null;
  private globalSpin: THREE.Object3D | null = null;
  private globalKey = '';
  private globalGlow!: THREE.ShaderMaterial;
  private camera: THREE.PerspectiveCamera | null = null;
  private w = 0;
  private h = 0;
  private camPos = REST.pos.clone();
  private camLook = REST.look.clone();
  private from = { pos: REST.pos.clone(), look: REST.look.clone() };
  private to = { pos: REST.pos.clone(), look: REST.look.clone() };
  private moveT = 1;
  private t = 0;
  private facts: YardFacts | null = null;
  private raycaster = new THREE.Raycaster();

  constructor() {
    const L = LIGHT.day;
    this.root.add(this.hemi, this.sun, this.sun.target, this.lamp);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -40;
    sc.right = 40;
    sc.top = 40;
    sc.bottom = -40;
    sc.far = 120;
    this.lamp.position.set(11.5, 9, 8);
    this.torch.position.set(-1.5, 20, 26);
    this.torch.target.position.set(-1, 0, 13.5);
    this.root.add(this.torch, this.torch.target);

    // The sky: a dome shading from the horizon up, not one flat colour.
    this.skyDome.renderOrder = -1;
    this.skyDome.frustumCulled = false;
    this.root.add(this.skyDome);

    // The lawn, and lighter mown stripes running away from you.
    const g = groundTint();
    this.grassMat = new THREE.MeshStandardMaterial({ color: L.grass, roughness: 1, map: tintTex(g.map, 90 / (g.m * 3.28), 80 / (g.m * 3.28)) });
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(90, 80), this.grassMat);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, 0, 0);
    lawn.receiveShadow = true;
    this.root.add(lawn);
    this.stripeMat = new THREE.MeshStandardMaterial({ color: L.stripe, roughness: 1, transparent: true, opacity: 0.55, map: tintTex(g.map, 6 / (g.m * 3.28), 60 / (g.m * 3.28)) });
    for (let i = -3; i <= 2; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 44), this.stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(i * 9 + 2, 0.02, 6);
      s.receiveShadow = true;
      this.root.add(s);
    }

    // Trees past the fence.
    const bark = barkTint();
    const leaf = leafTint();
    const barkMat = new THREE.MeshStandardMaterial({ color: '#7a5a3e', roughness: 1, map: tintTex(bark.map, 1, 2) });
    this.leafMat = new THREE.MeshStandardMaterial({ color: L.leaves, roughness: 1, map: tintTex(leaf.map, 2, 2) });
    const trees: [number, number, number][] = [
      [-34, -26, 1.2], [-24, -30, 1.5], [-12, -27, 1.1], [-2, -33, 1.6], [8, -28, 1.0], [-40, -34, 1.4], [20, -38, 1.5],
    ];
    const crownGeo = new THREE.SphereGeometry(1, 20, 14);
    // Jostle the sphere's points so each lump is uneven.
    const cp = crownGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const n = 1 + Math.sin(cp.getX(i) * 7.3 + cp.getY(i) * 5.1) * 0.06 + Math.sin(cp.getZ(i) * 9.7) * 0.05;
      cp.setXYZ(i, cp.getX(i) * n, cp.getY(i) * n, cp.getZ(i) * n);
    }
    crownGeo.computeVertexNormals();
    for (const [x, z, k] of trees) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.5 * k, 0.7 * k, 9 * k, 8), barkMat);
      trunk.position.set(x, 4.5 * k, z);
      // A crown of soft lumps, not one faceted ball (it read as a toy).
      const lumps: [number, number, number, number][] = [
        [0, 11, 0, 5.2], [2.8, 9.6, 1.2, 3.6], [-2.6, 10, 0.8, 3.4], [0.6, 13.6, -0.4, 3.4], [-1.2, 8.6, 2.2, 2.8],
      ];
      for (const [dx, y, dz, r] of lumps) {
        const lump = new THREE.Mesh(crownGeo, this.leafMat);
        lump.position.set(x + dx * k, y * k, z + dz * k);
        lump.scale.set(r * k, r * k * 0.92, r * k);
        lump.castShadow = true;
        this.root.add(lump);
      }
      this.root.add(trunk);
    }

    // The fence: boards on two rails, a gap for the gate on the left.
    const wood = woodTint();
    const fenceMat = new THREE.MeshStandardMaterial({ color: '#b18a60', roughness: 0.95, map: tintTex(wood.map, 0.6, 6) });
    const plank = new THREE.BoxGeometry(0.55, 6.2, 0.18);
    boxUV(plank, 1);
    const xs: number[] = [];
    for (let x = -44; x < 13; x += 0.6) if (x < -20.5 || x > -15.5) xs.push(x);
    const fence = new THREE.InstancedMesh(plank, fenceMat, xs.length);
    const m = new THREE.Matrix4();
    xs.forEach((x, i) => {
      m.makeTranslation(x, 3.1 + Math.sin(x * 7.1) * 0.06, -16);
      fence.setMatrixAt(i, m);
    });
    fence.castShadow = true;
    fence.receiveShadow = true;
    this.root.add(fence);
    for (const y of [1.4, 4.8]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(57, 0.4, 0.3), new THREE.MeshStandardMaterial({ color: '#8c6a47', roughness: 1 }));
      rail.position.set(-15.5, y, -16.25);
      this.root.add(rail);
    }

    // The gate, ajar, and a friend's dog in it (a pair streak).
    const gate = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6, 0.2), fenceMat);
    gate.position.set(-20.4, 3, -14.2);
    gate.rotation.y = -1.1;
    gate.castShadow = true;
    this.root.add(gate);
    this.friend = makeHound3D({ coat: '#3d3a38', dark: '#1f1d1c', light: '#cfc8c0', ears: 'perky', neck: '#3b82f6', neckKind: 'collar' });
    this.friend.g.scale.setScalar(1.6);
    this.friend.g.position.set(-12, 0, -1);
    this.friend.g.rotation.y = 0.9;
    this.friend.g.userData.key = 'pair';
    this.things.set('pair', this.friend.g);
    this.root.add(this.friend.g);

    // The house's back wall on the right: brick, a roof edge, a window, the hoop.
    const walls = new THREE.Mesh(new THREE.BoxGeometry(28, 22, 52), boxMats(brick('#9a4a36'), 28, 22, 52, { roughness: 0.95 }));
    walls.position.set(27, 11, -6);
    walls.receiveShadow = true;
    walls.castShadow = true;
    this.root.add(walls);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(3, 0.8, 54), std('#3f454d', 0.8));
    eave.position.set(12.5, 22.2, -6);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(30, 0.8, 54), std('#4a5058', 0.9));
    roof.position.set(26, 23.5, -6);
    roof.rotation.z = -0.12;
    this.root.add(eave, roof);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6, 5), std('#ece6da', 0.6));
    frame.position.set(12.9, 9.5, 9);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 5.2), this.windowMat);
    win.position.set(12.74, 9.5, 9);
    win.rotation.y = -Math.PI / 2;
    this.root.add(frame, win);

    const hoop = new THREE.Group();
    const backboard = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.6, 6), std('#f5f5f2', 0.4));
    backboard.position.set(12.7, 12, -4);
    const red = std('#c8321f', 0.6);
    // The shooter's square over the rim.
    for (const [y, z, hy, wz] of [[11.55, -4, 0.12, 2], [10.65, -4, 0.12, 2], [11.1, -4.95, 0.9, 0.12], [11.1, -3.05, 0.9, 0.12]] as const) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, hy, wz), red);
      b.position.set(12.56, y, z);
      hoop.add(b);
    }
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.15, 0.15), std('#c45a1a', 0.5));
    arm.position.set(12.2, 10.1, -4);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 8, 24), std('#e0571c', 0.4));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(11.0, 10.1, -4);
    const net = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.45, 1.3, 12, 3, true),
      new THREE.MeshStandardMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.85 }),
    );
    net.position.set(11.0, 9.45, -4);
    hoop.add(backboard, arm, rim, net);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 16), this.ballMat);
    ball.position.set(8.5, 0.57, -0.5);
    ball.castShadow = true;
    hoop.add(ball);
    // Off the wall on a steel bracket, as a garage hoop is mounted (Steve's
    // staging review, Dec 2026: "a hoop on the wall with no pole").
    hoop.position.x = -1.4;
    ball.position.x += 1.4;
    this.ball = ball;
    this.ballX = ball.position.x;
    const steel = std('#5d646c', 0.5);
    for (const y of [11, 13]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 0.18), steel);
      strut.position.set(13.75, y, -4);
      for (const dz of [-1.6, 1.6]) {
        const s2 = strut.clone();
        s2.position.z = -4 + dz;
        hoop.add(s2);
      }
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3, 4), steel);
    plate.position.set(14.38, 12, -4);
    hoop.add(plate);
    hoop.traverse((o) => (o.castShadow = true));
    hoop.userData.key = 'games';
    this.things.set('games', hoop);
    this.root.add(hoop);

    // The Move board on the fence: an LED panel on two posts, and a pennant.
    const boardG = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(7.4, 3.4, 0.4), std('#171a21', 0.5));
    box.position.set(-6, 6.9, -15.7);
    this.boardBox = box;
    this.board = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 2.1), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    this.board.position.set(-6, 6.6, -15.48);
    const title = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 0.6),
      new THREE.MeshBasicMaterial({ map: ledTexture(drawSign('MOVE BOARD', '#171a21', '#ffb648')), toneMapped: false }),
    );
    title.position.set(-6, 8.15, -15.48);
    // The posts stand either side of the panel, not across its face (Steve's
    // screenshot, Dec 2026: a post ran through the number).
    for (const px of [-9.88, -2.12]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 8.6, 0.35), std('#3a3d45', 0.7));
      post.position.set(px, 4.3, -15.6);
      boardG.add(post);
    }
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.7, 0, 0, -0.7, 0, 2.2, 0, 0], 3));
    tri.computeVertexNormals();
    this.pennant = new THREE.Mesh(tri, new THREE.MeshStandardMaterial({ color: '#e0b84f', side: THREE.DoubleSide, roughness: 0.7 }));
    this.pennant.position.set(-1.94, 8.1, -15.45);
    boardG.add(box, this.board, title, this.pennant);
    boardG.traverse((o) => (o.castShadow = true));
    // Right of the gate, so the pair streak's label doesn't cover it.
    boardG.position.x = 3;
    boardG.userData.key = 'board';
    this.things.set('board', boardG);
    this.root.add(boardG);

    // The doghouse: boards, a shingled roof, a dark door, the hound's name.
    const dh = new THREE.Group();
    this.woodMap = wood.map;
    // The house itself is the Kennel's (houses.ts), built in setFacts; the
    // name's sign stays, moved to where that house has room for it. Its
    // width follows the name (Steve, Dec 2026: "see the name of the Hound,
    // clearly").
    this.sign = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    this.dh = dh;
    dh.position.set(-10, 0, -7);
    dh.rotation.y = 0.35;
    this.setHouse(null);
    dh.add(this.sign);
    dh.userData.key = 'hound';
    this.root.add(dh);
    this.things.set('hound', dh);

    // The water bowl: steel, open at the top, the water rising in it with
    // today's cups. A tap adds a cup.
    const bowlSteel = new THREE.MeshStandardMaterial({ color: '#b9c1c8', roughness: 0.25, metalness: 0.6, side: THREE.DoubleSide });
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.85, 0.6, 28, 1, true), bowlSteel);
    bowl.position.y = 0.3;
    const base = new THREE.Mesh(new THREE.CircleGeometry(0.85, 28), bowlSteel);
    base.rotation.x = -Math.PI / 2;
    base.position.y = 0.02;
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 8, 32), bowlSteel);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.6;
    this.water = new THREE.Mesh(
      new THREE.CircleGeometry(1, 28),
      new THREE.MeshStandardMaterial({ color: '#3d9be0', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 }),
    );
    this.water.rotation.x = -Math.PI / 2;
    this.drop = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), this.water.material);
    this.drop.scale.set(1, 1.5, 1);
    this.drop.visible = false;
    this.bowlG.add(bowl, base, lip, this.water, this.drop);
    this.bowlG.position.set(...BOWL_AT);
    this.bowlG.traverse((o) => (o.castShadow = true));
    this.bowlG.userData.key = 'water';
    this.things.set('water', this.bowlG);
    this.root.add(this.bowlG);

    // The tub: out by the hound's spot when it's come home muddy (the
    // Kennel's bath day). A tap is your hound's (the bath is in the Kennel).
    const enamel = new THREE.MeshStandardMaterial({ color: '#f3f1ec', roughness: 0.3, side: THREE.DoubleSide });
    const tubBody = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.82, 1.1, 32, 1, true), enamel);
    tubBody.scale.set(1.7, 1, 1);
    tubBody.position.y = 0.95;
    const tubRim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.09, 8, 36), enamel);
    tubRim.rotation.x = Math.PI / 2;
    tubRim.scale.set(1.7, 1, 1);
    tubRim.position.y = 1.5;
    const tubBase = new THREE.Mesh(new THREE.CircleGeometry(0.82, 28), enamel);
    tubBase.rotation.x = -Math.PI / 2;
    tubBase.scale.set(1.7, 1, 1);
    tubBase.position.y = 0.42;
    const suds = new THREE.Mesh(new THREE.CircleGeometry(0.95, 28), new THREE.MeshStandardMaterial({ color: '#cfe8f7', roughness: 0.4 }));
    suds.rotation.x = -Math.PI / 2;
    suds.scale.set(1.68, 1, 1);
    suds.position.y = 1.32;
    this.tub.add(tubBody, tubRim, tubBase, suds);
    const brass = std('#c9a24a', 0.35);
    for (const [x, z] of [[-1.25, -0.5], [-1.25, 0.5], [1.25, -0.5], [1.25, 0.5]]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), brass);
      foot.position.set(x, 0.2, z);
      this.tub.add(foot);
    }
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.2 + (i % 3) * 0.08, 10, 8), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.2, transparent: true, opacity: 0.9 }));
      b.position.set(-1.1 + i * 0.36, 1.45 + (i % 2) * 0.15, Math.sin(i * 1.7) * 0.4);
      this.tub.add(b);
    }
    this.tub.position.set(...TUB_AT);
    this.tub.rotation.y = 0.2;
    this.tub.traverse((o) => (o.castShadow = true));
    this.tub.userData.key = 'hound';
    this.tub.visible = false;
    this.root.add(this.tub);

    // The heart on its stake at the front left: Breathless minutes.
    const hs = new THREE.Shape();
    hs.moveTo(0, -1.6);
    hs.bezierCurveTo(-0.6, -1.0, -1.9, -0.3, -1.9, 0.6);
    hs.bezierCurveTo(-1.9, 1.3, -1.35, 1.6, -0.95, 1.6);
    hs.bezierCurveTo(-0.45, 1.6, -0.1, 1.3, 0, 0.95);
    hs.bezierCurveTo(0.1, 1.3, 0.45, 1.6, 0.95, 1.6);
    hs.bezierCurveTo(1.35, 1.6, 1.9, 1.3, 1.9, 0.6);
    hs.bezierCurveTo(1.9, -0.3, 0.6, -1.0, 0, -1.6);
    const hg = new THREE.ExtrudeGeometry(hs, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 3, curveSegments: 20 });
    const heartMesh = new THREE.Mesh(hg, this.heartMat);
    heartMesh.castShadow = true;
    heartMesh.position.y = 1.6;
    const stake = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.8, 0.22), std('#7a5a3a', 0.9));
    stake.position.y = -0.9;
    stake.castShadow = true;
    this.heart.add(heartMesh, stake);
    this.heart.scale.setScalar(0.38);
    this.heart.position.set(HEART_AT[0], 1.8 * 0.38, HEART_AT[2]);
    this.heart.userData.key = 'heart';
    this.things.set('heart', this.heart);
    this.root.add(this.heart);

    // The driveway along the house, under the hoop (Steve, Dec 2026: "I miss
    // seeing the driveway"), with its joints; running shoes on it on a
    // training day.
    const c = concrete();
    const drive = new THREE.Mesh(new THREE.BoxGeometry(9, 0.12, 40), boxMats(c, 9, 0.12, 40, { top: faceMat(c, 9, 40) }));
    drive.position.set(8.5, 0.06, 2);
    drive.receiveShadow = true;
    this.root.add(drive);
    const joint = std('#8d8d88', 1);
    for (let z = -14; z <= 18; z += 8) {
      const j = new THREE.Mesh(new THREE.BoxGeometry(9, 0.01, 0.08), joint);
      j.position.set(8.5, 0.125, z);
      this.root.add(j);
    }
    // A pair of running sneakers (Steve, Dec 2026: "need to look more like
    // shoes/sneakers"): a side profile extruded and rounded, a white
    // midsole thicker at the heel, a dark tread, the collar's opening, laces
    // and a stripe down each side. Seen side on, toes pointing left.
    const parts = sneakerParts();
    // Up the driveway from the featured Global, which hid them (Steve's
    // screenshot, Dec 2026: the globe covered the shoe).
    for (const [x, z, r] of [[7.4, 3.8, -0.3], [7.7, 4.8, -0.22]] as const) this.shoes.add(sneaker(parts, x, z, r));
    this.shoes.traverse((o) => (o.castShadow = true));
    this.shoes.userData.key = 'train';
    this.things.set('train', this.shoes);
    this.root.add(this.shoes);

    // A flagpole on the lawn while you're in a rivalry (Steve, Dec 2026: "the
    // rivalry flag"), the flag in your side's colour.
    const poleMat = std('#c9ccd1', 0.35);
    poleMat.metalness = 0.7;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 12.4, 10), poleMat);
    pole.position.y = 6.2;
    pole.castShadow = true;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8), std('#d8b24a', 0.4));
    knob.position.y = 12.5;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.3, 14), std('#8f8f8a', 1));
    foot.position.y = 0.15;
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6, 14, 4), new THREE.MeshStandardMaterial({ color: '#e5484d', roughness: 0.85, side: THREE.DoubleSide }));
    this.flag.geometry.translate(2.1, 0, 0);
    this.flag.position.set(0.1, 10.9, 0);
    this.flag.castShadow = true;
    this.flagBase = Float32Array.from(this.flag.geometry.attributes.position.array as Float32Array);
    this.flagG.add(pole, knob, foot, this.flag);
    this.flagG.position.set(-16, 0, -12);
    this.flagG.rotation.y = 0.25;
    this.flagG.visible = false;
    this.flagG.userData.key = 'team';
    this.things.set('team', this.flagG);
    this.root.add(this.flagG);

    // The stick and the bone pile, small, unlabelled, at the front of the
    // lawn; a tap opens Fetch Trail or Bone Pile.
    const glowMat = () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { a: { value: 0 }, c: { value: new THREE.Color('#ffd25a') } },
        vertexShader: 'varying vec2 vu; void main() { vu = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          'uniform float a; uniform vec3 c; varying vec2 vu; void main() { float r = length(vu - 0.5) * 2.0; float k = max(0.0, 1.0 - r); gl_FragColor = vec4(c, a * k * k); }',
      });
    const disc = (mat: THREE.ShaderMaterial, sx: number, sz: number) => {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      d.rotation.x = -Math.PI / 2;
      d.position.y = 0.04;
      d.scale.set(sx, sz, 1);
      d.renderOrder = 1;
      return d;
    };
    this.stickGlow = glowMat();
    this.pileGlow = glowMat();
    const stickBark = std('#7a5532', 1);
    stickBark.map = tintTex(barkTint().map, 1, 0.4);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 2.6, 8), stickBark);
    stick.rotation.z = Math.PI / 2;
    stick.position.y = 0.13;
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.75, 6), stickBark);
    twig.position.set(0.45, 0.12, 0.25);
    twig.rotation.set(Math.PI / 2, 0, 0.9);
    stick.castShadow = twig.castShadow = true;
    this.stickG.add(disc(this.stickGlow, 2.1, 1.0), stick, twig);
    this.stickG.position.set(...STICK_AT);
    this.stickG.rotation.y = 0.35;
    this.stickG.scale.setScalar(PROP_SCALE);
    this.stickG.userData.key = 'stick';
    this.stickG.visible = false;
    this.things.set('stick', this.stickG);
    this.root.add(this.stickG);

    const boneMat = std('#f3e6c8', 0.6);
    const shaft = new THREE.CylinderGeometry(0.1, 0.1, 0.9, 10);
    shaft.rotateZ(Math.PI / 2);
    const boneKnob = new THREE.SphereGeometry(0.15, 12, 8);
    const boneGeo = (() => {
      // One bone: the shaft and a knob pair at each end, as one mesh.
      const g = new THREE.Group();
      g.add(new THREE.Mesh(shaft));
      for (const x of [-0.48, 0.48]) for (const z of [-0.1, 0.1]) {
        const k = new THREE.Mesh(boneKnob);
        k.position.set(x, 0, z);
        g.add(k);
      }
      return g;
    })();
    // Stacked: four along, three across, two on top. Flat: scattered round.
    const stack: [number, number, number, number][] = [
      [0, 0.16, -0.45, 0], [0, 0.16, -0.15, 0], [0, 0.16, 0.15, 0], [0, 0.16, 0.45, 0],
      [-0.33, 0.44, 0, Math.PI / 2], [0, 0.44, 0, Math.PI / 2], [0.33, 0.44, 0, Math.PI / 2],
      [0, 0.72, -0.17, 0.1], [0, 0.72, 0.17, -0.1],
    ];
    stack.forEach(([x, y, z, r], i) => {
      const b = new THREE.Group();
      boneGeo.children.forEach((c) => {
        const m = new THREE.Mesh((c as THREE.Mesh).geometry, boneMat);
        m.position.copy(c.position);
        m.castShadow = true;
        b.add(m);
      });
      b.position.set(x, y, z);
      b.rotation.y = r;
      this.pileG.add(b);
      const a = i * 2.39 + 0.4;
      const rad = 0.75 + (i % 3) * 0.32;
      this.bones.push({
        m: b as unknown as THREE.Mesh,
        up: new THREE.Vector3(x, y, z),
        upR: r,
        flat: new THREE.Vector3(Math.cos(a) * rad, 0.16, Math.sin(a) * rad * 0.8),
        flatR: a * 1.7,
        // The top ones go first.
        d: (stack.length - 1 - i) * 0.06,
        tip: i % 2 ? 1 : -1,
      });
    });
    this.pileG.add(disc(this.pileGlow, 1.5, 1.3));
    this.pileG.position.set(...PILE_AT);
    this.pileG.rotation.y = -0.3;
    this.pileG.scale.setScalar(PROP_SCALE);
    this.pileG.userData.key = 'pile';
    this.pileG.visible = false;
    this.things.set('pile', this.pileG);
    this.root.add(this.pileG);

    // Pup Up's toy box: a little wooden crate with the game's toys poking
    // out (a ball, a frisbee, a bone), unlabelled like the stick and the pile.
    this.toysGlow = glowMat();
    const crateWood = std('#a8743f', 0.9);
    crateWood.map = tintTex(woodTint().map, 1, 0.6);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.75, 1.0), crateWood);
    crate.position.y = 0.38;
    const crateRim = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 1.1), std('#7a5230', 0.9));
    crateRim.position.y = 0.78;
    const toyBall = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), std('#d1423a', 0.5));
    toyBall.position.set(-0.38, 0.92, 0.05);
    const frisbee = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 18), std('#6b5fd6', 0.5));
    frisbee.position.set(0.3, 0.98, -0.12);
    frisbee.rotation.set(0.9, 0, 0.4);
    const toyBone = new THREE.Group();
    boneGeo.children.forEach((c) => {
      const m = new THREE.Mesh((c as THREE.Mesh).geometry, boneMat);
      m.position.copy(c.position);
      toyBone.add(m);
    });
    toyBone.position.set(0.2, 0.86, 0.3);
    toyBone.rotation.set(0, 0.5, 0.35);
    toyBone.scale.setScalar(0.8);
    crate.castShadow = toyBall.castShadow = frisbee.castShadow = true;
    this.toysG.add(disc(this.toysGlow, 1.6, 1.2), crate, crateRim, toyBall, frisbee, toyBone);
    this.toysG.position.set(...TOYS_AT);
    this.toysG.rotation.y = 0.15;
    this.toysG.scale.setScalar(PROP_SCALE);
    this.toysG.userData.key = 'toys';
    this.toysG.visible = false;
    this.things.set('toys', this.toysG);
    this.root.add(this.toysG);

    // Hound Legends' signpost: a post with two arrow planks, LEGENDS on the top
    // one pointing left, out past the fence (Steve: "LEGENDS should be pointing
    // towards outsides the yard"), moss on top and a few stones at its foot.
    this.legendsGlow = glowMat();
    {
      const plankWood = std('#8a5a33', 0.95);
      plankWood.map = tintTex(woodTint().map, 1, 0.5);
      const postWood = std('#5e3b20', 1);
      postWood.map = tintTex(barkTint().map, 1, 0.6);
      const moss = std('#5f8a45', 1);
      const moss2 = std('#79a85a', 1);
      const plank = (len: number, h: number) => {
        const sh = new THREE.Shape();
        sh.moveTo(0, -h / 2);
        sh.lineTo(len - h * 0.6, -h / 2);
        sh.lineTo(len, 0);
        sh.lineTo(len - h * 0.6, h / 2);
        sh.lineTo(0, h / 2);
        sh.lineTo(0, -h / 2);
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
        g.translate(0, 0, -0.08);
        return new THREE.Mesh(g, plankWood);
      };
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 4.6, 8), postWood);
      post.position.y = 2.3;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.3, 8), postWood);
      cap.position.y = 4.75;
      const top = plank(3.4, 0.95);
      top.rotation.y = Math.PI;
      top.position.set(1.3, 3.75, 0.3);
      const px = drawSign('LEGENDS', '#8a5a33', '#f4e6cc', true);
      const word = new THREE.Mesh(
        new THREE.PlaneGeometry(0.62 * (px.w / px.h), 0.62),
        new THREE.MeshBasicMaterial({ map: ledTexture(px), toneMapped: false }),
      );
      word.position.set(-0.15, 3.75, 0.47);
      const low = plank(2.4, 0.75);
      low.position.set(-1.0, 2.75, 0.3);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), moss2);
      leaf.scale.set(1.3, 0.8, 0.3);
      leaf.position.set(-0.05, 2.75, 0.44);
      this.legendsG.add(disc(this.legendsGlow, 1.8, 1.4), post, cap, top, word, low, leaf);
      const tufts: [number, number, number, number, THREE.Material][] = [
        [-0.05, 4.3, 0.12, 0.3, moss], [0.18, 4.22, 0.05, 0.22, moss2], [1.0, 4.2, 0.35, 0.22, moss],
        [0.15, 0.25, 0.15, 0.35, moss], [-0.25, 0.2, 0.05, 0.3, moss2],
      ];
      for (const [x, y, z, r, m] of tufts) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m);
        b.position.set(x, y, z);
        b.scale.y = 0.7;
        this.legendsG.add(b);
      }
      const stone = std('#9a958a', 1);
      for (const [x, z, r] of [[0.6, 0.3, 0.22], [-0.55, 0.4, 0.18], [0.2, -0.5, 0.2]]) {
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), stone);
        st.position.set(x, r * 0.5, z);
        this.legendsG.add(st);
      }
      for (const o of [post, cap, top, low]) o.castShadow = true;
    }
    this.legendsG.position.set(...LEGENDS_AT);
    this.legendsG.rotation.y = -0.15;
    this.legendsG.scale.setScalar(1.3);
    this.legendsG.userData.key = 'legends';
    this.legendsG.visible = false;
    this.things.set('legends', this.legendsG);
    this.root.add(this.legendsG);

    // The Daily Sniff: a rolled newspaper with a red band, its masthead
    // showing, lying on the grass with a soft glow until it's read.
    this.paperGlow = glowMat();
    this.paperGlow.uniforms.c.value.set('#fff1c2');
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.7, 18), std('#f2ecdc', 0.95));
    roll.rotation.z = Math.PI / 2;
    roll.position.y = 0.34;
    const print = std('#6f6a60', 0.95);
    const lines = [-0.45, -0.15, 0.15, 0.45].map((x) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.345, 0.08, 18, 1, true, -0.9, 1.4), print);
      l.rotation.z = Math.PI / 2;
      l.position.set(x, 0.34, 0);
      return l;
    });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 18), std('#d1423a', 0.6));
    band.rotation.z = Math.PI / 2;
    band.position.set(0.62, 0.34, 0);
    const masthead = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.34, 18, 1, true, -0.9, 1.6), std('#161826', 0.9));
    masthead.rotation.z = Math.PI / 2;
    masthead.position.set(-0.72, 0.34, 0);
    roll.castShadow = true;
    this.paperG.add(disc(this.paperGlow, 1.9, 1.3), roll, band, masthead, ...lines);
    this.paperG.position.set(...PAPER_AT);
    this.paperG.rotation.y = -0.35;
    this.paperG.userData.key = 'paper';
    this.paperG.visible = false;
    this.things.set('paper', this.paperG);
    this.root.add(this.paperG);

    // The year's gift: a lavender giftBox with a gold ribbon and bow, its lid
    // a separate piece that lifts a touch while it glows.
    this.giftGlow = glowMat();
    this.giftGlow.uniforms.c.value.set('#ffd36b');
    const paper = std('#9a8ae0', 0.6);
    const ribbon = std('#e8b84a', 0.35);
    const giftBox = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.4), paper);
    giftBox.position.y = 0.55;
    const bandA = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.12, 0.24), ribbon);
    bandA.position.y = 0.55;
    const bandB = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.12, 1.42), ribbon);
    bandB.position.y = 0.55;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.26, 1.56), std('#8371d1', 0.6));
    const lidA = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.28, 0.24), ribbon);
    const lidB = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 1.58), ribbon);
    const loopGeo = new THREE.TorusGeometry(0.26, 0.08, 8, 16);
    const loopL = new THREE.Mesh(loopGeo, ribbon);
    loopL.position.set(-0.24, 0.32, 0);
    loopL.rotation.set(0, Math.PI / 2, 0.5);
    const loopR = new THREE.Mesh(loopGeo, ribbon);
    loopR.position.set(0.24, 0.32, 0);
    loopR.rotation.set(0, Math.PI / 2, -0.5);
    this.giftLid.add(lid, lidA, lidB, loopL, loopR);
    this.giftLid.position.y = 1.18;
    giftBox.castShadow = lid.castShadow = true;
    this.giftG.add(disc(this.giftGlow, 1.6, 1.6), giftBox, bandA, bandB, this.giftLid);
    this.giftG.position.set(...GIFT_AT);
    this.giftG.rotation.y = 0.4;
    // A little bigger than the stick and the pile: it is the way back to the recap.
    this.giftG.scale.setScalar(0.85);
    this.giftG.userData.key = 'gift';
    this.giftG.visible = false;
    this.things.set('gift', this.giftG);
    this.root.add(this.giftG);

    // The featured Global's spot on the driveway, with a purple glow under it
    // while it's new to you.
    this.globalGlow = glowMat();
    this.globalGlow.uniforms.c.value.set('#b49cff');
    this.globalG.add(disc(this.globalGlow, 2.3, 1.7));
    this.globalG.position.set(GLOBAL_X, 0.12, GLOBAL_Z);
    this.globalG.rotation.y = -0.35;
    this.globalG.scale.setScalar(1.05);
    this.globalG.userData.key = 'global';
    this.globalG.visible = false;
    this.things.set('global', this.globalG);
    this.root.add(this.globalG);

    // The night's pools of light, each shown with its thing.
    this.poolMat = glowMat();
    this.poolMat.uniforms.c.value.set('#ffc979');
    const pool = (of: THREE.Object3D, x: number, z: number, sx: number, sz: number) => {
      const m = disc(this.poolMat, sx, sz);
      m.position.set(x, 0.03, z);
      m.visible = false;
      this.pools.push({ m, of });
      this.root.add(m);
    };
    pool(this.stickG, STICK_AT[0], STICK_AT[2], 1.9, 1.3);
    pool(this.pileG, PILE_AT[0], PILE_AT[2], 1.6, 1.3);
    pool(this.toysG, TOYS_AT[0], TOYS_AT[2], 1.6, 1.3);
    pool(this.paperG, PAPER_AT[0], PAPER_AT[2], 1.8, 1.3);
    pool(this.legendsG, LEGENDS_AT[0], LEGENDS_AT[2], 2.2, 1.7);
    pool(this.giftG, GIFT_AT[0], GIFT_AT[2], 1.8, 1.6);
    pool(this.heart, HEART_AT[0], HEART_AT[2], 1.4, 1.1);
    pool(this.shoes, 7.6, 4.3, 1.7, 1.5);
    pool(this.globalG, GLOBAL_X, GLOBAL_Z, 3.0, 2.3);
  }

  private setGlobal(g: YardFacts['global']) {
    const key = g ? `${g.prop}:${g.prop === 'sign' ? g.name : ''}` : '';
    this.globalG.visible = !!g;
    if (key === this.globalKey) return;
    this.globalKey = key;
    if (this.globalProp) {
      this.globalG.remove(this.globalProp);
      disposeTree(this.globalProp);
      this.globalProp = null;
      this.globalSpin = null;
    }
    if (!g) return;
    const built = buildGlobalProp(g.prop, g.name);
    this.globalProp = built.g;
    this.globalSpin = built.spin;
    this.globalG.add(built.g);
  }

  // The Kennel's house in the doghouse's place, the name's sign on its front.
  private setHouse(id: string | null) {
    this.houseId = id;
    if (this.houseG) {
      this.dh.remove(this.houseG);
      disposeTree(this.houseG);
    }
    const h = buildHouse(id, this.woodMap);
    this.houseG = h.g;
    this.dh.add(h.g);
    this.sign.position.set(0, h.sign.y, h.sign.z);
    this.signMax = h.sign.max;
    // Its bed for the night and the doorstep, in the yard's space.
    this.dh.updateMatrixWorld(true);
    const face = this.dh.rotation.y;
    const toYard = (v: THREE.Vector3) => this.root.worldToLocal(this.dh.localToWorld(v));
    SPOTS.bed.p.copy(toYard(new THREE.Vector3(0, h.bed.y, h.bed.z)));
    SPOTS.bed.face = face;
    SPOTS.doorstep.p.copy(toYard(new THREE.Vector3(0, 0, h.bed.step)));
    SPOTS.doorstep.p.y = 0;
    SPOTS.doorstep.face = face + Math.PI;
    if (this.life && this.facts?.time === 'night' && !this.facts.life?.on) this.life.toBed();
  }

  // What the yard shows. Cheap to call often: textures change only when
  // their words do.
  setFacts(f: YardFacts) {
    this.facts = f;
    const b = f.board;
    const big = b ? b.placeOf : '--';
    const small = b?.line ?? '';
    const boardKey = `${big}|${small}`;
    if (boardKey !== this.boardKey) {
      this.boardKey = boardKey;
      this.board.material.map?.dispose();
      this.board.material.map = ledTexture(drawScore(big, small, '#0d0f14', '#ffd45e', '#ffb648'));
      this.board.material.needsUpdate = true;
    }
    this.pennant.visible = !!f.pennant;
    if (f.pennant) this.pennant.material.color.set(f.pennant);
    if ((f.house ?? null) !== this.houseId) {
      this.setHouse(f.house ?? null);
      this.signKey = '';
    }
    const gk = gardenKey(f.garden);
    if (gk !== this.gardenKey) {
      this.gardenKey = gk;
      if (this.gardenG) {
        this.root.remove(this.gardenG);
        disposeTree(this.gardenG);
        this.gardenG = null;
      }
      if (f.garden && f.garden.some(Boolean)) {
        // Along the fence, right of the Move board; a tap is your hound's.
        this.gardenG = buildGarden(f.garden);
        this.gardenG.position.set(3.4, 0, -13);
        this.gardenG.scale.setScalar(1.35);
        this.gardenG.userData.key = 'hound';
        this.root.add(this.gardenG);
      }
    }
    const signKey = f.name.toUpperCase().slice(0, 12);
    if (signKey !== this.signKey) {
      this.signKey = signKey;
      this.sign.material.map?.dispose();
      const px = drawSign(signKey, '#3b2a1c', '#f4e6cc', true);
      this.sign.material.map = ledTexture(px);
      this.sign.material.needsUpdate = true;
      // As tall as fits over the door (1.05), as wide as the name needs, at
      // most the house's front.
      const sw = Math.min(this.signMax, (1.05 * px.w) / px.h);
      this.sign.scale.set(sw, (sw * px.h) / px.w, 1);
    }
    const hk = JSON.stringify(f.look) + outfitKey(f.outfit);
    if (hk !== this.houndKey) {
      this.houndKey = hk;
      if (this.hound) {
        this.root.remove(this.hound.g);
        disposeTree(this.hound.g);
      }
      this.hound = makeHound3D(f.look);
      dressHound(this.hound, f.outfit);
      this.hound.rig.userData.baseY = this.hound.rig.position.y;
      this.hound.g.scale.setScalar(2);
      this.hound.g.position.set(-2.5, 0, 5);
      this.hound.g.rotation.y = 0.55;
      this.hound.g.userData.key = 'hound';
      this.root.add(this.hound.g);
      this.life = new HoundLife(this.hound, SPOTS);
    }
    this.tub.visible = !!f.life?.muddy;
    const lifeOn = !!f.life?.on;
    if (this.life && f.life) this.life.set({ ...f.life, on: lifeOn, night: f.time === 'night', stick: !!f.stick, pile: !!f.pile });
    this.pileG.visible = !!f.pile;
    this.toysG.visible = !!f.toys;
    this.giftG.visible = !!f.gift;
    this.paperG.visible = !!f.paper;
    this.legendsG.visible = !!f.legends;
    this.setGlobal(f.global ?? null);
    if (this.hound && !lifeOn) {
      // Still (less motion): at its spot, or in bed at night.
      this.hound.g.visible = true;
      if (f.time === 'night' && this.life) this.life.toBed();
      else {
        this.hound.g.position.copy(HOME);
        this.hound.g.rotation.y = 0.55;
      }
    }
    this.friend.g.visible = f.pair;
    this.shoes.visible = f.train;
    this.flagG.visible = !!f.team;
    if (f.team) this.flag.material.color.set(f.team);
    this.heart.visible = f.heart != null;
    this.heartMat.uniforms.fill.value = Math.max(0, Math.min(1, f.heart ?? 0));
    const wf = f.water == null ? 0 : Math.max(0, Math.min(1, f.water));
    this.waterTo = wf;
    if (this.waterLevel < 0) this.setWater(wf);
    this.light(f.time);
  }

  private light(time: YardTime) {
    const L = LIGHT[time];
    this.sky = L.sky;
    this.skyMat.uniforms.top.value.set(L.skyTop);
    this.skyMat.uniforms.bottom.value.set(L.sky);
    this.hemi.color.set(L.hemiSky);
    this.hemi.groundColor.set(L.hemiGround);
    this.hemi.intensity = L.hemi;
    this.sun.color.set(L.sun);
    this.sun.intensity = L.sunI;
    this.sun.position.set(...L.sunAt);
    this.grassMat.color.set(L.grass);
    this.stripeMat.color.set(L.stripe);
    this.leafMat.color.set(L.leaves);
    const night = time === 'night';
    this.windowMat.color.set(night || time === 'evening' ? '#ffd98a' : '#9cc3dd');
    this.windowMat.emissive.set(night ? '#ffb84a' : time === 'evening' ? '#5a3a10' : '#000000');
    this.lamp.intensity = night ? 4 : 0;
    this.torch.intensity = night ? TORCH : 0;
    this.poolMat.uniforms.a.value = night ? POOL : 0;
    this.heartMat.uniforms.light.value = night ? 0.95 : 1;
    if (this.hound && !this.facts?.life?.on) {
      // Still at night (less motion): asleep in the doghouse, its chin down.
      const h = this.hound;
      h.rig.position.y = night ? -0.58 : (h.rig.userData.baseY ?? 0);
      h.rig.rotation.x = 0;
      h.head.position.y = night ? 1.17 : 1.72;
      h.head.rotation.x = night ? 0.42 : 0;
      h.legs.forEach((l) => (l.rotation.x = night ? -1.35 : 0));
    }
  }

  private setWater(wf: number) {
    this.waterLevel = wf;
    this.water.visible = wf > 0.01;
    // The bowl widens upward: the water's surface grows as it rises.
    this.water.position.y = 0.06 + wf * 0.5;
    this.water.scale.setScalar(0.87 + wf * 0.26);
  }

  // A tap on the bowl: a drop falls in, and the water rises to the new level
  // as it lands (setFacts brings the level).
  pour() {
    // Steve, Dec 2026: "after we push add, can we zoom in to the water going
    // into the bowl".
    this.focus('water');
    this.pourWait = 0.75;
    this.pourHold = -1;
  }

  // Busy with a pour: the screen hides the labels until it's back.
  pouring() {
    return this.pourWait >= 0 || this.dropT >= 0 || this.pourHold >= 0;
  }

  // Where the things labels mustn't cover are on the picture: the
  // scoreboard, your hound, the bowl, the shoes, the hoop and the friend.
  keepOut(): { left: number; top: number; w: number; h: number }[] {
    const cam = this.camera;
    if (!cam || !this.w || !this.h) return [];
    const objs: THREE.Object3D[] = [this.boardBox, this.bowlG, this.sign];
    if (this.tub.visible) objs.push(this.tub);
    if (this.shoes.visible) objs.push(this.shoes);
    if (this.friend.g.visible) objs.push(this.friend.g);
    if (this.heart.visible) objs.push(this.heart);
    if (this.stickG.visible) objs.push(this.stickG);
    if (this.pileG.visible) objs.push(this.pileG);
    if (this.toysG.visible) objs.push(this.toysG);
    if (this.giftG.visible) objs.push(this.giftG);
    if (this.paperG.visible) objs.push(this.paperG);
    if (this.legendsG.visible) objs.push(this.legendsG);
    if (this.globalProp && this.globalG.visible) objs.push(this.globalProp);
    const out: { left: number; top: number; w: number; h: number }[] = [];
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    // The hound by its spot, wherever it's wandered: the labels stay put.
    const at = this.houndSpot();
    const homeBox = new THREE.Box3(new THREE.Vector3(at.x - 1.6, 0, at.z - 1.6), new THREE.Vector3(at.x + 1.6, 4, at.z + 1.6));
    for (const o of [...objs, null]) {
      if (o) box.setFromObject(o);
      else box.copy(homeBox);
      // The putting green is the turf: a label may cross its thin flagstick.
      if (o && o === this.globalProp && this.facts?.global?.prop === 'green') box.max.y = Math.min(box.max.y, 0.6);
      if (box.isEmpty()) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
        const sx = ((v.x + 1) / 2) * this.w;
        const sy = ((1 - v.y) / 2) * this.h;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      out.push({ left: x0, top: y0, w: x1 - x0, h: y1 - y0 });
    }
    return out;
  }

  // Which thing is under (x, y) on the picture, if any.
  pick(x: number, y: number): YardKey | null {
    const cam = this.camera;
    if (!cam || !this.w || !this.h || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    this.raycaster.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), cam);
    const objs = [...this.things.values(), this.tub, ...(this.hound ? [this.hound.g] : [])].filter((o) => o.visible);
    const hits = this.raycaster.intersectObjects(objs, true);
    for (const hit of hits) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.key) o = o.parent;
      if (o) return o.userData.key as YardKey;
    }
    // Above the trees is the sky: Your day.
    return y < this.h * 0.18 ? 'day' : null;
  }

  // Where each thing's label goes on the picture (null: hidden or off it).
  screenOf(key: LabelKey): { x: number; y: number } | null {
    const cam = this.camera;
    if (!cam || !this.w || !this.h) return null;
    const t = this.things.get(key);
    if (!t || !t.visible) return null;
    let p = key === 'hound' ? new THREE.Vector3(0, ANCHOR.hound.y, 0).add(this.houndSpot()) : ANCHOR[key].clone();
    // The featured Global's prop is a flat green or a tall sign: its label
    // points at the top of the one that's there.
    if (key === 'global' && this.globalProp) {
      const b = new THREE.Box3().setFromObject(this.globalProp);
      if (!b.isEmpty()) p = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y + 0.3, (b.min.z + b.max.z) / 2);
    }
    const v = p.project(cam);
    if (v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1) return null;
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h };
  }

  // The front foot of a thing on the picture: a label that can't go over it
  // may go under it, still pointing at it.
  footOf(key: LabelKey): { x: number; y: number } | null {
    const cam = this.camera;
    if (!cam || !this.w || !this.h) return null;
    const t = key === 'global' ? this.globalProp : this.things.get(key);
    if (!t || !this.things.get(key)?.visible) return null;
    // The hoop hangs on the house: its foot is under the net, not the pole's.
    // The hound's is at its feet where it rests (its thing is the doghouse too).
    if (key === 'games' || key === 'hound') {
      const g = (key === 'games' ? new THREE.Vector3(ANCHOR.games.x, 10.2, ANCHOR.games.z) : this.houndSpot().clone().add(new THREE.Vector3(0, 0, 0.8))).project(cam);
      return { x: ((g.x + 1) / 2) * this.w, y: ((1 - g.y) / 2) * this.h };
    }
    const b = new THREE.Box3().setFromObject(t);
    if (b.isEmpty()) return null;
    const v = new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, b.max.z).project(cam);
    if (v.z > 1) return null;
    return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h };
  }

  // Where the hound rests now (its spot while it's away with you).
  private houndSpot(): THREE.Vector3 {
    const h = this.hound;
    if (!h || !this.life || !this.facts?.life?.on || this.life.away) this.houndAt.copy(HOME);
    else if (this.life.settled()) this.houndAt.set(h.g.position.x, 0, h.g.position.z);
    return this.houndAt;
  }

  // Move the camera to a thing, or back (null).
  focus(key: YardKey | null) {
    // Asleep in the doghouse at night: the camera goes to its door.
    const target = key === 'hound' && this.life?.sleeping() ? HOUND_ASLEEP : key ? FOCUS[key] : REST;
    // The hound comes back to its spot to be looked at.
    if (key === 'hound') this.life?.summon();
    this.from = { pos: this.camPos.clone(), look: this.camLook.clone() };
    this.to = { pos: target.pos.clone(), look: target.look.clone() };
    this.moveT = 0;
  }

  moving() {
    return this.moveT < 1;
  }

  step(dt: number, camera: THREE.PerspectiveCamera, w: number, h: number) {
    // A new camera comes with every new canvas (the canvas goes while Today is
    // away, the world stays), set to the Canvas's fov 44: give it the view again
    // even though the size is the same (Steve, Dec 2026: after coming back the
    // yard was zoomed in half again, the stick off screen, the bone pile under
    // the eye button).
    const fresh = camera !== this.camera;
    this.camera = camera;
    this.t += dt;
    if (w > 0 && h > 0 && (fresh || w !== this.w || h !== this.h)) {
      this.w = w;
      this.h = h;
      camera.aspect = w / h;
      // A narrow picture sees less across: widen the view to keep the
      // house's hoop and the gate in. Taller than square, it keeps the same
      // view across (the 1:1.12 card's), and the extra height shows more sky
      // under the glass bar and more lawn (Steve, Dec 2026: the yard grew to
      // fill the screen).
      const a = w / h;
      camera.fov = a >= 1 ? 44 : (2 * Math.atan(Math.tan(HALF_ACROSS) / a) * 180) / Math.PI;
      camera.updateProjectionMatrix();
    }
    if (this.moveT < 1) {
      this.moveT = Math.min(1, this.moveT + dt / 0.75);
      const k = this.moveT;
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.camPos.lerpVectors(this.from.pos, this.to.pos, e);
      this.camLook.lerpVectors(this.from.look, this.to.look, e);
    }
    camera.position.copy(this.camPos);
    camera.lookAt(this.camLook);
    const f = this.facts;
    if (this.hound && f) {
      if (this.life && f.life?.on) this.life.step(dt);
      else if (f.time !== 'night') animateHound(this.hound, this.t, 0);
    }
    // What the hound noses: the ball rolls a little toward the hoop, the bowl rocks.
    const nudge = this.life?.ballNudge ?? 0;
    this.ball.position.x = this.ballX + nudge;
    this.ball.rotation.z = -nudge / 0.45;
    this.bowlG.rotation.z = Math.sin(this.t * 18) * (this.life?.bowlNudge ?? 0) * 0.4;
    if (this.friend.g.visible) animateHound(this.friend, this.t + 1.3, 0);
    if (this.flagG.visible) {
      const pos = this.flag.geometry.attributes.position as THREE.BufferAttribute;
      const b = this.flagBase;
      for (let i = 0; i < pos.count; i++) {
        const x = b[i * 3];
        // Fixed at the pole, waving more toward the free end.
        pos.setZ(i, Math.sin(x * 1.6 - this.t * 4) * 0.22 * (x / 4.2));
      }
      pos.needsUpdate = true;
      this.flag.geometry.computeVertexNormals();
    }
    if (this.pourWait >= 0) {
      this.pourWait -= dt;
      if (this.pourWait < 0) {
        this.dropT = 0;
        this.drop.visible = true;
      }
    }
    // The drop falls from over the bowl; the water rises as it lands.
    if (this.dropT >= 0) {
      this.dropT += dt;
      const y = 4.2 - 9.8 * 1.2 * this.dropT * this.dropT;
      const surface = 0.06 + this.waterLevel * 0.5;
      this.drop.position.set(0, Math.max(surface, y), 0);
      if (y <= surface) {
        this.drop.visible = false;
        this.dropT = -1;
        this.pourHold = 1.6;
      }
    }
    if (this.pourHold >= 0) {
      this.pourHold -= dt;
      if (this.pourHold < 0) this.focus(null);
    }
    if (this.dropT < 0 && Math.abs(this.waterLevel - this.waterTo) > 0.001) {
      const d = this.waterTo - this.waterLevel;
      this.setWater(this.waterLevel + Math.sign(d) * Math.min(Math.abs(d), dt * 0.5));
    }
    // The stick lies on the lawn unless it's in the hound's mouth; each glows
    // softly while its game's Bones wait today.
    this.stickG.visible = !!f?.stick && !(this.life?.hasYardStick && f.life?.on);
    const soft = 0.55 + Math.sin(this.t * 2.2) * 0.2;
    this.stickGlow.uniforms.a.value = f?.stick?.glow ? soft : 0;
    this.pileGlow.uniforms.a.value = f?.pile?.glow ? soft : 0;
    this.toysGlow.uniforms.a.value = f?.toys?.glow ? soft : 0;
    this.giftGlow.uniforms.a.value = f?.gift?.glow ? soft : 0;
    this.paperGlow.uniforms.a.value = f?.paper?.glow ? soft : 0;
    this.legendsGlow.uniforms.a.value = f?.legends?.glow ? soft * 0.7 : 0;
    this.giftLid.position.y = 1.18 + (f?.gift?.glow ? Math.max(0, Math.sin(this.t * 2.2)) * 0.08 : 0);
    this.globalGlow.uniforms.a.value = f?.global?.glow ? 0.5 + Math.sin(this.t * 2.6) * 0.25 : 0;
    for (const p of this.pools) p.m.visible = p.of.visible && f?.time === 'night';
    // The globe turns slowly; the putting green's flag stirs.
    if (this.globalSpin && f?.global?.prop === 'globe') this.globalSpin.rotation.y += dt * 0.35;
    else if (this.globalSpin) this.globalSpin.rotation.y = Math.sin(this.t * 1.7) * 0.25;
    // Nosed by the hound, the pile tumbles flat (the top bones first).
    const fallTo = (this.life?.knocks ?? 0) > 0 ? 1 : 0;
    if (this.pileFall !== fallTo) {
      this.pileFall = fallTo ? Math.min(1, this.pileFall + dt / 1.1) : 0;
      for (const b of this.bones) {
        const k0 = Math.max(0, Math.min(1, (this.pileFall * 1.5 - b.d) / 0.55));
        const k = k0 * k0 * (3 - 2 * k0);
        b.m.position.lerpVectors(b.up, b.flat, k);
        b.m.position.y += Math.sin(k * Math.PI) * 0.35;
        b.m.rotation.set(0, b.upR + (b.flatR - b.upR) * k, Math.sin(k * Math.PI) * 1.1 * b.tip);
      }
    }
    // The ball glows while turns wait.
    const glow = f && f.turns > 0 ? 0.35 + Math.sin(this.t * 3) * 0.25 : 0;
    this.ballMat.emissive.setRGB(glow, glow * 0.45, 0);
    this.pennant.rotation.y = Math.sin(this.t * 2.2) * 0.25;
  }

  dispose() {
    disposeTree(this.root);
  }
}

// One running sneaker, its length along x (toe at +x), about 1.3 long, laid
// on the driveway at (x, z) and turned r. The upper is a dome shaped like a
// shoe (low and narrow at the toe, high at the heel), on an oval white
// midsole and a dark tread, with the ankle's opening and laces on top. The
// pair shares its shapes and materials (made once a world; disposeTree frees
// them with the yard).
const SHOE_L = 0.64;
const shoeH = (u: number) => (u > 0 ? 0.36 - 0.2 * u * u : 0.36 + 0.06 * Math.min(1, -u * 1.6));
const shoeW = (u: number) => 0.22 * (1 - 0.18 * u - 0.12 * u * u);
// The heel half stands up rather than rounding off, like a shoe's back.
const shoeFull = (u: number) => (u < 0 ? 1 / Math.sqrt(Math.max(0.2, 1 - u * u)) : 1);
const shoeTop = (u: number) => 0.13 + shoeH(u) * Math.sqrt(Math.max(0, 1 - u * u)) * shoeFull(u);
type SneakerParts = ReturnType<typeof sneakerParts>;
function sneakerParts() {
  const upper = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = upper.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i);
    pos.setXYZ(i, u * SHOE_L, 0.13 + pos.getY(i) * shoeH(u) * shoeFull(u), pos.getZ(i) * shoeW(u));
  }
  upper.computeVertexNormals();
  const oval = (h: number, sx: number, sz: number) => {
    const g = new THREE.CylinderGeometry(1, 1, h, 40);
    g.scale(sx, 1, sz);
    return g;
  };
  return {
    upper,
    mid: oval(0.1, SHOE_L + 0.05, 0.25),
    tread: oval(0.05, SHOE_L + 0.04, 0.24),
    collar: oval(0.03, 0.17, 0.12),
    mats: {
      upper: std('#e8643a', 0.55),
      mid: std('#f6f6f2', 0.5),
      tread: std('#2b2b30', 0.95),
      collar: std('#1d1d22', 1),
      lace: std('#ffffff', 0.6),
    },
  };
}
function sneaker(P: SneakerParts, x: number, z: number, r: number): THREE.Group {
  const g = new THREE.Group();
  const tread = new THREE.Mesh(P.tread, P.mats.tread);
  tread.position.y = 0.025;
  const mid = new THREE.Mesh(P.mid, P.mats.mid);
  mid.position.y = 0.09;
  mid.rotation.z = 0.04; // a touch thicker under the heel
  g.add(tread, mid, new THREE.Mesh(P.upper, P.mats.upper));
  // The opening at the ankle, near the heel's top.
  const uC = -0.55;
  const collar = new THREE.Mesh(P.collar, P.mats.collar);
  collar.position.set(uC * SHOE_L, shoeTop(uC) - 0.01, 0);
  collar.rotation.z = 0.1;
  g.add(collar);
  // Laces across the top, from the opening down toward the toe.
  for (let i = 0; i < 4; i++) {
    const u = -0.32 + i * 0.17;
    const top = shoeTop(u);
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, shoeW(u) * 1.1), P.mats.lace);
    lace.position.set(u * SHOE_L, top, 0);
    lace.rotation.z = -0.35;
    g.add(lace);
  }
  g.scale.setScalar(1.35);
  g.position.set(x, 0.12, z);
  g.rotation.y = r;
  return g;
}
