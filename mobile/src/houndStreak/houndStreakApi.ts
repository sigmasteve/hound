import { supabase } from '../lib/supabase';
import type { ShareContent } from '../share/ShareCard';

// One Hound streak (0458): a day counts with any one of the day's Move points
// floor, a fast finished or a play in any game; freezes are earned, never
// bought. The server marks, settles and pays; the phone only shows it.

export type StreakDayState = 'kept' | 'freeze' | 'missed' | 'today';

export interface HoundStreak {
  enabled: boolean;
  streak: number;
  best: number;
  today: string;
  keptToday: boolean;
  howToday: 'move' | 'game' | 'fast' | 'calm' | null;
  atRisk: boolean;
  riskHour: number;
  freezes: number;
  freezeMax: number;
  freezeDays: number;
  freezeMove: number;
  daysToFreeze: number | null;
  moveToFreeze: number | null;
  moveFloor: number;
  moveToday: number;
  moveLeft: number;
  walk: string;
  week: { day: string; state: StreakDayState }[];
  nextStop: { days: number; bones: number };
  moment: { stop: number; bones: number } | null;
  launch: { from: number; since: string; freezes: number } | null;
  freezeSaved: string | null;
  push: boolean;
  friends: { id: string; name: string; streak: number }[];
}

function client() {
  if (!supabase) throw new Error('Hound streak needs a connection.');
  return supabase;
}

const OFF: HoundStreak = {
  enabled: false, streak: 0, best: 0, today: '', keptToday: false, howToday: null, atRisk: false, riskHour: 18,
  freezes: 0, freezeMax: 0, freezeDays: 0, freezeMove: 0, daysToFreeze: null, moveToFreeze: null, moveFloor: 0,
  moveToday: 0, moveLeft: 0, walk: '', week: [], nextStop: { days: 0, bones: 0 }, moment: null, launch: null,
  freezeSaved: null, push: true, friends: [],
};

export async function getHoundStreak(): Promise<HoundStreak> {
  const { data, error } = await client().rpc('hound_streak_state');
  if (error) {
    // A server without 0458 has no streak: the bar just goes without it.
    if (/hound_streak_state/.test(error.message)) return OFF;
    throw new Error(error.message);
  }
  const d = data as Record<string, any>;
  if (!d?.enabled) return OFF;
  return {
    enabled: true,
    streak: d.streak ?? 0,
    best: d.best ?? 0,
    today: d.today,
    keptToday: !!d.kept_today,
    howToday: d.how_today ?? null,
    atRisk: !!d.at_risk,
    riskHour: d.risk_hour ?? 18,
    freezes: d.freezes ?? 0,
    freezeMax: d.freeze_max ?? 2,
    freezeDays: d.freeze_days ?? 7,
    freezeMove: d.freeze_move ?? 50000,
    daysToFreeze: d.days_to_freeze ?? null,
    moveToFreeze: d.move_to_freeze ?? null,
    moveFloor: d.move_floor ?? 2000,
    moveToday: d.move_today ?? 0,
    moveLeft: d.move_left ?? 0,
    walk: d.walk ?? '',
    week: (d.week ?? []).map((w: any) => ({ day: String(w.day).slice(0, 10), state: w.state })),
    nextStop: d.next_stop ?? { days: 0, bones: 0 },
    moment: d.moment ?? null,
    launch: d.launch ?? null,
    freezeSaved: d.freeze_saved ?? null,
    push: d.push !== false,
    friends: d.friends ?? [],
  };
}

export type StreakNote =
  | 'sheet' | 'freeze_info' | 'moment' | 'launch' | 'freeze_saved' | 'share' | 'action' | 'needs' | 'push_on' | 'push_off';

export function noteHoundStreak(what: StreakNote): Promise<void> {
  if (!supabase) return Promise.resolve();
  return Promise.resolve(supabase.rpc('note_hound_streak', { p_what: what })).then(() => undefined, () => undefined);
}

export interface StreakAdmin {
  config: {
    enabled: boolean; move_floor: number; freeze_days: number; freeze_move: number; freeze_max: number;
    stops: Record<string, number>; stop_every: number; stop_every_bones: number; risk_hour: number;
    push_enabled: boolean; push_hour: number;
  };
  people: number;
  streaks: { on: number; d3: number; d7: number; d30: number; d100: number; longest: number; best_ever: number };
  kept_today: number;
  how_7: Record<string, number>;
  events_7: Record<string, number>;
  freezes_held: number;
  launch: { started: number; average: number; seen: number };
  pushes_7: { sent: number; opened: number; kept: number };
  push_off: number;
  bones_7: number;
  bones_all: number;
}

export async function getStreakAdmin(): Promise<StreakAdmin> {
  const { data, error } = await client().rpc('admin_hound_streak_overview');
  if (error) throw new Error(error.message);
  return data as StreakAdmin;
}

export async function setStreakAdmin(p: Partial<StreakAdmin['config']>): Promise<StreakAdmin> {
  const { data, error } = await client().rpc('admin_set_hound_streak_config', { p });
  if (error) throw new Error(error.message);
  return data as StreakAdmin;
}

// Settings → Notifications → Hound streak (0458): the 7 PM reminder.
export async function getStreakPushEnabled(userId: string): Promise<boolean | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('alert_hound_streak_push_enabled')
    .eq('id', userId)
    .single<{ alert_hound_streak_push_enabled: boolean }>();
  if (error || !data) return null;
  return data.alert_hound_streak_push_enabled;
}
export async function setStreakPushEnabled(enabled: boolean): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc('note_hound_streak', { p_what: enabled ? 'push_on' : 'push_off' });
  if (error) throw new Error(error.message);
}

// The Hound streak as a share card (Steve, Jan 2027: "share workouts, fasts,
// streaks, without the Hound itself as the centerpiece"): it opens on Stats,
// this week's days as dots, a freeze in blue.
export function streakShare(s: HoundStreak): ShareContent {
  const letters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const at = (day: string) => {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const week = s.week.map((w) => ({
    label: letters[at(w.day).getDay()],
    state: w.state === 'kept' ? ('on' as const) : w.state === 'freeze' ? ('freeze' as const) : w.state === 'today' ? ('today' as const) : ('off' as const),
  }));
  let since: string | null = null;
  if (s.streak > 0 && s.today) {
    const start = at(s.today);
    start.setDate(start.getDate() - (s.streak - (s.keptToday ? 1 : 0)));
    since = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  return {
    kind: 'streak',
    streak: s.streak,
    best: s.best,
    nextStop: s.nextStop.days,
    since,
    week,
    line: `${s.streak} ${s.streak === 1 ? 'day' : 'days in a row'} on Hound.`,
  };
}
