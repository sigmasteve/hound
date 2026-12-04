import { supabase } from '../lib/supabase';

// Kennel Lanes (0312_lanes_ramproll_kinds.sql, 0313_kennel_lanes.sql): a
// Global Hound Challenge of bowling, a game of 10 frames a day. You stand
// on a board, then roll with a swipe (its direction is the line, how fast
// is the speed, a curve is the hook) or the meters; the server rolls the
// ball down the lane and runs the pin deck. Move points open the frames
// (3 to start, one every 1,000); strength Move points give the heavy ball
// and cardio a steady hand. The week adds each day's game, or the best few.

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

export const FULL_RACK = 1023;
// Pins standing in a mask (pin 1 is bit 0).
export const pinsUp = (mask: number) => Array.from({ length: 10 }, (_, i) => (mask >> i) & 1).reduce((a, b) => a + b, 0);
export const isUp = (mask: number, pin: number) => ((mask >> (pin - 1)) & 1) === 1;

// Where the pins stand, inches from the middle (+ right) and past the head
// pin, as 0313's lanes_deck has them.
export const PIN_SPOTS: { x: number; y: number }[] = [
  { x: 0, y: 0 },
  { x: -6, y: 10.39 },
  { x: 6, y: 10.39 },
  { x: -12, y: 20.78 },
  { x: 0, y: 20.78 },
  { x: 12, y: 20.78 },
  { x: -18, y: 31.18 },
  { x: -6, y: 31.18 },
  { x: 6, y: 31.18 },
  { x: 18, y: 31.18 },
];

export interface LanesFrame {
  f: number;
  marks: string[];
  cum: number | null;
}

export interface LanesState {
  day: string;
  dayNo: number;
  days: number;
  joined: boolean;
  started: boolean;
  over: boolean;
  counts: 'steps' | 'move';
  points: number;
  framesOpen: number;
  nextFrameAt: number | null;
  perks: { heavy: boolean; steady: boolean; strengthPts: number; cardioPts: number; need: number };
  next: { frame: number | null; ball: number | null; standing: number | null; done: boolean };
  game: { score: number; done: boolean; strikes: number; spares: number; frames: LanesFrame[] };
  total: number;
  bestGame: number;
  bestDays: number | null;
  daysBowled: { day: string; score: number; counted: boolean }[];
  rank: number | null;
  players: number;
  prizes: LanesPrizes | null;
  // The frames board over the lanes: whoever's leading, and their game today.
  leader: { userId: string; name: string; total: number; isMe: boolean; score: number; frames: LanesFrame[] } | null;
  // A Global's sponsor: on the sign over the pins, the lane and the board.
  sponsor: { name: string; color: string | null; logoUrl: string | null } | null;
  reason: string | null;
}

export interface LanesPrizes {
  places: number[];
  top10: number;
  highGame: number;
}

function toPrizes(p: any): LanesPrizes | null {
  if (!p) return null;
  return { places: (p.places ?? []).map(num), top10: num(p.top10), highGame: num(p.high_game ?? p.highGame) };
}

const toFrames = (fs: any): LanesFrame[] => (fs ?? []).map((f: any) => ({ f: num(f.f), marks: (f.marks ?? []).map(String), cum: numOrNull(f.cum) }));

export function toLanesState(d: any): LanesState {
  const g = d?.game ?? {};
  const ld = d?.leader;
  return {
    day: String(d?.day ?? ''),
    dayNo: num(d?.day_no),
    days: num(d?.days),
    joined: !!d?.joined,
    started: d?.started !== false,
    over: !!d?.over,
    counts: d?.counts === 'move' ? 'move' : 'steps',
    points: num(d?.points),
    framesOpen: num(d?.frames_open ?? 3),
    nextFrameAt: numOrNull(d?.next_frame_at),
    perks: {
      heavy: !!d?.perks?.heavy,
      steady: !!d?.perks?.steady,
      strengthPts: num(d?.perks?.strength_pts),
      cardioPts: num(d?.perks?.cardio_pts),
      need: num(d?.perks?.need ?? 1500),
    },
    next: {
      frame: numOrNull(d?.next?.frame),
      ball: numOrNull(d?.next?.ball),
      standing: numOrNull(d?.next?.standing),
      done: !!d?.next?.done,
    },
    game: {
      score: num(g.score),
      done: !!g.done,
      strikes: num(g.strikes),
      spares: num(g.spares),
      frames: toFrames(g.frames),
    },
    total: num(d?.total),
    bestGame: num(d?.best_game),
    bestDays: numOrNull(d?.best_days),
    daysBowled: (d?.days_bowled ?? []).map((x: any) => ({ day: String(x.day), score: num(x.score), counted: !!x.counted })),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    prizes: toPrizes(d?.prizes),
    leader: ld
      ? { userId: String(ld.user_id ?? ''), name: String(ld.name ?? ''), total: num(ld.total), isMe: !!ld.is_me, score: num(ld.game?.score), frames: toFrames(ld.game?.frames) }
      : null,
    sponsor: d?.sponsor?.name ? { name: String(d.sponsor.name), color: d.sponsor.color ?? null, logoUrl: d.sponsor.logo_url ?? null } : null,
    reason: d?.reason ?? null,
  };
}

// Frames you can still bowl today (open and not yet bowled).
export function framesReady(s: LanesState): number {
  if (!s.joined || s.over || !s.started || s.next.done || s.next.frame == null) return 0;
  return Math.max(0, s.framesOpen - s.next.frame + 1);
}

export async function getLanesState(challengeId: string, steps?: number | null): Promise<LanesState> {
  return toLanesState(await rpc('lanes_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export interface LanesLane {
  x0: number;
  s: number;
  h: number;
  k: number;
  yb: number;
  mph: number;
  gutterY: number | null;
  xe: number;
  ae: number;
}

export interface LanesRollResult {
  frame: number;
  ball: number;
  standing: number;
  knocked: number;
  count: number;
  strike: boolean;
  spare: boolean;
  heavy: boolean;
  steady: boolean;
  gutter: boolean;
  lane: LanesLane;
  // Each knocked pin: when it was hit (s) and where it came to rest.
  pins: { p: number; t: number; x: number; y: number }[];
  // The ball through the deck, [x, y] inches.
  ballPath: [number, number][];
  state: LanesState;
}

export type RollMode = 'swipe' | 'meters';

export async function lanesRoll(challengeId: string, board: number, aim: number, speed: number, hook: number, mode: RollMode): Promise<LanesRollResult> {
  const d = await rpc('lanes_roll', {
    p_challenge: challengeId,
    p_board: Math.round(board),
    p_aim: Math.round(aim),
    p_speed: Math.round(speed),
    p_hook: Math.round(hook),
    p_mode: mode,
  });
  const r = d?.result ?? {};
  const l = r.lane ?? {};
  return {
    frame: num(d?.frame),
    ball: num(d?.ball),
    standing: num(d?.standing),
    knocked: num(d?.knocked),
    count: num(d?.count),
    strike: !!d?.strike,
    spare: !!d?.spare,
    heavy: !!d?.heavy,
    steady: !!d?.steady,
    gutter: !!r.gutter,
    lane: {
      x0: num(l.x0),
      s: num(l.s),
      h: num(l.h),
      k: num(l.k),
      yb: num(l.yb),
      mph: num(l.mph),
      gutterY: numOrNull(l.gutter_y),
      xe: num(l.xe),
      ae: num(l.ae),
    },
    pins: (r.pins ?? []).map((p: any) => ({ p: num(p.p), t: num(p.t), x: num(p.x), y: num(p.y) })),
    ballPath: (r.ball ?? []).map((p: any) => [num(p[0]), num(p[1])] as [number, number]),
    state: toLanesState(d?.state),
  };
}

// The ball's x (inches) at y inches down the lane, from the lane's numbers.
export function laneX(l: LanesLane, y: number): number {
  return l.x0 + l.s * y - 0.5 * l.h * l.k * Math.max(0, y - l.yb) ** 2;
}

// Where you stand, as the inches the server uses.
export const boardX = (board: number) => (20 - board) * 1.064;

export interface LanesBoardRow {
  userId: string;
  name: string;
  initials: string;
  iconId: string | null;
  frameId: string | null;
  backgroundId: string | null;
  pos: number;
  tied: boolean;
  total: number;
  today: number;
  bestGame: number;
  isMe: boolean;
}

export interface LanesBoard {
  rows: LanesBoardRow[];
  me: LanesBoardRow | null;
  players: number;
  bestDays: number | null;
}

function toRow(r: any): LanesBoardRow {
  return {
    userId: String(r.user_id ?? ''),
    name: String(r.name ?? ''),
    initials: String(r.initials ?? ''),
    iconId: r.icon_id ?? null,
    frameId: r.frame_id ?? null,
    backgroundId: r.background_id ?? null,
    pos: num(r.pos),
    tied: !!r.tied,
    total: num(r.total),
    today: num(r.today),
    bestGame: num(r.best_game),
    isMe: !!r.is_me,
  };
}

export async function getLanesBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<LanesBoard> {
  const d = await rpc('lanes_board', { p_challenge: challengeId, p_tab: tab });
  return {
    rows: (d?.rows ?? []).map(toRow),
    me: d?.me ? { ...toRow(d.me), isMe: true } : null,
    players: num(d?.played ?? d?.field),
    bestDays: numOrNull(d?.best_days),
  };
}

export const DEFAULT_LANES_PRIZES: LanesPrizes = { places: [500, 300, 200], top10: 100, highGame: 150 };

// Admins, right after publishing: the prizes, and how many best days count
// (null: every day).
export async function setupGlobalLanes(challengeId: string, prizes: LanesPrizes | null, bestDays: number | null): Promise<void> {
  await rpc('lanes_setup_global', {
    p_challenge: challengeId,
    p_prizes: prizes ? { places: prizes.places, top10: prizes.top10, high_game: prizes.highGame } : null,
    p_best_days: bestDays,
  });
}

export interface LanesOverview {
  gamesLive: number;
  players: number;
  players7d: number;
  days7d: number;
  fullGames7d: number;
  balls7d: number;
  strikes7d: number;
  gutters7d: number;
  swipes7d: number;
  meters7d: number;
  heavy7d: number;
  steady7d: number;
  highGame7d: number | null;
  highGame7dName: string | null;
}

export async function getLanesOverview(): Promise<LanesOverview | null> {
  const { data, error } = await requireClient().rpc('admin_lanes_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    gamesLive: num(d.games_live),
    players: num(d.players),
    players7d: num(d.players_7d),
    days7d: num(d.days_7d),
    fullGames7d: num(d.full_games_7d),
    balls7d: num(d.balls_7d),
    strikes7d: num(d.strikes_7d),
    gutters7d: num(d.gutters_7d),
    swipes7d: num(d.swipes_7d),
    meters7d: num(d.meters_7d),
    heavy7d: num(d.heavy_7d),
    steady7d: num(d.steady_7d),
    highGame7d: numOrNull(d.high_game_7d),
    highGame7dName: d.high_game_7d_name ?? null,
  };
}

export function lanesSummary(o: LanesOverview): string {
  return `${o.players7d} bowled this week · ${o.balls7d} balls · ${o.strikes7d} strikes`;
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// A ball's result in a few words: "Strike!", "Spare!", "8 pins", "Gutter".
export function rollLine(r: { strike: boolean; spare: boolean; gutter: boolean; count: number }): string {
  if (r.strike) return 'Strike!';
  if (r.spare) return 'Spare!';
  if (r.gutter) return 'Gutter ball';
  if (r.count === 0) return 'Missed them all';
  return `${r.count} ${r.count === 1 ? 'pin' : 'pins'}`;
}
