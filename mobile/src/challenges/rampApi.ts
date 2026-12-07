import { supabase } from '../lib/supabase';
import { unproject, type Perspective } from '../components/perspective';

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
  // 0345: the side wall it bounced off first (-1 left, 1 right, 0 none).
  wall: number;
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
    landing: { u: num(r.u), v: num(r.v), ring: num(r.ring), outcome: (r.outcome ?? 'miss') as RampLanding['outcome'], wall: num(r.wall) },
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

// A flick up the lane: where it crosses the hop is the angle, how fast it
// went the speed. Since Dec 2026 (Kennel Lanes' fix, Steve: "do the same
// fix for Ramp Roll") the flick is read on the lane, through the view that
// draws it (RampArt's rampView and unproject()): the line you drew,
// carried on to the hop, is where the ball crosses it (the replay's
// 0.5 + angle/100 x 0.3), so it lands in that column of the target (u =
// 1.05 angle/100 in ramp_land). The speed is the flick's fastest moment,
// so holding the ball to read the line doesn't make it fall short.
// Points in px in the lane's view; without the view, the screen angle (about 25
// degrees either way is all of it), as before.
export const HOP_SPREAD = 0.3;

export function flickSpeed(points: { x: number; y: number; t: number }[]): number {
  let v = 0;
  let j = 0;
  for (let i = 1; i < points.length; i++) {
    while (j < i - 1 && points[i].t - points[j + 1].t >= 80) j++;
    v = Math.max(v, Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) / Math.max(16, points[i].t - points[j].t));
  }
  return Math.round(Math.max(0, Math.min(100, ((v - 0.3) / 2.2) * 100)));
}

// Where the flick's line crosses the hop, in shares across the lane.
export function flickHopX(points: { x: number; y: number }[], view: Perspective): number | null {
  const a = unproject(view, points[0].x, points[0].y);
  if (!a) return null;
  for (let i = points.length - 1; i > 0; i--) {
    const b = unproject(view, points[i].x, points[i].y);
    if (!b) continue;
    if (a.y - b.y < 0.03) return null;
    return a.x + ((b.x - a.x) / (a.y - b.y)) * a.y;
  }
  return null;
}

export function flickToRoll(points: { x: number; y: number; t: number }[], view?: Perspective): { angle: number; speed: number; hopX?: number } | null {
  if (points.length < 2) return null;
  const a = points[0];
  const b = points[points.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dy > -30 || Math.hypot(dx, dy) < 40) return null;
  const speed = flickSpeed(points);
  const hopX = view ? flickHopX(points, view) : null;
  if (hopX != null) {
    const angle = Math.max(-100, Math.min(100, ((hopX - 0.5) / HOP_SPREAD) * 100));
    return { angle: Math.round(angle), speed, hopX };
  }
  const angle = Math.max(-100, Math.min(100, (Math.atan2(dx, -dy) / 0.44) * 100));
  return { angle: Math.round(angle), speed };
}

export function rampLine(r: { ring: number; points: number; perk: RampPerk | null; landing: RampLanding }): string {
  if (r.landing.outcome === 'short') return 'Too soft: it rolled back';
  const wall = r.landing.wall ? 'Off the wall! ' : '';
  if (r.ring === 0) return wall + 'Off the rings';
  if (r.ring === 100) return wall + (r.perk === 'hot' ? 'Corner pocket! 100 × 2' : 'Corner pocket! 100');
  return `${wall}${r.ring}${r.perk === 'hot' ? ' × 2' : ''}${r.landing.outcome === 'bounce' || r.landing.outcome === 'over' ? ' off the board' : ''}`;
}
