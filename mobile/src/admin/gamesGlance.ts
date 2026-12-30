import { supabase } from '../lib/supabase';

// Admin → Games → At a glance (0528_admin_games_glance.sql): one row a game
// from its play table. Read once and shared, so the table and every game's
// card show the same numbers.
export interface GameGlance {
  game: string;
  label: string;
  ever: number;
  week: number;
  prevWeek: number;
  playsWeek: number;
  newWeek: number;
  backWeek: number;
  lastDay: string | null;
  where: { global: number; club: number; community: number; friends: number; own: number };
}
export interface GamesGlance {
  day: string;
  games: GameGlance[];
}

let cached: { at: number; p: Promise<GamesGlance> } | null = null;

export function getGamesGlance(fresh = false): Promise<GamesGlance> {
  if (!fresh && cached && Date.now() - cached.at < 5 * 60_000) return cached.p;
  const p = load();
  cached = { at: Date.now(), p };
  p.catch(() => {
    if (cached?.p === p) cached = null;
  });
  return p;
}

async function load(): Promise<GamesGlance> {
  if (!supabase) throw new Error('Not connected to Hound.');
  const { data, error } = await supabase.rpc('admin_games_glance');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    day: String(d.day ?? ''),
    games: ((d.games ?? []) as any[]).map((g) => ({
      game: String(g.game),
      label: String(g.label),
      ever: n(g.ever),
      week: n(g.week),
      prevWeek: n(g.prev_week),
      playsWeek: n(g.plays_week),
      newWeek: n(g.new_week),
      backWeek: n(g.back_week),
      lastDay: g.last_day ?? null,
      where: {
        global: n(g.where?.global),
        club: n(g.where?.club),
        community: n(g.where?.community),
        friends: n(g.where?.friends),
        own: n(g.where?.own),
      },
    })),
  };
}


// The change against the week before, for a person count.
export function weekChange(g: GameGlance): number {
  return g.week - g.prevWeek;
}
