import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase as sb } from '../lib/supabase';
import type { StillKind, StillSound, StillVoice } from './sessions';

// Be still (0472): starting and finishing a session, the page's numbers, and
// Admin.

type Raw = Record<string, unknown>;
function db() {
  if (!sb) throw new Error('Hound isn’t connected.');
  return sb;
}
const num = (v: unknown, d = 0) => (typeof v === 'number' ? v : v == null ? d : Number(v) || d);

export interface StillRecent {
  id: string;
  session: string;
  kind: StillKind;
  day: string;
  seconds: number;
  sound: StillSound;
  bones: number;
  ended: string | null;
}

export interface StillState {
  enabled: boolean;
  minSeconds: number;
  firstBones: number;
  bonesToday: boolean;
  calmMinWeek: number;
  nightsMonth: number;
  sessions: number;
  recent: StillRecent[];
  open: { id: string; session: string; startedAt: string; plannedS: number } | null;
}

export async function getStillState(): Promise<StillState> {
  const { data, error } = await db().rpc('still_state');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Raw;
  const o = d.open as Raw | null;
  return {
    enabled: d.enabled !== false,
    minSeconds: num(d.min_seconds, 120),
    firstBones: num(d.first_bones, 25),
    bonesToday: !!d.bones_today,
    calmMinWeek: num(d.calm_min_week),
    nightsMonth: num(d.nights_month),
    sessions: num(d.sessions),
    recent: ((d.recent ?? []) as Raw[]).map((r) => ({
      id: String(r.id),
      session: String(r.session),
      kind: r.kind as StillKind,
      day: String(r.day),
      seconds: num(r.seconds),
      sound: r.sound as StillSound,
      bones: num(r.bones),
      ended: (r.ended as string) ?? null,
    })),
    open: o ? { id: String(o.id), session: String(o.session), startedAt: String(o.started_at), plannedS: num(o.planned_s) } : null,
  };
}

export async function startStill(a: {
  session: string;
  kind: StillKind;
  plannedS: number;
  voice: StillVoice;
  sound: StillSound;
  timerMin: number;
  place?: string;
}): Promise<string> {
  const { data, error } = await db().rpc('still_start', {
    p_session: a.session,
    p_kind: a.kind,
    p_planned_s: Math.round(a.plannedS),
    p_voice: a.voice,
    p_sound: a.sound,
    p_timer_min: a.timerMin,
    p_place: a.place ?? null,
  });
  if (error) throw new Error(error.message);
  return String(((data ?? {}) as Raw).id);
}

export interface StillFinish {
  seconds: number;
  counted: boolean;
  bones: number;
  kind: StillKind;
  session: string;
  calmMinWeek: number;
  nightsMonth: number;
}

export async function finishStill(id: string, seconds: number, lockedS: number, ended: 'done' | 'end' | 'later'): Promise<StillFinish> {
  const { data, error } = await db().rpc('still_finish', { p_id: id, p_seconds: Math.round(seconds), p_locked_s: Math.round(lockedS), p_ended: ended });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Raw;
  return {
    seconds: num(d.seconds),
    counted: !!d.counted,
    bones: num(d.bones),
    kind: d.kind as StillKind,
    session: String(d.session ?? ''),
    calmMinWeek: num(d.calm_min_week),
    nightsMonth: num(d.nights_month),
  };
}

export async function cancelStill(id: string): Promise<void> {
  await db().rpc('still_cancel', { p_id: id });
}

// A session the session screen is playing now, so the Move side doesn't
// finish it as one left open.
let playing: string | null = null;
export function setPlayingStill(id: string | null): void {
  playing = id;
}

// One left open (Hound was closed in the night): finish it where it got to,
// at most its plan, and keep it to show in the morning (S5).
const SHOW_KEY = 'hound.still.toShow';

export async function finishLeftOpen(s: StillState): Promise<void> {
  const o = s.open;
  if (!o || o.id === playing) return;
  const elapsed = (Date.now() - new Date(o.startedAt).getTime()) / 1000;
  const r = await finishStill(o.id, Math.min(elapsed, o.plannedS), 0, 'later').catch(() => null);
  if (r?.counted) await AsyncStorage.setItem(SHOW_KEY, JSON.stringify({ ...r, at: Date.now() })).catch(() => {});
}

// A finished session the person never saw the end of: shown once on Be still.
export async function takeToShow(): Promise<StillFinish | null> {
  try {
    const v = await AsyncStorage.getItem(SHOW_KEY);
    if (!v) return null;
    await AsyncStorage.removeItem(SHOW_KEY);
    const r = JSON.parse(v) as StillFinish & { at: number };
    return Date.now() - r.at < 20 * 3600 * 1000 ? r : null;
  } catch {
    return null;
  }
}

export interface StillOverview {
  config: Record<string, number | boolean>;
  tried: number;
  people7d: number;
  people30d: number;
  started7d: number;
  counted7d: number;
  playedOut7d: number;
  ended7d: number;
  minutes7d: number;
  locked7d: number;
  bones7d: number;
  voice: Record<string, number>;
  sound: Record<string, number>;
  timer: Record<string, number>;
  sessions: { session: string; kind: StillKind; n: number; people: number; avgMin: number | null }[];
  places: Record<string, number>;
}

export async function getStillOverview(): Promise<StillOverview> {
  const { data, error } = await db().rpc('admin_still_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Raw;
  return {
    config: (d.config ?? {}) as Record<string, number | boolean>,
    tried: num(d.tried),
    people7d: num(d.people_7d),
    people30d: num(d.people_30d),
    started7d: num(d.started_7d),
    counted7d: num(d.counted_7d),
    playedOut7d: num(d.played_out_7d),
    ended7d: num(d.ended_7d),
    minutes7d: num(d.minutes_7d),
    locked7d: num(d.locked_7d),
    bones7d: num(d.bones_7d),
    voice: (d.voice ?? {}) as Record<string, number>,
    sound: (d.sound ?? {}) as Record<string, number>,
    timer: (d.timer ?? {}) as Record<string, number>,
    sessions: ((d.sessions ?? []) as Raw[]).map((x) => ({
      session: String(x.session),
      kind: x.kind as StillKind,
      n: num(x.n),
      people: num(x.people),
      avgMin: x.avg_min == null ? null : num(x.avg_min),
    })),
    places: (d.places ?? {}) as Record<string, number>,
  };
}

// Your music buttons (Just stretch, Breathe, Be still): taps in the last 30
// days by place and app, and the people who tapped.
export async function getMusicOverview(): Promise<{ people: number; taps: Record<string, number> }> {
  const { data, error } = await db().rpc('admin_music_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Raw;
  return { people: num(d.people), taps: (d.taps ?? {}) as Record<string, number> };
}

export async function setStillConfig(patch: Record<string, number | boolean>): Promise<void> {
  const { error } = await db().rpc('admin_set_still_config', { p: patch });
  if (error) throw new Error(error.message);
}

export function stillAdminLine(o: StillOverview): string {
  if (o.tried === 0) return 'No one has wound down with Hound yet';
  return `${o.people7d} wound down or slept this week · ${o.minutes7d} min`;
}
