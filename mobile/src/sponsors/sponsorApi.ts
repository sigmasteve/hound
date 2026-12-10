import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../lib/supabase';

// Sponsor campaigns (0363): one system for any game's sponsors, Fetch Trail
// first. A campaign is live between its start and end (Admin can pause or
// end it), shows in the placements Admin ticked, and counts what people saw
// (views, seconds on screen) and tapped. Counts only: nothing about a person
// goes to the sponsor.

export type SponsorSurface = 'fetch_trail' | 'range';
export type SponsorPlacement = 'chip' | 'arch' | 'billboards' | 'bones' | 'crash_visit' | 'after_run';
export const PLACEMENTS: SponsorPlacement[] = ['chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run'];

export const PLACEMENT_LABEL: Record<SponsorPlacement, string> = {
  chip: '“Presented by” under the title',
  arch: 'Arch over the start of the trail',
  billboards: 'Billboards beside the trail',
  bones: 'Sponsor bones on the trail (+5 treats)',
  crash_visit: 'Crash: Visit & keep going (a free Golden Bone)',
  after_run: 'After the run: their message and treats for a look',
};

export interface LiveSponsor {
  id: string;
  name: string;
  logo: string | null;
  color: string;
  link: string;
  label: string;
  message: string | null;
  sign: string;
  placements: SponsorPlacement[];
  endsAt: string;
  continuesLeft: number;
  lookTreats: number;
  lookDone: boolean;
}

// Null when there's none live (or before 0363 has run).
export async function getLiveSponsor(surface: SponsorSurface): Promise<LiveSponsor | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('sponsor_live', { p_surface: surface });
  if (error || !data) return null;
  const d = data as any;
  return {
    id: String(d.id),
    name: String(d.name),
    logo: d.logo ?? null,
    color: /^#[0-9a-fA-F]{6}$/.test(d.color ?? '') ? d.color : '#1f9e8f',
    link: String(d.link),
    label: String(d.label ?? 'See the offer'),
    message: d.message ?? null,
    sign: String(d.sign ?? d.name).toUpperCase(),
    placements: ((d.placements ?? []) as string[]).filter((p): p is SponsorPlacement => (PLACEMENTS as string[]).includes(p)),
    endsAt: String(d.endsAt),
    continuesLeft: Number(d.continuesLeft) || 0,
    lookTreats: Number(d.lookTreats) || 0,
    lookDone: !!d.lookDone,
  };
}

export function shows(s: LiveSponsor | null, p: SponsorPlacement): s is LiveSponsor {
  return !!s && s.placements.includes(p);
}

// ── Counting ──

type Counts = { views: number; seconds: number; taps: number };
const pending = new Map<string, Map<SponsorPlacement, Counts>>();

export function countSponsor(campaign: string, placement: SponsorPlacement, add: Partial<Counts>): void {
  let byP = pending.get(campaign);
  if (!byP) pending.set(campaign, (byP = new Map()));
  const c = byP.get(placement) ?? { views: 0, seconds: 0, taps: 0 };
  c.views += add.views ?? 0;
  c.seconds += add.seconds ?? 0;
  c.taps += add.taps ?? 0;
  byP.set(placement, c);
}

// Sends what's waiting (after a run, on leaving the screen). Never throws.
export function flushSponsorCounts(): void {
  if (!supabase) return;
  for (const [campaign, byP] of pending) {
    const events = [...byP.entries()]
      .map(([placement, c]) => ({ placement, views: Math.round(c.views), seconds: Math.round(c.seconds), taps: Math.round(c.taps) }))
      .filter((e) => e.views + e.seconds + e.taps > 0);
    pending.delete(campaign);
    if (events.length === 0) continue;
    supabase.rpc('note_sponsor', { p_campaign: campaign, p_events: events }).then(
      () => {},
      () => {},
    );
  }
}

// The sponsor's page, in the in-app browser: resolves when it's closed, so
// the reward can follow. Counts the tap.
export async function openSponsor(s: LiveSponsor, placement: SponsorPlacement): Promise<void> {
  countSponsor(s.id, placement, { taps: 1 });
  flushSponsorCounts();
  try {
    await WebBrowser.openBrowserAsync(s.link);
  } catch {
    // Couldn't open it: nothing to wait for.
  }
}

// ── Rewards ──

export async function sponsorContinue(campaign: string, run: string): Promise<{ golden: number }> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('sponsor_visit_continue', { p_campaign: campaign, p_run: run });
  if (error) throw new Error(error.message);
  return { golden: Number((data as any)?.golden) || 0 };
}

export async function sponsorLookReward(campaign: string): Promise<{ treats: number; balance: number }> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('sponsor_look_reward', { p_campaign: campaign });
  if (error) throw new Error(error.message);
  return { treats: Number((data as any)?.treats) || 0, balance: Number((data as any)?.balance) || 0 };
}

// ── Admin ──

export type CampaignStatus = 'live' | 'scheduled' | 'paused' | 'ended' | 'waiting';

export interface SponsorCampaign {
  id: string;
  surface: SponsorSurface;
  name: string;
  logo: string | null;
  color: string;
  link: string;
  label: string;
  message: string | null;
  sign: string | null;
  startsAt: string;
  endsAt: string;
  paused: boolean;
  status: CampaignStatus;
  placements: SponsorPlacement[];
  continuesDay: number;
  lookTreats: number;
  report: {
    people: number;
    views: number;
    seconds: number;
    taps: number;
    byPlacement: Partial<Record<SponsorPlacement, { views: number; seconds: number; taps: number }>>;
    continues: number;
    treats: number;
    lookers: number;
  };
}

export interface SponsorOverview {
  campaigns: SponsorCampaign[];
  week: { live: number; people: number; views: number; seconds: number; taps: number };
}

const n = (v: unknown) => Number(v ?? 0) || 0;

export async function getSponsorCampaigns(): Promise<SponsorOverview> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_sponsor_campaigns');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  return {
    campaigns: ((d.campaigns ?? []) as any[]).map((c) => ({
      id: String(c.id),
      surface: c.surface,
      name: String(c.name),
      logo: c.logo ?? null,
      color: c.color ?? '#1f9e8f',
      link: String(c.link),
      label: String(c.label ?? 'See the offer'),
      message: c.message ?? null,
      sign: c.sign ?? null,
      startsAt: String(c.startsAt),
      endsAt: String(c.endsAt),
      paused: !!c.paused,
      status: c.status,
      placements: (c.placements ?? []) as SponsorPlacement[],
      continuesDay: n(c.continuesDay),
      lookTreats: n(c.lookTreats),
      report: {
        people: n(c.report?.people),
        views: n(c.report?.views),
        seconds: n(c.report?.seconds),
        taps: n(c.report?.taps),
        byPlacement: Object.fromEntries(
          Object.entries((c.report?.byPlacement ?? {}) as Record<string, any>).map(([k, v]) => [k, { views: n(v.views), seconds: n(v.seconds), taps: n(v.taps) }]),
        ),
        continues: n(c.report?.continues),
        treats: n(c.report?.treats),
        lookers: n(c.report?.lookers),
      },
    })),
    week: { live: n(d.week?.live), people: n(d.week?.people), views: n(d.week?.views), seconds: n(d.week?.seconds), taps: n(d.week?.taps) },
  };
}

export interface CampaignInput {
  id?: string;
  surface: SponsorSurface;
  name: string;
  logo: string | null;
  color: string;
  link: string;
  label: string;
  message: string;
  sign: string;
  startsAt: Date;
  endsAt: Date;
  placements: SponsorPlacement[];
  continuesDay: number;
  lookTreats: number;
}

export async function saveSponsorCampaign(c: CampaignInput): Promise<string> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_save_sponsor_campaign', {
    p: {
      id: c.id ?? null,
      surface: c.surface,
      name: c.name,
      logo: c.logo,
      color: c.color,
      link: c.link,
      label: c.label,
      message: c.message,
      sign: c.sign,
      startsAt: c.startsAt.toISOString(),
      endsAt: c.endsAt.toISOString(),
      placements: c.placements,
      continuesDay: c.continuesDay,
      lookTreats: c.lookTreats,
    },
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function setSponsorCampaign(id: string, action: 'pause' | 'resume' | 'end'): Promise<void> {
  if (!supabase) throw new Error('No connection.');
  const { error } = await supabase.rpc('admin_set_sponsor_campaign', { p_id: id, p_action: action });
  if (error) throw new Error(error.message);
}

// "2.4 h", "38 min", "50 s".
export function seenTime(seconds: number): string {
  if (seconds >= 3600) return `${(seconds / 3600).toFixed(1)} h`;
  if (seconds >= 60) return `${Math.round(seconds / 60)} min`;
  return `${seconds} s`;
}

// The Games fold's one line.
export function sponsorCampaignsSummary(o: SponsorOverview): string {
  if (o.campaigns.length === 0) return 'No campaigns yet';
  const live = o.campaigns.filter((c) => c.status === 'live').map((c) => c.name);
  return `${live.length ? `Live: ${live.join(', ')}` : 'None live'} · this week ${o.week.views.toLocaleString()} seen, ${seenTime(o.week.seconds)}, ${o.week.taps} taps`;
}
