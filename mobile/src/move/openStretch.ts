import AsyncStorage from '@react-native-async-storage/async-storage';

// Just stretch's session, kept on the phone (MoveStretchOpenScreen), so
// closing Hound or locking the phone for a show doesn't lose it, and Today
// can show it while it goes (home/liveSession.ts).

const KEY = 'hound.stretch.open';

export interface OpenStretch {
  session: string;
  startedAt: number;
  // Seconds stretched before the last resume.
  banked: number;
  // Running since, or null while paused.
  resumedAt: number | null;
  areas: string[];
}

const subs = new Set<(s: OpenStretch | null) => void>();

export async function getOpenStretch(): Promise<OpenStretch | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as OpenStretch) : null;
  } catch {
    return null;
  }
}

export function saveOpenStretch(s: OpenStretch | null): void {
  (s ? AsyncStorage.setItem(KEY, JSON.stringify(s)) : AsyncStorage.removeItem(KEY)).catch(() => {});
  subs.forEach((f) => f(s));
}

export function onOpenStretch(f: (s: OpenStretch | null) => void): () => void {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

export function openStretchSeconds(s: OpenStretch, now = Date.now()): number {
  return s.banked + (s.resumedAt ? (now - s.resumedAt) / 1000 : 0);
}

// Pause and resume from outside the session's screen (Move's card).
export async function pauseOpenStretch(): Promise<void> {
  const s = await getOpenStretch();
  if (!s || s.resumedAt == null) return;
  saveOpenStretch({ ...s, banked: openStretchSeconds(s), resumedAt: null });
}

export async function resumeOpenStretch(): Promise<void> {
  const s = await getOpenStretch();
  if (!s || s.resumedAt != null) return;
  saveOpenStretch({ ...s, resumedAt: Date.now() });
}
