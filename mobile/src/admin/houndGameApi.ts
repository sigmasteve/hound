import { supabase } from '../lib/supabase';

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
  l: Pick<HoundGameLevel, 'id' | 'name' | 'sort' | 'seed' | 'moves' | 'maxScore' | 'minSeconds' | 'enabled'>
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
    ids: Array.isArray(d.ids) ? d.ids : [],
  };
}

export async function setHoundGameValley(xpEnabled: boolean | null, xpPerLevel: number | null): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_valley', { p_xp_enabled: xpEnabled, p_xp_per_level: xpPerLevel });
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
