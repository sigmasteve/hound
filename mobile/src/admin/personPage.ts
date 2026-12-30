import { supabase } from '../lib/supabase';
import { rowToSummary, type AdminUserRow, type AdminUserSummary } from './adminApi';

// A person's page on Admin in pills (0529_admin_person_page.sql), and People →
// Growth → Stopped coming. Admin only.

export type PersonPill = 'summary' | 'moving' | 'games' | 'friends' | 'bones' | 'flags';
export const PERSON_PILLS: { id: PersonPill; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'moving', label: 'Moving' },
  { id: 'games', label: 'Games' },
  { id: 'friends', label: 'Friends' },
  { id: 'bones', label: 'Bones' },
  { id: 'flags', label: 'Flags' },
];

export type StreakHow = 'move' | 'game' | 'fast' | 'freeze' | null;

export interface PersonPage {
  summary: {
    today: string;
    lastOpen: string | null;
    streak: { streak: number; best: number; freezes: number } | null;
    week: { day: string; how: StreakHow }[];
    moveWeek: number;
    gamesNow: number;
    friends: number;
    clubs: number;
    bones: number;
    packs: number;
    flags: number;
    push: boolean;
  };
  moving: {
    moveWeek: number;
    movePrev: number;
    workouts: { name: string; at: string; min: number | null; mi: number | null; app: string | null; source: string }[];
    workouts30: number;
    recordings30: number;
    fasts30: number;
    fastsOnPlan30: number;
    league: { tier: number; week: string; place: number | null; result: string | null } | null;
  };
  games: {
    now: { id: string; name: string; kind: string; global: boolean; club: boolean; community: boolean; endsAt: string; players: number }[];
    plays: { game: string; label: string; plays: number; days: number; firstDay: string; lastDay: string; week: number }[];
  };
  friends: {
    real: number;
    auto: number;
    pending: number;
    clubs: { name: string; role: string }[];
    pairs: { with: string; status: string; streak: number; best: number }[];
    chatsSent30: number;
    comments30: number;
  };
  bones: {
    balance: number;
    earned: number;
    given: number;
    bought: { product: string; bones: number; store: string; status: string; at: string }[];
  };
  flags: {
    miles: { challenge: string; day: string; kind: string; sentMi: number; countedMi: number; steps: number; decided: string | null }[];
    milesWaiting: number;
    reported: number;
    reportedOpen: number;
    reportsMade: number;
    errors: { kind: string; message: string; screen: string | null; times: number; version: string | null; at: string }[];
    errors30: number;
    test: boolean;
    review: 'ios' | 'android' | null;
  };
}

const n = (v: unknown) => Number(v ?? 0);
const nn = (v: unknown) => (v == null ? null : Number(v));
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

export async function getPersonPage(userId: string): Promise<PersonPage> {
  if (!supabase) throw new Error('Not connected to Hound.');
  const { data, error } = await supabase.rpc('admin_person_page', { p_user: userId });
  if (error) throw new Error(/admin_person_page/.test(error.message) ? 'Run 0529_admin_person_page.sql first.' : error.message);
  const d = (data ?? {}) as any;
  const s = d.summary ?? {};
  const m = d.moving ?? {};
  const f = d.friends ?? {};
  const b = d.bones ?? {};
  const fl = d.flags ?? {};
  return {
    summary: {
      today: s.today,
      lastOpen: s.last_open ?? null,
      streak: s.streak ? { streak: n(s.streak.streak), best: n(s.streak.best), freezes: n(s.streak.freezes) } : null,
      week: arr(s.week).map((w) => ({ day: w.day, how: w.how ?? null })),
      moveWeek: n(s.move_week),
      gamesNow: n(s.games_now),
      friends: n(s.friends),
      clubs: n(s.clubs),
      bones: n(s.bones),
      packs: n(s.packs),
      flags: n(s.flags),
      push: !!s.push,
    },
    moving: {
      moveWeek: n(m.move_week),
      movePrev: n(m.move_prev),
      workouts: arr(m.workouts).map((w) => ({ name: w.name, at: w.at, min: nn(w.min), mi: nn(w.mi), app: w.app ?? null, source: w.source })),
      workouts30: n(m.workouts_30),
      recordings30: n(m.recordings_30),
      fasts30: n(m.fasts_30),
      fastsOnPlan30: n(m.fasts_on_plan_30),
      league: m.league ? { tier: n(m.league.tier), week: m.league.week, place: nn(m.league.place), result: m.league.result ?? null } : null,
    },
    games: {
      now: arr(d.games?.now).map((g) => ({
        id: g.id,
        name: g.name,
        kind: g.kind,
        global: !!g.global,
        club: !!g.club,
        community: !!g.community,
        endsAt: g.ends_at,
        players: n(g.players),
      })),
      plays: arr(d.games?.plays).map((g) => ({
        game: g.game,
        label: g.label,
        plays: n(g.plays),
        days: n(g.days),
        firstDay: g.first_day,
        lastDay: g.last_day,
        week: n(g.week),
      })),
    },
    friends: {
      real: n(f.real),
      auto: n(f.auto),
      pending: n(f.pending),
      clubs: arr(f.clubs).map((c) => ({ name: c.name, role: c.role })),
      pairs: arr(f.pairs).map((p) => ({ with: p.with, status: p.status, streak: n(p.streak), best: n(p.best) })),
      chatsSent30: n(f.chats_sent_30),
      comments30: n(f.comments_30),
    },
    bones: {
      balance: n(b.balance),
      earned: n(b.earned),
      given: n(b.given),
      bought: arr(b.bought).map((p) => ({ product: p.product, bones: n(p.bones), store: p.store, status: p.status, at: p.at })),
    },
    flags: {
      miles: arr(fl.miles).map((x) => ({
        challenge: x.challenge,
        day: x.day,
        kind: x.kind,
        sentMi: n(x.sent_mi),
        countedMi: n(x.counted_mi),
        steps: n(x.steps),
        decided: x.decided ?? null,
      })),
      milesWaiting: n(fl.miles_waiting),
      reported: n(fl.reported),
      reportedOpen: n(fl.reported_open),
      reportsMade: n(fl.reports_made),
      errors: arr(fl.errors).map((e) => ({
        kind: e.kind,
        message: e.message,
        screen: e.screen ?? null,
        times: n(e.times),
        version: e.version ?? null,
        at: e.at,
      })),
      errors30: n(fl.errors_30),
      test: !!fl.test,
      review: fl.review ?? null,
    },
  };
}

export interface StoppedPerson extends AdminUserSummary {
  lastOpen: string | null;
  daysBefore: number;
  best: number | null;
  lastKept: { day: string; how: StreakHow } | null;
  push: boolean;
}
export interface StoppedComing {
  quiet: number;
  was: number;
  count: number;
  regulars: number;
  people: StoppedPerson[];
}

export async function getStoppedComing(quiet = 7, was = 3): Promise<StoppedComing> {
  if (!supabase) throw new Error('Not connected to Hound.');
  const { data, error } = await supabase.rpc('admin_stopped_coming', { p_quiet: quiet, p_was: was });
  if (error) throw new Error(/admin_stopped_coming/.test(error.message) ? 'Run 0529_admin_person_page.sql first.' : error.message);
  const d = (data ?? {}) as any;
  return {
    quiet: n(d.quiet),
    was: n(d.was),
    count: n(d.count),
    regulars: n(d.regulars),
    people: arr(d.people).map((p) => ({
      ...rowToSummary(p as AdminUserRow),
      lastOpen: p.last_open ?? null,
      daysBefore: n(p.days_before),
      best: nn(p.best),
      lastKept: p.last_kept ? { day: p.last_kept.day, how: p.last_kept.how ?? null } : null,
      push: !!p.push,
    })),
  };
}

export function stoppedComingSummary(o: StoppedComing): string {
  if (o.count === 0) return `Nobody who came on ${o.was}+ days has gone quiet for ${o.quiet} days`;
  return `${o.count} of ${o.regulars} regulars quiet for ${o.quiet}+ days`;
}

// One person by id, for a card that knows only who (Miles checks).
export async function getUserSummary(userId: string): Promise<AdminUserSummary | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, name, initials, username, use_username, email, is_admin, last_active_at, created_at, organization_id, equipped_frame_id, equipped_background_id, equipped_icon_id',
    )
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return rowToSummary(data as AdminUserRow);
}
