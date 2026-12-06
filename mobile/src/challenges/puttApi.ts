import { supabase } from '../lib/supabase';

// Putt-Putt (0330_puttputt_kind.sql, 0331_putt_putt.sql): a Global Hound
// Challenge on an 18-hole mini golf course in 3D (Steve, Dec 2026: "the
// incentive to upgrade to 1.3.0"). Six themes of three holes: the Backyard,
// the Park, the Beach, Snow, the Farm and the Kennel at night; par 51. The
// first hole each day is free and every 2,000 Move points opens another, 3
// a day at most, or as many as Move points open when the game is Unlimited.
// The server rolls every putt (putt_sim) and sends back its path; the app
// only draws the hole it's sent and plays the path back.

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireClient().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

const num = (v: unknown) => Number(v ?? 0);
const numOrNull = (v: unknown) => (v == null ? null : Number(v));
const pt = (v: any): [number, number] => [num(v?.[0]), num(v?.[1])];

export type PuttTheme = 'yard' | 'park' | 'beach' | 'snow' | 'farm' | 'kennel';

export const THEME_NAMES: Record<PuttTheme, string> = {
  yard: 'the Backyard',
  park: 'the Park',
  beach: 'the Beach',
  snow: 'Snow',
  farm: 'the Farm',
  kennel: 'the Kennel at night',
};

// A hole as the server sends it: x across, z from the tee end, in metres.
export interface PuttHole {
  n: number;
  name: string;
  theme: PuttTheme;
  par: number;
  tee: [number, number];
  cup: [number, number];
  outline: [number, number][];
  walls: [[number, number], [number, number]][];
  bumpers: [number, number, number][];
  sand: [number, number, number, number][];
  water: [number, number, number, number][];
  slopes: { r: [number, number, number, number]; a: [number, number] }[];
  tunnels: { in: [number, number]; out: [number, number]; dir: number }[];
  windmill: { x: number; z: number; w: number; rot: number } | null;
  props: { k: string; x?: number; z?: number; rot?: number }[];
  path: [number, number][];
  mud: boolean;
}

export function toHole(h: any): PuttHole | null {
  if (!h) return null;
  const rect = (r: any): [number, number, number, number] => [num(r[0]), num(r[1]), num(r[2]), num(r[3])];
  return {
    n: num(h.n),
    name: String(h.name ?? ''),
    theme: (h.theme ?? 'yard') as PuttTheme,
    par: num(h.par),
    tee: pt(h.tee),
    cup: pt(h.cup),
    outline: (h.outline ?? []).map(pt),
    walls: (h.walls ?? []).map((w: any) => [pt(w[0]), pt(w[1])]),
    bumpers: (h.bumpers ?? []).map((b: any) => [num(b[0]), num(b[1]), num(b[2])]),
    sand: (h.sand ?? []).map(rect),
    water: (h.water ?? []).map(rect),
    slopes: (h.slopes ?? []).map((s: any) => ({ r: rect(s.r), a: pt(s.a) })),
    tunnels: (h.tunnels ?? []).map((t: any) => ({ in: pt(t.in), out: pt(t.out), dir: num(t.dir) })),
    windmill: h.windmill ? { x: num(h.windmill.x), z: num(h.windmill.z), w: num(h.windmill.w), rot: num(h.windmill.rot) } : null,
    props: (h.props ?? []).map((p: any) => ({ k: String(p.k), x: numOrNull(p.x) ?? undefined, z: numOrNull(p.z) ?? undefined, rot: numOrNull(p.rot) ?? undefined })),
    path: (h.path ?? []).map(pt),
    mud: !!h.mud,
  };
}

export interface PuttCardHole {
  n: number;
  name: string;
  par: number;
  theme: PuttTheme;
  strokes: number | null;
  done: boolean;
  pickedUp: boolean;
}

export interface PuttPrizes {
  places: number[];
  top10: number;
  ace: number;
}

export interface PuttState {
  day: string;
  dayNo: number;
  days: number;
  joined: boolean;
  started: boolean;
  over: boolean;
  counts: 'steps' | 'move';
  unlimited: boolean;
  perHole: number;
  points: number;
  startedToday: number;
  openToday: number;
  nextHoleAt: number | null;
  current: number | null;
  canPlay: boolean;
  hole: PuttHole | null;
  ball: [number, number] | null;
  strokes: number;
  card: PuttCardHole[];
  par: number;
  holesDone: number;
  total: number;
  toPar: number;
  aces: number;
  rank: number | null;
  players: number;
  prizes: PuttPrizes | null;
  reason: string | null;
}

function toPrizes(p: any): PuttPrizes | null {
  if (!p) return null;
  return { places: (p.places ?? []).map(num), top10: num(p.top10), ace: num(p.ace) };
}

export function toPuttState(d: any): PuttState {
  return {
    day: String(d?.day ?? ''),
    dayNo: num(d?.day_no),
    days: num(d?.days),
    joined: !!d?.joined,
    started: d?.started !== false,
    over: !!d?.over,
    counts: d?.counts === 'move' ? 'move' : 'steps',
    unlimited: !!d?.unlimited,
    perHole: num(d?.per_hole ?? 2000),
    points: num(d?.points),
    startedToday: num(d?.started_today),
    openToday: num(d?.open_today ?? 1),
    nextHoleAt: numOrNull(d?.next_hole_at),
    current: numOrNull(d?.current),
    canPlay: !!d?.can_play,
    hole: toHole(d?.hole),
    ball: d?.ball ? pt(d.ball) : null,
    strokes: num(d?.strokes),
    card: (d?.card ?? []).map((c: any) => ({
      n: num(c.n),
      name: String(c.name ?? ''),
      par: num(c.par),
      theme: (c.theme ?? 'yard') as PuttTheme,
      strokes: numOrNull(c.strokes),
      done: !!c.done,
      pickedUp: !!c.picked_up,
    })),
    par: num(d?.par ?? 51),
    holesDone: num(d?.holes_done),
    total: num(d?.total),
    toPar: num(d?.to_par),
    aces: num(d?.aces),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    prizes: toPrizes(d?.prizes),
    reason: d?.reason ?? null,
  };
}

// Holes you can still play today: the one you're on if it's started, plus
// the ones today's Move points have opened. 0 when nothing can be played.
export function holesReady(s: PuttState): number {
  if (!s.joined || s.over || !s.started || s.current == null || !s.canPlay) return 0;
  const startedNow = s.strokes > 0 ? 1 : 0;
  return Math.max(startedNow, Math.min(18 - s.holesDone, Math.max(0, s.openToday - s.startedToday) + startedNow));
}

export async function getPuttState(challengeId: string, steps?: number | null): Promise<PuttState> {
  return toPuttState(await rpc('putt_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export type PuttEvent = { i: number; k: 'wall' | 'bumper' | 'tunnel' | 'lip' };

export interface PuttResult {
  hole: number;
  stroke: number;
  strokes: number;
  outcome: 'holed' | 'stopped' | 'water';
  done: boolean;
  pickedUp: boolean;
  ace: boolean;
  par: number;
  ball: [number, number];
  // The ball's path, a point every 1/20 s, and what happened along it.
  path: [number, number][];
  events: PuttEvent[];
  state: PuttState;
}

// angle: the way the ball goes, in radians (0 = up the course, +z; +x is
// positive). power 1-100. phase: where the windmill's blades were (0-1 of a
// turn) when you putted.
export async function puttStroke(challengeId: string, angle: number, power: number, phase: number): Promise<PuttResult> {
  const d = await rpc('putt_stroke', {
    p_challenge: challengeId,
    p_angle: Math.round(angle * 10000) / 10000,
    p_power: Math.max(1, Math.min(100, Math.round(power))),
    p_phase: Math.round((((phase % 1) + 1) % 1) * 10000) / 10000,
  });
  return {
    hole: num(d?.hole),
    stroke: num(d?.stroke),
    strokes: num(d?.strokes),
    outcome: (d?.outcome ?? 'stopped') as PuttResult['outcome'],
    done: !!d?.done,
    pickedUp: !!d?.picked_up,
    ace: !!d?.ace,
    par: num(d?.par),
    ball: pt(d?.ball),
    path: (d?.path ?? []).map(pt),
    events: (d?.events ?? []).map((e: any) => ({ i: num(e.i), k: e.k })),
    state: toPuttState(d?.state),
  };
}

export async function puttDrop(challengeId: string): Promise<{ strokes: number; done: boolean; state: PuttState }> {
  const d = await rpc('putt_drop', { p_challenge: challengeId });
  return { strokes: num(d?.strokes), done: !!d?.done, state: toPuttState(d?.state) };
}

export interface PuttBoardRow {
  userId: string;
  name: string;
  initials: string;
  iconId: string | null;
  frameId: string | null;
  backgroundId: string | null;
  pos: number;
  tied: boolean;
  toPar: number;
  holes: number;
  strokes: number;
  aces: number;
  isMe: boolean;
}

export interface PuttBoard {
  status: 'upcoming' | 'live' | 'final';
  rows: PuttBoardRow[];
  me: PuttBoardRow | null;
  players: number;
  field: number;
  acesTotal: number;
  unlimited: boolean;
  par: number;
  more: number | null;
  myBones: { paid: boolean; place: number | null; placeBones: number; aceBones: number; total: number } | null;
}

function toRow(r: any): PuttBoardRow {
  return {
    userId: String(r.user_id ?? ''),
    name: String(r.name ?? ''),
    initials: String(r.initials ?? ''),
    iconId: r.icon_id ?? null,
    frameId: r.frame_id ?? null,
    backgroundId: r.background_id ?? null,
    pos: num(r.pos),
    tied: !!r.tied,
    toPar: num(r.to_par),
    holes: num(r.holes),
    strokes: num(r.strokes),
    aces: num(r.aces),
    isMe: !!r.is_me,
  };
}

export async function getPuttBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<PuttBoard> {
  const d = await rpc('putt_board', { p_challenge: challengeId, p_tab: tab });
  const mb = d?.my_bones;
  return {
    status: (d?.status ?? 'live') as PuttBoard['status'],
    rows: (d?.rows ?? []).map(toRow),
    me: d?.me ? { ...toRow(d.me), isMe: true } : null,
    players: num(d?.played),
    field: num(d?.field),
    acesTotal: num(d?.aces_total),
    unlimited: !!d?.unlimited,
    par: num(d?.par ?? 51),
    more: numOrNull(d?.more),
    myBones: mb
      ? { paid: !!mb.paid, place: numOrNull(mb.place), placeBones: num(mb.place_bones), aceBones: num(mb.ace_bones), total: num(mb.total) }
      : null,
  };
}

// Whether a game pays Bones at all (a friends' or community one doesn't, 0335).
export function puttHasPrizes(p: PuttPrizes | null | undefined): boolean {
  return !!p && (p.places.some((b) => b > 0) || p.top10 > 0 || p.ace > 0);
}

export const DEFAULT_PUTT_PRIZES: PuttPrizes = { places: [500, 300, 200], top10: 100, ace: 25 };

export async function setupGlobalPutt(challengeId: string, opts: { unlimited: boolean; prizes: PuttPrizes | null; perHole?: number }): Promise<void> {
  await rpc('putt_setup_global', {
    p_challenge: challengeId,
    p_unlimited: opts.unlimited,
    p_prizes: opts.prizes ? { places: opts.prizes.places, top10: opts.prizes.top10, ace: opts.prizes.ace } : null,
    p_per_hole: opts.perHole ?? 2000,
  });
}

// A friends' or community Putt-Putt (0335): the creator's choice right after
// making it, 3 holes a day or Unlimited (only before a friend has putted).
export async function setupPutt(challengeId: string, unlimited: boolean, perHole = 2000): Promise<void> {
  await rpc('putt_setup', { p_challenge: challengeId, p_unlimited: unlimited, p_per_hole: perHole });
}

export interface PuttOverview {
  gamesLive: number;
  gamesAll: number;
  unlimitedGames: number;
  players: number;
  playedEver: number;
  players7d: number;
  putts7d: number;
  holes7d: number;
  all18: number;
  aces7d: number;
  water7d: number;
  drops7d: number;
  pickedUp7d: number;
  moveHoles7d: number;
  holes: { n: number; name: string; par: number; played: number; avg: number | null; aces: number }[];
  prizeBonesAll: number;
}

export async function getPuttOverview(): Promise<PuttOverview | null> {
  const { data, error } = await requireClient().rpc('admin_putt_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    gamesLive: num(d.games_live),
    gamesAll: num(d.games_all),
    unlimitedGames: num(d.unlimited_games),
    players: num(d.players),
    playedEver: num(d.played_ever),
    players7d: num(d.players_7d),
    putts7d: num(d.putts_7d),
    holes7d: num(d.holes_7d),
    all18: num(d.all18),
    aces7d: num(d.aces_7d),
    water7d: num(d.water_7d),
    drops7d: num(d.drops_7d),
    pickedUp7d: num(d.picked_up_7d),
    moveHoles7d: num(d.move_holes_7d),
    holes: (d.holes ?? []).map((h: any) => ({ n: num(h.n), name: String(h.name ?? ''), par: num(h.par), played: num(h.played), avg: numOrNull(h.avg), aces: num(h.aces) })),
    prizeBonesAll: num(d.prize_bones_all),
  };
}

export function puttSummary(o: PuttOverview): string {
  return `${o.players7d} putted this week · ${o.holes7d} holes · ${o.aces7d} ${o.aces7d === 1 ? 'hole in one' : 'holes in one'}`;
}

// "E", "+3", "−2".
export function toParText(n: number): string {
  if (n === 0) return 'E';
  return n > 0 ? `+${n}` : `−${-n}`;
}

// The word for a finished hole: Hole in one!, Eagle, Birdie, Par, Bogey...
export function holeWord(strokes: number, par: number, pickedUp: boolean): string {
  if (pickedUp) return 'Picked up at 6';
  if (strokes === 1) return 'Hole in one!';
  const d = strokes - par;
  if (d <= -2) return 'Eagle!';
  if (d === -1) return 'Birdie!';
  if (d === 0) return 'Par';
  if (d === 1) return 'Bogey';
  if (d === 2) return 'Double bogey';
  return `+${d}`;
}
