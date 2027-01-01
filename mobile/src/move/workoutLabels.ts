import { supabase } from '../lib/supabase';
import { LOGGED_TYPES } from '../workouts/loggedWorkouts';
import type { MoveItem } from './moveApi';

// What an "Other" workout was (0547; Steve, Jan 2027: 111 minutes of digging a
// bunker came from Apple Health as "Other"): a name you type, a kind from Log
// an activity's list (and Cross training), or both. The kind sets the label,
// the colour and whether it counts toward the strength goal, never the points,
// which stay on heart rate.

// The server's ids (workout_kind_activity): keep them together. No walk or
// run: their miles and steps come from Health, so picking one would promise
// something it doesn't do.
const ORDER = ['strength', 'cross', 'housework', 'hiit', 'cycle', 'yoga', 'basketball', 'soccer', 'tennis', 'golf', 'swim', 'rowing', 'dance', 'spin', 'elliptical', 'pickleball', 'pilates', 'stretching'];
const OWN: Record<string, string> = { cross: 'Cross training', housework: 'Yard or housework' };
export const LABEL_KINDS = ORDER.map((id) => ({ id, label: OWN[id] ?? LOGGED_TYPES.find((t) => t.id === id)?.label ?? id }));
export const LABEL_NAME_MAX = 40;

export function kindLabel(id: string | null): string | null {
  return LABEL_KINDS.find((k) => k.id === id)?.label ?? null;
}

// What Health sends when it doesn't know: "Other", "Workout", Android's "Other
// Workout". One with a name of its own ("Skiing") isn't asked about.
export function askWhatItWas(i: MoveItem): boolean {
  return i.canLabel && !i.label && !i.labelKind && /^(other|workout|other workout)$/i.test(i.name.trim());
}

// The name to show for a workout from Health: yours, else the kind, else Health's.
export function saidName(i: Pick<MoveItem, 'name' | 'label' | 'labelKind'>): string {
  return i.label ?? kindLabel(i.labelKind) ?? i.name;
}

export async function setWorkoutLabel(sourceId: string, name: string | null, kind: string | null): Promise<void> {
  if (!supabase) throw new Error('Not connected to Hound.');
  const { error } = await supabase.rpc('workout_label_set', { p_source_id: sourceId, p_name: name, p_kind: kind });
  if (error) throw new Error(error.message);
}

export interface WorkoutLabelsOverview {
  tried: number;
  people_7d: number;
  others_7d: number;
  others_people_7d: number;
  named_7d: number;
  total: number;
  typed: number;
  again: number;
  kinds: Record<string, number>;
}

export async function getWorkoutLabelsOverview(): Promise<WorkoutLabelsOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_workout_labels_overview');
  if (error) return null;
  return data as WorkoutLabelsOverview;
}
