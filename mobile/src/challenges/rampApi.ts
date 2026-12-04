import { supabase } from '../lib/supabase';

// Ramp Roll (0312_lanes_ramproll_kinds.sql, 0314_ramp_roll.sql): a Global
// Hound Challenge on an arcade lane. Nine balls a game, flicked up the ramp
// and over the hop into the rings (10 to 50, a 100 pocket in each top
// corner). One game a day is free and every 1,500 Move points opens
// another, up to 3; the day's best game counts. Cardio Move points earn a
// hot ball (double points) and strength a big ball. Every ball pays Paw
// Coins into the Prize Counter's wallet (0243).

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

export type RampPerk = 'hot' | 'big';
export type RampMode = 'flick' | 'meters';

export interface RampBall {
  ball: number;
  ring: number;
  points: number;
  perk: RampPerk | null;
}

export interface RampPrizes {
  places: number[];
  top10: number;
  highGame: number;
}

export interface RampState {
  day: string;
  dayNo: number;
  days: number;
  joined: boolean;
  started: boolean;
  over: boolean;
  counts: 'steps' | 'move';
  points: number;
  gamesOpen: number;
  nextGameAt: number | null;
  perks: { hot: boolean; big: boolean; hotEarned: boolean; bigEarned: boolean; cardioPts: number; strengthPts: number; need: number };
  next: { game: number | null; ball: number | null; done: boolean };
  games: { game: number; score: number; balls: RampBall[] }[];
  todayScore: number;
  coinsToday: number;
  wallet: number;
  total: number;
  bestGame: number;
  hundreds: number;
  rank: number | null;
  players: number;
  prizes: RampPrizes | null;
  reason: string | null;
}

function toPrizes(p: any): RampPrizes | null {
  if (!p) return null;
  return { places: (p.places ?? []).map(num), top10: num(p.top10), highGame: num(p.high_game) };
}

export function toRampState(d: any): RampState {
  return {
    day: String(d?.day ?? ''),
    dayNo: num(d?.day_no),
    days: num(d?.days),
    joined: !!d?.joined,
    started: d?.started !== false,
    over: !!d?.over,
    counts: d?.counts === 'move' ? 'move' : 'steps',
    points: num(d?.points),
    gamesOpen: num(d?.games_open ?? 1),
    nextGameAt: numOrNull(d?.next_game_at),
    perks: {
      hot: !!d?.perks?.hot,
      big: !!d?.perks?.big,
      hotEarned: !!d?.perks?.hot_earned,
      bigEarned: !!d?.perks?.big_earned,
      cardioPts: num(d?.perks?.cardio_pts),
      strengthPts: num(d?.perks?.strength_pts),
      need: num(d?.perks?.need ?? 1500),
    },
    next: { game: numOrNull(d?.next?.game), ball: numOrNull(d?.next?.ball), done: !!d?.next?.done },
    games: (d?.games ?? []).map((g: any) => ({
      game: num(g.game),
      score: num(g.score),
      balls: (g.balls ?? []).map((b: any) => ({ ball: num(b.ball), ring: num(b.ring), points: num(b.points), perk: b.perk ?? null })),
    })),
    todayScore: num(d?.today_score),
    coinsToday: num(d?.coins_today),
    wallet: num(d?.wallet),
    total: num(d?.total),
    bestGame: num(d?.best_game),
    hundreds: num(d?.hundreds),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    prizes: toPrizes(d?.prizes),
    reason: d?.reason ?? null,
  };
}

// Balls you can still roll today in the games that are open.
export function ballsReady(s: RampState): number {
  if (!s.joined || s.over || !s.started || s.next.done || s.next.game == null || s.next.ball == null) return 0;
  if (s.next.game > s.gamesOpen) return 0;
  return (s.gamesOpen - s.next.game) * 9 + (9 - s.next.ball + 1);
}

export async function getRampState(challengeId: string, steps?: number | null): Promise<RampState> {
  return toRampState(await rpc('ramp_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export interface RampLanding {
  u: number;
  v: number;
  ring: number;
  outcome: 'short' | 'pocket' | 'ring' | 'bounce' | 'over' | 'miss';
}

export interface RampRollResult {
  game: number;
  ball: number;
  ring: number;
  points: number;
  coins: number;
  perk: RampPerk | null;
  landing: RampLanding;
  state: RampState;
}

export async function rampRoll(challengeId: string, angle: number, speed: number, perk: RampPerk | null, mode: RampMode): Promise<RampRollResult> {
  const d = await rpc('ramp_roll', {
    p_challenge: challengeId,
    p_angle: Math.round(angle),
    p_speed: Math.round(speed),
    p_perk: perk,
    p_mode: mode,
  });
  const r = d?.result ?? {};
  return {
    game: num(d?.game),
    ball: num(d?.ball),
    ring: num(d?.ring),
    points: num(d?.points),
    coins: num(d?.coins),
    perk: d?.perk ?? null,
    landing: { u: num(r.u), v: num(r.v), ring: num(r.ring), outcome: (r.outcome ?? 'miss') as RampLanding['outcome'] },
    state: toRampState(d?.state),
  };
}

export interface RampBoardRow {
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
  hundreds: number;
  isMe: boolean;
}

export interface RampBoard {
  rows: RampBoardRow[];
  me: RampBoardRow | null;
  players: number;
}

function toRow(r: any): RampBoardRow {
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
    hundreds: num(r.hundreds),
    isMe: !!r.is_me,
  };
}

export async function getRampBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<RampBoard> {
  const d = await rpc('ramp_board', { p_challenge: challengeId, p_tab: tab });
  return { rows: (d?.rows ?? []).map(toRow), me: d?.me ? { ...toRow(d.me), isMe: true } : null, players: num(d?.played ?? d?.field) };
}

export const DEFAULT_RAMP_PRIZES: RampPrizes = { places: [500, 300, 200], top10: 100, highGame: 150 };

export async function setupGlobalRamp(challengeId: string, prizes: RampPrizes | null): Promise<void> {
  await rpc('ramp_setup_global', {
    p_challenge: challengeId,
    p_prizes: prizes ? { places: prizes.places, top10: prizes.top10, high_game: prizes.highGame } : null,
  });
}

export interface RampOverview {
  gamesLive: number;
  players: number;
  players7d: number;
  balls7d: number;
  fullGames7d: number;
  rings7d: Record<string, number>;
  flicks7d: number;
  meters7d: number;
  hot7d: number;
  big7d: number;
  coins7d: number;
  avgGame7d: number | null;
  highGame7d: number | null;
  highGame7dName: string | null;
}

export async function getRampOverview(): Promise<RampOverview | null> {
  const { data, error } = await requireClient().rpc('admin_ramp_overview');
  if (error || !data) return null;
  const d = data as any;
  const rings: Record<string, number> = {};
  for (const k of ['0', '10', '20', '30', '40', '50', '100']) rings[k] = num(d.rings_7d?.[k]);
  return {
    gamesLive: num(d.games_live),
    players: num(d.players),
    players7d: num(d.players_7d),
    balls7d: num(d.balls_7d),
    fullGames7d: num(d.full_games_7d),
    rings7d: rings,
    flicks7d: num(d.flicks_7d),
    meters7d: num(d.meters_7d),
    hot7d: num(d.hot_7d),
    big7d: num(d.big_7d),
    coins7d: num(d.coins_7d),
    avgGame7d: numOrNull(d.avg_game_7d),
    highGame7d: numOrNull(d.high_game_7d),
    highGame7dName: d.high_game_7d_name ?? null,
  };
}

export function rampSummary(o: RampOverview): string {
  return `${o.players7d} rolled this week · ${o.balls7d} balls · ${o.rings7d['100'] ?? 0} hundreds`;
}

// A flick up the pad: its direction is the angle (about 25 degrees either
// way is all of it), how fast it was going at the end is the speed.
export function flickToRoll(points: { x: number; y: number; t: number }[]): { angle: number; speed: number } | null {
  if (points.length < 2) return null;
  const a = points[0];
  const b = points[points.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dy > -30 || Math.hypot(dx, dy) < 40) return null;
  const angle = Math.max(-100, Math.min(100, (Math.atan2(dx, -dy) / 0.44) * 100));
  const tail = points.filter((p) => p.t >= b.t - 80);
  const t0 = tail[0];
  const v = Math.hypot(b.x - t0.x, b.y - t0.y) / Math.max(16, b.t - t0.t);
  const speed = Math.max(0, Math.min(100, ((v - 0.3) / 2.2) * 100));
  return { angle: Math.round(angle), speed: Math.round(speed) };
}

export function rampLine(r: { ring: number; points: number; perk: RampPerk | null; landing: RampLanding }): string {
  if (r.landing.outcome === 'short') return 'Too soft: it rolled back';
  if (r.ring === 0) return 'Off the rings';
  if (r.ring === 100) return r.perk === 'hot' ? 'Corner pocket! 100 × 2' : 'Corner pocket! 100';
  return `${r.ring}${r.perk === 'hot' ? ' × 2' : ''}${r.landing.outcome === 'bounce' || r.landing.outcome === 'over' ? ' off the board' : ''}`;
}
