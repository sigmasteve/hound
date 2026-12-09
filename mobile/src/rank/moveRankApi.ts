import { supabase } from '../lib/supabase';
import { localDayKey } from '../goals/goals';

// The Move rank screen's numbers (0355; Steve, Dec 2026: "This move rank
// should take us to an overall ranking card that gives a summary of folks
// on Hound, with country flag and place"). One read, today or the last 7
// days, by steps + Move points (the tile's total). Strangers come back by
// their hound's name, never their own.

export type MoveRankPeriod = 'today' | 'week';

export interface MoveRankRow {
  place: number;
  name: string;
  hound: boolean; // a stranger, shown by their hound's name
  friend: boolean;
  me: boolean;
  country: string | null;
  total: number;
}
export interface MoveRankCountry {
  code: string;
  name: string;
  people: number;
  avg: number;
  best: number;
  place: number;
  mine: boolean;
}
export interface MoveRankFriend {
  place: number; // among your friends
  hound: number; // on Hound
  name: string;
  initials: string;
  country: string | null;
  steps: number;
  move: number;
  total: number;
  me: boolean;
}
export interface MoveRankBoard {
  period: MoveRankPeriod;
  from: string;
  to: string;
  me: {
    place: number;
    people: number;
    steps: number;
    move: number;
    total: number;
    before: number | null;
    beforePeople: number;
    country: { code: string; name: string; place: number; people: number } | null;
  } | null;
  best: { place: number; day: string } | null;
  top: MoveRankRow[];
  countries: MoveRankCountry[];
  friends: MoveRankFriend[];
  hound: { total: number; people: number; countries: number; avg: number };
}

const n = (v: unknown) => Number(v ?? 0);

export async function getMoveRankBoard(period: MoveRankPeriod): Promise<MoveRankBoard> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('move_rank_board', { p_period: period, p_day: localDayKey(new Date()) });
  if (error) throw new Error(/move_rank_board/.test(error.message) ? 'The Move rank screen is on its way.' : error.message);
  const d = (data ?? {}) as Record<string, any>;
  const me = d.me as Record<string, any> | null;
  return {
    period: d.period === 'week' ? 'week' : 'today',
    from: String(d.from ?? ''),
    to: String(d.to ?? ''),
    me: me
      ? {
          place: n(me.place),
          people: n(me.people),
          steps: n(me.steps),
          move: n(me.move),
          total: n(me.total),
          before: me.before == null ? null : n(me.before),
          beforePeople: n(me.beforePeople),
          country: me.country ? { code: String(me.country.code), name: String(me.country.name ?? me.country.code), place: n(me.country.place), people: n(me.country.people) } : null,
        }
      : null,
    best: d.best ? { place: n(d.best.place), day: String(d.best.day) } : null,
    top: ((d.top ?? []) as any[]).map((r) => ({
      place: n(r.place),
      name: String(r.name ?? 'A hound'),
      hound: !!r.hound,
      friend: !!r.friend,
      me: !!r.me,
      country: r.country ?? null,
      total: n(r.total),
    })),
    countries: ((d.countries ?? []) as any[]).map((c) => ({
      code: String(c.code),
      name: String(c.name ?? c.code),
      people: n(c.people),
      avg: n(c.avg),
      best: n(c.best),
      place: n(c.place),
      mine: !!c.mine,
    })),
    friends: ((d.friends ?? []) as any[]).map((f) => ({
      place: n(f.place),
      hound: n(f.hound),
      name: String(f.name ?? 'Someone'),
      initials: String(f.initials ?? ''),
      country: f.country ?? null,
      steps: n(f.steps),
      move: n(f.move),
      total: n(f.total),
      me: !!f.me,
    })),
    hound: { total: n(d.hound?.total), people: n(d.hound?.people), countries: n(d.hound?.countries), avg: n(d.hound?.avg) },
  };
}

// Admin → Overview → Status → Move rank.
export interface MoveRankOverview {
  peopleEver: number;
  people7d: number;
  opens7d: number;
  weekTab7d: number;
  days: { day: string; people: number; opens: number }[];
  countriesToday: number;
}
export async function getMoveRankOverview(): Promise<MoveRankOverview> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_move_rank_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Record<string, any>;
  return {
    peopleEver: n(d.people_ever),
    people7d: n(d.people_7d),
    opens7d: n(d.opens_7d),
    weekTab7d: n(d.week_tab_7d),
    days: ((d.days ?? []) as any[]).map((x) => ({ day: String(x.day), people: n(x.people), opens: n(x.opens) })),
    countriesToday: n(d.countries_today),
  };
}
export function moveRankSummary(o: MoveRankOverview): string {
  return o.people7d ? `${o.people7d} ${o.people7d === 1 ? 'person' : 'people'} looked this week · ${o.opens7d} opens` : 'Nobody has opened it yet';
}
