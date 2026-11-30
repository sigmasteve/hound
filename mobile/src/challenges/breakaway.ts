// Breakaway (Punt, Pass & Kick's "Run" event): a kickoff return through 12
// tacklers in 5 lanes. The server seeds the field (the same for everyone in
// the challenge that day and run number), the phone plays the run live and
// sends the inputs, and the server re-plays them in SQL with exactly these
// rules: change one, change the other (football_run).
//
// The runner starts in the middle lane at yard 0 and runs 1 yard every
// MS_PER_YARD. A tap applies at the yard the runner is on (floor of its
// position): 'L' / 'R' juke a lane, 'S' spins (beats any tackler met in
// the next 2 yards). A tackler REACT yards ahead slides one lane toward
// the runner, once. Meeting one in your lane: a spin beats it, else a
// stiff-arm if any are left, else you're down. Juice is how far you can
// run; LENGTH is the end zone.

export const LANES = 5;
export const START_LANE = 2;
export const LENGTH = 70;
export const REACT = 3;
export const TD_BONUS = 20;
export const MS_PER_YARD = 150;
// The server's limits on the inputs (the phone stops recording past them).
export const MAX_PER_YARD = 3;
export const MAX_INPUTS = 200;

export type BreakawayField = { y: number; lane: number }[];
export type BreakawayAction = 'L' | 'R' | 'S';
export type BreakawayInput = { y: number; a: BreakawayAction };
export type BreakawayEnd = 'tackled' | 'tired' | 'td';
export type BreakawayBroken = { y: number; how: 'spin' | 'stiff' };
export interface BreakawayResult {
  yards: number;
  end: BreakawayEnd;
  broken: BreakawayBroken[];
  score: number;
}
export interface BreakawayKit {
  juice: number;
  spins: number;
  stiffArms: number;
}

function done(yards: number, end: BreakawayEnd, broken: BreakawayBroken[]): BreakawayResult {
  return { yards, end, broken, score: yards + (end === 'td' ? TD_BONUS : 0) };
}

const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0);

// The whole run at once, line for line the spec's pseudo-code (and the
// server's football_run).
export function simulateRun(field: BreakawayField, inputs: BreakawayInput[], { juice, spins, stiffArms }: BreakawayKit): BreakawayResult {
  let lane = START_LANE;
  let spinUntil = -1;
  let spinsLeft = spins;
  let stiffLeft = stiffArms;
  const tacklers = field.map((t) => ({ y: t.y, lane: t.lane, reacted: false, broken: false }));
  const broken: BreakawayBroken[] = [];
  for (let y = 0; y < LENGTH; y++) {
    for (const input of inputs) {
      if (input.y !== y) continue;
      if (input.a === 'L') lane = Math.max(0, lane - 1);
      else if (input.a === 'R') lane = Math.min(LANES - 1, lane + 1);
      else if (input.a === 'S' && spinsLeft > 0 && spinUntil < y) {
        spinsLeft -= 1;
        spinUntil = y + 2;
      }
    }
    const ny = y + 1;
    if (ny > juice) return done(y, 'tired', broken);
    for (const t of tacklers) {
      if (!t.reacted && t.y - ny === REACT) {
        t.lane += sign(lane - t.lane);
        t.reacted = true;
      }
    }
    for (const t of tacklers) {
      if (t.broken || t.y !== ny || t.lane !== lane) continue;
      if (ny <= spinUntil) {
        t.broken = true;
        broken.push({ y: ny, how: 'spin' });
      } else if (stiffLeft > 0) {
        stiffLeft -= 1;
        t.broken = true;
        broken.push({ y: ny, how: 'stiff' });
      } else return done(ny, 'tackled', broken);
    }
    if (ny === LENGTH) return done(LENGTH, 'td', broken);
  }
  // Unreachable: the loop ends at the end zone.
  return done(LENGTH, 'td', broken);
}

// ── The live engine ──────────────────────────────────────────────────
// The same rules a yard at a time, so the screen can play the run as the
// clock goes. stepTo(state, n, inputs) plays every yard below n (the
// runner has reached yard n); inputs for a yard still to come wait. Fed
// the same inputs, it ends exactly as simulateRun does.

export interface RunTackler {
  y: number;
  lane: number;
  // Its lane before it reacted, and the yard the runner reached when it
  // did (null until then), so the screen can slide it across.
  from: number;
  reactedAt: number | null;
  broken: 'spin' | 'stiff' | null;
}

export interface RunState {
  kit: BreakawayKit;
  // The next yard to play: the runner has run every yard below it.
  y: number;
  lane: number;
  spinUntil: number;
  spinsLeft: number;
  stiffLeft: number;
  tacklers: RunTackler[];
  broken: BreakawayBroken[];
  end: BreakawayResult | null;
}

export function startRun(field: BreakawayField, kit: BreakawayKit): RunState {
  return {
    kit,
    y: 0,
    lane: START_LANE,
    spinUntil: -1,
    spinsLeft: kit.spins,
    stiffLeft: kit.stiffArms,
    tacklers: field.map((t) => ({ y: t.y, lane: t.lane, from: t.lane, reactedAt: null, broken: null })),
    broken: [],
    end: null,
  };
}

// The runner's lane and spin with a yard's inputs applied (for yard s.y,
// the one being run now: what the screen shows before the yard is played).
export function applyInputs(
  s: Pick<RunState, 'lane' | 'spinUntil' | 'spinsLeft'>,
  y: number,
  inputs: BreakawayInput[],
): { lane: number; spinUntil: number; spinsLeft: number } {
  let { lane, spinUntil, spinsLeft } = s;
  for (const input of inputs) {
    if (input.y !== y) continue;
    if (input.a === 'L') lane = Math.max(0, lane - 1);
    else if (input.a === 'R') lane = Math.min(LANES - 1, lane + 1);
    else if (input.a === 'S' && spinsLeft > 0 && spinUntil < y) {
      spinsLeft -= 1;
      spinUntil = y + 2;
    }
  }
  return { lane, spinUntil, spinsLeft };
}

// Plays the yards from s.y up to (not including) `upto`; returns a new
// state (s is left as it was), or s itself when there's nothing to play.
export function stepTo(s: RunState, upto: number, inputs: BreakawayInput[]): RunState {
  if (s.end || upto <= s.y) return s;
  const n: RunState = { ...s, tacklers: s.tacklers.map((t) => ({ ...t })), broken: [...s.broken] };
  const finish = (yards: number, end: BreakawayEnd) => {
    n.end = done(yards, end, n.broken);
    return n;
  };
  while (n.y < Math.min(upto, LENGTH)) {
    const y = n.y;
    const a = applyInputs(n, y, inputs);
    n.lane = a.lane;
    n.spinUntil = a.spinUntil;
    n.spinsLeft = a.spinsLeft;
    const ny = y + 1;
    if (ny > n.kit.juice) return finish(y, 'tired');
    n.y = ny;
    for (const t of n.tacklers) {
      if (t.reactedAt == null && t.y - ny === REACT) {
        t.from = t.lane;
        t.lane += sign(n.lane - t.lane);
        t.reactedAt = ny;
      }
    }
    for (const t of n.tacklers) {
      if (t.broken || t.y !== ny || t.lane !== n.lane) continue;
      if (ny <= n.spinUntil) {
        t.broken = 'spin';
        n.broken.push({ y: ny, how: 'spin' });
      } else if (n.stiffLeft > 0) {
        n.stiffLeft -= 1;
        t.broken = 'stiff';
        n.broken.push({ y: ny, how: 'stiff' });
      } else return finish(ny, 'tackled');
    }
    if (ny === LENGTH) return finish(LENGTH, 'td');
  }
  return n;
}

// Whether one more input at yard y is within the server's limits.
export function canAddInput(inputs: BreakawayInput[], y: number): boolean {
  if (!Number.isInteger(y) || y < 0 || y >= LENGTH || inputs.length >= MAX_INPUTS) return false;
  let here = 0;
  for (const i of inputs) if (i.y === y) here++;
  return here < MAX_PER_YARD;
}

// The run in a few words: "Tackled at 31", "Out of juice at 47",
// "TOUCHDOWN!".
export function runResultLine(r: Pick<BreakawayResult, 'yards' | 'end'>): string {
  if (r.end === 'td') return 'TOUCHDOWN!';
  if (r.end === 'tired') return `Out of juice at ${r.yards}`;
  return `Tackled at ${r.yards}`;
}
