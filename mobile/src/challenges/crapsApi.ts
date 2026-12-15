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
  mpChipsPer: number;
  mpPer: number;
  rebuysLeft: number;
  rebuyChips: number;
  perks: { secondWind: boolean; secondWindUsed: boolean; highRoller: boolean; windNeed: number; rollerNeed: number };
  limits: { min: number; max: number; oddsMult: number };
  recent: [number, number][];
  streak: number;
  rolls: number;
  board: CrapsBoardRow[];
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
  const o = d?.options ?? d?.game ?? {};
  const perks = d?.perks ?? {};
  const lim = d?.limits ?? {};
  const cfg = d?.config ?? {};
  return {
    canPlay: d?.can_play !== false,
    status: (d?.status ?? 'live') as CrapsState['status'],
    options: {
      chipsMode: o.chips_mode === 'week' ? 'week' : 'day',
      topUp: num(o.top_up),
      bets: o.bets === 'any' ? 'any' : 'unlock',
      training: o.training !== false,
    },
    level: Math.max(1, Math.min(5, num(d?.level ?? 1))),
    unlocked: ((d?.unlocked ?? []) as string[]) as BetId[],
    chips: num(d?.chips),
    onTable: num(d?.on_table),
    table: toTable(d?.table),
    point: numOrNull(d?.point),
    net: num(d?.net),
    place: numOrNull(d?.place),
    players: num(d?.players),
    movePts: num(d?.move_pts ?? d?.move_today),
    mpChips: num(d?.mp_chips_today ?? d?.mp_chips),
    mpNext: numOrNull(d?.mp_next),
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
    limits: { min: num(lim.min ?? cfg.table_min ?? 5), max: num(lim.max ?? cfg.table_max ?? 100), oddsMult: num(lim.odds_mult ?? cfg.odds_mult ?? 3) },
    recent: ((d?.recent ?? []) as any[]).map((r) => (Array.isArray(r) ? [num(r[0]), num(r[1])] : [num(r?.d1), num(r?.d2)]) as [number, number]),
    streak: num(d?.streak),
    rolls: num(d?.rolls),
    board: ((d?.board ?? d?.top ?? []) as any[]).map(toRow),
    prizes: d?.prizes ? { places: ((d.prizes.places ?? []) as unknown[]).map(num), top10: num(d.prizes.top10) } : null,
    paw: d?.paw ? { places: ((d.paw.places ?? []) as unknown[]).map(num), top10: num(d.paw.top10) } : null,
    isGlobal: !!d?.is_global,
    raw: d,
  };
}

export async function getCrapsState(challengeId: string): Promise<CrapsState> {
  return toCrapsState(await rpc('craps_state', { p_challenge: challengeId }));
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

export async function rebuyCraps(challengeId: string): Promise<CrapsState> {
  await rpc('craps_rebuy', { p_challenge: challengeId });
  return getCrapsState(challengeId);
}

export interface CrapsBoard {
  rows: CrapsBoardRow[];
  me: CrapsBoardRow | null;
  players: number;
  status: 'upcoming' | 'live' | 'final';
}

export async function getCrapsBoard(challengeId: string, tab: 'top' | 'friends' = 'top'): Promise<CrapsBoard> {
  const d = await rpc<any>('craps_board', { p_challenge: challengeId, p_tab: tab });
  return {
    rows: ((d?.rows ?? []) as any[]).map(toRow),
    me: d?.me ? { ...toRow(d.me), isMe: true } : null,
    players: num(d?.players ?? d?.played),
    status: (d?.status ?? 'live') as CrapsBoard['status'],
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

export interface CrapsOverview {
  raw: Record<string, any>;
}

export async function getCrapsOverview(): Promise<CrapsOverview | null> {
  const { data, error } = await requireClient().rpc('admin_craps_overview');
  if (error || !data) return null;
  return { raw: data as Record<string, any> };
}

export async function setCrapsConfig(p: Record<string, unknown>): Promise<Record<string, any>> {
  return rpc('admin_set_craps_config', { p });
}
