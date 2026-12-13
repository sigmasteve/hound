import { supabase } from '../lib/supabase';

// A Global's prizes from its sponsor (0391; Steve, Dec 2026: "if a sponsor
// wanted to reward a gift card to the winners ... or 15% off"): a prize for
// places (1st, 4th-10th...) or everyone who played, given out as a code
// when the Global pays its places. The page shows the prizes without codes;
// a winner reads their own code.

export interface PrizeLine {
  id: number;
  everyone: boolean;
  from: number | null;
  to: number | null;
  title: string;
  detail: string | null;
}

export interface MyPrize {
  id: number;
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
}

export interface AdminPrize {
  id: number;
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
}

export interface PrizesOverview {
  globals: PrizeGlobalRow[];
  won: number;
  seen: number;
  copied: number;
  visited: number;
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

// "1st", "4th-10th", "Top 3", "Everyone who plays".
export function prizeWho(p: { everyone: boolean; from: number | null; to: number | null }): string {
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
