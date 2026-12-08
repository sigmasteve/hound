import { supabase } from '../lib/supabase';
import type { HoundRules, PbInput, PbResult } from '../pinball/sim';

// Hound Pinball (0352_pinball_kind.sql, 0353_pinball.sql): a table in 3D.
// Three balls a day are free (0354); every 1,500 Move points adds one, up to 7. The
// phone plays the ball live with the table's rules (src/pinball/sim.ts) and
// sends the inputs and the score; the server keeps it and replays it
// (pinball-check). The day counts its best ball or all its balls, as the
// game was made. A Global's balls pay Paw Coins into the Prize Counter.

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

export type PinballLook = 'kennel' | 'park' | 'beach' | 'snow' | 'moon' | 'holiday';
export type DayScore = 'best' | 'total';

export interface PinballPrizes {
  places: [number, number, number];
  top10: number;
}

export interface PinballState {
  day: string;
  dayNo: number;
  days: number;
  joined: boolean;
  started: boolean;
  over: boolean;
  isGlobal: boolean;
  dayScore: DayScore;
  points: number;
  ballsOpen: number;
  ballsUsed: number;
  ballsLeft: number;
  nextBallAt: number | null;
  perBall: number;
  maxBalls: number;
  // 0354: the free balls a day, and how fast the phone plays the table.
  freeBalls: number;
  speed: number;
  perks: { save: boolean; nudges: number; cardioPts: number; strengthPts: number; saveNeed: number; nudgeNeed: number };
  today: { ball: number; score: number; jackpots: number; done: boolean }[];
  todayScore: number;
  leaderToday: { name: string; score: number; isMe: boolean } | null;
  coinsToday: number;
  pawRate: number;
  wallet: number;
  total: number;
  bestBall: number;
  jackpots: number;
  rank: number | null;
  players: number;
  prizes: PinballPrizes | null;
  jackpotBones: number;
  look: PinballLook;
  reason: string | null;
}

function toPrizes(p: any): PinballPrizes | null {
  if (!p || !Array.isArray(p.places)) return null;
  return { places: [num(p.places[0]), num(p.places[1]), num(p.places[2])], top10: num(p.top10) };
}

export function toPinballState(d: any): PinballState {
  return {
    day: String(d?.day ?? ''),
    dayNo: num(d?.day_no),
    days: num(d?.days),
    joined: !!d?.joined,
    started: !!d?.started,
    over: !!d?.over,
    isGlobal: !!d?.is_global,
    dayScore: d?.day_score === 'total' ? 'total' : 'best',
    points: num(d?.points),
    ballsOpen: num(d?.balls_open),
    ballsUsed: num(d?.balls_used),
    ballsLeft: num(d?.balls_left),
    nextBallAt: numOrNull(d?.next_ball_at),
    perBall: num(d?.per_ball) || 1500,
    maxBalls: num(d?.max_balls) || 5,
    freeBalls: num(d?.free_balls) || 1,
    speed: Math.min(1, Math.max(0.3, Number(d?.speed ?? 1) || 1)),
    perks: {
      save: !!d?.perks?.save,
      nudges: num(d?.perks?.nudges),
      cardioPts: num(d?.perks?.cardio_pts),
      strengthPts: num(d?.perks?.strength_pts),
      saveNeed: num(d?.perks?.save_need),
      nudgeNeed: num(d?.perks?.nudge_need),
    },
    today: (d?.today ?? []).map((b: any) => ({ ball: num(b.ball), score: num(b.score), jackpots: num(b.jackpots), done: !!b.done })),
    todayScore: num(d?.today_score),
    leaderToday: d?.leader_today ? { name: String(d.leader_today.name ?? ''), score: num(d.leader_today.score), isMe: !!d.leader_today.is_me } : null,
    coinsToday: num(d?.coins_today),
    pawRate: num(d?.paw_rate) || 2000,
    wallet: num(d?.wallet),
    total: num(d?.total),
    bestBall: num(d?.best_ball),
    jackpots: num(d?.jackpots),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    prizes: toPrizes(d?.prizes),
    jackpotBones: num(d?.jackpot_bones),
    look: (d?.look ?? 'kennel') as PinballLook,
    reason: d?.reason ?? null,
  };
}

// Balls you can play right now (Up next and Today).
export function pinballReady(s: PinballState): number {
  if (!s.joined || !s.started || s.over || s.reason) return 0;
  return s.ballsLeft;
}

export async function getPinballState(challengeId: string, steps?: number | null): Promise<PinballState> {
  return toPinballState(await rpc('pinball_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export interface PinballBallStart {
  ballId: number;
  ball: number;
  seed: number;
  saves: number;
  nudges: number;
  look: PinballLook;
  v: number;
  // The Hound stopper's numbers for this ball (0354), as the server keeps them.
  hound: Partial<HoundRules> | null;
}

export async function pinballBallStart(challengeId: string): Promise<PinballBallStart> {
  const d = await rpc('pinball_ball_start', { p_challenge: challengeId });
  return {
    ballId: num(d?.ball_id),
    ball: num(d?.ball),
    seed: num(d?.seed),
    saves: num(d?.saves),
    nudges: num(d?.nudges),
    look: (d?.look ?? 'kennel') as PinballLook,
    v: num(d?.v) || 1,
    hound: d?.hound ?? null,
  };
}

export interface PinballBallResult {
  ball: number;
  score: number;
  coins: number;
  jackpots: number;
  bestToday: boolean;
  state: PinballState;
}

export async function pinballBallFinish(ballId: number, inputs: PbInput[], result: PbResult): Promise<PinballBallResult> {
  const d = await rpc('pinball_ball_finish', {
    p_ball: ballId,
    p_inputs: inputs,
    p_score: result.score,
    p_ticks: Math.max(1, result.ticks),
    p_stats: result,
  });
  return {
    ball: num(d?.ball),
    score: num(d?.score),
    coins: num(d?.coins),
    jackpots: num(d?.jackpots),
    bestToday: !!d?.best_today,
    state: toPinballState(d?.state),
  };
}

export async function pinballSetup(challengeId: string, dayScore: DayScore): Promise<void> {
  await rpc('pinball_setup', { p_challenge: challengeId, p_day_score: dayScore });
}

export const DEFAULT_PINBALL_PRIZES: PinballPrizes = { places: [500, 300, 200], top10: 100 };

export async function setupGlobalPinball(challengeId: string, prizes: PinballPrizes | null, dayScore: DayScore): Promise<void> {
  await rpc('pinball_setup_global', {
    p_challenge: challengeId,
    p_prizes: prizes ? { places: prizes.places, top10: prizes.top10 } : null,
    p_day_score: dayScore,
  });
}

export function pinballHasPrizes(p: PinballPrizes | null): boolean {
  return !!p && (p.places.some((x) => x > 0) || p.top10 > 0);
}

// ── The board ──

export interface PinballBoardRow {
  pos: number | null;
  tied: boolean;
  userId: string;
  name: string;
  initials: string;
  iconId: string | null;
  total: number;
  today: number;
  bestBall: number;
  jackpots: number;
  balls: number;
  isMe: boolean;
}

export interface PinballBoard {
  rows: PinballBoardRow[];
  me: PinballBoardRow | null;
  players: number;
  status: 'live' | 'final' | 'upcoming';
  highBall: { name: string; score: number } | null;
}

function toRow(r: any): PinballBoardRow {
  return {
    pos: numOrNull(r?.pos),
    tied: !!r?.tied,
    userId: String(r?.user_id ?? ''),
    name: String(r?.name ?? ''),
    initials: String(r?.initials ?? ''),
    iconId: r?.icon_id ?? null,
    total: num(r?.total),
    today: num(r?.today),
    bestBall: num(r?.best_ball),
    jackpots: num(r?.jackpots),
    balls: num(r?.balls),
    isMe: !!r?.is_me,
  };
}

export async function getPinballBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<PinballBoard> {
  const d = await rpc('pinball_board', { p_challenge: challengeId, p_tab: tab });
  return {
    rows: (d?.rows ?? []).map(toRow),
    me: d?.me ? { ...toRow(d.me), isMe: true } : null,
    players: num(d?.played ?? d?.field),
    status: d?.status === 'final' ? 'final' : d?.status === 'upcoming' ? 'upcoming' : 'live',
    highBall: d?.high_ball ? { name: String(d.high_ball.name ?? ''), score: num(d.high_ball.score) } : null,
  };
}

// ── The shop ──

export interface PinballShopLook {
  id: PinballLook;
  name: string;
  price: number;
  holiday: boolean;
  owned: boolean;
  available: boolean;
  on: boolean;
}
export interface PinballShop {
  on: PinballLook;
  bones: number;
  looks: PinballShopLook[];
}

function toShop(d: any): PinballShop {
  return {
    on: (d?.on ?? 'kennel') as PinballLook,
    bones: num(d?.bones),
    looks: (d?.looks ?? []).map((l: any) => ({
      id: l.id as PinballLook,
      name: String(l.name ?? ''),
      price: num(l.price),
      holiday: !!l.holiday,
      owned: !!l.owned,
      available: !!l.available,
      on: !!l.on,
    })),
  };
}

export async function getPinballShop(): Promise<PinballShop> {
  return toShop(await rpc('pinball_shop'));
}
export async function pinballBuy(look: PinballLook): Promise<PinballShop> {
  return toShop(await rpc('pinball_buy', { p_look: look }));
}
export async function pinballEquip(look: PinballLook): Promise<PinballShop> {
  return toShop(await rpc('pinball_equip', { p_look: look }));
}

// ── Admin ──

export interface PinballOverview {
  gamesLive: number;
  gamesAll: number;
  bestGames: number;
  totalGames: number;
  players: number;
  playedEver: number;
  players7d: number;
  balls7d: number;
  earnedBalls7d: number;
  lost7d: number;
  avgBall7d: number | null;
  avgSecs7d: number | null;
  highBall7d: number | null;
  highBall7dName: string | null;
  jackpots7d: number;
  multiballs7d: number;
  saves7d: number;
  nudges7d: number;
  checks7d: { ok: number; fixed: number; pending: number; off: number };
  coins7d: number;
  looks: { id: string; name: string; price: number; owned: number; playing: number }[];
  lookBones: number;
  prizeBonesAll: number;
  config: PinballConfig;
}
export interface PinballConfig {
  perBall: number;
  maxBalls: number;
  saveNeed: number;
  nudgeNeed: number;
  pawRate: number;
  jackpotBones: number;
  checkOn: boolean;
  freeBalls: number;
  // A share of real time, 0.3 to 1.
  speed: number;
  // The Hound stopper (0354).
  houndEvery: number;
  houndScoreSecs: number;
  houndTopSecs: number;
  houndTopUpSecs: number;
}

function toConfig(c: any): PinballConfig {
  return {
    perBall: num(c?.per_ball),
    maxBalls: num(c?.max_balls),
    saveNeed: num(c?.save_need),
    nudgeNeed: num(c?.nudge_need),
    pawRate: num(c?.paw_rate),
    jackpotBones: num(c?.jackpot_bones),
    checkOn: !!c?.check_on,
    freeBalls: num(c?.free_balls) || 1,
    speed: Number(c?.speed ?? 1) || 1,
    houndEvery: num(c?.hound_every),
    houndScoreSecs: num(c?.hound_score_secs),
    houndTopSecs: num(c?.hound_top_secs),
    houndTopUpSecs: num(c?.hound_top_up_secs),
  };
}

export async function getPinballOverview(): Promise<PinballOverview | null> {
  const { data, error } = await requireClient().rpc('admin_pinball_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    gamesLive: num(d.games_live),
    gamesAll: num(d.games_all),
    bestGames: num(d.best_games),
    totalGames: num(d.total_games),
    players: num(d.players),
    playedEver: num(d.played_ever),
    players7d: num(d.players_7d),
    balls7d: num(d.balls_7d),
    earnedBalls7d: num(d.earned_balls_7d),
    lost7d: num(d.lost_7d),
    avgBall7d: numOrNull(d.avg_ball_7d),
    avgSecs7d: numOrNull(d.avg_secs_7d),
    highBall7d: numOrNull(d.high_ball_7d),
    highBall7dName: d.high_ball_7d_name ?? null,
    jackpots7d: num(d.jackpots_7d),
    multiballs7d: num(d.multiballs_7d),
    saves7d: num(d.saves_7d),
    nudges7d: num(d.nudges_7d),
    checks7d: { ok: num(d.checks_7d?.ok), fixed: num(d.checks_7d?.fixed), pending: num(d.checks_7d?.pending), off: num(d.checks_7d?.off) },
    coins7d: num(d.coins_7d),
    looks: (d.looks ?? []).map((l: any) => ({ id: String(l.id), name: String(l.name), price: num(l.price), owned: num(l.owned), playing: num(l.playing) })),
    lookBones: num(d.look_bones),
    prizeBonesAll: num(d.prize_bones_all),
    config: toConfig(d.config),
  };
}

export async function setPinballConfig(c: Partial<PinballConfig>): Promise<PinballConfig> {
  const d = await rpc('admin_set_pinball_config', {
    p_config: {
      per_ball: c.perBall,
      max_balls: c.maxBalls,
      save_need: c.saveNeed,
      nudge_need: c.nudgeNeed,
      paw_rate: c.pawRate,
      jackpot_bones: c.jackpotBones,
      check_on: c.checkOn,
      free_balls: c.freeBalls,
      speed: c.speed,
      hound_every: c.houndEvery,
      hound_score_secs: c.houndScoreSecs,
      hound_top_secs: c.houndTopSecs,
      hound_top_up_secs: c.houndTopUpSecs,
    },
  });
  return toConfig(d);
}

export function pinballSummary(o: PinballOverview): string {
  return `${o.players7d} played this week · ${o.balls7d} balls · ${o.jackpots7d} jackpots`;
}

// Today's headline for the pinned challenge.
export function pinballHeadline(name: string, s: PinballState | null, sw: string): string {
  if (!s) return name;
  if (!s.joined) return `${name}: join to play`;
  if (s.reason) return s.reason;
  if (s.ballsLeft > 0) return `${s.ballsLeft} ${s.ballsLeft === 1 ? 'ball' : 'balls'} to play · ${s.todayScore.toLocaleString()} today`;
  if (s.nextBallAt != null) return `Next ball at ${s.nextBallAt.toLocaleString()} ${sw} · ${s.todayScore.toLocaleString()} today`;
  return `${s.todayScore.toLocaleString()} today${s.rank ? ` · ${ordinalShort(s.rank)} of ${s.players}` : ''}`;
}

function ordinalShort(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}

export const LOOK_NAMES: Record<PinballLook, string> = {
  kennel: 'The Kennel',
  park: 'Dog Park',
  beach: 'Beach Day',
  snow: 'Snow Day',
  moon: 'Moon Night',
  holiday: 'Holiday table',
};
