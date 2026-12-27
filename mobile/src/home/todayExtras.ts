import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import type { CollapsibleSection } from './sectionOpen';

// Customize Today (0278, the streamlining, Steve Nov 2026): Today opens
// on the basics, and the extras are switches here, off for everyone until
// they turn one on. The one line at the top (0283) was on until turned
// off; since 0342 (Steve, Dec 2026: "the Today page has too many words")
// it's off until turned on, like the rest. Saved per account on the server, with a copy on the
// phone so Today doesn't wait for it (and works offline).
// water_big isn't a switch: it's Customize Today's "Water on Your day"
// choice (0318, Steve, Dec 2026): the big panel with the glass instead of
// the slim row. People who had a water goal before it got it on.
export type TodayExtra = 'one_line' | 'week' | 'rank' | 'journey' | 'goals_card' | 'fasting_card' | 'holiday' | 'hound_top' | 'board_high' | 'water_big' | 'close_daily' | 'keep_open';
export type TodayExtras = Record<TodayExtra, boolean>;

// keep_open isn't in the list either: it's Order on Today's "Keep them open"
// (0424; off by default, so every section starts closed each morning; 0400's
// close_daily, the old way round, is no longer read).
export const TODAY_EXTRAS: { id: Exclude<TodayExtra, 'water_big' | 'close_daily' | 'keep_open'>; label: string; detail: string }[] = [
  { id: 'one_line', label: 'Your day in one line', detail: 'The sentence at the top, with links.' },
  { id: 'week', label: 'Week in review', detail: 'Last week’s recap, Monday until Tuesday noon.' },
  { id: 'rank', label: 'Move rank', detail: 'Where today’s steps and Move points put you among your friends.' },
  { id: 'journey', label: 'Journey', detail: 'Your Journey’s next stop, when you’re on one.' },
  { id: 'goals_card', label: 'Goals card', detail: 'Swipe Your day sideways to the Goals card: your goals as rings or hound trails.' },
  { id: 'fasting_card', label: 'Fasting card', detail: 'Swipe Your day sideways to the full fasting card.' },
  { id: 'holiday', label: 'Holiday decorations', detail: 'The countdown, the trims and the falling snow.' },
  { id: 'hound_top', label: 'Your hound at the top', detail: 'Its strip above Up next instead of at the bottom.' },
  // 0360's "Move board higher" (board_high) is now Customize Today's Order on
  // Today (0400); the key still sets the order until one is saved.
];

// Before anything's saved: every extra off, the one line too (0342).
export const NO_EXTRAS: TodayExtras = { one_line: false, week: false, rank: false, journey: false, goals_card: false, fasting_card: false, holiday: false, hound_top: false, board_high: false, water_big: false, close_daily: false, keep_open: false };

const KEY = 'today:extras';
let cache: TodayExtras | null = null;

// The order of Today's three sections under Your day (0400; Steve, Dec 2026:
// "customize today - should allow us to move those 3 sections around (higher
// or lower)"), saved with the extras for the account (today_prefs.order). Until
// one is saved: the Move board first if 0360's "Move board higher" was on.
export type SectionOrder = CollapsibleSection[];
const SECTIONS: CollapsibleSection[] = ['hound', 'move', 'games'];
let order: SectionOrder | null = null;
const orderListeners = new Set<(o: SectionOrder | null) => void>();
function cleanOrder(raw: unknown): SectionOrder | null {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).order : null;
  if (!Array.isArray(o) || o.length !== 3) return null;
  return SECTIONS.every((k) => o.includes(k)) ? (o as SectionOrder) : null;
}
function publishOrder(o: SectionOrder | null) {
  order = o;
  orderListeners.forEach((l) => l(o));
}
export function defaultSectionOrder(e: TodayExtras): SectionOrder {
  return e.board_high ? ['move', 'hound', 'games'] : ['hound', 'move', 'games'];
}
let cacheUser: string | null = null;
const listeners = new Set<(e: TodayExtras) => void>();

function clean(raw: unknown): TodayExtras {
  const out = { ...NO_EXTRAS };
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(out) as TodayExtra[]) {
      const v = (raw as Record<string, unknown>)[k];
      if (typeof v === 'boolean') out[k] = v;
    }
  }
  return out;
}

function publish(e: TodayExtras) {
  cache = e;
  listeners.forEach((l) => l(e));
}

async function userId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  return data.session?.user.id ?? null;
}

// The phone's copy first, then the server's.
export async function loadTodayExtras(): Promise<TodayExtras> {
  const uid = await userId();
  if (uid !== cacheUser) {
    cacheUser = uid;
    cache = null;
  }
  if (!cache && uid) {
    const kept = await AsyncStorage.getItem(`${KEY}:${uid}`).catch(() => null);
    if (kept) {
      try {
        const k = JSON.parse(kept);
        publish(clean(k));
        publishOrder(cleanOrder(k));
      } catch {
        // A bad copy: the server's answer replaces it.
      }
    }
  }
  if (supabase && uid) {
    const { data, error } = await supabase.rpc('my_today_prefs');
    if (!error) {
      const e = clean(data);
      publish(e);
      publishOrder(cleanOrder(data));
      AsyncStorage.setItem(`${KEY}:${uid}`, JSON.stringify({ ...e, order })).catch(() => {});
    }
  }
  return cache ?? NO_EXTRAS;
}

export async function setTodayExtra(id: TodayExtra, on: boolean): Promise<void> {
  const before = cache ?? NO_EXTRAS;
  const next = { ...before, [id]: on };
  publish(next);
  const uid = await userId();
  if (uid) AsyncStorage.setItem(`${KEY}:${uid}`, JSON.stringify({ ...next, order })).catch(() => {});
  if (!supabase) return;
  const { error } = await supabase.rpc('set_today_prefs', { p_prefs: next });
  if (error) {
    publish(before);
    if (uid) AsyncStorage.setItem(`${KEY}:${uid}`, JSON.stringify(before)).catch(() => {});
    throw new Error('Couldn’t save that. Try again in a moment.');
  }
}

// Move one of the three sections up (-1) or down (+1); saved with the extras.
export async function moveSection(k: CollapsibleSection, by: -1 | 1): Promise<void> {
  const extras = cache ?? NO_EXTRAS;
  const before = order;
  const cur = [...(order ?? defaultSectionOrder(extras))];
  const i = cur.indexOf(k);
  const j = i + by;
  if (i < 0 || j < 0 || j >= cur.length) return;
  [cur[i], cur[j]] = [cur[j], cur[i]];
  publishOrder(cur);
  const uid = await userId();
  if (uid) AsyncStorage.setItem(`${KEY}:${uid}`, JSON.stringify({ ...extras, order: cur })).catch(() => {});
  if (!supabase) return;
  const { error } = await supabase.rpc('set_today_prefs', { p_prefs: { ...extras, order: cur } });
  if (error) {
    publishOrder(before);
    throw new Error('Couldn’t save that. Try again in a moment.');
  }
}

export function useSectionOrder(): SectionOrder {
  const extras = useTodayExtras();
  const [o, setO] = useState<SectionOrder | null>(order);
  useEffect(() => {
    orderListeners.add(setO);
    return () => {
      orderListeners.delete(setO);
    };
  }, []);
  return o ?? defaultSectionOrder(extras);
}

// All off until loaded, so nothing extra flashes in and then goes.
export function useTodayExtras(): TodayExtras {
  const [e, setE] = useState<TodayExtras>(cache ?? NO_EXTRAS);
  useEffect(() => {
    listeners.add(setE);
    loadTodayExtras().catch(() => {});
    return () => {
      listeners.delete(setE);
    };
  }, []);
  return e;
}

// Your day's taps, opening Customize Today, Up next's button and Play
// your turns (0279), for Admin's numbers.
export type TodayTap =
  | 'steps'
  | 'fasting'
  | 'move'
  | 'water'
  | 'customize'
  | 'upnext'
  | 'play_start'
  | 'play_turn'
  | 'play_done'
  | 'play_stop'
  // 0281: Try this and the hound strip.
  | 'try_seen'
  | 'try_open'
  | 'try_join'
  | 'try_dismiss'
  | 'hound_strip'
  // 0283: Today's one line: its links, and the hound saying it.
  | 'line_steps'
  | 'line_fast'
  | 'line_games'
  | 'line_starter'
  | 'line_streak'
  | 'line_hound'
  | 'line_spoken'
  // 0287: the Goals card, showing (once a day) and tapped.
  | 'goals_card_seen'
  | 'goals_card'
  // 0315: Your day's Breathless minutes row.
  | 'breathless'
  // 0322: the Move ring while a walk is recording (showing, and tapped).
  | 'recording_seen'
  | 'recording'
  // 0328: Fetch Trail on the Hound card.
  | 'fetch_trail'
  | 'bone_pile'
  | 'pup_up'
  | 'daily_sniff'
  // 0356: Your games' hold menu, Unpin, and a drag in the sheet.
  | 'games_hold'
  | 'games_unpin'
  | 'games_order'
  // 0357: holding a Your day ring, and the shortcut picked.
  | 'ring_hold_steps'
  | 'ring_hold_fasting'
  | 'ring_hold_move'
  | 'ring_record'
  | 'ring_recording'
  | 'ring_reps'
  | 'ring_log'
  | 'ring_move'
  | 'ring_fast_start'
  | 'ring_fast_end'
  | 'ring_fasting'
  | 'ring_goals'
  | 'ring_rank'
  | 'ring_stats'
  // 0400: a section on Today opened or closed by its label.
  | 'section_open_hound'
  | 'section_open_move'
  | 'section_open_games'
  | 'section_close_hound'
  | 'section_close_move'
  | 'section_close_games'
  // 0406: the Training card.
  | 'section_open_train'
  | 'section_close_train'
  // 0411: the Rivalry card.
  | 'section_open_rivalry'
  | 'section_close_rivalry'
  // 0439: the Pair streak card.
  | 'section_open_pair'
  | 'section_close_pair';

export function noteTodayTap(what: TodayTap): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_today_tap', { p_what: what })).catch(() => {});
}
