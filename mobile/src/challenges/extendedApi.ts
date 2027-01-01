import { supabase } from '../lib/supabase';

// Extended distance (0423; Steve, Dec 2026: "name it something like 'extended
// distance', so we can choose any mileage as well as time, with defaults to end
// of year, 365 days"; the Yr1-Yr6 row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
// A miles Distance challenge with each person's own goal that runs up to a
// year. Create makes it as before, then extendedSetup stretches it. Miles are
// stored in miles; the screens show the person's unit.

function client() {
  if (!supabase) throw new Error('Hound isn’t connected to its server.');
  return supabase;
}

async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await client().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export interface ExtendedRow {
  userId: string;
  name: string;
  me: boolean;
  total: number;
  goal: number;
  pace: number;
  done: boolean;
}

// 0534: the goals a person picks from in a points year (Steve, Dec 2026:
// "folks can select 1, 2, 3 or 4 million points").
export const EXT_POINT_GOALS = [1_000_000, 2_000_000, 3_000_000, 4_000_000];

// A day's Move points as time moving (Steve, Dec 2026: "new users won't
// understand 5,479/day"): a brisk walk is about 100 a minute (board_walk).
// ExtendedDistanceCard's goal rows have the same rule; keep them together.
export function moveTime(perDay: number): string {
  const min = Math.max(5, Math.round(perDay / 100 / 5) * 5);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// A goal's day as time moving over a challenge of so many days: the goal rows
// and the wizard's offer (0539) say it the same way.
export function goalMoveTime(goal: number, days: number): string {
  return moveTime(Math.round(goal / Math.max(1, days)));
}


export interface ExtendedState {
  name: string;
  // 0534: 'points' for a steps Distance (steps + Move points with counts
  // 'move'), else 'miles'. A server before 0534 sends none: miles.
  unit: 'points' | 'miles';
  counts: 'steps' | 'move';
  // A stop every this many points (points only).
  stopEvery: number | null;
  // 0538: the ladder's marks whose badge you have (null: a server before it).
  earned: number[] | null;
  // Badges not shown yet (one moment for all of them), and what a mark pays:
  // markBones from 250K / 250 miles, millionBones more on each million / 1,000.
  marksNew: { mark: number; bones: number }[];
  markBones: number;
  millionBones: number;
  // 0540: a goal really picked; joining alone is the default, not a pick.
  // A server before 0540 says nothing: taken as picked.
  goalPicked: boolean;
  // Whether you may still pick your own goal, and until when.
  canPick: boolean;
  // 'start' in your first days, 'change' from a month after your first day.
  pickPhase: 'start' | 'change' | null;
  pickUntil: string | null;
  repickFrom: string | null;
  goal: number;
  days: number;
  startDay: string;
  lastDay: string;
  today: string;
  // 1-based day of the challenge (0 before it starts).
  day: number;
  ended: boolean;
  joined: boolean;
  myFirst: string | null;
  myGoal: number | null;
  // A late joiner's goal is their share; ownGoal says it differs from the
  // challenge's.
  ownGoal: boolean;
  late: boolean;
  // A late joiner's share (the miles left in the time left).
  fullShare: number | null;
  myTotal: number;
  byMonth: { month: string; mi: number }[];
  finished: { on: string; goal: number; bones: number; seen: boolean } | null;
  together: number;
  people: number;
  onPace: number;
  finishers: number;
  board: ExtendedRow[];
  // 0544: the goals on offer (5M once Admin turns it on), each person's change
  // from the goal they first picked ('up' carries the new goal, 'adjusted'
  // nothing: Steve, "not to stigmatize"), mine with both numbers, and the last
  // 7 days' raises. A server before 0544 sends none: the four, no marks.
  goalChoices: number[];
  changes: Record<string, { dir: 'up' | 'adjusted'; full: number | null }>;
  myChange: { dir: 'up' | 'adjusted'; full: number | null; prevFull: number | null } | null;
  cheers: { userId: string; name: string; full: number }[];
}

const num = (v: unknown) => Number(v ?? 0) || 0;

function toState(d: any): ExtendedState | null {
  if (!d) return null;
  return {
    name: String(d.name ?? ''),
    unit: d.unit === 'points' ? 'points' : 'miles',
    counts: d.counts === 'move' ? 'move' : 'steps',
    stopEvery: d.stop_every == null ? null : num(d.stop_every),
    earned: Array.isArray(d.marks_earned) ? d.marks_earned.map(num) : null,
    marksNew: Array.isArray(d.marks_new) ? d.marks_new.map((x: any) => ({ mark: num(x.mark), bones: num(x.bones) })) : [],
    markBones: num(d.mark_bones),
    millionBones: num(d.million_bones),
    goalPicked: d.picked !== false,
    canPick: !!d.can_pick,
    pickPhase: d.pick_phase === 'start' || d.pick_phase === 'change' ? d.pick_phase : null,
    pickUntil: d.pick_until ?? null,
    repickFrom: d.repick_from ?? null,
    goal: num(d.goal),
    days: num(d.days),
    startDay: String(d.start_day ?? ''),
    lastDay: String(d.last_day ?? ''),
    today: String(d.today ?? ''),
    day: num(d.day),
    ended: !!d.ended,
    joined: !!d.joined,
    myFirst: d.my_first ?? null,
    myGoal: d.my_goal == null ? null : num(d.my_goal),
    ownGoal: !!d.own_goal,
    late: !!d.late,
    fullShare: d.full_share == null ? null : num(d.full_share),
    myTotal: num(d.my_total),
    byMonth: (d.by_month ?? []).map((m: any) => ({ month: String(m.month), mi: num(m.mi) })),
    finished: d.finished ? { on: String(d.finished.on), goal: num(d.finished.goal), bones: num(d.finished.bones), seen: !!d.finished.seen } : null,
    together: num(d.together),
    people: num(d.people),
    onPace: num(d.on_pace),
    finishers: num(d.finishers),
    goalChoices: Array.isArray(d.goal_choices) && d.goal_choices.length > 0 ? d.goal_choices.map(num) : EXT_POINT_GOALS,
    changes: Object.fromEntries(
      Object.entries(d.changes ?? {}).map(([k, v]: [string, any]) => [
        k,
        { dir: v?.dir === 'up' ? 'up' : 'adjusted', full: v?.full == null ? null : num(v.full) } as const,
      ]),
    ),
    myChange: d.my_change
      ? {
          dir: d.my_change.dir === 'up' ? 'up' : 'adjusted',
          full: d.my_change.full == null ? null : num(d.my_change.full),
          prevFull: d.my_change.prev_full == null ? null : num(d.my_change.prev_full),
        }
      : null,
    cheers: Array.isArray(d.cheers)
      ? d.cheers.map((c: any) => ({ userId: String(c.user_id), name: String(c.name ?? ''), full: num(c.full) }))
      : [],
    board: (d.board ?? []).map((r: any) => ({
      userId: String(r.user_id),
      name: String(r.name ?? ''),
      me: !!r.me,
      total: num(r.total),
      goal: num(r.goal),
      pace: num(r.pace),
      done: !!r.done,
    })),
  };
}

// The card's read; null when it isn't Extended distance (or on a server
// before 0423).
export async function getExtendedState(challengeId: string): Promise<ExtendedState | null> {
  try {
    return toState(await rpc('extended_state', { p_challenge: challengeId }));
  } catch {
    return null;
  }
}

// Right after Create makes it: the real length, the goal each, and a later
// first day ("All of 2027"). Throws the server's words.
export async function extendedSetup(challengeId: string, days: number, goalMi: number, startDay: string | null): Promise<void> {
  await rpc('extended_setup', { p_challenge: challengeId, p_days: days, p_goal_mi: goalMi, p_start_day: startDay });
}

// A late joiner: the miles left in the time left, or the whole goal.
export async function setMyExtendedGoal(challengeId: string, full: boolean): Promise<ExtendedState | null> {
  return toState(await rpc('extended_set_my_goal', { p_challenge: challengeId, p_full: full }));
}

// 0534: pick your own goal in a points year (the whole challenge's number;
// the server scales it for a late joiner). Throws the server's words.
export async function pickExtendedGoal(challengeId: string, goal: number): Promise<ExtendedState | null> {
  return toState(await rpc('extended_pick_goal', { p_challenge: challengeId, p_goal: goal }));
}

// "2M", "1.5M", "250K", "900"
export function shortPoints(v: number): string {
  if (v >= 1_000_000) return `${Math.round(v / 100_000) / 10}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}K`;
  return String(Math.round(v));
}

export async function seenExtendedMarks(challengeId: string): Promise<void> {
  await rpc('extended_seen_marks', { p_challenge: challengeId }).catch(() => {});
}

// What a mark pays (0538's extended_mark_bones): nothing before 250K / 250.
export function markBonesOf(s: Pick<ExtendedState, 'markBones' | 'millionBones'>, mark: number, points: boolean): number {
  if (mark < (points ? 250_000 : 250)) return 0;
  return s.markBones + (mark % (points ? 1_000_000 : 1_000) === 0 ? s.millionBones : 0);
}

export async function seenExtendedFinish(challengeId: string): Promise<void> {
  await rpc('extended_seen_finish', { p_challenge: challengeId }).catch(() => {});
}

// ── Days ──

// "2027-03-05" → a local Date at midnight.
export function dayDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((dayDate(b).getTime() - dayDate(a).getTime()) / 86_400_000);
}

// Where you should be today: your goal over your days, through today.
export function paceToday(s: ExtendedState): number {
  if (!s.myGoal || !s.myFirst) return 0;
  const total = daysBetween(s.myFirst, s.lastDay) + 1;
  const done = Math.max(0, Math.min(total, daysBetween(s.myFirst, s.today < s.lastDay ? s.today : s.lastDay) + 1));
  return (s.myGoal * done) / Math.max(1, total);
}

// Miles a day from tomorrow to finish on the last day.
export function perDayToGo(s: ExtendedState): number {
  if (!s.myGoal) return 0;
  const left = Math.max(1, daysBetween(s.today, s.lastDay));
  return Math.max(0, s.myGoal - s.myTotal) / left;
}

// The day you'd reach your goal at your pace so far, or null.
export function finishDayAtPace(s: ExtendedState): string | null {
  if (!s.myGoal || !s.myFirst || s.myTotal <= 0) return null;
  const sofar = Math.max(1, daysBetween(s.myFirst, s.today) + 1);
  const perDay = s.myTotal / sofar;
  const need = Math.ceil(Math.max(0, s.myGoal - s.myTotal) / perDay);
  const d = dayDate(s.today);
  d.setDate(d.getDate() + need);
  return dayKey(d);
}

// The months the challenge covers, first to last: "2027-01" ... "2027-12".
export function monthsOf(s: ExtendedState): string[] {
  const out: string[] = [];
  const a = dayDate(s.startDay);
  const b = dayDate(s.lastDay);
  const d = new Date(a.getFullYear(), a.getMonth(), 1);
  while (d <= b && out.length < 25) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    d.setMonth(d.getMonth() + 1);
  }
  return out;
}

// A month's share of your goal (the days of it in the challenge).
export function monthTarget(s: ExtendedState, month: string): number {
  if (!s.myGoal || !s.myFirst) return 0;
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const last = new Date(y, m, 0);
  const from = dayDate(s.myFirst) > first ? dayDate(s.myFirst) : first;
  const to = dayDate(s.lastDay) < last ? dayDate(s.lastDay) : last;
  const days = Math.max(0, Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1);
  const total = daysBetween(s.myFirst, s.lastDay) + 1;
  return (s.myGoal * days) / Math.max(1, total);
}

// ── Create's choices ──

export type ExtendedLength = 'next_year' | 'year_end' | 'd365' | 'pick';

// The year "All of <year>" means: the first whole calendar year from the
// start. A start already on Jan 1 is that year (Steve, Dec 2026: a community
// challenge starting Fri, Jan 1 2027 read "Jan 1 to Dec 31, 2028").
export function extendedYear(start: Date): number {
  return start.getMonth() === 0 && start.getDate() === 1 ? start.getFullYear() : start.getFullYear() + 1;
}

// The first day and length for a choice, from the start Create would use.
// `label` is the dates ("Jan 1 to Dec 31, 2027"), `first` the first day and
// `year` the last day's year, for the goal's year chip (2,027 in 2027).
export function extendedSpan(
  choice: ExtendedLength,
  start: Date,
  pickDays: number,
): { startDay: string | null; days: number; label: string; first: Date; year: number } {
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  let startDay: string | null = null;
  let first = s;
  let days: number;
  if (choice === 'next_year') {
    const y = extendedYear(s);
    first = new Date(y, 0, 1);
    startDay = dayKey(first);
    days = Math.round((new Date(y, 11, 31).getTime() - first.getTime()) / 86_400_000) + 1;
  } else if (choice === 'year_end') {
    days = Math.max(7, Math.round((new Date(s.getFullYear(), 11, 31).getTime() - s.getTime()) / 86_400_000) + 1);
  } else if (choice === 'd365') {
    days = 365;
  } else {
    days = Math.max(7, Math.min(366, pickDays));
  }
  const last = new Date(first.getFullYear(), first.getMonth(), first.getDate() + days - 1);
  const md = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const label =
    first.getFullYear() === last.getFullYear()
      ? `${md(first)} to ${md(last)}, ${last.getFullYear()}`
      : `${md(first)}, ${first.getFullYear()} to ${md(last)}, ${last.getFullYear()}`;
  return { startDay, days, label, first, year: last.getFullYear() };
}

// ── Admin ──

export interface ExtendedOverview {
  config: { enabled: boolean; finishBones: number; monthPush: boolean; maxDays: number };
  live: number;
  ever: number;
  people: number;
  livePeople: number;
  onPace: number;
  late: number;
  lateFull: number;
  finished: number;
  bonesPaid: number;
  miles: number;
  // 0534: points in points years, and how many started on each goal.
  points: number;
  goals: { goal: number; people: number }[];
  handShare: number;
  monthPushes: number;
  monthOpened: number;
  challenges: { id: string; name: string; people: number; onPace: number; finished: number; late: number; ends: string }[];
}

function toOverview(d: any): ExtendedOverview | null {
  if (!d) return null;
  const c = d.config ?? {};
  return {
    config: { enabled: c.enabled !== false, finishBones: num(c.finish_bones), monthPush: c.month_push !== false, maxDays: num(c.max_days) },
    live: num(d.live),
    ever: num(d.ever),
    people: num(d.people),
    livePeople: num(d.live_people),
    onPace: num(d.on_pace),
    late: num(d.late),
    lateFull: num(d.late_full),
    finished: num(d.finished),
    bonesPaid: num(d.bones_paid),
    miles: num(d.miles),
    points: num(d.points),
    goals: Object.entries(d.goals ?? {})
      .map(([g, n]) => ({ goal: Number(g), people: num(n) }))
      .sort((a, b) => a.goal - b.goal),
    handShare: num(d.hand_share),
    monthPushes: num(d.month_pushes),
    monthOpened: num(d.month_opened),
    challenges: (d.challenges ?? []).map((x: any) => ({
      id: String(x.id),
      name: String(x.name ?? ''),
      people: num(x.people),
      onPace: num(x.on_pace),
      finished: num(x.finished),
      late: num(x.late),
      ends: String(x.ends ?? ''),
    })),
  };
}

export async function getExtendedOverview(): Promise<ExtendedOverview | null> {
  try {
    return toOverview(await rpc('admin_extended_overview'));
  } catch {
    return null;
  }
}

export async function setExtendedConfig(p: { enabled?: boolean; finishBones?: number; monthPush?: boolean }): Promise<ExtendedOverview | null> {
  return toOverview(
    await rpc('admin_set_extended_config', {
      p_enabled: p.enabled ?? null,
      p_finish_bones: p.finishBones ?? null,
      p_month_push: p.monthPush ?? null,
    }),
  );
}

// 0544: raised and adjusted goals in Move points years, and the 5M switch.
export interface ExtendedChangesOverview {
  fiveM: boolean;
  raised: number;
  adjusted: number;
  fiveMPicked: number;
}

function toChanges(d: any): ExtendedChangesOverview | null {
  if (!d) return null;
  return { fiveM: !!d.five_m, raised: num(d.raised), adjusted: num(d.adjusted), fiveMPicked: num(d.five_m_picked) };
}

export async function getExtendedChangesOverview(): Promise<ExtendedChangesOverview | null> {
  try {
    return toChanges(await rpc('admin_extended_changes_overview'));
  } catch {
    return null;
  }
}

export async function setExtendedFiveM(on: boolean): Promise<ExtendedChangesOverview | null> {
  return toChanges(await rpc('admin_set_extended_five_m', { p_on: on }));
}

export function extendedSummary(o: ExtendedOverview): string {
  if (o.ever === 0) return 'None yet';
  return `${o.livePeople} going · ${o.livePeople ? Math.round((100 * o.onPace) / o.livePeople) : 0}% on pace · ${o.finished} finished`;
}

// The ladder of marks on the way to a goal (YM4; Steve, Dec 2026: "a build up
// to the 250K ... 10 miles, 25 miles, 50, 100, 250, 500, 750, 1000"). Fixed
// for everyone, in the unit shown: Move points 10K, 25K, 50K, 100K, then every
// 250K; miles (or km) 10, 25, 50, 100, then every 250. Only marks short of the
// goal, then the goal itself.
export function ladderMarks(goal: number, points: boolean): number[] {
  if (!(goal > 0)) return [];
  const early = points ? [10_000, 25_000, 50_000, 100_000] : [10, 25, 50, 100];
  const every = points ? 250_000 : 250;
  const out = early.filter((m) => m < goal);
  for (let m = every; m < goal; m += every) out.push(m);
  out.push(goal);
  return out;
}

// 0538: Admin's line for the badges on the way.
export interface ExtendedMarksOverview {
  on: boolean;
  markBones: number;
  millionBones: number;
  badges: number;
  people: number;
  bones: number;
  week: number;
  seen: number;
}

export async function getExtendedMarksOverview(): Promise<ExtendedMarksOverview | null> {
  try {
    const d: any = await rpc('admin_extended_marks_overview', {});
    if (!d) return null;
    return {
      on: !!d.on,
      markBones: num(d.mark_bones),
      millionBones: num(d.million_bones),
      badges: num(d.badges),
      people: num(d.people),
      bones: num(d.bones),
      week: num(d.week),
      seen: num(d.seen),
    };
  } catch {
    return null;
  }
}

export async function setExtendedMarks(p: { on?: boolean; markBones?: number; millionBones?: number }): Promise<ExtendedMarksOverview | null> {
  await rpc('admin_set_extended_marks', { p_on: p.on ?? null, p_mark_bones: p.markBones ?? null, p_million_bones: p.millionBones ?? null });
  return getExtendedMarksOverview();
}
