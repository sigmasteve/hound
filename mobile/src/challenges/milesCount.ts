import { classifyWorkout } from './bingo';
import type { Challenge } from './types';
import type { WorkoutSample } from '../health/types';

// What counts in a miles challenge that counts logged workouts (0307):
// a workout's miles count unless you left it out, and, when the creator
// picked on foot (the default), only walks, runs and hikes, the same rule
// as a Journey. Shared by the sync (deviceSync.ts) and the challenge's
// card (MilesCard), so they agree.
//
// Peloton's speed (Steve, Dec 2026): a bike bootcamp and a tread one both
// reach Health as "Cross Training" with walking + running miles, but
// Peloton saves the workout's top and average speed while moving. The
// Tread tops out at 12.5 mph, so a top speed past that was a bike (Steve's
// bike bootcamp: 27 mph top, 18.7 average; his tread walks: 3.3 top). Only
// for Peloton's workouts (a phone's GPS can spike on an outdoor run), and
// a slow Cross Training counts only when it has miles. Without a speed,
// the name decides, as before.

export type MilesCount = 'counts' | 'not_on_foot' | 'left_out';

// The Peloton Tread's top speed, 12.5 mph, in m/s.
export const TREAD_MAX_MPS = 12.5 * 0.44704;

type Foot = Pick<WorkoutSample, 'name'> & Partial<Pick<WorkoutSample, 'app' | 'maxSpeedMps' | 'distanceMi'>>;

const isPeloton = (w: Foot) => /peloton/i.test(w.app ?? '');
const isBootcamp = (w: Foot) => /cross training|boot ?camp/i.test(w.name);

// 'speed_ride': faster than the Tread goes; 'speed_tread': a bootcamp
// within the Tread's speeds; 'name': the name decided.
export function onFootWhy(w: Foot): { onFoot: boolean; by: 'speed_ride' | 'speed_tread' | 'name' } {
  if (isPeloton(w) && w.maxSpeedMps != null) {
    if (w.maxSpeedMps > TREAD_MAX_MPS) return { onFoot: false, by: 'speed_ride' };
    if (isBootcamp(w) && (w.distanceMi ?? 0) > 0) return { onFoot: true, by: 'speed_tread' };
  }
  const type = classifyWorkout(w.name, 'variety');
  return { onFoot: type === 'run' || type === 'walk_hike', by: 'name' };
}

export function isOnFoot(w: Foot): boolean {
  return onFootWhy(w).onFoot;
}

// Only a miles Distance challenge has these choices (Tag and Hunt don't).
export function hasMilesChoices(challenge: Pick<Challenge, 'kind' | 'distanceGoalUnit' | 'distanceSource'>): boolean {
  return challenge.kind === 'distance' && challenge.distanceGoalUnit === 'miles' && challenge.distanceSource !== 'all';
}

export function milesCount(challenge: Pick<Challenge, 'milesOnFoot'>, w: Foot & Pick<WorkoutSample, 'id'>, skips: Set<string>): MilesCount {
  if (skips.has(w.id)) return 'left_out';
  if (challenge.milesOnFoot !== false && !isOnFoot(w)) return 'not_on_foot';
  return 'counts';
}

// "27 mph": a speed in m/s as people say it.
export function mphText(mps: number): string {
  return `${Math.round(mps / 0.44704)} mph`;
}
