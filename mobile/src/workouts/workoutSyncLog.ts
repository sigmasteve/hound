import AsyncStorage from '@react-native-async-storage/async-storage';

// The last time the phone sent Health's workouts to Hound, and what
// happened (Steve, Dec 2026: a Peloton ride in Apple Health never reached
// Move, and every failure was silent). Kept on the phone and shown on You →
// Health data, so what Health handed over (by app) and the server's answer
// can be seen without a database.

export interface WorkoutSyncLog {
  at: string;
  // What Health returned, before Hound's own and hand-logged ones are left
  // out, by the app that recorded each (copies included).
  read: number;
  byApp: Record<string, number>;
  // Rows sent to the server.
  sent: number;
  // The server's first refusal, if any.
  error: string | null;
  // The newest workout Health returned from another app than Hound.
  newestOther: { name: string; app: string; when: string } | null;
}

const KEY = 'hound.workoutSync.last';
const listeners = new Set<(l: WorkoutSyncLog) => void>();

export async function noteWorkoutSync(l: WorkoutSyncLog): Promise<void> {
  listeners.forEach((f) => f(l));
  await AsyncStorage.setItem(KEY, JSON.stringify(l)).catch(() => {});
}

export async function getWorkoutSyncLog(): Promise<WorkoutSyncLog | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as WorkoutSyncLog) : null;
  } catch {
    return null;
  }
}

export function onWorkoutSync(f: (l: WorkoutSyncLog) => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
