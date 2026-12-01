import { supabase } from '../lib/supabase';
import type { HealthProvider } from '../health/types';
import { getMyMoveHistory } from '../move/moveApi';

// Home's start-of-week recap: how last week (Mon–Sun, local time) went,
// next to the week before it. Steps come straight from the device;
// everything else is the viewer's own activity_events ledger, which RLS
// already limits to their own rows (0058_hound_score.sql) — no migration.

export interface WeeklyRecap {
  // Monday of the week being recapped, as YYYY-MM-DD — also the card's
  // dismissal key, so dismissing it hides exactly this one recap.
  weekKey: string;
  stepsLastWeek: number | null;
  stepsWeekBefore: number | null;
  // Challenges that wrapped up (were settled) for the viewer last week.
  challengesFinished: number;
  scoreGained: number;
  bonesEarned: number;
  // Move points (0301; Steve, Dec 2026: the week in review should have
  // steps + Move points too), last week and the week before; null when
  // the server couldn't say. Move points never include steps.
  moveLastWeek: number | null;
  moveWeekBefore: number | null;
}

// Shown from Monday morning until Tuesday at noon, on the phone's own
// clock (Steve, Nov 2026; it used to run to Wednesday night).
export const RECAP_ENDS = { weekday: 2, hour: 12 };

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function weekBounds(now: Date = new Date()) {
  const thisWeekStart = new Date(now);
  thisWeekStart.setHours(0, 0, 0, 0);
  // getDay(): Sunday = 0 … Saturday = 6; weeks here start on Monday.
  thisWeekStart.setDate(thisWeekStart.getDate() - ((thisWeekStart.getDay() + 6) % 7));
  const lastWeekStart = new Date(thisWeekStart);
  lastWeekStart.setDate(lastWeekStart.getDate() - 7);
  const weekBeforeStart = new Date(lastWeekStart);
  weekBeforeStart.setDate(weekBeforeStart.getDate() - 7);
  return { thisWeekStart, lastWeekStart, weekBeforeStart };
}

export function isRecapWindow(now: Date = new Date()): boolean {
  const day = now.getDay();
  if (day === 1) return true;
  return day === RECAP_ENDS.weekday && now.getHours() < RECAP_ENDS.hour;
}

// When this week's recap stops showing (Tuesday at noon), for taking the
// tile down on time when Today is left open; null outside the window.
export function recapEndsAt(now: Date = new Date()): Date | null {
  if (!isRecapWindow(now)) return null;
  const end = new Date(now);
  end.setDate(end.getDate() + (RECAP_ENDS.weekday - now.getDay()));
  end.setHours(RECAP_ENDS.hour, 0, 0, 0);
  return end;
}

export function recapWeekKey(now: Date = new Date()): string {
  return dateKey(weekBounds(now).lastWeekStart);
}

export async function fetchWeeklyRecap(
  health: HealthProvider,
  userId: string | null,
  now: Date = new Date(),
): Promise<WeeklyRecap> {
  const { thisWeekStart, lastWeekStart, weekBeforeStart } = weekBounds(now);
  const lastKey = dateKey(lastWeekStart);
  const thisKey = dateKey(thisWeekStart);

  const stepsPromise = health
    .getDailyStepsSince(weekBeforeStart)
    .then((days) => {
      let last = 0;
      let before = 0;
      for (const d of days) {
        if (d.date >= lastKey && d.date < thisKey) last += d.steps;
        else if (d.date < lastKey) before += d.steps;
      }
      return { last, before };
    })
    .catch(() => null);

  const ledgerPromise =
    supabase && userId
      ? supabase
          .from('activity_events')
          .select('kind, challenge_id, score_points, bones_points')
          .eq('user_id', userId)
          .gte('created_at', lastWeekStart.toISOString())
          .lt('created_at', thisWeekStart.toISOString())
          .then(({ data, error }: { data: any[] | null; error: unknown }) => (error ? [] : data ?? []))
      : Promise.resolve([] as any[]);

  // The last three weeks of Move points, by day, summed by week.
  const beforeKey = dateKey(weekBeforeStart);
  const movePromise = userId
    ? getMyMoveHistory(21, now, true)
        .then((h) => {
          let last = 0;
          let before = 0;
          for (const d of h.days) {
            if (d.day >= lastKey && d.day < thisKey) last += d.pts;
            else if (d.day >= beforeKey && d.day < lastKey) before += d.pts;
          }
          return { last, before };
        })
        .catch(() => null)
    : Promise.resolve(null);

  const [steps, rows, move] = await Promise.all([stepsPromise, ledgerPromise, movePromise]);
  const finished = new Set<string>();
  let scoreGained = 0;
  let bonesEarned = 0;
  for (const r of rows as { kind: string; challenge_id: string | null; score_points: number; bones_points: number }[]) {
    scoreGained += r.score_points ?? 0;
    bonesEarned += r.bones_points ?? 0;
    // Settling a challenge writes one row per participant — a per-kind
    // '*_result', or 'participation' for a kind with no result formula
    // (0066's settle_challenge_score). Counted by challenge, not by row.
    if (r.challenge_id && (r.kind.endsWith('_result') || r.kind === 'participation')) finished.add(r.challenge_id);
  }

  return {
    weekKey: lastKey,
    stepsLastWeek: steps ? steps.last : null,
    stepsWeekBefore: steps ? steps.before : null,
    challengesFinished: finished.size,
    scoreGained,
    bonesEarned,
    moveLastWeek: move ? move.last : null,
    moveWeekBefore: move ? move.before : null,
  };
}

// Whether the recap shows Move points and the Total: once either week had any.
export function recapHasMove(recap: WeeklyRecap): boolean {
  return (recap.moveLastWeek ?? 0) > 0 || (recap.moveWeekBefore ?? 0) > 0;
}

// Steps + Move points (what a Move points challenge counts), each week.
export function recapTotal(recap: WeeklyRecap): { last: number | null; before: number | null } {
  if (recap.stepsLastWeek === null) return { last: null, before: null };
  return {
    last: recap.stepsLastWeek + (recap.moveLastWeek ?? 0),
    before: recap.stepsWeekBefore === null ? null : recap.stepsWeekBefore + (recap.moveWeekBefore ?? 0),
  };
}

export function changePct(last: number | null, before: number | null): number | null {
  if (last === null || !before) return null;
  return Math.round(((last - before) / before) * 100);
}

// "+12% vs the week before" style change, or null when there's nothing
// meaningful to compare against.
export function stepsChangePct(recap: WeeklyRecap): number | null {
  if (recap.stepsLastWeek === null || !recap.stepsWeekBefore) return null;
  return Math.round(((recap.stepsLastWeek - recap.stepsWeekBefore) / recap.stepsWeekBefore) * 100);
}
