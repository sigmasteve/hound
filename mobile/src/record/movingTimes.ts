import AsyncStorage from '@react-native-async-storage/async-storage';

// Each recording's moving time to the second, kept on the phone (the server
// keeps whole minutes), so Today's work can say a 5K took 27:40, not 28 min.
// The last 60 recordings, by session id.
const KEY = 'hound.record.movingMs';
const KEEP = 60;

export async function saveMovingTime(sessionId: string, ms: number): Promise<void> {
  const all = await getMovingTimes();
  all[sessionId] = Math.round(ms);
  const ids = Object.keys(all);
  for (const id of ids.slice(0, Math.max(0, ids.length - KEEP))) delete all[id];
  await AsyncStorage.setItem(KEY, JSON.stringify(all));
}

export async function getMovingTimes(): Promise<Record<string, number>> {
  try {
    const v = await AsyncStorage.getItem(KEY);
    const o = v ? JSON.parse(v) : {};
    return o && typeof o === 'object' ? o : {};
  } catch {
    return {};
  }
}

// A recording's seconds: the phone's own moving time when it has it, else the
// clock from start to finish when that matches the server's minutes (no
// pauses), else the minutes.
export function recordingSeconds(r: { id: string; startedAt: string; finishedAt: string | null; minutes: number }, moving: Record<string, number>): number {
  const ms = moving[r.id];
  if (ms != null && Math.abs(ms / 60000 - r.minutes) <= 1) return ms / 1000;
  if (r.finishedAt) {
    const s = (Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000;
    if (s > 0 && Math.abs(s / 60 - r.minutes) < 1) return s;
  }
  return r.minutes * 60;
}
