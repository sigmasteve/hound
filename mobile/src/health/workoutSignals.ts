// What Health knows about a workout beyond its name, miles and minutes
// (0308, Steve, Dec 2026): a diagnostic, to find out whether Peloton (and
// others) record anything that tells a tread bootcamp from a bike one.
// Saved with the workout in workout_history.signals for the last few
// days' workouts; nothing in Hound reads it yet. iPhone: the activity
// type, the recording app and device, HealthKit's total distance, every
// statistic attached that Hound can read, the metadata and the activity
// parts. Android: the session's type, title, segments and laps.

export type WorkoutSignals = Record<string, unknown>;

// Which recent workouts get a look: any with miles, and the mixed kinds
// (a bootcamp is Cross Training) whether or not they have miles.
export function wantsSignals(w: { distanceMi?: number; name: string }): boolean {
  return (w.distanceMi ?? 0) > 0 || /cross|hiit|mixed|other|workout|boot|interval|fitness|cardio/i.test(w.name);
}

const MAX_KEYS = 40;
const MAX_TEXT = 120;

// A value that fits in a small JSON: text cut short, numbers rounded,
// anything nested as short text.
export function cleanValue(v: unknown): unknown {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.slice(0, MAX_TEXT);
  if (v instanceof Date) return v.toISOString();
  try {
    return JSON.stringify(v).slice(0, MAX_TEXT);
  } catch {
    return String(v).slice(0, MAX_TEXT);
  }
}

export function cleanMap(m: unknown): Record<string, unknown> {
  if (!m || typeof m !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(m as Record<string, unknown>).slice(0, MAX_KEYS)) out[k.slice(0, 80)] = cleanValue(v);
  return out;
}

// HealthKit's identifiers without their long prefix: "DistanceCycling".
export function shortType(id: string): string {
  return id.replace(/^HK(Quantity|Category)TypeIdentifier/, '');
}
