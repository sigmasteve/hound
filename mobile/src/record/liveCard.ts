import { clock, metersToMiles, paceText, type RecordKind } from './track';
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
  miles: string;
  pace: string;
  paceUnit: string;
  url: string;
}

export function liveCard(r: ActiveRecording, url: string, now = Date.now()): LiveCard {
  // Moving time, as recorder.ts's movingMs (not imported: it imports this).
  const moving = Math.max(0, now - r.startedAt - r.pausedMs - (r.pausedAt != null ? now - r.pausedAt : 0));
  const p = paceText(r.kind, r.track.distanceM, moving);
  return {
    kind: r.kind,
    word: r.pausedAt != null ? 'Paused' : KIND_WORD[r.kind],
    symbol: KIND_SYMBOL[r.kind],
    paused: r.pausedAt != null,
    base: now - moving,
    clock: clock(moving),
    miles: metersToMiles(r.track.distanceM).toFixed(2),
    pace: p.value,
    paceUnit: p.unit === 'a mile' ? '/mi' : p.unit,
    url,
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
