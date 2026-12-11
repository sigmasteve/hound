import { supabase } from '../lib/supabase';
import type { CricketBallKind, CricketDelivery, CricketLength } from './cricketApi';
import type { CricketOutcome } from './cricket';

// Cricket Nets (0374_cricket_nets_kind.sql, 0375_cricket_nets.sql): a
// Global that teaches cricket an over a day (Steve, Dec 2026: "build it as
// a global and regional challenge ... with a switch on 'training', on/off
// per challenge. I want to be able to create one for my users in India and
// be able to let them validate it first"). Each day has a lesson (basics,
// boundaries, length, spin, getting out), the last-but-one day you bowl,
// the last is the super over (×2). One over a day is free, Move points add
// more; a day counts its best over and the board adds the days. The
// batting and bowling are team Cricket's (0234), the same screen and
// controls. Training only changes the words: the lesson card, the baseball
// comparisons and the calls in plain words.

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

export type NetsLesson = 'basics' | 'boundaries' | 'length' | 'spin' | 'out' | 'bowl' | 'super';

export interface NetsPrizes {
  places: number[];
  top10: number;
  six: number;
}

export interface NetsBall {
  n: number;
  outcome: CricketOutcome;
  how: string;
  kind: CricketBallKind;
  length: CricketLength;
}

export interface NetsOver {
  id: number;
  overNo: number;
  role: 'bat' | 'bowl';
  lesson: NetsLesson;
  mult: number;
  runs: number;
  wickets: number;
  balls: number;
  score: number;
  done: boolean;
  list: NetsBall[];
}

export interface NetsState {
  day: string;
  dayNo: number;
  days: number;
  lesson: NetsLesson;
  role: 'bat' | 'bowl';
  mult: number;
  training: boolean;
  joined: boolean;
  started: boolean;
  over: boolean;
  counts: 'steps' | 'move';
  points: number;
  oversTotal: number;
  oversStarted: number;
  oversDone: number;
  oversFree: number;
  oversMax: number;
  overPer: number;
  nextOverAt: number | null;
  power: boolean;
  steady: boolean;
  strengthPts: number;
  cardioPts: number;
  strengthPower: number;
  cardioSteady: number;
  wicketCost: number;
  bowlBase: number;
  bowlWicket: number;
  current: NetsOver | null;
  pending: CricketDelivery | null;
  canPlay: boolean;
  today: { overNo: number; role: 'bat' | 'bowl'; runs: number; wickets: number; score: number; done: boolean }[];
  todayBest: number | null;
  daysPlayed: { dayNo: number; best: number }[];
  total: number;
  sixes: number;
  rank: number | null;
  players: number;
  prizes: NetsPrizes | null;
  lessonSeen: boolean;
  reason: string | null;
}

function toPrizes(p: any): NetsPrizes | null {
  if (!p) return null;
  return { places: (p.places ?? []).map(num), top10: num(p.top10), six: num(p.six) };
}

function toBall(b: any): NetsBall {
  return {
    n: num(b.n),
    outcome: String(b.outcome ?? '0') as CricketOutcome,
    how: String(b.how ?? ''),
    kind: (b.kind ?? 'pace') as CricketBallKind,
    length: (b.length ?? 'good') as CricketLength,
  };
}

export function toOver(o: any): NetsOver | null {
  if (!o) return null;
  return {
    id: num(o.id),
    overNo: num(o.over_no),
    role: o.role === 'bowl' ? 'bowl' : 'bat',
    lesson: (o.lesson ?? 'basics') as NetsLesson,
    mult: num(o.mult ?? 1),
    runs: num(o.runs),
    wickets: num(o.wickets),
    balls: num(o.balls),
    score: num(o.score),
    done: !!o.done,
    list: (o.list ?? []).map(toBall),
  };
}

export function toDelivery(d: any): CricketDelivery {
  return {
    n: num(d.n),
    kind: (d.kind ?? 'pace') as CricketBallKind,
    length: (d.length ?? 'good') as CricketLength,
    line: num(d.line),
    bounce: num(d.bounce),
    turn: num(d.turn),
    mph: num(d.mph),
    ms: num(d.ms ?? 640),
  };
}

export function toNetsState(d: any): NetsState {
  return {
    day: String(d?.day ?? ''),
    dayNo: num(d?.day_no ?? 1),
    days: num(d?.days ?? 7),
    lesson: (d?.lesson ?? 'basics') as NetsLesson,
    role: d?.role === 'bowl' ? 'bowl' : 'bat',
    mult: num(d?.mult ?? 1),
    training: d?.training !== false,
    joined: !!d?.joined,
    started: d?.started !== false,
    over: !!d?.over,
    counts: d?.counts === 'move' ? 'move' : 'steps',
    points: num(d?.points),
    oversTotal: num(d?.overs_total),
    oversStarted: num(d?.overs_started),
    oversDone: num(d?.overs_done),
    oversFree: num(d?.overs_free ?? 1),
    oversMax: num(d?.overs_max ?? 3),
    overPer: num(d?.over_per ?? 2500),
    nextOverAt: numOrNull(d?.next_over_at),
    power: !!d?.power,
    steady: !!d?.steady,
    strengthPts: num(d?.strength_pts),
    cardioPts: num(d?.cardio_pts),
    strengthPower: num(d?.strength_power ?? 1500),
    cardioSteady: num(d?.cardio_steady ?? 1500),
    wicketCost: num(d?.wicket_cost ?? 5),
    bowlBase: num(d?.bowl_base ?? 30),
    bowlWicket: num(d?.bowl_wicket ?? 10),
    current: toOver(d?.current),
    pending: d?.pending ? toDelivery(d.pending) : null,
    canPlay: !!d?.can_play,
    today: (d?.today ?? []).map((o: any) => ({
      overNo: num(o.over_no),
      role: o.role === 'bowl' ? 'bowl' : 'bat',
      runs: num(o.runs),
      wickets: num(o.wickets),
      score: num(o.score),
      done: !!o.done,
    })),
    todayBest: numOrNull(d?.today_best),
    daysPlayed: (d?.days_played ?? []).map((x: any) => ({ dayNo: num(x.day_no), best: num(x.best) })),
    total: num(d?.total),
    sixes: num(d?.sixes),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    prizes: toPrizes(d?.prizes),
    lessonSeen: !!d?.lesson_seen,
    reason: d?.reason ?? null,
  };
}

// Overs you can still face (or bowl) today, counting one you're halfway through.
export function oversReady(s: NetsState): number {
  if (!s.joined || s.over || !s.started || !s.canPlay) return 0;
  return Math.max(0, s.oversTotal - s.oversStarted) + (s.current && !s.current.done ? 1 : 0);
}

export async function getNetsState(challengeId: string, steps?: number | null): Promise<NetsState> {
  return toNetsState(await rpc('nets_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export async function noteNetsLesson(challengeId: string, dayNo: number, closed: boolean): Promise<void> {
  try {
    await rpc('note_nets_lesson', { p_challenge: challengeId, p_day_no: dayNo, p_closed: closed });
  } catch {
    // Only a count for Admin.
  }
}

// Batting: the next ball (the same one again until it's played).
export async function netsBall(challengeId: string): Promise<CricketDelivery & { overNo: number }> {
  const d = await rpc('nets_ball', { p_challenge: challengeId });
  return { ...toDelivery(d), overNo: num(d?.over_no) };
}

export interface NetsShot {
  outcome: CricketOutcome;
  how: string;
  runs: number;
  message: string;
  timing: number | null;
  miss: number | null;
  power: boolean;
  steady: boolean;
  over: NetsOver | null;
}

// timing: ms against the ball reaching the bat (− early), null to leave
// it; miss: how far the tap was from the ball (1 = the edge of the bat).
export async function netsShot(challengeId: string, timing: number | null, miss: number | null): Promise<NetsShot> {
  const d = await rpc('nets_shot', {
    p_challenge: challengeId,
    p_timing_ms: timing == null ? null : Math.round(timing),
    p_miss: timing == null ? null : miss,
  });
  return {
    outcome: String(d?.outcome ?? '0') as CricketOutcome,
    how: String(d?.how ?? ''),
    runs: num(d?.runs),
    message: String(d?.message ?? ''),
    timing: numOrNull(d?.timing),
    miss: numOrNull(d?.miss),
    power: !!d?.power,
    steady: !!d?.steady,
    over: toOver(d?.over),
  };
}

export interface NetsBowled {
  outcome: CricketOutcome;
  how: string;
  length: CricketLength;
  line: number;
  bounce: number;
  turn: number;
  grade: string;
  message: string;
  over: NetsOver | null;
}

// The bowling day: a ball, where it should pitch, and how far the ring was
// from the circle (0 right on it .. 1 way off).
export async function netsBowl(
  challengeId: string,
  kind: CricketBallKind,
  aim: { line: number; length: number },
  ring: number,
): Promise<NetsBowled> {
  const d = await rpc('nets_bowl', {
    p_challenge: challengeId,
    p_kind: kind,
    p_aim_line: aim.line,
    p_aim_length: aim.length,
    p_ring: ring,
  });
  return {
    outcome: String(d?.outcome ?? '0') as CricketOutcome,
    how: String(d?.how ?? ''),
    length: (d?.length ?? 'good') as CricketLength,
    line: num(d?.line),
    bounce: num(d?.bounce),
    turn: num(d?.turn),
    grade: String(d?.grade ?? ''),
    message: String(d?.message ?? ''),
    over: toOver(d?.over),
  };
}

export interface NetsBoardRow {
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
  sixes: number;
  overs: number;
  bestOver: number;
  today: number | null;
  isMe: boolean;
}

export interface NetsBoard {
  status: 'upcoming' | 'live' | 'final';
  rows: NetsBoardRow[];
  me: NetsBoardRow | null;
  players: number;
  field: number;
  dayNo: number;
  days: number;
  training: boolean;
  sixesTotal: number;
  more: number | null;
  prizes: NetsPrizes | null;
  podium: { place: number; tied: boolean; userId: string; name: string; initials: string; iconId: string | null; total: number; sixes: number; bones: number }[];
  myBones: { paid: boolean; place: number | null; placeBones: number; sixBones: number; total: number } | null;
}

function toRow(r: any): NetsBoardRow {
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
    sixes: num(r.sixes),
    overs: num(r.overs),
    bestOver: num(r.best_over),
    today: numOrNull(r.today),
    isMe: !!r.is_me,
  };
}

export async function getNetsBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<NetsBoard> {
  const d = await rpc('nets_board', { p_challenge: challengeId, p_tab: tab });
  const mb = d?.my_bones;
  return {
    status: (d?.status ?? 'live') as NetsBoard['status'],
    rows: (d?.rows ?? []).map(toRow),
    me: d?.me ? { ...toRow(d.me), isMe: true } : null,
    players: num(d?.played),
    field: num(d?.field),
    dayNo: num(d?.day_no ?? 1),
    days: num(d?.days ?? 7),
    training: d?.training !== false,
    sixesTotal: num(d?.sixes_total),
    more: numOrNull(d?.more),
    prizes: toPrizes(d?.prizes),
    podium: (d?.podium ?? []).map((x: any) => ({
      place: num(x.place),
      tied: !!x.tied,
      userId: String(x.user_id ?? ''),
      name: String(x.name ?? ''),
      initials: String(x.initials ?? ''),
      iconId: x.icon_id ?? null,
      total: num(x.total),
      sixes: num(x.sixes),
      bones: num(x.bones),
    })),
    myBones: mb
      ? { paid: !!mb.paid, place: numOrNull(mb.place), placeBones: num(mb.place_bones), sixBones: num(mb.six_bones), total: num(mb.total) }
      : null,
  };
}

export const DEFAULT_NETS_PRIZES: NetsPrizes = { places: [500, 300, 200], top10: 100, six: 5 };

// An admin, right after publishing: the prizes and Training (on unless off).
export async function setupGlobalNets(challengeId: string, prizes: NetsPrizes | null, training: boolean): Promise<void> {
  await rpc('nets_setup_global', {
    p_challenge: challengeId,
    p_prizes: prizes ? { places: prizes.places, top10: prizes.top10, six: prizes.six } : null,
    p_training: training,
  });
}

// An admin, any time: Training on or off for this game.
export async function setNetsTraining(challengeId: string, on: boolean): Promise<boolean> {
  return !!(await rpc('nets_set_training', { p_challenge: challengeId, p_on: on }));
}

export interface NetsConfig {
  oversFree: number;
  overPer: number;
  oversMax: number;
  wicketCost: number;
  bowlBase: number;
  bowlWicket: number;
  superMult: number;
  strengthPower: number;
  cardioSteady: number;
  steadyPct: number;
}

export interface NetsOverview {
  games: { id: string; name: string; training: boolean; countries: string[] | null; startsAt: string; endsAt: string; players: number; played: number; live: boolean }[];
  players: number;
  playedEver: number;
  players7d: number;
  overs7d: number;
  bowlOvers7d: number;
  moveOvers7d: number;
  avgOverRuns7d: number | null;
  outcomes7d: Record<string, number>;
  left7d: number;
  byCountry: Record<string, number>;
  lessons: Record<string, { seen: number; closed: number }>;
  toAMatch: number;
  prizeBonesAll: number;
  config: NetsConfig;
}

function toConfig(c: any): NetsConfig {
  return {
    oversFree: num(c?.overs_free ?? 1),
    overPer: num(c?.over_per ?? 2500),
    oversMax: num(c?.overs_max ?? 3),
    wicketCost: num(c?.wicket_cost ?? 5),
    bowlBase: num(c?.bowl_base ?? 30),
    bowlWicket: num(c?.bowl_wicket ?? 10),
    superMult: num(c?.super_mult ?? 2),
    strengthPower: num(c?.strength_power ?? 1500),
    cardioSteady: num(c?.cardio_steady ?? 1500),
    steadyPct: num(c?.steady_pct ?? 20),
  };
}

export async function getNetsOverview(): Promise<NetsOverview | null> {
  const { data, error } = await requireClient().rpc('admin_nets_overview');
  if (error || !data) return null;
  const d = data as any;
  const nums = (o: any) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, num(v)]));
  return {
    games: (d.games ?? []).map((g: any) => ({
      id: String(g.id),
      name: String(g.name ?? ''),
      training: g.training !== false,
      countries: Array.isArray(g.countries) && g.countries.length ? g.countries.map(String) : null,
      startsAt: String(g.starts_at ?? ''),
      endsAt: String(g.ends_at ?? ''),
      players: num(g.players),
      played: num(g.played),
      live: !!g.live,
    })),
    players: num(d.players),
    playedEver: num(d.played_ever),
    players7d: num(d.players_7d),
    overs7d: num(d.overs_7d),
    bowlOvers7d: num(d.bowl_overs_7d),
    moveOvers7d: num(d.move_overs_7d),
    avgOverRuns7d: numOrNull(d.avg_over_runs_7d),
    outcomes7d: nums(d.outcomes_7d),
    left7d: num(d.left_7d),
    byCountry: nums(d.by_country),
    lessons: Object.fromEntries(Object.entries(d.lessons ?? {}).map(([k, v]: [string, any]) => [k, { seen: num(v?.seen), closed: num(v?.closed) }])),
    toAMatch: num(d.to_a_match),
    prizeBonesAll: num(d.prize_bones_all),
    config: toConfig(d.config),
  };
}

export async function setNetsConfig(c: Partial<NetsConfig>): Promise<NetsConfig> {
  const body: Record<string, number> = {};
  const keys: [keyof NetsConfig, string][] = [
    ['oversFree', 'overs_free'],
    ['overPer', 'over_per'],
    ['oversMax', 'overs_max'],
    ['wicketCost', 'wicket_cost'],
    ['bowlBase', 'bowl_base'],
    ['bowlWicket', 'bowl_wicket'],
    ['superMult', 'super_mult'],
    ['strengthPower', 'strength_power'],
    ['cardioSteady', 'cardio_steady'],
    ['steadyPct', 'steady_pct'],
  ];
  for (const [k, sql] of keys) if (c[k] != null) body[sql] = c[k] as number;
  return toConfig(await rpc('admin_set_nets_config', { p_config: body }));
}

export function netsSummary(o: NetsOverview): string {
  return `${o.players7d} batted this week · ${o.overs7d} ${o.overs7d === 1 ? 'over' : 'overs'} · ${o.toAMatch} went on to a match`;
}
