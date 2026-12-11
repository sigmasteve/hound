import { WEB } from '../web/webReadOnly';
import { supabase } from '../lib/supabase';
import type { MaxMode } from './breathless';

// Breathless minutes on the server (0315_breathless.sql): your settings, and
// the days the phone counted.

export interface BreathlessPrefs {
  enabled: boolean;
  goal: number;
  maxMode: MaxMode;
  age: number | null;
  maxBpm: number | null;
}

export interface BreathlessDay {
  day: string;
  minutes: number;
  zoneBpm: number | null;
  stretches: { start: string; min: number }[];
}

export interface MyBreathless {
  prefs: BreathlessPrefs | null;
  days: BreathlessDay[];
}

function toMine(d: any): MyBreathless {
  const p = d?.prefs;
  return {
    prefs: p
      ? {
          enabled: !!p.enabled,
          goal: Number(p.goal ?? 10),
          maxMode: p.max_mode === 'age' ? 'age' : 'watch',
          age: p.age == null ? null : Number(p.age),
          maxBpm: p.max_bpm == null ? null : Number(p.max_bpm),
        }
      : null,
    days: (d?.days ?? []).map((x: any) => ({
      day: String(x.day),
      minutes: Number(x.minutes ?? 0),
      zoneBpm: x.zone_bpm == null ? null : Number(x.zone_bpm),
      stretches: Array.isArray(x.stretches) ? x.stretches.map((s: any) => ({ start: String(s.start ?? '00:00'), min: Number(s.min ?? 0) })) : [],
    })),
  };
}

export async function getMyBreathless(today: string): Promise<MyBreathless | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_breathless', { p_today: today });
  if (error) return null;
  return toMine(data);
}

// Your days in a range, for the history (0316: 120 days at most).
export async function getBreathlessDays(from: string, to: string): Promise<BreathlessDay[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_breathless_days', { p_from: from, p_to: to });
  if (error) return null;
  return toMine({ days: data }).days;
}

export async function setBreathless(enabled: boolean | null, opts: { goal?: number; maxMode?: MaxMode; age?: number } = {}): Promise<MyBreathless> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('set_breathless', {
    p_enabled: enabled,
    p_goal: opts.goal ?? null,
    p_max_mode: opts.maxMode ?? null,
    p_age: opts.age ?? null,
  });
  if (error) throw new Error(error.message);
  return toMine(data);
}

export async function recordBreathless(days: { day: string; minutes: number; zone: number | null; max: number | null; stretches: { start: string; min: number }[] }[]): Promise<void> {
  if (!supabase || days.length === 0 || WEB) return;
  await supabase.rpc('record_breathless', { p_days: days });
}

export interface BreathlessOverview {
  on: number;
  off: number;
  everOn: number;
  byAge: number;
  withData7d: number;
  anyMinutes7d: number;
  days7d: number;
  daysAtGoal7d: number;
  peopleAtGoal7d: number;
  avgMinutes7d: number | null;
  medianZone7d: number | null;
}

export async function getBreathlessOverview(): Promise<BreathlessOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_breathless_overview');
  if (error || !data) return null;
  const d = data as any;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    on: n(d.on),
    off: n(d.off),
    everOn: n(d.ever_on),
    byAge: n(d.by_age),
    withData7d: n(d.with_data_7d),
    anyMinutes7d: n(d.any_minutes_7d),
    days7d: n(d.days_7d),
    daysAtGoal7d: n(d.days_at_goal_7d),
    peopleAtGoal7d: n(d.people_at_goal_7d),
    avgMinutes7d: d.avg_minutes_7d == null ? null : Number(d.avg_minutes_7d),
    medianZone7d: d.median_zone_7d == null ? null : Math.round(Number(d.median_zone_7d)),
  };
}

export function breathlessSummary(o: BreathlessOverview): string {
  return `${o.on} counting · ${o.peopleAtGoal7d} hit their goal this week`;
}
