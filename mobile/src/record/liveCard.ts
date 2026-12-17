import { clock, metersToMiles, paceText, type RecordKind } from './track';
import { distanceUnit, loadDistanceUnit, toUnit, unitLong } from '../units/distance';
import { splitLine } from './pacePings';
import { autoStopSince } from './autoPause';

// The background task that keeps the card current may start before the
// app has read the person's unit (0351).
loadDistanceUnit().catch(() => {});
import type { ActiveRecording } from './recorder';

// What the live display on the lock screen shows for a recording (0332):
// the iPhone's Live Activity and Android's pinned notification share it.

export const KIND_WORD: Record<RecordKind, string> = { walk: 'Walking', run: 'Running', hike: 'Hiking', ride: 'Riding' };
export const KIND_SYMBOL = { walk: 'figure.walk', run: 'figure.run', hike: 'figure.hiking', ride: 'figure.outdoor.cycle' } as const;
export type KindSymbol = (typeof KIND_SYMBOL)[RecordKind];

export interface LiveCard {
  kind: RecordKind;
  word: string;
  symbol: KindSymbol;
  paused: boolean;
  // The clock counts up from here (ms) while it's running; paused, `clock` says it.
  base: number;
  clock: string;
  // The distance, in the person's unit (0351; the name stays `miles` for
  // the layouts already out there), and that unit.
  miles: string;
  unitShort?: string;
  unitLong?: string;
  pace: string;
  paceUnit: string;
  url: string;
  // The last mile's (or km's) pace ping (pacePings.ts): "Mile 3 · 9:42 · avg 9:55".
  split?: string;
}

export function liveCard(r: ActiveRecording, url: string, now = Date.now()): LiveCard {
  // Moving time, as recorder.ts's movingMs (not imported: it imports this),
  // auto-paused at a stop too (autoPause.ts).
  const auto = autoStopSince(r, now);
  const moving = Math.max(0, now - r.startedAt - r.pausedMs - (r.pausedAt != null ? now - r.pausedAt : 0) - (auto != null ? Math.max(0, now - auto) : 0));
  const p = paceText(r.kind, r.track.distanceM, moving);
  return {
    kind: r.kind,
    word: r.pausedAt != null ? 'Paused' : auto != null ? 'Auto-paused' : KIND_WORD[r.kind],
    symbol: KIND_SYMBOL[r.kind],
    paused: r.pausedAt != null || auto != null,
    base: now - moving,
    clock: clock(moving),
    miles: toUnit(metersToMiles(r.track.distanceM)).toFixed(2),
    unitShort: distanceUnit(),
    unitLong: unitLong(),
    pace: p.value,
    paceUnit: p.unit === 'a mile' ? '/mi' : p.unit === 'a km' ? '/km' : p.unit,
    url,
    split: r.lastSplit ? splitLine(r.lastSplit) : undefined,
  };
}

// Whether it's worth sending now: at once when it pauses, resumes or
// starts; else every few seconds as the miles go up.
export function liveThrottle(): (card: LiveCard) => boolean {
  let last = '';
  let at = 0;
  return (card) => {
    const key = `${card.kind}|${card.paused}`;
    const now = Date.now();
    if (key !== last || now - at >= 4000) {
      last = key;
      at = now;
      return true;
    }
    return false;
  };
}
