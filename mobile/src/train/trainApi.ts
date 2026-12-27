import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import type { BuiltPlan, PlanInput, RaceDistance, RunLevel, RunStyle, Step, WorkoutKind } from './plan';

// Training for a race on the server (0404_race_plans.sql).

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Hound isn’t connected.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}

export interface RacePlan {
  id: string;
  distance: RaceDistance;
  race_mi: number;
  race_name: string | null;
  race_date: string | null;
  start_date: string;
  weeks: number;
  run_days: number[];
  long_day: number;
  style: RunStyle;
  level: RunLevel;
  base_from: 'health' | 'manual';
  easy_pace_s: number | null;
  goal_pace_s: number | null;
  rest_hr: number | null;
  max_hr: number | null;
  status: 'active' | 'paused' | 'done' | 'abandoned';
  finished_at: string | null;
  finish_s: number | null;
  finish_mi: number | null;
  bones: number;
  club_id: string | null;
}

export interface PlanDay {
  id: number;
  day: string;
  week: number;
  kind: WorkoutKind;
  title: string;
  miles: number;
  steps: Step[];
  target: { pace_s?: number; hr_max?: number };
  moved_from: string | null;
  missed: boolean;
  done: boolean;
  done_on: string | null;
  done_source: string | null;
  done_mi: number | null;
  done_s: number | null;
  // The synced runs on the day (0442): one or several, their miles added up
  // in done_mi. Empty for a day typed in, a strength day, or a server before 0442.
  runs: DayRun[];
}

export interface DayRun {
  sourceId: string;
  miles: number;
  seconds: number;
  day: string;
  name: string;
  app: string | null;
  occurredAt: string | null;
}

export interface RaceState {
  enabled: boolean;
  plan: RacePlan | null;
  today?: string;
  workouts?: PlanDay[];
  weeks_paid?: number[];
  week_bones?: number;
  finish_bones?: number;
  // This week's Monday check-in (0410): one kept, or { due: true } to ask.
  checkin?: { due?: boolean; id?: number; week?: number; tone?: string; result?: any; acted?: string | null } | null;
}

function clean(d: any): RaceState {
  if (!d || d.enabled === false) return { enabled: false, plan: null };
  if (!d.plan) return { enabled: true, plan: null };
  const p = d.plan;
  return {
    enabled: true,
    plan: { ...p, race_mi: Number(p.race_mi), finish_mi: p.finish_mi == null ? null : Number(p.finish_mi) },
    today: d.today,
    workouts: (d.workouts ?? []).map((w: any) => ({
      ...w,
      miles: Number(w.miles) || 0,
      done_mi: w.done_mi == null ? null : Number(w.done_mi),
      runs: (Array.isArray(w.runs) ? w.runs : []).map((r: any) => ({
        sourceId: String(r.source_id),
        miles: Number(r.miles) || 0,
        seconds: Number(r.s) || 0,
        day: String(r.day),
        name: String(r.name ?? 'Workout'),
        app: r.app ?? null,
        occurredAt: r.occurred_at ?? null,
      })),
      steps: Array.isArray(w.steps) ? w.steps : [],
      target: w.target ?? {},
    })),
    weeks_paid: d.weeks_paid ?? [],
    week_bones: d.week_bones ?? 50,
    finish_bones: d.finish_bones ?? 500,
    checkin: d.checkin ?? null,
  };
}

let cache: RaceState | null = null;
const listeners = new Set<(s: RaceState) => void>();
const publish = (s: RaceState) => {
  cache = s;
  listeners.forEach((f) => f(s));
  return s;
};
export const cachedRaceState = () => cache;
export function onRaceState(f: (s: RaceState) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export async function getRaceState(): Promise<RaceState> {
  return publish(clean(await rpc('race_plan_state')));
}

export interface RunHistory {
  runs: number;
  perWeek: number;
  longestMi: number | null;
  paceS: number | null;
  weekMi: number;
}
export async function getRunHistory(): Promise<RunHistory> {
  const d = await rpc<any>('race_plan_history');
  return {
    runs: Number(d?.runs ?? 0),
    perWeek: Number(d?.per_week ?? 0),
    longestMi: d?.longest_mi == null ? null : Number(d.longest_mi),
    paceS: d?.pace_s == null ? null : Number(d.pace_s),
    weekMi: Number(d?.week_mi ?? 0),
  };
}

export async function createPlan(inp: PlanInput, built: BuiltPlan, extra: { baseFrom: 'health' | 'manual'; baseRuns?: number | null; clubId?: string | null }): Promise<RaceState> {
  const plan = {
    distance: inp.distance,
    race_mi: Math.round(built.raceMi * 100) / 100,
    race_name: inp.raceName?.trim() || null,
    race_date: inp.raceDate ? built.raceDate : null,
    start_date: built.startDate,
    weeks: built.weeks,
    run_days: inp.runDays,
    long_day: inp.longDay,
    style: inp.style,
    level: inp.level,
    base_from: extra.baseFrom,
    base_runs: extra.baseRuns ?? null,
    base_long_mi: inp.baseLongMi ?? null,
    easy_pace_s: built.easyPaceS,
    goal_pace_s: built.goalPaceS,
    rest_hr: inp.restHr ?? null,
    max_hr: inp.maxHr ?? null,
    club_id: extra.clubId ?? null,
  };
  return publish(clean(await rpc('race_plan_create', { p_plan: plan, p_workouts: built.workouts })));
}

export const pausePlan = async (on: boolean) => publish(clean(await rpc('race_plan_pause', { p_on: on })));
export const endPlan = async () => publish(clean(await rpc('race_plan_end')));
export const markDay = async (id: number, done: boolean, miles?: number, minutes?: number) =>
  publish(clean(await rpc('race_plan_mark', { p_id: id, p_done: done, p_miles: miles ?? null, p_minutes: minutes ?? null })));
export interface LinkableRun {
  sourceId: string;
  name: string;
  app: string | null;
  occurredAt: string;
  day: string;
  miles: number;
  minutes: number;
}
export async function getLinkable(id: number): Promise<LinkableRun[]> {
  const d = await rpc<any[]>('race_plan_linkable', { p_id: id });
  return (d ?? []).map((x) => ({
    sourceId: String(x.source_id),
    name: String(x.name ?? 'Workout'),
    app: x.app ?? null,
    occurredAt: String(x.occurred_at),
    day: String(x.day),
    miles: Number(x.miles) || 0,
    minutes: Number(x.minutes) || 0,
  }));
}
export const linkWorkout = async (id: number, sourceId: string) => publish(clean(await rpc('race_plan_link', { p_id: id, p_source: sourceId })));
// Several runs onto one day, or more onto a day that's done (0442).
export const linkWorkouts = async (id: number, sourceIds: string[]) =>
  publish(clean(await rpc('race_plan_link_runs', { p_id: id, p_sources: sourceIds })));
export const unlinkWorkout = async (id: number, sourceId: string) =>
  publish(clean(await rpc('race_plan_unlink', { p_id: id, p_source: sourceId })));
export const moveDay = async (id: number, day: string) => publish(clean(await rpc('race_plan_move', { p_id: id, p_day: day })));
export const easeWeekOnServer = async (checkId: number, workouts: unknown[]) =>
  publish(clean(await rpc('race_plan_ease_week', { p_check: checkId, p_workouts: workouts })));
export const setPlanClub = async (clubId: string | null) => publish(clean(await rpc('race_plan_set_club', { p_club: clubId })));

export type RaceNote = 'open' | 'start_hound' | 'watch' | 'coach_step' | 'health_read' | 'manual_base' | 'detail';
export function noteRacePlan(action: RaceNote): void {
  rpc('note_race_plan', { p_action: action }).catch(() => {});
}

// ── A club's race group ──
export type RaceGroup = '5k' | '10k' | 'half' | 'marathon' | 'any';
export interface GroupPerson {
  user_id: string;
  name: string;
  initials: string;
  distance: RaceDistance;
  race_mi: number;
  race_name: string | null;
  race_date: string | null;
  weeks: number;
  week: number;
  status: RacePlan['status'];
  finish_s: number | null;
  week_mi: number;
  week_done_mi: number;
  done: number;
  last_run_on: string | null;
  longest_mi: number | null;
  is_me: boolean;
}
export interface ClubRaceGroup {
  race_group: RaceGroup | null;
  mine: string | null;
  mine_here: boolean;
  people: GroupPerson[];
}
export async function getClubRaceGroup(clubId: string): Promise<ClubRaceGroup | null> {
  const d = await rpc<any>('club_race_group', { p_club: clubId });
  if (!d) return null;
  return {
    race_group: d.race_group ?? null,
    mine: d.mine ?? null,
    mine_here: !!d.mine_here,
    people: (d.people ?? []).map((p: any) => ({
      ...p,
      race_mi: Number(p.race_mi),
      week_mi: Number(p.week_mi) || 0,
      week_done_mi: Number(p.week_done_mi) || 0,
      longest_mi: p.longest_mi == null ? null : Number(p.longest_mi),
    })),
  };
}
export async function setClubRaceGroup(clubId: string, group: RaceGroup | null): Promise<void> {
  await rpc('set_club_race_group', { p_club: clubId, p_group: group });
}

// ── The workout Record is coaching (kept on the phone while it records) ──
const COACH_KEY = 'hound.train.coach';
export interface CoachWorkout {
  id: number;
  title: string;
  kind: WorkoutKind;
  steps: Step[];
  target: { pace_s?: number; hr_max?: number };
  setAt: number;
}
export async function setCoachWorkout(w: PlanDay | null): Promise<void> {
  try {
    if (!w) await AsyncStorage.removeItem(COACH_KEY);
    else await AsyncStorage.setItem(COACH_KEY, JSON.stringify({ id: w.id, title: w.title, kind: w.kind, steps: w.steps, target: w.target, setAt: Date.now() } satisfies CoachWorkout));
  } catch {
    // Only the coach is lost.
  }
}
export async function getCoachWorkout(): Promise<CoachWorkout | null> {
  try {
    const v = await AsyncStorage.getItem(COACH_KEY);
    if (!v) return null;
    const w = JSON.parse(v) as CoachWorkout;
    // A workout set more than 12 hours ago is stale.
    return Date.now() - w.setAt < 12 * 3600 * 1000 ? w : null;
  } catch {
    return null;
  }
}

// ── Admin ──
export interface RaceAdmin {
  config: { enabled: boolean; week_bones: number; finish_bones: number };
  people: number;
  plans: number;
  live: number;
  paused: number;
  finished: number;
  ended: number;
  from_health: number;
  by_distance: Record<string, number>;
  by_style: Record<string, number>;
  workouts_done: number;
  workouts_missed: number;
  moved: number;
  done_by: Record<string, number>;
  weeks_paid: number;
  bones: number;
  groups: number;
  in_groups: number;
  notes: Record<string, { people: number; times: number }>;
  recent: { name: string; distance: string; race_name: string | null; race_date: string | null; weeks: number; status: string; created_at: string; done: number; total: number; finish_s: number | null }[];
}
export const getRaceAdmin = () => rpc<RaceAdmin>('admin_race_plans_overview');
export const setRaceConfig = (enabled: boolean | null, weekBones: number | null, finishBones: number | null) =>
  rpc<RaceAdmin>('admin_set_race_config', { p_enabled: enabled, p_week_bones: weekBones, p_finish_bones: finishBones });
