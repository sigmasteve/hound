// Hound Pinball's table and its rules (0353; Steve, Dec 2026: "a 3D
// interactive pinball game, where the first ball is free for everyone to
// use, then balls are added by move points"). One file, used twice:
//
//   the phone        src/pinball/ plays a ball live with it, 120 ticks a
//                    second, and draws the table from its state (the 3D
//                    world reads TABLE for where everything is).
//   the server       supabase/functions/pinball-check (this file's folder,
//                    so the function deploys as one folder) replays the inputs
//                    the phone sent (the flips, launches and nudges, by
//                    tick) with the same rules and keeps that score.
//
// So a ball must come out the same on every engine: only + - * / and
// Math.sqrt (correctly rounded everywhere), no Math.sin, Math.cos,
// Math.random or Math.hypot. sinT() below is a fixed series and rnd() a
// fixed generator; a change here is a change to every replay, so bump
// PB_VERSION with it (a ball keeps the version it was played with).
//
// The table is in inches, a real pinball's size: x across (0 the left
// wall, 20 the right, the shooter lane 18.6 to 20), y up the table (0 the
// drain, 42 the top). Gravity is the playfield's 6.5° slope.

// 2 (0354): the Hound stopper. 3: the kickbacks.
export const PB_VERSION = 3;
export const PB_HZ = 120;
export const PB_MAX_SECONDS = 300;
export const PB_MAX_TICKS = PB_HZ * PB_MAX_SECONDS;
const SUB = 8;
const DT = 1 / (PB_HZ * SUB);
export const BALL_R = 0.53;
const G = 44;
const MAX_V = 320;

// Input codes, as the phone records them: [tick, code, value].
export const IN_LEFT_DOWN = 1;
export const IN_LEFT_UP = 2;
export const IN_RIGHT_DOWN = 3;
export const IN_RIGHT_UP = 4;
export const IN_LAUNCH = 5; // value: power 0..100
export const IN_NUDGE = 6; // value: -1 left, 1 right
export const IN_END = 7; // leave the ball: it ends where it is
export type PbInput = [number, number, number?];

// Points.
export const PTS = {
  bumper: 100,
  sling: 10,
  lane: 500,
  hound: 5000,
  ramp: 2500,
  jackpot: 25000,
  hole: 1000,
  target: 750,
  targets: 3000,
  spin: 50,
  houndSave: 250,
  kickback: 500,
  bonusRamp: 500,
  bonusTarget: 100,
  bonusLane: 200,
};

// ── The table ──

export type Seg = { ax: number; ay: number; bx: number; by: number; e: number; kind: 'wall' | 'sling' | 'gate' | 'target'; id: number };
export type Circ = { x: number; y: number; r: number; kind: 'post' | 'bumper'; id: number };

function path(pts: number[][], e = 0.45): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    out.push({ ax: pts[i][0], ay: pts[i][1], bx: pts[i + 1][0], by: pts[i + 1][1], e, kind: 'wall', id: -1 });
  }
  return out;
}
const mx = (x: number) => 18.6 - x;

const WALLS: Seg[] = [
  // The cabinet: left wall, the arch over the top, the right wall.
  ...path([[0, 0], [0, 34], [0.6, 37], [2, 39.6], [4.2, 41.3], [7, 42], [13, 42], [15.8, 41.3], [18, 39.6], [19.4, 37], [20, 34], [20, 0]], 0.4),
  // The shooter lane's inner wall, and the plunger's tip the ball sits on.
  ...path([[18.6, 0], [18.6, 31]], 0.3),
  ...path([[18.6, 0.8], [20, 0.8]], 0.1),
  // Side deflectors: a ball rolling down a side wall is turned in toward
  // the inlanes; the outlanes take only a ball that bounces in.
  ...path([[0, 18.6], [1.1, 16.4]], 0.35),
  ...path([[mx(0), 18.6], [mx(1.1), 16.4]], 0.35),
  // Inlane / outlane separators and the guides down to the flippers.
  ...path([[1.5, 12.4], [1.5, 8.6], [5.5, 5.4]], 0.3),
  ...path([[mx(1.5), 12.4], [mx(1.5), 8.6], [mx(5.5), 5.4]], 0.3),
  // The slingshots' back and bottom faces (their kicking faces are below).
  ...path([[2.9, 11.2], [2.9, 9.6], [4.7, 8.2]], 0.3),
  ...path([[mx(2.9), 11.2], [mx(2.9), 9.6], [mx(4.7), 8.2]], 0.3),
  // The Fetch ramp's entrance lane (left) and the squirrel's lane (right).
  ...path([[2.2, 17.2], [2.2, 20.6]], 0.35),
  ...path([[4.8, 17.2], [4.8, 20.6]], 0.35),
  ...path([[14.4, 18.8], [14.4, 24.2]], 0.35),
  ...path([[16.6, 18.8], [16.6, 24.2]], 0.35),
  // The top lanes' guides.
  ...[4.5, 6.5, 8.5, 10.5, 12.5, 14.5].flatMap((x) => path([[x, 36.2], [x, 38.6]], 0.3)),
];
const SLINGS: Seg[] = [
  { ax: 2.9, ay: 11.2, bx: 4.7, by: 8.2, e: 0.5, kind: 'sling', id: 0 },
  { ax: mx(4.7), ay: 8.2, bx: mx(2.9), by: 11.2, e: 0.5, kind: 'sling', id: 1 },
];
// One way: it stops a ball dropping back into the shooter lane, never one
// going up it.
const GATE: Seg = { ax: 18.6, ay: 31.2, bx: 20, by: 32.6, e: 0.3, kind: 'gate', id: 0 };
const TARGETS: Seg[] = [7.7, 8.9, 10.1].map((x, i) => ({ ax: x, ay: 17.2, bx: x + 1.0, by: 17.2, e: 0.35, kind: 'target' as const, id: i }));
const POSTS: Circ[] = [
  { x: 1.5, y: 12.4, r: 0.3, kind: 'post', id: 0 },
  { x: mx(1.5), y: 12.4, r: 0.3, kind: 'post', id: 1 },
];
const BUMPERS: Circ[] = [
  { x: 7.4, y: 27.6, r: 1.05, kind: 'bumper', id: 0 },
  { x: 11.4, y: 27.6, r: 1.05, kind: 'bumper', id: 1 },
  { x: 9.4, y: 24.4, r: 1.05, kind: 'bumper', id: 2 },
];
const FLIP_L = 2.9;
const FLIP_R = 0.38;
const FLIP_REST = -0.6;
const FLIP_UP = 0.47;
const FLIP_W_UP = 26;
const FLIP_W_DOWN = 14;
const FLIPPERS = [
  { px: 5.8, py: 4.9, side: 1 },
  { px: mx(5.8), py: 4.9, side: -1 },
];
const LANES_Y = 37.3;
const LANES_X = [5.5, 7.5, 9.5, 11.5, 13.5];
const HOLE = { x: 4.0, y: 30.5, r: 0.62 };
const RAMP_GATE = { x0: 2.2, x1: 4.8, y: 20.3 };
const SPINNER = { x0: 14.4, x1: 16.6, y: 21.5 };
const RAMP_TICKS = 144;
const HOLE_TICKS = 72;
const SHOOTER = { x: 19.3, y: 1.4 };
export const SAVE_SECONDS = 20;
// The Hound stopper (0354; Steve, Dec 2026: "bonuses which may pull up the
// Hound as a stopper, based on certain point totals or positions over
// time"): your hound rises between the flippers and bats back a ball going
// down the middle. Every `every` points raises it for `scoreSec`, and every
// `topSec` the ball spends in the top half (y above HOUND_TOP_Y, all told)
// for `topUpSec`: Admin's numbers (pinball_config), handed to each ball when
// it starts and kept with it, so the replay uses the same. Up to HOUND_MAX_SECONDS
// at once.
const HOUND = { x: 9.3, y: 2.3, r: 0.72 };
export const HOUND_TOP_Y = 21;
export type HoundRules = { every: number; scoreSec: number; topSec: number; topUpSec: number };
export const HOUND_DEFAULT: HoundRules = { every: 20000, scoreSec: 8, topSec: 10, topUpSec: 6 };
// Within reason, whatever a ball was handed. 0 seconds turns that half off.
function houndRules(h?: Partial<HoundRules> | null): HoundRules {
  const n = (v: unknown, d: number, lo: number, hi: number) => {
    const x = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : d;
    return Math.max(lo, Math.min(hi, x));
  };
  return {
    every: n(h?.every, HOUND_DEFAULT.every, 1000, 1000000),
    scoreSec: n(h?.scoreSec, HOUND_DEFAULT.scoreSec, 0, 30),
    topSec: n(h?.topSec, HOUND_DEFAULT.topSec, 1, 120),
    topUpSec: n(h?.topUpSec, HOUND_DEFAULT.topUpSec, 0, 30),
  };
}
const HOUND_MAX_SECONDS = 30;

// The kickbacks (rules version 3; Steve, Dec 2026: "the ball seems to drop
// out of play often": two balls in three went down an outlane): a lit paw
// at the foot of each outlane fires a ball back up it. Both are lit as a
// ball starts, each fires once, and spelling H-O-U-N-D lights one again.
const KICK_Y = 3.2;
const KICK_VY = 46;
const KICK = [
  { x0: 0, x1: 2.6, x: 0.75 },
  { x0: 16.0, x1: 18.6, x: 17.85 },
];

// What the 3D world draws.
export const TABLE = {
  width: 20,
  length: 42,
  ballR: BALL_R,
  walls: WALLS,
  slings: SLINGS,
  gate: GATE,
  targets: TARGETS,
  posts: POSTS,
  bumpers: BUMPERS,
  flippers: FLIPPERS.map((f) => ({ ...f, length: FLIP_L, radius: FLIP_R, rest: FLIP_REST, up: FLIP_UP })),
  lanesY: LANES_Y,
  lanesX: LANES_X,
  hole: HOLE,
  rampGate: RAMP_GATE,
  spinner: SPINNER,
  shooter: SHOOTER,
  rampExit: { x: 16.4, y: 10.5 },
  rampTicks: RAMP_TICKS,
  hound: HOUND,
  kick: KICK.map((k) => ({ x: k.x, y: 1.6 })),
};

// ── Fixed maths ──

const PI = 3.141592653589793;
export function sinT(a: number): number {
  let x = a;
  while (x > PI) x -= 2 * PI;
  while (x < -PI) x += 2 * PI;
  const x2 = x * x;
  let term = x;
  let sum = x;
  for (let i = 1; i <= 8; i++) {
    term = (-term * x2) / (2 * i * (2 * i + 1));
    sum += term;
  }
  return sum;
}
export function cosT(a: number): number {
  return sinT(a + PI / 2);
}
function rnd(s: PbState): number {
  // mulberry32
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ── State ──

export type Ball = {
  x: number; y: number; vx: number; vy: number;
  mode: 'play' | 'ramp' | 'hole' | 'gone';
  t: number; // ticks left in the ramp or the hole
  holdOff: number; // ticks before the hole can take it again
};
export type PbEvent = { k: string; i?: number; n?: number; pts?: number };
export type PbState = {
  v: number;
  tick: number;
  rng: number;
  balls: Ball[];
  queue: number[]; // ticks at which a ball is fed into the shooter lane and fired
  flip: { a: number; w: number; on: boolean }[];
  lanes: boolean[];
  targets: boolean[]; // true = down
  targetsBack: number; // tick the targets stand back up
  score: number;
  mult: number;
  ramps: number;
  rampsToJackpot: number;
  jackpotLit: boolean;
  jackpots: number;
  lanesLit: number; // letters lit, all told
  targetsHit: number;
  hounds: number; // H-O-U-N-D spelled
  multiball: boolean;
  saves: number;
  savedUntil: number; // tick the ball save ends (0 = not started)
  saveUsed: number;
  nudges: number;
  nudgesUsed: number;
  launched: boolean;
  over: boolean;
  bonus: number;
  // The Hound stopper: up until this tick; the next score that raises it;
  // ticks spent up top toward the next; whether it's up now (for its events).
  hound: HoundRules;
  houndUntil: number;
  houndNext: number;
  topTicks: number;
  houndUp: boolean;
  houndSaves: number;
  // The kickbacks: lit or not (left, right), and how many have fired.
  kick: boolean[];
  kickbacks: number;
  events: PbEvent[];
};

export type PbOpts = { seed: number; saves: number; nudges: number; hound?: Partial<HoundRules> | null };

export function pbCreate(opts: PbOpts): PbState {
  const hound = houndRules(opts.hound);
  return {
    v: PB_VERSION,
    tick: 0,
    rng: opts.seed | 0,
    balls: [{ x: SHOOTER.x, y: SHOOTER.y, vx: 0, vy: 0, mode: 'play', t: 0, holdOff: 0 }],
    queue: [],
    flip: FLIPPERS.map(() => ({ a: FLIP_REST, w: 0, on: false })),
    lanes: [false, false, false, false, false],
    targets: [false, false, false],
    targetsBack: 0,
    score: 0,
    mult: 1,
    ramps: 0,
    rampsToJackpot: 3,
    jackpotLit: false,
    jackpots: 0,
    lanesLit: 0,
    targetsHit: 0,
    hounds: 0,
    multiball: false,
    saves: Math.max(0, Math.min(1, opts.saves | 0)),
    savedUntil: 0,
    saveUsed: 0,
    nudges: Math.max(0, Math.min(5, opts.nudges | 0)),
    nudgesUsed: 0,
    launched: false,
    over: false,
    bonus: 0,
    houndUntil: 0,
    hound,
    houndNext: hound.every,
    topTicks: 0,
    houndUp: false,
    houndSaves: 0,
    kick: [true, true],
    kickbacks: 0,
    events: [],
  };
}

function add(s: PbState, k: string, pts: number, i?: number, n?: number) {
  const p = pts * (s.multiball && (k === 'jackpot') ? 2 : 1);
  s.score += p;
  s.events.push({ k, i, n, pts: p });
}

function inLane(b: Ball): boolean {
  return b.x > 18.6 && b.y < 3.2 && b.mode === 'play';
}

function liveBalls(s: PbState): number {
  let n = 0;
  for (const b of s.balls) if (b.mode !== 'gone') n++;
  return n;
}

// ── Inputs ──

function applyInput(s: PbState, code: number, value: number) {
  if (code === IN_LEFT_DOWN || code === IN_RIGHT_DOWN) {
    const f = s.flip[code === IN_LEFT_DOWN ? 0 : 1];
    if (!f.on) {
      f.on = true;
      s.events.push({ k: 'flip', i: code === IN_LEFT_DOWN ? 0 : 1 });
      // Lane change: a flip moves the lit letters one lane over.
      const l = s.lanes;
      if (code === IN_LEFT_DOWN) s.lanes = [l[1], l[2], l[3], l[4], l[0]];
      else s.lanes = [l[4], l[0], l[1], l[2], l[3]];
    }
  } else if (code === IN_LEFT_UP) {
    s.flip[0].on = false;
  } else if (code === IN_RIGHT_UP) {
    s.flip[1].on = false;
  } else if (code === IN_LAUNCH) {
    const power = Math.max(0, Math.min(100, value | 0));
    for (const b of s.balls) {
      if (inLane(b) && b.vx * b.vx + b.vy * b.vy < 25) {
        b.vy = 42 + 1.2 * power;
        b.vx = 0;
        s.events.push({ k: 'launch', n: power });
        if (!s.launched) {
          s.launched = true;
          if (s.saves > 0) s.savedUntil = s.tick + SAVE_SECONDS * PB_HZ;
        }
        break;
      }
    }
  } else if (code === IN_NUDGE) {
    if (s.nudgesUsed < s.nudges) {
      s.nudgesUsed++;
      const dir = value < 0 ? -1 : 1;
      for (const b of s.balls) {
        if (b.mode === 'play' && !inLane(b)) {
          b.vx += dir * 18;
          b.vy += 12;
        }
      }
      s.events.push({ k: 'nudge', n: dir });
    }
  } else if (code === IN_END) {
    for (const b of s.balls) b.mode = 'gone';
    s.queue = [];
  }
}

// ── Collisions ──

function hitSeg(s: PbState, b: Ball, g: Seg, r: number): boolean {
  const ex = g.bx - g.ax;
  const ey = g.by - g.ay;
  const l2 = ex * ex + ey * ey;
  let t = ((b.x - g.ax) * ex + (b.y - g.ay) * ey) / l2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = g.ax + ex * t;
  const qy = g.ay + ey * t;
  const dx = b.x - qx;
  const dy = b.y - qy;
  const d2 = dx * dx + dy * dy;
  const R = BALL_R + r;
  if (d2 >= R * R) return false;
  const d = Math.sqrt(d2) || 1e-6;
  const nx = dx / d;
  const ny = dy / d;
  b.x = qx + nx * R;
  b.y = qy + ny * R;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + g.e) * vn * nx;
    b.vy -= (1 + g.e) * vn * ny;
    if (g.kind === 'sling' && vn < -8) {
      b.vx += nx * 55;
      b.vy += ny * 55;
      add(s, 'sling', PTS.sling, g.id);
    }
    return true;
  }
  return false;
}

// The Hound stopper: a post between the flippers while it's up. It bats a
// ball back up toward them.
function hitHound(s: PbState, b: Ball) {
  const dx = b.x - HOUND.x;
  const dy = b.y - HOUND.y;
  const R = BALL_R + HOUND.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return;
  const d = Math.sqrt(d2) || 1e-6;
  const nx = dx / d;
  const ny = dy / d;
  b.x = HOUND.x + nx * R;
  b.y = HOUND.y + ny * R;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= 1.5 * vn * nx;
    b.vy -= 1.5 * vn * ny;
    const out = b.vx * nx + b.vy * ny;
    if (out < 45) {
      b.vx += nx * (45 - out);
      b.vy += ny * (45 - out);
    }
    s.houndSaves++;
    add(s, 'houndSave', PTS.houndSave);
  }
}

function raiseHound(s: PbState, seconds: number, why: string) {
  const from = Math.max(s.houndUntil, s.tick);
  s.houndUntil = Math.min(s.tick + HOUND_MAX_SECONDS * PB_HZ, from + seconds * PB_HZ);
  s.houndUp = true;
  s.events.push({ k: 'houndUp', n: seconds, i: why === 'score' ? 0 : 1 });
}

function hitCirc(s: PbState, b: Ball, c: Circ) {
  const dx = b.x - c.x;
  const dy = b.y - c.y;
  const R = BALL_R + c.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return;
  const d = Math.sqrt(d2) || 1e-6;
  const nx = dx / d;
  const ny = dy / d;
  b.x = c.x + nx * R;
  b.y = c.y + ny * R;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    const e = c.kind === 'bumper' ? 0.6 : 0.4;
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
    if (c.kind === 'bumper') {
      const out = b.vx * nx + b.vy * ny;
      if (out < 70) {
        b.vx += nx * (70 - out);
        b.vy += ny * (70 - out);
      }
      add(s, 'bumper', PTS.bumper, c.id);
    }
  }
}

function flipperDir(i: number, a: number): [number, number] {
  const c = cosT(a);
  const sn = sinT(a);
  return FLIPPERS[i].side > 0 ? [c, sn] : [-c, sn];
}

function hitFlipper(s: PbState, b: Ball, i: number) {
  const f = FLIPPERS[i];
  const st = s.flip[i];
  const [dx0, dy0] = flipperDir(i, st.a);
  const tx = f.px + dx0 * FLIP_L;
  const ty = f.py + dy0 * FLIP_L;
  const ex = tx - f.px;
  const ey = ty - f.py;
  let t = ((b.x - f.px) * ex + (b.y - f.py) * ey) / (FLIP_L * FLIP_L);
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const qx = f.px + ex * t;
  const qy = f.py + ey * t;
  const dx = b.x - qx;
  const dy = b.y - qy;
  const d2 = dx * dx + dy * dy;
  const R = BALL_R + FLIP_R;
  if (d2 >= R * R) return;
  const d = Math.sqrt(d2) || 1e-6;
  const nx = dx / d;
  const ny = dy / d;
  b.x = qx + nx * R;
  b.y = qy + ny * R;
  // The flipper's surface moves: ω × r, with ω about the board's normal
  // (counterclockwise +). The left flipper turns up counterclockwise, the
  // right one clockwise.
  const wz = f.side > 0 ? st.w : -st.w;
  const rx = qx - f.px;
  const ry = qy - f.py;
  const sx = -wz * ry;
  const sy = wz * rx;
  const rvx = b.vx - sx;
  const rvy = b.vy - sy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const e = 0.32;
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
  }
}

function hitBalls(a: Ball, b: Ball) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  const R = 2 * BALL_R;
  if (d2 >= R * R || d2 === 0) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const push = (R - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const va = a.vx * nx + a.vy * ny;
  const vb = b.vx * nx + b.vy * ny;
  if (va - vb > 0) {
    a.vx += (vb - va) * nx;
    a.vy += (vb - va) * ny;
    b.vx += (va - vb) * nx;
    b.vy += (va - vb) * ny;
  }
}

// ── Scoring things that the ball passes ──

function sensors(s: PbState, b: Ball, px: number, py: number) {
  // The top lanes: H-O-U-N-D.
  if ((py - LANES_Y) * (b.y - LANES_Y) <= 0 && py !== b.y) {
    for (let i = 0; i < 5; i++) {
      const dx = b.x - LANES_X[i];
      if (dx > -0.95 && dx < 0.95) {
        if (!s.lanes[i]) {
          s.lanes[i] = true;
          s.lanesLit++;
          add(s, 'lane', PTS.lane, i);
          spellCheck(s);
        }
        break;
      }
    }
  }
  // The Fetch ramp: through its gate going up, fast enough.
  if (py < RAMP_GATE.y && b.y >= RAMP_GATE.y && b.x > RAMP_GATE.x0 && b.x < RAMP_GATE.x1 && b.vy > 30) {
    b.mode = 'ramp';
    b.t = RAMP_TICKS;
    s.ramps++;
    if (s.jackpotLit) {
      s.jackpotLit = false;
      s.jackpots++;
      s.rampsToJackpot = 3;
      add(s, 'jackpot', PTS.jackpot);
    } else {
      add(s, 'ramp', PTS.ramp);
      s.rampsToJackpot--;
      if (s.rampsToJackpot <= 0) {
        s.jackpotLit = true;
        s.events.push({ k: 'jackpotLit' });
      }
    }
    return;
  }
  // The squirrel spinner.
  if ((py - SPINNER.y) * (b.y - SPINNER.y) <= 0 && py !== b.y && b.x > SPINNER.x0 && b.x < SPINNER.x1) {
    const sp = Math.abs(b.vy);
    const spins = Math.max(1, Math.floor(sp / 12));
    add(s, 'spinner', PTS.spin * spins, 0, spins);
  }
  // The dog house.
  if (b.holdOff <= 0) {
    const dx = b.x - HOLE.x;
    const dy = b.y - HOLE.y;
    if (dx * dx + dy * dy < HOLE.r * HOLE.r) {
      b.mode = 'hole';
      b.t = HOLE_TICKS;
      add(s, 'hole', PTS.hole);
      // A good dog: it lights the next letter.
      for (let i = 0; i < 5; i++) {
        if (!s.lanes[i]) {
          s.lanes[i] = true;
          s.lanesLit++;
          s.events.push({ k: 'lane', i, pts: 0 });
          spellCheck(s);
          break;
        }
      }
    }
  }
}

function spellCheck(s: PbState) {
  if (s.lanes[0] && s.lanes[1] && s.lanes[2] && s.lanes[3] && s.lanes[4]) {
    s.lanes = [false, false, false, false, false];
    s.hounds++;
    add(s, 'hound', PTS.hound);
    relightKick(s);
    if (!s.multiball && liveBalls(s) === 1 && s.queue.length === 0) {
      s.multiball = true;
      s.jackpotLit = true;
      s.queue.push(s.tick + 30, s.tick + 90);
      s.events.push({ k: 'multiball' });
    }
  }
}

function hitTargets(s: PbState, b: Ball) {
  for (let i = 0; i < 3; i++) {
    if (s.targets[i]) continue;
    if (hitSeg(s, b, TARGETS[i], 0.12)) {
      s.targets[i] = true;
      s.targetsHit++;
      add(s, 'target', PTS.target, i);
      if (s.targets[0] && s.targets[1] && s.targets[2]) {
        s.mult = Math.min(5, s.mult + 1);
        add(s, 'targets', PTS.targets, 0, s.mult);
        s.targetsBack = s.tick + PB_HZ;
      }
    }
  }
}

// One kickback back on (the left first), not both.
function relightKick(s: PbState) {
  const i = s.kick[0] ? (s.kick[1] ? -1 : 1) : 0;
  if (i < 0) return;
  s.kick[i] = true;
  s.events.push({ k: 'kickLit', i });
}

// Which outlane a ball is in, under the flippers' level: 0 left, 1 right, -1 neither.
function kickSide(b: Ball): number {
  for (let i = 0; i < 2; i++) if (b.x > KICK[i].x0 && b.x < KICK[i].x1) return i;
  return -1;
}

// ── One tick ──

export function pbTick(s: PbState, inputs?: PbInput[]) {
  if (s.over) return;
  s.events.length = 0;
  if (inputs) for (const inp of inputs) applyInput(s, inp[1], inp[2] ?? 0);

  // Balls fed in by multiball or a save fire themselves.
  while (s.queue.length && s.queue[0] <= s.tick) {
    s.queue.shift();
    s.balls.push({ x: SHOOTER.x, y: SHOOTER.y, vx: 0, vy: 120 + rnd(s) * 20, mode: 'play', t: 0, holdOff: 0 });
    s.events.push({ k: 'launch', n: -1 });
  }
  if (s.targetsBack && s.tick >= s.targetsBack) {
    s.targets = [false, false, false];
    s.targetsBack = 0;
  }

  for (let sub = 0; sub < SUB; sub++) {
    for (let i = 0; i < 2; i++) {
      const f = s.flip[i];
      if (f.on) {
        f.w = f.a < FLIP_UP ? FLIP_W_UP : 0;
        f.a = Math.min(FLIP_UP, f.a + FLIP_W_UP * DT);
      } else {
        f.w = f.a > FLIP_REST ? -FLIP_W_DOWN : 0;
        f.a = Math.max(FLIP_REST, f.a - FLIP_W_DOWN * DT);
      }
    }
    for (const b of s.balls) {
      if (b.mode !== 'play') continue;
      const px = b.x;
      const py = b.y;
      b.vy -= G * DT;
      const sp2 = b.vx * b.vx + b.vy * b.vy;
      if (sp2 > MAX_V * MAX_V) {
        const k = MAX_V / Math.sqrt(sp2);
        b.vx *= k;
        b.vy *= k;
      }
      b.vx *= 0.99996;
      b.vy *= 0.99996;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      for (const g of WALLS) hitSeg(s, b, g, 0);
      for (const g of SLINGS) hitSeg(s, b, g, 0);
      if (b.vy < 0) hitSeg(s, b, GATE, 0);
      hitTargets(s, b);
      for (const c of POSTS) hitCirc(s, b, c);
      for (const c of BUMPERS) hitCirc(s, b, c);
      hitFlipper(s, b, 0);
      hitFlipper(s, b, 1);
      if (s.houndUntil > s.tick) hitHound(s, b);
      if (b.holdOff > 0) b.holdOff--;
      sensors(s, b, px, py);
    }
    for (let i = 0; i < s.balls.length; i++) {
      if (s.balls[i].mode !== 'play') continue;
      for (let j = i + 1; j < s.balls.length; j++) {
        if (s.balls[j].mode === 'play') hitBalls(s.balls[i], s.balls[j]);
      }
    }
  }

  for (const b of s.balls) {
    if (b.mode === 'ramp') {
      if (--b.t <= 0) {
        b.mode = 'play';
        b.x = TABLE.rampExit.x;
        b.y = TABLE.rampExit.y;
        b.vx = -4;
        b.vy = -25;
      }
    } else if (b.mode === 'hole') {
      if (--b.t <= 0) {
        b.mode = 'play';
        b.x = HOLE.x + 0.9;
        b.y = HOLE.y - 0.4;
        b.vx = 24 + rnd(s) * 8;
        b.vy = -24 - rnd(s) * 6;
        b.holdOff = 30 * SUB;
        s.events.push({ k: 'kickout' });
      }
    } else if (b.mode === 'play' && b.y < KICK_Y && b.vy < 0 && kickSide(b) >= 0 && s.kick[kickSide(b)]) {
      const i = kickSide(b);
      s.kick[i] = false;
      s.kickbacks++;
      b.x = KICK[i].x;
      b.y = KICK_Y;
      b.vx = 0;
      b.vy = KICK_VY;
      add(s, 'kickback', PTS.kickback, i);
    } else if (b.mode === 'play' && b.y < -1.5) {
      b.mode = 'gone';
      const left = liveBalls(s) + s.queue.length;
      if (left === 0 && s.saveUsed < s.saves && s.tick < s.savedUntil) {
        s.saveUsed++;
        s.queue.push(s.tick + 45);
        s.events.push({ k: 'save' });
      } else {
        s.events.push({ k: 'drain' });
      }
    }
  }
  if (s.multiball && liveBalls(s) + s.queue.length <= 1) {
    s.multiball = false;
    s.events.push({ k: 'multiballOver' });
  }
  // The Hound stopper: points and time up top raise it; it goes down when its time is up.
  if (!s.over) {
    let up = false;
    for (const b of s.balls) if ((b.mode === 'play' && b.y > HOUND_TOP_Y) || b.mode === 'ramp' || b.mode === 'hole') up = true;
    if (up && ++s.topTicks >= s.hound.topSec * PB_HZ) {
      s.topTicks = 0;
      if (s.hound.topUpSec > 0) raiseHound(s, s.hound.topUpSec, 'top');
    }
    while (s.score >= s.houndNext) {
      s.houndNext += s.hound.every;
      if (s.hound.scoreSec > 0) raiseHound(s, s.hound.scoreSec, 'score');
    }
    if (s.houndUp && s.houndUntil <= s.tick) {
      s.houndUp = false;
      s.events.push({ k: 'houndDown' });
    }
  }
  // Drop the gone ones once there's no reference left to keep.
  if (s.balls.length > 1) s.balls = s.balls.filter((b) => b.mode !== 'gone');

  s.tick++;
  if ((liveBalls(s) === 0 && s.queue.length === 0) || s.tick >= PB_MAX_TICKS) {
    for (const b of s.balls) b.mode = 'gone';
    s.bonus = (s.ramps * PTS.bonusRamp + s.targetsHit * PTS.bonusTarget + s.lanesLit * PTS.bonusLane) * s.mult;
    s.score += s.bonus;
    s.over = true;
    s.events.push({ k: 'over', pts: s.bonus });
  }
}

export type PbResult = {
  v: number;
  score: number;
  ticks: number;
  jackpots: number;
  ramps: number;
  hounds: number;
  targets: number;
  mult: number;
  bonus: number;
  saveUsed: number;
  nudgesUsed: number;
  houndSaves: number;
  kickbacks: number;
};

export function pbResult(s: PbState): PbResult {
  return {
    v: s.v, score: s.score, ticks: s.tick, jackpots: s.jackpots, ramps: s.ramps, hounds: s.hounds,
    targets: s.targetsHit, mult: s.mult, bonus: s.bonus, saveUsed: s.saveUsed, nudgesUsed: s.nudgesUsed, houndSaves: s.houndSaves, kickbacks: s.kickbacks,
  };
}

// The server's replay: the same ball from its seed and the phone's inputs.
export function pbReplay(opts: PbOpts, inputs: PbInput[]): PbResult {
  const s = pbCreate(opts);
  const sorted = inputs
    .filter((x) => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1]))
    .map((x, i) => ({ x, i }))
    .sort((p, q) => p.x[0] - q.x[0] || p.i - q.i)
    .map((p) => p.x);
  let k = 0;
  const now: PbInput[] = [];
  while (!s.over) {
    now.length = 0;
    while (k < sorted.length && sorted[k][0] <= s.tick) now.push(sorted[k++]);
    pbTick(s, now);
  }
  return pbResult(s);
}
