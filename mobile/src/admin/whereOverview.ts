import { supabase } from '../lib/supabase';

// Admin → Overview → Status → Where people are (0350): countries from the
// phone's time zone, or its region setting when the zone says nothing.
export interface WhereOverview {
  people: number;
  known: number;
  countries: number;
  withRegion: number;
  elsewhere: number;
  byCountry: { code: string; name: string; people: number; active7d: number; new7d: number }[];
  byZone: { zone: string; people: number; country: string | null; now: string }[];
  newByCountry7d: { code: string; name: string; new: number }[];
}

export async function getWhereOverview(): Promise<WhereOverview> {
  if (!supabase) throw new Error('Not connected to Hound.');
  const { data, error } = await supabase.rpc('admin_where_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  const n = (v: unknown) => Number(v ?? 0);
  return {
    people: n(d.people),
    known: n(d.known),
    countries: n(d.countries),
    withRegion: n(d.with_region),
    elsewhere: n(d.elsewhere),
    byCountry: ((d.by_country ?? []) as any[]).map((c) => ({ code: String(c.code), name: String(c.name), people: n(c.people), active7d: n(c.active_7d), new7d: n(c.new_7d) })),
    byZone: ((d.by_zone ?? []) as any[]).map((z) => ({ zone: String(z.zone), people: n(z.people), country: z.country ?? null, now: String(z.now ?? '') })),
    newByCountry7d: ((d.new_by_country_7d ?? []) as any[]).map((c) => ({ code: String(c.code), name: String(c.name), new: n(c.new) })),
  };
}

// The fold's line: "14 countries · 71% US · 3 new in India".
export function whereSummary(o: WhereOverview): string {
  if (!o.known) return 'No countries yet';
  const top = o.byCountry[0];
  const share = Math.round((top.people / o.known) * 100);
  const newest = o.newByCountry7d.find((c) => c.code !== top.code);
  return `${o.countries} ${o.countries === 1 ? 'country' : 'countries'} · ${share}% ${top.code}${newest ? ` · ${newest.new} new in ${newest.name}` : ''}`;
}

// A country's flag from its two letters.
export function flagOf(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : '🏳️';
}

// 0351: kilometres vs miles, Globals for some countries, and holiday opt-ins.
export interface RegionalOverview {
  km: number;
  mi: number;
  regional: { name: string; countries: string[]; endsAt: string; players: number }[];
  holidayOptIns: number;
}
export async function getRegionalOverview(): Promise<RegionalOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_regional_overview');
  if (error) return null;
  const d = (data ?? {}) as any;
  return {
    km: Number(d.km ?? 0),
    mi: Number(d.mi ?? 0),
    regional: ((d.regional_challenges ?? []) as any[]).map((c) => ({ name: String(c.name), countries: c.countries ?? [], endsAt: String(c.ends_at), players: Number(c.players ?? 0) })),
    holidayOptIns: Number(d.holiday_opt_ins ?? 0),
  };
}
