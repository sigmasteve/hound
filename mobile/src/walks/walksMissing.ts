import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { supabaseChallengesProvider } from '../challenges/supabaseChallenges';
import type { Challenge } from '../challenges/types';
import { noteHealthSync, flushHealthSync } from '../health/syncLog';

// Walks not reaching Hound (Steve, Dec 2026, after a player typed 96 miles
// into December 100 Mile Target with steps syncing every day and not one
// workout ever reaching Hound; NW1-NW6 on the design canvas). A miles
// challenge that counts workouts takes its miles from Health's workouts, so
// someone whose walks never arrive scores nothing. Apple never tells an app
// that Workouts is off for it, and someone who never starts a workout looks
// the same, so the person picks which ("I start a workout" / "I just walk").
// Shown on the challenge (WalksMissingCard) and on Health data's live check.

// Days into the challenge before the card shows: a day or two without a walk
// is ordinary.
export const WALKS_GRACE_DAYS = 3;
// How far back a workout with miles counts as "walks are reaching Hound".
const RECENT_DAYS = 14;
const HIDE_MS = 3 * 86_400_000;

// A miles challenge that counts walks only from workouts: kind 'distance' in
// miles that doesn't count every mile, and not rides only (a ride isn't a
// walk to Record).
export function isWalksOnly(c: Pick<Challenge, 'kind' | 'distanceGoalUnit' | 'distanceSource' | 'milesRidesOnly'>): boolean {
  return c.kind === 'distance' && c.distanceGoalUnit === 'miles' && c.distanceSource !== 'all' && !c.milesRidesOnly;
}

export function isRunning(c: Pick<Challenge, 'startsAt' | 'endsAt'>, now = Date.now()): boolean {
  return new Date(c.startsAt).getTime() <= now && new Date(c.endsAt).getTime() > now;
}

export function daysIn(c: Pick<Challenge, 'startsAt'>, now = Date.now()): number {
  return Math.floor((now - new Date(c.startsAt).getTime()) / 86_400_000);
}

export interface WalksSince {
  walks: number;
  miles: number;
}

// Workouts with miles that reached Hound since `since` (a watch's, an app's
// through Health, or Hound's own recordings; never typed-in ones). Null when
// the read failed, so a failure never shows the card.
export async function walksSince(userId: string, since: Date): Promise<WalksSince | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('workout_history')
    .select('distance_mi')
    .eq('user_id', userId)
    .neq('source', 'manual')
    .gt('distance_mi', 0)
    .gte('occurred_at', since.toISOString())
    .limit(500);
  if (error) return null;
  const rows = (data ?? []) as { distance_mi: number | string | null }[];
  return { walks: rows.length, miles: rows.reduce((s, r) => s + Number(r.distance_mi ?? 0), 0) };
}

export async function hasRecentWalk(userId: string): Promise<boolean | null> {
  const w = await walksSince(userId, new Date(Date.now() - RECENT_DAYS * 86_400_000));
  return w ? w.walks > 0 : null;
}

// ✕ hides the card for 3 days; "I just walk" hides it for that challenge
// for good (Record is the answer, and Add miles stays).
const hideKey = (challengeId: string) => `hound.walks.hide.${challengeId}`;

export async function isHidden(challengeId: string): Promise<boolean> {
  const v = await AsyncStorage.getItem(hideKey(challengeId)).catch(() => null);
  if (!v) return false;
  if (v === 'always') return true;
  return Number(v) > Date.now();
}

export async function hideFor(challengeId: string, how: 'days' | 'always'): Promise<void> {
  await AsyncStorage.setItem(hideKey(challengeId), how === 'always' ? 'always' : String(Date.now() + HIDE_MS)).catch(() => {});
}

// The walks-only challenge to name on Health data, when walks aren't
// arriving: the first running one you're in, past its first days.
export async function walksOnlyChallenge(): Promise<Challenge | null> {
  const all = await supabaseChallengesProvider.listMyChallenges().catch(() => [] as Challenge[]);
  return all.find((c) => isWalksOnly(c) && isRunning(c)) ?? null;
}

// Counted for Admin (Health syncs): where it showed and what was picked.
// reason: '<place>:<what>', place 'card' | 'health_data'; what 'seen',
// 'watch', 'phone', 'hide', 'open_health', 'ask_again', 'record', 'found',
// 'still_none'.
export function noteWalks(place: 'card' | 'health_data' | 'sheet', what: string): void {
  noteHealthSync('walk_prompt', `${place}:${what}`.slice(0, 40));
  void flushHealthSync();
}
