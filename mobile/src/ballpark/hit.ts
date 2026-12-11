// The 3D ballpark's numbers that a screen needs without loading three
// (the Home Run Derby and Baseball's at-bat in 3D; Steve, Dec 2026: "Camera
// after contact follow with Plate and Side to switch. Dusk now is good. Same
// avatar/character bats. Yes to fireworks. Baseball should be consistent";
// mock-up claude.ai/artifact/LoiCnXGnL7LUr3fHgzipPH). The server decides every
// swing; a screen turns its answer into a ParkHit (where the ball goes and
// how far) and the world (parkWorld.ts) only draws it. hitTiming is shared by
// both, so a screen's banner lands when the ball does.
//
// Feet. Home plate at the origin, center field down -z, first base to the
// right (+x); deg is the spray angle from straight away to center field,
// negative toward left field, the foul lines at ±45.

export type ParkCam = 'follow' | 'plate' | 'side';
export type ParkMode = 'derby' | 'game';
export type Fielder = 'lf' | 'cf' | 'rf' | '3b' | 'ss' | '2b' | '1b' | 'p';

export type HitKind =
  | 'hr' // over the wall (a Moonshot goes out of the park)
  | 'sign' // off the sponsor's sign on the center-field wall (the Derby)
  | 'fly' // caught in the outfield
  | 'line' // a line drive, caught or falls in
  | 'ground' // on the ground through the infield or fielded
  | 'foul' // back and away over the stands
  | 'miss' // swung and missed
  | 'take'; // no swing

export interface ParkHit {
  kind: HitKind;
  deg: number;
  ft: number;
  moonshot?: boolean;
  // Who catches or fields it (they run to it), none for a hit that falls in.
  fielder?: Fielder | null;
}

export interface ParkPitch {
  id: number;
  golden: boolean;
  // Where it crosses, in half-widths of the zone (+x the screen's right, +y up).
  px: number;
  py: number;
  ms: number;
  // fastball, curveball (it drops late), changeup (it floats), or another.
  kind?: string;
  // Date.now() times: the 3-2-1 ends, the ball leaves the hand.
  countEnd: number;
  releaseAt: number;
}

// What a screen hands the world each frame.
export interface ParkView {
  mode: ParkMode;
  pitch: ParkPitch | null;
  swingAt: number | null;
  hit: (ParkHit & { id: number; startAt: number }) | null;
  cam: ParkCam;
  // Tap-the-ball: the zone drawn over the plate.
  tap: boolean;
  // The center-field board's three lines, and whether it flashes.
  board: [string, string, string];
  flash: boolean;
  // The Derby's sponsor sign on the center-field wall, lit when it's hit.
  signName: string | null;
  signColor: string;
  signLit: boolean;
  // Replay: bump to watch the last ball again from the side, slowed.
  replayId: number;
}

export type ParkEvent =
  // The strike zone on the screen (for tap-the-ball), when it moves.
  | { type: 'zone'; rect: { x: number; y: number; hw: number; hh: number } }
  | { type: 'replayed' };

// The outfield wall: 330 down the lines, 375 in the gaps, 410 to center.
export function wallAt(deg: number): number {
  const a = Math.min(45, Math.abs(deg));
  return a <= 22.5 ? 410 - (35 * a) / 22.5 : 375 - (45 * (a - 22.5)) / 22.5;
}

// Fireworks over the board for a homer this long (Steve: "Yes to fireworks").
export const FIREWORKS_FT = 450;

// When the ball comes down (the banner then) and when the swing is done.
export function hitTiming(h: ParkHit): { landMs: number; doneMs: number } {
  switch (h.kind) {
    case 'hr': {
      const land = 1500 + Math.max(0, h.ft - 330) * 6 + (h.moonshot ? 500 : 0);
      return { landMs: land, doneMs: land + (h.ft >= FIREWORKS_FT ? 2600 : 1600) };
    }
    case 'sign':
      return { landMs: 1700, doneMs: 3300 };
    case 'fly':
      return { landMs: 2100, doneMs: 3400 };
    case 'line':
      return { landMs: 900, doneMs: 2200 };
    case 'ground':
      return { landMs: 1100, doneMs: 2300 };
    case 'foul':
      return { landMs: 1300, doneMs: 2300 };
    default:
      return { landMs: 300, doneMs: 1100 };
  }
}

// The Derby's answer as a hit: the direction the server gave along the
// fence (the 2D field's fenceShare: center on time, the gaps a little off,
// the lines further off), the distance its feet.
export function derbyHit(s: { result: string; ft: number | null; dir: 'left' | 'center' | 'right'; moonshot: boolean; sign: boolean }): ParkHit {
  if (s.result === 'take') return { kind: 'take', deg: 0, ft: 0 };
  if (s.result !== 'hr' && s.result !== 'fly_out') return { kind: 'miss', deg: 0, ft: 0 };
  const ft = s.ft ?? 410;
  const share = s.dir === 'center' ? 0.5 : (() => {
    const deep = ft >= 410 ? 0.3 : ft >= 375 ? 0.25 : 0.1;
    return s.dir === 'left' ? deep : 1 - deep;
  })();
  const deg = (share - 0.5) * 90;
  if (s.result === 'fly_out') {
    return { kind: 'fly', deg, ft: Math.round(wallAt(deg) - 14), fielder: s.dir === 'left' ? 'lf' : s.dir === 'right' ? 'rf' : 'cf' };
  }
  if (s.sign) return { kind: 'sign', deg: 0, ft: 410 };
  return { kind: 'hr', deg, ft: Math.max(ft, Math.round(wallAt(deg) + 8)), moonshot: s.moonshot };
}

// Where the fielders stand: [deg, ft]. The Derby's three play deep.
export const SPOTS: Record<ParkMode, Partial<Record<Fielder, [number, number]>>> = {
  derby: { lf: [-30, 315], cf: [0, 360], rf: [30, 315] },
  game: { lf: [-28, 280], cf: [0, 310], rf: [28, 280], '3b': [-36, 110], ss: [-14, 145], '2b': [14, 145], '1b': [38, 108] },
};

// A Baseball at-bat's answer as a hit (0207/0231): a foul back over the
// stand, into the mitt for a take or a whiff, or in play where the server
// put it (its aim, and the fielder for an out).
export function baseballHit(
  s: { call: string; done: boolean; result: { kind: string; aim: 'left' | 'center' | 'right' | null; fielderPos: string | null } | null },
  timing: number | null,
): ParkHit {
  if (s.call === 'foul') return s.done ? { kind: 'miss', deg: 0, ft: 0 } : { kind: 'foul', deg: (timing ?? 0) < 0 ? -1 : 1, ft: 0 };
  if (s.call !== 'in_play' || !s.result) return { kind: s.call === 'whiff' ? 'miss' : 'take', deg: 0, ft: 0 };
  const aim = s.result.aim ?? 'center';
  const side = aim === 'left' ? -1 : aim === 'right' ? 1 : 0;
  const pos = s.result.fielderPos as Fielder | null;
  const spot = pos ? SPOTS.game[pos] : undefined;
  switch (s.result.kind) {
    case 'home_run': {
      const deg = side * 24;
      return { kind: 'hr', deg, ft: Math.round(wallAt(deg) + 25) };
    }
    case 'triple':
      return { kind: 'line', deg: side === 0 ? -38 : side * 38, ft: 320 };
    case 'double':
      return { kind: 'line', deg: side === 0 ? 20 : side * 30, ft: 285 };
    case 'single':
      return { kind: 'line', deg: side * 16, ft: 190 };
    case 'fly_out': {
      const f: Fielder = spot && ['lf', 'cf', 'rf'].includes(pos!) ? pos! : side < 0 ? 'lf' : side > 0 ? 'rf' : 'cf';
      const [deg, ft] = SPOTS.game[f]!;
      return { kind: 'fly', deg: deg + side * 4, ft: ft + 10, fielder: f };
    }
    case 'ground_out': {
      const f: Fielder = spot && ['3b', 'ss', '2b', '1b', 'p'].includes(pos!) && pos !== 'p' ? pos! : side < 0 ? 'ss' : side > 0 ? '2b' : 'ss';
      const [deg, ft] = SPOTS.game[f]!;
      return { kind: 'ground', deg, ft: ft - 8, fielder: f };
    }
    default:
      return { kind: 'take', deg: 0, ft: 0 };
  }
}
