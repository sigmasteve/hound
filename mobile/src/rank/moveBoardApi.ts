import { supabase } from '../lib/supabase';
import { localDayKey } from '../social/social';

// Daily reasons to open Hound (0359): the Move board check-in on Today,
// Fetch Trail's score to beat, and Admin's switches. All off until Admin →
// Publish turns them on; before 0359 has run every read says "off".

export interface BoardRow {
  place: number;
  name: string;
  initial: string;
  hound: boolean;
  me: boolean;
  country: string | null;
  total: number;
}

export interface MoveCheckin {
  on: boolean;
  day: string;
  yesterday: { day: string; place: number | null; people: number; total: number; before: number | null; rows: BoardRow[]; bones: number };
  collected: { placeBones: number; dailyBones: number; streak: number } | null;
  daily: { claimedToday: boolean; streak: number; bones: number };
  today: {
    place: number;
    people: number;
    total: number;
    rows: BoardRow[];
    gap: { name: string; points: number; place: number; walk: string; share: number } | null;
    passed: { name: string; at: string } | null;
    bonesTomorrow: number;
  } | null;
  bones: { top3: number; top10: number; moved: number };
}

const OFF: MoveCheckin = {
  on: false,
  day: '',
  yesterday: { day: '', place: null, people: 0, total: 0, before: null, rows: [], bones: 0 },
  collected: null,
  daily: { claimedToday: false, streak: 0, bones: 0 },
  today: null,
  bones: { top3: 0, top10: 0, moved: 0 },
};

function rows(v: any): BoardRow[] {
  return ((v ?? []) as any[]).map((r) => ({
    place: Number(r.place) || 0,
    name: String(r.name ?? ''),
    initial: String(r.initial ?? '?'),
    hound: !!r.hound,
    me: !!r.me,
    country: r.country ?? null,
    total: Number(r.total) || 0,
  }));
}

function parse(d: any): MoveCheckin {
  if (!d || !d.on) return OFF;
  const y = d.yesterday ?? {};
  const t = d.today;
  return {
    on: true,
    day: String(d.day ?? ''),
    yesterday: {
      day: String(y.day ?? ''),
      place: y.place == null ? null : Number(y.place),
      people: Number(y.people) || 0,
      total: Number(y.total) || 0,
      before: y.before == null ? null : Number(y.before),
      rows: rows(y.rows),
      bones: Number(y.bones) || 0,
    },
    collected: d.collected
      ? { placeBones: Number(d.collected.placeBones) || 0, dailyBones: Number(d.collected.dailyBones) || 0, streak: Number(d.collected.streak) || 0 }
      : null,
    daily: { claimedToday: !!d.daily?.claimedToday, streak: Number(d.daily?.streak) || 0, bones: Number(d.daily?.bones) || 0 },
    today: t
      ? {
          place: Number(t.place) || 0,
          people: Number(t.people) || 0,
          total: Number(t.total) || 0,
          rows: rows(t.rows),
          gap: t.gap
            ? { name: String(t.gap.name), points: Number(t.gap.points) || 0, place: Number(t.gap.place) || 0, walk: String(t.gap.walk ?? ''), share: Number(t.gap.share) || 0 }
            : null,
          passed: t.passed ? { name: String(t.passed.name), at: String(t.passed.at) } : null,
          bonesTomorrow: Number(t.bonesTomorrow) || 0,
        }
      : null,
    bones: { top3: Number(d.bones?.top3) || 0, top10: Number(d.bones?.top10) || 0, moved: Number(d.bones?.moved) || 0 },
  };
}

// Off when it can't be read (offline, or before 0359): Today then claims
// the daily bonus on open as before.
export async function getMoveCheckin(): Promise<MoveCheckin> {
  if (!supabase) return OFF;
  const { data, error } = await supabase.rpc('move_checkin_state', { p_day: localDayKey() });
  if (error) throw new Error(error.message);
  return parse(data);
}

export async function collectMoveCheckin(): Promise<MoveCheckin> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('move_checkin_claim', { p_day: localDayKey() });
  if (error) throw new Error(error.message);
  return parse(data);
}

// ── Fetch Trail's score to beat ──

export interface TrailTarget {
  best: number | null;
  place: number | null;
  runners: number;
  target: { mode: 'next' | 'top10'; name: string; initial: string; score: number; gap: number; place: number } | null;
  passedBy: { name: string; at: string; score: number } | null;
  youPassed: { name: string; by: number; score: number; place: number | null; at: string } | null;
  pushOn: boolean;
}

export async function getTrailTarget(day: string): Promise<TrailTarget | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('fetch_target', { p_day: day });
  if (error || !data) return null;
  const d = data as any;
  return {
    best: d.best == null ? null : Number(d.best),
    place: d.place == null ? null : Number(d.place),
    runners: Number(d.runners) || 0,
    target: d.target
      ? { mode: d.target.mode === 'top10' ? 'top10' : 'next', name: String(d.target.name), initial: String(d.target.initial ?? '?'), score: Number(d.target.score) || 0, gap: Number(d.target.gap) || 0, place: Number(d.target.place) || 0 }
      : null,
    passedBy: d.passedBy ? { name: String(d.passedBy.name), at: String(d.passedBy.at), score: Number(d.passedBy.score) || 0 } : null,
    youPassed: d.youPassed
      ? { name: String(d.youPassed.name), by: Number(d.youPassed.by) || 0, score: Number(d.youPassed.score) || 0, place: d.youPassed.place == null ? null : Number(d.youPassed.place), at: String(d.youPassed.at) }
      : null,
    pushOn: !!d.pushOn,
  };
}

// A tap on a Move board or Fetch Trail push (notificationTaps.ts).
export function noteBoardPushOpen(kind: string, day: string): void {
  if (!supabase) return;
  supabase.rpc('note_board_push_open', { p_kind: kind, p_day: day }).then(
    () => {},
    () => {},
  );
}

// ── Settings → Notifications → Move board & Fetch Trail ──

export async function getBoardPushEnabled(userId: string): Promise<boolean | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('profiles').select('alert_board_push_enabled').eq('id', userId).single<{ alert_board_push_enabled: boolean }>();
  if (error || !data) return null;
  return data.alert_board_push_enabled;
}

export async function setBoardPushEnabled(userId: string, enabled: boolean): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.from('profiles').update({ alert_board_push_enabled: enabled }).eq('id', userId);
  if (error) throw new Error(error.message);
}

// ── Admin (Publish → Daily reasons to open Hound; Overview → Status) ──

export interface DailyReasonsOverview {
  config: {
    checkinOn: boolean;
    passedPushOn: boolean;
    morningPushOn: boolean;
    trailPushOn: boolean;
    bonesTop3: number;
    bonesTop10: number;
    bonesMoved: number;
    pushFrom: number;
    pushTo: number;
    morningHour: number;
  };
  checkins: { today: number; week: number; people7d: number; people: number; bones7d: number; top10_7d: number };
  passes7d: { move: number; trail: number };
  pushes7d: { kind: string; sent: number; opened: number }[];
  boardOff: number;
  trailRunsAfterPush7d: number;
}

export async function getDailyReasonsOverview(): Promise<DailyReasonsOverview> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc('admin_daily_reasons_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  const c = d.config ?? {};
  const k = d.checkins ?? {};
  return {
    config: {
      checkinOn: !!c.checkinOn,
      passedPushOn: !!c.passedPushOn,
      morningPushOn: !!c.morningPushOn,
      trailPushOn: !!c.trailPushOn,
      bonesTop3: Number(c.bonesTop3) || 0,
      bonesTop10: Number(c.bonesTop10) || 0,
      bonesMoved: Number(c.bonesMoved) || 0,
      pushFrom: Number(c.pushFrom) || 9,
      pushTo: Number(c.pushTo) || 20,
      morningHour: Number(c.morningHour) || 10,
    },
    checkins: {
      today: Number(k.today) || 0,
      week: Number(k.week) || 0,
      people7d: Number(k.people7d) || 0,
      people: Number(k.people) || 0,
      bones7d: Number(k.bones7d) || 0,
      top10_7d: Number(k.top10_7d) || 0,
    },
    passes7d: { move: Number(d.passes7d?.move) || 0, trail: Number(d.passes7d?.trail) || 0 },
    pushes7d: ((d.pushes7d ?? []) as any[]).map((p) => ({ kind: String(p.kind), sent: Number(p.sent) || 0, opened: Number(p.opened) || 0 })),
    boardOff: Number(d.boardOff) || 0,
    trailRunsAfterPush7d: Number(d.trailRunsAfterPush7d) || 0,
  };
}

export async function setDailyReasons(p: {
  checkinOn?: boolean;
  passedPushOn?: boolean;
  morningPushOn?: boolean;
  trailPushOn?: boolean;
  bonesTop3?: number;
  bonesTop10?: number;
  bonesMoved?: number;
}): Promise<void> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase.rpc('admin_set_daily_reasons', {
    p_checkin_on: p.checkinOn ?? null,
    p_passed_push_on: p.passedPushOn ?? null,
    p_morning_push_on: p.morningPushOn ?? null,
    p_trail_push_on: p.trailPushOn ?? null,
    p_bones_top3: p.bonesTop3 ?? null,
    p_bones_top10: p.bonesTop10 ?? null,
    p_bones_moved: p.bonesMoved ?? null,
  });
  if (error) throw new Error(error.message);
}

export const PUSH_KIND_LABEL: Record<string, string> = {
  passed: 'Passed you on the Move board',
  morning: '10 AM: yesterday’s place',
  trail: 'Beat your Fetch Trail score',
};

// The fold's one line.
export function dailyReasonsSummary(o: DailyReasonsOverview): string {
  const on = [o.config.checkinOn && 'check-in', (o.config.passedPushOn || o.config.morningPushOn) && 'Move pushes', o.config.trailPushOn && 'trail pushes'].filter(Boolean);
  if (on.length === 0) return 'Off · turn on in Publish';
  const sent = o.pushes7d.reduce((n, p) => n + p.sent, 0);
  const opened = o.pushes7d.reduce((n, p) => n + p.opened, 0);
  return `${o.checkins.people7d} checked in this week · ${opened} of ${sent} pushes opened`;
}
