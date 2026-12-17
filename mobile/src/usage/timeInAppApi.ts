import { supabase } from '../lib/supabase';

// Admin's reads of Time in Hound (0310_time_in_app.sql).

const num = (v: unknown) => Number(v ?? 0);

export interface AreaTime {
  area: string;
  secs: number;
}

export interface TimeInAppOverview {
  daily: { day: string; people: number; avgSecs: number }[];
  people7d: number;
  avgDaySecs7d: number;
  visitsPerDay7d: number;
  medianVisitSecs7d: number;
  avgVisitSecs7d: number;
  areas7d: AreaTime[];
  top7d: { id: string; name: string; secs: number; days: number }[];
  newAvgDaySecs7d: number;
  restAvgDaySecs7d: number;
  peopleEver: number;
}

export async function getTimeInAppOverview(): Promise<TimeInAppOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_time_in_app_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    daily: ((d.daily ?? []) as any[]).map((x) => ({ day: String(x.day), people: num(x.people), avgSecs: num(x.avg_secs) })),
    people7d: num(d.people_7d),
    avgDaySecs7d: num(d.avg_day_secs_7d),
    visitsPerDay7d: num(d.visits_per_day_7d),
    medianVisitSecs7d: num(d.median_visit_secs_7d),
    avgVisitSecs7d: num(d.avg_visit_secs_7d),
    areas7d: ((d.areas_7d ?? []) as any[]).map((a) => ({ area: String(a.area), secs: num(a.secs) })),
    top7d: ((d.top_7d ?? []) as any[]).map((t) => ({ id: String(t.id), name: String(t.name ?? ''), secs: num(t.secs), days: num(t.days) })),
    newAvgDaySecs7d: num(d.new_avg_day_secs_7d),
    restAvgDaySecs7d: num(d.rest_avg_day_secs_7d),
    peopleEver: num(d.people_ever),
  };
}

export interface PersonTime {
  days: { day: string; secs: number; visits: number }[];
  areas: AreaTime[];
}

export async function getPersonTimeInApp(userId: string): Promise<PersonTime | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_time_in_app_person', { p_user: userId });
  if (error || !data) return null;
  const d = data as any;
  return {
    days: ((d.days ?? []) as any[]).map((x) => ({ day: String(x.day), secs: num(x.secs), visits: num(x.visits) })),
    areas: ((d.areas ?? []) as any[]).map((a) => ({ area: String(a.area), secs: num(a.secs) })),
  };
}

// "6.4 min", "1:40", "2 h 5 m": how long, as people say it.
export function minutesText(secs: number): string {
  if (secs >= 3600) return `${Math.floor(secs / 3600)} h ${Math.round((secs % 3600) / 60)} m`;
  return `${Math.round((secs / 60) * 10) / 10} min`;
}

export function clockText(secs: number): string {
  const s = Math.round(secs);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// A screen's route name as words: "ChallengeDetail" → "Challenge detail".
export function areaLabel(area: string): string {
  const words = area.replace(/([a-z])([A-Z])/g, '$1 $2').split(' ');
  return words.map((w, i) => (i === 0 ? w : w.toLowerCase())).join(' ');
}

// The five tabs since Dec 2026 (Move's and Together's sides apart:
// tabArea in tabs/mainTabs.ts) and the five before them, so older visits
// still read as tabs.
const TABS = new Set(['Today', 'Move', 'Fast', 'Games', 'Hound', 'Challenges', 'Clubs', 'Friends', 'You']);
export const isTab = (area: string) => TABS.has(area) || area.startsWith('Together');

export function timeInAppSummary(o: TimeInAppOverview): string {
  if (o.people7d === 0) return 'No visits recorded yet';
  return `Avg ${minutesText(o.avgDaySecs7d)} a day · median visit ${clockText(o.medianVisitSecs7d)} · ${o.people7d} people this week`;
}
