// The same real-world workout can land in HealthKit/Health Connect as
// two separate records when a paired wearable (Apple Watch, Wear OS)
// and a companion app (e.g. a Peloton-style app) each write their own
// copy of the same session — a known, unresolved gap in both platforms'
// own APIs (even Apple's first-party Fitness app shows the same
// duplicates), not something either provider's query filters out on its
// own. Each provider maps its raw records into the minimal shape below
// and this picks one workout per overlapping-time, same-activity-type
// cluster, preferring whichever copy carries richer data (distance/
// energy present) as the tiebreaker.
//
// This is a heuristic, not an exact match: two genuinely back-to-back
// sessions that happen to touch at one instant would incorrectly merge,
// and two real duplicates whose start/end times don't quite overlap (one
// source stops a few seconds later than the other) would incorrectly
// survive as two. Good enough for the common paired-source case this
// exists for, not a guarantee for every edge case.

export interface DedupeCandidate {
  // Whatever uniquely identifies "same kind of workout" for that
  // platform — HealthKit's own WorkoutActivityType enum (stringified),
  // Health Connect's exerciseType.
  activityKey: string;
  startMs: number;
  endMs: number;
  // Higher wins when two candidates overlap — not used to rank
  // non-overlapping workouts against each other.
  richness: number;
}

// The same session: the same kind of workout overlapping at all, or two
// apps calling it different things (Peloton's "Cross Training" and
// WHOOP's "Functional Strength Training" for one class; Steve, Nov 2026)
// overlapping for at least 80% of the longer one. A short set inside a
// long ride isn't one.
export function sameSession(a: DedupeCandidate, b: DedupeCandidate): boolean {
  const overlap = Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs);
  if (overlap <= 0) return false;
  if (a.activityKey === b.activityKey) return true;
  return overlap >= 0.8 * Math.max(a.endMs - a.startMs, b.endMs - b.startMs);
}

export function pickNonOverlapping<T>(items: readonly T[], keyOf: (item: T) => DedupeCandidate): T[] {
  return pickSessions(items, keyOf).map((s) => s.item);
}

// The same, keeping the copies each kept workout stood in for, so they can
// still be saved with their own app's name (counted once on the server;
// Steve, Nov 2026: say WHOOP, not "Watch or Health").
export function pickSessions<T>(items: readonly T[], keyOf: (item: T) => DedupeCandidate): { item: T; copies: T[] }[] {
  const withKeys = items
    .map((item) => ({ item, key: keyOf(item), copies: [] as T[] }))
    .sort((a, b) => a.key.startMs - b.key.startMs);

  const kept: { item: T; key: DedupeCandidate; copies: T[] }[] = [];
  for (const candidate of withKeys) {
    const overlapIdx = kept.findIndex((k) => sameSession(k.key, candidate.key));
    if (overlapIdx === -1) {
      kept.push(candidate);
    } else if (candidate.key.richness > kept[overlapIdx].key.richness) {
      const was = kept[overlapIdx];
      kept[overlapIdx] = { ...candidate, copies: [...was.copies, was.item] };
    } else {
      kept[overlapIdx].copies.push(candidate.item);
    }
  }
  return kept.map((k) => ({ item: k.item, copies: k.copies }));
}

// The app's name as Hound shows it: Apple's own apps by the device ("Steve's
// Apple Watch" is just "Apple Watch").
export const HOUND_WATCH_APP = 'Hound on Apple Watch';

/** Hound's own: the phone's Record (0317) or the Watch's Record (1.4.1). */
export function isHoundApp(app: string | null | undefined): boolean {
  return app === 'Hound' || app === HOUND_WATCH_APP;
}

export function appLabel(name: string | null | undefined, bundle?: string | null): string | undefined {
  if (bundle && /\.watchkitapp$/i.test(bundle) && /hound/i.test(bundle)) return HOUND_WATCH_APP;
  if (!name) return undefined;
  if (/apple\s*watch/i.test(name)) return 'Apple Watch';
  if (/iphone/i.test(name)) return 'iPhone';
  return name;
}
