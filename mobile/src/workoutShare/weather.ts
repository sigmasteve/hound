import AsyncStorage from '@react-native-async-storage/async-storage';

// The weather on a run, for the workout share card (Steve, Dec 2026: "the
// temperature (if that is something that we can easily add/have)", then
// "Automatic sky with an override"). Asked of Open-Meteo (free, no key) once
// a recording, with the start point rounded to a tenth of a degree (about
// 10 km), so the exact route never leaves the phone; kept on the phone after.
// The privacy policy says so.

export type Sky = 'dawn' | 'day' | 'night';
export type Precip = 'rain' | 'snow' | null;

export interface RunWeather {
  tempC: number | null;
  // "clear", "cloudy", "rain"...: under the temperature on the card.
  label: string;
  precip: Precip;
  // The sky by the sun, when sunrise and sunset came back.
  sky: Sky | null;
}

// WMO weather codes, as Open-Meteo sends them.
export function precipOf(code: number | null): Precip {
  if (code == null) return null;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return 'rain';
  return null;
}

export function labelOf(code: number | null): string {
  if (code == null) return 'outside';
  if (code <= 1) return 'clear';
  if (code === 2) return 'partly cloudy';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'foggy';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storms';
  return 'outside';
}

// Within 50 minutes of sunrise or sunset is dawn's sky (dusk uses it too),
// between them day, else night.
const EDGE_MS = 50 * 60000;
export function skyBySun(at: number, sunrise: number, sunset: number): Sky {
  if (Math.abs(at - sunrise) <= EDGE_MS || Math.abs(at - sunset) <= EDGE_MS) return 'dawn';
  return at > sunrise && at < sunset ? 'day' : 'night';
}

// Without the sun's times: by the phone's clock.
export function skyByHour(d: Date): Sky {
  const h = d.getHours() + d.getMinutes() / 60;
  if ((h >= 5.5 && h < 7.5) || (h >= 16.5 && h < 18)) return 'dawn';
  return h >= 7.5 && h < 16.5 ? 'day' : 'night';
}

// Open-Meteo's times are the place's own wall clock ("2026-12-26T07:14"),
// with the place's offset from UTC beside them.
export function placeTime(s: string, offsetSec: number): number {
  const [d, t = '00:00'] = s.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return Date.UTC(y, mo - 1, da, h, mi) - offsetSec * 1000;
}

function ymd(ms: number, offsetSec: number): string {
  return new Date(ms + offsetSec * 1000).toISOString().slice(0, 10);
}

// The hour nearest the middle of the run, read out of Open-Meteo's answer.
export function readWeather(j: any, mid: number): RunWeather | null {
  const off = Number(j?.utc_offset_seconds) || 0;
  const times: string[] = j?.hourly?.time ?? [];
  if (!times.length) return null;
  let best = -1;
  let bestGap = Infinity;
  times.forEach((t, i) => {
    const g = Math.abs(placeTime(t, off) - mid);
    if (g < bestGap) {
      bestGap = g;
      best = i;
    }
  });
  if (best < 0 || bestGap > 2 * 3600000) return null;
  const temp = j.hourly.temperature_2m?.[best];
  const code = j.hourly.weather_code?.[best];
  const c = typeof code === 'number' ? code : null;
  const day = ymd(mid, off);
  const di = (j?.daily?.time ?? []).indexOf(day);
  const rise = di >= 0 ? j.daily.sunrise?.[di] : null;
  const set = di >= 0 ? j.daily.sunset?.[di] : null;
  return {
    tempC: typeof temp === 'number' ? temp : null,
    label: labelOf(c),
    precip: precipOf(c),
    sky: rise && set ? skyBySun(mid, placeTime(rise, off), placeTime(set, off)) : null,
  };
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const KEY = (id: string) => `hound.runWeather.${id}`;

// The run's weather, or null (no route, no connection, or too long ago).
export async function getRunWeather(r: { id: string; startedAt: string; minutes: number; points: { lat: number; lng: number }[] }): Promise<RunWeather | null> {
  const kept = await AsyncStorage.getItem(KEY(r.id)).catch(() => null);
  if (kept) {
    try {
      return JSON.parse(kept) as RunWeather;
    } catch {
      // asked again below
    }
  }
  const p = r.points[0];
  if (!p) return null;
  const start = new Date(r.startedAt).getTime();
  const mid = start + (r.minutes * 60000) / 2;
  const ageDays = (Date.now() - start) / 86400000;
  if (!(ageDays >= -1) || ageDays > 3650) return null;
  // The forecast service keeps the last three months; older runs ask the archive.
  const host = ageDays < 80 ? 'https://api.open-meteo.com/v1/forecast' : 'https://archive-api.open-meteo.com/v1/archive';
  const day0 = new Date(start - 86400000).toISOString().slice(0, 10);
  const day1 = new Date(start + 86400000).toISOString().slice(0, 10);
  const q = `latitude=${round1(p.lat)}&longitude=${round1(p.lng)}&hourly=temperature_2m,weather_code&daily=sunrise,sunset&timezone=auto&start_date=${day0}&end_date=${day1}`;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(`${host}?${q}`, { signal: ctl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const w = readWeather(await res.json(), mid);
    // Kept once the run is over a day old, when the hour won't change.
    if (w && ageDays > 1) AsyncStorage.setItem(KEY(r.id), JSON.stringify(w)).catch(() => {});
    return w;
  } catch {
    return null;
  }
}
