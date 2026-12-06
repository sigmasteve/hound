// Breakaway, the Global of its own (0334, kind 'breakaway'): a kickoff
// return through 12 tacklers in 5 lanes, with two blockers, water bottles
// and hurdles (Punt, Pass & Kick's run is challenges/breakaway.ts, and
// stays as it was). The server seeds the field (the same for everyone that
// day and run number), the phone plays the run live and sends the moves,
// and the server plays them again with exactly these rules
// (breakaway_sim): change one, change the other.
//
// The runner starts in the middle lane at yard 0 and runs 1 yard every
// MS_PER_YARD. A move applies at the yard the runner is on: 'L' / 'R' juke
// a lane, 'S' spins (beats anything met in the next 2 yards), 'H' hurdles
// (clears a diving tackler met in the next yard). A tackler REACT yards
// ahead slides one lane toward the runner, once. Meeting one in your lane:
// a fresh blocker in that lane takes it, else a spin, else a hurdle (a
// diver), else a stiff-arm (one standing), else you're down. A water
// bottle in your lane adds bottle yards of juice, a tackler beaten beat
// yards. Juice is how far you can run; LENGTH is the end zone.

export const LANES = 5;
export const START_LANE = 2;
export const LENGTH = 70;
export const REACT = 3;
export const TD_BONUS = 20;
export const MS_PER_YARD = 150;
// The blockers lead you out in these lanes (0-4).
export const BLOCKER_LANES = [1, 3] as const;
// The server's limits on the moves (the phone stops recording past them).
export const MAX_PER_YARD = 3;
export const MAX_INPUTS = 200;

export type BkTackler = { y: number; lane: number; dive: boolean };
export type BkBottle = { y: number; lane: number };
export type BkField = { tacklers: BkTackler[]; bottles: BkBottle[] };
export type BkAction = 'L' | 'R' | 'S' | 'H';
export type BkInput = { y: number; a: BkAction };
export type BkEnd = 'tackled' | 'tired' | 'td';
export type BkHow = 'block' | 'spin' | 'hurdle' | 'stiff';
export type BkBroken = { y: number; lane: number; how: BkHow };
export interface BkResult {
  yards: number;
  end: BkEnd;
  broken: BkBroken[];
  bottles: number;
  juice: number;
  score: number;
}
export interface BkKit {
  juice: number;
  spins: number;
  stiffArms: number;
  hurdles: number;
  bottleYards: number;
  beatYards: number;
}

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);

// ── The live engine ──────────────────────────────────────────────────
// The rules a yard at a time, so the screen can play the run as the clock
// goes. stepTo(state, n, inputs) plays every yard below n; moves for a
// yard still to come wait. simulateRun is the same engine run to the end.

export interface BkRunTackler extends BkTackler {
  // Its lane before it reacted, and the yard the runner reached when it
  // did (null until then), so the screen can slide it across.
  from: number;
  reactedAt: number | null;
  broken: BkHow | null;
}

export interface BkRunState {
  kit: BkKit;
  // The next yard to play: the runner has run every yard below it.
  y: number;
  lane: number;
  juice: number;
  spinUntil: number;
  hurdleUntil: number;
  spinsLeft: number;
  stiffLeft: number;
  hurdlesLeft: number;
  // Each blocker: still fresh, or the yard it made its block.
  blockers: { lane: number; usedAt: number | null }[];
  tacklers: BkRunTackler[];
  bottles: (BkBottle & { takenAt: number | null })[];
  broken: BkBroken[];
  got: number;
  end: BkResult | null;
}

export function startRun(field: BkField, kit: BkKit): BkRunState {
  return {
    kit,
    y: 0,
    lane: START_LANE,
    juice: kit.juice,
    spinUntil: -1,
    hurdleUntil: -1,
    spinsLeft: kit.spins,
    stiffLeft: kit.stiffArms,
    hurdlesLeft: kit.hurdles,
    blockers: BLOCKER_LANES.map((lane) => ({ lane, usedAt: null })),
    tacklers: field.tacklers.map((t) => ({ ...t, dive: !!t.dive, from: t.lane, reactedAt: null, broken: null })),
    bottles: field.bottles.map((b) => ({ ...b, takenAt: null })),
    broken: [],
    got: 0,
    end: null,
  };
}

type Moves = Pick<BkRunState, 'lane' | 'spinUntil' | 'spinsLeft' | 'hurdleUntil' | 'hurdlesLeft'>;

// The runner's lane, spin and hurdle with a yard's moves applied (for yard
// s.y, the one being run now: what the screen shows before it's played).
export function applyInputs(s: Moves, y: number, inputs: BkInput[]): Moves {
  let { lane, spinUntil, spinsLeft, hurdleUntil, hurdlesLeft } = s;
  for (const input of inputs) {
    if (input.y !== y) continue;
    if (input.a === 'L') lane = Math.max(0, lane - 1);
    else if (input.a === 'R') lane = Math.min(LANES - 1, lane + 1);
    else if (input.a === 'S' && spinsLeft > 0 && spinUntil < y) {
      spinsLeft -= 1;
      spinUntil = y + 2;
    } else if (input.a === 'H' && hurdlesLeft > 0 && hurdleUntil < y) {
      hurdlesLeft -= 1;
      hurdleUntil = y + 1;
    }
  }
  return { lane, spinUntil, spinsLeft, hurdleUntil, hurdlesLeft };
}

function done(n: BkRunState, yards: number, end: BkEnd): BkRunState {
  n.end = { yards, end, broken: n.broken, bottles: n.got, juice: n.juice, score: yards + (end === 'td' ? TD_BONUS : 0) };
  return n;
}

// Plays the yards from s.y up to (not including) `upto`; returns a new
// state (s is left as it was), or s itself when there's nothing to play.
export function stepTo(s: BkRunState, upto: number, inputs: BkInput[]): BkRunState {
  if (s.end || upto <= s.y) return s;
  const n: BkRunState = {
    ...s,
    blockers: s.blockers.map((b) => ({ ...b })),
    tacklers: s.tacklers.map((t) => ({ ...t })),
    bottles: s.bottles.map((b) => ({ ...b })),
    broken: [...s.broken],
  };
  while (n.y < Math.min(upto, LENGTH)) {
    const y = n.y;
    Object.assign(n, applyInputs(n, y, inputs));
    const ny = y + 1;
    if (ny > n.juice) return done(n, y, 'tired');
    n.y = ny;
    for (const b of n.bottles) {
      if (b.takenAt == null && b.y === ny && b.lane === n.lane) {
        b.takenAt = ny;
        n.got += 1;
        n.juice += n.kit.bottleYards;
      }
    }
    for (const t of n.tacklers) {
      if (t.reactedAt == null && t.y - ny === REACT) {
        t.from = t.lane;
        t.lane += sign(n.lane - t.lane);
        t.reactedAt = ny;
      }
    }
    for (const t of n.tacklers) {
      if (t.broken || t.y !== ny || t.lane !== n.lane) continue;
      let how: BkHow | null = null;
      const blocker = n.blockers.find((b) => b.lane === n.lane && b.usedAt == null);
      if (blocker) {
        blocker.usedAt = ny;
        how = 'block';
      } else if (ny <= n.spinUntil) how = 'spin';
      else if (t.dive && ny <= n.hurdleUntil) how = 'hurdle';
      else if (!t.dive && n.stiffLeft > 0) {
        n.stiffLeft -= 1;
        how = 'stiff';
      }
      if (!how) return done(n, ny, 'tackled');
      t.broken = how;
      n.juice += n.kit.beatYards;
      n.broken.push({ y: ny, lane: n.lane, how });
    }
    if (ny === LENGTH) return done(n, LENGTH, 'td');
  }
  return n;
}

// The whole run at once (the server's breakaway_sim).
export function simulateRun(field: BkField, inputs: BkInput[], kit: BkKit): BkResult {
  return stepTo(startRun(field, kit), LENGTH + 1, inputs).end!;
}

// Whether one more move at yard y is within the server's limits.
export function canAddInput(inputs: BkInput[], y: number): boolean {
  if (!Number.isInteger(y) || y < 0 || y >= LENGTH || inputs.length >= MAX_INPUTS) return false;
  let here = 0;
  for (const i of inputs) if (i.y === y) here++;
  return here < MAX_PER_YARD;
}

// The run in a few words: "Tackled at 31", "Out of juice at 47",
// "TOUCHDOWN!".
export function bkResultLine(r: Pick<BkResult, 'yards' | 'end'>): string {
  if (r.end === 'td') return 'TOUCHDOWN!';
  if (r.end === 'tired') return `Out of juice at ${r.yards}`;
  return `Tackled at ${r.yards}`;
}

export const HOW_WORD: Record<BkHow, string> = {
  block: 'Blocked!',
  spin: 'Spin!',
  hurdle: 'Hurdled!',
  stiff: 'Stiff-arm!',
};
