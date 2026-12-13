import { supabase } from '../lib/supabase';
import { localDayKey } from '../challenges/challengeDays';

// Bone Pile's server calls (0390_bone_pile.sql): your hound's tile game,
// like Fetch Trail. The server deals the pile (always solvable, the same for
// everyone on today's), reshuffles it (a Dig or a Golden Bone), and checks
// every match when a pile ends; the phone plays it in 3D.

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Hound isn’t connected.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}
const num = (v: unknown) => Number(v ?? 0) || 0;
const numOrNull = (v: unknown) => (v == null ? null : Number(v));
const today = () => localDayKey(new Date());

export type SpecialKind = 'sniff' | 'dig' | 'rewind' | 'fetch' | 'zoomies';
export const SPECIALS: SpecialKind[] = ['sniff', 'dig', 'rewind', 'fetch', 'zoomies'];
export type Bag = Record<SpecialKind, number>;
export type Cell = [number, number, number];
// [t_ms, kind, a, b]: m match, f Fetch, u Rewind, h Sniff, z Zoomies.
export type Move = [number, 'm' | 'f' | 'u' | 'h' | 'z', number?, number?];

export interface BoneConfig {
  timeS: number;
  comboS: number;
  pairPts: number;
  comboCap: number;
  secPts: number;
  zoomiesS: number;
  goldenS: number;
  // Free shuffles a pile when no pair is left (0397).
  freeShuffles: number;
  goldenPrices: number[];
  packGoal: number;
  maxEach: number;
}
export interface BonePerson {
  userId: string;
  name: string;
  initials: string;
  iconId: string | null;
  score: number | null;
  pairs: number | null;
  cleared: boolean;
  golden: number;
  playing: boolean;
  trace: number[];
  // Each pile's best today (0393), so a race is on the pile being played.
  levels: Record<number, { score: number; trace: number[] }>;
  me: boolean;
}
// One of the day's three piles (0393): the same for everyone, harder each
// time. Open once the one before has been played.
export interface BonePileLevel {
  level: 1 | 2 | 3;
  shape: string;
  tiles: number;
  timeS: number;
  // How many tile types it's dealt from (0395: 9, 18, 36 by default).
  types: number;
  best: { score: number; pairs: number; cleared: boolean } | null;
  open: boolean;
}
export const PILE_NAME: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
export interface BonePack {
  clubId: string;
  name: string;
  color: string | null;
  pairs: number;
  goal: number;
  mine: number;
}
export interface BoneAsk {
  id: number;
  userId: string;
  name: string;
}
export interface BoneState {
  enabled: boolean;
  canPlay: boolean;
  shape: string;
  // The day's three piles and the next to play (0393); empty before it.
  piles: BonePileLevel[];
  nextLevel: number;
  myBest: { score: number; pairs: number; cleared: boolean; golden: number } | null;
  myPlace: number | null;
  players: number;
  top: BonePerson[];
  friends: BonePerson[];
  packs: BonePack[];
  bag: Bag;
  next: { kind: SpecialKind; need: number } | null;
  points: { all: number; strength: number; cardio: number };
  config: BoneConfig;
  askToday: boolean;
  giftToday: boolean;
  asks: BoneAsk[];
  openRun: number | null;
}

function toBag(d: any): Bag {
  return { sniff: num(d?.sniff), dig: num(d?.dig), rewind: num(d?.rewind), fetch: num(d?.fetch), zoomies: num(d?.zoomies) };
}
function toPerson(r: any): BonePerson {
  return {
    userId: String(r?.user_id ?? ''),
    name: String(r?.name ?? ''),
    initials: String(r?.initials ?? (r?.name ? String(r.name)[0] : '?')),
    iconId: r?.icon_id ?? null,
    score: numOrNull(r?.score),
    pairs: numOrNull(r?.pairs),
    cleared: !!r?.cleared,
    golden: num(r?.golden),
    playing: !!r?.playing,
    trace: ((r?.trace ?? []) as unknown[]).map(num),
    levels: Object.fromEntries(
      Object.entries((r?.levels ?? {}) as Record<string, any>).map(([k, v]) => [Number(k), { score: num(v?.score), trace: ((v?.trace ?? []) as unknown[]).map(num) }]),
    ),
    me: !!r?.me,
  };
}
function toPile(p: any): BonePileLevel {
  return {
    level: (num(p?.level) || 1) as 1 | 2 | 3,
    shape: String(p?.shape ?? 'doghouse'),
    tiles: num(p?.tiles),
    timeS: num(p?.time_s),
    types: num(p?.types) || 9,
    best: p?.best ? { score: num(p.best.score), pairs: num(p.best.pairs), cleared: !!p.best.cleared } : null,
    open: !!p?.open,
  };
}
export const DEFAULT_BONE_CONFIG: BoneConfig = {
  timeS: 360,
  comboS: 3,
  pairPts: 100,
  comboCap: 5,
  secPts: 10,
  zoomiesS: 20,
  goldenS: 45,
  freeShuffles: 1,
  goldenPrices: [100, 150, 250, 375, 500],
  packGoal: 1000,
  maxEach: 5,
};
function toConfig(c: any): BoneConfig {
  const d = DEFAULT_BONE_CONFIG;
  return {
    timeS: num(c?.time_s) || d.timeS,
    comboS: num(c?.combo_s) || d.comboS,
    pairPts: num(c?.pair_pts) || d.pairPts,
    comboCap: num(c?.combo_cap) || d.comboCap,
    secPts: c?.sec_pts == null ? d.secPts : num(c.sec_pts),
    zoomiesS: num(c?.zoomies_s) || d.zoomiesS,
    goldenS: num(c?.golden_s) || d.goldenS,
    freeShuffles: c?.free_shuffles == null ? d.freeShuffles : num(c.free_shuffles),
    goldenPrices: Array.isArray(c?.golden_prices) ? (c.golden_prices as unknown[]).map(num) : d.goldenPrices,
    packGoal: num(c?.pack_goal) || d.packGoal,
    maxEach: num(c?.max_each) || d.maxEach,
  };
}

export async function getBoneState(day = today()): Promise<BoneState> {
  const d = await rpc<any>('bone_state', { p_day: day });
  return {
    enabled: !!d?.enabled,
    canPlay: d?.can_play !== false && !!d?.enabled,
    shape: String(d?.today?.shape ?? 'doghouse'),
    piles: ((d?.today?.piles ?? []) as any[]).map(toPile),
    nextLevel: num(d?.today?.next_level) || 1,
    myBest: d?.today?.my_best
      ? { score: num(d.today.my_best.score), pairs: num(d.today.my_best.pairs), cleared: !!d.today.my_best.cleared, golden: num(d.today.my_best.golden) }
      : null,
    myPlace: numOrNull(d?.today?.my_place),
    players: num(d?.today?.players),
    top: ((d?.today?.top ?? []) as any[]).map(toPerson),
    friends: ((d?.friends ?? []) as any[]).map(toPerson),
    packs: ((d?.packs ?? []) as any[]).map((p) => ({
      clubId: String(p.club_id),
      name: String(p.name ?? ''),
      color: p.color ?? null,
      pairs: num(p.pairs),
      goal: num(p.goal) || 1000,
      mine: num(p.mine),
    })),
    bag: toBag(d?.bag),
    next: d?.next ? { kind: d.next.kind as SpecialKind, need: num(d.next.need) } : null,
    points: { all: num(d?.points?.all), strength: num(d?.points?.strength), cardio: num(d?.points?.cardio) },
    config: toConfig(d?.config),
    askToday: !!d?.ask_today,
    giftToday: !!d?.gift_today,
    asks: ((d?.asks ?? []) as any[]).map((a) => ({ id: num(a.id), userId: String(a.user_id ?? ''), name: String(a.name ?? '') })),
    openRun: numOrNull(d?.open_run),
  };
}

export interface BoneRun {
  run: number;
  shape: string;
  seed: number;
  cells: Cell[];
  faces: number[];
  timeS: number;
  bag: Bag;
  // Which of today's piles (0393); null for free play.
  level: number | null;
  // How many tile types it was dealt from (0395).
  types: number;
}
export async function startBonePile(mode: 'today' | 'free', shape?: string, level?: number, day = today()): Promise<BoneRun> {
  // p_set 2: this app draws the 34-tile set (0395); an older one is asked to update.
  const d = await rpc<any>('bone_start', { p_day: day, p_mode: mode, ...(shape ? { p_shape: shape } : {}), ...(level ? { p_level: level } : {}), p_set: 2 });
  return {
    level: numOrNull(d?.level),
    run: num(d?.run),
    shape: String(d?.shape ?? 'doghouse'),
    seed: num(d?.seed),
    cells: ((d?.cells ?? []) as unknown[][]).map((c) => [num(c[0]), num(c[1]), num(c[2])] as Cell),
    faces: ((d?.faces ?? []) as unknown[]).map(num),
    timeS: num(d?.time_s),
    bag: toBag(d?.bag),
    types: num(d?.types) || 9,
  };
}

export interface BoneShuffle {
  faces: number[];
  removed: boolean[];
  timeS: number;
  bag: Bag;
  bones: number | null;
  golden: number;
  priceNext: number | null;
}
export async function shuffleBonePile(run: number, moves: Move[], kind: 'dig' | 'golden' | 'free'): Promise<BoneShuffle> {
  const d = await rpc<any>('bone_shuffle', { p_run: run, p_moves: moves, p_kind: kind });
  return {
    faces: ((d?.faces ?? []) as unknown[]).map(num),
    removed: ((d?.removed ?? []) as unknown[]).map((v) => !!v),
    timeS: num(d?.time_s),
    bag: toBag(d?.bag),
    bones: numOrNull(d?.bones),
    golden: num(d?.golden),
    priceNext: numOrNull(d?.price_next),
  };
}

export interface BoneFinish {
  score: number;
  pairs: number;
  cleared: boolean;
  comboBest: number;
  timeLeftS: number;
  place: number | null;
  players: number;
  passed: { userId: string; name: string }[];
  ahead: { userId: string; name: string; score: number; trace: number[] } | null;
  pack: { clubId: string; name: string; pairs: number; goal: number; mineAdded: number }[];
  // Today's pile it was, the day's total now and the pile that opens (0393).
  level: number | null;
  dayScore: number | null;
  nextLevel: number | null;
}
export async function finishBonePile(run: number, moves: Move[], ended: 'cleared' | 'time' | 'quit'): Promise<BoneFinish> {
  const d = await rpc<any>('bone_finish', { p_run: run, p_moves: moves, p_ended: ended });
  return {
    score: num(d?.score),
    pairs: num(d?.pairs),
    cleared: !!d?.cleared,
    comboBest: num(d?.combo_best),
    timeLeftS: num(d?.time_left_s),
    place: numOrNull(d?.place),
    players: num(d?.players),
    passed: ((d?.passed ?? []) as any[]).map((p) => ({ userId: String(p.user_id), name: String(p.name ?? '') })),
    ahead: d?.ahead ? { userId: String(d.ahead.user_id), name: String(d.ahead.name ?? ''), score: num(d.ahead.score), trace: ((d.ahead.trace ?? []) as unknown[]).map(num) } : null,
    pack: ((d?.pack ?? []) as any[]).map((p) => ({ clubId: String(p.club_id), name: String(p.name ?? ''), pairs: num(p.pairs), goal: num(p.goal) || 1000, mineAdded: num(p.mine_added) })),
    level: numOrNull(d?.level),
    dayScore: numOrNull(d?.day_score),
    nextLevel: numOrNull(d?.next_level),
  };
}

export const waveBonePile = (to: string) => rpc<unknown>('bone_wave', { p_to: to });
export const dareBonePile = (to: string, score: number) => rpc<unknown>('bone_dare', { p_to: to, p_score: score });
export const askBonePile = async (run: number) => num(await rpc<unknown>('bone_ask', { p_run: run }));
export const giveBonePile = (ask: number) => rpc<unknown>('bone_give', { p_ask: ask });
export async function boneAskState(ask: number): Promise<{ userId: string; name: string } | null> {
  const d = await rpc<any>('bone_ask_state', { p_ask: ask });
  return d?.given_by ? { userId: String(d.given_by.user_id), name: String(d.given_by.name ?? '') } : null;
}

export type BoneBoardTab = 'today' | 'friends' | 'alltime';
export async function getBoneBoard(tab: BoneBoardTab, day = today()): Promise<{ rows: BonePerson[]; meRow: BonePerson | null; players: number }> {
  const d = await rpc<any>('bone_board', { p_day: day, p_tab: tab });
  return { rows: ((d?.rows ?? []) as any[]).map(toPerson), meRow: d?.me_row ? toPerson({ ...d.me_row, me: true }) : null, players: num(d?.players) };
}

// ── Admin ──
export interface BoneOverview {
  raw: Record<string, any>;
  playersToday: number;
  playersWeek: number;
  playersEver: number;
  runsToday: number;
  clearedToday: number;
  config: Record<string, any>;
}
export async function getBoneOverview(): Promise<BoneOverview | null> {
  try {
    const d = await rpc<any>('admin_bone_overview');
    if (!d) return null;
    return {
      raw: d,
      playersToday: num(d.players_today),
      playersWeek: num(d.players_week),
      playersEver: num(d.players_ever),
      runsToday: num(d.runs_today),
      clearedToday: num(d.cleared_today),
      config: d.config ?? {},
    };
  } catch {
    return null;
  }
}
export const setBoneConfig = (p: Record<string, unknown>) => rpc<unknown>('admin_set_bone_config', { p });
export function boneSummary(o: BoneOverview): string {
  return `${o.playersToday} today · ${o.playersWeek} this week · ${o.clearedToday} piles cleared today${o.config?.enabled ? '' : ' · off'}`;
}
