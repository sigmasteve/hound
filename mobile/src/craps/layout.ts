// Hound Craps' felt (0417): where every bet sits on the 3D table, in table
// units. Pure: no three.js here, so a screen can import it.
//
// Feet, the felt's near edge (the shooter's end) at z = 0, its far end (the
// back wall the dice bounce off) at z = FELT.l, the middle of the table at
// x = 0 with +x to the SHOOTER'S RIGHT (crapsWorld.ts turns that into three's
// axes, where looking down +z puts +x on the left). A spot's x, z is its
// middle and w, d its size across and along the table; `chip` is where its
// stack sits when that isn't the middle (off the words). Near to far: the
// odds strip, PASS LINE, DON'T PASS BAR, FIELD, COME, the numbers row (DON'T
// COME, 4 5 SIX 8 NINE 10, each box holding its moved come bet near, the
// place bet on the number and the moved don't come bet far), the puck's row,
// the proposition box in the middle, then the felt the dice land on.

import type { BetId } from './rules';

export type { BetId };

export type PointNum = 4 | 5 | 6 | 8 | 9 | 10;
export const POINT_NUMS: PointNum[] = [4, 5, 6, 8, 9, 10];

// A come or don't come bet once the dealer has moved it to its number.
export type MovedId = `come_${PointNum}` | `dontcome_${PointNum}`;
export type SpotId = BetId | MovedId;

export interface Spot {
  x: number;
  z: number;
  w: number;
  d: number;
  label: string;
  // Where the chips stack, when not the middle.
  chip?: { x: number; z: number };
}

// The felt inside the rail, and the rail round it.
export const FELT = { w: 6.4, l: 10.6 } as const;
export const RAIL = { w: 0.62, top: 0.6 } as const;

// Box edges across the felt.
const X0 = -3.0;
const X1 = 3.0;

const box = (x0: number, x1: number, z0: number, z1: number, label: string, chip?: { x: number; z: number }): Spot => ({
  x: (x0 + x1) / 2,
  z: (z0 + z1) / 2,
  w: x1 - x0,
  d: z1 - z0,
  label,
  ...(chip ? { chip } : {}),
});

// Rows, near to far (z).
export const ROWS = {
  odds: [0.12, 0.58],
  pass: [0.62, 1.48],
  dontpass: [1.52, 2.08],
  field: [2.12, 3.38],
  come: [3.42, 4.58],
  numbers: [4.62, 6.18],
  // Inside a number box: the moved come bet (near), the number with its
  // place bet, the moved don't come bet (far).
  numCome: [4.62, 5.08],
  numDont: [5.86, 6.18],
  puck: 6.42,
  prop: [6.72, 9.12],
} as const;

// The numbers row: the DON'T COME box on the left, then six boxes.
const DC_X: [number, number] = [X0, -2.05];
const NUM_X0 = -2.0;
const NUM_W = (X1 - NUM_X0) / 6;
export const numX = (n: PointNum) => NUM_X0 + NUM_W * (POINT_NUMS.indexOf(n) + 0.5);
export const NUM_WORD: Record<PointNum, string> = { 4: '4', 5: '5', 6: 'SIX', 8: '8', 9: 'NINE', 10: '10' };

const place = (n: PointNum): Spot => {
  const x = numX(n);
  return box(x - NUM_W / 2 + 0.02, x + NUM_W / 2 - 0.02, ROWS.numbers[0], ROWS.numbers[1], `PLACE ${n}`, { x: x + 0.15, z: 5.22 });
};

// The proposition box: x within ±PROP_HW, rows near to far.
export const PROP_HW = 1.75;
const PR = { craps: [6.72, 7.16], one: [7.16, 7.64], hardA: [7.64, 8.16], hardB: [8.16, 8.68], seven: [8.68, 9.12] } as const;
const third = (PROP_HW * 2) / 3;

export const SPOTS: Record<BetId, Spot> = {
  pass_odds: box(X0, -0.05, ROWS.odds[0], ROWS.odds[1], 'PASS ODDS', { x: -2.35, z: 0.35 }),
  dont_odds: box(0.05, X1, ROWS.odds[0], ROWS.odds[1], "DON'T ODDS", { x: 2.35, z: 0.35 }),
  pass: box(X0, X1, ROWS.pass[0], ROWS.pass[1], 'PASS LINE', { x: -2.35, z: 1.05 }),
  dontpass: box(X0, X1, ROWS.dontpass[0], ROWS.dontpass[1], "DON'T PASS BAR", { x: 2.35, z: 1.8 }),
  field: box(X0, X1, ROWS.field[0], ROWS.field[1], 'FIELD', { x: -1.55, z: 2.42 }),
  come: box(X0, X1, ROWS.come[0], ROWS.come[1], 'COME', { x: -2.35, z: 4.0 }),
  dontcome: box(DC_X[0], DC_X[1], ROWS.numbers[0], ROWS.numbers[1], "DON'T COME", { x: (DC_X[0] + DC_X[1]) / 2, z: 4.84 }),
  place_4: place(4),
  place_5: place(5),
  place_6: place(6),
  place_8: place(8),
  place_9: place(9),
  place_10: place(10),
  anycraps: box(-PROP_HW, PROP_HW, PR.craps[0], PR.craps[1], 'ANY CRAPS', { x: 1.3, z: 6.94 }),
  aces: box(-PROP_HW, -PROP_HW + third, PR.one[0], PR.one[1], 'ACES', { x: -PROP_HW + third / 2 + 0.33, z: 7.4 }),
  yo: box(-PROP_HW + third, PROP_HW - third, PR.one[0], PR.one[1], 'YO 11', { x: 0.33, z: 7.4 }),
  boxcars: box(PROP_HW - third, PROP_HW, PR.one[0], PR.one[1], 'BOXCARS', { x: PROP_HW - third / 2 + 0.33, z: 7.4 }),
  hard_6: box(-PROP_HW, 0, PR.hardA[0], PR.hardA[1], 'HARD 6', { x: -0.22, z: 7.9 }),
  hard_8: box(0, PROP_HW, PR.hardA[0], PR.hardA[1], 'HARD 8', { x: 1.53, z: 7.9 }),
  hard_4: box(-PROP_HW, 0, PR.hardB[0], PR.hardB[1], 'HARD 4', { x: -0.22, z: 8.42 }),
  hard_10: box(0, PROP_HW, PR.hardB[0], PR.hardB[1], 'HARD 10', { x: 1.53, z: 8.42 }),
  any7: box(-PROP_HW, PROP_HW, PR.seven[0], PR.seven[1], 'ANY 7', { x: 1.3, z: 8.9 }),
};

export const BET_SPOTS = Object.keys(SPOTS) as BetId[];

const moved = (): Record<MovedId, Spot> => {
  const out = {} as Record<MovedId, Spot>;
  for (const n of POINT_NUMS) {
    const x = numX(n);
    out[`come_${n}`] = box(x - NUM_W / 2 + 0.02, x + NUM_W / 2 - 0.02, ROWS.numCome[0], ROWS.numCome[1], `COME ${n}`, { x: x - 0.12, z: 4.85 });
    out[`dontcome_${n}`] = box(x - NUM_W / 2 + 0.02, x + NUM_W / 2 - 0.02, ROWS.numDont[0], ROWS.numDont[1], `DON'T COME ${n}`, { x: x + 0.12, z: 6.02 });
  }
  return out;
};

export const MOVED_SPOTS: Record<MovedId, Spot> = moved();
export const ALL_SPOTS: Record<SpotId, Spot> = { ...SPOTS, ...MOVED_SPOTS };

// Where a spot's chips stack.
export function chipAt(id: SpotId): { x: number; z: number } {
  const s = ALL_SPOTS[id];
  return s.chip ?? { x: s.x, z: s.z };
}

// The puck: OFF in the DON'T COME box, ON just past its number's box.
export const PUCK = {
  r: 0.22,
  off: { x: (DC_X[0] + DC_X[1]) / 2, z: 5.9 },
  on: Object.fromEntries(POINT_NUMS.map((n) => [n, { x: numX(n), z: ROWS.puck }])) as Record<PointNum, { x: number; z: number }>,
};

// The bet spot under a point of the felt (table units), or null. Moved come
// bets aren't bets you place, so a tap anywhere in a number's box is its
// place bet.
export function spotAt(x: number, z: number): BetId | null {
  for (const id of BET_SPOTS) {
    const s = SPOTS[id];
    if (Math.abs(x - s.x) <= s.w / 2 && Math.abs(z - s.z) <= s.d / 2) return id;
  }
  return null;
}

// ── Chips ──
// Red 5, green 25, black 100, purple 500; a white 1 only for the odd
// change a payout leaves (3 to 2 on 25 is 37).
export const CHIPS = [500, 100, 25, 5, 1] as const;

export function chipColor(value: number): string {
  if (value >= 500) return '#6b3fb8';
  if (value >= 100) return '#1c1c22';
  if (value >= 25) return '#1f8a4c';
  if (value >= 5) return '#c8322f';
  return '#f1efe8';
}

// The chips for an amount, the biggest first (the bottom of the stack), at
// most `max` of them (a stack that would be taller keeps its biggest).
export function chipsFor(amount: number, max = 20): number[] {
  const out: number[] = [];
  let left = Math.max(0, Math.floor(amount));
  for (const v of CHIPS) {
    while (left >= v && out.length < max) {
      out.push(v);
      left -= v;
    }
  }
  return out;
}
