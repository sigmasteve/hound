import { useEffect, useState } from 'react';
import { useHealthProvider } from './HealthContext';
import { REST_LONG_DAYS, restingFor } from '../workouts/restingBaseline';

// Your resting heart rate as Hound uses it now (the steady baseline in
// workouts/restingBaseline.ts), for Move's Today card and Breathless
// (Steve, Dec 2026: "add the resting HR somewhere visible in the app").
// null while it's read, or when Health has no resting readings (no watch,
// the web, Android before heart rate).
export type RestingNow = { bpm: number; latest: number; readings: number };

export function useRestingHeartRate(): RestingNow | null {
  const health = useHealthProvider();
  const [rest, setRest] = useState<RestingNow | null>(null);
  useEffect(() => {
    let live = true;
    if (!health.getRestingHeartRates) {
      setRest(null);
      return;
    }
    health
      .getRestingHeartRates(REST_LONG_DAYS + 1)
      .then((rs) => {
        if (!live) return;
        const bpm = restingFor(rs, Date.now());
        const last = rs.length ? rs[rs.length - 1] : null;
        setRest(bpm && last ? { bpm, latest: Math.round(last.bpm), readings: rs.length } : null);
      })
      .catch(() => live && setRest(null));
    return () => {
      live = false;
    };
  }, [health]);
  return rest;
}

// One line on how it's worked out, for a tap on it.
export function restingExplained(r: RestingNow): string {
  return (
    `Rides and workouts with no type earn Move points by how far your heart rate is above ${r.bpm} bpm.\n\n` +
    `It's the middle of your resting heart rate readings from the last 14 days, or the last 3 days when that's lower, ` +
    `so one new reading from your watch or WHOOP doesn't move it. Your latest reading is ${r.latest}.`
  );
}
