import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase as sb } from '../lib/supabase';
import type { BreathTrack } from './patterns';

// Breathe (0469): the levels, starting and finishing a session, the safety
// sheet, and Nose only from a recording.

export interface BreathLevelState {
  track: BreathTrack;
  level: number;
  done: number;
  bestHold: number | null;
  // null: open. 'locked' (the one before isn't done), 'safety' (the sheet
  // first), 'under16' (holds are 18 and over).
  locked: 'locked' | 'safety' | 'under16' | null;
}

export interface BreathState {
  enabled: boolean;
  unlockAfter: number;
  minSeconds: number;
  firstBones: number;
  bonesToday: boolean;
  under16: boolean;
  noseMin: number;
  caps: Record<number, number>;
  safety: number[];
  calmMinWeek: number;
  levels: BreathLevelState[];
}

type Raw = Record<string, unknown>;
function db() {
  if (!sb) throw new Error('Hound isn’t connected.');
  return sb;
}
const num = (v: unknown, d = 0) => (typeof v === 'number' ? v : v == null ? d : Number(v) || d);

export async function getBreathState(): Promise<BreathState> {
  const { data, error } = await db().rpc('breath_state');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Raw;
  const caps = (d.caps ?? {}) as Record<string, unknown>;
  return {
    enabled: d.enabled !== false,
    unlockAfter: num(d.unlock_after, 5),
    minSeconds: num(d.min_seconds, 60),
    firstBones: num(d.first_bones, 25),
    bonesToday: !!d.bones_today,
    under16: !!d.under16,
    noseMin: num(d.nose_min, 10),
    caps: { 2: num(caps['2'], 60), 3: num(caps['3'], 45), 4: num(caps['4'], 90), 5: num(caps['5'], 120) },
    safety: Array.isArray(d.safety) ? (d.safety as unknown[]).map((x) => num(x)) : [],
    calmMinWeek: num(d.calm_min_week),
    levels: ((d.levels ?? []) as Raw[]).map((l) => ({
      track: l.track as BreathTrack,
      level: num(l.level),
      done: num(l.done),
      bestHold: l.best_hold == null ? null : num(l.best_hold),
      locked: (l.locked as BreathLevelState['locked']) ?? null,
    })),
  };
}

export async function tickBreathSafety(level: 2 | 4 | 5): Promise<void> {
  const { error } = await db().rpc('breath_tick_safety', { p_level: level });
  if (error) throw new Error(error.message);
}

export async function startBreath(track: BreathTrack, level: number, place?: string): Promise<{ id: string; cap: number | null }> {
  const { data, error } = await db().rpc('breath_start', { p_track: track, p_level: level, p_place: place ?? null });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Raw;
  return { id: String(d.id), cap: d.cap == null ? null : num(d.cap) };
}

export interface BreathFinish {
  seconds: number;
  counted: boolean;
  bones: number;
  bestHold: number | null;
  calmMinWeek: number;
  opened: number | null;
}

export async function finishBreath(id: string, seconds: number, holds?: number[]): Promise<BreathFinish> {
  const { data, error } = await db().rpc('breath_finish', { p_id: id, p_seconds: Math.round(seconds), p_holds: holds?.map((h) => Math.round(h)) ?? null });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Raw;
  return {
    seconds: num(d.seconds),
    counted: !!d.counted,
    bones: num(d.bones),
    bestHold: d.best_hold == null ? null : num(d.best_hold),
    calmMinWeek: num(d.calm_min_week),
    opened: d.opened == null ? null : num(d.opened),
  };
}

export async function cancelBreath(id: string): Promise<void> {
  await db().rpc('breath_cancel', { p_id: id });
}

// Nose only: the cue is on for the next recording, kept on the phone.
const NOSE_KEY = 'hound.breathe.nose';

export async function setNoseCue(on: boolean): Promise<void> {
  await (on ? AsyncStorage.setItem(NOSE_KEY, String(Date.now())) : AsyncStorage.removeItem(NOSE_KEY)).catch(() => {});
}

// On for a recording started within 2 hours of picking it.
export async function noseCueOn(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(NOSE_KEY);
    return !!v && Date.now() - Number(v) < 2 * 3600 * 1000;
  } catch {
    return false;
  }
}

export async function noseDone(recordId: string): Promise<{ counted: boolean; bones: number; short: boolean; noseMin: number }> {
  const { data, error } = await db().rpc('breath_nose_done', { p_record: recordId });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Raw;
  return { counted: !!d.counted, bones: num(d.bones), short: !!d.short, noseMin: num(d.nose_min, 10) };
}

export interface BreathOverview {
  config: Record<string, number | boolean>;
  tried: number;
  people7d: number;
  people30d: number;
  sessions7d: number;
  minutes7d: number;
  stopped7d: number;
  bones7d: number;
  cardioPeople: number;
  safety: Record<string, number>;
  levels: { track: BreathTrack; level: number; sessions30d: number; people: number; avgMin: number | null; avgBestHold: number | null; atCap: number }[];
  places: Record<string, number>;
}

export async function getBreathOverview(): Promise<BreathOverview> {
  const { data, error } = await db().rpc('admin_breath_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as Raw;
  return {
    config: (d.config ?? {}) as Record<string, number | boolean>,
    tried: num(d.tried),
    people7d: num(d.people_7d),
    people30d: num(d.people_30d),
    sessions7d: num(d.sessions_7d),
    minutes7d: num(d.minutes_7d),
    stopped7d: num(d.stopped_7d),
    bones7d: num(d.bones_7d),
    cardioPeople: num(d.cardio_people),
    safety: (d.safety ?? {}) as Record<string, number>,
    levels: ((d.levels ?? []) as Raw[]).map((l) => ({
      track: l.track as BreathTrack,
      level: num(l.level),
      sessions30d: num(l.sessions_30d),
      people: num(l.people),
      avgMin: l.avg_min == null ? null : num(l.avg_min),
      avgBestHold: l.avg_best_hold == null ? null : num(l.avg_best_hold),
      atCap: num(l.at_cap),
    })),
    places: (d.places ?? {}) as Record<string, number>,
  };
}

export async function setBreathConfig(patch: Record<string, number | boolean>): Promise<void> {
  const { error } = await db().rpc('admin_set_breath_config', { p: patch });
  if (error) throw new Error(error.message);
}

export function breathAdminLine(o: BreathOverview): string {
  if (o.tried === 0) return 'No one has breathed with Hound yet';
  return `${o.people7d} breathed this week · ${o.minutes7d} min`;
}
