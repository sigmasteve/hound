import { supabase } from '../lib/supabase';
import { localDayKey } from '../challenges/challengeDays';
import { invalidateLoggedSamples } from '../workouts/loggedWorkouts';
import type { RecordKind } from './track';

// Recording a walk, run, hike or ride, and counting reps, on the server
// (0317_record_and_reps.sql).

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Hound isn’t connected.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}
const num = (v: unknown) => Number(v ?? 0) || 0;

export async function startRecording(kind: RecordKind): Promise<{ id: string; startedAt: string }> {
  const d = await rpc<any>('move_record_start', { p_kind: kind });
  return { id: String(d.id), startedAt: String(d.started_at) };
}

export async function cancelRecording(id: string): Promise<void> {
  await rpc('move_session_cancel', { p_id: id });
}

export interface RecordFinish {
  minutes: number;
  distanceMi: number;
  pts: number;
  today: number;
}

export async function finishRecording(p: {
  id: string;
  minutes: number;
  distanceMi: number;
  climbFt: number;
  steps: number | null;
  route: [number, number][];
  healthSaved: boolean;
  now?: Date;
}): Promise<RecordFinish> {
  const d = await rpc<any>('move_record_finish', {
    p_id: p.id,
    p_minutes: p.minutes,
    p_distance_mi: Math.round(p.distanceMi * 100) / 100,
    p_climb_ft: Math.round(p.climbFt),
    p_steps: p.steps,
    p_route: p.route,
    p_health_saved: p.healthSaved,
    p_local_date: localDayKey(p.now ?? new Date()),
  });
  invalidateLoggedSamples();
  return { minutes: num(d?.minutes), distanceMi: num(d?.distance_mi), pts: num(d?.pts), today: num(d?.today) };
}

// Auto-pause (0426): whether it was on for a recording, and its stops.
export async function noteAutoPause(sessionId: string, on: boolean, count: number, ms: number): Promise<void> {
  await rpc('note_auto_pause', { p_session: sessionId, p_on: on, p_count: count, p_secs: Math.round(ms / 1000) });
}

// ── Reps ──

export interface RepConfig {
  poseModelUrl: string;
  cameraEnabled: boolean;
  // Move points a rep, by exercise name (0373), and 'other'.
  perRep: Record<string, number>;
}
const perRepOf = (v: any): Record<string, number> =>
  Object.fromEntries(Object.entries<any>(v ?? {}).map(([k, n]) => [k, Number(n) || 0]));

export async function getRepConfig(): Promise<RepConfig | null> {
  try {
    const d = await rpc<any>('my_rep_config');
    return d ? { poseModelUrl: String(d.pose_model_url), cameraEnabled: d.camera_enabled !== false, perRep: perRepOf(d.per_rep) } : null;
  } catch {
    return null;
  }
}

export interface CountedSet {
  exercise: string;
  method: 'camera' | 'motion';
  reps: number;
  adjusted: number;
  // The hound coach (0348): who coached it, reps too shallow to count,
  // counted from across the room, and whether the barks were on.
  coach?: 'hype' | 'drill' | 'roast';
  shallow?: number;
  across?: boolean;
  sounds?: boolean;
  // 0425: said out loud (1.4.0), or the "Your hound talks" switch off;
  // left out on a build that can't speak.
  voice?: boolean;
}

export async function noteRepCounts(sessionId: string | null, sets: CountedSet[]): Promise<void> {
  if (!sets.length) return;
  await rpc('note_rep_counts', { p_session: sessionId, p_sets: sets });
}

export function noteRepEvent(event: 'model_failed' | 'camera_denied' | 'no_pose' | 'motion_unavailable', detail?: string): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_rep_event', { p_event: event, p_detail: detail ?? null })).catch(() => {});
}

// ── Admin ──

export interface RecordRepsOverview {
  // Pace pings (0403): people who've heard a split, this week, splits, muted.
  pings: { heard: number; heard7d: number; splits: number; muted: number } | null;
  // Auto-pause (0426): recordings this week with it on and off, the people, the stops and minutes paused.
  auto: { on7d: number; off7d: number; people7d: number; stops7d: number; pausedMin7d: number; withStops7d: number } | null;
  // Recorded on the Apple Watch (0515, 1.4.1): this week and ever.
  watch: { workouts7d: number; people7d: number; miles7d: number; minutes7d: number; workouts: number; people: number; byKind7d: Record<string, number> } | null;
  record: {
    tried: number;
    people7d: number;
    started7d: number;
    cancelled7d: number;
    healthSaved7d: number;
    sharedPeople: number;
    shared7d: number;
    pastPeople7d: number;
    // 0332: shown live on the lock screen, and taps on it.
    live7d: number;
    liveIos7d: number;
    liveAndroid7d: number;
    liveTaps7d: number;
    liveTapPeople7d: number;
    byKind: Record<string, { count: number; people: number; miles: number; minutes: number }>;
  };
  reps: {
    tried: number;
    people7d: number;
    sets7d: number;
    reps7d: number;
    cameraSets7d: number;
    motionSets7d: number;
    // 0348: the hound coach.
    coach7d: Record<string, { sets: number; people: number }>;
    coachChangedPeople: number;
    shallow7d: number;
    acrossSets7d: number;
    quietSets7d: number;
    voiceSets7d: number;
    voiceOffSets7d: number;
    voicePeople7d: number;
    adjustedSets7d: number;
    exercises7d: { exercise: string; sets: number; reps: number }[];
    events7d: Record<string, number>;
  };
  config: RepConfig;
}

export async function getRecordRepsOverview(): Promise<RecordRepsOverview | null> {
  try {
    const d = await rpc<any>('admin_record_reps_overview');
    // 0403's pace pings, when it has run.
    const pings = await rpc<any>('admin_pace_pings_overview').catch(() => null);
    // 0426's auto-pause, when it has run.
    const auto = await rpc<any>('admin_auto_pause_overview').catch(() => null);
    // 0515's watch recordings, when it has run.
    const watch = await rpc<any>('admin_watch_record_overview').catch(() => null);
    const r = d?.record ?? {};
    const p = d?.reps ?? {};
    const byKind: RecordRepsOverview['record']['byKind'] = {};
    for (const [k, v] of Object.entries<any>(r.by_kind ?? {})) byKind[k] = { count: num(v.count), people: num(v.people), miles: num(v.miles), minutes: num(v.minutes) };
    return {
      pings: pings ? { heard: num(pings.heard), heard7d: num(pings.heard7d), splits: num(pings.splits), muted: num(pings.muted) } : null,
      auto: auto
        ? { on7d: num(auto.on_7d), off7d: num(auto.off_7d), people7d: num(auto.people_7d), stops7d: num(auto.stops_7d), pausedMin7d: num(auto.paused_min_7d), withStops7d: num(auto.with_stops_7d) }
        : null,
      watch: watch
        ? {
            workouts7d: num(watch.workouts_7d),
            people7d: num(watch.people_7d),
            miles7d: num(watch.miles_7d),
            minutes7d: num(watch.minutes_7d),
            workouts: num(watch.workouts),
            people: num(watch.people),
            byKind7d: Object.fromEntries(Object.entries<any>(watch.by_kind_7d ?? {}).map(([k, v]) => [k, num(v)])),
          }
        : null,
      record: {
        tried: num(r.tried),
        people7d: num(r.people_7d),
        started7d: num(r.started_7d),
        cancelled7d: num(r.cancelled_7d),
        healthSaved7d: num(r.health_saved_7d),
        sharedPeople: num(r.shared_people),
        shared7d: num(r.shared_7d),
        pastPeople7d: num(r.past_people_7d),
        live7d: num(r.live_7d),
        liveIos7d: num(r.live_ios_7d),
        liveAndroid7d: num(r.live_android_7d),
        liveTaps7d: num(r.live_taps_7d),
        liveTapPeople7d: num(r.live_tap_people_7d),
        byKind,
      },
      reps: {
        tried: num(p.tried),
        people7d: num(p.people_7d),
        sets7d: num(p.sets_7d),
        reps7d: num(p.reps_7d),
        cameraSets7d: num(p.camera_sets_7d),
        motionSets7d: num(p.motion_sets_7d),
        coach7d: Object.fromEntries(Object.entries<any>(p.coach_7d ?? {}).map(([k, v]) => [k, { sets: num(v?.sets), people: num(v?.people) }])),
        coachChangedPeople: num(p.coach_changed_people),
        shallow7d: num(p.shallow_7d),
        acrossSets7d: num(p.across_sets_7d),
        quietSets7d: num(p.quiet_sets_7d),
        voiceSets7d: num(p.voice_sets_7d),
        voiceOffSets7d: num(p.voice_off_sets_7d),
        voicePeople7d: num(p.voice_people_7d),
        adjustedSets7d: num(p.adjusted_sets_7d),
        exercises7d: (p.exercises_7d ?? []).map((e: any) => ({ exercise: String(e.exercise), sets: num(e.sets), reps: num(e.reps) })),
        events7d: Object.fromEntries(Object.entries<any>(p.events_7d ?? {}).map(([k, v]) => [k, num(v)])),
      },
      config: { poseModelUrl: String(d?.config?.pose_model_url ?? ''), cameraEnabled: d?.config?.camera_enabled !== false, perRep: {} },
    };
  } catch {
    return null;
  }
}

export async function adminSetRepConfig(url: string | null, cameraEnabled: boolean | null, perRep?: Record<string, number>): Promise<void> {
  await rpc('admin_set_rep_config', { p_url: url, p_camera: cameraEnabled, ...(perRep ? { p_per_rep: perRep } : {}) });
}

export function recordRepsSummary(o: RecordRepsOverview): string {
  return `${o.record.people7d} recorded · ${o.reps.people7d} counted reps this week`;
}

// The day's finished recordings, with their route (0320), for Move's cards.
export interface Recording {
  id: string;
  sourceId: string | null;
  kind: RecordKind;
  startedAt: string;
  // When it finished (0320's finished_at); with no pauses, the exact time.
  finishedAt: string | null;
  minutes: number;
  distanceMi: number;
  climbFt: number | null;
  steps: number | null;
  pts: number;
  healthSaved: boolean;
  points: { at: number; lat: number; lng: number }[];
}

function toRecording(r: any): Recording {
  return {
    id: String(r.id),
    sourceId: r.source_id ?? null,
    kind: r.kind as RecordKind,
    startedAt: String(r.started_at),
    finishedAt: r.finished_at ? String(r.finished_at) : null,
    minutes: num(r.minutes),
    distanceMi: num(r.distance_mi),
    climbFt: r.climb_ft == null ? null : num(r.climb_ft),
    steps: r.steps == null ? null : num(r.steps),
    pts: num(r.pts),
    healthSaved: !!r.health_saved,
    points: (Array.isArray(r.points) ? r.points : [])
      .filter((p: unknown) => Array.isArray(p) && p.length >= 2)
      .map((p: number[]) => ({ at: 0, lat: Number(p[0]), lng: Number(p[1]) })),
  };
}

export async function getMyRecordings(now = new Date()): Promise<Recording[]> {
  try {
    const d = await rpc<any[]>('my_recordings', { p_local_date: localDayKey(now) });
    return (d ?? []).map(toRecording);
  } catch {
    // Before 0320 has run, or offline: Move goes on without the cards.
    return [];
  }
}

// Every recording, newest first (0321: Move → Your walks & rides), a page
// at a time: the next page starts before the last one shown. Null when it
// couldn't be read (before 0321, or offline).
export async function getPastRecordings(before: string | null = null, limit = 20): Promise<Recording[] | null> {
  try {
    const d = await rpc<any[]>('my_past_recordings', { p_before: before, p_limit: limit });
    return (d ?? []).map(toRecording);
  } catch {
    return null;
  }
}

// Share was used on a recording (for Admin).
export function noteRecordingShare(sessionId: string): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_recording_share', { p_session: sessionId })).catch(() => {});
}

// A recording shown live on the lock screen (0332): 'ios' or 'android' once
// it's showing, 'tap' each time it opens the recording. For Admin; never in
// the way.
export function noteRecordingLive(sessionId: string, what: 'ios' | 'android' | 'tap'): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_recording_live', { p_session: sessionId, p_what: what })).catch(() => {});
}
