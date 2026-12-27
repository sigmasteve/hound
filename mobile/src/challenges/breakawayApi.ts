import { supabase } from '../lib/supabase';
import type { BkField, BkHow, BkInput, BkKit } from './breakawayRun';

// Breakaway (0333_breakaway_kind.sql, 0334_breakaway.sql): Punt, Pass &
// Kick's kickoff return as a Global of its own (Steve, Dec 2026), with
// blockers, hurdles and water bottles (breakawayRun.ts has the rules). A
// few runs a day from Move points; a day counts its best run (yards, +20 a
// touchdown) and the board adds the days. 3D on a 1.3.0 build, 2D before.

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

export interface BkPrizes {
  places: number[];
  top10: number;
  td: number;
}

export interface BkTodayRun {
  n: number;
  yards: number;
  end: 'tackled' | 'tired' | 'td';
  score: number;
  bottles: number;
  broken: number;
  pitched: number;
}

export interface BkState {
  // The game's rules version (0465): 1 for games made before it (5 lanes),
  // 2 after (7 lanes, the lateral). A server without 0465 sends none: 1.
  v: 1 | 2;
  pitchFree: number;
  pitchPer: number;
  pitchMax: number;
  day: string;
  dayNo: number;
  days: number;
  joined: boolean;
  started: boolean;
  over: boolean;
  counts: 'steps' | 'move';
  points: number;
  cardioPts: number;
  strengthPts: number;
  runsTotal: number;
  runsUsed: number;
  runsFree: number;
  runsMax: number;
  runsPer: number;
  nextRunAt: number | null;
  kit: BkKit;
  juiceBase: number;
  juicePer: number;
  field: BkField | null;
  runNo: number | null;
  canRun: boolean;
  today: BkTodayRun[];
  todayBest: number | null;
  tdToday: boolean;
  total: number;
  tds: number;
  bestYards: number;
  rank: number | null;
  players: number;
  prizes: BkPrizes | null;
  reason: string | null;
}

function toPrizes(p: any): BkPrizes | null {
  if (!p) return null;
  return { places: (p.places ?? []).map(num), top10: num(p.top10), td: num(p.td) };
}

export function toField(f: any): BkField | null {
  if (!f) return null;
  return {
    tacklers: (f.tacklers ?? []).map((t: any) => ({ y: num(t.y), lane: num(t.lane), dive: !!t.dive })),
    bottles: (f.bottles ?? []).map((b: any) => ({ y: num(b.y), lane: num(b.lane) })),
  };
}

export function toBkState(d: any): BkState {
  const k = d?.kit ?? {};
  return {
    v: Number(d?.v) === 2 ? 2 : 1,
    pitchFree: num(d?.pitch_free ?? 1),
    pitchPer: num(d?.pitch_per ?? 5000),
    pitchMax: num(d?.pitch_max ?? 2),
    day: String(d?.day ?? ''),
    dayNo: num(d?.day_no),
    days: num(d?.days),
    joined: !!d?.joined,
    started: d?.started !== false,
    over: !!d?.over,
    counts: d?.counts === 'move' ? 'move' : 'steps',
    points: num(d?.points),
    cardioPts: num(d?.cardio_pts),
    strengthPts: num(d?.strength_pts),
    runsTotal: num(d?.runs_total),
    runsUsed: num(d?.runs_used),
    runsFree: num(d?.runs_free ?? 2),
    runsMax: num(d?.runs_max ?? 4),
    runsPer: num(d?.runs_per ?? 5000),
    nextRunAt: numOrNull(d?.next_run_at),
    kit: {
      juice: num(k.juice),
      spins: num(k.spins),
      stiffArms: num(k.stiff_arms),
      hurdles: num(k.hurdles),
      bottleYards: num(k.bottle_yards ?? 8),
      beatYards: num(k.beat_yards ?? 4),
      pitches: num(k.pitches ?? 0),
      pitchYards: num(k.pitch_yards ?? 0),
    },
    juiceBase: num(d?.juice_base ?? 30),
    juicePer: num(d?.juice_per ?? 250),
    field: toField(d?.field),
    runNo: numOrNull(d?.run_no),
    canRun: !!d?.can_run,
    today: (d?.today ?? []).map((r: any) => ({
      n: num(r.n),
      yards: num(r.yards),
      end: (r.end ?? 'tackled') as BkTodayRun['end'],
      score: num(r.score),
      bottles: num(r.bottles),
      broken: num(r.broken),
      pitched: num(r.pitched),
    })),
    todayBest: numOrNull(d?.today_best),
    tdToday: !!d?.td_today,
    total: num(d?.total),
    tds: num(d?.tds),
    bestYards: num(d?.best_yards),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    prizes: toPrizes(d?.prizes),
    reason: d?.reason ?? null,
  };
}

// Runs you can still take today (0 when none, or the game isn't on).
export function runsReady(s: BkState): number {
  if (!s.joined || s.over || !s.started || !s.canRun) return 0;
  return Math.max(0, s.runsTotal - s.runsUsed);
}

export async function getBkState(challengeId: string, steps?: number | null): Promise<BkState> {
  return toBkState(await rpc('breakaway_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

export interface BkRunResult {
  yards: number;
  end: 'tackled' | 'tired' | 'td';
  score: number;
  broken: { y: number; lane: number; how: BkHow }[];
  bottles: number;
  pitched: number;
  runNo: number;
  state: BkState;
}

export async function bkRun(challengeId: string, inputs: BkInput[]): Promise<BkRunResult> {
  const d = await rpc('breakaway_run', { p_challenge: challengeId, p_inputs: inputs });
  return {
    yards: num(d?.yards),
    end: (d?.end ?? 'tackled') as BkRunResult['end'],
    score: num(d?.score),
    broken: (d?.broken ?? []).map((b: any) => ({ y: num(b.y), lane: num(b.lane), how: b.how as BkHow })),
    bottles: num(d?.bottles),
    pitched: num(d?.pitched),
    runNo: num(d?.run_no),
    state: toBkState(d?.state),
  };
}

export interface BkBoardRow {
  userId: string;
  name: string;
  initials: string;
  iconId: string | null;
  frameId: string | null;
  backgroundId: string | null;
  pos: number;
  tied: boolean;
  total: number;
  tds: number;
  runs: number;
  bestYards: number;
  today: number | null;
  isMe: boolean;
}

export interface BkBoard {
  status: 'upcoming' | 'live' | 'final';
  rows: BkBoardRow[];
  me: BkBoardRow | null;
  players: number;
  field: number;
  tdsTotal: number;
  more: number | null;
  // Once it's over: 1st to 3rd (ties share), with what each won.
  podium: { place: number; tied: boolean; userId: string; name: string; initials: string; iconId: string | null; total: number; tds: number; bones: number }[];
  myBones: { paid: boolean; place: number | null; placeBones: number; tdBones: number; total: number } | null;
}

function toRow(r: any): BkBoardRow {
  return {
    userId: String(r.user_id ?? ''),
    name: String(r.name ?? ''),
    initials: String(r.initials ?? ''),
    iconId: r.icon_id ?? null,
    frameId: r.frame_id ?? null,
    backgroundId: r.background_id ?? null,
    pos: num(r.pos),
    tied: !!r.tied,
    total: num(r.total),
    tds: num(r.tds),
    runs: num(r.runs),
    bestYards: num(r.best_yards),
    today: numOrNull(r.today),
    isMe: !!r.is_me,
  };
}

export async function getBkBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<BkBoard> {
  const d = await rpc('breakaway_board', { p_challenge: challengeId, p_tab: tab });
  const mb = d?.my_bones;
  return {
    status: (d?.status ?? 'live') as BkBoard['status'],
    rows: (d?.rows ?? []).map(toRow),
    me: d?.me ? { ...toRow(d.me), isMe: true } : null,
    players: num(d?.played),
    field: num(d?.field),
    tdsTotal: num(d?.tds_total),
    more: numOrNull(d?.more),
    podium: (d?.podium ?? []).map((x: any) => ({
      place: num(x.place),
      tied: !!x.tied,
      userId: String(x.user_id ?? ''),
      name: String(x.name ?? ''),
      initials: String(x.initials ?? ''),
      iconId: x.icon_id ?? null,
      total: num(x.total),
      tds: num(x.tds),
      bones: num(x.bones),
    })),
    myBones: mb
      ? { paid: !!mb.paid, place: numOrNull(mb.place), placeBones: num(mb.place_bones), tdBones: num(mb.td_bones), total: num(mb.total) }
      : null,
  };
}

export const DEFAULT_BK_PRIZES: BkPrizes = { places: [500, 300, 200], top10: 100, td: 10 };

export async function setupGlobalBreakaway(challengeId: string, prizes: BkPrizes | null): Promise<void> {
  await rpc('breakaway_setup_global', {
    p_challenge: challengeId,
    p_prizes: prizes ? { places: prizes.places, top10: prizes.top10, td: prizes.td } : null,
  });
}

export interface BkConfig {
  juiceBase: number;
  juicePer: number;
  bottleYards: number;
  beatYards: number;
  runsFree: number;
  runsPer: number;
  runsMax: number;
  // Rules v2 (0465): a pitch's juice, the free ones, Move points for one
  // more and the most a run.
  pitchYards: number;
  pitchFree: number;
  pitchPer: number;
  pitchMax: number;
}

export interface BkOverview {
  gamesLive: number;
  gamesAll: number;
  players: number;
  playedEver: number;
  players7d: number;
  runs7d: number;
  tds7d: number;
  tackled7d: number;
  tired7d: number;
  avgYards7d: number | null;
  avgJuice7d: number | null;
  bottles7d: number;
  beaten7d: Partial<Record<BkHow, number>>;
  moveRuns7d: number;
  lowPointTds7d: number;
  prizeBonesAll: number;
  // Rules v2 (0465): games on it, its runs this week, pitches thrown, the
  // runs with one and their touchdowns.
  gamesV2: number;
  runsV27d: number;
  pitched7d: number;
  pitchRuns7d: number;
  pitchTds7d: number;
  config: BkConfig;
}

function toConfig(c: any): BkConfig {
  return {
    juiceBase: num(c?.juice_base ?? 30),
    juicePer: num(c?.juice_per ?? 250),
    bottleYards: num(c?.bottle_yards ?? 8),
    beatYards: num(c?.beat_yards ?? 4),
    runsFree: num(c?.runs_free ?? 2),
    runsPer: num(c?.runs_per ?? 5000),
    runsMax: num(c?.runs_max ?? 4),
    pitchYards: num(c?.pitch_yards ?? 3),
    pitchFree: num(c?.pitch_free ?? 1),
    pitchPer: num(c?.pitch_per ?? 5000),
    pitchMax: num(c?.pitch_max ?? 2),
  };
}

export async function getBkOverview(): Promise<BkOverview | null> {
  const { data, error } = await requireClient().rpc('admin_breakaway_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    gamesLive: num(d.games_live),
    gamesAll: num(d.games_all),
    players: num(d.players),
    playedEver: num(d.played_ever),
    players7d: num(d.players_7d),
    runs7d: num(d.runs_7d),
    tds7d: num(d.tds_7d),
    tackled7d: num(d.tackled_7d),
    tired7d: num(d.tired_7d),
    avgYards7d: numOrNull(d.avg_yards_7d),
    avgJuice7d: numOrNull(d.avg_juice_7d),
    bottles7d: num(d.bottles_7d),
    beaten7d: Object.fromEntries(Object.entries(d.beaten_7d ?? {}).map(([k, v]) => [k, num(v)])) as BkOverview['beaten7d'],
    moveRuns7d: num(d.move_runs_7d),
    lowPointTds7d: num(d.low_point_tds_7d),
    prizeBonesAll: num(d.prize_bones_all),
    gamesV2: num(d.games_v2),
    runsV27d: num(d.runs_v2_7d),
    pitched7d: num(d.pitched_7d),
    pitchRuns7d: num(d.pitch_runs_7d),
    pitchTds7d: num(d.pitch_tds_7d),
    config: toConfig(d.config),
  };
}

export async function setBkConfig(c: Partial<BkConfig>): Promise<BkConfig> {
  const d = await rpc('admin_set_breakaway_config', {
    p_juice_base: c.juiceBase ?? null,
    p_juice_per: c.juicePer ?? null,
    p_bottle_yards: c.bottleYards ?? null,
    p_beat_yards: c.beatYards ?? null,
    p_runs_free: c.runsFree ?? null,
    p_runs_per: c.runsPer ?? null,
    p_runs_max: c.runsMax ?? null,
    p_pitch_yards: c.pitchYards ?? null,
    p_pitch_free: c.pitchFree ?? null,
    p_pitch_per: c.pitchPer ?? null,
    p_pitch_max: c.pitchMax ?? null,
  });
  return toConfig(d);
}

export function bkSummary(o: BkOverview): string {
  return `${o.players7d} ran this week · ${o.runs7d} runs · ${o.tds7d} ${o.tds7d === 1 ? 'touchdown' : 'touchdowns'}`;
}
