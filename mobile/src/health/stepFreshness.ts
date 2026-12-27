import { supabase } from '../lib/supabase';
import { localDayKey } from '../goals/goals';

// When steps above 0 last reached Hound (0475; Steve, Dec 2026: "highlight
// the last time steps or move > 0 was sync'd"). An iPhone reads Health only
// while it's unlocked, so most steps arrive when Hound opens: Today says what
// just came in, and a board tags a number that's hours old.

export interface MyStepFreshness {
  now: Date;
  steps: number;
  stepsAt: Date | null;
  prevSteps: number | null;
  prevAt: Date | null;
  lastDay: string | null;
  lastSteps: number | null;
  lastAt: Date | null;
}

const at = (v: unknown): Date | null => (typeof v === 'string' && v ? new Date(v) : null);
const num = (v: unknown): number | null => (v == null ? null : Number(v));

// Null before 0475 has run, or signed out.
export async function getMyStepFreshness(): Promise<MyStepFreshness | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_step_freshness', { p_day: localDayKey(new Date()) });
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  return {
    now: at(d.now) ?? new Date(),
    steps: Number(d.steps ?? 0),
    stepsAt: at(d.steps_at),
    prevSteps: num(d.prev_steps),
    prevAt: at(d.prev_at),
    lastDay: typeof d.last_day === 'string' ? d.last_day : null,
    lastSteps: num(d.last_steps),
    lastAt: at(d.last_at),
  };
}

export interface BoardFreshness {
  // How old today's number may be before it's tagged.
  hours: number;
  // When each player's phone last sent steps above 0 (null: not in 3 days).
  at: Map<string, Date | null>;
  now: Date;
}

export async function getChallengeStepFreshness(challengeId: string): Promise<BoardFreshness | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('challenge_step_freshness', { p_challenge: challengeId });
  if (error || !data) return null;
  const d = data as { now?: string; board_hours?: number; rows?: { user_id: string; steps_at: string | null }[] };
  return {
    hours: Number(d.board_hours ?? 3),
    now: at(d.now) ?? new Date(),
    at: new Map((d.rows ?? []).map((r) => [r.user_id, at(r.steps_at)])),
  };
}

// "synced 6h ago" / "not synced today", or null when it's fresh enough.
export function boardTag(last: Date | null | undefined, f: BoardFreshness, local = new Date()): string | null {
  const midnight = new Date(local);
  midnight.setHours(0, 0, 0, 0);
  // The server's clock, so a phone set wrong doesn't tag everyone.
  const skew = f.now.getTime() - Date.now();
  if (!last || last.getTime() - skew < midnight.getTime()) return 'not synced today';
  const hours = Math.floor((f.now.getTime() - last.getTime()) / 3_600_000);
  if (hours < f.hours) return null;
  return `synced ${hours}h ago`;
}

export type StepFreshWhat = 'pill_new' | 'pill_zero' | 'pill_check' | 'pill_sync' | 'pill_log' | 'board_tag' | 'nudge_open';

export function noteStepFresh(what: StepFreshWhat): void {
  if (!supabase) return;
  supabase.rpc('note_step_fresh', { p_what: what }).then(
    () => {},
    () => {},
  );
}
