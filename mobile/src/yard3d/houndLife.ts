import * as THREE from 'three';
import type { Hound3D } from '../three/hound3d';

// The hound's life in the yard (Steve, Dec 2026: "make the yard feel alive,
// since no Hound/Dog ever sits/stands in one place ... having the dog,
// hound/nag the user is also a good thing ... showcase features on the kennel";
// option A: "the hound mirrors your day").
//
// The hound never stands still: it trots from spot to spot and does something
// at each (laps at the bowl, sniffs the garden, paws the ball, flops in the
// doghouse door, scratches, sits and watches you), picked at random so no two
// opens look the same. On top of that, moments from your day: a hello on the
// first open of the morning, away out the gate while you record a walk and back
// with a stick, muddy by the tub after a long walk, zoomies when the day's goals
// are done, the ball nosed toward the hoop while turns wait. The nags are body
// language only (Steve's pick of option A; no buzz, no banner): the leash at
// the gate when the afternoon's steps are behind, nosing the bowl when water
// is, sitting with its head on one side when it's hungry.
//
// Plain three.js on the yard's hound (makeHound3D's rig), stepped by the
// world each frame. Everything here is only the picture.

export type LifeNag = 'leash' | 'water' | 'hungry' | null;

export interface LifeFacts {
  // Off: the phone asks for less motion, or it's night (asleep).
  on: boolean;
  // A walk is being recorded: away with you.
  out: boolean;
  // Home from a long walk muddy (the Kennel's bath day, 0169): by the tub.
  muddy: boolean;
  nag: LifeNag;
  turns: boolean;
  garden: boolean;
  evening: boolean;
  // Night (8 PM to 6 AM): asleep inside the doghouse, its head out of the
  // door, unless a workout just came in (awakeUntil).
  night: boolean;
  // Bump to play a moment once.
  hello: number;
  zoomies: number;
  // A workout done or synced at night: bumped to come out (a stretch, a wag),
  // and out moving round the yard until awakeUntil (ms since 1970), 30
  // minutes after Hound saw it (Steve, Dec 2026: "If I do a workout at 10pm,
  // I would want my hound to come out and move around some").
  wake: number;
  awakeUntil?: number;
  // The stick (Fetch Trail) and the bone pile (Bone Pile) are in the yard:
  // the hound plays with the stick, and noses the pile flat.
  stick?: boolean;
  pile?: boolean;
}

export interface Spot {
  p: THREE.Vector3;
  // Which way the hound faces there (radians about y; 0 is toward +z).
  face: number;
}

export interface LifeSpots {
  home: Spot;
  bowl: Spot;
  garden: Spot;
  ball: Spot;
  door: Spot;
  // Inside the doghouse for the night, and the doorstep it goes in from
  // (the world sets them from the Kennel house it has).
  bed: Spot;
  doorstep: Spot;
  gate: Spot;
  out: THREE.Vector3;
  tub: Spot;
  front: THREE.Vector3;
  // Where it stands to take up the stick, and to nose the bone pile.
  stick?: Spot;
  pile?: Spot;
  // The lawn the hound may wander: x and z bounds.
  lawn: { x0: number; x1: number; z0: number; z1: number };
  cam: THREE.Vector3;
}

// A pose: the rig's height, pitch and roll; each leg's swing (front left,
// front right, back left, back right); the head's turn (x down, y round, z
// tilt) and drop; how hard the tail wags.
interface Pose {
  y: number;
  pitch: number;
  roll: number;
  legs: [number, number, number, number];
  hx: number;
  hy: number;
  hz: number;
  hdy: number;
  wag: number;
}

const P = (p: Partial<Pose>): Pose => ({ y: 0, pitch: 0, roll: 0, legs: [0, 0, 0, 0], hx: 0, hy: 0, hz: 0, hdy: 0, wag: 0.45, ...p });

const POSES = {
  stand: P({}),
  // Asleep: lying, the chin down on its paws.
  sleep: P({ y: -0.58, legs: [-1.4, -1.4, -1.35, -1.35], hx: 0.42, hdy: -0.55, wag: 0 }),
  // Peeking out: still lying, the head up to look at you.
  peek: P({ y: -0.55, legs: [-1.35, -1.35, -1.35, -1.35], hx: -0.1, hdy: -0.25, wag: 0.3 }),
  sit: P({ y: -0.32, pitch: -0.5, legs: [0.5, 0.5, -1.15, -1.15], hx: 0.35, wag: 0.25 }),
  lie: P({ y: -0.55, legs: [-1.35, -1.35, -1.35, -1.35], hdy: -0.42, wag: 0.12 }),
  flop: P({ y: -0.58, legs: [-1.4, -1.4, -1.35, -1.35], hx: 0.35, hdy: -0.6, wag: 0.05 }),
  sniff: P({ y: -0.05, pitch: 0.22, legs: [-0.22, -0.22, 0.05, 0.05], hx: 0.7, hdy: -0.12, wag: 0.5 }),
  drink: P({ y: -0.1, pitch: 0.3, legs: [-0.3, -0.3, 0.1, 0.1], hx: 0.95, hdy: -0.2, wag: 0.3 }),
  bow: P({ y: -0.2, pitch: 0.38, legs: [-1.05, -1.05, -0.35, -0.35], hx: -0.35, wag: 0.9 }),
  beg: P({ y: -0.32, pitch: -0.5, legs: [0.5, 0.5, -1.15, -1.15], hx: 0.2, hz: 0.32, wag: 0.15 }),
} satisfies Record<string, Pose>;
type PoseName = keyof typeof POSES;

type Act =
  | 'watch' // sit and look at you
  | 'drink'
  | 'sniff'
  | 'paw' // the ball
  | 'nap'
  | 'sleep' // the night, inside the doghouse
  | 'peek' // at night, tapped: the head up out of the door, a yawn, back down
  | 'scratch'
  | 'stretch'
  | 'leash'
  | 'nudgeBowl'
  | 'beg'
  | 'wag' // the hello: sat in front of you, wagging hard
  | 'tub'
  | 'shake' // the stick in its mouth, shaken side to side
  | 'pounce'; // a play bow, then a hop onto the pile

const ACT_POSE: Record<Act, PoseName> = {
  watch: 'sit',
  drink: 'drink',
  sniff: 'sniff',
  paw: 'stand',
  nap: 'lie',
  sleep: 'sleep',
  peek: 'peek',
  scratch: 'sit',
  stretch: 'bow',
  leash: 'sit',
  nudgeBowl: 'sniff',
  beg: 'beg',
  wag: 'sit',
  tub: 'sit',
  shake: 'stand',
  pounce: 'bow',
};

type Task =
  | { kind: 'go'; to: THREE.Vector3; speed: number }
  | { kind: 'path'; pts: THREE.Vector3[]; speed: number }
  | { kind: 'do'; act: Act; secs: number; face: number | 'cam' }
  | { kind: 'hide' }
  | { kind: 'appear'; at: THREE.Vector3 }
  // carry: the yard's stick into its mouth; drop: out of it (the yard's stick
  // back at its spot); knock: the bone pile falls flat.
  | { kind: 'set'; what: 'carry' | 'drop' | 'knock' };

type Plan = 'watch' | 'drink' | 'garden' | 'ball' | 'nap' | 'scratch' | 'sniff' | 'stretch' | 'nag' | 'tub' | 'stick' | 'pile';

const v3 = (x: number, z: number) => new THREE.Vector3(x, 0, z);

export class HoundLife {
  private tasks: Task[] = [];
  private pose: Pose = P({});
  private t = 0;
  private taskT = 0;
  private moving = 0; // 0..1: how much of a trot the legs are in
  private last: Plan | null = null;
  private facts: LifeFacts | null = null;
  private wasOut = false;
  private hello = 0;
  private zoomies = 0;
  private wake = 0;
  // Props the hound carries or wears.
  private leash: THREE.Group;
  private stick: THREE.Mesh;
  private baseY: number;
  private headY: number;
  private headZ: number;
  // What it nudges.
  ballNudge = 0;
  bowlNudge = 0;
  // Gone out the gate with you.
  away = false;
  // The yard's stick is in its mouth (the world hides the one on the lawn).
  hasYardStick = false;
  // Bumped each time it noses the bone pile flat; flat for the rest of the
  // visit, so it's done once.
  knocks = 0;
  private carrying = false;

  constructor(
    private h: Hound3D,
    private spots: LifeSpots,
  ) {
    this.baseY = (h.rig.userData.baseY as number | undefined) ?? h.rig.position.y;
    this.headY = h.head.position.y;
    this.headZ = h.head.position.z;
    // The leash: a red loop in its mouth, the rest trailing to the ground.
    this.leash = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: '#d8343a', roughness: 0.6 });
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 14), red);
    loop.position.set(0, -0.12, 0.42);
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), red);
    strap.position.set(0.12, -0.75, 0.38);
    strap.rotation.z = 0.2;
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.06), new THREE.MeshStandardMaterial({ color: '#c0c6cc', metalness: 0.6, roughness: 0.3 }));
    clip.position.set(0.27, -1.48, 0.38);
    this.leash.add(loop, strap, clip);
    this.leash.visible = false;
    h.head.add(this.leash);
    // A stick, brought home from the walk.
    this.stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 6), new THREE.MeshStandardMaterial({ color: '#7a5532', roughness: 1 }));
    this.stick.rotation.z = Math.PI / 2;
    this.stick.position.set(0, -0.14, 0.46);
    this.stick.visible = false;
    h.head.add(this.stick);
    // Mud: dark splashes on the legs and belly.
    const mudMat = new THREE.MeshStandardMaterial({ color: '#4a3521', roughness: 1 });
    for (const leg of h.legs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), mudMat);
      m.scale.set(1.05, 2.4, 1.05);
      m.position.y = -0.62;
      m.userData.mud = true;
      leg.add(m);
    }
    for (const [x, y, z, s] of [
      [0, 0.72, 0.1, 0.32],
      [0.22, 0.9, -0.3, 0.14],
      [-0.24, 0.85, 0.3, 0.12],
    ] as const) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mudMat);
      m.scale.set(s * 1.4, s * 0.5, s * 1.8);
      m.position.set(x, y, z);
      m.userData.mud = true;
      h.rig.add(m);
    }
    this.setMud(false);
  }

  private setMud(on: boolean) {
    this.h.g.traverse((o) => {
      if (o.userData.mud) o.visible = on;
    });
  }

  set(f: LifeFacts) {
    const prev = this.facts;
    this.facts = f;
    this.setMud(f.muddy);
    if (!f.on) {
      this.tasks = [];
      this.carrying = this.hasYardStick = false;
      this.stick.visible = false;
      return;
    }
    // Out with you: off through the gate. Back: in through it with a stick.
    if (f.out && !this.wasOut) {
      this.tasks = [...this.outOfBed(), { kind: 'go', to: this.spots.gate.p.clone(), speed: 6 }, { kind: 'go', to: this.spots.out.clone(), speed: 6 }, { kind: 'hide' }];
    } else if (!f.out && this.wasOut) {
      this.carrying = true;
      this.tasks = [
        { kind: 'appear', at: this.spots.out.clone() },
        { kind: 'go', to: this.spots.gate.p.clone(), speed: 9 },
        { kind: 'go', to: this.spots.front.clone(), speed: 9 },
        { kind: 'do', act: 'wag', secs: 3.5, face: 'cam' },
        { kind: 'set', what: 'drop' },
      ];
    }
    this.wasOut = f.out;
    if (f.out) return;
    if (f.hello > this.hello && prev) this.playHello();
    if (f.zoomies > this.zoomies && prev) this.playZoomies();
    // Night: asleep inside. A workout that comes in brings it out for a while.
    if (f.night && f.wake > this.wake && prev) {
      this.tasks = [
        ...this.outOfBed(),
        { kind: 'do', act: 'stretch', secs: 1.8, face: 'cam' },
        { kind: 'do', act: 'wag', secs: 2.2, face: 'cam' },
      ];
    } else if (this.asleep() && !prev) {
      // Opened at night: already in bed.
      this.toBed();
      this.tasks = [];
    } else if (f.night && !prev?.night) this.tasks = [];
    this.wake = f.wake;
    this.hello = f.hello;
    this.zoomies = f.zoomies;
    // Something new to say (muddy, a nag): show it now, not when the plan gets round to it.
    if (prev && !prev.out && !f.night && f.hello <= (prev.hello ?? 0) && f.zoomies <= (prev.zoomies ?? 0)) {
      if (f.muddy && !prev.muddy) this.tasks = this.planOf('tub');
      else if (f.nag && f.nag !== prev.nag) this.tasks = this.planOf('nag');
    }
  }

  // Back to its spot and look at you (a tap on the hound opens its card).
  summon() {
    if (!this.facts?.on || this.away) return;
    // Asleep: only a peek out of the door, then back to sleep.
    if (this.asleep()) {
      if (!this.inBed()) return;
      this.tasks = [{ kind: 'do', act: 'peek', secs: 4.5, face: this.spots.bed.face }];
      return;
    }
    this.tasks = [...this.outOfBed(), { kind: 'go', to: this.spots.home.p.clone(), speed: 8 }, { kind: 'do', act: 'watch', secs: 6, face: 'cam' }];
  }

  private playHello() {
    this.tasks = [
      { kind: 'go', to: this.spots.front.clone(), speed: 9 },
      { kind: 'do', act: 'wag', secs: 2.6, face: 'cam' },
      { kind: 'do', act: 'stretch', secs: 1.6, face: 'cam' },
    ];
  }

  private playZoomies() {
    const c = v3(-0.5, 6.5);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 16) * Math.PI * 2;
      pts.push(v3(c.x + Math.sin(a) * 6, c.z + Math.cos(a) * 3.6));
    }
    this.tasks = [{ kind: 'path', pts, speed: 13 }, { kind: 'do', act: 'stretch', secs: 1.4, face: 'cam' }, { kind: 'do', act: 'wag', secs: 2.5, face: 'cam' }];
  }

  // The world's spot for each plan, and what's done there.
  private plan(): Task[] {
    const f = this.facts!;
    if (this.asleep()) {
      const sleep: Task = { kind: 'do', act: 'sleep', secs: 1e6, face: this.spots.bed.face };
      if (this.inBed()) return [sleep];
      const step = this.spots.doorstep;
      return [
        { kind: 'go', to: step.p.clone(), speed: 3.4 },
        { kind: 'do', act: 'sniff', secs: 1.2, face: step.face },
        { kind: 'go', to: this.spots.bed.p.clone(), speed: 2.4 },
        sleep,
      ];
    }
    const S = this.spots;
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    const weights: [Plan, number][] = [
      ['watch', 2],
      ['drink', 1.4],
      ['garden', f.garden ? 1.5 : 0],
      ['ball', f.turns ? 3 : f.evening ? 1.6 : 1],
      ['nap', f.evening ? 2 : 1.1],
      ['scratch', 0.8],
      ['sniff', 1.6],
      ['stretch', 0.5],
      ['nag', f.nag && !f.night ? 3.2 : 0],
      ['tub', f.muddy ? 3 : 0],
      ['stick', f.stick && S.stick ? 1.6 : 0],
      ['pile', f.pile && S.pile && !this.knocks ? 1.4 : 0],
    ];
    const pool = weights.filter(([p, w]) => w > 0 && p !== this.last);
    let n = pool.reduce((s, [, w]) => s + w, 0) * Math.random();
    let pick: Plan = pool[0][0];
    for (const [p, w] of pool) {
      n -= w;
      if (n <= 0) {
        pick = p;
        break;
      }
    }
    this.last = pick;
    return [...this.outOfBed(), ...this.planOf(pick)];
  }

  // In bed for the night (a tap there peeks rather than comes over).
  sleeping() {
    return this.asleep() && this.inBed();
  }

  // Asleep for the night: night, and no workout keeping it up.
  private asleep() {
    const f = this.facts;
    return !!f?.night && Date.now() >= (f.awakeUntil ?? 0);
  }

  // In the doghouse (or near enough that it's there).
  private inBed() {
    const g = this.h.g.position;
    const b = this.spots.bed.p;
    return Math.hypot(g.x - b.x, g.z - b.z) < 0.6;
  }

  // Straight to bed (opened at night, or the phone asks for less motion).
  toBed() {
    const b = this.spots.bed;
    this.h.g.visible = true;
    this.h.g.position.copy(b.p);
    this.h.g.rotation.y = b.face;
    this.pose = { ...POSES.sleep, legs: [...POSES.sleep.legs] };
  }

  // Out of the door first, when it's inside: walks forward onto the doorstep.
  private outOfBed(): Task[] {
    return this.inBed() ? [{ kind: 'go', to: this.spots.doorstep.p.clone(), speed: 3 }] : [];
  }

  private planOf(pick: Plan): Task[] {
    const f = this.facts!;
    const S = this.spots;
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    this.last = pick;
    const go = (to: THREE.Vector3, speed = r(3.4, 4.6)): Task => ({ kind: 'go', to: to.clone(), speed });
    const at = (s: Spot, act: Act, secs: number, face: number | 'cam' = s.face): Task[] => [go(s.p), { kind: 'do', act, secs, face }];
    switch (pick) {
      case 'watch': {
        const p = this.lawnPoint(0.4);
        return [go(p), { kind: 'do', act: 'watch', secs: r(4, 7), face: 'cam' }];
      }
      case 'drink':
        return at(S.bowl, 'drink', r(2.5, 4));
      case 'garden':
        return [...at(S.garden, 'sniff', r(3, 4.5)), { kind: 'do', act: 'watch', secs: 1.6, face: 'cam' }];
      case 'ball':
        return at(S.ball, 'paw', f.turns ? 4.2 : r(2.5, 3.5));
      case 'nap':
        return at(S.door, 'nap', r(7, 11));
      case 'scratch': {
        const p = this.lawnPoint(0.7);
        return [go(p), { kind: 'do', act: 'scratch', secs: r(2, 3), face: Math.random() * 6.28 }];
      }
      case 'sniff': {
        const p = this.lawnPoint(1);
        return [go(p), { kind: 'do', act: 'sniff', secs: r(2.5, 4), face: Math.random() * 6.28 }];
      }
      case 'stretch':
        return [{ kind: 'do', act: 'stretch', secs: 1.8, face: 'cam' }, { kind: 'do', act: 'watch', secs: 2, face: 'cam' }];
      case 'tub':
        return at(S.tub, 'tub', r(5, 7), 'cam');
      case 'stick': {
        // Takes it up, prances a loop with it, shakes it, a play bow, and
        // puts it back where it lay (the stick stays where a tap finds it).
        const s = S.stick!;
        const loop: THREE.Vector3[] = [];
        const c = v3(s.p.x + 3.2, s.p.z - 2.6);
        for (let i = 0; i <= 12; i++) {
          const a = Math.PI + (i / 12) * Math.PI * 2;
          loop.push(v3(c.x + Math.cos(a) * 3.2, c.z + Math.sin(a) * 2.2));
        }
        return [
          go(s.p),
          { kind: 'do', act: 'sniff', secs: 0.9, face: s.face },
          { kind: 'set', what: 'carry' },
          { kind: 'path', pts: loop, speed: 7.5 },
          { kind: 'do', act: 'shake', secs: 1.8, face: 'cam' },
          { kind: 'do', act: 'pounce', secs: 1.1, face: 'cam' },
          go(s.p, 4.2),
          { kind: 'do', act: 'sniff', secs: 0.6, face: s.face },
          { kind: 'set', what: 'drop' },
          { kind: 'do', act: 'watch', secs: 2.2, face: 'cam' },
        ];
      }
      case 'pile': {
        // Sniffs the stack, a play bow, a hop, and down it goes.
        const s = S.pile!;
        return [
          go(s.p),
          { kind: 'do', act: 'sniff', secs: 1.6, face: s.face },
          { kind: 'do', act: 'pounce', secs: 0.9, face: s.face },
          { kind: 'set', what: 'knock' },
          { kind: 'do', act: 'wag', secs: 2.4, face: 'cam' },
          { kind: 'do', act: 'sniff', secs: 1.6, face: s.face },
        ];
      }
      case 'nag':
        if (f.nag === 'leash') return at(S.gate, 'leash', r(6, 8), 'cam');
        if (f.nag === 'water') return [...at(S.bowl, 'nudgeBowl', 2.6), { kind: 'do', act: 'beg', secs: r(3, 4), face: 'cam' }];
        return [go(S.front), { kind: 'do', act: 'beg', secs: r(5, 7), face: 'cam' }];
    }
  }

  // A spot on the lawn, nearer the front (k small) or anywhere (k 1).
  private lawnPoint(k: number) {
    const L = this.spots.lawn;
    const z = L.z1 - Math.random() * (L.z1 - L.z0) * k;
    return v3(L.x0 + Math.random() * (L.x1 - L.x0), z);
  }

  step(dt: number) {
    const f = this.facts;
    const h = this.h;
    this.t += dt;
    if (!f || !f.on) return;
    if (!this.tasks.length) {
      if (this.away) return;
      this.tasks = this.plan();
    }
    const task = this.tasks[0];
    let target: Pose = POSES.stand;
    let trot = 0;
    const g = h.g;
    const next = () => {
      this.tasks.shift();
      this.taskT = 0;
    };
    this.taskT += dt;
    if (task.kind === 'hide') {
      g.visible = false;
      this.away = true;
      this.carrying = false;
      next();
    } else if (task.kind === 'set') {
      if (task.what === 'carry') {
        this.carrying = true;
        this.hasYardStick = true;
      } else if (task.what === 'drop') {
        this.carrying = false;
        this.hasYardStick = false;
      } else this.knocks++;
      next();
    } else if (task.kind === 'appear') {
      g.visible = true;
      this.away = false;
      g.position.copy(task.at);
      next();
    } else if (task.kind === 'go' || task.kind === 'path') {
      const to = task.kind === 'go' ? task.to : task.pts[0];
      const d = new THREE.Vector3().subVectors(to, g.position);
      d.y = 0;
      const dist = d.length();
      const want = Math.atan2(d.x, d.z);
      const turn = angleTo(g.rotation.y, want);
      // Turn toward it first when it's well behind, then trot.
      g.rotation.y += turn * Math.min(1, dt * (task.kind === 'path' ? 12 : 7));
      const go = Math.abs(turn) < 1.2 || task.kind === 'path' ? 1 : 0.25;
      const step = task.speed * dt * go;
      if (dist <= step || dist < 0.05) {
        g.position.copy(to);
        if (task.kind === 'path') {
          task.pts.shift();
          if (!task.pts.length) next();
        } else next();
      } else {
        // Up or down into a raised doorway (the treehouse, the bungalow) as it goes.
        g.position.y += (to.y - g.position.y) * Math.min(1, step / dist);
        g.position.addScaledVector(d, step / dist);
      }
      trot = Math.min(1, task.speed / 8) * go;
    } else {
      const face = task.face === 'cam' ? Math.atan2(this.spots.cam.x - g.position.x, this.spots.cam.z - g.position.z) : task.face;
      g.rotation.y += angleTo(g.rotation.y, face) * Math.min(1, dt * 5);
      target = POSES[ACT_POSE[task.act]];
      if (this.taskT >= task.secs) next();
    }
    this.moving += ((trot > 0 ? 1 : 0) - this.moving) * Math.min(1, dt * 8);
    const k = Math.min(1, dt * 6);
    const p = this.pose;
    p.y += (target.y - p.y) * k;
    p.pitch += (target.pitch - p.pitch) * k;
    p.roll += (target.roll - p.roll) * k;
    p.hx += (target.hx - p.hx) * k;
    p.hy += (target.hy - p.hy) * k;
    p.hz += (target.hz - p.hz) * k;
    p.hdy += (target.hdy - p.hdy) * k;
    p.wag += (target.wag - p.wag) * k;
    for (let i = 0; i < 4; i++) p.legs[i] += (target.legs[i] - p.legs[i]) * k;

    // What each act adds on top of its pose.
    const act = task.kind === 'do' ? task.act : null;
    const secs = task.kind === 'do' ? task.secs : 0;
    const t = this.t;
    let hx = p.hx;
    let hy = p.hy;
    let hz = p.hz;
    let wagSpeed = 8;
    let wag = p.wag;
    const legs = [...p.legs];
    if (act === 'drink') hx += Math.max(0, Math.sin(t * 11)) * 0.12;
    if (act === 'sniff' || act === 'nudgeBowl') {
      hx += Math.sin(t * 7) * 0.08;
      hy = Math.sin(t * 1.3) * 0.35;
    }
    if (act === 'nudgeBowl') this.bowlNudge = Math.max(this.bowlNudge, Math.max(0, Math.sin(t * 4)) * 0.18);
    if (act === 'watch') {
      hy = Math.sin(t * 0.7) * 0.25;
      hz = Math.sin(t * 0.45) > 0.6 ? 0.25 : 0;
    }
    if (act === 'wag') {
      wag = 0.75;
      wagSpeed = 16;
      hz = Math.sin(t * 2.2) * 0.25;
    }
    if (act === 'beg' || act === 'leash' || act === 'tub') {
      hz = 0.3 * Math.sign(Math.sin(t * 0.6));
      if (act === 'leash') hy = Math.sin(t * 0.5) > 0.5 ? 0.9 : 0; // a look at the gate now and then
    }
    if (act === 'scratch') {
      legs[3] = -1.6 + Math.sin(t * 30) * 0.35;
      hz = 0.45;
      hx = 0.1;
    }
    if (act === 'paw') {
      const tap = Math.max(0, Math.sin(t * 5));
      legs[0] = -tap * 1.0;
      hx = 0.45;
      this.ballNudge = Math.max(this.ballNudge, tap * (this.facts?.turns ? 0.5 : 0.25));
    }
    if (act === 'nap') {
      wag = 0.05;
      hz = 0;
    }
    let breathe = 0;
    if (act === 'sleep') {
      wag = 0;
      hz = 0.12;
      // Slow breaths.
      breathe = Math.sin(t * 1.6) * 0.025;
    }
    if (act === 'peek') {
      const k = this.taskT;
      // Up and looking at you, a yawn (the head back), then down again.
      hy = Math.sin(k * 1.1) * 0.3;
      if (k > 1.6 && k < 2.6) hx -= Math.sin(((k - 1.6) / 1.0) * Math.PI) * 0.35;
      if (k > secs - 0.9) hx += ((k - (secs - 0.9)) / 0.9) * 0.5;
      wagSpeed = 6;
    }
    if (act === 'stretch') wagSpeed = 12;
    if (act === 'shake') {
      hy = Math.sin(t * 15) * 0.55;
      hx = 0.1;
      wag = 0.8;
      wagSpeed = 14;
    }
    if (act === 'pounce') {
      wag = 0.9;
      wagSpeed = 14;
      // Bouncing on its front paws.
      hx += -Math.abs(Math.sin(t * 6)) * 0.15;
    }
    this.leash.visible = act === 'leash';
    // Interrupted with the yard's stick in its mouth (a hello, a tap, a
    // walk): it's back on the lawn at once.
    if (this.hasYardStick && !this.tasks.some((x) => x.kind === 'set' && x.what === 'drop')) {
      this.hasYardStick = false;
      this.carrying = false;
    }
    this.stick.visible = this.carrying;

    // The rig: the pose, a bob while trotting.
    const bob = Math.abs(Math.sin(t * 14)) * 0.06 * this.moving + (act === 'pounce' ? Math.abs(Math.sin(t * 6)) * 0.12 : 0);
    h.rig.position.y = this.baseY + p.y * (1 - this.moving) + bob + breathe;
    h.rig.rotation.x = p.pitch * (1 - this.moving);
    h.rig.rotation.z = p.roll;
    h.legs.forEach((l, i) => {
      const ph = i === 0 || i === 3 ? 0 : Math.PI;
      const gait = Math.sin(t * 14 + ph) * 0.65;
      l.rotation.x = legs[i] * (1 - this.moving) + gait * this.moving;
    });
    h.head.rotation.set(hx * (1 - this.moving * 0.6), hy * (1 - this.moving), hz * (1 - this.moving));
    h.head.position.y = this.headY + p.hdy * (1 - this.moving);
    h.head.position.z = this.headZ;
    h.tail.rotation.z = Math.sin(t * wagSpeed) * wag;
    // The nudges ease off.
    this.ballNudge *= Math.exp(-dt * 2.5);
    this.bowlNudge *= Math.exp(-dt * 4);
  }

  // Resting somewhere (not trotting): the screen may show its label.
  settled() {
    return this.moving < 0.05 && !this.away;
  }
}

// The short way round from a to b.
function angleTo(a: number, b: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
