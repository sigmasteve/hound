import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { BoardRow } from '../rank/moveBoardApi';

// Weekly leagues (0440; Back3-Back4 on the design canvas): the Move board in
// leagues of about 30, Monday to Sunday on Move points. Top 5 move up a tier,
// bottom 5 (and anyone with no Move points all week) down. Off until Admin
// turns it on: before then, or before 0440 has run, every read says off.

export const TIERS = [
  { tier: 1, name: 'Bronze', emoji: '🥉', color: '#c27c45' },
  { tier: 2, name: 'Silver', emoji: '🥈', color: '#9aa6b5' },
  { tier: 3, name: 'Gold', emoji: '🥇', color: '#e0a92a' },
  { tier: 4, name: 'Platinum', emoji: '💠', color: '#4fb8c9' },
  { tier: 5, name: 'Diamond', emoji: '💎', color: '#7a8cff' },
] as const;
export const tierOf = (t: number) => TIERS[Math.max(1, Math.min(5, t)) - 1];

export type LeagueRow = BoardRow & { zone: 'up' | 'down' | null };
export type LeagueGap = { kind: 'up' | 'next' | 'safe' | 'lead'; name: string; points: number; walk: string | null };
export type LeagueMoment = {
  week: string;
  weekNo: number;
  tier: number;
  nextTier: number;
  result: 'up' | 'stay' | 'down';
  place: number;
  people: number;
  total: number;
  bones: number;
};
export type LeagueHistory = { week: string; tier: number; place: number; people: number; result: 'up' | 'stay' | 'down' };
export type League = {
  on: true;
  week: string;
  weekNo: number;
  daysLeft: number;
  tier: number;
  people: number;
  up: number;
  down: number;
  me: { place: number; total: number };
  rows: LeagueRow[];
  gap: LeagueGap | null;
  moment: LeagueMoment | null;
  bones: { up: number; place: Record<string, number> };
  history: LeagueHistory[];
};
export type LeagueState = { on: false } | League;

type Row = Record<string, any>;

function parseRow(r: Row): LeagueRow {
  return {
    place: Number(r.place) || 0,
    name: String(r.name ?? ''),
    initial: String(r.initial ?? '?'),
    hound: !!r.hound,
    me: !!r.me,
    country: r.country ?? null,
    total: Number(r.total) || 0,
    zone: r.zone === 'up' || r.zone === 'down' ? r.zone : null,
  };
}

function parse(d: Row | null): LeagueState {
  if (!d || !d.on) return { on: false };
  const m = d.moment as Row | null;
  return {
    on: true,
    week: String(d.week),
    weekNo: Number(d.week_no) || 0,
    daysLeft: Number(d.days_left) || 0,
    tier: Number(d.tier) || 1,
    people: Number(d.people) || 0,
    up: Number(d.up) || 0,
    down: Number(d.down) || 0,
    me: { place: Number(d.me?.place) || 0, total: Number(d.me?.total) || 0 },
    rows: ((d.rows ?? []) as Row[]).map(parseRow),
    gap: d.gap
      ? { kind: d.gap.kind, name: String(d.gap.name ?? ''), points: Number(d.gap.points) || 0, walk: d.gap.walk ?? null }
      : null,
    moment: m
      ? {
          week: String(m.week),
          weekNo: Number(m.week_no) || 0,
          tier: Number(m.tier) || 1,
          nextTier: Number(m.next_tier) || 1,
          result: m.result,
          place: Number(m.place) || 0,
          people: Number(m.people) || 0,
          total: Number(m.total) || 0,
          bones: Number(m.bones) || 0,
        }
      : null,
    bones: { up: Number(d.bones?.up) || 0, place: (d.bones?.place ?? {}) as Record<string, number> },
    history: ((d.history ?? []) as Row[]).map((h) => ({
      week: String(h.week),
      tier: Number(h.tier) || 1,
      place: Number(h.place) || 0,
      people: Number(h.people) || 0,
      result: h.result,
    })),
  };
}

let cache: LeagueState | null = null;
const listeners = new Set<(s: LeagueState) => void>();
export const cachedLeague = () => cache;

export async function getLeague(): Promise<LeagueState> {
  if (!supabase) return { on: false };
  const { data, error } = await supabase.rpc('league_state');
  // Before 0440 has run: off.
  if (error) {
    if (/league_state/.test(error.message)) return { on: false };
    throw new Error(error.message);
  }
  const s = parse(data as Row);
  cache = s;
  listeners.forEach((f) => f(s));
  return s;
}

// Today's line and the Move board's row: the cached league, read again
// each time the caller asks (on focus).
export function useLeague(refreshKey?: unknown): LeagueState | null {
  const [s, setS] = useState<LeagueState | null>(cache);
  useEffect(() => {
    listeners.add(setS);
    getLeague().catch(() => {});
    return () => {
      listeners.delete(setS);
    };
  }, [refreshKey]);
  return s;
}

export async function seenLeagueMoment(week: string, shared = false): Promise<void> {
  if (!supabase) return;
  if (cache?.on && cache.moment?.week === week) {
    cache = { ...cache, moment: null };
    const c = cache;
    listeners.forEach((f) => f(c));
  }
  await supabase.rpc('league_seen', { p_week: week, p_shared: shared });
}

export function noteLeague(what: 'open' | 'open_today' | 'open_rank' | 'open_push' | 'how'): void {
  if (!supabase) return;
  supabase.rpc('note_league', { p_what: what }).then(
    () => {},
    () => {},
  );
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${s}`;
}

// "🥇 Gold · 6th": Today's Move board line.
// Short, for a closed line beside the board's own place: "🥉 1st in Bronze".
export const leagueShort = (l: League) => `${tierOf(l.tier).emoji} ${ordinal(l.me.place)} in ${tierOf(l.tier).name}`;
export const leagueLine = (l: League) => `${tierOf(l.tier).emoji} ${tierOf(l.tier).name} · ${ordinal(l.me.place)}`;

export function gapLine(l: League): string | null {
  const g = l.gap;
  if (!g) return null;
  const pts = g.points.toLocaleString();
  if (g.kind === 'lead') return g.points > 0 ? `You lead ${g.name} by ${pts} Move points.` : `You're level with ${g.name} at the top.`;
  if (g.kind === 'safe') return `${pts} Move points to pass ${g.name} and stay in ${tierOf(l.tier).name}.`;
  if (g.kind === 'up') return `${pts} Move points to pass ${g.name} and move up.`;
  return `${pts} Move points to pass ${g.name}.`;
}

export function daysLeftLine(n: number): string {
  if (n <= 0) return 'ends tonight';
  return `${n} ${n === 1 ? 'day' : 'days'} left`;
}

// ── Admin ──

export type LeagueOverview = {
  config: {
    enabled: boolean;
    size: number;
    up: number;
    down: number;
    up_share?: number;
    bones_up: number;
    bones_place: Record<string, number>;
    push_line: boolean;
    push_result: boolean;
    line_hour: number;
  };
  week: string;
  this_week: { leagues: number; people: number; moved: number; by_tier: Record<string, { leagues: number; people: number }> };
  leagues_now?: { tier: number; people: number; up: number; down: number }[];
  last_week: { week: string; people: number; up: number; stay: number; down: number; bones: number; seen: number; shared: number; came_back: number } | null;
  weeks: number;
  bones_paid: number;
  opens_7: Record<string, { taps: number; people: number }>;
  pushes_30: Record<string, { sent: number; opened: number }>;
};

// Admin: every league of a tier this week (0451), for the League screen's
// tier chips. Each league's rows are the screen's own, with who moves.
export type TierLeague = { id: string; people: number; up: number; down: number; settled: boolean; rows: LeagueRow[] };
export type TierView = { tier: number; weekNo: number; people: number; leagues: TierLeague[] };

export async function adminLeagueTier(tier: number): Promise<TierView> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_league_tier', { p_tier: tier });
  if (error) throw new Error(/admin_league_tier/.test(error.message) ? 'Needs migration 0451.' : error.message);
  const d = (data ?? {}) as Row;
  return {
    tier: Number(d.tier) || tier,
    weekNo: Number(d.week_no) || 0,
    people: Number(d.people) || 0,
    leagues: ((d.leagues ?? []) as Row[]).map((l) => ({
      id: String(l.id),
      people: Number(l.people) || 0,
      up: Number(l.up) || 0,
      down: Number(l.down) || 0,
      settled: !!l.settled,
      rows: ((l.rows ?? []) as Row[]).map(parseRow),
    })),
  };
}

export async function getLeagueOverview(): Promise<LeagueOverview> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_league_overview');
  if (error) throw new Error(error.message);
  return data as LeagueOverview;
}

export async function adminSetLeagueConfig(p: Record<string, unknown>): Promise<void> {
  if (!supabase) throw new Error('No connection.');
  const { error } = await supabase.rpc('admin_set_league_config', { p });
  if (error) throw new Error(error.message);
}

export const leagueSummary = (o: LeagueOverview) =>
  o.config.enabled ? `${o.this_week.people} people in ${o.this_week.leagues} leagues this week` : 'Off · leagues of ~30 on Move points, top 5 up';
