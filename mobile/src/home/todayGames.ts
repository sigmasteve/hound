import { slotLate, takeSlot } from './dailySlot';
import type { TabKind } from '../tabs/tabColors';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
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
// steps instead, and covers it). Add new ones at the end, unless one should
// come first (the list's order is the order they show); never reuse an id.

export interface WhatsNewTour {
  id: string;
  // TodayTour steps: the key is a part of Today that reports where it is.
  // On a tour of the tab bar (`onTabs`), the key is 'tab:<id>' (tabs/tabRects.ts)
  // and a step can have a title and chips (tabs/TabsTour.tsx).
  steps: { key: string; text: string; title?: string; chips?: { label: string; kind: TabKind }[] }[];
  // Points at the tab bar, not Today's parts: shown over the whole window.
  onTabs?: boolean;
  // Only for someone with two games or more (it's about the Your games row).
  needsGames?: boolean;
  // Tours of one group show as one (tabMerged below).
  group?: 'tabs';
}

export const WHATS_NEW: WhatsNewTour[] = [
  {
    // The five tabs (Steve, Dec 2026: "Let's do a what's new tour"; Tour1-Tour3
    // on the design canvas). First in the list, so it's the next one anyone
    // who knew the old tabs sees.
    id: 'tabs-2026-12',
    group: 'tabs',
    onTabs: true,
    steps: [
      {
        key: 'tab:move',
        title: 'Move and Fasting have their own tab',
        text: 'Record a walk, count reps, log a workout, Goals and Stats. Your fast is on its other side: flip Move | Fasting at the top.',
        chips: [
          { label: '⚡ Move', kind: 'move' },
          { label: '⏱ Fast', kind: 'fast' },
        ],
      },
      {
        key: 'tab:together',
        title: 'Friends and Clubs are one tab',
        text: 'Together holds Friends, Clubs, Community challenges and Pack Activities. And Challenges is called Games now.',
        chips: [
          { label: 'Friends', kind: 'together' },
          { label: 'Clubs', kind: 'together' },
          { label: 'Community', kind: 'together' },
          { label: 'Pack', kind: 'together' },
          { label: '🏆 Games', kind: 'games' },
        ],
      },
      {
        key: 'tab:hound',
        title: 'You is now Hound',
        text: 'Your hound, its level and XP, your Bones and what feeds it today. Badges, your look and Settings are there too.',
        chips: [
          { label: 'Level & XP', kind: 'hound' },
          { label: '🦴 Bones', kind: 'hound' },
          { label: 'Badges', kind: 'hound' },
          { label: 'Settings', kind: 'hound' },
        ],
      },
    ],
  },
  {
    // Invites you can't miss (Dec 2026, Inv1-Inv5 on the design canvas): the
    // Games tab's count, Playing | Start | Join and the medal chip, and the
    // club games on Together. Today's Needs you card shows itself.
    id: 'invites-2026-12',
    group: 'tabs',
    onTabs: true,
    steps: [
      {
        key: 'tab:games',
        title: 'A red count when you’re invited',
        text: 'Games counts what you could join: invites and new games in your clubs, first on Playing with Join. Start has every game; your medals sit by the title.',
        chips: [
          { label: 'Playing', kind: 'games' },
          { label: 'Start', kind: 'games' },
          { label: 'Join', kind: 'games' },
          { label: '🏅 Medals', kind: 'games' },
        ],
      },
      {
        key: 'tab:together',
        title: 'Your clubs’ new games',
        text: 'A game started in one of your clubs shows at the top of Clubs with Join, and NEW on the club’s page.',
        chips: [
          { label: 'Clubs', kind: 'together' },
          { label: 'NEW', kind: 'together' },
        ],
      },
    ],
  },
  {
    // Together is people, Games is challenges (0434, TP1-TP5 on the design
    // canvas): Friends, Clubs and Meet ups; community challenges in Games.
    id: 'together-2026-12',
    group: 'tabs',
    onTabs: true,
    steps: [
      {
        key: 'tab:together',
        title: 'Together is your people',
        text: 'Friends, Clubs and Meet ups (Pack Activities: moving together, live). One line under each says what it is.',
        chips: [
          { label: 'Friends', kind: 'together' },
          { label: 'Clubs', kind: 'together' },
          { label: 'Meet ups', kind: 'together' },
        ],
      },
      {
        key: 'tab:games',
        title: 'Every challenge is in Games',
        text: 'Community challenges, open to anyone with a code, are in Games → Join now, with a red count when there are new ones.',
        chips: [
          { label: 'Join', kind: 'games' },
          { label: 'Community', kind: 'games' },
        ],
      },
    ],
  },
  {
    id: 'games-2026-12',
    needsGames: true,
    steps: [
      { key: 'gamesRow', text: 'Your games show who you’re playing now. Swipe the row to see all of them.' },
      { key: 'gamesFirst', text: 'Hold any game to pin it, hide it from Today, quiet it, or play.' },
      { key: 'gamesHead', text: 'Tap the number by Your games to unpin, hide, or drag them into your own order.' },
    ],
  },
  {
    // 0357: hold a Your day ring for its shortcuts.
    id: 'rings-2026-12',
    steps: [{ key: 'day', text: 'Hold a ring for shortcuts: hold Move to record a walk or count reps, hold Fasting to start or end a fast.' }],
  },
  {
    // 0359: the Move board on Today (only once Admin turns it on, since the
    // card has to be there for the tour to point at it).
    id: 'board-2026-12',
    steps: [{ key: 'board', text: 'New: your Move board. Each morning, collect Bones for yesterday’s place, then see who to pass today.' }],
  },
  {
    // 0400: the sections under Your day open and close by their label, in
    // the order set in Customize Today.
    id: 'sections-2026-12',
    steps: [{ key: 'hound', text: 'Today is tidier: tap a label to open a section, tap it again to close it. Customize Today moves them up or down.' }],
  },
];

// The steps a new account's first tour adds for each tour (so it covers it).
// `after`: the first tour's step it follows.
export const FIRST_TOUR_EXTRAS: { key: string; text: string; covers: string; after: 'day' | 'games' }[] = [
  { key: 'day', text: 'Hold any ring for shortcuts, like recording a walk or starting a fast.', covers: 'rings-2026-12', after: 'day' },
  { key: 'gamesFirst', text: 'Hold any game to pin it, hide it from Today, or quiet it.', covers: 'games-2026-12', after: 'games' },
  { key: 'games', text: 'Tap a section’s label to open or close it. Customize Today moves them up or down.', covers: 'sections-2026-12', after: 'games' },
];

// One a day, shared with Today's pop-ups (home/dailySlot.ts; Steve, Dec 2026:
// "limit things by days, not open or bringing to the foreground"). A tour
// takes the day's slot once this open's pop-ups have had their chance.
let awayFromFront = false;
const openListeners = new Set<() => void>();
AppState.addEventListener('change', (state) => {
  if (state === 'background') awayFromFront = true;
  else if (state === 'active' && awayFromFront) {
    awayFromFront = false;
    openListeners.forEach((f) => f());
  }
});
// May this tour show now? Yes if the day's slot is free, or already its.
export function whatsNewTurn(id: string): boolean {
  return slotLate(id);
}
export function markWhatsNewShown(id: string): void {
  takeSlot(id);
}
// A new open: Today looks again for a tour waiting.
export function useWhatsNewOpen(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const f = () => setN((x) => x + 1);
    openListeners.add(f);
    return () => {
      openListeners.delete(f);
    };
  }, []);
  return n;
}

// The three tab tours (the five tabs, invites, Together) as one (Steve, Dec
// 2026, one a day: three tab tours would have taken three days). Move and
// Hound only while the five tabs' tour is still to see; Games and Together
// say what all three said.
export function tabMerged(pending: string[]): WhatsNewTour['steps'] {
  const tabs = WHATS_NEW.find((t) => t.id === 'tabs-2026-12')!;
  const step = (k: string) => tabs.steps.find((st) => st.key === k)!;
  const first = pending.includes('tabs-2026-12');
  return [
    ...(first ? [step('tab:move')] : []),
    {
      key: 'tab:games',
      title: first ? 'Challenges is called Games now' : 'Every game is in Games',
      text: 'Playing, Start and Join, with a red count when you’re invited or a club game starts. Community challenges are in Join; your medals sit by the title.',
      chips: [
        { label: 'Playing', kind: 'games' },
        { label: 'Start', kind: 'games' },
        { label: 'Join', kind: 'games' },
        { label: '🏅 Medals', kind: 'games' },
      ],
    },
    {
      key: 'tab:together',
      title: 'Together is your people',
      text: 'Friends, Clubs and Meet ups (Pack Activities). A new game in one of your clubs shows at the top of Clubs with Join.',
      chips: [
        { label: 'Friends', kind: 'together' },
        { label: 'Clubs', kind: 'together' },
        { label: 'Meet ups', kind: 'together' },
      ],
    },
    ...(first ? [step('tab:hound')] : []),
  ];
}

// A tour's steps, and the ids it settles, given the tours still to see.
export function tourFor(tour: WhatsNewTour, pending: string[]): { steps: WhatsNewTour['steps']; ids: string[] } {
  if (!tour.group) return { steps: tour.steps, ids: [tour.id] };
  const ids = WHATS_NEW.filter((t) => t.group === tour.group && pending.includes(t.id)).map((t) => t.id);
  return { steps: tabMerged(pending), ids: ids.length > 0 ? ids : [tour.id] };
}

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
  // 0357: holding a Your day ring, by ring, and the shortcuts picked.
  ringHolds7d: { steps: number; fasting: number; move: number };
  ringHoldPeople7d: number;
  ringActions7d: { action: string; n: number }[];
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
    ringHolds7d: { steps: n(d.ring_holds_7d?.steps), fasting: n(d.ring_holds_7d?.fasting), move: n(d.ring_holds_7d?.move) },
    ringHoldPeople7d: n(d.ring_hold_people_7d),
    ringActions7d: ((d.ring_actions_7d ?? []) as any[]).map((x) => ({ action: String(x.action), n: n(x.n) })),
    tours: ((d.tours ?? []) as any[]).map((t) => ({ tour: String(t.tour), shown: n(t.shown), done: n(t.done), skipped: n(t.skipped), covered: n(t.covered) })),
  };
}
export function todayGamesSummary(o: TodayGamesOverview): string {
  return `${o.hidingPeople} hiding games · ${o.holdPeople7d} held a game · ${o.ringHoldPeople7d} held a ring this week`;
}
