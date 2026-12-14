import { supabase } from '../lib/supabase';
import {
  MIN_WEEKS,
  RACE_NAME,
  addDays,
  dayDiff,
  finishClock,
  mondayOf,
  phaseOf,
  weekday,
  type BuiltPlan,
  type PlanInput,
  type RaceDistance,
  type RunLevel,
  type RunStyle,
} from './plan';

// Your hound checks your race plan (0410, supabase/functions/race-check;
// AiPlan1-4 on claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). The phone sends
// the plan's numbers in the person's unit (never a name) and the fixes it can
// make; a fix is a change to the setup, so the plan is rebuilt with the same
// rules. Nothing waits on it: a check that fails or takes too long shows
// nothing.

export type CheckLevel = 'red' | 'amber' | 'green';
export type FixId = 'more_weeks' | 'shorter_race' | 'run_walk' | 'fewer_days' | 'gentler' | 'start_lower';
export interface CheckItem {
  level: CheckLevel;
  code: string;
  title: string;
  why: string;
  fixes: FixId[];
}
export interface PlanCheck {
  id: number | null;
  verdict: 'good' | 'flags';
  items: CheckItem[];
}
export interface Checkin {
  id: number;
  week: number;
  tone: 'light' | 'strong';
  result: { title: string; why: string; ease: boolean };
  acted: string | null;
}

// What a fix changes on the setup screen.
export interface SetupPatch {
  distance?: RaceDistance;
  raceDate?: string;
  weeks?: number;
  style?: RunStyle;
  runDays?: number[];
  level?: RunLevel;
  manual?: { runs: number; long: number; pace: number | null };
}
export interface Fix {
  id: FixId;
  label: string;
  patch: SetupPatch;
}

export const SUGGESTED_WEEKS: Record<RaceDistance, number> = { '5k': 8, '10k': 10, half: 12, marathon: 18, custom: 10 };
const SHORTER: Partial<Record<RaceDistance, RaceDistance>> = { marathon: 'half', half: '10k', '10k': '5k' };
const SHORT_NAME: Record<RaceDistance, string> = { '5k': '5K', '10k': '10K', half: 'Half', marathon: 'Marathon', custom: 'Your own' };
const NO_RACE_WEEKS = [6, 8, 12, 16, 20];
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const half = (x: number) => Math.max(0.5, Math.round(x * 2) / 2);

// The fixes that would change this plan, with their words.
export function fixMenu(
  inp: PlanInput,
  built: BuiltPlan,
  now: { runsAWeek: number; longest: number | null; pace: number | null },
  unitLabel: (mi: number) => string,
): Fix[] {
  const out: Fix[] = [];
  const want = SUGGESTED_WEEKS[inp.distance];
  if (built.weeks < want) {
    if (inp.raceDate) {
      out.push({ id: 'more_weeks', label: `Make it ${want} weeks`, patch: { raceDate: addDays(mondayOf(inp.today), (want - 1) * 7 + weekday(inp.raceDate)) } });
    } else {
      const w = NO_RACE_WEEKS.find((x) => x >= want) ?? 20;
      out.push({ id: 'more_weeks', label: `Make it ${w} weeks`, patch: { weeks: w } });
    }
  }
  const shorter = SHORTER[inp.distance];
  if (shorter) out.push({ id: 'shorter_race', label: `Pick a ${SHORT_NAME[shorter]} instead`, patch: { distance: shorter } });
  if (inp.style === 'run') out.push({ id: 'run_walk', label: 'Run / walk it', patch: { style: 'runwalk' } });
  if (inp.runDays.length >= 4) {
    const others = inp.runDays.filter((d) => d !== inp.longDay);
    // Drop the day nearest the long run (before it first).
    const drop = [...others].sort((a, b) => ((inp.longDay - a + 7) % 7) - ((inp.longDay - b + 7) % 7))[0];
    out.push({ id: 'fewer_days', label: `${inp.runDays.length - 1} runs a week`, patch: { runDays: inp.runDays.filter((d) => d !== drop) } });
  }
  if (inp.level !== 'starting') out.push({ id: 'gentler', label: 'Start gentler', patch: { level: inp.level === 'raced' ? 'some' : 'starting' } });
  if (built.startLongMi >= 3) {
    const lower = half(built.startLongMi * 0.7);
    out.push({
      id: 'start_lower',
      label: `Start at ${unitLabel(lower)}`,
      patch: { manual: { runs: Math.max(1, Math.min(5, Math.round(now.runsAWeek || 2))), long: lower, pace: now.pace } },
    });
  }
  return out;
}

// The plan's numbers for the check, in the person's unit.
export function checkFacts(
  inp: PlanInput,
  built: BuiltPlan,
  now: { source: 'health' | 'typed'; runsAWeek: number; longest: number | null; pace: number | null; weekMi: number | null },
): Record<string, unknown> {
  const k = inp.unit === 'km' ? 1.609344 : 1;
  const d = (mi: number | null | undefined) => (mi == null ? null : Math.round(mi * k * 10) / 10);
  const pace = (s: number | null | undefined) => {
    if (!s) return null;
    const x = Math.round(s / k);
    return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
  };
  const weeks = Array.from({ length: built.weeks }, (_, i) => {
    const w = i + 1;
    const days = built.workouts.filter((x) => Math.floor(dayDiff(x.day, built.startDate) / 7) + 1 === w);
    const runs = days.filter((x) => x.kind !== 'strength');
    return {
      week: w,
      phase: phaseOf(built.phases, w),
      long: d(Math.max(0, ...runs.filter((x) => x.kind === 'long' || x.kind === 'race').map((x) => x.miles))),
      total: d(runs.reduce((a, x) => a + x.miles, 0)),
      runs: runs.length,
      hard: runs.find((x) => x.kind === 'intervals' || x.kind === 'tempo')?.kind ?? null,
    };
  });
  return {
    unit: inp.unit,
    race: inp.distance === 'custom' ? 'custom distance' : RACE_NAME[inp.distance],
    race_distance: d(built.raceMi),
    has_race_day: !!inp.raceDate,
    weeks_until_race: built.weeks,
    usual_minimum_weeks: MIN_WEEKS[inp.distance],
    style: inp.style === 'runwalk' ? 'run/walk' : inp.style === 'walk' ? 'walk it' : 'run',
    level: inp.level === 'starting' ? 'just starting' : inp.level === 'raced' ? 'raced before' : 'some running',
    runs_a_week: inp.runDays.length,
    run_days: inp.runDays.map((x) => DAY[x]),
    long_run_day: DAY[inp.longDay],
    now: {
      from: now.source === 'health' ? 'Apple Health / Health Connect, last 4 weeks' : 'typed in by them',
      runs_a_week: now.runsAWeek,
      longest_lately: d(now.longest),
      distance_a_week: d(now.weekMi),
      easy_pace: pace(now.pace),
    },
    plan: {
      easy_pace: pace(built.easyPaceS),
      goal_pace: pace(built.goalPaceS),
      finish_time: finishClock(built.finishS),
      first_long_run: d(built.startLongMi),
      peak_long_run: d(built.peakLongMi),
      easy_heart_rate_cap: built.hrMax,
      weeks,
    },
  };
}

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

// The check on Start my plan. Null when it's off, fails or takes over 10 s.
export async function checkPlan(facts: Record<string, unknown>, fixes: Fix[]): Promise<PlanCheck | null> {
  if (!supabase) return null;
  const client = supabase;
  try {
    const res = await withTimeout(
      client.functions.invoke('race-check', { body: { action: 'start', facts, fixes: fixes.map((f) => ({ id: f.id, label: f.label })) } }),
      10000,
    );
    const d: any = res?.data;
    if (!d?.ok || !Array.isArray(d.items)) return null;
    return { id: typeof d.id === 'number' ? d.id : d.id ? Number(d.id) : null, verdict: d.verdict === 'flags' ? 'flags' : 'good', items: d.items };
  } catch {
    return null;
  }
}

// This week's Monday check-in, asked once (the server keeps it).
export async function askCheckin(): Promise<Checkin | null> {
  if (!supabase) return null;
  const client = supabase;
  try {
    const res = await withTimeout(client.functions.invoke('race-check', { body: { action: 'weekly' } }), 12000);
    const d: any = res?.data;
    if (!d?.ok || !d.show) return null;
    return { id: Number(d.id), week: d.week, tone: d.tone, result: d.result, acted: null };
  } catch {
    return null;
  }
}

export function noteRaceCheck(id: number | null, what: string): void {
  if (!supabase || id == null) return;
  supabase.rpc('note_race_check', { p_id: id, p_what: what }).then(
    () => {},
    () => {},
  );
}

// A check-in from race_plan_state's 'checkin', when there's one to show.
export function checkinOf(c: any): Checkin | null {
  if (!c || c.id == null || !c.result || (c.tone !== 'light' && c.tone !== 'strong')) return null;
  return { id: Number(c.id), week: c.week, tone: c.tone, result: c.result, acted: c.acted ?? null };
}

// Admin → Overview → Fitness → AI plan check (admin_race_check_overview).
export interface RaceCheckAdmin {
  config: { start_on: boolean; weekly_on: boolean; model: string; per_day: number };
  models: string[];
  checked: number;
  people: number;
  answered: number;
  flagged: number;
  red: number;
  fixes: number;
  started: number;
  started_red: number;
  failed: number;
  avg_ms: number | null;
  checkins: number;
  light: number;
  strong: number;
  eased: number;
  kept: number;
  cost_usd: number;
  by_code: { code: string; level: string; n: number; fixed: number }[];
  recent: { kind: string; tone: string; model: string; ms: number; flags: { code: string; level: string }[]; fixed: string[]; acted: string | null; at: string }[];
}
export async function getRaceCheckAdmin(): Promise<RaceCheckAdmin> {
  if (!supabase) throw new Error('Hound isn’t connected.');
  const { data, error } = await supabase.rpc('admin_race_check_overview');
  if (error) throw new Error(error.message);
  return data as RaceCheckAdmin;
}
export async function setRaceCheck(p: { start?: boolean; weekly?: boolean; model?: string; perDay?: number }): Promise<RaceCheckAdmin> {
  if (!supabase) throw new Error('Hound isn’t connected.');
  const { data, error } = await supabase.rpc('admin_set_race_check', {
    p_start: p.start ?? null,
    p_weekly: p.weekly ?? null,
    p_model: p.model ?? null,
    p_per_day: p.perDay ?? null,
  });
  if (error) throw new Error(error.message);
  return data as RaceCheckAdmin;
}
