import { supabase } from '../lib/supabase';

// A Global's prizes from its sponsor (0391; Steve, Dec 2026: "if a sponsor
// wanted to reward a gift card to the winners ... or 15% off"): a prize for
// places (1st, 4th-10th...) or everyone who played, given out as a code
// when the Global pays its places. The page shows the prizes without codes;
// a winner reads their own code.

// What a prize is (0532): a discount code, a gift card link, or something
// the brand mails (a claim code and their claim link; Hound never takes an
// address).
export type PrizeKind = 'code' | 'card' | 'ship';

export interface PrizeLine {
  id: number;
  everyone: boolean;
  from: number | null;
  to: number | null;
  title: string;
  detail: string | null;
  // 0532: a goal prize (reach 20 miles), with your own total and its unit.
  goal?: number | null;
  unit?: 'miles' | 'steps' | null;
  mine?: number | null;
  kind?: PrizeKind;
  value?: number | null;
  expires?: string | null;
  countries?: string[] | null;
}

export interface MyPrize {
  id: number;
  challengeId?: string;
  challenge?: string;
  goal?: number | null;
  kind?: PrizeKind;
  expires?: string | null;
  // 0532: true until the 18+ tick; the code is null till then.
  check?: boolean;
  title: string;
  detail: string | null;
  everyone: boolean;
  place: number | null;
  // Null while waiting for a code (more tied winners than codes yet).
  code: string | null;
  link: string | null;
  sponsor: string | null;
  color: string | null;
  logo: string | null;
  seen: boolean;
}

export interface AdminPrizeWinner {
  name: string;
  place: number | null;
  code: string | null;
  seen: boolean;
  copied: boolean;
  check?: boolean;
}

export interface AdminPrize {
  id: number;
  goal?: number | null;
  kind?: PrizeKind;
  value?: number | null;
  expires?: string | null;
  countries?: string[] | null;
  everyone: boolean;
  from: number | null;
  to: number | null;
  title: string;
  detail: string | null;
  link: string | null;
  sharedCode: string | null;
  awarded: boolean;
  codes: string[];
  winners: AdminPrizeWinner[];
}

export interface PrizeGlobalRow {
  id: string;
  name: string;
  sponsor: string | null;
  sponsorId: string | null;
  startsAt: string;
  endsAt: string;
  given: boolean;
  prizes: number;
  titles: string;
  won: number;
  seen: number;
  copied: number;
  visited: number;
  codesLeft: number;
  short: number;
  goals?: number;
  waiting?: number;
}

export interface PrizesOverview {
  globals: PrizeGlobalRow[];
  won: number;
  seen: number;
  copied: number;
  visited: number;
  // 0532: anyone whose prizes this year add up to $2,000 or more.
  taxPeople?: { name: string; userId: string; cents: number }[];
  taxYear?: number;
}

// Missing before 0391: no prizes, quietly.
const missing = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(e.message ?? ''));

export async function getChallengeSponsorPrizes(challengeId: string): Promise<PrizeLine[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('challenge_sponsor_prizes', { p_challenge: challengeId });
  if (error) {
    if (missing(error)) return [];
    throw error;
  }
  return (data ?? []) as PrizeLine[];
}

export async function getMySponsorPrizes(challengeId: string): Promise<MyPrize[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('my_sponsor_prizes', { p_challenge: challengeId });
  if (error) {
    if (missing(error)) return [];
    throw error;
  }
  return (data ?? []) as MyPrize[];
}

export function noteSponsorPrize(awardId: number, what: 'seen' | 'copy' | 'visit'): void {
  if (!supabase) return;
  supabase
    .rpc('note_sponsor_prize', { p_award: awardId, p_what: what })
    .then(
      () => {},
      () => {},
    );
}

export interface MyPrizes {
  ok: boolean;
  prizes: MyPrize[];
}

// Every prize you've won (Your prizes). Null before 0532.
export async function getMyPrizes(): Promise<MyPrizes | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('my_prizes');
  if (error) {
    if (missing(error)) return null;
    throw error;
  }
  return data as MyPrizes;
}

// The one-time "I'm 18 or older" and the official rules. Returns your
// prizes with any codes that were waiting for it.
export async function confirmPrizes(): Promise<MyPrizes | null> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('sponsor_prize_confirm');
  if (error) throw error;
  return data as MyPrizes;
}

export async function getAdminSponsorPrizes(challengeId: string): Promise<AdminPrize[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('admin_sponsor_prizes', { p_challenge: challengeId });
  if (error) {
    if (missing(error)) return [];
    throw error;
  }
  return (data ?? []) as AdminPrize[];
}

export interface PrizeSave {
  id?: number | null;
  goal?: number | null;
  kind?: PrizeKind;
  value?: number | null;
  expires?: string | null;
  countries?: string[] | null;
  everyone: boolean;
  from: number | null;
  to: number | null;
  title: string;
  detail: string | null;
  link: string | null;
  sharedCode: string | null;
  codes: string[];
}

export async function saveAdminSponsorPrizes(challengeId: string, prizes: PrizeSave[]): Promise<AdminPrize[]> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_save_sponsor_prizes', { p_challenge: challengeId, p_prizes: prizes });
  if (error) throw error;
  return (data ?? []) as AdminPrize[];
}

export async function getPrizesOverview(sponsorId?: string | null): Promise<PrizesOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_sponsor_prizes_overview', { p_sponsor: sponsorId ?? null });
  if (error) {
    if (missing(error)) return null;
    throw error;
  }
  return data as PrizesOverview;
}

const ord = (n: number) => {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
};

export function goalText(goal: number, unit: string | null | undefined): string {
  const n = goal.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return unit === 'miles' ? `${n} mi` : unit === 'steps' ? `${n} steps` : `Reach ${n}`;
}

// "1st", "4th-10th", "Top 3", "Everyone who plays", "Reach 20 mi".
export function prizeWho(p: { everyone: boolean; from: number | null; to: number | null; goal?: number | null; unit?: string | null }): string {
  if (p.goal != null) return p.unit ? `Reach ${goalText(p.goal, p.unit)}` : `Reach ${p.goal.toLocaleString()}`;
  if (p.everyone || p.from == null) return 'Everyone who plays';
  const to = p.to ?? p.from;
  if (to === p.from) return ord(p.from);
  if (p.from === 1) return `Top ${to}`;
  return `${ord(p.from)}–${ord(to)}`;
}

// Admin's fold line: "3 Globals · 12 won · 9 copied", or what's short.
export function prizesSummary(o: PrizesOverview | null): string {
  if (!o || o.globals.length === 0) return 'Gift cards and codes from a Global’s sponsor';
  const short = o.globals.filter((g) => g.short > 0).length;
  const n = o.globals.length;
  return `${n} ${n === 1 ? 'Global' : 'Globals'} · ${o.won} won · ${o.copied} copied${short ? ` · ${short} short of codes` : ''}`;
}

// Codes still needed for a Global that has ended, or ends within 3 days.
export function prizesDue(o: PrizesOverview | null, now = Date.now()): PrizeGlobalRow[] {
  return (o?.globals ?? []).filter((g) => g.short > 0 && (g.given || new Date(g.endsAt).getTime() - now < 3 * 86400000));
}

// "Use by Feb 28" / "Claim by Feb 28" (a shipped prize), or null.
export function expiryText(expires: string | null | undefined, kind?: PrizeKind): string | null {
  if (!expires) return null;
  const d = new Date(`${expires}T12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return `${kind === 'ship' ? 'Claim' : 'Use'} by ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

export const dollars = (cents: number) =>
  `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

// Who can win, for the page: "Prizes for adults 18+ in the US", or
// "... 18+" when every prize is open to anywhere.
export function eligibilityText(lines: PrizeLine[]): string {
  const sets = lines.map((l) => (l.countries && l.countries.length ? l.countries.join(', ') : null));
  const limited = sets.filter(Boolean) as string[];
  if (limited.length === 0) return 'Prizes are for adults 18+';
  const all = Array.from(new Set(limited));
  const where = all.length === 1 ? countryName(all[0]) : 'some countries';
  return limited.length === lines.length ? `Prizes for adults 18+ in ${where}` : `Prizes for adults 18+ · some only in ${where}`;
}

export function countryName(codes: string): string {
  const list = codes.split(/,\s*/);
  if (list.length > 1) return list.map(countryName).join(', ');
  if (list[0] === 'US') return 'the US';
  try {
    const dn = new Intl.DisplayNames(undefined, { type: 'region' });
    return dn.of(list[0]) ?? list[0];
  } catch {
    return list[0];
  }
}
