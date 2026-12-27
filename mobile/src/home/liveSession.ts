import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { getActiveRecording, movingMs, onRecording, type ActiveRecording } from '../record/recorder';
import { getOpenStretch, onOpenStretch, openStretchSeconds, type OpenStretch } from '../move/openStretch';

// Something going right now that Today's Move ring shows in place of the
// day's total (Steve, Dec 2026: "When I'm stretching, something on today
// should highlight it"): a walk, run, hike or ride being recorded, or Just
// stretch. Breathe and Be still join here as they come.

export type LiveKind = 'recording' | 'stretch';

export interface LiveSession {
  kind: LiveKind;
  // "Walking", "Stretching".
  doing: string;
  paused: boolean;
  // Seconds so far, at a moment (for a clock that ticks on its own).
  secondsAt: (now: number) => number;
  // The small line under the clock.
  sub: string;
  // Where a tap goes.
  route: ['Record', undefined] | ['MoveRoutine', { routineId: string }];
}

const DOING = { walk: 'Walking', run: 'Running', hike: 'Hiking', ride: 'Riding' } as const;

export function liveOf(rec: ActiveRecording | null, st: OpenStretch | null): LiveSession | null {
  if (rec)
    return {
      kind: 'recording',
      doing: DOING[rec.kind],
      paused: rec.pausedAt != null,
      secondsAt: (now) => movingMs(rec, now) / 1000,
      sub: 'Open',
      route: ['Record', undefined],
    };
  if (st)
    return {
      kind: 'stretch',
      doing: 'Stretching',
      paused: st.resumedAt == null,
      secondsAt: (now) => openStretchSeconds(st, now),
      sub: 'Just stretch',
      route: ['MoveRoutine', { routineId: 'stretch_open' }],
    };
  return null;
}

// The session, read on focus and whenever it changes; no ticking here.
export function useLiveSession(): LiveSession | null {
  const [rec, setRec] = useState<ActiveRecording | null>(null);
  const [st, setSt] = useState<OpenStretch | null>(null);
  useEffect(() => {
    const a = onRecording(setRec);
    const b = onOpenStretch(setSt);
    return () => {
      a();
      b();
    };
  }, []);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      getActiveRecording().then((r) => live && setRec(r));
      getOpenStretch().then((s) => live && setSt(s));
      return () => {
        live = false;
      };
    }, []),
  );
  return useMemo(() => liveOf(rec, st), [rec, st]);
}

// A clock that ticks every second while it's on screen.
export function useLiveClock(s: LiveSession | null): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!s || s.paused) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [s]);
  return s ? s.secondsAt(now) : 0;
}

export function liveClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
