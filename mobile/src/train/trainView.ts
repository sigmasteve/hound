import { RACE_NAME, addDays, dayDiff, type Phase, type WorkoutKind } from './plan';
import type { PlanDay, RacePlan, RaceState } from './trainApi';

// What the plan screen and Today's card work out from the server's plan.

export const raceTitle = (p: RacePlan) => p.race_name || RACE_NAME[p.distance];

export function weekOf(p: RacePlan, day: string): number {
  return Math.max(1, Math.min(p.weeks, Math.floor(dayDiff(day, p.start_date) / 7) + 1));
}

// Phases from the plan's own weeks, the builder's split (base a third of the
// build, the last two build weeks the peak, the taper after).
export function phasesOf(p: RacePlan): Phase[] {
  const taper = Math.min(p.distance === 'half' ? 2 : p.distance === 'marathon' ? 3 : p.distance === 'custom' ? (p.race_mi < 10 ? 1 : p.race_mi < 20 ? 2 : 3) : 1, Math.max(0, p.weeks - 1));
  const build = Math.max(1, p.weeks - taper);
  const out: Phase[] = [];
  if (build >= 3) {
    const baseEnd = Math.max(1, Math.round(build / 3));
    const peakFrom = Math.max(baseEnd + 1, build - 1);
    out.push({ name: 'Base', from: 1, to: baseEnd });
    if (peakFrom - 1 >= baseEnd + 1) out.push({ name: 'Build', from: baseEnd + 1, to: peakFrom - 1 });
    out.push({ name: 'Peak', from: peakFrom, to: build });
  } else out.push({ name: 'Build', from: 1, to: build });
  if (taper > 0) out.push({ name: 'Taper', from: build + 1, to: p.weeks });
  return out;
}

export const isRun = (k: WorkoutKind) => k !== 'strength';

export interface TodayTraining {
  plan: RacePlan;
  week: number;
  daysToRace: number | null;
  today: PlanDay | null;
  next: PlanDay | null;
  weekDone: number;
  weekMi: number;
  weekDoneMi: number;
}

export function todayTraining(s: RaceState | null): TodayTraining | null {
  if (!s?.plan || !s.workouts || !s.today) return null;
  const p = s.plan;
  const t = s.today;
  const week = weekOf(p, t);
  const ws = s.workouts;
  const raceDay = ws.find((w) => w.kind === 'race')?.day ?? p.race_date;
  const thisWeek = ws.filter((w) => w.week === week && isRun(w.kind));
  return {
    plan: p,
    week,
    daysToRace: raceDay ? dayDiff(raceDay, t) : null,
    today: ws.find((w) => w.day === t) ?? null,
    next: ws.find((w) => dayDiff(w.day, t) > 0 && !w.done) ?? null,
    weekDone: thisWeek.filter((w) => w.done).length,
    weekMi: thisWeek.reduce((a, w) => a + w.miles, 0),
    weekDoneMi: thisWeek.filter((w) => w.done).reduce((a, w) => a + (w.done_mi ?? w.miles), 0),
  };
}

export function shortDay(day: string, today: string): string {
  const d = dayDiff(day, today);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  const [y, m, dd] = day.split('-').map(Number);
  return new Date(y, m - 1, dd).toLocaleDateString(undefined, d > 0 && d < 7 ? { weekday: 'short' } : { weekday: 'short', month: 'short', day: 'numeric' });
}

export const KIND_COLOR: Record<WorkoutKind, string> = {
  easy: '#4fbf7a',
  long: '#e8892b',
  intervals: '#d6453d',
  tempo: '#8b6fd6',
  strength: '#4f8fe0',
  race: '#e0b84f',
};

// The days left in a week (for the week's list), Monday first.
export function weekDays(p: RacePlan, week: number): string[] {
  const monday = addDays(p.start_date, (week - 1) * 7);
  return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(monday, i));
}
