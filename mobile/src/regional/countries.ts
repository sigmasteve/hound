import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// Countries for the regional pieces (0351; mock-up
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, the regional row). Your
// country is the server's (`my_country`: the phone's time zone, else its
// region setting, 0350).

export interface Country {
  code: string;
  name: string;
}

// A country's flag from its two letters.
export function flagOf(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : '🌍';
}

let names: Intl.DisplayNames | null | undefined;
export function countryName(code: string): string {
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      names = null;
    }
  }
  return (names?.of(code) as string | undefined) ?? COUNTRIES.find((c) => c.code === code)?.name ?? code;
}

// The countries Admin can pick, most likely first (where Hound is marketed).
export const COUNTRIES: Country[] = [
  ['US', 'United States'], ['CA', 'Canada'], ['IN', 'India'], ['GB', 'United Kingdom'], ['IE', 'Ireland'], ['AU', 'Australia'],
  ['NZ', 'New Zealand'], ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['IT', 'Italy'], ['NL', 'Netherlands'],
  ['BE', 'Belgium'], ['CH', 'Switzerland'], ['AT', 'Austria'], ['SE', 'Sweden'], ['NO', 'Norway'], ['DK', 'Denmark'],
  ['FI', 'Finland'], ['PT', 'Portugal'], ['PL', 'Poland'], ['CZ', 'Czechia'], ['GR', 'Greece'], ['RO', 'Romania'],
  ['PK', 'Pakistan'], ['BD', 'Bangladesh'], ['LK', 'Sri Lanka'], ['NP', 'Nepal'], ['AE', 'United Arab Emirates'],
  ['SA', 'Saudi Arabia'], ['QA', 'Qatar'], ['IL', 'Israel'], ['TR', 'Türkiye'], ['EG', 'Egypt'], ['NG', 'Nigeria'],
  ['KE', 'Kenya'], ['ZA', 'South Africa'], ['GH', 'Ghana'], ['SG', 'Singapore'], ['MY', 'Malaysia'], ['PH', 'Philippines'],
  ['ID', 'Indonesia'], ['TH', 'Thailand'], ['VN', 'Vietnam'], ['JP', 'Japan'], ['KR', 'South Korea'], ['CN', 'China'],
  ['HK', 'Hong Kong'], ['TW', 'Taiwan'], ['MX', 'Mexico'], ['BR', 'Brazil'], ['AR', 'Argentina'], ['CL', 'Chile'],
  ['CO', 'Colombia'], ['PE', 'Peru'], ['JM', 'Jamaica'], ['TT', 'Trinidad and Tobago'], ['PR', 'Puerto Rico'],
].map(([code, name]) => ({ code, name }));

// Regions: a tap adds their countries.
export const REGIONS: { id: string; name: string; codes: string[] }[] = [
  { id: 'na', name: 'North America', codes: ['US', 'CA', 'MX', 'PR'] },
  { id: 'uki', name: 'UK & Ireland', codes: ['GB', 'IE'] },
  { id: 'eu', name: 'Europe', codes: ['GB', 'IE', 'DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'CH', 'AT', 'SE', 'NO', 'DK', 'FI', 'PT', 'PL', 'CZ', 'GR', 'RO'] },
  { id: 'sa', name: 'South Asia', codes: ['IN', 'PK', 'BD', 'LK', 'NP'] },
  { id: 'me', name: 'Middle East', codes: ['AE', 'SA', 'QA', 'IL', 'TR', 'EG'] },
  { id: 'af', name: 'Africa', codes: ['NG', 'KE', 'ZA', 'GH', 'EG'] },
  { id: 'sea', name: 'Southeast Asia', codes: ['SG', 'MY', 'PH', 'ID', 'TH', 'VN'] },
  { id: 'ea', name: 'East Asia', codes: ['JP', 'KR', 'CN', 'HK', 'TW'] },
  { id: 'oc', name: 'Australia & NZ', codes: ['AU', 'NZ'] },
  { id: 'la', name: 'Latin America', codes: ['MX', 'BR', 'AR', 'CL', 'CO', 'PE', 'JM', 'TT', 'PR'] },
];

// "India", "India and Pakistan", "India, Pakistan and 3 more".
export function audienceText(codes: string[]): string {
  const n = codes.map(countryName);
  if (n.length <= 2) return n.join(' and ');
  return `${n.slice(0, 2).join(', ')} and ${n.length - 2} more`;
}

// Your country, once per app open (null when Hound can't tell).
let mine: Country | null | undefined;
let loading: Promise<Country | null> | null = null;
export function getMyCountry(): Promise<Country | null> {
  if (mine !== undefined) return Promise.resolve(mine);
  if (!loading) {
    loading = (async () => {
      if (!supabase) return null;
      const { data, error } = await supabase.rpc('my_country');
      const d = data as { code?: string | null; name?: string | null } | null;
      mine = !error && d?.code ? { code: d.code, name: d.name ?? countryName(d.code) } : null;
      return mine;
    })().catch(() => null);
  }
  return loading;
}
export function useMyCountry(): Country | null {
  const [c, setC] = useState<Country | null>(mine ?? null);
  useEffect(() => {
    getMyCountry().then(setC);
  }, []);
  return c;
}

// The players in your country on a challenge's board, once there are 5
// (0351's challenge_country_board), else null.
export async function getCountryBoard(challengeId: string): Promise<{ code: string; name: string; members: Set<string> } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('challenge_country_board', { p_challenge: challengeId });
  const d = data as { code?: string; name?: string; members?: string[] } | null;
  if (error || !d?.code || !Array.isArray(d.members)) return null;
  return { code: d.code, name: d.name ?? countryName(d.code), members: new Set(d.members) };
}

// "1st", "2nd", "4,012th".
export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n.toLocaleString()}${s}`;
}

// Today's Move rank among your country (0351), from 5 people there.
export async function getMyMoveRankCountry(): Promise<{ code: string; name: string; rank: number; total: number } | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_move_rank_country', {});
  const d = data as { code?: string; name?: string; rank?: number; total?: number } | null;
  if (error || !d?.code || !d.rank) return null;
  return { code: d.code, name: d.name ?? countryName(d.code), rank: Number(d.rank), total: Number(d.total ?? 0) };
}
