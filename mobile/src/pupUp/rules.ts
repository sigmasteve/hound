// Pup Up's rules (0449): the board, the swipe, the drops, the squirrel and the
// bag. The server replays every try with the same rules (pup_replay and its
// helpers in 0449_pup_up.sql), so change them together.
//
// The board is 16 cells, row by row from the top left. A cell holds 0 (empty),
// a level on your hound's ladder (1 Kibble ... 11 Golden Bone, 12 Moon Hound)
// or SQUIRREL. A swipe slides every tile as far as it goes that way; two of the
// same level that meet merge into the next level up (once a swipe each) and
// score that level's points (2 to the level). The squirrel doesn't move or
// merge: tiles stop against it. A merge next to it chases it off (+chase_pts);
// otherwise it leaves on its own after squirrel_stay swipes. After every swipe
// that changes the board, one tile drops into an empty cell: a Kibble, one in
// ten a Treat, and every squirrel_every-th drop a squirrel (when none is out
// and four cells are free). The drops come from one seeded generator, so a
// try's seed gives everyone the same drops for the same swipes.

export const SQUIRREL = -1;
export const MAX_LEVEL = 12;
export const GOLDEN = 11;

export type PupRules = {
  squirrel_every: number;
  squirrel_stay: number;
  chase_pts: number;
};
export const DEFAULT_RULES: PupRules = { squirrel_every: 40, squirrel_stay: 25, chase_pts: 200 };

export const LADDER = [
  '',
  'Kibble',
  'Treat',
  'Biscuit',
  'Bone',
  'Ball',
  'Frisbee',
  'Squeaky',
  'Leash',
  'Collar',
  'Doghouse',
  'Golden Bone',
  'Moon Hound',
] as const;

export const pointsFor = (level: number) => 2 ** level;

// An LCG mod 2^31 (bone_next's), multiplied in two halves so no number passes
// 2^53: (s × a) mod 2^31 with a = hi × 2^16 + lo.
const A_HI = 1103515245 >>> 16; // 16838
const A_LO = 1103515245 & 0xffff; // 20077
const M = 2147483648;
export function nextRng(s: number): number {
  const lo = (s * A_LO) % M;
  const hi = (((s * A_HI) % 32768) * 65536) % M;
  return (lo + hi + 12345) % M;
}

export type Dir = 0 | 1 | 2 | 3; // up, right, down, left

export type PupState = {
  board: number[];
  score: number;
  rng: number;
  drops: number; // drops so far
  sqAge: number; // swipes since the squirrel came
  chased: number;
  peak: number; // the highest level reached this try (never taken back)
  swipes: number;
};

export type Step = { from: number; to: number; merged: boolean };

// The cells of each line, from the edge tiles slide toward.
export function lines(dir: Dir): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < 4; i++) {
    if (dir === 0) out.push([i, i + 4, i + 8, i + 12]);
    else if (dir === 2) out.push([i + 12, i + 8, i + 4, i]);
    else if (dir === 3) out.push([4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 3]);
    else out.push([4 * i + 3, 4 * i + 2, 4 * i + 1, 4 * i]);
  }
  return out;
}

// Slide the board one way. Gives the new board, the points the merges made,
// the cells where a merge landed, and each tile's step (for the picture).
export function slide(board: number[], dir: Dir): { board: number[]; gained: number; mergedAt: number[]; steps: Step[]; changed: boolean } {
  const b = board.slice();
  let gained = 0;
  const mergedAt: number[] = [];
  const steps: Step[] = [];
  for (const line of lines(dir)) {
    // Split the line at the squirrel: each part slides on its own.
    let seg: number[] = [];
    const segs: number[][] = [];
    for (const cell of line) {
      if (board[cell] === SQUIRREL) {
        segs.push(seg);
        seg = [];
      } else seg.push(cell);
    }
    segs.push(seg);
    for (const s of segs) {
      let w = 0; // where the next tile lands
      let lastLevel = 0; // the level at s[w-1], if it can still merge
      for (const cell of s) {
        const v = board[cell];
        if (v <= 0) continue;
        if (lastLevel === v && v < MAX_LEVEL) {
          const to = s[w - 1];
          b[to] = v + 1;
          gained += pointsFor(v + 1);
          mergedAt.push(to);
          steps.push({ from: cell, to, merged: true });
          lastLevel = 0;
        } else {
          const to = s[w];
          b[to] = v;
          steps.push({ from: cell, to, merged: false });
          lastLevel = v;
          w++;
        }
      }
      for (let k = w; k < s.length; k++) b[s[k]] = 0;
    }
  }
  const changed = b.some((v, i) => v !== board[i]);
  return { board: b, gained, mergedAt, steps, changed };
}

export function canMove(board: number[]): boolean {
  for (let i = 0; i < 16; i++) {
    const v = board[i];
    if (v === 0) return true;
    if (v <= 0 || v >= MAX_LEVEL) continue;
    if (i % 4 < 3 && board[i + 1] === v) return true;
    if (i < 12 && board[i + 4] === v) return true;
  }
  return false;
}

const neighbours = (i: number) => [i % 4 > 0 ? i - 1 : -1, i % 4 < 3 ? i + 1 : -1, i - 4, i + 4].filter((n) => n >= 0 && n < 16);

// One drop: a Kibble or Treat (or a squirrel) into an empty cell.
export function drop(st: PupState, rules: PupRules): { st: PupState; at: number } {
  const empties: number[] = [];
  st.board.forEach((v, i) => v === 0 && empties.push(i));
  if (empties.length === 0) return { st, at: -1 };
  const rng = nextRng(st.rng);
  const at = empties[rng % empties.length];
  const board = st.board.slice();
  const squirrelOut = board.includes(SQUIRREL);
  const squirrelTurn = rules.squirrel_every > 0 && st.drops % rules.squirrel_every === rules.squirrel_every - 1;
  let sqAge = st.sqAge;
  if (squirrelTurn && !squirrelOut && empties.length >= 4) {
    board[at] = SQUIRREL;
    sqAge = 0;
  } else {
    board[at] = Math.floor(rng / 256) % 10 === 0 ? 2 : 1;
  }
  return { st: { ...st, board, rng, drops: st.drops + 1, sqAge }, at };
}

export function startState(seed: number, rules: PupRules): PupState {
  let st: PupState = { board: new Array(16).fill(0), score: 0, rng: seed % M, drops: 0, sqAge: 0, chased: 0, peak: 1, swipes: 0 };
  st = drop(st, rules).st;
  st = drop(st, rules).st;
  return { ...st, peak: Math.max(1, ...st.board) };
}

export type SwipeResult = { st: PupState; steps: Step[]; mergedAt: number[]; chasedAt: number; dropAt: number; left: boolean };

// A swipe: slide, the squirrel chased off or leaving, then the drop. Null when
// nothing would move (not a move: the phone never sends it).
export function swipe(st: PupState, dir: Dir, rules: PupRules): SwipeResult | null {
  const s = slide(st.board, dir);
  if (!s.changed) return null;
  const board = s.board;
  let score = st.score + s.gained;
  let chased = st.chased;
  let sqAge = st.sqAge;
  let chasedAt = -1;
  let left = false;
  const sq = board.indexOf(SQUIRREL);
  if (sq >= 0) {
    if (s.mergedAt.some((m) => neighbours(sq).includes(m))) {
      board[sq] = 0;
      score += rules.chase_pts;
      chased++;
      chasedAt = sq;
    } else {
      sqAge++;
      if (sqAge >= rules.squirrel_stay) {
        board[sq] = 0;
        left = true;
      }
    }
  }
  const d = drop({ ...st, board, score, chased, sqAge, swipes: st.swipes + 1 }, rules);
  const peak = Math.max(st.peak, ...d.st.board);
  return { st: { ...d.st, peak }, steps: s.steps, mergedAt: s.mergedAt, chasedAt, dropAt: d.at, left };
}

// Fetch: your hound takes one tile (or the squirrel) away. No drop.
export function fetchTile(st: PupState, cell: number): PupState | null {
  if (cell < 0 || cell > 15 || st.board[cell] === 0) return null;
  const board = st.board.slice();
  const wasSquirrel = board[cell] === SQUIRREL;
  board[cell] = 0;
  return { ...st, board, sqAge: wasSquirrel ? 0 : st.sqAge };
}

// Swap: two tiles change places. No drop.
export function swapTiles(st: PupState, a: number, b: number): PupState | null {
  if (a === b || a < 0 || b < 0 || a > 15 || b > 15) return null;
  if (st.board[a] <= 0 || st.board[b] <= 0) return null;
  const board = st.board.slice();
  [board[a], board[b]] = [board[b], board[a]];
  return { ...st, board };
}

// The move log the server replays: [t_ms, 's', dir] a swipe, [t_ms, 'u'] a
// Rewind (takes back the last swipe, Fetch or Swap), [t_ms, 'f', cell] a
// Fetch, [t_ms, 'w', a, b] a Swap.
export type Move = [number, 's', Dir] | [number, 'u'] | [number, 'f', number] | [number, 'w', number, number];

export const UNDO_DEPTH = 10;

// Replay a log from the seed, as the server does: the state, the special-ups
// used, and null if any move is one the rules don't allow.
export function replay(
  seed: number,
  moves: Move[],
  rules: PupRules,
): { st: PupState; used: { rewind: number; fetch: number; swap: number }; history: PupState[] } | null {
  let st = startState(seed, rules);
  const history: PupState[] = [];
  const used = { rewind: 0, fetch: 0, swap: 0 };
  for (const m of moves) {
    if (m[1] === 's') {
      const r = swipe(st, m[2], rules);
      if (!r) return null;
      history.push(st);
      st = r.st;
    } else if (m[1] === 'u') {
      const prev = history.pop();
      if (!prev) return null;
      st = { ...prev, peak: Math.max(prev.peak, st.peak) };
      used.rewind++;
    } else if (m[1] === 'f') {
      const r = fetchTile(st, m[2]);
      if (!r) return null;
      history.push(st);
      st = r;
      used.fetch++;
    } else {
      const r = swapTiles(st, m[2], m[3]);
      if (!r) return null;
      history.push(st);
      st = r;
      used.swap++;
    }
    if (history.length > UNDO_DEPTH) history.shift();
  }
  return { st, used, history };
}
