import { supabase } from '../lib/supabase';
import type { BetId } from '../craps/rules';

// Hound Craps (0416_craps_kind.sql, 0417_hound_craps.sql; Steve, Dec 2026: "I
// just learned how to play the game of Craps in Las Vegas last week ... add it
// to Hound. With Paw Coins as the currency and move points give you tokens";
// the "Hound Craps" row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). A Global
// or just you, 3D only. Chips come from a stack and Move points only; the
// server rolls every die and pays every bet (craps_roll), the phone only shows
// it. Each new Craps game you join opens more of the table (your level), or
// the game's Any bet opens all of it.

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

export type ChipsMode = 'day' | 'week';
export type BetsMode = 'unlock' | 'any';

export interface CrapsOptions {
  chipsMode: ChipsMode;
  topUp: number; // 'week' only: a morning floor, 0 off
  bets: BetsMode;
  training: boolean;
}

export const DEFAULT_CRAPS_OPTIONS: CrapsOptions = { chipsMode: 'day', topUp: 0, bets: 'unlock', training: true };

export interface CrapsPrizes {
  places: number[];
  top10: number;
}

export const DEFAULT_CRAPS_PRIZES: CrapsPrizes = { places: [500, 300, 200], top10: 100 };

export interface CrapsBoardRow {
  userId: string;
  name: string;
  initials: string;
  iconId: string | null;
  country: string | null;
  pos: number;
  tied: boolean;
  net: number;
  rolls: number;
  isMe: boolean;
}

export interface CrapsState {
  canPlay: boolean;
  // Why not, when it can't ("Hound Craps hasn't started yet.").
  reason: string | null;
  started: boolean;
  over: boolean;
  joined: boolean;
  levelName: string;
  status: 'upcoming' | 'live' | 'final';
  options: CrapsOptions;
  level: number;
  unlocked: BetId[];
  chips: number;
  onTable: number;
  table: Partial<Record<string, number>>;
  point: number | null;
  net: number;
  place: number | null;
  players: number;
  movePts: number;
  mpChips: number; // chips Move points gave today
  mpNext: number | null; // Move points to the next +50 (null at the cap)
  cardioPts: number;
  strengthPts: number;
  outOfChips: boolean;
  canRebuy: boolean;
  rollsToday: number;
  todayNet: number;
  bestWin: number;
  mpChipsPer: number;
  mpPer: number;
  rebuysLeft: number;
  rebuyChips: number;
  perks: { secondWind: boolean; secondWindUsed: boolean; highRoller: boolean; windNeed: number; rollerNeed: number };
  limits: { min: number; max: number; oddsMult: number };
  // Newest first.
  recent: [number, number][];
  streak: number;
  rolls: number;
  board: CrapsBoardRow[];
  around: CrapsBoardRow[];
  prizes: CrapsPrizes | null;
  paw: { places: number[]; top10: number } | null;
  isGlobal: boolean;
  raw: any;
}

function toRow(r: any): CrapsBoardRow {
  return {
    userId: String(r?.user_id ?? ''),
    name: String(r?.name ?? ''),
    initials: String(r?.initials ?? ''),
    iconId: r?.icon_id ?? null,
    country: r?.country ?? null,
    pos: num(r?.pos ?? r?.place),
    tied: !!r?.tied,
    net: num(r?.net),
    rolls: num(r?.rolls),
    isMe: !!r?.is_me,
  };
}

function toTable(t: any): Partial<Record<string, number>> {
  const out: Partial<Record<string, number>> = {};
  if (t && typeof t === 'object') for (const [k, v] of Object.entries(t)) if (num(v) > 0) out[k] = num(v);
  return out;
}

export function toCrapsState(d: any): CrapsState {
  const o = d?.options ?? {};
  const perks = d?.perks ?? {};
  const lim = d?.limits ?? {};
  const cfg = d?.config ?? {};
  const pz = d?.prizes ?? null;
  return {
    canPlay: d?.can_play !== false,
    reason: d?.reason ?? null,
    started: d?.started !== false,
    over: !!d?.over,
    joined: d?.joined !== false,
    status: d?.over ? 'final' : d?.started === false ? 'upcoming' : 'live',
    options: {
      chipsMode: o.chips_mode === 'week' ? 'week' : 'day',
      topUp: num(o.top_up),
      bets: o.bets === 'any' ? 'any' : 'unlock',
      training: (d?.training ?? o.training) !== false,
    },
    level: Math.max(1, Math.min(5, num(d?.level ?? 1))),
    levelName: String(d?.level_name ?? ''),
    unlocked: ((d?.unlocked ?? []) as string[]) as BetId[],
    chips: num(d?.chips),
    onTable: num(d?.on_table),
    table: toTable(d?.table),
    point: numOrNull(d?.point),
    net: num(d?.net),
    place: numOrNull(d?.rank),
    players: num(d?.players ?? d?.played),
    movePts: num(d?.points),
    mpChips: num(d?.mp_chips_today),
    mpNext: d?.mp_next_at == null ? null : num(d?.mp_to_next),
    cardioPts: num(d?.cardio_pts),
    strengthPts: num(d?.strength_pts),
    outOfChips: !!d?.out_of_chips,
    canRebuy: !!d?.can_rebuy,
    rollsToday: num(d?.rolls_today),
    todayNet: num(d?.today_net),
    bestWin: num(d?.best_win),
    mpChipsPer: num(cfg.mp_chips ?? 50),
    mpPer: num(cfg.mp_per ?? 1000),
    rebuysLeft: num(d?.rebuys_left),
    rebuyChips: num(cfg.rebuy_chips ?? 100),
    perks: {
      secondWind: !!perks.second_wind,
      secondWindUsed: !!perks.second_wind_used,
      highRoller: !!perks.high_roller,
      windNeed: num(cfg.wind_cardio ?? 1500),
      rollerNeed: num(cfg.roller_strength ?? 1500),
    },
    limits: { min: num(lim.table_min ?? 5), max: num(lim.table_max ?? 100), oddsMult: num(lim.odds_mult ?? 3) },
    recent: ((d?.last_rolls ?? []) as any[]).map((r) => [num(r?.[0]), num(r?.[1])] as [number, number]),
    streak: num(d?.streak),
    rolls: num(d?.rolls),
    board: ((d?.board?.top ?? []) as any[]).map(toRow),
    around: ((d?.board?.around ?? []) as any[]).map(toRow),
    prizes: pz ? { places: ((pz.places ?? []) as unknown[]).map(num), top10: num(pz.top10) } : null,
    paw: pz && (pz.paw_places || pz.paw_top10 != null) ? { places: ((pz.paw_places ?? []) as unknown[]).map(num), top10: num(pz.paw_top10) } : null,
    isGlobal: !!d?.is_global,
    raw: d,
  };
}

export async function getCrapsState(challengeId: string, steps?: number | null): Promise<CrapsState> {
  return toCrapsState(await rpc('craps_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export interface CrapsResult {
  bet: string;
  stake: number;
  outcome: 'win' | 'lose' | 'push' | 'move';
  profit: number;
  to: string | null;
}

export interface CrapsRoll {
  d1: number;
  d2: number;
  total: number;
  pointBefore: number | null;
  point: number | null;
  results: CrapsResult[];
  chips: number;
  onTable: number;
  table: Partial<Record<string, number>>;
  net: number;
  sevenOut: boolean;
  secondWindUsed: boolean;
  streak: number;
}

export async function rollCraps(
  challengeId: string,
  bets: { bet: string; amount: number }[],
  take: string[],
  flick: { power: number; angle: number } | null,
): Promise<CrapsRoll> {
  const d = await rpc<any>('craps_roll', { p_challenge: challengeId, p_bets: bets, p_take: take, p_flick: flick });
  return {
    d1: num(d?.d1),
    d2: num(d?.d2),
    total: num(d?.total ?? num(d?.d1) + num(d?.d2)),
    pointBefore: numOrNull(d?.point_before),
    point: numOrNull(d?.point),
    results: ((d?.results ?? []) as any[]).map((r) => ({
      bet: String(r.bet),
      stake: num(r.stake),
      outcome: (r.outcome ?? 'lose') as CrapsResult['outcome'],
      profit: num(r.profit),
      to: r.to ?? null,
    })),
    chips: num(d?.chips),
    onTable: num(d?.on_table),
    table: toTable(d?.table),
    net: num(d?.net),
    sevenOut: !!d?.seven_out,
    secondWindUsed: !!d?.second_wind_used,
    streak: num(d?.streak),
  };
}

export async function rebuyCraps(challengeId: string): Promise<{ chips: number; added: number; rebuysLeft: number }> {
  const d = await rpc<any>('craps_rebuy', { p_challenge: challengeId });
  return { chips: num(d?.chips), added: num(d?.added), rebuysLeft: num(d?.rebuys_left) };
}

export interface CrapsBoard {
  rows: CrapsBoardRow[];
  me: { pos: number; tied: boolean; net: number; rolls: number } | null;
  players: number;
  field: number;
  status: 'upcoming' | 'live' | 'final';
  podium: { place: number; tied: boolean; userId: string; name: string; initials: string; iconId: string | null; net: number; bones: number; coins: number }[];
  myPrizes: { paid: boolean; place: number | null; bones: number; coins: number } | null;
}

export async function getCrapsBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<CrapsBoard> {
  const d = await rpc<any>('craps_board', { p_challenge: challengeId, p_tab: tab });
  return {
    rows: ((d?.rows ?? []) as any[]).map(toRow),
    me: d?.me ? { pos: num(d.me.pos), tied: !!d.me.tied, net: num(d.me.net), rolls: num(d.me.rolls) } : null,
    players: num(d?.played),
    field: num(d?.field),
    status: (d?.status ?? 'live') as CrapsBoard['status'],
    podium: ((d?.podium ?? []) as any[]).map((x) => ({
      place: num(x.place),
      tied: !!x.tied,
      userId: String(x.user_id ?? ''),
      name: String(x.name ?? ''),
      initials: String(x.initials ?? ''),
      iconId: x.icon_id ?? null,
      net: num(x.net),
      bones: num(x.bones),
      coins: num(x.coins),
    })),
    myPrizes: d?.my_prizes ? { paid: !!d.my_prizes.paid, place: numOrNull(d.my_prizes.place), bones: num(d.my_prizes.place_bones), coins: num(d.my_prizes.place_coins) } : null,
  };
}

// The creator, right after making the game (before anyone rolls).
export async function setCrapsOptions(challengeId: string, o: CrapsOptions): Promise<void> {
  await rpc('craps_set_options', {
    p_challenge: challengeId,
    p_chips_mode: o.chipsMode,
    p_top_up: o.chipsMode === 'week' ? o.topUp : 0,
    p_bets: o.bets,
    p_training: o.training,
  });
}

// An admin, right after publishing a Global: the Bones prizes.
export async function setupGlobalCraps(challengeId: string, prizes: CrapsPrizes | null): Promise<void> {
  await rpc('craps_setup_global', { p_challenge: challengeId, p_prizes: prizes ? { places: prizes.places, top10: prizes.top10 } : null });
}

// ── Admin ──

export const CRAPS_CONFIG_KEYS: [string, string, number][] = [
  ['start_chips', 'Chips to start', 500],
  ['mp_chips', 'Chips per Move points step', 50],
  ['mp_per', 'Move points a step', 1000],
  ['mp_cap', 'Most Move-point chips a day', 500],
  ['rebuy_chips', 'Chips a rebuy', 100],
  ['rebuy_per', 'Move points a rebuy', 1000],
  ['table_min', 'Table minimum', 5],
  ['table_max', 'Most on one bet', 100],
  ['roller_max', 'Most on one bet, High roller', 200],
  ['odds_mult', 'Odds up to (× line)', 3],
  ['roller_odds', 'Odds up to, High roller', 5],
  ['wind_cardio', 'Cardio for Second wind', 1500],
  ['roller_strength', 'Strength for High roller', 1500],
  ['roll_gap_ms', 'Fastest between rolls (ms)', 1200],
  ['bone_top10', 'Bones, 4th to 10th', 100],
  ['paw_top10', 'Paw Coins, 4th to 10th', 200],
];

export interface CrapsOverview {
  raw: Record<string, any>;
  games: { id: string; name: string; global: boolean; players: number; played: number; rolls: number; live: boolean; chipsMode: string; bets: string }[];
  playedEver: number;
  people7d: number;
  rollsToday: number;
  rolls7d: number;
  rollsEver: number;
  sevenOuts7d: number;
  byBet: { bet: string; level: number; placed: number; chips: number; win: number; lose: number; push: number; won: number; lost: number }[];
  levels: Record<string, number>;
  given: { stack: number; move: number; topup: number; rebuy: number };
  rebuys: number;
  rebuyers: number;
  topups: number;
  perks: { secondWindUsed: number; windPeople: number; rollerPeople: number };
  biggestWin: number;
  bestNet: number;
  bonesPaid: number;
  coinsPaid: number;
  config: Record<string, any>;
}

export async function getCrapsOverview(): Promise<CrapsOverview | null> {
  const { data, error } = await requireClient().rpc('admin_craps_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    raw: d,
    games: ((d.games ?? []) as any[]).map((g) => ({
      id: String(g.id),
      name: String(g.name ?? ''),
      global: !!g.global,
      players: num(g.players),
      played: num(g.played),
      rolls: num(g.rolls),
      live: !!g.live,
      chipsMode: String(g.chips_mode ?? 'day'),
      bets: String(g.bets ?? 'unlock'),
    })),
    playedEver: num(d.played_ever),
    people7d: num(d.people_7d),
    rollsToday: num(d.rolls_today),
    rolls7d: num(d.rolls_7d),
    rollsEver: num(d.rolls_ever),
    sevenOuts7d: num(d.seven_outs_7d),
    byBet: ((d.by_bet ?? []) as any[]).map((b) => ({
      bet: String(b.bet),
      level: num(b.level),
      placed: num(b.placed),
      chips: num(b.chips),
      win: num(b.win),
      lose: num(b.lose),
      push: num(b.push),
      won: num(b.won),
      lost: num(b.lost),
    })),
    levels: (d.levels ?? {}) as Record<string, number>,
    given: { stack: num(d.given?.stack), move: num(d.given?.move), topup: num(d.given?.topup), rebuy: num(d.given?.rebuy) },
    rebuys: num(d.rebuys),
    rebuyers: num(d.rebuyers),
    topups: num(d.topups),
    perks: { secondWindUsed: num(d.perks?.second_wind_used), windPeople: num(d.perks?.wind_people), rollerPeople: num(d.perks?.roller_people) },
    biggestWin: num(d.biggest_win),
    bestNet: num(d.best_net),
    bonesPaid: num(d.bones_paid),
    coinsPaid: num(d.coins_paid),
    config: (d.config ?? {}) as Record<string, any>,
  };
}

// Admin's one line: "8 rolled this week · 412 rolls".
export function crapsSummary(o: CrapsOverview): string {
  if (o.playedEver === 0) return 'No rolls yet';
  return `${o.people7d} rolled this week · ${o.rolls7d.toLocaleString()} rolls · ${o.playedEver} ever`;
}

export async function setCrapsConfig(p: Record<string, unknown>): Promise<Record<string, any>> {
  return rpc('admin_set_craps_config', { p });
}
