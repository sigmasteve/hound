// Stop at a distance (Steve, Jan 2027: "click run and have dedicated
// distances, so Hound can stop me when I get to 5K"): picked on Record
// before Start, and when the track reaches it the recording pauses itself
// at the moment it crossed, so the clock and the distance are the real 5K.
// Then Record offers Save it or Keep going. A pause (not a save) because it
// has to work from the background location task with the phone locked.
// Pure, so it's tested in plain node (target.test.mjs).

export interface Target {
  id: string;
  // Metres.
  m: number;
  // "5K", "1 mi".
  label: string;
}

export const MILE_M = 1609.344;

// The choices on Record, for the person's unit: a mile or a km, then the
// race distances.
export function targetChoices(unit: 'mi' | 'km'): Target[] {
  return [
    unit === 'km' ? { id: '1k', m: 1000, label: '1 km' } : { id: '1mi', m: MILE_M, label: '1 mi' },
    { id: '5k', m: 5000, label: '5K' },
    { id: '10k', m: 10000, label: '10K' },
    { id: 'half', m: 21097.5, label: 'Half' },
  ];
}

export function targetById(id: string | null | undefined): Target | null {
  if (!id) return null;
  return [...targetChoices('mi'), ...targetChoices('km')].find((t) => t.id === id) ?? null;
}

// When the track crossed the target between two fixes: the time, assuming
// an even pace between them. Null if this step didn't cross it.
export function crossedAt(prevM: number, prevAt: number, nextM: number, nextAt: number, targetM: number): number | null {
  if (!(targetM > 0) || prevM >= targetM || nextM < targetM) return null;
  const span = nextM - prevM;
  if (!(span > 0) || !(nextAt >= prevAt)) return nextAt;
  const f = (targetM - prevM) / span;
  return Math.round(prevAt + f * (nextAt - prevAt));
}

// "3.21 of 5K", with the distance in the person's unit.
export function progressLine(distanceM: number, t: Target, unit: 'mi' | 'km'): string {
  const d = Math.min(distanceM, t.m) / (unit === 'km' ? 1000 : MILE_M);
  return `${d.toFixed(2)} of ${t.label}`;
}

export function shareDone(distanceM: number, t: Target): number {
  return Math.max(0, Math.min(1, distanceM / t.m));
}
