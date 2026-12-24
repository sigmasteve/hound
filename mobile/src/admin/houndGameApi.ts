import { supabase } from '../lib/supabase';

// The hound game's numbers and levels for Admin (0486_hound_game.sql). The
// game itself is another app (sigmasteve/hound-game).

export interface HoundGameLevel {
  id: string;
  name: string;
  sort: number;
  // null: a new deal each day.
  seed: number | null;
  moves: number;
  maxScore: number;
  minSeconds: number;
  enabled: boolean;
  players: number;
  runs: number;
  wins: number;
  avg: number | null;
  top: number | null;
}

export interface HoundGameOverview {
  players: number;
  today: number;
  week: number;
  madeHere: number;
  madeHereHound: number;
  scored: number;
  runs7d: number;
  wins7d: number;
  cameBack7d: number;
  levels: HoundGameLevel[];
}

export async function getHoundGameOverview(): Promise<HoundGameOverview> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { data: d, error } = await supabase.rpc('admin_hg_overview');
  if (error) throw new Error(error.message);
  return {
    players: d.players,
    today: d.today,
    week: d.week,
    madeHere: d.made_here,
    madeHereHound: d.made_here_hound,
    scored: d.scored,
    runs7d: d.runs_7d,
    wins7d: d.wins_7d,
    cameBack7d: d.came_back_7d,
    levels: (d.levels ?? []).map((l: any) => ({
      id: l.id,
      name: l.name,
      sort: l.sort,
      seed: l.seed,
      moves: l.moves,
      maxScore: l.max_score,
      minSeconds: l.min_seconds,
      enabled: l.enabled,
      players: l.players,
      runs: l.runs,
      wins: l.wins,
      avg: l.avg,
      top: l.top,
    })),
  };
}

export async function setHoundGameLevel(
  l: Pick<HoundGameLevel, 'id' | 'name' | 'sort' | 'seed' | 'moves' | 'maxScore' | 'minSeconds' | 'enabled'>
): Promise<void> {
  if (!supabase) throw new Error('No connection to Hound.');
  const { error } = await supabase.rpc('admin_hg_set_level', {
    p_id: l.id,
    p_name: l.name,
    p_sort: l.sort,
    p_seed: l.seed,
    p_moves: l.moves,
    p_max_score: l.maxScore,
    p_min_seconds: l.minSeconds,
    p_enabled: l.enabled,
  });
  if (error) throw new Error(error.message);
}

// The fold's one line on Overview.
export function houndGameSummary(o: HoundGameOverview): string {
  if (o.players === 0) return 'Nobody has signed in yet';
  return `${o.today} in today · ${o.week} this week · ${o.madeHere} signed up there`;
}
