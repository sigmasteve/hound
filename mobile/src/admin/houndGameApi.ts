import { supabase } from '../lib/supabase';
import { rowToSummary, type AdminUserRow, type AdminUserSummary } from './adminApi';

// The hound game's numbers and levels for Admin (0486_hound_game.sql, 0487's Free play). The
// game itself is another app (sigmasteve/hound-game).

export interface HoundGameLevel {
  id: string;
  name: string;
  sort: number;
  // null: a new deal each day.
  seed: number | null;
  moves: number;
  maxScore: number;
  minSeconds: number;
  enabled: boolean;
  // A battle puzzle's won rounds pay battle points (0499).
  battle: boolean;
  players: number;
  runs: number;
  wins: number;
  avg: number | null;
  top: number | null;
  // Free play (0487); the numbers above are today's puzzle.
  freePlayers: number;
  freeRuns: number;
  freeTop: number | null;
}

export interface HoundGameOverview {
  players: number;
  today: number;
  week: number;
  madeHere: number;
  madeHereHound: number;
  scored: number;
  runs7d: number;
  wins7d: number;
  cameBack7d: number;
  free7d: number;
  freePeople7d: number;
  levels: HoundGameLevel[];
}

export async function getHoundGameOverview(): Promise<HoundGameOverview> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_overview');
  if (error) throw new Error(error.message);
  return {
    players: d.players,
    today: d.today,
    week: d.week,
    madeHere: d.made_here,
    madeHereHound: d.made_here_hound,
    scored: d.scored,
    runs7d: d.runs_7d,
    wins7d: d.wins_7d,
    cameBack7d: d.came_back_7d,
    free7d: d.free_7d ?? 0,
    freePeople7d: d.free_people_7d ?? 0,
    levels: (d.levels ?? []).map((l: any) => ({
      id: l.id,
      name: l.name,
      sort: l.sort,
      seed: l.seed,
      moves: l.moves,
      maxScore: l.max_score,
      minSeconds: l.min_seconds,
      enabled: l.enabled,
      battle: !!l.battle,
      players: l.players,
      runs: l.runs,
      wins: l.wins,
      avg: l.avg,
      top: l.top,
      freePlayers: l.free_players ?? 0,
      freeRuns: l.free_runs ?? 0,
      freeTop: l.free_top ?? null,
    })),
  };
}

export async function setHoundGameLevel(
  l: Pick<HoundGameLevel, 'id' | 'name' | 'sort' | 'seed' | 'moves' | 'maxScore' | 'minSeconds' | 'enabled' | 'battle'>
): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_level', {
    p_id: l.id,
    p_name: l.name,
    p_sort: l.sort,
    p_seed: l.seed,
    p_moves: l.moves,
    p_max_score: l.maxScore,
    p_min_seconds: l.minSeconds,
    p_enabled: l.enabled,
    p_battle: l.battle,
  });
  if (error) throw new Error(error.message);
}

// The fold's one line on Overview.
export function houndGameSummary(o: HoundGameOverview): string {
  if (o.players === 0) return 'Nobody has signed in yet';
  return `${o.today} in today · ${o.week} this week · ${o.madeHere} signed up there`;
}

// Paw Coins from the game (0488): the switch, the amounts and what's been paid.
export interface HoundGameCoins {
  enabled: boolean;
  dailyPts: number;
  freePts: number;
  findPts: number;
  findsDay: number;
  dayCap: number;
  firstPts: number;
  paid: number;
  paid7d: number;
  people: number;
  people7d: number;
  capped7d: number;
  byKind7d: Record<string, number>;
  spentByPlayers: number;
}

// null: the server doesn't have 0488 yet.
export async function getHoundGameCoins(): Promise<HoundGameCoins | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_coins_overview');
  if (error) return null;
  return {
    enabled: !!d.enabled,
    dailyPts: d.daily_pts,
    freePts: d.free_pts,
    findPts: d.find_pts,
    findsDay: d.finds_day,
    dayCap: d.day_cap,
    firstPts: d.first_pts,
    paid: d.paid ?? 0,
    paid7d: d.paid_7d ?? 0,
    people: d.people ?? 0,
    people7d: d.people_7d ?? 0,
    capped7d: d.capped_7d ?? 0,
    byKind7d: d.by_kind_7d ?? {},
    spentByPlayers: d.spent_by_players ?? 0,
  };
}

export async function setHoundGameCoins(
  c: Pick<HoundGameCoins, 'enabled' | 'dailyPts' | 'freePts' | 'findPts' | 'findsDay' | 'dayCap' | 'firstPts'>
): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_coins', {
    p_enabled: c.enabled,
    p_daily: c.dailyPts,
    p_free: c.freePts,
    p_find: c.findPts,
    p_finds_day: c.findsDay,
    p_day_cap: c.dayCap,
    p_first: c.firstPts,
  });
  if (error) throw new Error(error.message);
}

// The trading post (0495): the game's shop and trade-in for Paw Coins. Off
// until switched on here, and the game's Paw Coins must be on too.
export interface HoundGameShopItem {
  id: string;
  price: number;
  enabled: boolean;
  sort: number;
  sold: number;
}

export interface HoundGameShop {
  enabled: boolean;
  coinsOn: boolean;
  tradeFinds: number;
  tradePts: number;
  tradesDay: number;
  trades: number;
  trades7d: number;
  tradePaid: number;
  tradePaid7d: number;
  traders: number;
  traders7d: number;
  basketCapped7d: number;
  gave: { stick: number; stone: number; shell: number };
  sold: number;
  sold7d: number;
  spent: number;
  spent7d: number;
  buyers: number;
  items: HoundGameShopItem[];
}

// null: the server doesn't have 0495 yet.
export async function getHoundGameShop(): Promise<HoundGameShop | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_shop_overview');
  if (error) return null;
  return {
    enabled: !!d.enabled,
    coinsOn: !!d.coins_on,
    tradeFinds: d.trade_finds,
    tradePts: d.trade_pts,
    tradesDay: d.trades_day,
    trades: d.trades ?? 0,
    trades7d: d.trades_7d ?? 0,
    tradePaid: d.trade_paid ?? 0,
    tradePaid7d: d.trade_paid_7d ?? 0,
    traders: d.traders ?? 0,
    traders7d: d.traders_7d ?? 0,
    basketCapped7d: d.basket_capped_7d ?? 0,
    gave: { stick: d.gave?.stick ?? 0, stone: d.gave?.stone ?? 0, shell: d.gave?.shell ?? 0 },
    sold: d.sold ?? 0,
    sold7d: d.sold_7d ?? 0,
    spent: d.spent ?? 0,
    spent7d: d.spent_7d ?? 0,
    buyers: d.buyers ?? 0,
    items: (d.items ?? []).map((i: { id: string; price: number; enabled: boolean; sort: number; sold: number }) => ({
      id: i.id,
      price: i.price,
      enabled: !!i.enabled,
      sort: i.sort,
      sold: i.sold ?? 0,
    })),
  };
}

export async function setHoundGameShop(
  c: Partial<Pick<HoundGameShop, 'enabled' | 'tradeFinds' | 'tradePts' | 'tradesDay'>>
): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_shop', {
    p_enabled: c.enabled ?? null,
    p_trade_finds: c.tradeFinds ?? null,
    p_trade_pts: c.tradePts ?? null,
    p_trades_day: c.tradesDay ?? null,
  });
  if (error) throw new Error(error.message);
}

// Adds an item or changes one; null leaves a field as it is.
export async function setHoundGameShopItem(
  id: string,
  c: { price?: number | null; enabled?: boolean | null; sort?: number | null }
): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_shop_item', {
    p_id: id,
    p_price: c.price ?? null,
    p_enabled: c.enabled ?? null,
    p_sort: c.sort ?? null,
  });
  if (error) throw new Error(error.message);
}

// Saved games (0497): the game's progress kept with each account. Read only.
export interface HoundGameSaves {
  accounts: number;
  savedToday: number;
  saved7d: number;
  avgBytes: number;
  maxBytes: number;
  savesToday: number;
  saves7d: number;
  conflicts7d: number;
  tooBig7d: number;
  limited7d: number;
  limitedPeople7d: number;
}

// null: the server doesn't have 0497 yet.
export async function getHoundGameSaves(): Promise<HoundGameSaves | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_saves_overview');
  if (error || !d) return null;
  return {
    accounts: d.accounts ?? 0,
    savedToday: d.saved_today ?? 0,
    saved7d: d.saved_7d ?? 0,
    avgBytes: Number(d.avg_bytes ?? 0),
    maxBytes: d.max_bytes ?? 0,
    savesToday: Number(d.saves_today ?? 0),
    saves7d: Number(d.saves_7d ?? 0),
    conflicts7d: Number(d.conflicts_7d ?? 0),
    tooBig7d: Number(d.too_big_7d ?? 0),
    limited7d: Number(d.limited_7d ?? 0),
    limitedPeople7d: d.limited_people_7d ?? 0,
  };
}

// Battle gear in Hound (0500): pieces made in the game, worn on the hound in
// Hound too. Off until switched on here.
export interface HoundGameGearItem {
  id: string;
  name: string;
  slot: string;
  owners: number;
  wearing: number;
  fromGame: number;
}

export interface HoundGameGear {
  enabled: boolean;
  owners: number;
  wearing: number;
  items: HoundGameGearItem[];
}

// null: the server doesn't have 0500 yet.
export async function getHoundGameGear(): Promise<HoundGameGear | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_gear_overview');
  if (error || !d) return null;
  return {
    enabled: !!d.enabled,
    owners: d.owners ?? 0,
    wearing: d.wearing ?? 0,
    items: ((d.items ?? []) as Record<string, unknown>[]).map((i) => ({
      id: String(i.id),
      name: String(i.name ?? i.id),
      slot: String(i.slot ?? ''),
      owners: Number(i.owners ?? 0),
      wearing: Number(i.wearing ?? 0),
      fromGame: Number(i.from_game ?? 0),
    })),
  };
}

export async function setHoundGameGear(enabled: boolean): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_gear', { p_enabled: enabled });
  if (error) throw new Error(error.message);
}

// Walking together (0490): friends see each other's hounds live. Off until
// switched on here.
export interface HoundGameLive {
  enabled: boolean;
  defaultShow: boolean;
  players: number;
  hidden: number;
  shownByChoice: number;
  tried: number;
  liveNow: number;
  liveToday: number;
  live7d: number;
  hid7d: number;
  withAFriend: number;
}

// null: the server doesn't have 0490 yet.
export async function getHoundGameLive(): Promise<HoundGameLive | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_live_overview');
  if (error || !d) return null;
  return {
    enabled: !!d.enabled,
    defaultShow: !!d.default_show,
    players: d.players ?? 0,
    hidden: d.hidden ?? 0,
    shownByChoice: d.shown_by_choice ?? 0,
    tried: d.tried ?? 0,
    liveNow: d.live_now ?? 0,
    liveToday: d.live_today ?? 0,
    live7d: d.live_7d ?? 0,
    hid7d: d.hid_7d ?? 0,
    withAFriend: d.with_a_friend ?? 0,
  };
}

export async function setHoundGameLive(enabled: boolean | null, defaultShow: boolean | null): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_live', { p_enabled: enabled, p_default_show: defaultShow });
  if (error) throw new Error(error.message);
}

// Valley level (0494): the game's own level, sending Hound 5 x the level in
// XP once a level. Sending is off until switched on here.
export interface HoundGameValley {
  xpEnabled: boolean;
  xpPerLevel: number;
  dailyCap: number;
  marksCap: number;
  players: number;
  topLevel: number;
  avgLevel: number;
  xpSent: number;
  xpSent7d: number;
  peopleSent7d: number;
  points7d: Record<string, number>;
  // Battle points (0499); battlePts null: the server doesn't have 0499 yet.
  battlePts: number | null;
  // Bigger Valley XP (0512) is on: battle points are retired for its amounts.
  big: boolean;
  battleCap: number;
  battleAfter: number;
  // Levels reached with battle points send Hound XP.
  battleXp: boolean;
  battle7d: number;
  battleRounds7d: number;
  battlePeople7d: number;
  // Wins in rooms 2 and 3 below a battle (0502), and the people.
  deeper7d: number;
  deeperPeople7d: number;
  heldLevels: number;
  battleIds: string[];
  ids: { kind: string; id: string; enabled: boolean }[];
}

// null: the server doesn't have 0494 yet.
export async function getHoundGameValley(): Promise<HoundGameValley | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_valley_overview');
  if (error || !d) return null;
  return {
    xpEnabled: !!d.xp_enabled,
    xpPerLevel: d.xp_per_level ?? 5,
    dailyCap: d.daily_cap ?? 0,
    marksCap: d.marks_cap ?? 0,
    players: d.players_with_level ?? 0,
    topLevel: d.top_level ?? 0,
    avgLevel: Number(d.avg_level ?? 0),
    xpSent: d.xp_sent ?? 0,
    xpSent7d: d.xp_sent_7d ?? 0,
    peopleSent7d: d.people_sent_7d ?? 0,
    points7d: d.points_7d ?? {},
    battlePts: d.battle_pts ?? null,
    big: !!d.big_xp,
    battleCap: d.battle_cap ?? 0,
    battleAfter: d.battle_after ?? 0,
    battleXp: d.battle_xp !== false,
    battle7d: d.battle_7d ?? 0,
    battleRounds7d: d.battle_rounds_7d ?? 0,
    battlePeople7d: d.battle_people_7d ?? 0,
    deeper7d: d.deeper_7d ?? 0,
    deeperPeople7d: d.deeper_people_7d ?? 0,
    heldLevels: d.held_levels ?? 0,
    battleIds: Array.isArray(d.battle_ids) ? d.battle_ids : [],
    ids: Array.isArray(d.ids) ? d.ids : [],
  };
}

export interface ValleyNumbers {
  battle_pts?: number;
  battle_cap?: number;
  battle_after?: number;
  battle_xp?: boolean;
}

export async function setHoundGameValley(
  xpEnabled: boolean | null,
  xpPerLevel: number | null,
  numbers?: ValleyNumbers
): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_valley', {
    p_xp_enabled: xpEnabled,
    p_xp_per_level: xpPerLevel,
    ...(numbers ? { p_numbers: numbers } : {}),
  });
  if (error) throw new Error(error.message);
}

export type ValleyKind = 'place' | 'doghouse' | 'build' | 'keepsake';

// Puts an id on the Valley list, or takes it off (enabled false). Taking one
// off only stops new marks; points already earned from it stay.
export async function setHoundGameValleyId(id: string, kind: ValleyKind, enabled: boolean): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_valley_set_id', { p_id: id, p_kind: kind, p_enabled: enabled });
  if (error) throw new Error(error.message);
}

// The world boss (0503): one shared count for a few days (Old Thunder at New
// Year's). Off and testers only to start.
export interface HoundGameBoss {
  id: string;
  boss: string;
  startsAt: string;
  endsAt: string;
  enabled: boolean;
  testersOnly: boolean;
  perPlayer: number;
  floor: number;
  perDay: number;
  secondsPerRing: number;
  total: number;
  players: number;
  beatenAt: string | null;
  ended: boolean;
  // Starts within 14 days of another visit's end.
  warning: string | null;
  strength: number;
  left: number;
  onNow: boolean;
  testRings: number;
  playedToday: number;
  batches: number;
  forFun: number;
}

export interface HoundGameBosses {
  // The bosses a visit can be for.
  bosses: string[];
  visits: HoundGameBoss[];
}

// null: the server doesn't have 0503 yet.
export async function getHoundGameBosses(): Promise<HoundGameBosses | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_boss_overview');
  if (error || !d) return null;
  return { bosses: ((d.bosses ?? []) as unknown[]).map(String), visits: visitsOf(d.events) };
}

function visitsOf(events: unknown): HoundGameBoss[] {
  return ((events ?? []) as Record<string, unknown>[]).map((e) => ({
    id: String(e.id),
    boss: String(e.boss ?? ''),
    startsAt: String(e.starts_at),
    endsAt: String(e.ends_at),
    enabled: !!e.enabled,
    testersOnly: !!e.testers_only,
    perPlayer: Number(e.per_player ?? 0),
    floor: Number(e.floor ?? 0),
    perDay: Number(e.per_day ?? 0),
    secondsPerRing: Number(e.seconds_per_ring ?? 2),
    total: Number(e.total ?? 0),
    players: Number(e.players ?? 0),
    beatenAt: e.beaten_at ? String(e.beaten_at) : null,
    ended: !!e.ended,
    warning: e.warning ? String(e.warning) : null,
    strength: Number(e.strength ?? 0),
    left: Number(e.left ?? 1),
    onNow: !!e.on_now,
    testRings: Number(e.test_rings ?? 0),
    playedToday: Number(e.played_today ?? 0),
    batches: Number(e.batches ?? 0),
    forFun: Number(e.for_fun ?? 0),
  }));
}

export async function setHoundGameBoss(
  id: string,
  p: {
    enabled?: boolean;
    testersOnly?: boolean;
    startsAt?: string;
    endsAt?: string;
    perPlayer?: number;
    floor?: number;
    endNow?: boolean;
  },
): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_boss', {
    p_id: id,
    p_enabled: p.enabled ?? null,
    p_testers_only: p.testersOnly ?? null,
    p_starts_at: p.startsAt ?? null,
    p_ends_at: p.endsAt ?? null,
    p_per_player: p.perPlayer ?? null,
    p_floor: p.floor ?? null,
    p_end_now: p.endNow ?? false,
  });
  if (error) throw new Error(error.message);
}

// A new visit, off and testers only. Answers its id (thunder-20270214).
export async function newHoundGameBossVisit(p: {
  boss: string;
  startsAt: string;
  endsAt: string;
  perPlayer: number;
  floor: number;
}): Promise<string> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_new_boss_visit', {
    p_boss: p.boss,
    p_starts_at: p.startsAt,
    p_ends_at: p.endsAt,
    p_per_player: p.perPlayer,
    p_floor: p.floor,
  });
  if (error) throw new Error(error.message);
  return String(data?.made ?? '');
}

// Versions (0508): who's on which version of the game, and the newest one's
// links, which hg_hello hands the phones behind it.
export type HoundGamePhone = 'ios' | 'ipad' | 'android';
export interface HoundGameVersionPerson extends AdminUserSummary {
  phone: HoundGamePhone | null;
  // When the code it runs was published, as the game sent it.
  published: string | null;
  lastAt: string;
}
export interface HoundGameVersions {
  newest: { version: string | null; ios: string | null; android: string | null; updatedAt: string | null };
  players: number;
  // null while no version is set.
  onNewest: number | null;
  wouldSee: number;
  versions: { version: string; people: HoundGameVersionPerson[] }[];
  unknown: HoundGameVersionPerson[];
}

const versionPerson = (r: AdminUserRow & { phone?: string | null; published?: string | null; last_at: string }): HoundGameVersionPerson => ({
  ...rowToSummary(r),
  phone: r.phone === 'ios' || r.phone === 'ipad' || r.phone === 'android' ? r.phone : null,
  published: r.published ?? null,
  lastAt: r.last_at,
});

const versionsOf = (d: any): HoundGameVersions => ({
  newest: {
    version: d.newest?.version ?? null,
    ios: d.newest?.ios ?? null,
    android: d.newest?.android ?? null,
    updatedAt: d.newest?.updated_at ?? null,
  },
  players: Number(d.players ?? 0),
  onNewest: d.on_newest == null ? null : Number(d.on_newest),
  wouldSee: Number(d.would_see ?? 0),
  versions: ((d.versions ?? []) as any[]).map((v) => ({ version: String(v.version), people: ((v.people ?? []) as any[]).map(versionPerson) })),
  unknown: ((d.unknown ?? []) as any[]).map(versionPerson),
});

// null: the server doesn't have 0508 yet.
export async function getHoundGameVersions(): Promise<HoundGameVersions | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_versions_overview');
  if (error || !data) return null;
  return versionsOf(data);
}

export async function setHoundGameVersions(v: { version: string; ios: string; android: string }): Promise<HoundGameVersions> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_set_versions', { p_version: v.version, p_ios: v.ios, p_android: v.android });
  if (error) throw new Error(error.message);
  return versionsOf(data);
}

// Admin → Hound Game → Game invites (0510): a friend calling a friend into the
// game by push. Counts are the last 7 days, test accounts left out.
export interface HoundGameCalls {
  config: {
    enabled: boolean;
    friendGapMin: number;
    sentDay: number;
    receivedDay: number;
    quietFrom: number;
    quietTo: number;
  };
  sent: number;
  tapped: number;
  opened: { game: number; download: number; site: number };
  games: { flag: number; crates: number; play: number };
  callers: number;
  called: number;
  misses: Record<string, number>;
  switchedOff: number;
  players: number;
}

const callsOf = (d: any): HoundGameCalls => ({
  config: {
    enabled: !!d.config?.enabled,
    friendGapMin: Number(d.config?.friend_gap_min ?? 120),
    sentDay: Number(d.config?.sent_day ?? 5),
    receivedDay: Number(d.config?.received_day ?? 3),
    quietFrom: Number(d.config?.quiet_from ?? 20),
    quietTo: Number(d.config?.quiet_to ?? 9),
  },
  sent: Number(d.sent ?? 0),
  tapped: Number(d.tapped ?? 0),
  opened: { game: Number(d.opened?.game ?? 0), download: Number(d.opened?.download ?? 0), site: Number(d.opened?.site ?? 0) },
  games: { flag: Number(d.games?.flag ?? 0), crates: Number(d.games?.crates ?? 0), play: Number(d.games?.play ?? 0) },
  callers: Number(d.callers ?? 0),
  called: Number(d.called ?? 0),
  misses: Object.fromEntries(Object.entries((d.misses ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v)])),
  switchedOff: Number(d.switched_off ?? 0),
  players: Number(d.players ?? 0),
});

// null: the server doesn't have 0510 yet.
export async function getHoundGameCalls(): Promise<HoundGameCalls | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_calls_overview');
  if (error || !data) return null;
  return callsOf(data);
}

export async function setHoundGameCalls(c: Partial<HoundGameCalls['config']>): Promise<HoundGameCalls> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_set_calls', {
    p_enabled: c.enabled ?? null,
    p_friend_gap_min: c.friendGapMin ?? null,
    p_sent_day: c.sentDay ?? null,
    p_received_day: c.receivedDay ?? null,
    p_quiet_from: c.quietFrom ?? null,
    p_quiet_to: c.quietTo ?? null,
  });
  if (error) throw new Error(error.message);
  return callsOf(data);
}

// ── Game notifications (0513): Hound Legends' own pushes ──

export interface HoundGamePushKind {
  sent: number;
  people: number;
  tapped: number;
}

export interface HoundGamePushes {
  config: { giftsEnabled: boolean; visitsEnabled: boolean; fromHour: number; toHour: number; playingMin: number };
  phones: { people: number; ios: number; ipad: number; android: number };
  call: HoundGamePushKind & { toHound: number };
  gift: HoundGamePushKind;
  boss: HoundGamePushKind;
  switchedOff: { calls: number; gifts: number; visits: number };
}

const kindOf = (d: any): HoundGamePushKind => ({
  sent: Number(d?.sent ?? 0),
  people: Number(d?.people ?? 0),
  tapped: Number(d?.tapped ?? 0),
});

const pushesOf = (d: any): HoundGamePushes => ({
  config: {
    giftsEnabled: d.config?.gifts_enabled !== false,
    visitsEnabled: d.config?.visits_enabled !== false,
    fromHour: Number(d.config?.from_hour ?? 9),
    toHour: Number(d.config?.to_hour ?? 20),
    playingMin: Number(d.config?.playing_min ?? 15),
  },
  phones: {
    people: Number(d.phones?.people ?? 0),
    ios: Number(d.phones?.ios ?? 0),
    ipad: Number(d.phones?.ipad ?? 0),
    android: Number(d.phones?.android ?? 0),
  },
  call: { ...kindOf(d.kinds?.call), toHound: Number(d.kinds?.call?.to_hound ?? 0) },
  gift: kindOf(d.kinds?.gift),
  boss: kindOf(d.kinds?.boss),
  switchedOff: {
    calls: Number(d.switched_off?.calls ?? 0),
    gifts: Number(d.switched_off?.gifts ?? 0),
    visits: Number(d.switched_off?.visits ?? 0),
  },
});

// null: the server doesn't have 0513 yet.
export async function getHoundGamePushes(): Promise<HoundGamePushes | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_push_overview');
  if (error || !data) return null;
  return pushesOf(data);
}

export async function setHoundGamePushes(c: Partial<HoundGamePushes['config']>): Promise<HoundGamePushes> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_set_push', {
    p_gifts: c.giftsEnabled ?? null,
    p_visits: c.visitsEnabled ?? null,
    p_from_hour: c.fromHour ?? null,
    p_to_hour: c.toHour ?? null,
    p_playing_min: c.playingMin ?? null,
  });
  if (error) throw new Error(error.message);
  return pushesOf(data);
}

// ── Inviting friends (0524): invite codes, who brought whom ──

export interface HoundGameInvites {
  config: { enabled: boolean; triesDay: number };
  codes: number;
  invites: number;
  invitesWeek: number;
  newAccounts: number;
  accepted: number;
  bridge: number;
  complete: number;
  completeWeek: number;
  inviters: number;
  triesWeek: Record<string, number>;
  missesDay: number;
  top: { id: string; name: string; invites: number; complete: number }[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const invitesOf = (d: any): HoundGameInvites => ({
  config: { enabled: d.config?.enabled !== false, triesDay: Number(d.config?.tries_day ?? 20) },
  codes: Number(d.codes ?? 0),
  invites: Number(d.invites ?? 0),
  invitesWeek: Number(d.invites_week ?? 0),
  newAccounts: Number(d.new_accounts ?? 0),
  accepted: Number(d.accepted ?? 0),
  bridge: Number(d.bridge ?? 0),
  complete: Number(d.complete ?? 0),
  completeWeek: Number(d.complete_week ?? 0),
  inviters: Number(d.inviters ?? 0),
  triesWeek: Object.fromEntries(Object.entries((d.tries_week ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v)])),
  missesDay: Number(d.misses_day ?? 0),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  top: ((d.top ?? []) as any[]).map((r) => ({ id: String(r.id), name: String(r.name ?? ''), invites: Number(r.invites ?? 0), complete: Number(r.complete ?? 0) })),
});

// null: the server doesn't have 0524 yet.
export async function getHoundGameInvites(): Promise<HoundGameInvites | null> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_invites_overview');
  if (error || !data) return null;
  return invitesOf(data);
}

export async function setHoundGameInvites(enabled: boolean): Promise<HoundGameInvites> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data, error } = await supabase.rpc('admin_hg_set_invites', { p_enabled: enabled, p_tries_day: null });
  if (error) throw new Error(error.message);
  return invitesOf(data);
}
