import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { supabase } from '../lib/supabase';
import type { HealthProvider } from '../health/types';
import { thin } from './track';
import { HAS_WATCH_RECORD } from '../health/nativeBuild';

// Walks, runs, hikes and rides recorded on Hound's Apple Watch app (1.4.1)
// are saved to Apple Health, not to Hound's server, so Move counts them like
// any watch workout. This copies each one into Your walks & rides (0516,
// `watch_recording_save`): its route (read from Health), distance and time,
// with the steps and Move points the server already has for the workout. The
// copy counts for nothing itself, so nothing counts twice. Steve, Dec 2026:
// "Recorded on my watch 0.11 miles but it's not in my app".

const SENT_KEY = 'hound.watch.recordingsSent';

// id → how many route points it was sent with, so one sent before its route
// could be read goes again once it can.
async function sent(): Promise<Record<string, number>> {
  try {
    return JSON.parse((await AsyncStorage.getItem(SENT_KEY)) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export async function syncWatchRecordings(health: HealthProvider): Promise<void> {
  if (!HAS_WATCH_RECORD || !supabase || !health.getHoundWatchRecordings || AppState.currentState !== 'active') return;
  const recs = await health.getHoundWatchRecordings().catch(() => []);
  if (recs.length === 0) return;
  const done = await sent();
  let changed = false;
  for (const r of recs) {
    const route = thin(r.points).map((p) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5] as [number, number]);
    if (r.id in done && done[r.id] >= route.length) continue;
    const { error } = await supabase.rpc('watch_recording_save', {
      p_source: r.id,
      p_kind: r.kind,
      p_started: r.start.toISOString(),
      p_finished: r.end.toISOString(),
      p_minutes: r.minutes,
      p_distance_mi: Math.round(r.distanceMi * 100) / 100,
      p_climb_ft: r.climbFt,
      p_route: route,
    });
    // A server without 0516 (or offline): try again next time.
    if (error) continue;
    done[r.id] = route.length;
    changed = true;
  }
  if (changed) {
    // Two weeks back is all Health is asked for, so older ids can go.
    const keep = new Set(recs.map((r) => r.id));
    for (const k of Object.keys(done)) if (!keep.has(k)) delete done[k];
    await AsyncStorage.setItem(SENT_KEY, JSON.stringify(done)).catch(() => {});
  }
}
