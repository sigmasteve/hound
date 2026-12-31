import { supabase } from '../lib/supabase';

// Achievements — see 0072_achievements.sql. The server decides what's
// earned (check_achievements evaluates every condition from its own
// data); the client only asks "anything new?" and reads the results.

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  bones: number;
}

export interface NewlyEarnedAchievement {
  id: string;
  name: string;
  bones: number;
}

// Awards anything newly earned (and its Bones) and returns just those —
// empty on almost every call. Safe to call on every Home load.
export async function checkAchievements(): Promise<NewlyEarnedAchievement[]> {
  const client = requireClient();
  const [{ data, error }, pacts] = await Promise.all([
    client.rpc('check_achievements'),
    // A pact's badges (0519) are earned from the streaks; claimed once, the
    // same toasts. A server without 0519 just has none.
    client.rpc('pact_claim').then(
      (r) => (r.error ? [] : (r.data ?? [])),
      () => [],
    ),
  ]);
  if (error) throw new Error(error.message);
  const rows = [...((data ?? []) as AchievementRow[]), ...(pacts as AchievementRow[])];
  return rows.map((r) => ({
    id: r.achievement_id,
    name: r.name,
    bones: r.bones,
  }));
}

type AchievementRow = { achievement_id: string; name: string; bones: number };

// The milestone badges' (0151) count of finishes, for "37 of 50". Null
// before 0151 has run, or when it can't be read.
export async function getFinishProgress(): Promise<number | null> {
  const { data, error } = await requireClient().rpc('my_finish_progress');
  if (error) return null;
  return typeof data === 'number' ? data : null;
}

// Each milestone badge's target, for the progress line.
export const FINISH_MILESTONES: Record<string, number> = {
  finishes_25: 25,
  finishes_50: 50,
  finishes_100: 100,
};

export async function listAchievements(): Promise<Achievement[]> {
  const { data, error } = await requireClient()
    .from('achievements')
    .select('id, name, description, bones')
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Achievement[];
}

// The year challenges' badges on the way (0538: ext_pts_10000, ext_mi_250 ...)
// are many, so Badges lists them only once they're earned.
export function visibleAchievements<T extends { id: string }>(all: T[], earned: Map<string, string>): T[] {
  return all.filter((a) => !a.id.startsWith('ext_') || earned.has(a.id));
}

// Achievement id -> when it was earned. Works for the viewer's own id and
// for an accepted friend's (0072's select policy); anyone else reads empty.
export async function listEarnedAchievements(userId: string): Promise<Map<string, string>> {
  const { data, error } = await requireClient()
    .from('user_achievements')
    .select('achievement_id, earned_at')
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((r) => [r.achievement_id as string, r.earned_at as string]));
}
