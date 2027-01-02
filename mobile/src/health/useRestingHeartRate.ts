import { useEffect, useState } from 'react';
import { useHealthProvider } from './HealthContext';
import { REST_LONG_DAYS, restingFor } from '../workouts/restingBaseline';

// Your resting heart rate as Hound uses it now (the steady baseline in
// workouts/restingBaseline.ts), for Move's Today card and Breathless
// (Steve, Dec 2026: "add the resting HR somewhere visible in the app").
// null while it's read, or when Health has no resting readings (no watch,
// the web, Android before heart rate).
// `apps` are the apps that sent the readings (most readings first) and
// `latestApp` the one that sent the latest, as Health names them, so the
// words say WHOOP, Apple Watch, Garmin... only when that's where they came from.
export type RestingNow = { bpm: number; latest: number; readings: number; apps: string[]; latestApp?: string };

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
      .getRestingHeartRates(REST_LONG_DAYS + 2)
      .then((rs) => {
        if (!live) return;
        const bpm = restingFor(rs, Date.now());
        const last = rs.length ? rs[rs.length - 1] : null;
        const counts = new Map<string, number>();
        rs.forEach((r) => r.app && counts.set(r.app, (counts.get(r.app) ?? 0) + 1));
        const apps = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([a]) => a);
        setRest(bpm && last ? { bpm, latest: Math.round(last.bpm), readings: rs.length, apps, latestApp: last.app } : null);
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
    `It's the middle of your resting heart rate readings from the 14 days before today, or the last 3 when that's lower. ` +
    `A workout keeps the one it was first scored with.` +
    (r.apps.length ? ` They come from ${listApps(r.apps)}.` : '') +
    ` Your latest reading is ${r.latest}${r.latestApp && r.apps.length > 1 ? `, from ${r.latestApp}` : ''}.`
  );
}

// "WHOOP", "WHOOP and your Apple Watch", "WHOOP, your Apple Watch and Oura".
function listApps(apps: string[]): string {
  const a = apps.map((x) => (x === 'Apple Watch' || x === 'iPhone' ? `your ${x}` : x));
  return a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
}
