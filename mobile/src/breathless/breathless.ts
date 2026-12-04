// Breathless minutes (0315; Steve, Dec 2026): minutes your heart rate is in
// your hard zone, 75% of your max or more, about a 6 or 7 out of 10, where
// talking gets hard. Counted on the phone from Health's heart rate, all
// day, workouts or not.

export const ZONE_SHARE = 0.75;
export const DEFAULT_GOAL = 10;
// With no watch max and no age: a middling max.
const FALLBACK_MAX = 185;
// A watch max under this is someone who hasn't pushed lately, not their
// real max; a zone from it would count brisk walking.
const LOWEST_MAX = 165;

export type MaxMode = 'watch' | 'age';

export interface BreathlessMax {
  max: number;
  zone: number;
  from: 'watch' | 'age' | 'default';
}

// The max from the watch: the second-highest of the days' highs (one
// stray spike can't set it), with at least 4 days of heart rate.
export function watchMax(dayMaxes: number[]): number | null {
  const v = dayMaxes.filter((b) => b >= 100 && b <= 225).sort((a, b) => b - a);
  if (v.length < 4) return null;
  return Math.round(v[1]);
}

export function pickMax(mode: MaxMode, age: number | null, dayMaxes: number[]): BreathlessMax {
  const byAge = age ? 220 - age : null;
  const watch = watchMax(dayMaxes);
  let max: number;
  let from: BreathlessMax['from'];
  if (mode === 'age' && byAge) {
    max = byAge;
    from = 'age';
  } else if (watch) {
    max = Math.max(watch, byAge ? Math.min(byAge, LOWEST_MAX) : LOWEST_MAX);
    from = 'watch';
  } else if (byAge) {
    max = byAge;
    from = 'age';
  } else {
    max = FALLBACK_MAX;
    from = 'default';
  }
  return { max, zone: Math.round(max * ZONE_SHARE), from };
}

export interface Stretch {
  // Local start time, minutes after midnight.
  start: number;
  min: number;
}

export interface BreathlessCount {
  minutes: number;
  stretches: Stretch[];
}

// The minutes with a reading in the zone. Outside a workout a watch reads
// every few minutes, so two readings in the zone up to 3 minutes apart
// count the minutes between them too; inside one it reads every few
// seconds. Stretches join minutes no more than 2 apart.
export function countBreathless(samples: { at: number; bpm: number }[], zone: number, dayStart: number): BreathlessCount {
  const hot = new Set<number>();
  let prev: number | null = null;
  for (const s of [...samples].sort((a, b) => a.at - b.at)) {
    if (s.bpm < zone || s.at < dayStart) {
      if (s.bpm < zone) prev = null;
      continue;
    }
    const m = Math.floor((s.at - dayStart) / 60_000);
    if (m < 0 || m >= 1440) continue;
    hot.add(m);
    if (prev !== null && m - prev > 1 && m - prev <= 3) {
      for (let k = prev + 1; k < m; k++) hot.add(k);
    }
    prev = m;
  }
  const mins = [...hot].sort((a, b) => a - b);
  const stretches: Stretch[] = [];
  for (const m of mins) {
    const last = stretches[stretches.length - 1];
    if (last && m - (last.start + last.min - 1) <= 2) last.min = m - last.start + 1;
    else stretches.push({ start: m, min: 1 });
  }
  // A stretch's minutes are the ones in the zone, not its span.
  for (const st of stretches) st.min = mins.filter((m) => m >= st.start && m < st.start + st.min).length;
  return { minutes: mins.length, stretches };
}

export function clockOf(minuteOfDay: number): string {
  const h = Math.floor(minuteOfDay / 60);
  const m = minuteOfDay % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// "06:42" for the server.
export const hhmm = (minuteOfDay: number) => `${String(Math.floor(minuteOfDay / 60)).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}`;
export const fromHhmm = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
