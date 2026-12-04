import * as TaskManager from 'expo-task-manager';
import { addFixes, getActiveRecording, RECORD_LOCATION_TASK } from './recorder';
import type { RoutePoint } from '../health/types';

// The GPS for a walk, run, hike or ride recorded in Hound (0317), in the
// foreground and with the phone locked. Defined when the app starts
// (background/index.ts), as background tasks must be.
type Fix = { timestamp: number; coords: { latitude: number; longitude: number; altitude: number | null; accuracy: number | null; speed: number | null } };

TaskManager.defineTask(RECORD_LOCATION_TASK, async ({ data, error }) => {
  if (error) return;
  const active = await getActiveRecording();
  if (!active) return;
  const locations = ((data as { locations?: Fix[] } | undefined)?.locations ?? []).slice().sort((a, b) => a.timestamp - b.timestamp);
  if (!locations.length) return;
  const points: RoutePoint[] = locations.map((l) => ({
    at: l.timestamp,
    lat: l.coords.latitude,
    lng: l.coords.longitude,
    alt: l.coords.altitude,
    acc: l.coords.accuracy,
    speed: l.coords.speed,
  }));
  await addFixes(points);
});
