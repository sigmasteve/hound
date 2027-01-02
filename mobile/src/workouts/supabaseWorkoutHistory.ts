import { WEB } from '../web/webReadOnly';
import { supabase } from '../lib/supabase';
import type { HealthProvider, WorkoutSample } from '../health/types';
import { phoneStepsBetween } from './loggedWorkouts';
import { wantsEffort, workoutEffort, type WorkoutEffort } from './workoutEffort';
import { REST_LONG_DAYS, restingFor, savedRest } from './restingBaseline';
import { wantsSignals } from '../health/workoutSignals';
import { isHoundApp } from '../health/dedupeWorkouts';
import { noteWorkoutSync } from './workoutSyncLog';

// Persists WorkoutSample rows (read live from HealthKit/Health Connect
// via getRecentWorkouts()) so there's a real history to analyze later —
// see 0029_workout_history.sql for the table/RLS and the admin-only
// archive function this doesn't call directly.

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

// Upserts every fetched workout, keyed by (user_id, source_id) — the
// same provider-issued id WorkoutSample.id already carries. Safe to call
// on every Home load: same "it's an upsert, re-running it is harmless"
// reasoning ChallengeDetailScreen's syncFromDevice and the steps sync
// already rely on.
export async function recordWorkoutHistory(userId: string, workouts: WorkoutSample[], health?: HealthProvider): Promise<void> {
  if (WEB) return;
  // Sample data (no usable Health on this phone) is never anyone's workouts.
  if (health?.platform === 'mock') return;
  // Workouts logged by hand (0204) and Hound's own timed and recorded
  // sessions ('hound', 0270 / 0317) are already on the server, merged into
  // the phone's list by withLoggedWorkouts, and the server won't take either
  // from here. Sending a 'hound' one was refused, and that stopped every
  // batch after it: a Peloton ride never arrived on the day Hound recorded
  // walks (Steve, Dec 2026: "Cycling is missing").
  // What Health handed over, by app, for You → Health data (workoutSyncLog.ts).
  const fromHealth = workouts.filter((w) => w.source !== 'manual' && w.source !== 'hound');
  const byApp: Record<string, number> = {};
  for (const w of [...fromHealth, ...fromHealth.flatMap((x) => x.copies ?? [])]) {
    const a = w.app ?? 'Unknown app';
    byApp[a] = (byApp[a] ?? 0) + 1;
  }
  const other = fromHealth
    .flatMap((w) => [w, ...(w.copies ?? [])])
    .filter((w) => !isHoundApp(w.app))
    .sort((a, b) => b.when.getTime() - a.when.getTime())[0];
  const log = (sent: number, error: string | null) =>
    noteWorkoutSync({
      at: new Date().toISOString(),
      read: Object.values(byApp).reduce((n, x) => n + x, 0),
      byApp,
      sent,
      error,
      newestOther: other ? { name: other.name, app: other.app ?? 'Unknown app', when: other.when.toISOString() } : null,
    });
  workouts = fromHealth;
  if (workouts.length === 0) {
    await log(0, null);
    return;
  }
  const client = requireClient();
  const row = (w: WorkoutSample) => ({
    user_id: userId,
    source_id: w.id,
    name: w.name,
    occurred_at: w.when.toISOString(),
    source: w.source,
    distance_mi: w.distanceMi ?? null,
    avg_heart_rate: w.avgHeartRate ?? null,
    duration_min: w.durationMin ?? null,
    // 0293: the app that recorded it, when Health says.
    ...(w.app ? { app: w.app } : {}),
  });
  // The steps taken during each recent workout (0277): they're already in
  // the day's steps, so Move points takes them off the workout's points.
  // And for a workout with no type, how hard it was, minute by minute
  // from heart rate (0280). Only the last few days (a few Health reads
  // each), and only where Health could say, so an older workout keeps
  // what it was sent before.
  type Extra = { steps_during?: number; effort?: WorkoutEffort; signals?: Record<string, unknown> };
  const extra = new Map<string, Extra>();
  if (health) {
    const since = Date.now() - STEPS_DAYS * 86400000;
    const recent = workouts.filter((w) => w.when.getTime() >= since && !!w.durationMin);
    // A workout keeps the resting heart rate it was first scored against
    // (Steve, Jan 2027: a rate that moved by 1 took points off two finished
    // workouts); a new one's is the steady baseline of the days before it
    // (restingBaseline.ts). Without the saved rates, or when Health refuses
    // the readings, nothing is scored this time rather than scored on a guess.
    const scoring = recent.filter(wantsEffort);
    const saved = scoring.length > 0 ? await savedRests(client, userId, scoring.map((w) => w.id)) : null;
    const fresh = !!saved && scoring.some((w) => !saved.has(w.id));
    const readings = fresh && health.getRestingHeartRates
      ? await health.getRestingHeartRates(REST_LONG_DAYS + STEPS_DAYS + 2).catch(() => null)
      : [];
    const latest = fresh && readings?.length === 0 && health.getRestingHeartRate
      ? await health.getRestingHeartRate().catch(() => null)
      : null;
    const walkSpm = saved && (saved.size > 0 || readings?.length || latest) ? await walkStepsPerMinute(client) : 60;
    for (const w of recent) {
      const e: Extra = {};
      const end = w.endedAt && w.endedAt.getTime() > w.when.getTime() ? w.endedAt : new Date(w.when.getTime() + w.durationMin! * 60000);
      const n = await stepsMoving(health, w.when, end, w.paused);
      if (n !== null) e.steps_during = n;
      const rest = saved && wantsEffort(w)
        ? saved.get(w.id) ?? (readings?.length ? restingFor(readings, w.when.getTime()) : latest)
        : null;
      if (rest) {
        const effort = await workoutEffort(health, w, rest, walkSpm).catch(() => null);
        if (effort) e.effort = effort;
      }
      if (e.steps_during !== undefined || e.effort) extra.set(w.id, e);
    }
    // 0308's diagnostic: what else Health knows about the recent ones
    // with miles and the mixed kinds (is a bootcamp on a tread or a bike?).
    const look = recent.filter(wantsSignals).map((w) => w.id);
    if (look.length > 0 && health.getWorkoutSignals) {
      const signals = await health.getWorkoutSignals(look).catch(() => ({}) as Record<string, Record<string, unknown>>);
      for (const [id, sig] of Object.entries(signals)) extra.set(id, { ...(extra.get(id) ?? {}), signals: sig });
    }
  }
  // One upsert per set of columns, so a row never clears what it doesn't
  // send.
  const batches = new Map<string, Record<string, unknown>[]>();
  // Other apps' copies of a session are saved too, just as they are, so
  // Move can name them; the server counts the session once (0293).
  for (const w of [...workouts, ...workouts.flatMap((x) => x.copies ?? [])]) {
    const r = { ...row(w), ...(extra.get(w.id) ?? {}) };
    const key = Object.keys(r).sort().join(',');
    batches.set(key, [...(batches.get(key) ?? []), r]);
  }
  // Every batch is tried: one refused doesn't keep the others from arriving.
  let failed: string | null = null;
  for (const batch of batches.values()) {
    let { error } = await client.from('workout_history').upsert(batch, { onConflict: 'user_id,source_id' });
    // Before 0280 (effort), 0293 (app) or 0308 (signals) is run: send the rest.
    if (error && /'(effort|app|signals)' column/.test(error.message)) {
      ({ error } = await client
        .from('workout_history')
        .upsert(batch.map(({ effort: _e, app: _a, signals: _s, ...rest }) => rest), { onConflict: 'user_id,source_id' }));
    }
    if (error) failed = failed ?? error.message;
  }
  await log([...batches.values()].reduce((n, b) => n + b.length, 0), failed);
  if (failed) throw new Error(failed);
}

// What counts as a walking minute (Admin → Bones → Move points; 0280).
async function walkStepsPerMinute(client: ReturnType<typeof requireClient>): Promise<number> {
  const { data, error } = await client.from('move_config').select('hr_walk_spm').eq('id', true).maybeSingle();
  const n = Number((data as { hr_walk_spm?: number } | null)?.hr_walk_spm);
  return !error && Number.isFinite(n) && n > 0 ? n : 60;
}

// The resting heart rate each of these was first scored against, by id, for
// the ones already scored; null when it couldn't be read.
async function savedRests(client: ReturnType<typeof requireClient>, userId: string, ids: string[]): Promise<Map<string, number> | null> {
  const { data, error } = await client.from('workout_history').select('source_id, effort').eq('user_id', userId).in('source_id', ids);
  if (error) return null;
  const out = new Map<string, number>();
  for (const r of (data ?? []) as { source_id: string; effort: unknown }[]) {
    const rest = savedRest(r.effort);
    if (rest !== null) out.set(r.source_id, rest);
  }
  return out;
}

const STEPS_DAYS = 3;

// A workout's own steps are read the way its minutes are: leaving out
// sources that write long records (a WHOOP's day), so the steps taken off
// match the minutes counted as walking (health/minuteSources.ts).
const MINUTES = { minuteSources: true };

// The workout's steps while it was going: its pauses left out (by hand or
// auto-pause), so steps taken in a pause stay the day's, not the walk's.
async function stepsMoving(
  health: HealthProvider, start: Date, end: Date, paused?: { start: Date; end: Date }[],
): Promise<number | null> {
  let total = 0;
  let from = start;
  for (const p of [...(paused ?? [])].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    if (p.end <= from || p.start >= end) continue;
    if (p.start > from) {
      const n = await phoneStepsBetween(health, from, p.start, MINUTES);
      if (n === null) return null;
      total += n;
    }
    if (p.end > from) from = p.end;
  }
  if (end > from) {
    const n = await phoneStepsBetween(health, from, end, MINUTES);
    if (n === null) return null;
    total += n;
  }
  return total;
}
