import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { phoneRegion } from '../auth/launchReport';

// Kilometres or miles (0351; Steve, Dec 2026: the regional first batch,
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Hound stores and computes
// every distance in miles, as before; only what people read and type is in
// their unit. The default comes from the phone's region (miles where
// people use them, km everywhere else); a choice in Settings is kept on the
// phone and told to the server (`set_distance_unit`) for Admin.

export type DistanceUnit = 'mi' | 'km';

const KM_PER_MI = 1.609344;
const KEY = 'hound.distanceUnit';
// Where miles are the everyday unit.
const MILE_REGIONS = new Set(['US', 'GB', 'LR', 'MM', 'PR', 'GU', 'VI', 'AS', 'MP']);

let chosen: DistanceUnit | null = null;
let loaded = false;
const listeners = new Set<(u: DistanceUnit) => void>();

// The phone's own default, before any choice: miles when the region is
// unknown (Hound's behaviour so far).
export function regionDefaultUnit(): DistanceUnit {
  const r = phoneRegion();
  return !r || MILE_REGIONS.has(r) ? 'mi' : 'km';
}

export function distanceUnit(): DistanceUnit {
  return chosen ?? regionDefaultUnit();
}

// Whether the person picked it (Settings), rather than the region.
export function distanceUnitChosen(): boolean {
  return chosen !== null;
}

export async function loadDistanceUnit(): Promise<DistanceUnit> {
  if (!loaded) {
    try {
      const v = await AsyncStorage.getItem(KEY);
      if (v === 'mi' || v === 'km') chosen = v;
    } catch {
      // The region's default.
    }
    loaded = true;
    const u = distanceUnit();
    listeners.forEach((l) => l(u));
  }
  return distanceUnit();
}

export function setDistanceUnit(u: DistanceUnit): void {
  chosen = u;
  loaded = true;
  listeners.forEach((l) => l(u));
  AsyncStorage.setItem(KEY, u).catch(() => {});
  if (supabase) Promise.resolve(supabase.rpc('set_distance_unit', { p_unit: u })).catch(() => {});
}

// Rerenders when the unit changes (or finishes loading).
export function useDistanceUnit(): DistanceUnit {
  const [u, setU] = useState<DistanceUnit>(distanceUnit());
  useEffect(() => {
    listeners.add(setU);
    if (!loaded) loadDistanceUnit().catch(() => {});
    else setU(distanceUnit());
    return () => {
      listeners.delete(setU);
    };
  }, []);
  return u;
}

// Miles to the person's unit, and back.
export function toUnit(mi: number, u: DistanceUnit = distanceUnit()): number {
  return u === 'km' ? mi * KM_PER_MI : mi;
}
export function fromUnit(x: number, u: DistanceUnit = distanceUnit()): number {
  return u === 'km' ? x / KM_PER_MI : x;
}

export function unitShort(u: DistanceUnit = distanceUnit()): 'km' | 'mi' {
  return u;
}

export function unitLong(n?: number, u: DistanceUnit = distanceUnit()): string {
  const one = n === 1;
  return u === 'km' ? (one ? 'kilometre' : 'kilometres') : one ? 'mile' : 'miles';
}

// "5.2 km" / "3.2 mi". `digits` decimals (1 by default); `whole` rounds a
// goal or a course's length; `long` says "kilometres" / "miles".
export function fmtDist(mi: number, opts: { digits?: number; whole?: boolean; long?: boolean; u?: DistanceUnit } = {}): string {
  const u = opts.u ?? distanceUnit();
  const v = toUnit(mi, u);
  const text = opts.whole ? Math.round(v).toLocaleString('en-US') : numText(v, opts.digits ?? 1);
  return `${text} ${opts.long ? unitLong(Math.round(v * 10) / 10, u) : u}`;
}

// A number in the person's unit, no unit word: a goal or a course length
// rounded like `formatMiles` (whole from 100, else one decimal).
export function distNumber(mi: number, u: DistanceUnit = distanceUnit()): string {
  const v = toUnit(mi, u);
  return v >= 100 ? Math.round(v).toLocaleString('en-US') : (Math.round(v * 10) / 10).toString();
}

function numText(v: number, digits: number): string {
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

// "5:42 /km" or "9:10 /mi"; null without a distance.
export function paceText(minutes: number, mi: number, u: DistanceUnit = distanceUnit()): string | null {
  const d = toUnit(mi, u);
  if (!(d > 0.01) || !(minutes > 0)) return null;
  const per = minutes / d;
  let m = Math.floor(per);
  let s = Math.round((per - m) * 60);
  if (s === 60) {
    m += 1;
    s = 0;
  }
  return `${m}:${String(s).padStart(2, '0')} /${u}`;
}

// A goal typed in the person's unit, kept in miles so it reads back the
// same: 100 km is stored as 62.137…, shown again as 100.
export function goalToMiles(typed: number, u: DistanceUnit = distanceUnit()): number {
  return u === 'km' ? typed / KM_PER_MI : typed;
}
export function goalFromMiles(mi: number, u: DistanceUnit = distanceUnit()): number {
  return u === 'km' ? Math.round(mi * KM_PER_MI * 100) / 100 : mi;
}

// The country the default came from, for Settings' line.
export function regionName(): string | null {
  const r = phoneRegion();
  if (!r) return null;
  try {
    const D = (Intl as unknown as { DisplayNames?: new (l: string[], o: { type: string }) => { of: (c: string) => string | undefined } }).DisplayNames;
    if (D) return new D(['en'], { type: 'region' }).of(r) ?? r;
  } catch {
    // The code.
  }
  return r;
}
