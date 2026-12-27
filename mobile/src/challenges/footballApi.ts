import { supabase } from '../lib/supabase';
import type { BreakawayField, BreakawayInput } from './breakaway';

// Punt, Pass & Kick (0297_football_kind.sql, 0298_football.sql): a Global
// Hound Challenge with Breakaway built in. Each day: three tries each at a
// punt (from your 35), a pass (10, 25 or 40 yards) and a field goal (30, 40
// or 50 yards), stopping a meter twice (power, then aim), plus a few
// Breakaway runs: your hound returns a kickoff through tacklers, and you
// juke, spin and stiff-arm. Each event's best counts; the day's score adds
// the events this game uses (an admin picks them: the mix and match). Move
// points (or steps) buy extra tries and the run's juice; a Breakaway
// touchdown earns an extra try. The server decides every try and replays
// every run.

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

export type FootballEvent = 'punt' | 'pass' | 'kick' | 'run';
export type KickEvent = Exclude<FootballEvent, 'run'>;
export const EVENT_NAMES: Record<FootballEvent, string> = { punt: 'Punt', pass: 'Pass', kick: 'Kick', run: 'Breakaway' };
export const ALL_EVENTS: FootballEvent[] = ['punt', 'pass', 'kick', 'run'];
// The choices for a pass (depth) and a kick (field goal distance).
export const PASS_DEPTHS = [10, 25, 40] as const;
export const KICK_DISTANCES = [30, 40, 50] as const;

export interface FootballTry {
  n: number;
  event: KickEvent;
  choice: number;
  power: number;
  accuracy: number;
  score: number;
  result: Record<string, any>;
  at: string;
}

export interface FootballRunState {
  runsTotal: number;
  runsUsed: number;
  juice: number;
  spins: number;
  stiffArms: number;
  // The next run's tacklers (null when no runs are left).
  field: BreakawayField | null;
  runNo: number;
  bestYards: number | null;
  tdToday: boolean;
}

export interface FootballPrizes {
  places: number[];
  top10: number;
  longestRun: number;
}

export interface FootballState {
  day: string;
  dayNo: number;
  days: number;
  joined: boolean;
  over: boolean;
  counts: 'steps' | 'move';
  points: number;
  events: FootballEvent[];
  strength: number;
  tries: { perEvent: number; used: Record<KickEvent, number>; extraTotal: number; extraUsed: number; nextExtraAt: number | null };
  best: Record<FootballEvent, number | null>;
  todayScore: number;
  total: number;
  rank: number | null;
  players: number;
  today: FootballTry[];
  run: FootballRunState;
  prizes: FootballPrizes | null;
}

function toTry(t: any): FootballTry {
  return {
    n: num(t.n),
    event: t.event,
    choice: num(t.choice),
    power: num(t.power),
    accuracy: num(t.accuracy),
    score: num(t.score),
    result: t.result ?? {},
    at: String(t.at ?? ''),
  };
}

function toPrizes(p: any): FootballPrizes | null {
  if (!p) return null;
  return { places: (p.places ?? []).map(num), top10: num(p.top10), longestRun: num(p.longest_run ?? p.longestRun) };
}

export function toFootballState(d: any): FootballState {
  const used = d?.tries?.used ?? {};
  const best = d?.best ?? {};
  const run = d?.run ?? {};
  return {
    day: String(d?.day ?? ''),
    dayNo: num(d?.day_no),
    days: num(d?.days),
    joined: !!d?.joined,
    over: !!d?.over,
    counts: d?.counts === 'move' ? 'move' : 'steps',
    points: num(d?.points),
    events: ((d?.events ?? ALL_EVENTS) as string[]).filter((e): e is FootballEvent => (ALL_EVENTS as string[]).includes(e)),
    strength: Number(d?.strength ?? 1),
    tries: {
      perEvent: num(d?.tries?.per_event ?? 3),
      used: { punt: num(used.punt), pass: num(used.pass), kick: num(used.kick) },
      extraTotal: num(d?.tries?.extra_total),
      extraUsed: num(d?.tries?.extra_used),
      nextExtraAt: numOrNull(d?.tries?.next_extra_at),
    },
    best: { punt: numOrNull(best.punt), pass: numOrNull(best.pass), kick: numOrNull(best.kick), run: numOrNull(best.run) },
    todayScore: num(d?.today_score),
    total: num(d?.total),
    rank: numOrNull(d?.rank),
    players: num(d?.players),
    today: (d?.today ?? []).map(toTry),
    run: {
      runsTotal: num(run.runs_total),
      runsUsed: num(run.runs_used),
      juice: num(run.juice),
      spins: num(run.spins),
      stiffArms: num(run.stiff_arms),
      field: Array.isArray(run.field) ? run.field.map((t: any) => ({ y: num(t.y), lane: num(t.lane) })) : null,
      runNo: num(run.run_no),
      bestYards: numOrNull(run.best_yards),
      tdToday: !!run.td_today,
    },
    prizes: toPrizes(d?.prizes),
  };
}

// Tries left for an event: its own, then the shared extras.
export function triesLeft(s: FootballState, e: KickEvent): number {
  const own = Math.max(0, s.tries.perEvent - Math.min(s.tries.used[e], s.tries.perEvent));
  return own + Math.max(0, s.tries.extraTotal - s.tries.extraUsed);
}
export const runsLeft = (s: FootballState) => Math.max(0, s.run.runsTotal - s.run.runsUsed);
// Everything still to play today, in the events this game uses.
export function playsLeft(s: FootballState): number {
  if (!s.joined || s.over) return 0;
  const own = (['punt', 'pass', 'kick'] as KickEvent[])
    .filter((e) => s.events.includes(e))
    .reduce((a, e) => a + Math.max(0, s.tries.perEvent - Math.min(s.tries.used[e], s.tries.perEvent)), 0);
  return own + (s.events.includes('run') ? runsLeft(s) : 0);
}

export async function getFootballState(challengeId: string, steps?: number | null): Promise<FootballState> {
  return toFootballState(await rpc('football_state', { p_challenge: challengeId, p_steps: steps ?? null }));
}

let viaOk = true;

export interface FootballTryResult {
  score: number;
  result: Record<string, any>;
  state: FootballState;
}

// A punt's spin (0300): -100 backspin to 100 topspin; other events send 0.
// How it was played (0482): 'swipe' with its timing against the ring, or
// 'meter'; a server before 0482 is sent neither.
export async function footballTry(challengeId: string, event: KickEvent, choice: number, power: number, accuracy: number, spin = 0,
                                  via?: { via: 'swipe' | 'meter'; timingMs?: number | null }): Promise<FootballTryResult> {
  const base = {
    p_challenge: challengeId,
    p_event: event,
    p_choice: choice,
    p_power: Math.round(power),
    p_accuracy: Math.round(accuracy),
    ...(event === 'punt' && spin !== 0 ? { p_spin: Math.round(spin) } : {}),
  };
  let d: any;
  if (via && viaOk) {
    const how = { p_spin: event === 'punt' ? Math.round(spin) : 0, p_via: via.via, p_timing: via.timingMs == null ? null : Math.round(via.timingMs) };
    const { data, error } = await requireClient().rpc('football_try', { ...base, ...how });
    // A server before 0482 has no p_via: send the old way, and keep doing so.
    if (error && /p_via|Could not find the function/i.test(error.message)) {
      viaOk = false;
      d = await rpc('football_try', base);
    } else if (error) {
      throw new Error(error.message);
    } else {
      d = data;
    }
  } else {
    d = await rpc('football_try', base);
  }
  return { score: num(d?.score), result: d?.result ?? {}, state: toFootballState(d?.state) };
}

export interface FootballRunResult {
  yards: number;
  end: 'tackled' | 'tired' | 'td';
  score: number;
  tdBonusTry: boolean;
  state: FootballState;
}

export async function footballRun(challengeId: string, inputs: BreakawayInput[]): Promise<FootballRunResult> {
  const d = await rpc('football_run', { p_challenge: challengeId, p_inputs: inputs });
  return {
    yards: num(d?.yards),
    end: d?.end === 'td' ? 'td' : d?.end === 'tired' ? 'tired' : 'tackled',
    score: num(d?.score),
    tdBonusTry: !!d?.td_bonus_try,
    state: toFootballState(d?.state),
  };
}

export interface FootballBoardRow {
  userId: string;
  name: string;
  initials: string;
  iconId: string | null;
  frameId: string | null;
  backgroundId: string | null;
  pos: number;
  tied: boolean;
  total: number;
  today: number;
  bestRun: number | null;
  isMe: boolean;
}

export interface FootballBoard {
  rows: FootballBoardRow[];
  me: FootballBoardRow | null;
  players: number;
}

function toRow(r: any): FootballBoardRow {
  return {
    userId: String(r.user_id ?? r.userId ?? ''),
    name: String(r.name ?? ''),
    initials: String(r.initials ?? ''),
    iconId: r.icon_id ?? r.iconId ?? null,
    frameId: r.frame_id ?? r.frameId ?? null,
    backgroundId: r.background_id ?? r.backgroundId ?? null,
    pos: num(r.pos),
    tied: !!r.tied,
    total: num(r.total),
    today: num(r.today),
    bestRun: numOrNull(r.best_run ?? r.bestRun),
    isMe: !!(r.is_me ?? r.isMe),
  };
}

export async function getFootballBoard(challengeId: string, tab: 'top' | 'friends' | 'club' = 'top'): Promise<FootballBoard> {
  const d = await rpc('football_board', { p_challenge: challengeId, p_tab: tab });
  return { rows: (d?.rows ?? []).map(toRow), me: d?.me ? { ...toRow(d.me), isMe: true } : null, players: num(d?.played ?? d?.field ?? d?.players) };
}

export const DEFAULT_FOOTBALL_PRIZES: FootballPrizes = { places: [500, 300, 200], top10: 100, longestRun: 150 };

// Admins: the prizes and which events this game uses (the mix and match).
export async function setupGlobalFootball(challengeId: string, prizes: FootballPrizes | null, events: FootballEvent[] | null): Promise<void> {
  await rpc('football_setup_global', {
    p_challenge: challengeId,
    p_prizes: prizes ? { places: prizes.places, top10: prizes.top10, longest_run: prizes.longestRun } : null,
    p_events: events,
  });
}

export interface FootballOverview {
  gamesLive: number;
  players: number;
  players7d: number;
  tries7d: Record<KickEvent, number>;
  // How this week's punts were spun (0300).
  puntSpin7d: { back: number; none: number; top: number };
  runs7d: number;
  tds7d: number;
  avgDayScore7d: number | null;
  bestRun7d: number | null;
  // 0482: how the tries were played, and the sponsor's part.
  via7d: { swipe: number; meter: number; older: number; swipers: number; perfect: number; good: number; early: number; late: number;
           avgSwipe: number | null; avgMeter: number | null } | null;
  sponsor7d: { gold: number; box: number; visits: number; visitTriesUsed: number } | null;
  config: { visitTries: number; goldMult: number; boxMult: number } | null;
}

export async function getFootballOverview(): Promise<FootballOverview | null> {
  const { data, error } = await requireClient().rpc('admin_football_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    gamesLive: num(d.games_live),
    players: num(d.players),
    players7d: num(d.players_7d),
    tries7d: { punt: num(d.tries_7d?.punt), pass: num(d.tries_7d?.pass), kick: num(d.tries_7d?.kick) },
    puntSpin7d: { back: num(d.punt_spin_7d?.back), none: num(d.punt_spin_7d?.none), top: num(d.punt_spin_7d?.top) },
    runs7d: num(d.runs_7d),
    tds7d: num(d.tds_7d),
    avgDayScore7d: numOrNull(d.avg_day_score_7d),
    bestRun7d: numOrNull(d.best_run_7d),
    via7d: d.via_7d ? {
      swipe: num(d.via_7d.swipe), meter: num(d.via_7d.meter), older: num(d.via_7d.older), swipers: num(d.via_7d.swipers),
      perfect: num(d.via_7d.perfect), good: num(d.via_7d.good), early: num(d.via_7d.early), late: num(d.via_7d.late),
      avgSwipe: numOrNull(d.via_7d.avg_swipe), avgMeter: numOrNull(d.via_7d.avg_meter),
    } : null,
    sponsor7d: d.sponsor_7d ? { gold: num(d.sponsor_7d.gold), box: num(d.sponsor_7d.box), visits: num(d.sponsor_7d.visits),
                                visitTriesUsed: num(d.sponsor_7d.visit_tries_used) } : null,
    config: d.config ? { visitTries: num(d.config.visit_tries), goldMult: num(d.config.gold_mult), boxMult: num(d.config.box_mult) } : null,
  };
}

export async function setFootballConfig(c: { visitTries?: number; goldMult?: number; boxMult?: number }): Promise<void> {
  const { error } = await requireClient().rpc('admin_set_football_config', {
    p: { visit_tries: c.visitTries, gold_mult: c.goldMult, box_mult: c.boxMult },
  });
  if (error) throw new Error(error.message);
}

// ── The sponsor (0482) ──

export interface FootballSponsor {
  campaign: string;
  name: string;
  color: string;
  sign: string;
  link: string;
  label: string;
  message: string | null;
  placements: string[];
  tries: { offer: boolean; n: number; claimed: boolean };
  gold: { ready: boolean; mult: number };
  box: { on: boolean; mult: number };
}

export async function getFootballSponsor(challengeId: string): Promise<FootballSponsor | null> {
  const { data, error } = await requireClient().rpc('football_sponsor', { p_challenge: challengeId });
  if (error || !data) return null; // no sponsor, or a server before 0482
  const d = data as any;
  return {
    campaign: String(d.campaign),
    name: String(d.name ?? ''),
    color: String(d.color ?? '#e5484d'),
    sign: String(d.sign ?? d.name ?? ''),
    link: String(d.link ?? ''),
    label: String(d.link_label ?? 'Visit'),
    message: d.message ?? null,
    placements: Array.isArray(d.placements) ? d.placements.map(String) : [],
    tries: { offer: !!d.tries?.offer, n: num(d.tries?.n), claimed: !!d.tries?.claimed },
    gold: { ready: !!d.gold?.ready, mult: num(d.gold?.mult) || 2 },
    box: { on: !!d.box?.on, mult: num(d.box?.mult) || 2 },
  };
}

// Back from the sponsor's page: today's extra tries (0 if given already).
export async function footballSponsorVisit(challengeId: string): Promise<number> {
  return num(await rpc('football_sponsor_visit', { p_challenge: challengeId }));
}

export function footballSummary(o: FootballOverview): string {
  const tries = o.tries7d.punt + o.tries7d.pass + o.tries7d.kick;
  return `${o.players7d} played this week · ${tries} tries · ${o.runs7d} runs · ${o.tds7d} TDs`;
}

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// One line for a try's result: "48 yds · inside the 10", "Complete, 25 yds", "Good from 40".
export function tryLine(t: { event: KickEvent; choice: number; score: number; result: Record<string, any> }): string {
  const r = t.result ?? {};
  if (t.event === 'punt') {
    const d = num(r.distance);
    const sp = num(r.spin);
    const spun = sp > 0 ? ' · topspin' : sp < 0 ? ' · backspin' : '';
    const roll = r.roll != null && r.outcome !== 'touchback' && r.outcome !== 'rolled_in' && num(r.roll) !== 0 ? ` (${num(r.roll) > 0 ? '+' : ''}${num(r.roll)} roll)` : '';
    const base =
      r.outcome === 'touchback'
        ? `${d} yds · touchback`
        : r.outcome === 'rolled_in'
          ? `${d} yds · rolled into the end zone`
          : r.outcome === 'inside10'
            ? `${d} yds${roll} · inside the 10`
            : r.outcome === 'shank'
              ? `${d} yds${roll} · shanked`
              : `${d} yds${roll}`;
    return base + spun;
  }
  if (t.event === 'pass') {
    if (r.complete) return `Complete, ${t.choice} yds`;
    return r.outcome === 'overthrown' ? 'Overthrown' : r.outcome === 'short' ? 'Short' : 'Wide';
  }
  if (r.made) return r.outcome === 'middle' ? `Good from ${t.choice}, down the middle` : `Good from ${t.choice}`;
  return r.outcome === 'short' ? `Short from ${t.choice}` : r.outcome === 'wide_left' ? `Wide left from ${t.choice}` : `Wide right from ${t.choice}`;
}
