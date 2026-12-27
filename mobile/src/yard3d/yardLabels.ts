// Where the yard's labels go (TodayYard). Pure, so a test render can use the
// same rules. Steve, Dec 2026: "do something with the labels, so they appear
// without overwritting, even if they're less characters".
//
// The tags (Move board, Your games, Your hound, a pair streak) sit over their
// things, as placed first. Then each one-line chip tries its own spot (the
// water over the bowl, the training under the shoes, the heart over its stake,
// the rivalry beside its flag) and, if that's taken, the spots around it,
// nearest first, clear of every label already placed and of the things no
// label may cover (the scoreboard, your hound, the bowl, the shoes; the
// world's keepOut()).

export type LabelKey = 'board' | 'games' | 'hound' | 'pair' | 'train' | 'heart' | 'water' | 'team' | 'global' | 'paper';
export type Box = { left: number; top: number; w: number; h: number };
// A placed label: `below` when it went under its thing (its pointer points up).
// `side` when it sits beside it, the thing to that side (a short card has no
// room under the driveway).
export type Placed = Box & { below?: boolean; side?: 'left' | 'right' };

export const TAG_W = 124;
export const TAG_H = 38;
export const CHIP_H = 24;
// The things labelled with a one-line chip rather than a tag.
export const CHIPS = new Set<LabelKey>(['heart', 'water', 'team', 'train', 'paper']);
// The heart's chip is small and quiet (Steve: "present but not obvious").
export const QUIET = new Set<LabelKey>(['heart']);

// A tag's width: wide enough for its words, so nothing's cut off (Steve, Dec
// 2026: "GLOBAL · YO..."). The kicker is 9.5 pt capitals spaced out, the line
// 12.5 pt; 8 a side of padding.
export function tagWidth(kicker: string, line: string, w: number): number {
  const need = Math.max(kicker.length * 7.6, line.length * 7.5) + 20;
  return Math.round(Math.max(96, Math.min(w * 0.62, need)));
}

// Which labels stand in the yard (Steve, Dec 2026, a crowded screenshot: "fewer
// labels, not just moved ones"): four at most. Your hound, Your games and the
// featured Global always, and one of the day's goals: today's training run while
// it's still to do, else the water or the Breathless minutes, whichever is
// nearer done and not done yet. The rest (the Move Board, whose scoreboard says
// the place; a pair streak, the rivalry's flag, the other goals) show their
// label for a while after they're tapped (`peek`). The Daily Sniff's paper
// (0455) stands besides, outside the four, while it's unread: it's the
// day's one thing to tap, and it goes once it's read.
export function standingLabels(o: {
  run: boolean;
  paper?: boolean;
  water: number | null;
  heart: number | null;
  peek?: LabelKey | null;
}): Set<LabelKey> {
  const out = new Set<LabelKey>(['hound', 'games', 'global']);
  const goals: [LabelKey, number][] = [];
  if (o.water != null && o.water < 1) goals.push(['water', o.water]);
  if (o.heart != null && o.heart < 1) goals.push(['heart', o.heart]);
  goals.sort((a, b) => b[1] - a[1]);
  const goal: LabelKey | null = o.run ? 'train' : goals[0]?.[0] ?? null;
  if (goal) out.add(goal);
  if (o.paper) out.add('paper');
  if (o.peek) out.add(o.peek);
  return out;
}

export const overlaps = (a: Box, b: Box, m = 2) => a.left < b.left + b.w + m && b.left < a.left + a.w + m && a.top < b.top + b.h + m && b.top < a.top + a.h + m;

export function chipWidth(k: LabelKey, line: string, w: number): number {
  // The padding and the icon before the words, then the words.
  return Math.min(w * 0.55, (QUIET.has(k) ? 40 : 34) + line.length * (QUIET.has(k) ? 7 : 7.4));
}

export function chipHeight(k: LabelKey): number {
  return QUIET.has(k) ? 20 : CHIP_H;
}

// A chip's own spot, from its thing's label point (the top of the thing).
function home(k: LabelKey, at: { x: number; y: number }, cw: number, ch: number): Box {
  switch (k) {
    case 'water':
      // Over the bowl.
      return { left: at.x - cw / 2, top: at.y - ch - 4, w: cw, h: ch };
    case 'train':
      // Under the shoes (Steve: "should be under the shoes, so it doesnt
      // cover the Hound"): its point is the shoes' foot.
      return { left: at.x - cw / 2, top: at.y + 4, w: cw, h: ch };
    case 'team':
      // Beside the flag, under the pole's top.
      return { left: at.x - 30, top: at.y + 30, w: cw, h: ch };
    case 'paper':
      // Over the paper, nudged right, off the heart.
      return { left: at.x - cw / 2 + 10, top: at.y - ch - 6, w: cw, h: ch };
    default:
      // The heart: over its stake.
      return { left: at.x - cw / 2, top: at.y - ch - 4, w: cw, h: ch };
  }
}

// Steps tried around a chip's spot, nearest first.
const DY = [0, 8, -8, 16, -16, 24, -24, 34, -34, 46, -46, 60, -60];
const DX = [0, -28, 28, -56, 56, -90, 90, -120, 120];
const TRIES = DY.flatMap((dy) => DX.map((dx) => [dx, dy] as const)).sort((a, b) => Math.hypot(a[0] * 0.7, a[1]) - Math.hypot(b[0] * 0.7, b[1]));

// A tag stays by its thing (its pointer still reaches it), never across the
// yard: just over it, else just under it (when the yard says where its foot
// is), else a little higher.
const DX_TAG = [0, -24, 24, -48, 48];
const rows = (dys: number[]) => dys.flatMap((dy) => DX_TAG.map((dx) => [dx, dy] as const));
const TAG_NEAR = rows([0, -10, 10]);
// Under a thing on the driveway there's the labels' switch in the corner, so
// further sideways there.
const TAG_UNDER = [0, 10, 20].flatMap((dy) => [0, -24, 24, -48, 48, -72, -96, -120, -144].map((dx) => [dx, dy] as const));
const TAG_HIGHER = rows([-20, -30, -42]);

export function layoutLabels(o: {
  at: Partial<Record<LabelKey, { x: number; y: number }>>;
  lines: Record<LabelKey, string>;
  kickers?: Partial<Record<LabelKey, string>>;
  // Each thing's front foot on the picture, where the yard knows it.
  foot?: Partial<Record<LabelKey, { x: number; y: number }>>;
  keepOut: Box[];
  w: number;
  h: number;
  top: number;
}): Partial<Record<LabelKey, Placed>> {
  const out: Partial<Record<LabelKey, Placed>> = {};
  const placed: Box[] = [];
  const keys = (Object.keys(o.at) as LabelKey[]).filter((k) => o.lines[k]);
  const min = o.top + 6;
  const clamp = (b: Box): Box => ({
    ...b,
    left: Math.max(6, Math.min(o.w - b.w - 6, b.left)),
    top: Math.max(min, Math.min(o.h - b.h - 6, b.top)),
  });
  // The tags over their things, in this order, each moved to the nearest
  // spot clear of the ones before it (production, Dec 2026: the pair streak's
  // tag sat on Your hound's).
  const tagOrder: LabelKey[] = ['board', 'games', 'hound', 'pair', 'global'];
  for (const k of tagOrder.filter((k) => keys.includes(k) && !CHIPS.has(k))) {
    const at = o.at[k]!;
    const tw = tagWidth(o.kickers?.[k] ?? '', o.lines[k], o.w);
    const b0 = { left: at.x - tw / 2, top: at.y - TAG_H - 8, w: tw, h: TAG_H };
    // Clear of the other tags and of the things (the doghouse's name
    // too: Steve, Dec 2026, "see the name of the Hound, clearly"), else at
    // least of the other tags.
    const ft = o.foot?.[k];
    const under = ft ? { ...b0, left: ft.x - tw / 2, top: ft.y + 8 } : null;
    const tries: [Box, number, number, boolean][] = [
      ...TAG_NEAR.map(([dx, dy]) => [b0, dx, dy, false] as [Box, number, number, boolean]),
      ...(under ? TAG_UNDER.map(([dx, dy]) => [under, dx, dy, true] as [Box, number, number, boolean]) : []),
      ...TAG_HIGHER.map(([dx, dy]) => [b0, dx, dy, false] as [Box, number, number, boolean]),
    ];
    let b: Placed | null = null;
    for (const clearOfThings of [true, false]) {
      for (const [base, dx, dy, below] of tries) {
        const c = clamp({ ...base, left: base.left + dx, top: base.top + dy });
        let place: Placed = c;
        if (below && ft) {
          // Under its thing where it really is under it; clamped up by the
          // card's foot, beside it (lower than its top) with the thing clear
          // to one side; else not here.
          if (c.top >= ft.y) place = { ...c, below: true };
          else if (c.top >= at.y && ft.x >= c.left + c.w) place = { ...c, side: 'right' };
          else if (c.top >= at.y && ft.x <= c.left) place = { ...c, side: 'left' };
          else continue;
        }
        if (!placed.some((p) => overlaps(p, c)) && (!clearOfThings || !o.keepOut.some((p) => overlaps(p, c, 0)))) {
          b = place;
          break;
        }
      }
      if (b) break;
    }
    if (!b) b = clamp(b0);
    out[k] = b;
    placed.push(b);
  }
  // The training's and the water's chips first: they say what to do today.
  const order: LabelKey[] = ['paper', 'train', 'water', 'team', 'heart'];
  for (const k of order.filter((k) => keys.includes(k))) {
    const at = o.at[k]!;
    const cw = chipWidth(k, o.lines[k], o.w);
    const b0 = home(k, at, cw, chipHeight(k));
    let best: Box | null = null;
    for (const [dx, dy] of TRIES) {
      const c = clamp({ ...b0, left: b0.left + dx, top: b0.top + dy });
      if (!placed.some((p) => overlaps(p, c)) && !o.keepOut.some((p) => overlaps(p, c, 0))) {
        best = c;
        break;
      }
    }
    // Nowhere clear: at least clear of the other labels.
    if (!best) {
      for (const [dx, dy] of TRIES) {
        const c = clamp({ ...b0, left: b0.left + dx, top: b0.top + dy });
        if (!placed.some((p) => overlaps(p, c))) {
          best = c;
          break;
        }
      }
    }
    const b = best ?? clamp(b0);
    out[k] = b;
    placed.push(b);
  }
  return out;
}

// A number for a chip: "420", "9,875", "14.5k", "120k".
export function compact(n: number): string {
  const a = Math.abs(n);
  if (a < 10_000) return n.toLocaleString();
  if (a < 100_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${Math.round(n / 1000)}k`;
}

// A side's name for a chip: the first word, up to 10 letters ("ATL Runners"
// is "ATL").
export function shortName(s: string): string {
  if (s.length <= 8) return s;
  const first = s.split(/\s+/)[0] ?? s;
  return first.length <= 10 ? first : `${first.slice(0, 9)}…`;
}
