import { classifyWorkout } from './bingo';
import type { Challenge } from './types';
import type { WorkoutSample } from '../health/types';

// What counts in a miles challenge that counts logged workouts (0307):
// a workout's miles count unless you left it out, and, when the creator
// picked on foot (the default), only walks, runs and hikes, the same rule
// as a Journey. Shared by the sync (deviceSync.ts) and the challenge's
// card (MilesCard), so they agree.

export type MilesCount = 'counts' | 'not_on_foot' | 'left_out';

export function isOnFoot(w: Pick<WorkoutSample, 'name'>): boolean {
  const type = classifyWorkout(w.name, 'variety');
  return type === 'run' || type === 'walk_hike';
}

// Only a miles Distance challenge has these choices (Tag and Hunt don't).
export function hasMilesChoices(challenge: Pick<Challenge, 'kind' | 'distanceGoalUnit' | 'distanceSource'>): boolean {
  return challenge.kind === 'distance' && challenge.distanceGoalUnit === 'miles' && challenge.distanceSource !== 'all';
}

export function milesCount(challenge: Pick<Challenge, 'milesOnFoot'>, w: Pick<WorkoutSample, 'id' | 'name'>, skips: Set<string>): MilesCount {
  if (skips.has(w.id)) return 'left_out';
  if (challenge.milesOnFoot !== false && !isOnFoot(w)) return 'not_on_foot';
  return 'counts';
}
