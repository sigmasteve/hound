// The resting heart rate a workout is scored against (0280's "Other"
// workouts and 0292's rides: minutes earn by how far the heart rate is
// above resting).
//
// Not the latest reading: a WHOOP and a watch both write one, often
// several bpm apart, and each app copies its own into Health when it
// syncs, so "the latest" flipped between them and a ride's points moved by
// hundreds between syncs (Steve, Dec 2026: 58 from WHOOP, 52 from the
// watch, a ride 480 points apart).
//
// Instead, from the readings taken before the workout started:
//   - the median of the last 14 days (steady: one reading barely moves it,
//     and a week of high readings, a vacation or being ill, only starts to
//     lift it after a week), and
//   - the median of the last 3 days, when there are at least 3 readings
//     (quick: back from that vacation, it's normal again in a few days),
// and the lower of the two. So a short spell of high readings doesn't
// take points off, and coming back to normal is counted at once. Fewer
// than 3 readings in the 14 days: the latest one, as before.

export const REST_LONG_DAYS = 14;
export const REST_SHORT_DAYS = 3;
const MIN_READINGS = 3;
const DAY_MS = 86400000;

export type RestReading = { at: number; bpm: number };

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// The resting heart rate for a workout starting at `startMs`, or null when
// Health has no reading before it.
export function restingFor(readings: readonly RestReading[], startMs: number): number | null {
  const before = readings.filter((r) => r.at <= startMs && r.bpm >= 30 && r.bpm <= 120);
  const long = before.filter((r) => r.at > startMs - REST_LONG_DAYS * DAY_MS).map((r) => r.bpm);
  if (long.length < MIN_READINGS) {
    const last = before.reduce<RestReading | null>((a, r) => (!a || r.at >= a.at ? r : a), null);
    return last ? Math.round(last.bpm) : null;
  }
  const short = before.filter((r) => r.at > startMs - REST_SHORT_DAYS * DAY_MS).map((r) => r.bpm);
  const base = short.length >= MIN_READINGS ? Math.min(median(long), median(short)) : median(long);
  return Math.round(base);
}
