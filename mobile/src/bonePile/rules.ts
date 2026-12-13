// Bone Pile's rules (0390), pure: no three.js, no React, so the screen and
// the 3D world share them. The server holds the truth (bone_finish replays
// the move log and scores it); these mirror it so the phone can play at once.
//
// A pile is 144 cells [L, r, c] (layer, row, column) with a face each
// (FACES' ids). A tile is free when nothing sits on it (no tile at
// (L+1, r, c)) and its left or right neighbour on its own layer is gone.
//
// The 34-tile set (0395): three suits of 1-9 (Bones, Paws, Balls), four
// doghouses (north, east, south, west) and three collars (red, green, gold),
// four of each on the full pile, and eight bonus tiles one of a kind: four
// seasons and four treats. Any season matches any season, any treat any
// treat (matchGroup; the server's bone_group). Runs dealt before 0395 had
// nine pictures, faces 0-8, which draw as Bones 1-9 and match the same.

export type Suit = 'bones' | 'paws' | 'balls';
export type FaceInfo =
  | { kind: 'suit'; suit: Suit; n: number }
  | { kind: 'house'; dir: 'N' | 'E' | 'S' | 'W' }
  | { kind: 'collar'; color: 'red' | 'green' | 'gold' }
  | { kind: 'season'; which: 'spring' | 'summer' | 'autumn' | 'winter' }
  | { kind: 'treat'; which: 'biscuit' | 'cheese' | 'carrot' | 'apple' };

export const FACE_COUNT = 42;
export function faceInfo(f: number): FaceInfo {
  if (f < 27) return { kind: 'suit', suit: (['bones', 'paws', 'balls'] as const)[Math.floor(f / 9)], n: (f % 9) + 1 };
  if (f < 31) return { kind: 'house', dir: (['N', 'E', 'S', 'W'] as const)[f - 27] };
  if (f < 34) return { kind: 'collar', color: (['red', 'green', 'gold'] as const)[f - 31] };
  if (f < 38) return { kind: 'season', which: (['spring', 'summer', 'autumn', 'winter'] as const)[f - 34] };
  return { kind: 'treat', which: (['biscuit', 'cheese', 'carrot', 'apple'] as const)[Math.min(3, f - 38)] };
}
// Which tiles match: the 34 each their own, the seasons one group, the
// treats another.
export const matchGroup = (f: number): number => (f < 34 ? f : f < 38 ? 34 : 35);
export const sameGroup = (a: number, b: number) => matchGroup(a) === matchGroup(b);

export type Cell = [number, number, number];
// [t_ms, kind, a, b]: m a match, f a Fetch (the pair it cleared), u a Rewind
// (undo the last m/f), h a Sniff (no change), z Zoomies (+zoomies_s).
export type MoveKind = 'm' | 'f' | 'u' | 'h' | 'z';
export type Move = [number, MoveKind, number?, number?];

// The numbers scoring needs (BoneConfig in bonePileApi.ts has them all).
export interface ScoreCfg {
  timeS: number;
  comboS: number;
  pairPts: number;
  comboCap: number;
  secPts: number;
  zoomiesS: number;
}

// ── Free tiles ──

const keyOf = (L: number, r: number, c: number) => (L * 64 + r) * 64 + c;
// Cell lookups, made once per cells array.
const indexes = new WeakMap<Cell[], Map<number, number>>();
function indexOf(cells: Cell[]): Map<number, number> {
  let m = indexes.get(cells);
  if (!m) {
    m = new Map();
    cells.forEach(([L, r, c], i) => m!.set(keyOf(L, r, c), i));
    indexes.set(cells, m);
  }
  return m;
}
function present(cells: Cell[], removed: boolean[], L: number, r: number, c: number): boolean {
  const j = indexOf(cells).get(keyOf(L, r, c));
  return j != null && !removed[j];
}

export function isFree(cells: Cell[], removed: boolean[], i: number): boolean {
  if (removed[i] || !cells[i]) return false;
  const [L, r, c] = cells[i];
  if (present(cells, removed, L + 1, r, c)) return false;
  return !present(cells, removed, L, r, c - 1) || !present(cells, removed, L, r, c + 1);
}

// Every free pair of one group, in cell order ([a, b], a < b).
export function freePairs(cells: Cell[], faces: number[], removed: boolean[]): [number, number][] {
  const byFace = new Map<number, number[]>();
  for (let i = 0; i < cells.length; i++) {
    if (!isFree(cells, removed, i)) continue;
    const f = matchGroup(faces[i]);
    const list = byFace.get(f);
    if (list) list.push(i);
    else byFace.set(f, [i]);
  }
  const out: [number, number][] = [];
  for (const list of byFace.values()) for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) out.push([list[x], list[y]]);
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

// ── Playing it on the phone ──

export interface PileState {
  cells: Cell[];
  faces: number[];
  removed: boolean[];
  // The pairs taken (m or f) since the last shuffle, for Rewind.
  taken: [number, number][];
  // Zoomies used (each adds zoomiesS to the clock).
  zoomies: number;
  moves: Move[];
}

export function newPile(cells: Cell[], faces: number[], removed?: boolean[]): PileState {
  return { cells, faces: faces.slice(), removed: removed ? removed.slice() : cells.map(() => false), taken: [], zoomies: 0, moves: [] };
}

// After a Dig or a Golden Bone (bone_shuffle): the server's new faces. Moves
// before it are settled, so Rewind can't reach past it.
export function shuffled(s: PileState, faces: number[], removed?: boolean[]): PileState {
  return { ...s, faces: faces.slice(), removed: removed ? removed.slice() : s.removed, taken: [] };
}

export function canMatch(s: PileState, a: number, b: number): boolean {
  return (
    a !== b &&
    a >= 0 &&
    b >= 0 &&
    a < s.cells.length &&
    b < s.cells.length &&
    sameGroup(s.faces[a], s.faces[b]) &&
    isFree(s.cells, s.removed, a) &&
    isFree(s.cells, s.removed, b)
  );
}

// One move on the pile; null when it isn't allowed (a covered tile, two
// faces that differ, nothing to Rewind). The move goes on the log.
export function applyMove(s: PileState, mv: Move): PileState | null {
  const [, kind, a = -1, b = -1] = mv;
  const moves = s.moves.concat([mv]);
  switch (kind) {
    case 'm':
    case 'f': {
      if (!canMatch(s, a, b)) return null;
      const removed = s.removed.slice();
      removed[a] = removed[b] = true;
      return { ...s, removed, taken: s.taken.concat([[a, b]]), moves };
    }
    case 'u': {
      const last = s.taken[s.taken.length - 1];
      if (!last) return null;
      const removed = s.removed.slice();
      removed[last[0]] = removed[last[1]] = false;
      return { ...s, removed, taken: s.taken.slice(0, -1), moves };
    }
    case 'h':
      return { ...s, moves };
    case 'z':
      return { ...s, zoomies: s.zoomies + 1, moves };
    default:
      return null;
  }
}

// The pair a Rewind would bring back (for the world's restore).
export function lastTaken(s: PileState): [number, number] | null {
  return s.taken[s.taken.length - 1] ?? null;
}

export function pairsLeft(s: PileState): number {
  let n = 0;
  for (const r of s.removed) if (!r) n++;
  return n / 2;
}

// ── Scoring, the server's way ──
// Each pair is pairPts × combo: combo is 1 + the matches in a row each within
// comboS of the one before, up to comboCap. A Fetch's pair scores like a
// match. A Rewind takes back the last pair and its points and breaks the
// chain. A cleared pile adds secPts a whole second left on the clock
// (timeS, plus zoomiesS a Zoomies, plus whatever Golden Bones added: pass the
// run's clock as `clockS`). Pairs after the clock ran out don't count.

export interface RunScore {
  score: number;
  pairs: number;
  comboBest: number;
  cleared: boolean;
  timeLeftS: number;
  base: number;
  bonus: number;
  // ms of each pair still counted (for the race strip).
  trace: number[];
}

export function scoreRun(moves: Move[], cfg: ScoreCfg, opts: { totalPairs?: number; clockS?: number } = {}): RunScore {
  const totalPairs = opts.totalPairs ?? 72;
  let zoomies = 0;
  for (const m of moves) if (m[1] === 'z') zoomies++;
  const clockS = opts.clockS ?? cfg.timeS + zoomies * cfg.zoomiesS;
  const limit = clockS * 1000;
  const won: { t: number; pts: number }[] = [];
  let chain = 0;
  let lastT: number | null = null;
  let comboBest = 0;
  let endT = 0;
  for (const [t, kind] of moves) {
    if (kind === 'm' || kind === 'f') {
      if (t > limit) continue;
      chain = lastT != null && t - lastT <= cfg.comboS * 1000 ? chain + 1 : 0;
      const combo = Math.min(1 + chain, cfg.comboCap);
      comboBest = Math.max(comboBest, combo);
      won.push({ t, pts: cfg.pairPts * combo });
      lastT = t;
      endT = t;
    } else if (kind === 'u') {
      if (won.pop()) {
        chain = 0;
        lastT = null;
      }
    }
  }
  const base = won.reduce((s, w) => s + w.pts, 0);
  const pairs = won.length;
  const cleared = pairs >= totalPairs;
  const timeLeftS = cleared ? Math.max(0, Math.floor((limit - endT) / 1000)) : 0;
  const bonus = cleared ? timeLeftS * cfg.secPts : 0;
  return { score: base + bonus, pairs, comboBest, cleared, timeLeftS, base, bonus, trace: won.map((w) => w.t) };
}

// How many pairs a run (its trace: the ms of each pair) had made by `ms`,
// for the friends' strip.
export function pairsAt(trace: number[], ms: number): number {
  let lo = 0;
  let hi = trace.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (trace[mid] <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
