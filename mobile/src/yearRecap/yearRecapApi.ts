import { supabase } from '../lib/supabase';
import { localDayKey } from '../challenges/challengeDays';

// 2026 in Hound (0453_year_recap.sql): the year in four pages, shown to
// everyone, not tied to Week in review. A pop-up once on the first open from
// Dec 26 to Jan 1, then a gift box in the yard and a card in Classic until
// Jan 7. The server works out the numbers once a day.

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Hound isn’t connected.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}
const num = (v: unknown) => Number(v ?? 0) || 0;
const today = () => localDayKey(new Date());
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDayKey(d);
};

export interface YearRecapState {
  on: boolean;
  year: number;
  popup: boolean;
  opened: boolean;
  hidden: boolean;
  until: string | null;
  preview: boolean;
}

export interface YearRecap {
  year: number;
  empty: boolean;
  through: string | null;
  joined: string | null;
  daysIn: number;
  firstYear: boolean;
  kid: boolean;
  steps: number;
  movePts: number;
  total: number;
  activeDays: number;
  months: number[];
  bestDay: { day: string; total: number } | null;
  miles: number;
  workouts: number;
  workoutMin: number;
  topWorkout: { activity: string; label: string; minutes: number } | null;
  recorded: { count: number; miles: number };
  games: number;
  gold: number;
  silver: number;
  bronze: number;
  favourite: { kind: string; count: number } | null;
  fetch: { runs: number; best: number } | null;
  friends: number;
  newFriends: number;
  friendFaces: string[];
  topFriend: { name: string; games: number } | null;
  passed: number;
  fasting: { fasts: number; hours: number; longest: number; bestStreak: number } | null;
  hound: { name: string; level: number; badges: number };
  together: { steps: number; people: number; fastHours: number; share: number | null };
}

let cachedState: { day: string; s: YearRecapState } | null = null;

export async function getYearRecapState(): Promise<YearRecapState> {
  const day = today();
  const r = await rpc<Record<string, unknown>>('year_recap_state', { p_local_date: day });
  const s: YearRecapState = {
    on: !!r?.on,
    year: num(r?.year) || 2026,
    popup: !!r?.popup,
    opened: !!r?.opened,
    hidden: !!r?.hidden,
    until: (r?.until as string) ?? null,
    preview: !!r?.preview,
  };
  cachedState = { day, s };
  return s;
}

// The last state read today, for screens that open over Today.
export function lastYearRecapState(): YearRecapState | null {
  return cachedState && cachedState.day === today() ? cachedState.s : null;
}

function parse(r: Record<string, any>): YearRecap {
  const t = r?.together ?? {};
  const f = r?.fasting;
  return {
    year: num(r?.year) || 2026,
    empty: !!r?.empty,
    through: r?.through ?? null,
    joined: r?.joined ?? null,
    daysIn: num(r?.days_in),
    firstYear: !!r?.first_year,
    kid: !!r?.kid,
    steps: num(r?.steps),
    movePts: num(r?.move_pts),
    total: num(r?.total),
    activeDays: num(r?.active_days),
    months: Array.isArray(r?.months) ? r.months.map(num) : Array(12).fill(0),
    bestDay: r?.best_day ? { day: String(r.best_day.day), total: num(r.best_day.total) } : null,
    miles: num(r?.miles),
    workouts: num(r?.workouts),
    workoutMin: num(r?.workout_min),
    topWorkout: r?.top_workout
      ? { activity: String(r.top_workout.activity), label: String(r.top_workout.label), minutes: num(r.top_workout.minutes) }
      : null,
    recorded: { count: num(r?.recorded?.count), miles: num(r?.recorded?.miles) },
    games: num(r?.games),
    gold: num(r?.gold),
    silver: num(r?.silver),
    bronze: num(r?.bronze),
    favourite: r?.favourite ? { kind: String(r.favourite.kind), count: num(r.favourite.count) } : null,
    fetch: r?.fetch ? { runs: num(r.fetch.runs), best: num(r.fetch.best) } : null,
    friends: num(r?.friends),
    newFriends: num(r?.new_friends),
    friendFaces: Array.isArray(r?.friend_faces) ? r.friend_faces.map(String) : [],
    topFriend: r?.top_friend ? { name: String(r.top_friend.name), games: num(r.top_friend.games) } : null,
    passed: num(r?.passed),
    fasting: f ? { fasts: num(f.fasts), hours: num(f.hours), longest: num(f.longest), bestStreak: num(f.best_streak) } : null,
    hound: { name: String(r?.hound?.name ?? 'Scout'), level: num(r?.hound?.level), badges: num(r?.hound?.badges) },
    together: {
      steps: num(t.steps),
      people: num(t.people),
      fastHours: num(t.fast_hours),
      share: t.share == null ? null : num(t.share),
    },
  };
}

export async function getMyYearRecap(): Promise<YearRecap> {
  // Counted through yesterday (Steve, Dec 2026), so a day is never half
  // counted and a card shared on the 26th says what it covers: the server
  // builds it through p_local_date and keeps it for that day.
  return parse(await rpc<Record<string, any>>('my_year_recap', { p_local_date: yesterday() }));
}

export type YearRecapAction =
  | 'popup'
  | 'later'
  | 'open_popup'
  | 'open_box'
  | 'open_card'
  | 'open_push'
  | 'page'
  | 'share'
  | 'save'
  | 'hide'
  // The picture on a card shared (0477): Yard 3D, Yard, the hound, the hound in 3D.
  | 'pic_yard3d'
  | 'pic_yard2d'
  | 'pic_hound'
  | 'pic_hound3d'
  | 'pic_stats'
  | 'pic_card';

export function noteYearRecap(action: YearRecapAction, page?: number): void {
  if (cachedState) {
    if (action === 'popup' || action === 'later' || action === 'open_popup' || action === 'open_push') cachedState.s.popup = false;
    if (action.startsWith('open_')) cachedState.s.opened = true;
    if (action === 'hide') cachedState.s.hidden = true;
  }
  rpc('note_year_recap', { p_action: action, p_page: page ?? null }).catch(() => {});
}

// Around the world: about 2,000 steps a mile, 24,901 miles round.
export const STEPS_PER_MILE = 2000;
export const EARTH_MI = 24901;

// Short forms for big numbers: 3,412,880 → "3.4M".
export function short(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  return n.toLocaleString();
}

// ── Admin ──

export interface YearRecapConfig {
  enabled: boolean;
  year: number;
  pop_from: string;
  pop_to: string;
  show_until: string;
  preview: boolean;
  min_days: number;
  push_enabled: boolean;
  push_on: string;
  push_hour: number;
}
export interface YearRecapOverview {
  config: YearRecapConfig;
  people: number;
  popup: number;
  later: number;
  opened: number;
  firstFrom: Record<string, number>;
  pages: Record<string, number>;
  shared: number;
  saved: number;
  hidden: number;
  // Cards shared, by picture (0477; empty before it).
  pictures: Record<string, number>;
  pushed: number;
  pushOpened: number;
  together: { steps?: number; people?: number; fast_hours?: number } | null;
}

export async function getYearRecapOverview(): Promise<YearRecapOverview> {
  const r = await rpc<Record<string, any>>('admin_year_recap_overview');
  return {
    config: r.config,
    people: num(r.people),
    popup: num(r.popup),
    later: num(r.later),
    opened: num(r.opened),
    firstFrom: r.first_from ?? {},
    pages: r.pages ?? {},
    shared: num(r.shared),
    saved: num(r.saved),
    hidden: num(r.hidden),
    pictures: r.pictures ?? {},
    pushed: num(r.pushed),
    pushOpened: num(r.push_opened),
    together: r.together ?? null,
  };
}

export async function setYearRecapConfig(p: Partial<YearRecapConfig>): Promise<void> {
  await rpc('admin_set_year_recap_config', { p });
}

export async function resetMyYearRecap(): Promise<void> {
  await rpc('admin_year_recap_reset_me');
  cachedState = null;
}
