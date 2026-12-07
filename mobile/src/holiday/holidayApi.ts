import { supabase } from '../lib/supabase';
import { HOLIDAY_THEME_IDS, type HolidayThemeId } from './holidays';

// The holiday theme schedule (0184). Everyone reads what's showing on
// their own day; admins schedule runs and see the numbers.

export interface HolidayRun {
  id: number;
  theme: HolidayThemeId;
  startsOn: string;
  endsOn: string;
  // The falling snow / leaves / confetti, for everyone (people can still
  // turn it off for themselves).
  effects: boolean;
}

export interface HolidayRunStats extends HolidayRun {
  seen: number;
  seenToday: number;
  effectsOff: number;
  tappers: number;
  taps: number;
}

export interface HolidayOverview {
  showing: HolidayRun | null;
  active14d: number;
  // To come or on now, soonest first, then those that ended lately.
  runs: HolidayRunStats[];
}

function client() {
  if (!supabase) throw new Error('Not connected to Hound.');
  return supabase;
}

function run(d: any): HolidayRun | null {
  if (!d || !HOLIDAY_THEME_IDS.includes(d.theme)) return null;
  return { id: Number(d.id), theme: d.theme, startsOn: d.starts_on, endsOn: d.ends_on, effects: d.effects !== false };
}

export async function getHolidayTheme(day: string): Promise<HolidayRun | null> {
  const { data, error } = await client().rpc('get_holiday_theme', { p_day: day });
  if (error) throw new Error(error.message);
  return run(data);
}

export async function holidayThemeSeen(theme: HolidayThemeId, day: string, effectsOff: boolean): Promise<void> {
  const { error } = await client().rpc('holiday_theme_seen', { p_theme: theme, p_day: day, p_effects_off: effectsOff });
  if (error) throw new Error(error.message);
}

export async function holidayCountdownTap(theme: HolidayThemeId, day: string): Promise<void> {
  const { error } = await client().rpc('holiday_countdown_tap', { p_theme: theme, p_day: day });
  if (error) throw new Error(error.message);
}

export async function getHolidayOverview(day: string): Promise<HolidayOverview> {
  const { data, error } = await client().rpc('admin_holiday_overview', { p_day: day });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    showing: run(d.showing),
    active14d: n(d.active_14d),
    runs: ((d.runs ?? []) as any[])
      .map((r) => {
        const base = run(r);
        return base ? { ...base, seen: n(r.seen), seenToday: n(r.seen_today), effectsOff: n(r.effects_off), tappers: n(r.tappers), taps: n(r.taps) } : null;
      })
      .filter((r): r is HolidayRunStats => !!r),
  };
}

export async function saveHolidayRun(input: { id: number | null; theme: HolidayThemeId; startsOn: string; endsOn: string; effects: boolean }): Promise<number> {
  const { data, error } = await client().rpc('admin_save_holiday_run', {
    p_id: input.id,
    p_theme: input.theme,
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn,
    p_effects: input.effects,
  });
  if (error) throw new Error(error.message);
  return Number(data);
}

export async function stopHolidayRun(id: number, day: string): Promise<void> {
  const { error } = await client().rpc('admin_stop_holiday_run', { p_id: id, p_day: day });
  if (error) throw new Error(error.message);
}

// ── By country (0351) ──

export interface HolidayAudience {
  audience: string[] | null;
  optIn: boolean;
  optIns: number;
}
export async function setHolidayAudience(id: number, countries: string[], optIn: boolean): Promise<void> {
  const { error } = await client().rpc('admin_set_holiday_audience', { p_id: id, p_countries: countries, p_opt_in: optIn });
  if (error) throw new Error(error.message);
}
// Null before 0351 is run.
export async function getHolidayAudiences(): Promise<Record<number, HolidayAudience> | null> {
  const { data, error } = await client().rpc('admin_holiday_audiences');
  if (error) return null;
  const out: Record<number, HolidayAudience> = {};
  for (const [k, v] of Object.entries((data ?? {}) as Record<string, any>)) {
    out[Number(k)] = { audience: Array.isArray(v?.audience) ? v.audience : null, optIn: !!v?.opt_in, optIns: Number(v?.opt_ins ?? 0) };
  }
  return out;
}

// Themes on now for other countries that you can turn on (Customize Today).
export interface HolidayOffer {
  id: number;
  theme: HolidayThemeId;
  endsOn: string;
  audience: string[];
  on: boolean;
}
export async function getHolidayOffers(day: string): Promise<HolidayOffer[]> {
  const { data, error } = await client().rpc('holiday_opt_in_offers', { p_day: day });
  if (error) return [];
  return ((data ?? []) as any[]).map((o) => ({ id: Number(o.id), theme: o.theme, endsOn: String(o.ends_on), audience: o.audience ?? [], on: !!o.on }));
}
export async function setHolidayOptIn(id: number, on: boolean): Promise<void> {
  const { error } = await client().rpc('set_holiday_opt_in', { p_run: id, p_on: on });
  if (error) throw new Error(error.message);
}
