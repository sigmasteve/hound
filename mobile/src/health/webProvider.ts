import { supabase } from '../lib/supabase';
import { localDayKey } from '../challenges/challengeDays';
import type { DailySteps, DailyStepsWithDate, HealthAuthStatus, HealthProvider, HealthSnapshot, WorkoutSample } from './types';

// Hound on the web (app.houndchallenge.net; Steve, Dec 2026: "view Hound
// stats / challenges ... on a web browser"). A browser has no Apple Health
// or Health Connect, so this reads what the person's phone already synced:
// each day's steps (daily_step_totals) and their workouts (workout_history).
// It never has anything new to send. Its platform is 'mock', so every
// "never send sample data" guard holds for it as for the sample provider,
// and the writers refuse on the web anyway (webReadOnly.ts): nothing read
// here goes back to the server.

const DAY_MS = 86_400_000;

async function myId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

// Each day's steps from `since` through today, as the phone last saved them.
async function stepDays(since: Date): Promise<Map<string, { steps: number; at: string | null }>> {
  const out = new Map<string, { steps: number; at: string | null }>();
  const me = await myId();
  if (!supabase || !me) return out;
  const { data } = await supabase
    .from('daily_step_totals')
    .select('day, steps, updated_at')
    .eq('user_id', me)
    .gte('day', localDayKey(since))
    .order('day');
  for (const r of (data ?? []) as { day: string; steps: number; updated_at: string | null }[]) out.set(r.day, { steps: Number(r.steps) || 0, at: r.updated_at });
  return out;
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export const webProvider: HealthProvider = {
  platform: 'mock',
  platformLabel: 'Synced from your phone',

  async isAvailable() {
    return true;
  },
  async getAuthorizationStatus(): Promise<HealthAuthStatus> {
    return 'authorized';
  },
  async requestAuthorization(): Promise<HealthAuthStatus> {
    return 'authorized';
  },

  async getSnapshot(): Promise<HealthSnapshot> {
    const today = startOfDay(new Date());
    const days = await stepDays(today).catch(() => new Map());
    const row = days.get(localDayKey(today));
    return {
      stepsToday: row?.steps ?? 0,
      distanceTodayMi: 0,
      restingHeartRateBpm: null,
      latestWeightLb: null,
      source: 'Synced from your phone',
      lastSyncedAt: row?.at ? new Date(row.at) : null,
    };
  },

  async getWeeklySteps(): Promise<DailySteps[]> {
    const today = startOfDay(new Date());
    const first = new Date(today.getTime() - 6 * DAY_MS);
    const days = await stepDays(first).catch(() => new Map());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(first);
      d.setDate(first.getDate() + i);
      return { date: i === 6 ? 'Today' : d.toLocaleDateString('en-US', { weekday: 'short' }), steps: days.get(localDayKey(d))?.steps ?? 0 };
    });
  },

  async getHeartRateSeries(): Promise<number[]> {
    return [];
  },
  async getWeightSeries(): Promise<number[]> {
    return [];
  },

  async getRecentWorkouts(limit: number): Promise<WorkoutSample[]> {
    const me = await myId();
    if (!supabase || !me) return [];
    // Logged and Hound-timed ones are added by withLoggedWorkouts, as on a phone.
    const { data } = await supabase
      .from('workout_history')
      .select('source_id, name, occurred_at, source, distance_mi, avg_heart_rate, duration_min, app')
      .eq('user_id', me)
      .not('source', 'in', '("manual","hound")')
      .order('occurred_at', { ascending: false })
      .limit(limit);
    return ((data ?? []) as any[]).map((r) => ({
      id: String(r.source_id),
      name: String(r.name),
      when: new Date(r.occurred_at),
      source: String(r.source ?? ''),
      distanceMi: r.distance_mi == null ? undefined : Number(r.distance_mi),
      avgHeartRate: r.avg_heart_rate == null ? undefined : Number(r.avg_heart_rate),
      durationMin: r.duration_min == null ? undefined : Number(r.duration_min),
      app: r.app ?? undefined,
    }));
  },

  async getDailyStepsSince(since: Date): Promise<DailyStepsWithDate[]> {
    const first = startOfDay(since);
    const days = await stepDays(first).catch(() => new Map());
    const out: DailyStepsWithDate[] = [];
    for (const d = new Date(first); d.getTime() <= Date.now(); d.setDate(d.getDate() + 1)) {
      out.push({ date: localDayKey(d), steps: days.get(localDayKey(d))?.steps ?? 0, distanceMi: 0 });
    }
    return out;
  },

  // Steps from a moment to now need the phone's own counts: none here.
  async getStepsSince(): Promise<number> {
    return 0;
  },
};
