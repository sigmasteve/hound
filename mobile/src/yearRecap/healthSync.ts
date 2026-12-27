import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { localDayKey } from '../challenges/challengeDays';
import { phoneStepsBetween } from '../workouts/loggedWorkouts';
import type { HealthProvider } from '../health/types';

// 0476: the recap's numbers from Health (Steve, Dec 2026: his marathon lost
// to a day of digging). Hound kept each day's steps as they were at the last
// open, so the phone sends Health's full count for every day of the year,
// and the steps Health counted during each workout (they come off its points
// in the recap). Only the recap reads them: no score or challenge changes.
// Once a day a phone, from Today while the recap is on and as the recap
// opens; the recap is rebuilt on its next read.

const KEY = 'hound.yearRecap.healthSent';
const DAY_MS = 86400000;
let running: Promise<boolean> | null = null;

interface Need {
  on: boolean;
  from: string;
  through: string;
  workouts: { id: string; start: string; minutes: number }[];
}

function usable(health: HealthProvider): boolean {
  return Platform.OS !== 'web' && health.platform !== 'mock';
}

// true when something was sent (so the recap should be read again).
export function syncYearRecapHealth(health: HealthProvider, opts: { force?: boolean } = {}): Promise<boolean> {
  if (!supabase || !usable(health)) return Promise.resolve(false);
  if (!running) {
    running = run(health, !!opts.force).catch(() => false).finally(() => {
      running = null;
    });
  }
  return running;
}

async function run(health: HealthProvider, force: boolean): Promise<boolean> {
  const client = supabase!;
  const today = localDayKey(new Date());
  if (!force && (await AsyncStorage.getItem(KEY).catch(() => null)) === today) return false;
  const { data, error } = await client.rpc('year_recap_health_need', { p_local_date: today });
  if (error || !data) return false;
  const need = data as Need;
  if (!need.on) return false;

  const [y, m, d] = need.from.split('-').map(Number);
  const daily = await health.getDailyStepsSince(new Date(y, m - 1, d)).catch(() => []);
  const days = daily
    .filter((x) => x.date >= need.from && x.date <= need.through && x.steps > 0)
    .map((x) => ({ day: x.date, steps: Math.round(x.steps) }));

  const workouts: { id: string; steps: number }[] = [];
  for (const w of need.workouts ?? []) {
    const start = new Date(w.start);
    const end = new Date(start.getTime() + Math.min(w.minutes, 24 * 60) * 60000);
    if (end.getTime() - start.getTime() > DAY_MS) continue;
    const n = await phoneStepsBetween(health, start, end);
    if (n !== null) workouts.push({ id: w.id, steps: n });
  }

  if (days.length === 0 && workouts.length === 0) return false;
  const put = await client.rpc('year_recap_health_put', { p_days: days, p_workouts: workouts });
  if (put.error) return false;
  await AsyncStorage.setItem(KEY, today).catch(() => {});
  return true;
}
