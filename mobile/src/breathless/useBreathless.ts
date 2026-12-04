import { useCallback, useEffect, useRef, useState } from 'react';
import type { HealthProvider } from '../health/types';
import { onAppSynced } from '../challenges/appSync';
import { countBreathless, fromHhmm, hhmm, pickMax, type BreathlessMax, type Stretch } from './breathless';
import { getMyBreathless, recordBreathless, setBreathless, type BreathlessDay, type BreathlessPrefs } from './breathlessApi';

// Breathless minutes for Today's row and the Breathless screen (0315): your
// settings and days from the server, today's count worked out here from
// Health's heart rate, and the count sent back (today, and yesterday once
// to finish it) so Admin and games see it.

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const midnight = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

// The days' highs for the max, read once an hour at most.
let dayMaxCache: { at: number; values: number[] } | null = null;
async function dayMaxes(health: HealthProvider): Promise<number[]> {
  if (dayMaxCache && Date.now() - dayMaxCache.at < 3_600_000) return dayMaxCache.values;
  const values = health.getHeartRateDayMax ? await health.getHeartRateDayMax(90).catch(() => []) : [];
  dayMaxCache = { at: Date.now(), values };
  return values;
}
let yesterdaySent: string | null = null;

export interface BreathlessToday {
  minutes: number;
  stretches: Stretch[];
  samples: { at: number; bpm: number }[];
  hasHeartRate: boolean;
}

export function useBreathless(health: HealthProvider) {
  const [prefs, setPrefs] = useState<BreathlessPrefs | null | undefined>(undefined);
  const [days, setDays] = useState<BreathlessDay[]>([]);
  const [today, setToday] = useState<BreathlessToday | null>(null);
  const [max, setMax] = useState<BreathlessMax | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const now = new Date();
    const mine = await getMyBreathless(localDay(now));
    if (!live.current || !mine) {
      if (live.current && mine === null) setPrefs(null);
      return;
    }
    setPrefs(mine.prefs);
    setDays(mine.days);
    if (!mine.prefs?.enabled || !health.getHeartRateSamples) return;
    const m = pickMax(mine.prefs.maxMode, mine.prefs.age, await dayMaxes(health));
    const start = midnight(now);
    const samples = await health.getHeartRateSamples(start, now).catch(() => []);
    const count = countBreathless(samples, m.zone, start.getTime());
    if (!live.current) return;
    setMax(m);
    setToday({ ...count, samples, hasHeartRate: samples.length > 0 });
    // Send today, and yesterday once a day to finish it.
    const send: Parameters<typeof recordBreathless>[0] = [];
    const todayKey = localDay(now);
    const was = mine.days.find((d) => d.day === todayKey);
    if (samples.length > 0 && (!was || was.minutes !== count.minutes || was.zoneBpm !== m.zone)) {
      send.push({ day: todayKey, minutes: count.minutes, zone: m.zone, max: m.max, stretches: count.stretches.map((s) => ({ start: hhmm(s.start), min: s.min })) });
    }
    const y = new Date(start.getTime() - 12 * 3_600_000);
    const yKey = localDay(y);
    if (yesterdaySent !== yKey) {
      const yStart = midnight(y);
      const ySamples = await health.getHeartRateSamples(yStart, start).catch(() => []);
      if (ySamples.length > 0) {
        const yc = countBreathless(ySamples, m.zone, yStart.getTime());
        send.push({ day: yKey, minutes: yc.minutes, zone: m.zone, max: m.max, stretches: yc.stretches.map((s) => ({ start: hhmm(s.start), min: s.min })) });
      }
      yesterdaySent = yKey;
    }
    if (send.length > 0) {
      await recordBreathless(send).catch(() => {});
      if (!live.current) return;
      setDays((cur) => {
        const by = new Map(cur.map((d) => [d.day, d]));
        for (const s of send) by.set(s.day, { day: s.day, minutes: s.minutes, zoneBpm: s.zone, stretches: s.stretches });
        return [...by.values()].sort((a, b) => a.day.localeCompare(b.day));
      });
    }
  }, [health]);

  useEffect(() => {
    load().catch(() => {});
    return onAppSynced(() => {
      load().catch(() => {});
    });
  }, [load]);

  const update = useCallback(
    async (enabled: boolean | null, opts: Parameters<typeof setBreathless>[1] = {}) => {
      const mine = await setBreathless(enabled, opts);
      if (!live.current) return;
      setPrefs(mine.prefs);
      setDays(mine.days);
      await load();
    },
    [load],
  );

  return { prefs, days, today, max, reload: load, update };
}

// A day's stretches from the server, as minutes after midnight.
export const stretchesOf = (d: BreathlessDay | undefined): Stretch[] => (d?.stretches ?? []).map((s) => ({ start: fromHhmm(s.start), min: s.min }));
