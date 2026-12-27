import { applyInputs, LANES, type BreakawayInput, type RunState } from '../challenges/breakaway';
import type { BkRules, BkRunState } from '../challenges/breakawayRun';
import type { BkView } from './useBkRun';

// In 3D (Steve, Dec 2026: "breakthrough on PPK is still 2D, while
// everything else is 3D"): Breakaway's own stadium (breakaway/bkWorld.ts,
// behind Breakaway3D's lazy require) draws this run. PPK's rules are the
// standalone game's with nothing extra on the field: 5 lanes, no blockers,
// no bottles, no one diving low, so the world is handed this engine's state
// in its shape (asBkView) and draws only what's there. The rules and the
// inputs stay breakaway.ts's (football_sim): only the picture changes.
const PPK_RULES: BkRules = { v: 1, lanes: LANES, start: 2, blockers: [] };

const BURST_MS = 800; // as BreakawayRun's: a broken tackle's word

// This run (breakaway.ts's state) as Breakaway's 3D world reads it: the
// same tacklers and moves, with no blockers, bottles, hurdles or laterals.
export function asBkView(
  r: RunState,
  inputs: BreakawayInput[],
  phase: 'ready' | 'run' | 'over',
  pos: number,
  shownLane: number,
  breakAt: Record<number, number>,
  endAt: number,
): BkView {
  const now = Date.now();
  const kit = { juice: r.kit.juice, spins: r.kit.spins, stiffArms: r.kit.stiffArms, hurdles: 0, bottleYards: 0, beatYards: 0 };
  const lanes: Record<number, number> = {};
  r.tacklers.forEach((t) => {
    if (t.broken) lanes[t.y] = t.lane;
  });
  const broken = r.broken.map((b) => ({ y: b.y, lane: lanes[b.y] ?? r.lane, how: b.how }));
  const end = r.end ? { yards: r.end.yards, end: r.end.end, broken, bottles: 0, juice: kit.juice, score: r.end.score } : null;
  const s: BkRunState = {
    kit,
    rules: PPK_RULES,
    y: r.y,
    lane: r.lane,
    juice: kit.juice,
    spinUntil: r.spinUntil,
    hurdleUntil: -1,
    spinsLeft: r.spinsLeft,
    stiffLeft: r.stiffLeft,
    hurdlesLeft: 0,
    pitchesLeft: 0,
    blockers: [],
    tacklers: r.tacklers.map((t) => ({ ...t, dive: false })),
    bottles: [],
    broken,
    got: 0,
    end,
  };
  const a = applyInputs(r, r.y, inputs);
  const pending = { lane: a.lane, spinUntil: a.spinUntil, spinsLeft: a.spinsLeft, hurdleUntil: -1, hurdlesLeft: 0, pitchesLeft: 0, juice: kit.juice };
  const spinUntil = r.end ? r.spinUntil : a.spinUntil;
  const spinning = phase !== 'ready' && spinUntil >= 0 && pos >= spinUntil - 2 && pos < spinUntil + 0.6;
  let word: { text: string; key: number } | null = null;
  for (const [i, at0] of Object.entries(breakAt)) {
    const t = r.tacklers[Number(i)];
    if (t?.broken && now - at0 < BURST_MS && (!word || at0 > word.key)) word = { text: t.broken === 'spin' ? 'SPIN!' : 'STIFF-ARM!', key: at0 };
  }
  return {
    phase,
    pos,
    shownLane,
    s,
    pending,
    rules: PPK_RULES,
    trailer: 0,
    pitch: null,
    spinning,
    hurdling: -1,
    word,
    beatenAt: breakAt,
    takenAt: {},
    now,
    end,
    endAt,
    juiceLeft: Math.max(0, kit.juice - Math.min(pos, kit.juice)),
  };
}
