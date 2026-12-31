import { supabase } from '../lib/supabase';
import type { ChallengeKind } from '../challenges/types';
import type { GlobalChallenge } from '../challenges/globalChallenges';
import { localDayKey } from '../fasting/fasting';

// Try this (0281, the streamlining's third part): an invitation on Today to a
// Global challenge. Since Dec 31 2026 it's only Admin's two On Today slots, in
// their order (Steve: "full control ... Not an algorithm"; todaySlots in
// yard3d/yardGlobals.ts). Not now hides it for the day, and three times for a
// week. The full list is on Games → Join, grouped.

export type GlobalGroup = 'races' | 'sports' | 'games' | 'habits';

export const GLOBAL_GROUPS: { id: GlobalGroup; title: string }[] = [
  { id: 'races', title: 'Step races' },
  { id: 'sports', title: 'Sports' },
  { id: 'games', title: 'Board & casino games' },
  { id: 'habits', title: 'Fitness habits' },
];

const GROUP_OF: Record<ChallengeKind, GlobalGroup> = {
  steps: 'races',
  distance: 'races',
  journey: 'races',
  hunt: 'races',
  tag: 'races',
  golf: 'sports',
  derby: 'sports',
  shootout: 'sports',
  football: 'sports',
  bowling: 'sports',
  ramproll: 'games',
  pinball: 'games',
  range: 'sports',
  puttputt: 'sports',
  breakaway: 'sports',
  nets: 'sports',
  threept: 'sports',
  dunk: 'sports',
  bout: 'sports',
  titlebout: 'sports',
  soccer: 'sports',
  cricket: 'sports',
  baseball: 'sports',
  hoops: 'sports',
  horse: 'sports',
  rally: 'sports',
  bullseye: 'sports',
  longshot: 'sports',
  bingo: 'games',
  houndopoly: 'games',
  slots: 'games',
  craps: 'games',
  roulette: 'games',
  chess: 'games',
  tictacgo: 'games',
  packs: 'games',
  doors: 'games',
  streak: 'habits',
  seventyfive: 'habits',
  checklist: 'habits',
};

export function globalGroup(kind: ChallengeKind): GlobalGroup {
  return GROUP_OF[kind] ?? 'games';
}

export interface TryThisState {
  hiddenUntil: string | null;
  playedKinds: string[];
}

export async function getTryThis(): Promise<TryThisState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_try_this');
  if (error || !data) return null;
  const d = data as { hidden_until: string | null; played_kinds: string[] | null };
  return { hiddenUntil: d.hidden_until ?? null, playedKinds: d.played_kinds ?? [] };
}

export async function tryThisNotNow(): Promise<{ hiddenUntil: string | null }> {
  if (!supabase) return { hiddenUntil: null };
  const { data, error } = await supabase.rpc('try_this_not_now');
  if (error) throw new Error(error.message);
  return { hiddenUntil: (data as { hidden_until: string | null } | null)?.hidden_until ?? null };
}
