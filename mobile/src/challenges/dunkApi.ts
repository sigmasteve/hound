import { supabase } from '../lib/supabase';
import { DEFAULT_DUNK_RULES, type DunkId, type DunkRules, type Grade, type Swipe } from '../dunk/rules';

// Hound Dunk (0383_dunk_kind.sql, 0384_dunk_contest.sql; Steve, Dec 2026, after
// a player asked for "a dunk contest next where you have to swipe at different
// time intervals and directions to do different dunks"; mock-up
// claude.ai/artifact/Y5Eiimawhz34q5WCLjqu2A). A Global, or anyone's game
// (Create, like Hound Range): three dunks a round, the best two count. One
// round a day is free, Move points open more; a day counts its best round and
// the board adds the days. The phone grades each swipe the server's way
// (dunk/rules.ts) so the picture is right away; each dunk is sent as it lands
// (dunk_attempt) and the judges' cards and points are the server's.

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
const GRADES: Grade[] = ['perfect', 'good', 'miss'];
const toGrade = (v: unknown): Grade => (GRADES.includes(v as Grade) ? (v as Grade) : 'miss');

export interface DunkPrizes {
  places: number[];
  top10: number;
}

export const DEFAULT_DUNK_PRIZES: DunkPrizes = { places: [500, 300, 200], top10: 100 };

export interface DunkAttempt {
  idx: number;
  dunk: DunkId;
  car: boolean;
  made: boolean;
  take: Grade;
  swipes: Grade[];
  cards: number[];
  pts: number;
  day: boolean; // the dunk of the day
  extras: string[];
}

export interface DunkRound {
  id: number;
  startedAt: string;
  hops: boolean;
  hang: boolean;
  done: boolean;
  score: number;
  dunks: DunkAttempt[];
  rules: DunkRules | null; // the numbers the round was started with
}

export interface DunkSponsor {
  campaign: string;
  name: string;
  color: string;
  sign: string;
  link: string;
  linkLabel: string;
  message: string | null;
  logoUrl: string | null;
  placements: string[];
  car: { offer: boolean; unlocked: boolean };
}

export interface DunkState {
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
  hops: boolean;
  hang: boolean;
  strengthPts: number;
  cardioPts: number;
  hopsNeed: number;
  hangNeed: number;
  canPlay: boolean;
  open: DunkRound | null;
  today: { id: number; score: number; done: boolean }[];
  todayBest: number | null;
  daysPlayed: { dayNo: number; best: number }[];
  total: number;
  rank: number | null;
  players: number;
  prizes: DunkPrizes | null;
  isGlobal: boolean;
  dayDunk: DunkId | null;
  rules: DunkRules;
  sponsor: DunkSponsor | null;
  reason: string | null;
}

const toPrizes = (p: any): DunkPrizes | null => (p ? { places: ((p.places ?? []) as unknown[]).map(num), top10: num(p.top10) } : null);

export function toAttempt(a: any): DunkAttempt {
  return {
    idx: num(a?.idx),
    dunk: String(a?.dunk ?? 'slam') as DunkId,
    car: !!a?.car,
    made: !!a?.made,
    take: toGrade(a?.take),
    swipes: ((a?.swipes ?? []) as unknown[]).map(toGrade),
    cards: ((a?.cards ?? []) as unknown[]).map(num),
    pts: num(a?.pts),
    day: !!a?.day,
    extras: ((a?.extras ?? []) as unknown[]).map(String),
  };
}

export function toRound(r: any): DunkRound | null {
  if (!r) return null;
  return {
    id: num(r.id),
    startedAt: String(r.started_at ?? ''),
    hops: !!r.hops,
    hang: !!r.hang,
    done: !!r.done,
    score: num(r.score),
    dunks: ((r.dunks ?? []) as any[]).map(toAttempt),
    rules: r.rules ? toRules(r.rules) : null,
  };
}

function toRules(r: any): DunkRules {
  const d = DEFAULT_DUNK_RULES;
  return {
    perfectMs: num(r?.perfect_ms ?? d.perfectMs),
    goodMs: num(r?.good_ms ?? d.goodMs),
    hopsMult: num(r?.hops_mult ?? d.hopsMult),
    beatMs: num(r?.beat_ms ?? d.beatMs),
    hangBeatMs: num(r?.hang_beat_ms ?? d.hangBeatMs),
    dayMult: num(r?.day_mult ?? d.dayMult),
    carPts: num(r?.car_pts ?? d.carPts),
  };
}

function toSponsor(s: any): DunkSponsor | null {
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
    car: { offer: !!s.car?.offer, unlocked: !!s.car?.unlocked },
  };
}

export function toDunkState(d: any): DunkState {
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
    hops: !!d?.hops,
    hang: !!d?.hang,
    strengthPts: num(d?.strength_pts),
    cardioPts: num(d?.cardio_pts),
    hopsNeed: num(d?.hops_need ?? 1500),
    hangNeed: num(d?.hang_need ?? 1500),
    canPlay: !!d?.can_play,
    open: toRound(d?.open),
    today: ((d?.today ?? []) as any[]).map((t) => ({ id: num(t.id), score: num(t.score), done: !!t.done })),
    todayBest: numOrNull(d?.today_best),
    daysPlayed: ((d?.days_played ?? []) as any[]).map((x) => ({ dayNo: num(x.day_no), best: num(x.best) })),
    total: num(d?.total),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    prizes: toPrizes(d?.prizes),
    isGlobal: !!d?.is_global,
    dayDunk: d?.day_dunk ? (String(d.day_dunk) as DunkId) : null,
    rules: toRules(d?.rules),
    sponsor: toSponsor(d?.sponsor),
    reason: d?.reason ?? null,
  };
}

// Rounds you can still play today, counting one left open.
export function roundsReady(s: DunkState): number {
  if (!s.joined || s.over || !s.started || !s.canPlay) return 0;
  return Math.max(0, s.roundsTotal - s.roundsStarted);
}

export async function getDunkState(challengeId: string, steps?: number | null): Promise<DunkState> {
  return toDunkState(await rpc('dunk_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export async function startDunkRound(challengeId: string): Promise<DunkRound> {
  const r = toRound(await rpc('dunk_round_start', { p_challenge: challengeId }));
  if (!r) throw new Error('Could not start the round.');
  return r;
}

export interface DunkSent {
  dunk: DunkId;
  car: boolean;
  take: number; // ms off the take-off beat, minus early
  swipes: { k: Swipe | null; dt: number | null }[];
  idx: number; // its place in the round (0..2): sent again, the same answer comes back
}

export interface DunkAttemptResult {
  attempt: DunkAttempt;
  round: DunkRound | null;
  total: number;
  rank: number | null;
}

export async function sendDunk(roundId: number, s: DunkSent): Promise<DunkAttemptResult> {
  const d = await rpc<any>('dunk_attempt', {
    p_round: roundId,
    p_dunk: s.dunk,
    p_car: s.car,
    p_take: Math.round(s.take),
    p_swipes: s.swipes.map((w) => ({ k: w.k, dt: w.dt == null ? null : Math.round(w.dt) })),
    p_idx: s.idx,
  });
  return { attempt: toAttempt(d?.attempt), round: toRound(d?.round), total: num(d?.total), rank: numOrNull(d?.rank) };
}

// Back from the sponsor's page: their car under the rim for today.
export async function dunkSponsorVisit(challengeId: string): Promise<boolean> {
  return !!(await rpc<any>('dunk_sponsor_visit', { p_challenge: challengeId }));
}

// ── The board ──

export interface DunkBoardRow {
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

export interface DunkBoard {
  status: 'upcoming' | 'live' | 'final';
  rows: DunkBoardRow[];
  me: DunkBoardRow | null;
  players: number;
  field: number;
  dayNo: number;
  days: number;
  more: number | null;
  prizes: DunkPrizes | null;
  podium: { place: number; tied: boolean; userId: string; name: string; initials: string; iconId: string | null; total: number; bones: number }[];
  myBones: { paid: boolean; place: number | null; placeBones: number; total: number } | null;
}

function toBoardRow(r: any): DunkBoardRow {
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

export async function getDunkBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<DunkBoard> {
  const d = await rpc<any>('dunk_board', { p_challenge: challengeId, p_tab: tab });
  const mb = d?.my_bones;
  return {
    status: (d?.status ?? 'live') as DunkBoard['status'],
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
export async function setupGlobalDunk(challengeId: string, prizes: DunkPrizes | null): Promise<void> {
  await rpc('dunk_setup_global', { p_challenge: challengeId, p_prizes: prizes ? { places: prizes.places, top10: prizes.top10 } : null });
}

export interface DunkConfig {
  roundsFree: number;
  roundPer: number;
  roundsMax: number;
  hopsNeed: number;
  hangNeed: number;
  hopsMult: number;
  perfectMs: number;
  goodMs: number;
  beatMs: number;
  hangBeatMs: number;
  dayMult: number;
  carPts: number;
}

export const DUNK_CONFIG_KEYS: [keyof DunkConfig, string, number, string][] = [
  ['roundsFree', 'rounds_free', 1, 'Free rounds a day'],
  ['roundPer', 'round_per', 1500, 'Move points a round'],
  ['roundsMax', 'rounds_max', 3, 'Most rounds a day'],
  ['hopsNeed', 'hops_need', 1500, 'Strength for Big hops'],
  ['hangNeed', 'hang_need', 1500, 'Cardio for Hang time'],
  ['hopsMult', 'hops_mult', 1.3, 'Big hops widens timing ×'],
  ['perfectMs', 'perfect_ms', 90, 'Perfect within (ms)'],
  ['goodMs', 'good_ms', 175, 'Good within (ms)'],
  ['beatMs', 'beat_ms', 560, 'Beat in the air (ms)'],
  ['hangBeatMs', 'hang_beat_ms', 700, 'Beat with Hang time (ms)'],
  ['dayMult', 'day_mult', 1.5, 'Dunk of the day ×'],
  ['carPts', 'car_pts', 3, "Sponsor's car bonus (0 off)"],
];

function toConfig(c: any): DunkConfig {
  const out = {} as DunkConfig;
  for (const [k, s, d] of DUNK_CONFIG_KEYS) out[k] = num(c?.[s] ?? d);
  return out;
}

export async function setDunkConfig(c: Partial<DunkConfig>): Promise<DunkConfig> {
  const body: Record<string, number> = {};
  for (const [k, s] of DUNK_CONFIG_KEYS) if (c[k] != null) body[s] = c[k] as number;
  return toConfig(await rpc('admin_set_dunk_config', { p: body }));
}

export interface DunkOverview {
  raw: Record<string, any>;
  games: { id: string; name: string; global: boolean; players: number; live: boolean }[];
  rounds7d: number;
  roundsEver: number;
  people7d: number;
  peopleEver: number;
  avgScore7d: number | null;
  bestScore: number | null;
  byDunk: { dunk: string; tried: number; made: number; avgPts: number | null }[];
  perfectTakes7d: number;
  dayTries7d: number; // dunks of the day tried, all time
  hops7d: number;
  hang7d: number;
  car: { visits: number; jumps: number; made: number };
  config: DunkConfig;
}

export async function getDunkOverview(): Promise<DunkOverview | null> {
  const { data, error } = await requireClient().rpc('admin_dunk_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    raw: d,
    games: ((d.games ?? []) as any[]).map((g) => ({ id: String(g.id), name: String(g.name ?? ''), global: !!g.global, players: num(g.players), live: !!g.live })),
    rounds7d: num(d.rounds_7d),
    roundsEver: num(d.rounds_ever),
    people7d: num(d.people_7d),
    peopleEver: num(d.played_ever),
    avgScore7d: numOrNull(d.avg_score_7d),
    bestScore: numOrNull(d.best_score),
    byDunk: ((d.by_dunk ?? []) as any[]).map((x) => ({ dunk: String(x.dunk), tried: num(x.tried), made: num(x.made), avgPts: numOrNull(x.avg_pts) })),
    perfectTakes7d: num(d.perfect_takes_7d),
    dayTries7d: num(d.day_dunk?.tried),
    hops7d: num(d.hops_rounds_7d),
    hang7d: num(d.hang_rounds_7d),
    car: { visits: num(d.car?.visits), jumps: num(d.car?.jumps), made: num(d.car?.made) },
    config: toConfig(d.config),
  };
}

// Admin's one line: "12 dunked this week · avg 88".
export function dunkSummary(o: DunkOverview): string {
  if (o.peopleEver === 0) return 'No dunks yet';
  return `${o.people7d} dunked this week${o.avgScore7d != null ? ` · avg ${o.avgScore7d}` : ''} · ${o.peopleEver} ever`;
}
