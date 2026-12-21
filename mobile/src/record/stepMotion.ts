import { Platform } from 'react-native';
import { packFunModules } from '../packFun/packFunSensors';

// Whether the phone's step counter says you're walking (Steve, Dec 2026, a
// screen recording of a walk: "I'm walking the entire time of this
// recording", and Record sat on Auto-paused for a minute with its steps
// still going up). The GPS can read still while you walk (a fix a second that
// barely moves, a speed of 0 from a phone in a hand or pocket), so auto-pause
// asks the step counter too: steps in the last few seconds are moving,
// whatever the GPS says.
//
// iPhone asks the motion chip for any span (CMPedometer), from the background
// location task too. Android can only watch the live counter while Hound runs
// (the recording's foreground service keeps it running), so it keeps a short
// log of what it saw.

// Steps in this window at least are walking: a slow walk is over 1.5 steps a
// second; a red light is a shuffle or two.
export const STEP_WINDOW_MS = 10000;
export const STEP_MIN = 8;
// Over a span, this many steps a second means you walked the whole of it.
export const WALKED_RATE = 0.8;

let log: { at: number; total: number }[] = [];
let sub: { remove: () => void } | null = null;

// Android: watch the live counter while a recording goes (iPhone needs none).
export function watchRecordingSteps(): void {
  if (Platform.OS === 'ios' || sub) return;
  const m = packFunModules();
  if (!m) return;
  try {
    sub = m.sensors.Pedometer.watchStepCount((r) => {
      const at = Date.now();
      log.push({ at, total: r.steps });
      // Ten minutes is plenty for any stop.
      while (log.length > 1 && at - log[0].at > 600000) log.shift();
    });
  } catch {
    sub = null;
  }
}

export function stopRecordingSteps(): void {
  sub?.remove();
  sub = null;
  log = [];
}

// Steps between two times, or null when the phone can't say.
export async function stepsBetween(from: number, to: number): Promise<number | null> {
  if (to <= from) return 0;
  const m = packFunModules();
  if (!m) return null;
  if (Platform.OS === 'ios') {
    try {
      const r = await m.sensors.Pedometer.getStepCountAsync(new Date(from), new Date(to));
      return r.steps;
    } catch {
      return null;
    }
  }
  // Android: the log's count across the span, if it covers it (the watch
  // counts from when it began, so the first entry is the span's floor).
  if (!log.length || log[0].at > from) return null;
  let start = log[0].total;
  let end = start;
  for (const e of log) {
    if (e.at <= from) start = e.total;
    if (e.at <= to) end = e.total;
  }
  return Math.max(0, end - start);
}

// Walking right now: STEP_MIN steps in the last STEP_WINDOW_MS. Null when the
// phone can't say (then the GPS decides alone, as before).
export async function stepsSayMoving(now = Date.now()): Promise<boolean | null> {
  const n = await stepsBetween(now - STEP_WINDOW_MS, now);
  return n == null ? null : n >= STEP_MIN;
}

// You walked through the whole of a span (a stop that wasn't one).
export async function walkedThrough(from: number, to: number): Promise<boolean> {
  const secs = (to - from) / 1000;
  if (secs <= 0) return false;
  const n = await stepsBetween(from, to);
  return n != null && n >= secs * WALKED_RATE;
}
