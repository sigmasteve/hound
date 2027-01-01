import { supabase } from '../lib/supabase';
import type { MoveShareWorkout, ShareContent } from '../share/ShareCard';

// Today on Move as a share card (Jan 2027; Steve: "a way to create a share card
// of today's Move screen, with options to include resting heart rate and
// breathless minutes"; MV1-MV8 on the design canvas). Built on the phone from
// what Move already shows; the server only counts shares (0546).

export type MoveCard = Extract<ShareContent, { kind: 'move' }>;

// "Friday, Jan 1".
export function dayLabel(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

// The workouts biggest first; a walk whose points are its steps after the rest.
export function sortWorkouts(ws: MoveShareWorkout[]): MoveShareWorkout[] {
  return [...ws].sort((a, b) => Number(a.steps) - Number(b.steps) || b.pts - a.pts || b.minutes - a.minutes);
}

export function buildMoveCard(p: {
  day: string;
  total: number;
  parts: { label: string; pts: number; color: string }[];
  workouts: MoveShareWorkout[];
  strength: { done: number; target: number } | null;
  resting: number | null;
  breathless: number | null;
}): MoveCard {
  const workouts = sortWorkouts(p.workouts);
  const n = workouts.length;
  const line = `${p.total.toLocaleString()} Move points today on Hound${n === 1 ? ` (${workouts[0].name}, ${workouts[0].minutes} min)` : n > 1 ? ` (${n} workouts)` : ''}.`;
  return { kind: 'move', ...p, workouts, line };
}

// Counts only (0546): the sheet opened, or the card went out, with which
// picture and whether each health number was offered and switched on.
export function noteMoveShare(p: {
  action: 'open' | 'share';
  picture: string | null;
  resting: boolean;
  breathless: boolean;
  canResting: boolean;
  canBreathless: boolean;
  workouts: number;
}): void {
  if (!supabase) return;
  Promise.resolve(
    supabase.rpc('note_move_share', {
      p_action: p.action,
      p_picture: p.picture,
      p_resting: p.resting,
      p_breathless: p.breathless,
      p_can_resting: p.canResting,
      p_can_breathless: p.canBreathless,
      p_workouts: p.workouts,
    }),
  ).catch(() => {});
}

export interface MoveShareOverview {
  tried: number;
  people_7d: number;
  opens_7d: number;
  shares_7d: number;
  pictures: Record<string, number>;
  resting_offered_7d: number;
  resting_on_7d: number;
  breathless_offered_7d: number;
  breathless_on_7d: number;
  workouts: Record<string, number>;
}

export async function getMoveShareOverview(): Promise<MoveShareOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_move_share_overview');
  if (error) return null;
  return data as MoveShareOverview;
}
