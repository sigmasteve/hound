import { supabase } from '../lib/supabase';

// The welcome wizard (0109_welcome_wizard.sql): whether to show it, and
// what someone said they'll use Hound for.

// Set once someone's dealt with connecting health on this phone (the
// wizard's first step, or the launch-time health prompt), so the prompt
// doesn't come back. Device-wide, not per account.
export const CONNECT_PROMPT_SEEN_KEY = 'hound:connect-prompt-seen';

// The wizard's checkboxes (0272), plus the chips from before it (cardio,
// habits, other), which still save so nothing anyone picked is lost.
export type HoundUse = 'steps' | 'fasting' | 'workouts' | 'activities' | 'strength' | 'water' | 'breathless' | 'friends' | 'race' | 'cardio' | 'habits' | 'other';

export interface WelcomeState {
  show: boolean;
  uses: HoundUse[];
}

// Null when it can't tell (before 0109 has run, or offline): don't show it.
export async function getWelcome(): Promise<WelcomeState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_welcome');
  if (error) return null;
  const row = (Array.isArray(data) ? data[0] : data) as { show_wizard: boolean; uses: string[] } | undefined;
  if (!row) return null;
  return { show: row.show_wizard, uses: (row.uses ?? []) as HoundUse[] };
}

export async function saveHoundUses(uses: HoundUse[]): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('save_hound_uses', { p_uses: uses });
  if (error) throw new Error(error.message);
}

export async function finishWelcome(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('finish_welcome');
  if (error) throw new Error(error.message);
}

// ── New users: in, then guided (0349) ──

// The wizard's games page: the 3 Globals Today's first open would have
// joined, ticked; the person keeps the ones they want. Plus, since 0539, one
// offer (the Global Admin has in the yard), first and unticked. Null when it can't
// tell (0349 not run, or offline): the wizard falls back to Jump in.
export interface WelcomePick {
  id: string;
  name: string;
  kind: import('../data/sampleData').ChallengeKind;
  startsAt: string;
  endsAt: string;
  // The offer only (0539): a year-long Extended distance challenge.
  extended?: boolean;
  // A Move points year, and the goal they'd start on.
  points?: boolean;
  goal?: number | null;
}
export type WelcomePicks = { picks: WelcomePick[]; more: number; offer: WelcomePick | null };
export async function getWelcomePicks(): Promise<WelcomePicks | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('welcome_pick_globals');
  if (error || !data) return null;
  const d = data as { picks?: any[]; more?: number; offer?: any };
  const o = d.offer;
  return {
    picks: (d.picks ?? []).map((p) => ({ id: String(p.id), name: String(p.name), kind: p.kind, startsAt: String(p.starts_at), endsAt: String(p.ends_at) })),
    more: Number(d.more ?? 0),
    // 0539: the yard's featured Global, shown first and never ticked for them.
    // Null before 0539 or when there's none to offer.
    offer: o && o.id ? { id: String(o.id), name: String(o.name), kind: o.kind, startsAt: String(o.starts_at), endsAt: String(o.ends_at), extended: o.extended === true, points: o.points === true, goal: o.goal == null ? null : Number(o.goal) } : null,
  };
}

// Joins the kept ones; after this Today neither sweeps nor shows "You're in".
export async function joinWelcomePicks(keep: string[]): Promise<number> {
  if (!supabase) return 0;
  const { data, error } = await supabase.rpc('welcome_join_globals', { p_keep: keep });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

// Today's 3-tap tour, once, after the wizard.
export async function getTodayTour(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('my_today_tour');
  if (error || !data) return false;
  return (data as { show?: boolean }).show === true;
}
export function noteTodayTour(what: 'shown' | 'done' | 'skip', step?: number): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_today_tour', { p_what: what, p_step: step ?? null })).catch(() => {});
}
