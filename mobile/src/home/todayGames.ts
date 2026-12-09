import { supabase } from '../lib/supabase';

// Your games on Today, your way (0356; Steve, Dec 2026: four Pinballs
// looked the same, and "I want to be able to also UNPIN from today, from
// this same screen"; options A + C + D of the mock-up row "Your games on
// Today", claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Per challenge:
// hidden from Today, its place in your order, and for a game of two who you
// play (the icon's face and name).

export interface TodayGamePref {
  id: string;
  hidden: boolean;
  pos: number | null;
  vs: { name: string; initials: string } | null;
}

export async function getMyTodayGames(): Promise<Map<string, TodayGamePref>> {
  const out = new Map<string, TodayGamePref>();
  if (!supabase) return out;
  const { data, error } = await supabase.rpc('my_today_games');
  // Before 0356 has run: every game shown, the default order, no faces.
  if (error || !Array.isArray(data)) return out;
  for (const r of data as any[]) {
    out.set(String(r.id), {
      id: String(r.id),
      hidden: !!r.hidden,
      pos: r.pos == null ? null : Number(r.pos),
      vs: r.vs && r.vs.name ? { name: String(r.vs.name), initials: String(r.vs.initials ?? '') } : null,
    });
  }
  return out;
}

export async function setTodayGameHidden(id: string, hidden: boolean): Promise<void> {
  if (!supabase) throw new Error('No connection.');
  const { error } = await supabase.rpc('set_today_game_hidden', { p_challenge: id, p_hidden: hidden });
  if (error) throw new Error(/set_today_game_hidden/.test(error.message) ? 'Hiding games from Today is on its way.' : error.message);
}

export async function setTodayGameOrder(ids: string[]): Promise<void> {
  if (!supabase) throw new Error('No connection.');
  const { error } = await supabase.rpc('set_today_game_order', { p_ids: ids });
  if (error) throw new Error(/set_today_game_order/.test(error.message) ? 'Your own order is on its way.' : error.message);
}

// The first word of a name, for under a small icon ("Ron", not "Ron Smith").
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

// Your games in Today's order: the pinned one first, then your own order
// (the games you placed, top to bottom), then the rest as they came (turns
// first, then the others). Hidden ones are left out.
export function orderGames<T extends { id: string }>(games: T[], prefs: Map<string, TodayGamePref>, pinnedId: string | null): T[] {
  const shown = games.filter((g) => !prefs.get(g.id)?.hidden);
  const rank = (g: T, i: number) => {
    if (g.id === pinnedId) return -1e9;
    const p = prefs.get(g.id)?.pos;
    return p != null ? p - 1e6 : i;
  };
  return shown
    .map((g, i) => ({ g, k: rank(g, i) }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.g);
}

// ── What's new on Today ──
//
// Steve, Dec 2026: "think of a guided flow that can show new and existing
// users how to use this section ... Let's do that for any major changes to
// the Today screen." Each change gets a short tour here, shown once to
// everyone who had Today before it (a new account's first tour carries its
// steps instead, and covers it). Add new ones at the end; never reuse an id.

export interface WhatsNewTour {
  id: string;
  // TodayTour steps: the key is a part of Today that reports where it is.
  steps: { key: string; text: string }[];
}

export const WHATS_NEW: WhatsNewTour[] = [
  {
    id: 'games-2026-12',
    steps: [
      { key: 'gamesRow', text: 'Your games show who you’re playing now. Swipe the row to see all of them.' },
      { key: 'gamesFirst', text: 'Hold any game to pin it, hide it from Today, quiet it, or play.' },
      { key: 'gamesHead', text: 'Tap Your games to unpin, hide, or drag them into your own order.' },
    ],
  },
];

// The steps a new account's first tour adds for each tour (so it covers it).
export const FIRST_TOUR_EXTRAS: { key: string; text: string; covers: string }[] = [
  { key: 'gamesFirst', text: 'Hold any game to pin it, hide it from Today, or quiet it.', covers: 'games-2026-12' },
];

export async function getWhatsNew(): Promise<string[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('my_today_whats_new', { p_tours: WHATS_NEW.map((t) => t.id) });
  if (error || !Array.isArray(data)) return [];
  return data as string[];
}

export function noteWhatsNew(tour: string, what: 'shown' | 'done' | 'skip' | 'covered', step?: number): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_today_whats_new', { p_tour: tour, p_what: what, p_step: step ?? null })).catch(() => {});
}

// Admin → Overview → Status → Your games on Today.
export interface TodayGamesOverview {
  hidingPeople: number;
  hiddenGames: number;
  orderedPeople: number;
  hold7d: number;
  holdPeople7d: number;
  unpin7d: number;
  order7d: number;
  tours: { tour: string; shown: number; done: number; skipped: number; covered: number }[];
}
export async function getTodayGamesOverview(): Promise<TodayGamesOverview> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_today_games_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Record<string, any>;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    hidingPeople: n(d.hiding_people),
    hiddenGames: n(d.hidden_games),
    orderedPeople: n(d.ordered_people),
    hold7d: n(d.hold_7d),
    holdPeople7d: n(d.hold_people_7d),
    unpin7d: n(d.unpin_7d),
    order7d: n(d.order_7d),
    tours: ((d.tours ?? []) as any[]).map((t) => ({ tour: String(t.tour), shown: n(t.shown), done: n(t.done), skipped: n(t.skipped), covered: n(t.covered) })),
  };
}
export function todayGamesSummary(o: TodayGamesOverview): string {
  const t = o.tours.find((x) => x.tour === WHATS_NEW[WHATS_NEW.length - 1].id);
  return `${o.hidingPeople} hiding games · ${o.holdPeople7d} held one this week${t ? ` · tour seen ${t.shown + t.covered}` : ''}`;
}
