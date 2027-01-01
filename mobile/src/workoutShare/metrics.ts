import type { Recording } from '../record/recordApi';
import { activeKcal } from '../record/calories';
import { fmtPts } from '../move/move';
import { paceText, toUnit, unitShort, type DistanceUnit } from '../units/distance';
import type { RunWeather } from './weather';

// What can go on the workout share card (Steve, Dec 2026: "Similar to
// year-end review card, I should be able to add metrics to the card"; WS5 on
// the design canvas). The distance is always the big number; four of these go
// under it, picked once and kept on the phone. Pure.

export type MetricKey = 'time' | 'pace' | 'calories' | 'temp' | 'steps' | 'climb' | 'points' | 'laps';

export const METRICS: { key: MetricKey; name: string }[] = [
  { key: 'time', name: 'Time' },
  { key: 'pace', name: 'Pace' },
  { key: 'calories', name: 'Calories' },
  { key: 'temp', name: 'Temperature' },
  { key: 'steps', name: 'Steps' },
  { key: 'climb', name: 'Climb' },
  { key: 'points', name: 'Move points' },
  { key: 'laps', name: 'Laps of a track' },
];

// Steve's pick: time, pace, calories and temperature to start.
export const DEFAULT_METRICS: MetricKey[] = ['time', 'pace', 'calories', 'temp'];
export const MAX_METRICS = 4;

export interface MetricValue {
  v: string;
  l: string;
}

// A 400 m track: 12.5 laps reads "12½".
export function lapsText(mi: number): string | null {
  const laps = Math.round(((mi * 1609.344) / 400) * 2) / 2;
  if (laps < 0.5) return null;
  const whole = Math.floor(laps);
  return laps === whole ? whole.toLocaleString('en-US') : `${whole > 0 ? whole.toLocaleString('en-US') : ''}½`;
}

// °F where distances are in miles, °C elsewhere.
export function tempText(c: number, u: DistanceUnit): string {
  return u === 'mi' ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`;
}

export function caloriesOf(r: Pick<Recording, 'kind' | 'minutes' | 'distanceMi' | 'climbFt'>, weightKg: number | null): number {
  return activeKcal({
    kind: r.kind,
    movingMin: r.minutes,
    distanceM: r.distanceMi * 1609.344,
    climbM: r.climbFt == null ? 0 : r.climbFt * 0.3048,
    weightKg,
  });
}

// Every metric this run has a value for; one it hasn't (no weather, no steps)
// is left out.
export function metricValues(
  r: Recording,
  opts: { weightKg: number | null; weather: RunWeather | null; u: DistanceUnit },
): Partial<Record<MetricKey, MetricValue>> {
  const out: Partial<Record<MetricKey, MetricValue>> = {};
  if (r.minutes > 0) {
    const h = Math.floor(r.minutes / 60);
    out.time = h > 0 ? { v: `${h}:${String(r.minutes % 60).padStart(2, '0')}`, l: 'hours' } : { v: `${r.minutes}`, l: 'min' };
  }
  if (r.kind === 'ride') {
    if (r.distanceMi >= 0.05 && r.minutes > 0) {
      out.pace = { v: (toUnit(r.distanceMi, opts.u) / (r.minutes / 60)).toFixed(1), l: opts.u === 'km' ? 'km/h' : 'mph' };
    }
  } else {
    const p = paceText(r.minutes, r.distanceMi, opts.u);
    if (p) out.pace = { v: p.split(' ')[0], l: `per ${unitShort(opts.u) === 'km' ? 'km' : 'mile'}` };
  }
  const kcal = caloriesOf(r, opts.weightKg);
  if (kcal > 0) out.calories = { v: kcal.toLocaleString('en-US'), l: 'calories' };
  if (opts.weather?.tempC != null) {
    out.temp = { v: tempText(opts.weather.tempC, opts.u), l: opts.weather.label };
  }
  if (r.steps != null && r.steps > 0 && r.kind !== 'ride') out.steps = { v: fmtPts(r.steps), l: 'steps' };
  if (r.climbFt != null && r.climbFt >= 1) {
    out.climb = opts.u === 'km' ? { v: `${Math.round(r.climbFt * 0.3048)} m`, l: 'climb' } : { v: `${Math.round(r.climbFt)} ft`, l: 'climb' };
  }
  if (r.pts > 0) out.points = { v: fmtPts(r.pts), l: 'Move points' };
  const laps = lapsText(r.distanceMi);
  if (laps) out.laps = { v: laps, l: 'laps of a track' };
  return out;
}

// The four on the card: your picks that have a value, in your order, then the
// defaults and the rest to fill the gaps.
export function shownMetrics(picks: MetricKey[], values: Partial<Record<MetricKey, MetricValue>>): MetricKey[] {
  const out: MetricKey[] = [];
  for (const k of [...picks, ...DEFAULT_METRICS, ...METRICS.map((m) => m.key)]) {
    if (out.length >= MAX_METRICS) break;
    if (values[k] && !out.includes(k)) out.push(k);
  }
  return out;
}

// Tapping a metric in the list: on comes off, off goes on while there's room.
export function togglePick(picks: MetricKey[], k: MetricKey): MetricKey[] {
  if (picks.includes(k)) return picks.filter((x) => x !== k);
  if (picks.length >= MAX_METRICS) return picks;
  return [...picks, k];
}

// "Morning run", "Evening walk": by the hour it started.
export function runTitle(kind: Recording['kind'], startedAt: string): string {
  const h = new Date(startedAt).getHours();
  const when = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  const what = { walk: 'walk', run: 'run', hike: 'hike', ride: 'ride' }[kind];
  return `${when} ${what}`;
}

// The Stats card and the number sticker put a name over each number (Time,
// Pace ...), so the unit goes with the number: "31 min", "9:59 /mi".
export function namedMetric(key: MetricKey, m: MetricValue): MetricValue {
  const name = METRICS.find((x) => x.key === key)?.name ?? m.l;
  if (key === 'time') return { l: name, v: m.l === 'min' ? `${m.v} min` : m.v };
  if (key === 'pace') {
    if (m.l.startsWith('per ')) return { l: name, v: `${m.v} /${m.l === 'per km' ? 'km' : 'mi'}` };
    return { l: 'Speed', v: `${m.v} ${m.l}` };
  }
  if (key === 'laps') return { l: 'Laps', v: m.v };
  return { l: name, v: m.v };
}
