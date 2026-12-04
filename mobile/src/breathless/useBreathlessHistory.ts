import { useEffect, useRef, useState } from 'react';
import type { HealthProvider } from '../health/types';
import { countBreathless, hhmm, type BreathlessMax } from './breathless';
import { getBreathlessDays, recordBreathless, type BreathlessDay } from './breathlessApi';

// Breathless minutes' history (0316): the server's days for the range, plus
// the 6 before it for the trend line. A past day the server doesn't have is
// worked out from Health once and saved: from the day's highest heart rate
// alone when it never reached the zone (0 minutes), from its readings when
// it did. A day Health has no heart rate for is left empty, not saved, so
// a watch that syncs late still fills it in.

export const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayStart = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
// Days already worked out this session, so a range switch doesn't read again.
const filledThisSession = new Set<string>();

export interface HistoryState {
  // Range + 6 days, oldest first, today last.
  keys: string[];
  byDay: Map<string, BreathlessDay>;
  loading: boolean;
  // Days being read from Health right now.
  filling: number;
}

export function useBreathlessHistory(health: HealthProvider, range: number, max: BreathlessMax | null): HistoryState {
  const [byDay, setByDay] = useState<Map<string, BreathlessDay>>(new Map());
  const [loading, setLoading] = useState(true);
  const [filling, setFilling] = useState(0);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const span = range + 6;
  const now = new Date();
  const keys: string[] = [];
  for (let i = span - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    keys.push(localDay(d));
  }
  const first = keys[0];
  const today = keys[keys.length - 1];
  const zone = max?.zone ?? null;
  const maxBpm = max?.max ?? null;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const days = (await getBreathlessDays(first, today)) ?? [];
      if (cancelled || !live.current) return;
      const map = new Map(days.map((d) => [d.day, d]));
      setByDay(new Map(map));
      setLoading(false);
      // Fill in the past days the server doesn't have, from Health.
      if (!zone || !health.getHeartRateDailyMax || !health.getHeartRateSamples) return;
      const want = keys.slice(0, -1).filter((k) => !map.has(k) && !filledThisSession.has(`${k}:${zone}`));
      if (want.length === 0) return;
      const dailyMax = new Map((await health.getHeartRateDailyMax(span + 1).catch(() => [])).map((d) => [d.day, d.max]));
      const todo = want.filter((k) => dailyMax.has(k));
      if (cancelled || todo.length === 0) return;
      setFilling(todo.length);
      const send: Parameters<typeof recordBreathless>[0] = [];
      for (const k of todo) {
        let minutes = 0;
        let stretches: { start: string; min: number }[] = [];
        if ((dailyMax.get(k) ?? 0) >= zone) {
          const start = dayStart(k);
          const end = new Date(start);
          end.setDate(end.getDate() + 1);
          const samples = await health.getHeartRateSamples(start, end).catch(() => []);
          const c = countBreathless(samples, zone, start.getTime());
          minutes = c.minutes;
          stretches = c.stretches.map((s) => ({ start: hhmm(s.start), min: s.min }));
        }
        if (cancelled) return;
        send.push({ day: k, minutes, zone, max: maxBpm, stretches });
        map.set(k, { day: k, minutes, zoneBpm: zone, stretches });
        filledThisSession.add(`${k}:${zone}`);
        if (live.current) setFilling((n) => Math.max(0, n - 1));
      }
      if (live.current) setByDay(new Map(map));
      for (let i = 0; i < send.length; i += 31) await recordBreathless(send.slice(i, i + 31)).catch(() => {});
    })().catch(() => {
      if (live.current) setLoading(false);
    });
    return () => {
      cancelled = true;
      if (live.current) setFilling(0);
    };
    // keys follow first/today and span.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [health, first, today, span, zone, maxBpm]);

  return { keys, byDay, loading, filling };
}
