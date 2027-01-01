// Which step sources to read a workout's minutes from (Jan 2027; Steve, after
// his wife's treadmill walks came out at ~1,200 steps a mile: she and the
// other person behind most of the low ones wear a WHOOP).
//
// Some apps write a day's steps as one long record (WHOOP's forum: one
// record a day with the whole total). When that app is above the watch in
// Health's Data Sources & Access, Health counts its record instead of the
// watch's wherever they overlap, and a long record spread over the day is a
// few steps a minute. So a treadmill minute with 150 steps on the watch read
// as 7, fell under the walking line, and the workout's steps looked missing.
//
// This only picks sources; Health still merges the ones kept (the watch and
// the phone) so nothing is counted twice. Day totals don't use it: a long
// record's whole count is still in the day, it just can't say which minute.
//   'all':  no long records in the window, read as before
//   'some': read only these sources (by bundle id)
//   'none': every source here writes long records: read as before (their
//           few steps a minute are under the walking line, so the minutes
//           go by heart rate or the flat rate, as they always have)
//
// Apple's own sources (the watch, the phone, steps typed into the Health
// app, all com.apple.health...) are never left out, however long a record:
// losing them would be worse than the bug.

// A record longer than this can't say which minute its steps were in. A
// watch or phone writes records of a few minutes at most.
export const LONG_RECORD_MIN = 30;

export interface StepRecord {
  start: number;
  end: number;
  bundle: string;
}

export function isAppleSource(bundle: string): boolean {
  return /^com\.apple\.health/i.test(bundle);
}

export type MinuteSources = { mode: 'all' } | { mode: 'some'; bundles: string[] } | { mode: 'none' };

export function minuteSources(records: StepRecord[], allBundles: string[]): MinuteSources {
  const long = new Set<string>();
  for (const r of records) {
    if (r.bundle && !isAppleSource(r.bundle) && r.end - r.start > LONG_RECORD_MIN * 60_000) long.add(r.bundle);
  }
  if (long.size === 0) return { mode: 'all' };
  // Every source that wrote steps here, whether or not a record of theirs
  // came back in the sample list.
  const everyone = new Set([...allBundles, ...records.map((r) => r.bundle)].filter(Boolean));
  const keep = [...everyone].filter((b) => !long.has(b));
  return keep.length > 0 ? { mode: 'some', bundles: keep.sort() } : { mode: 'none' };
}
