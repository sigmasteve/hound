import { supabase } from '../lib/supabase';
import { localDayKey } from '../challenges/challengeDays';
import type { GearKey } from './gear';
import type { PowersUsed } from './powers';
import { DEFAULT_SPEED, type DoorsUsed, type TrailSpeed } from './trailPath';
import { GOLDEN_FALLBACK, type TrailLooks } from './trailLooks';

// Fetch Trail's server calls (0325_fetch_trail.sql).

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Hound isn’t connected.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}
const num = (v: unknown) => Number(v ?? 0) || 0;

export interface GearCount {
  left: number;
  earned: number;
  per: number;
  // 0466: every this many of the day's Move points (steps included) also
  // earns one (Spring paws and Treat magnet only; 0 is off or a server before it).
  any: number;
}
export interface FetchItem {
  id: string;
  category: 'board' | 'rocket' | 'trail' | 'extra';
  name: string;
  price: number;
  // 0344: the price in treats (price × the jar's rate, rounded up).
  priceTreats: number;
  seasonal: boolean;
  owned: boolean;
}
export interface BoardRow {
  userId: string;
  name: string;
  score: number;
  meters: number;
  treats: number;
  golden: number;
  me: boolean;
}
export interface FetchState {
  enabled: boolean;
  gear: Record<GearKey, GearCount>;
  points: number;
  goldenPrices: number[];
  bones: number;
  best: { score: number; meters: number; treats: number; golden: number } | null;
  runsToday: number;
  board: BoardRow[];
  items: FetchItem[];
  equipped: TrailLooks;
  speed: TrailSpeed;
  // Your place today among everyone's best runs (null before your first
  // run), and how many ran (0328).
  myPlace: number | null;
  runners: number;
  // The Treat jar (0344): each day's best run for treats banks; spent in the shop.
  jar: { balance: number; banked: number; perBone: number; dayCap: number };
}

export async function getFetchState(now = new Date()): Promise<FetchState> {
  const d = await rpc<any>('fetch_state', { p_local_date: localDayKey(now) });
  const g = d.gear ?? {};
  const per = g.per ?? {};
  const gear = Object.fromEntries(
    (['board', 'rocket', 'jump', 'magnet'] as GearKey[]).map((k) => [k, { left: num(g[k]?.left), earned: num(g[k]?.earned), per: num(per[k]), any: k === 'jump' || k === 'magnet' ? num(per.any) : 0 }]),
  ) as Record<GearKey, GearCount>;
  return {
    enabled: d.enabled !== false,
    gear,
    points: num(g.points),
    goldenPrices: Array.isArray(d.golden_prices) ? d.golden_prices.map(num) : GOLDEN_FALLBACK,
    bones: num(d.bones),
    best: d.best ? { score: num(d.best.score), meters: num(d.best.meters), treats: num(d.best.treats), golden: num(d.best.golden) } : null,
    runsToday: num(d.runs_today),
    board: (d.board ?? []).map((r: any) => ({
      userId: String(r.user_id),
      name: String(r.name),
      score: num(r.score),
      meters: num(r.meters),
      treats: num(r.treats),
      golden: num(r.golden),
      me: !!r.me,
    })),
    items: (d.items ?? []).map((i: any) => ({
      id: String(i.id),
      category: i.category,
      name: String(i.name),
      price: num(i.price),
      priceTreats: num(i.price_treats) || Math.ceil(num(i.price) * 2.5),
      seasonal: !!i.seasonal,
      owned: !!i.owned,
    })),
    jar: { balance: num(d.jar?.balance), banked: num(d.jar?.banked), perBone: num(d.jar?.per_bone) || 2.5, dayCap: num(d.jar?.day_cap) || 1000 },
    equipped: {
      board: d.equipped?.board ?? 'board_classic',
      rocket: d.equipped?.rocket ?? 'rocket_classic',
      trail: d.equipped?.trail ?? 'trail_woodland',
      extra: d.equipped?.extra ?? null,
    },
    speed: d.speed ? { start: num(d.speed.start) || DEFAULT_SPEED.start, per100: num(d.speed.per100), max: num(d.speed.max) || DEFAULT_SPEED.max } : DEFAULT_SPEED,
    myPlace: d.my_place == null ? null : num(d.my_place),
    runners: num(d.runners),
  };
}

export const startRun = (now = new Date()) => rpc<string>('fetch_run_start', { p_local_date: localDayKey(now) });
export const spendGear = (run: string, key: GearKey) => rpc<number>('fetch_use_gear', { p_run: run, p_key: key });
export async function buyGolden(run: string): Promise<{ bones: number; golden: number; price: number; nextPrice: number | null }> {
  const d = await rpc<any>('fetch_golden', { p_run: run });
  return { bones: num(d.bones), golden: num(d.golden), price: num(d.price), nextPrice: d.next_price == null ? null : num(d.next_price) };
}
export type RunCrash = 'log' | 'bush' | 'fence' | 'root' | 'quit';
// Saves the run's progress while it runs (0339), so a run the app never
// finished (it closed mid-run) still counts with its last saved distance.
export async function checkpointRun(run: string, meters: number, treats: number, doors?: DoorsUsed, powers?: PowersUsed) {
  await rpc('fetch_run_checkpoint', { p_run: run, p_meters: meters, p_treats: treats, p_doors: doors ?? {}, p_powers: powers ?? {} });
}

// 0372: the run's trail (seed) and trace, so it can be raced as a ghost, and
// the ghost it raced, if any.
export interface RunGhostPart {
  seed: number;
  trace: number[];
  ghost: string | null;
}
export async function finishRun(run: string, meters: number, treats: number, crash: RunCrash, doors?: DoorsUsed, powers?: PowersUsed, g?: RunGhostPart) {
  // 0338: the run's power-ups (the server allows for 2× Treats and keeps them for Admin).
  const d = await rpc<any>('fetch_run_finish', {
    p_run: run,
    p_meters: meters,
    p_treats: treats,
    p_crash: crash,
    p_doors: doors ?? {},
    p_powers: powers ?? {},
    ...(g ? { p_seed: g.seed, p_trace: g.trace, p_ghost: g.ghost } : {}),
  });
  return {
    meters: num(d.meters),
    treats: num(d.treats),
    score: num(d.score),
    best: num(d.best),
    newBest: !!d.new_best,
    ghost: d.ghost ? { won: !!d.ghost.won, score: num(d.ghost.score), by: num(d.ghost.by) } : null,
  };
}

// ── Ghost mode (0372) ──

export type GhostKind = 'back' | 'today' | 'best' | 'mine_best' | 'mine_today' | 'mine' | 'friend';
export interface GhostRow {
  run: string;
  userId: string;
  me: boolean;
  name: string;
  hound: string | null;
  kind: GhostKind;
  score: number;
  meters: number;
  treats: number;
  day: string;
  tries: number;
  beaten: boolean;
  // 'back': how much their run beat your ghost by.
  by?: number;
}
export interface GhostList {
  back: GhostRow[];
  today: GhostRow[];
  best: GhostRow[];
  mine: GhostRow[];
  friends: number;
}
const toGhostRow = (r: any): GhostRow => ({
  run: String(r.run),
  userId: String(r.user_id),
  me: !!r.me,
  name: String(r.name ?? ''),
  hound: r.hound ? String(r.hound) : null,
  kind: r.kind,
  score: num(r.score),
  meters: num(r.meters),
  treats: num(r.treats),
  day: String(r.day ?? ''),
  tries: num(r.tries),
  beaten: !!r.beaten,
  by: r.by == null ? undefined : num(r.by),
});
export async function getGhosts(now = new Date()): Promise<GhostList> {
  const d = await rpc<any>('fetch_ghosts', { p_local_date: localDayKey(now) });
  return {
    back: (d?.back ?? []).map(toGhostRow),
    today: (d?.today ?? []).map(toGhostRow),
    best: (d?.best ?? []).map(toGhostRow),
    mine: (d?.mine ?? []).map(toGhostRow),
    friends: num(d?.friends),
  };
}
export interface Ghost extends GhostRow {
  seed: number;
  trace: number[];
  // The hound's Kennel look, for drawing it (houndLookOf takes these).
  look: { coatId: string | null; breedId: string | null; ears: string | null; neckId: string | null } | null;
}
export async function getGhost(run: string): Promise<Ghost> {
  const d = await rpc<any>('fetch_ghost', { p_run: run });
  return {
    ...toGhostRow(d),
    seed: num(d.seed),
    trace: Array.isArray(d.trace) ? d.trace.map(num) : [],
    look: d.look ? { coatId: d.look.coat_id ?? null, breedId: d.look.breed_id ?? null, ears: d.look.ears ?? null, neckId: d.look.neck_id ?? null } : null,
  };
}

export interface GhostOverview {
  pushOn: boolean;
  tried: number;
  races: number;
  racers7d: number;
  races7d: number;
  friendRaces7d: number;
  ownRaces7d: number;
  wins7d: number;
  friendWins7d: number;
  raceBacks7d: number;
  pushes7d: number;
  pushOpens7d: number;
  tracedRuns7d: number;
  runs7d: number;
  top: { name: string; races: number }[];
}
export async function getGhostOverview(): Promise<GhostOverview | null> {
  try {
    const d = await rpc<any>('admin_fetch_ghost_overview');
    return {
      pushOn: d.push_on !== false,
      tried: num(d.tried),
      races: num(d.races),
      racers7d: num(d.racers_7d),
      races7d: num(d.races_7d),
      friendRaces7d: num(d.friend_races_7d),
      ownRaces7d: num(d.own_races_7d),
      wins7d: num(d.wins_7d),
      friendWins7d: num(d.friend_wins_7d),
      raceBacks7d: num(d.race_backs_7d),
      pushes7d: num(d.pushes_7d),
      pushOpens7d: num(d.push_opens_7d),
      tracedRuns7d: num(d.traced_runs_7d),
      runs7d: num(d.runs_7d),
      top: (d.top ?? []).map((x: any) => ({ name: String(x.name), races: num(x.races) })),
    };
  } catch {
    return null;
  }
}
export const ghostSummary = (o: GhostOverview) => `${o.racers7d} raced a ghost this week · ${o.friendRaces7d} against a friend`;
export function noteFetch(event: 'packs_open' | 'pack_bought', run: string | null): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('fetch_note', { p_event: event, p_run: run })).catch(() => {});
}
// Bones (as before) or treats from the jar (0344). A Bones buy sends no p_with, so it's the same call as before.
export const buyItem = (item: string, pay: 'bones' | 'treats' = 'bones', now = new Date()) =>
  rpc<number>('fetch_buy', { p_local_date: localDayKey(now), p_item: item, ...(pay === 'treats' ? { p_with: 'treats' } : {}) });
export const equipItem = (item: string, now = new Date()) => rpc<void>('fetch_equip', { p_local_date: localDayKey(now), p_item: item });

// ── Admin ──

export interface FetchOverview {
  config: { enabled: boolean; boardPer: number; rocketPer: number; jumpPer: number; magnetPer: number; anyPer: number; speed: TrailSpeed; treatsPerBone: number; treatsDayCap: number };
  // 0344: the Treat jar: banked and spent (all time), by how many, and what bought with what.
  jar: { banked: number; spent: number; spenders: number; boughtTreats: number; boughtBones: number; boughtTreats7d: number };
  tried: number;
  people7d: number;
  runs7d: number;
  avgMeters7d: number;
  bestMeters7d: number;
  avgScore7d: number;
  bestScore7d: number;
  golden7d: number;
  goldenPeople7d: number;
  goldenBones7d: number;
  goldenExtraMeters7d: number;
  packsOpen7d: number;
  packsBought7d: number;
  gear7d: Record<GearKey, number>;
  shopBones7d: number;
  shopTop: { name: string; owners: number }[];
  doors7d: DoorsUsed & { people: number };
  // 0338: power-ups picked up this week, crashes a Shield saved, and by how many people.
  powers7d: { double: number; slow: number; shield: number; saved: number; people: number };
}

export async function getFetchOverview(): Promise<FetchOverview | null> {
  try {
    const d = await rpc<any>('admin_fetch_overview');
    const c = d.config ?? {};
    const g = d.gear_7d ?? {};
    return {
      config: {
        enabled: c.enabled !== false,
        boardPer: num(c.board_per),
        rocketPer: num(c.rocket_per),
        jumpPer: num(c.jump_per),
        magnetPer: num(c.magnet_per),
        anyPer: num(c.any_per),
        speed: { start: num(c.speed_start) || DEFAULT_SPEED.start, per100: num(c.speed_per100), max: num(c.speed_max) || DEFAULT_SPEED.max },
        treatsPerBone: num(c.treats_per_bone) || 2.5,
        treatsDayCap: num(c.treats_day_cap) || 1000,
      },
      jar: {
        banked: num(d.jar?.banked),
        spent: num(d.jar?.spent),
        spenders: num(d.jar?.spenders),
        boughtTreats: num(d.jar?.bought_treats),
        boughtBones: num(d.jar?.bought_bones),
        boughtTreats7d: num(d.jar?.bought_treats_7d),
      },
      tried: num(d.tried),
      people7d: num(d.people_7d),
      runs7d: num(d.runs_7d),
      avgMeters7d: num(d.avg_meters_7d),
      bestMeters7d: num(d.best_meters_7d),
      avgScore7d: num(d.avg_score_7d),
      bestScore7d: num(d.best_score_7d),
      golden7d: num(d.golden_7d),
      goldenPeople7d: num(d.golden_people_7d),
      goldenBones7d: num(d.golden_bones_7d),
      goldenExtraMeters7d: num(d.golden_extra_meters_7d),
      packsOpen7d: num(d.packs_open_7d),
      packsBought7d: num(d.packs_bought_7d),
      gear7d: { board: num(g.board), rocket: num(g.rocket), jump: num(g.jump), magnet: num(g.magnet) },
      shopBones7d: num(d.shop_bones_7d),
      shopTop: (d.shop_top ?? []).map((x: any) => ({ name: String(x.name), owners: num(x.owners) })),
      doors7d: { skip: num(d.doors_7d?.skip), room: num(d.doors_7d?.room), squirrel: num(d.doors_7d?.squirrel), caught: num(d.doors_7d?.caught), people: num(d.doors_7d?.people) },
      powers7d: {
        double: num(d.powers_7d?.double),
        slow: num(d.powers_7d?.slow),
        shield: num(d.powers_7d?.shield),
        saved: num(d.powers_7d?.saved),
        people: num(d.powers_7d?.people),
      },
    };
  } catch {
    return null;
  }
}

export const setFetchConfig = (
  p: Partial<{
    enabled: boolean;
    board_per: number;
    rocket_per: number;
    jump_per: number;
    magnet_per: number;
    any_per: number;
    speed_start: number;
    speed_per100: number;
    speed_max: number;
    treats_per_bone: number;
    treats_day_cap: number;
    ghost_push: boolean;
  }>,
) => rpc<void>('admin_set_fetch_config', { p });

export function fetchSummary(o: FetchOverview): string {
  return `${o.people7d} ran this week · ${o.golden7d} Golden ${o.golden7d === 1 ? 'Bone' : 'Bones'}`;
}

// The board's three tabs (0337; Steve, Dec 2026: "Today's runs, Friends,
// All-time"): today for everyone, today for you and your friends, and
// everyone's best run ever (with its day). The top 25, and your own row.
export type BoardTab = 'today' | 'friends' | 'alltime';
export interface BoardTabRow {
  place: number;
  userId: string;
  name: string;
  score: number;
  meters: number;
  treats: number;
  golden: number;
  day: string;
  me: boolean;
}
export interface FetchBoardTab {
  tab: BoardTab;
  rows: BoardTabRow[];
  me: BoardTabRow | null;
  count: number;
}
const toTabRow = (r: any): BoardTabRow => ({
  place: num(r.place),
  userId: String(r.user_id),
  name: String(r.name),
  score: num(r.score),
  meters: num(r.meters),
  treats: num(r.treats),
  golden: num(r.golden),
  day: String(r.day ?? ''),
  me: !!r.me,
});
export async function getFetchBoard(tab: BoardTab, now = new Date()): Promise<FetchBoardTab> {
  const d = await rpc<any>('fetch_board', { p_local_date: localDayKey(now), p_tab: tab });
  return { tab, rows: (d?.rows ?? []).map(toTabRow), me: d?.me ? toTabRow(d.me) : null, count: num(d?.count) };
}
