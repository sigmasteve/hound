import { supabase } from '../lib/supabase';
import { PLACEMENT_LABEL, SURFACE_LABEL, type SponsorPlacement, type SponsorSurface } from './sponsorApi';
import { SPONSOR_PLACEMENT_NAME, type SponsorPlacement as GlobalPlacement } from '../challenges/globalChallenges';

// One sponsor's report (0370): every game it's on and every Global it
// sponsors, for any dates, and the list of sponsors with what's due.
// Counts only: nothing about who played goes to a sponsor.

export interface PlacementCount {
  views: number;
  taps: number;
  people: number;
  seconds?: number;
}

export interface ReportGame {
  id: string;
  surface: SponsorSurface;
  startsAt: string;
  endsAt: string;
  status: string;
  people: number;
  views: number;
  seconds: number;
  taps: number;
  byPlacement: Record<string, PlacementCount>;
  continues: number;
  treats: number;
  lookers: number;
  bonusBalls: number;
  visitors: number;
  targetHits: number;
  goldenBalls: number;
  target: number | null;
  prizeNote: string | null;
}

export interface ReportGlobal {
  id: string;
  name: string;
  kind: string;
  startsAt: string;
  endsAt: string;
  status: string;
  players: number;
  people: number;
  views: number;
  taps: number;
  byPlacement: Record<string, PlacementCount>;
  prizeNote: string | null;
  hole: { hole: number; played: number; birdies: number; bones: number } | null;
}

export interface SponsorFullReport {
  sponsor: { id: string; name: string; logo: string | null; color: string; link: string | null; label: string; message: string | null };
  from: string;
  to: string;
  generatedAt: string;
  totals: { people: number; views: number; seconds: number; taps: number; games: number; globals: number };
  days: { day: string; views: number; taps: number }[];
  games: ReportGame[];
  globals: ReportGlobal[];
  lastSent: string | null;
}

export interface SponsorIndexRow {
  id: string;
  name: string;
  logo: string | null;
  color: string;
  archived: boolean;
  live: number;
  games: number;
  globals: number;
  views7d: number;
  taps7d: number;
  viewsAll: number;
  lastSent: string | null;
  // Something of theirs ended in the last 30 days and no report went since.
  due: { name: string; endedAt: string } | null;
}

const n = (v: unknown) => Number(v ?? 0) || 0;

function counts(o: any): Record<string, PlacementCount> {
  return Object.fromEntries(
    Object.entries((o ?? {}) as Record<string, any>).map(([k, v]) => [
      k,
      { views: n(v.views), taps: n(v.taps), people: n(v.people), seconds: v.seconds == null ? undefined : n(v.seconds) },
    ]),
  );
}

export async function getSponsorFullReport(sponsorId: string, from?: string | null, to?: string | null): Promise<SponsorFullReport> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_sponsor_full_report', { p_sponsor: sponsorId, p_from: from ?? null, p_to: to ?? null });
  if (error) throw new Error(/admin_sponsor_full_report/.test(error.message) ? 'Run 0370_sponsor_reports.sql to see reports.' : error.message);
  const d = (data ?? {}) as any;
  return {
    sponsor: {
      id: String(d.sponsor?.id),
      name: String(d.sponsor?.name ?? ''),
      logo: d.sponsor?.logo ?? null,
      color: d.sponsor?.color ?? '#1f9e8f',
      link: d.sponsor?.link ?? null,
      label: String(d.sponsor?.label ?? 'See the offer'),
      message: d.sponsor?.message ?? null,
    },
    from: String(d.from),
    to: String(d.to),
    generatedAt: String(d.generatedAt),
    totals: {
      people: n(d.totals?.people),
      views: n(d.totals?.views),
      seconds: n(d.totals?.seconds),
      taps: n(d.totals?.taps),
      games: n(d.totals?.games),
      globals: n(d.totals?.globals),
    },
    days: ((d.days ?? []) as any[]).map((x) => ({ day: String(x.day), views: n(x.views), taps: n(x.taps) })),
    games: ((d.games ?? []) as any[]).map((g) => ({
      id: String(g.id),
      surface: g.surface,
      startsAt: String(g.startsAt),
      endsAt: String(g.endsAt),
      status: String(g.status),
      people: n(g.people),
      views: n(g.views),
      seconds: n(g.seconds),
      taps: n(g.taps),
      byPlacement: counts(g.byPlacement),
      continues: n(g.continues),
      treats: n(g.treats),
      lookers: n(g.lookers),
      bonusBalls: n(g.bonusBalls),
      visitors: n(g.visitors),
      targetHits: n(g.targetHits),
      goldenBalls: n(g.goldenBalls),
      target: g.target == null ? null : n(g.target),
      prizeNote: g.prizeNote ?? null,
    })),
    globals: ((d.globals ?? []) as any[]).map((g) => ({
      id: String(g.id),
      name: String(g.name),
      kind: String(g.kind),
      startsAt: String(g.startsAt),
      endsAt: String(g.endsAt),
      status: String(g.status),
      players: n(g.players),
      people: n(g.people),
      views: n(g.views),
      taps: n(g.taps),
      byPlacement: counts(g.byPlacement),
      prizeNote: g.prizeNote ?? null,
      hole: g.hole ? { hole: n(g.hole.hole), played: n(g.hole.played), birdies: n(g.hole.birdies), bones: n(g.hole.bones) } : null,
    })),
    lastSent: d.lastSent ?? null,
  };
}

export async function getSponsorIndex(): Promise<SponsorIndexRow[]> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_sponsor_index');
  if (error) throw new Error(/admin_sponsor_index/.test(error.message) ? 'Run 0370_sponsor_reports.sql to see reports.' : error.message);
  return ((data ?? []) as any[]).map((x) => ({
    id: String(x.id),
    name: String(x.name),
    logo: x.logo ?? null,
    color: x.color ?? '#1f9e8f',
    archived: !!x.archived,
    live: n(x.live),
    games: n(x.games),
    globals: n(x.globals),
    views7d: n(x.views7d),
    taps7d: n(x.taps7d),
    viewsAll: n(x.viewsAll),
    lastSent: x.lastSent ?? null,
    due: x.due ? { name: String(x.due.name), endedAt: String(x.due.endedAt) } : null,
  }));
}

// A report opened or its PDF shared (for "sent" and "due"). Never throws.
export function noteSponsorReport(sponsorId: string, kind: 'open' | 'pdf', from?: string, to?: string): void {
  if (!supabase) return;
  Promise.resolve(
    supabase.rpc('note_sponsor_report', { p_sponsor: sponsorId, p_kind: kind, p_from: from ?? null, p_to: to ?? null }),
  ).catch(() => {});
}

// ── Words ──

export function placementName(key: string): string {
  return (
    (PLACEMENT_LABEL as Record<string, string>)[key as SponsorPlacement] ??
    (SPONSOR_PLACEMENT_NAME as Record<string, string>)[key as GlobalPlacement] ??
    key
  );
}

export const surfaceName = (s: SponsorSurface) => SURFACE_LABEL[s] ?? s;

export const STATUS_WORD: Record<string, string> = {
  live: 'Live',
  scheduled: 'Scheduled',
  paused: 'Paused',
  ended: 'Ended',
  waiting: 'Waiting',
};

// "Dec 1 – Dec 10, 2026"
export function rangeWords(from: string, to: string): string {
  const a = new Date(`${from.slice(0, 10)}T12:00:00`);
  const b = new Date(`${to.slice(0, 10)}T12:00:00`);
  const md = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return a.getFullYear() === b.getFullYear()
    ? `${md(a)} – ${md(b)}, ${b.getFullYear()}`
    : `${md(a)}, ${a.getFullYear()} – ${md(b)}, ${b.getFullYear()}`;
}

export const dateWords = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function timeWords(seconds: number): string {
  if (seconds >= 3600) return `${(seconds / 3600).toFixed(1)} hours`;
  if (seconds >= 60) return `${Math.round(seconds / 60)} minutes`;
  return `${seconds} seconds`;
}

export const rateWords = (taps: number, views: number) => (views > 0 ? `${((taps / views) * 100).toFixed(1)}%` : '–');
