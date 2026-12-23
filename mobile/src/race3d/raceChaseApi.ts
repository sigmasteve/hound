import { supabase } from '../lib/supabase';

// The chase in a Most steps race (0471; Steve, Dec 2026, MR5-MR7 on the
// design canvas): each day you chase one person ahead of you; win the day
// head to head and you caught them. It replaces the auto-picked rival.

function client() {
  if (!supabase) throw new Error('Not connected to Hound.');
  return supabase;
}

export interface ChaseResult {
  day: string;
  role: 'chaser' | 'target';
  other: string;
  auto: boolean;
  result: 'caught' | 'held' | 'none';
  mine: number;
  theirs: number;
  bones: number;
}

export interface ChaseState {
  enabled: boolean;
  day: string;
  lastDay: string;
  caughtBones: number;
  heldBones: number;
  myPts: number;
  today: { target: string; auto: boolean; theirPts: number } | null;
  tomorrow: { target: string; auto: boolean } | null;
  canPick: boolean;
  chasers: { id: string; auto: boolean; pts: number }[];
  taggedTomorrow: string[];
  results: ChaseResult[];
  record: { caught: number; held: number };
}

// Null before 0471 has run (the panel falls back to no chase).
export async function getChaseState(challengeId: string): Promise<ChaseState | null> {
  const { data, error } = await client().rpc('race_chase_state', { p_challenge: challengeId });
  if (error || !data) return null;
  const d = data as Record<string, any>;
  if (!d.enabled) return { enabled: false } as ChaseState;
  return {
    enabled: true,
    day: d.day,
    lastDay: d.last_day,
    caughtBones: Number(d.caught_bones ?? 0),
    heldBones: Number(d.held_bones ?? 0),
    myPts: Number(d.my_pts ?? 0),
    today: d.today ? { target: d.today.target, auto: !!d.today.auto, theirPts: Number(d.today.their_pts ?? 0) } : null,
    tomorrow: d.tomorrow ? { target: d.tomorrow.target, auto: !!d.tomorrow.auto } : null,
    canPick: !!d.can_pick,
    chasers: ((d.chasers ?? []) as any[]).map((c) => ({ id: c.id, auto: !!c.auto, pts: Number(c.pts ?? 0) })),
    taggedTomorrow: (d.tagged_tomorrow ?? []) as string[],
    results: ((d.results ?? []) as any[]).map((r) => ({
      day: r.day,
      role: r.role,
      other: r.other,
      auto: !!r.auto,
      result: r.result,
      mine: Number(r.mine ?? 0),
      theirs: Number(r.theirs ?? 0),
      bones: Number(r.bones ?? 0),
    })),
    record: { caught: Number(d.record?.caught ?? 0), held: Number(d.record?.held ?? 0) },
  };
}

export async function pickChase(challengeId: string, target: string): Promise<void> {
  const { error } = await client().rpc('race_chase_pick', { p_challenge: challengeId, p_target: target });
  if (error) throw new Error(error.message);
}

export async function unpickChase(challengeId: string): Promise<void> {
  const { error } = await client().rpc('race_chase_unpick', { p_challenge: challengeId });
  if (error) throw new Error(error.message);
}

export type ChaseNote = 'race3d' | 'race2d' | 'leader' | 'field' | 'sheet' | 'push_open';
const noted = new Set<string>();
export function noteRaceChase(challengeId: string, kind: ChaseNote): void {
  const key = `${challengeId}:${kind}:${new Date().toDateString()}`;
  if (noted.has(key) || !supabase) return;
  noted.add(key);
  supabase.rpc('note_race_chase', { p_challenge: challengeId, p_kind: kind }).then(
    () => {},
    () => {},
  );
}

export interface ChaseOverview {
  config: { enabled: boolean; caught_bones: number; held_bones: number; day_cap: number; push_tagged: boolean; push_result: boolean };
  live_races: number;
  picks_7d: number;
  pickers_7d: number;
  picks_ever: number;
  pickers_ever: number;
  auto_7d: number;
  caught_7d: number;
  held_7d: number;
  none_7d: number;
  caught_picked_7d: number;
  settled_picked_7d: number;
  caught_auto_7d: number;
  settled_auto_7d: number;
  bones_7d: number;
  tagged_pushes_7d: number;
  seen_7d: Record<string, number>;
  most_tagged: { name: string; n: number }[];
}

export async function getChaseOverview(): Promise<ChaseOverview> {
  const { data, error } = await client().rpc('admin_race_chase_overview');
  if (error) throw new Error(error.message);
  return data as ChaseOverview;
}

export async function setChaseConfig(p: Partial<ChaseOverview['config']>): Promise<void> {
  const { error } = await client().rpc('admin_set_race_chase_config', { p });
  if (error) throw new Error(error.message);
}
