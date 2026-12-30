import { supabase } from '../lib/supabase';
import type { MilesMode } from './milesCount';

// Miles challenges (0304_miles_each_and_by_hand.sql): a goal for each person,
// and miles added by hand when the creator allows it, up to the creator's
// cap a person a day, on any day from the first to today (so someone who
// didn't open Hound for days can catch up). The server adds them to the
// day's progress with the phone's own miles. An entry can be changed or
// deleted while the challenge runs.

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireClient().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

const num = (v: unknown) => Number(v ?? 0);

export type MilesActivity = 'walk' | 'jog' | 'run';
export const MILES_ACTIVITIES: { id: MilesActivity; label: string }[] = [
  { id: 'walk', label: 'Walk' },
  { id: 'jog', label: 'Jog' },
  { id: 'run', label: 'Run' },
];

export interface HandMilesEntry {
  id: string;
  day: string;
  activity: MilesActivity;
  miles: number;
  at: string;
  canEdit: boolean;
}

export interface HandMilesState {
  perPerson: boolean;
  goalMi: number | null;
  // Miles a person can add by hand a day; null: hand miles are off.
  cap: number | null;
  // Why miles can't be added right now (off, not joined, over), or null.
  reason: string | null;
  firstDay: string;
  lastDay: string;
  entries: HandMilesEntry[];
  // Your hand miles on each day (YYYY-MM-DD).
  byDay: Record<string, number>;
  // Everyone's hand miles in all, by user id.
  byUser: Record<string, number>;
}

function toState(d: any): HandMilesState {
  const rec = (o: any) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, num(v)]));
  return {
    perPerson: !!d?.per_person,
    goalMi: d?.goal_mi == null ? null : num(d.goal_mi),
    cap: d?.cap == null ? null : num(d.cap),
    reason: d?.reason ?? null,
    firstDay: String(d?.first_day ?? ''),
    lastDay: String(d?.last_day ?? ''),
    entries: ((d?.entries ?? []) as any[]).map((e) => ({
      id: String(e.id),
      day: String(e.day),
      activity: (e.activity as MilesActivity) ?? 'walk',
      miles: num(e.miles),
      at: String(e.at ?? ''),
      canEdit: !!e.can_edit,
    })),
    byDay: rec(d?.by_day),
    byUser: rec(d?.by_user),
  };
}

export async function getHandMiles(challengeId: string): Promise<HandMilesState> {
  return toState(await rpc('hand_miles_state', { p_challenge: challengeId }));
}

export async function addHandMiles(challengeId: string, day: string, activity: MilesActivity, miles: number): Promise<HandMilesState> {
  return toState(await rpc('add_hand_miles', { p_challenge: challengeId, p_day: day, p_activity: activity, p_miles: miles }));
}

export async function updateHandMiles(id: string, day: string, activity: MilesActivity, miles: number): Promise<HandMilesState> {
  return toState(await rpc('update_hand_miles', { p_id: id, p_day: day, p_activity: activity, p_miles: miles }));
}

export async function removeHandMiles(id: string): Promise<HandMilesState> {
  return toState(await rpc('remove_hand_miles', { p_id: id }));
}

// The days you can add to, newest first: today back to the first day.
export function handMilesDays(s: Pick<HandMilesState, 'firstDay' | 'lastDay'>): string[] {
  if (!s.firstDay || !s.lastDay) return [];
  const out: string[] = [];
  const [y, m, d] = s.lastDay.split('-').map(Number);
  const cur = new Date(y, m - 1, d);
  for (let i = 0; i < 400; i++) {
    const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
    if (key < s.firstDay) break;
    out.push(key);
    cur.setDate(cur.getDate() - 1);
  }
  return out;
}

// "3.1" or "3": miles as people write them.
export function milesText(n: number): string {
  return (Math.round(n * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

// What counts (0307): your own workouts left out of a challenge, by the
// workout's id, the creator's on foot / rides too, and the phone's miles for
// days it read workouts on but none counted (an app write of 0 is kept
// as the old number otherwise: 0115).
export async function getWorkoutSkips(challengeId: string): Promise<Set<string>> {
  return new Set((await rpc<string[]>('my_workout_skips', { p_challenge: challengeId })) ?? []);
}

export async function skipWorkout(challengeId: string, workoutId: string, skip: boolean): Promise<Set<string>> {
  return new Set((await rpc<string[]>('skip_challenge_workout', { p_challenge: challengeId, p_key: workoutId, p_skip: skip })) ?? []);
}

export async function setMilesOnFoot(challengeId: string, on: boolean): Promise<boolean> {
  return !!(await rpc<boolean>('set_miles_on_foot', { p_challenge: challengeId, p_on: on }));
}

// 0525: walks, runs and hikes / rides only / both, for everyone.
export async function setMilesCounts(challengeId: string, mode: MilesMode): Promise<MilesMode> {
  return ((await rpc<string>('set_miles_counts', { p_challenge: challengeId, p_mode: mode })) ?? mode) as MilesMode;
}

export async function setMyMilesDays(challengeId: string, days: { day: string; mi: number }[]): Promise<void> {
  if (days.length === 0) return;
  await rpc('set_my_miles_days', { p_challenge: challengeId, p_days: days });
}

export interface MilesOverview {
  milesLive: number;
  perPersonLive: number;
  perPersonEver: number;
  handOnLive: number;
  handOnEver: number;
  handPeopleEver: number;
  handPeople7d: number;
  handEntries7d: number;
  handMiles7d: number;
  handByActivity7d: Record<MilesActivity, number>;
  backfilled7d: number;
  edited7d: number;
  reachedEnded: number;
  inEnded: number;
  onFootLive: number;
  ridesLive: number;
  ridesOnlyLive: number;
  switchedEver: number;
  skipPeopleEver: number;
  skips7d: number;
}

export async function getMilesOverview(): Promise<MilesOverview | null> {
  const { data, error } = await requireClient().rpc('admin_miles_overview');
  if (error || !data) return null;
  const d = data as any;
  return {
    milesLive: num(d.miles_live),
    perPersonLive: num(d.per_person_live),
    perPersonEver: num(d.per_person_ever),
    handOnLive: num(d.hand_on_live),
    handOnEver: num(d.hand_on_ever),
    handPeopleEver: num(d.hand_people_ever),
    handPeople7d: num(d.hand_people_7d),
    handEntries7d: num(d.hand_entries_7d),
    handMiles7d: num(d.hand_miles_7d),
    handByActivity7d: { walk: num(d.hand_by_activity_7d?.walk), jog: num(d.hand_by_activity_7d?.jog), run: num(d.hand_by_activity_7d?.run) },
    backfilled7d: num(d.backfilled_7d),
    edited7d: num(d.edited_7d),
    reachedEnded: num(d.reached_ended),
    inEnded: num(d.in_ended),
    onFootLive: num(d.on_foot_live),
    ridesLive: num(d.rides_live),
    ridesOnlyLive: num(d.rides_only_live),
    switchedEver: num(d.switched_ever),
    skipPeopleEver: num(d.skip_people_ever),
    skips7d: num(d.skips_7d),
  };
}

export function milesSummary(o: MilesOverview): string {
  return `${o.perPersonLive} with a goal each · ${o.handOnLive} take hand miles · ${milesText(o.handMiles7d)} mi by hand this week`;
}
