import { supabase } from '../lib/supabase';

// The miles check (0526): a day's phone miles count up to what its steps (at
// a long stride) and its workouts explain. Days that were cut, or count more
// than Admin's flag, are listed for a decision. And App in review: the
// stores' reviewer accounts get everything while their switch is on.

export type MilesRule = 'all' | 'steps' | null;

export interface MilesDay {
  challengeId: string;
  challenge: string;
  userId: string;
  name: string;
  isTest: boolean;
  day: string;
  kind: 'cut' | 'big' | 'nosteps';
  sentMi: number;
  steps: number;
  stepsMi: number;
  workoutMi: number;
  countedMi: number;
  decided: MilesRule;
}

export interface MilesCheckOverview {
  enabled: boolean;
  stepsPerMile: number;
  flagMi: number;
  maxMph: number;
  open: number;
  cut7d: number;
  people7d: number;
  milesCut7d: number;
  days: MilesDay[];
}

function client() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

const missing = (m: string, fn: string) => (new RegExp(fn).test(m) ? 'Run 0526_miles_check.sql first.' : m);
const num = (v: unknown) => Number(v ?? 0) || 0;

export async function getMilesCheck(): Promise<MilesCheckOverview> {
  const { data, error } = await client().rpc('admin_miles_check_overview');
  if (error) throw new Error(missing(error.message, 'admin_miles_check_overview'));
  const d = (data ?? {}) as Record<string, any>;
  return {
    enabled: !!d.enabled,
    stepsPerMile: num(d.steps_per_mile) || 1300,
    flagMi: num(d.flag_mi) || 50,
    maxMph: num(d.max_mph) || 36,
    open: num(d.open),
    cut7d: num(d.cut_7d),
    people7d: num(d.people_7d),
    milesCut7d: num(d.miles_cut_7d),
    days: ((d.days ?? []) as any[]).map((r) => ({
      challengeId: String(r.challenge_id),
      challenge: String(r.challenge ?? ''),
      userId: String(r.user_id),
      name: String(r.name ?? ''),
      isTest: !!r.is_test,
      day: String(r.day),
      kind: r.kind === 'big' || r.kind === 'nosteps' ? r.kind : 'cut',
      sentMi: num(r.sent_mi),
      steps: num(r.steps),
      stepsMi: num(r.steps_mi),
      workoutMi: num(r.workout_mi),
      countedMi: num(r.counted_mi),
      decided: r.decided === 'all' || r.decided === 'steps' ? r.decided : null,
    })),
  };
}

export async function decideMilesDay(d: MilesDay, rule: MilesRule): Promise<void> {
  const { error } = await client().rpc('admin_miles_decide', { p_challenge: d.challengeId, p_user: d.userId, p_day: d.day, p_rule: rule });
  if (error) throw new Error(missing(error.message, 'admin_miles_decide'));
}

export async function setMilesCheck(p: { enabled?: boolean; stepsPerMile?: number; flagMi?: number; maxMph?: number }): Promise<void> {
  const { error } = await client().rpc('admin_set_miles_check', {
    p_enabled: p.enabled ?? null,
    p_steps_per_mile: p.stepsPerMile ?? null,
    p_flag_mi: p.flagMi ?? null,
    p_max_mph: p.maxMph ?? null,
  });
  if (error) throw new Error(missing(error.message, 'admin_set_miles_check'));
}

export function milesCheckSummary(o: MilesCheckOverview): string {
  if (!o.enabled) return 'Off: miles count as the phone sends them';
  if (o.open === 0) return 'Nothing to look at';
  return `${o.open} day${o.open === 1 ? '' : 's'} to look at${o.milesCut7d > 0 ? ` · ${Math.round(o.milesCut7d).toLocaleString()} mi held back this week` : ''}`;
}

// App in review.
export type Store = 'ios' | 'android';
export interface ReviewAccount {
  id: string;
  name: string;
  email: string;
  isTest: boolean;
}
export type ReviewMode = Record<Store, { on: boolean; accounts: ReviewAccount[] }>;

export async function getReviewMode(): Promise<ReviewMode> {
  const { data, error } = await client().rpc('admin_review_mode');
  if (error) throw new Error(missing(error.message, 'admin_review_mode'));
  const d = (data ?? {}) as Record<string, any>;
  const one = (s: any) => ({
    on: !!s?.on,
    accounts: ((s?.accounts ?? []) as any[]).map((a) => ({ id: String(a.id), name: String(a.name ?? ''), email: String(a.email ?? ''), isTest: !!a.is_test })),
  });
  return { ios: one(d.ios), android: one(d.android) };
}

export async function setReviewMode(store: Store, on: boolean): Promise<void> {
  const { error } = await client().rpc('admin_set_review_mode', { p_platform: store, p_on: on });
  if (error) throw new Error(missing(error.message, 'admin_set_review_mode'));
}

export async function setReviewer(userId: string, store: Store | null): Promise<void> {
  const { error } = await client().rpc('admin_set_reviewer', { p_user: userId, p_platform: store });
  if (error) throw new Error(missing(error.message, 'admin_set_reviewer'));
}
