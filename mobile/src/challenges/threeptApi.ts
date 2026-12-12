import { supabase } from '../lib/supabase';

// The 3-Point Contest (0381_threept_kind.sql, 0382_threept_contest.sql;
// Steve, Dec 2026: "build the 3-point contest as a Global - don't forget about
// sponsorship placements"; mock-up claude.ai/artifact/DqjwNpwwn1dqL7fZUtW6dV).
// A Global: five racks round the arc, five balls each, 60 seconds; the last
// ball on a rack and every ball on the money rack you pick are worth 2. One
// round a day is free, Move points open more; a day counts its best round and
// the board adds the days. The phone plays the round live (threept/rules.ts
// judges each mark the server's way, so the picture is right away) and the
// server judges the whole round again when it's sent; its answer counts.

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

export type ThreePtShot = 'swish' | 'roll' | 'rimout' | 'short' | 'long';

export interface ThreePtRules {
  secs: number;
  freshSecs: number;
  green: number;
  hotWiden: number;
  moneyPts: number;
  deepPts: number;
}

export interface ThreePtRound {
  id: number;
  startedAt: string;
  moneyRack: number;
  hot: boolean;
  fresh: boolean;
  deep: boolean;
  secs: number;
  green: number;
  done: boolean;
  score: number;
  made: number;
  swishes: number;
  money: number;
  shots: { rack: number; i: number; how: ThreePtShot; pts: number }[];
}

export interface ThreePtSponsor {
  campaign: string;
  name: string;
  color: string;
  sign: string;
  link: string;
  linkLabel: string;
  message: string | null;
  logoUrl: string | null;
  placements: string[];
  deep: { offer: boolean; claimed: boolean; used: boolean };
}

export interface ThreePtPrizes {
  places: number[];
  top10: number;
}

export interface ThreePtState {
  day: string;
  dayNo: number;
  days: number;
  joined: boolean;
  started: boolean;
  over: boolean;
  counts: 'steps' | 'move';
  points: number;
  roundsTotal: number;
  roundsStarted: number;
  roundsDone: number;
  roundsFree: number;
  roundsMax: number;
  roundPer: number;
  nextRoundAt: number | null;
  hot: boolean;
  fresh: boolean;
  strengthPts: number;
  cardioPts: number;
  hotNeed: number;
  freshNeed: number;
  canPlay: boolean;
  open: ThreePtRound | null;
  today: { id: number; score: number; made: number; swishes: number; money: number; done: boolean }[];
  todayBest: number | null;
  daysPlayed: { dayNo: number; best: number }[];
  total: number;
  rank: number | null;
  players: number;
  prizes: ThreePtPrizes | null;
  rules: ThreePtRules;
  sponsor: ThreePtSponsor | null;
  reason: string | null;
}

export const DEFAULT_RULES: ThreePtRules = { secs: 60, freshSecs: 5, green: 0.16, hotWiden: 25, moneyPts: 2, deepPts: 3 };
export const DEFAULT_THREEPT_PRIZES: ThreePtPrizes = { places: [500, 300, 200], top10: 100 };

const HOW: ThreePtShot[] = ['swish', 'roll', 'rimout', 'short', 'long'];
const toHow = (v: unknown): ThreePtShot => (HOW.includes(v as ThreePtShot) ? (v as ThreePtShot) : 'short');

export function toRound(r: any): ThreePtRound | null {
  if (!r) return null;
  return {
    id: num(r.id),
    startedAt: String(r.started_at ?? ''),
    moneyRack: num(r.money_rack),
    hot: !!r.hot,
    fresh: !!r.fresh,
    deep: !!r.deep,
    secs: num(r.secs ?? 60),
    green: num(r.green ?? 0.16),
    done: !!r.done,
    score: num(r.score),
    made: num(r.made),
    swishes: num(r.swishes),
    money: num(r.money),
    shots: ((r.shots ?? []) as any[]).map((s) => ({ rack: num(s.rack), i: num(s.i), how: toHow(s.how), pts: num(s.pts) })),
  };
}

function toRules(r: any): ThreePtRules {
  return {
    secs: num(r?.secs ?? DEFAULT_RULES.secs),
    freshSecs: num(r?.fresh_secs ?? DEFAULT_RULES.freshSecs),
    green: num(r?.green ?? DEFAULT_RULES.green),
    hotWiden: num(r?.hot_widen ?? DEFAULT_RULES.hotWiden),
    moneyPts: num(r?.money_pts ?? DEFAULT_RULES.moneyPts),
    deepPts: num(r?.deep_pts ?? DEFAULT_RULES.deepPts),
  };
}

function toSponsor(s: any): ThreePtSponsor | null {
  if (!s) return null;
  return {
    campaign: String(s.campaign ?? ''),
    name: String(s.name ?? ''),
    color: /^#[0-9a-fA-F]{6}$/.test(s.color ?? '') ? s.color : '#1f9e8f',
    sign: String(s.sign ?? s.name ?? '').toUpperCase(),
    link: String(s.link ?? ''),
    linkLabel: String(s.link_label ?? 'See the offer'),
    message: s.message ?? null,
    logoUrl: s.logo_url ?? null,
    placements: ((s.placements ?? []) as unknown[]).map(String),
    deep: { offer: !!s.deep?.offer, claimed: !!s.deep?.claimed, used: !!s.deep?.used },
  };
}

export function toThreePtState(d: any): ThreePtState {
  return {
    day: String(d?.day ?? ''),
    dayNo: num(d?.day_no ?? 1),
    days: num(d?.days ?? 7),
    joined: !!d?.joined,
    started: d?.started !== false,
    over: !!d?.over,
    counts: d?.counts === 'steps' ? 'steps' : 'move',
    points: num(d?.points),
    roundsTotal: num(d?.rounds_total),
    roundsStarted: num(d?.rounds_started),
    roundsDone: num(d?.rounds_done),
    roundsFree: num(d?.rounds_free ?? 1),
    roundsMax: num(d?.rounds_max ?? 3),
    roundPer: num(d?.round_per ?? 1500),
    nextRoundAt: numOrNull(d?.next_round_at),
    hot: !!d?.hot,
    fresh: !!d?.fresh,
    strengthPts: num(d?.strength_pts),
    cardioPts: num(d?.cardio_pts),
    hotNeed: num(d?.hot_need ?? 1500),
    freshNeed: num(d?.fresh_need ?? 1500),
    canPlay: !!d?.can_play,
    open: toRound(d?.open),
    today: ((d?.today ?? []) as any[]).map((t) => ({ id: num(t.id), score: num(t.score), made: num(t.made), swishes: num(t.swishes), money: num(t.money), done: !!t.done })),
    todayBest: numOrNull(d?.today_best),
    daysPlayed: ((d?.days_played ?? []) as any[]).map((x) => ({ dayNo: num(x.day_no), best: num(x.best) })),
    total: num(d?.total),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    prizes: d?.prizes ? { places: ((d.prizes.places ?? []) as unknown[]).map(num), top10: num(d.prizes.top10) } : null,
    rules: toRules(d?.rules),
    sponsor: toSponsor(d?.sponsor),
    reason: d?.reason ?? null,
  };
}

// Rounds you can still shoot today, counting one left open.
export function roundsReady(s: ThreePtState): number {
  if (!s.joined || s.over || !s.started || !s.canPlay) return 0;
  return Math.max(0, s.roundsTotal - s.roundsStarted);
}

export async function getThreePtState(challengeId: string, steps?: number | null): Promise<ThreePtState> {
  return toThreePtState(await rpc('threept_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export async function startThreePtRound(challengeId: string, moneyRack: number): Promise<ThreePtRound> {
  const r = toRound(await rpc('threept_round_start', { p_challenge: challengeId, p_money_rack: moneyRack }));
  if (!r) throw new Error('Could not start the round.');
  return r;
}

export interface ThreePtShotSent {
  rack: number;
  i: number;
  m: number;
  t: number;
}

export interface ThreePtFinish {
  round: ThreePtRound | null;
  todayBest: number | null;
  total: number;
  rank: number | null;
  players: number;
  newBest: boolean;
}

export async function finishThreePtRound(roundId: number, shots: ThreePtShotSent[]): Promise<ThreePtFinish> {
  const d = await rpc<any>('threept_round_finish', {
    p_round: roundId,
    p_shots: shots.map((s) => ({ rack: s.rack, i: s.i, m: Math.round(s.m * 10000) / 10000, t: Math.round(s.t) })),
  });
  return {
    round: toRound(d?.round),
    todayBest: numOrNull(d?.today_best),
    total: num(d?.total),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    newBest: !!d?.new_best,
  };
}

// Back from the sponsor's page: today's deep ball (once a day).
export async function threePtSponsorVisit(challengeId: string): Promise<number> {
  const d = await rpc<any>('threept_sponsor_visit', { p_challenge: challengeId });
  return num(d?.balls);
}

// ── The board ──

export interface ThreePtBoardRow {
  userId: string;
  name: string;
  initials: string;
  iconId: string | null;
  frameId: string | null;
  backgroundId: string | null;
  country: string | null;
  pos: number;
  tied: boolean;
  total: number;
  bestRound: number;
  rounds: number;
  today: number | null;
  isMe: boolean;
}

export interface ThreePtBoard {
  status: 'upcoming' | 'live' | 'final';
  rows: ThreePtBoardRow[];
  me: ThreePtBoardRow | null;
  players: number;
  field: number;
  dayNo: number;
  days: number;
  more: number | null;
  prizes: ThreePtPrizes | null;
  podium: { place: number; tied: boolean; userId: string; name: string; initials: string; iconId: string | null; total: number; bones: number }[];
  myBones: { paid: boolean; place: number | null; placeBones: number; total: number } | null;
}

function toBoardRow(r: any): ThreePtBoardRow {
  return {
    userId: String(r.user_id ?? ''),
    name: String(r.name ?? ''),
    initials: String(r.initials ?? ''),
    iconId: r.icon_id ?? null,
    frameId: r.frame_id ?? null,
    backgroundId: r.background_id ?? null,
    country: r.country ?? null,
    pos: num(r.pos),
    tied: !!r.tied,
    total: num(r.total),
    bestRound: num(r.best_round),
    rounds: num(r.rounds),
    today: numOrNull(r.today),
    isMe: !!r.is_me,
  };
}

export async function getThreePtBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<ThreePtBoard> {
  const d = await rpc<any>('threept_board', { p_challenge: challengeId, p_tab: tab });
  const mb = d?.my_bones;
  return {
    status: (d?.status ?? 'live') as ThreePtBoard['status'],
    rows: ((d?.rows ?? []) as any[]).map(toBoardRow),
    me: d?.me ? { ...toBoardRow(d.me), isMe: true } : null,
    players: num(d?.played),
    field: num(d?.field),
    dayNo: num(d?.day_no ?? 1),
    days: num(d?.days ?? 7),
    more: numOrNull(d?.more),
    prizes: d?.prizes ? { places: ((d.prizes.places ?? []) as unknown[]).map(num), top10: num(d.prizes.top10) } : null,
    podium: ((d?.podium ?? []) as any[]).map((x) => ({
      place: num(x.place),
      tied: !!x.tied,
      userId: String(x.user_id ?? ''),
      name: String(x.name ?? ''),
      initials: String(x.initials ?? ''),
      iconId: x.icon_id ?? null,
      total: num(x.total),
      bones: num(x.bones),
    })),
    myBones: mb ? { paid: !!mb.paid, place: numOrNull(mb.place), placeBones: num(mb.place_bones), total: num(mb.total) } : null,
  };
}

// ── Admin ──

// An admin, right after publishing: the prizes.
export async function setupGlobalThreePt(challengeId: string, prizes: ThreePtPrizes | null): Promise<void> {
  await rpc('threept_setup_global', { p_challenge: challengeId, p_prizes: prizes ? { places: prizes.places, top10: prizes.top10 } : null });
}

export interface ThreePtConfig {
  roundsFree: number;
  roundPer: number;
  roundsMax: number;
  secs: number;
  freshSecs: number;
  green: number;
  hotWiden: number;
  hotNeed: number;
  freshNeed: number;
  moneyPts: number;
  deepPts: number;
  sponsorDeep: number;
}

const CONFIG_KEYS: [keyof ThreePtConfig, string, number][] = [
  ['roundsFree', 'rounds_free', 1],
  ['roundPer', 'round_per', 1500],
  ['roundsMax', 'rounds_max', 3],
  ['secs', 'secs', 60],
  ['freshSecs', 'fresh_secs', 5],
  ['green', 'green', 0.16],
  ['hotWiden', 'hot_widen', 25],
  ['hotNeed', 'hot_need', 1500],
  ['freshNeed', 'fresh_need', 1500],
  ['moneyPts', 'money_pts', 2],
  ['deepPts', 'deep_pts', 3],
  ['sponsorDeep', 'sponsor_deep', 1],
];

function toConfig(c: any): ThreePtConfig {
  const out = {} as ThreePtConfig;
  for (const [k, s, d] of CONFIG_KEYS) out[k] = num(c?.[s] ?? d);
  return out;
}

export async function setThreePtConfig(c: Partial<ThreePtConfig>): Promise<ThreePtConfig> {
  const body: Record<string, number> = {};
  for (const [k, s] of CONFIG_KEYS) if (c[k] != null) body[s] = c[k] as number;
  return toConfig(await rpc('admin_set_threept_config', { p_config: body }));
}

export interface ThreePtOverview {
  raw: Record<string, any>;
  games: { id: string; name: string; countries: string[] | null; players: number; live: boolean }[];
  rounds7d: number;
  roundsEver: number;
  people7d: number;
  peopleEver: number;
  avgScore7d: number | null;
  bestScore: number | null;
  madePct7d: number | null;
  swishes7d: number;
  moneyMade7d: number;
  moneyRackPicks: number[];
  hot7d: number;
  fresh7d: number;
  moveRounds7d: number;
  deep: { claimed: number; shot: number; made: number };
  config: ThreePtConfig;
}

export async function getThreePtOverview(): Promise<ThreePtOverview | null> {
  const { data, error } = await requireClient().rpc('admin_threept_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    raw: d,
    games: ((d.games ?? []) as any[]).map((g) => ({ id: String(g.id), name: String(g.name ?? ''), countries: g.countries ?? null, players: num(g.players), live: !!g.live })),
    rounds7d: num(d.rounds_7d),
    roundsEver: num(d.rounds_ever ?? d.rounds),
    people7d: num(d.people_7d),
    peopleEver: num(d.played_ever ?? d.people_ever),
    avgScore7d: numOrNull(d.avg_score_7d ?? d.avg_score),
    bestScore: numOrNull(d.best_score ?? d.best),
    madePct7d: numOrNull(d.made_pct_7d ?? d.made_pct),
    swishes7d: num(d.swishes_7d ?? d.swishes),
    moneyMade7d: num(d.money_made_7d ?? d.money_made),
    moneyRackPicks: [0, 1, 2, 3, 4].map((k) => num(d.money_racks?.[String(k)])),
    hot7d: num(d.hot_rounds_7d),
    fresh7d: num(d.fresh_rounds_7d),
    moveRounds7d: num(d.move_rounds_7d ?? d.move_rounds),
    deep: { claimed: num(d.deep?.claimed), shot: num(d.deep?.shot), made: num(d.deep?.made) },
    config: toConfig(d.config),
  };
}

// Admin's one line: "12 shot a round this week · avg 14".
export function threePtSummary(o: ThreePtOverview): string {
  if (o.peopleEver === 0) return 'No rounds yet';
  return `${o.people7d} shot a round this week${o.avgScore7d != null ? ` · avg ${o.avgScore7d}` : ''} · ${o.peopleEver} ever`;
}
