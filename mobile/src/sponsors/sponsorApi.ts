import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../lib/supabase';

// Sponsor campaigns (0363): one system for any game's sponsors, Fetch Trail
// first. A campaign is live between its start and end (Admin can pause or
// end it), shows in the placements Admin ticked, and counts what people saw
// (views, seconds on screen) and tapped. Counts only: nothing about a person
// goes to the sponsor.

export type SponsorSurface = 'fetch_trail' | 'range' | 'threept' | 'dunk' | 'football';
export type SponsorPlacement =
  | 'chip' | 'arch' | 'billboards' | 'bones' | 'crash_visit' | 'after_run'
  // Hound Range (0365).
  | 'target' | 'golden' | 'bay_screen' | 'wall' | 'prizes' | 'finish'
  // The 3-Point Contest (0382).
  | 'court' | 'rafters' | 'money' | 'deep'
  // Hound Dunk (0384).
  | 'car'
  // Punt, Pass & Kick (0482).
  | 'posts' | 'endzone' | 'screen' | 'stand' | 'gold_kick' | 'box' | 'extra_try';
export const PLACEMENTS: SponsorPlacement[] = ['chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run', 'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish', 'court', 'rafters', 'money', 'deep', 'car', 'posts', 'endzone', 'screen', 'stand', 'gold_kick', 'box', 'extra_try'];

// Each surface's own placements, in the order Admin lists them.
export const SURFACE_PLACEMENTS: Record<SponsorSurface, SponsorPlacement[]> = {
  fetch_trail: ['chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run'],
  range: ['chip', 'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish'],
  threept: ['chip', 'court', 'rafters', 'money', 'deep', 'finish'],
  dunk: ['chip', 'court', 'rafters', 'car', 'finish'],
  football: ['chip', 'posts', 'endzone', 'screen', 'stand', 'gold_kick', 'box', 'extra_try', 'finish'],
};
export const SURFACE_LABEL: Record<SponsorSurface, string> = { fetch_trail: 'Fetch Trail', range: 'Hound Range', threept: '3-Point Contest', dunk: 'Hound Dunk', football: 'Punt, Pass & Kick' };
// The named target's yards on Hound Range.
export const RANGE_TARGET_YARDS = [25, 50, 75, 100, 125, 150, 200];

export const PLACEMENT_LABEL: Record<SponsorPlacement, string> = {
  chip: '“Presented by” under the title',
  arch: 'Arch over the start of the trail',
  billboards: 'Billboards beside the trail',
  bones: 'Sponsor bones on the trail (+5 treats)',
  crash_visit: 'Crash: Visit & keep going (a free Golden Bone)',
  after_run: 'After the run: their message and treats for a look',
  target: 'A named target that scores ×2',
  golden: 'The golden ball in their colour (once a day, ×3)',
  bay_screen: 'Bay screen between balls, never mid-swing',
  wall: 'Back-wall boards, and in 3D a hot air balloon over the range',
  prizes: '“Prizes from” on the board, with the prize note',
  finish: 'After your last ball: their message and link',
  court: 'Their name painted at centre court',
  rafters: 'A banner hanging from the rafters',
  money: 'The money balls in their colour',
  deep: 'A visit to their link earns the deep ball (worth 3)',
  car: 'Their car under the rim: a visit parks it for the day, +3 to jump it',
  posts: 'The goalposts: a pad on the post and a banner under the crossbar',
  endzone: 'Their name in the far end zone',
  screen: 'The big screen over the stand',
  stand: 'Boards along the sideline walls',
  gold_kick: 'The golden ball in their colour (the day\'s first try, ×2)',
  box: 'A box in the punt\'s coffin corner (a punt that stops in it, ×2)',
  extra_try: 'A visit to their link earns an extra try today',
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
  // Hound Range: the named target's yards (with 'target' on), the prize note.
  target: number | null;
  prizeNote: string | null;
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
    target: d.target == null ? null : Number(d.target),
    prizeNote: d.prizeNote ?? null,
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

// A sponsor, entered once (0367): its name, logo, colour, link, message and
// sign. Each game's campaign picks one.
export interface Sponsor {
  id: string;
  name: string;
  logo: string | null;
  color: string;
  link: string;
  label: string;
  message: string | null;
  sign: string | null;
  archived: boolean;
}

export interface SponsorCampaign {
  id: string;
  sponsorId: string | null;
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
  target: number | null;
  prizeNote: string | null;
  report: {
    people: number;
    views: number;
    seconds: number;
    taps: number;
    byPlacement: Partial<Record<SponsorPlacement, { views: number; seconds: number; taps: number }>>;
    continues: number;
    treats: number;
    lookers: number;
    // Hound Range.
    targetHits: number;
    goldenBalls: number;
    // Bonus balls given for a visit, and to how many people (0369).
    bonusBalls: number;
    visitors: number;
  };
}

export interface SponsorOverview {
  sponsors: Sponsor[];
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
    sponsors: ((d.sponsors ?? []) as any[]).map(toSponsor),
    campaigns: ((d.campaigns ?? []) as any[]).map((c) => ({
      id: String(c.id),
      sponsorId: c.sponsorId ? String(c.sponsorId) : null,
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
      target: c.target == null ? null : n(c.target),
      prizeNote: c.prizeNote ?? null,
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
        targetHits: n(c.report?.targetHits),
        goldenBalls: n(c.report?.goldenBalls),
        bonusBalls: n(c.report?.bonusBalls),
        visitors: n(c.report?.visitors),
      },
    })),
    week: { live: n(d.week?.live), people: n(d.week?.people), views: n(d.week?.views), seconds: n(d.week?.seconds), taps: n(d.week?.taps) },
  };
}

function toSponsor(x: any): Sponsor {
  return {
    id: String(x.id),
    name: String(x.name),
    logo: x.logo ?? null,
    color: x.color ?? '#1f9e8f',
    // A Global's sponsor needn't have a link (0368).
    link: x.link ? String(x.link) : '',
    label: String(x.label ?? 'See the offer'),
    message: x.message ?? null,
    sign: x.sign ?? null,
    archived: !!x.archived,
  };
}

// The sponsors to pick from (0368, not archived), for a Global's sponsor.
// Empty before 0368 has run, so the editor falls back to typing one in.
export async function listSponsors(): Promise<Sponsor[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('admin_sponsor_list');
  if (error) return [];
  return ((data ?? []) as any[]).map(toSponsor);
}

// Each Global with a sponsor from the list (0368), for the Sponsors card.
export interface SponsorGlobal {
  id: string;
  name: string;
  kind: string;
  sponsorId: string;
  startsAt: string;
  endsAt: string;
  status: 'live' | 'scheduled' | 'ended';
  views: number;
  taps: number;
}

export async function getSponsorGlobals(): Promise<SponsorGlobal[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc('admin_sponsor_globals');
  if (error) return [];
  return ((data ?? []) as any[]).map((g) => ({
    id: String(g.id),
    name: String(g.name),
    kind: String(g.kind),
    sponsorId: String(g.sponsorId),
    startsAt: String(g.startsAt),
    endsAt: String(g.endsAt),
    status: g.status,
    views: n(g.views),
    taps: n(g.taps),
  }));
}

export interface SponsorInput {
  id?: string;
  name: string;
  logo: string | null;
  color: string;
  link: string;
  label: string;
  message: string;
  sign: string;
}

export async function saveSponsor(x: SponsorInput): Promise<string> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_save_sponsor', {
    p: { id: x.id ?? null, name: x.name, logo: x.logo, color: x.color, link: x.link, label: x.label, message: x.message, sign: x.sign },
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function setSponsorArchived(id: string, archived: boolean): Promise<void> {
  if (!supabase) throw new Error('No connection.');
  const { error } = await supabase.rpc('admin_set_sponsor_archived', { p_id: id, p_archived: archived });
  if (error) throw new Error(error.message);
}

// A game's campaign: the sponsor it's for, and only the game's own settings.
export interface CampaignInput {
  id?: string;
  sponsorId: string;
  surface: SponsorSurface;
  startsAt: Date;
  endsAt: Date;
  placements: SponsorPlacement[];
  continuesDay: number;
  lookTreats: number;
  target?: number | null;
  prizeNote?: string;
}

export async function saveSponsorCampaign(c: CampaignInput): Promise<string> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_save_sponsor_campaign', {
    p: {
      id: c.id ?? null,
      sponsorId: c.sponsorId,
      surface: c.surface,
      startsAt: c.startsAt.toISOString(),
      endsAt: c.endsAt.toISOString(),
      placements: c.placements,
      continuesDay: c.continuesDay,
      lookTreats: c.lookTreats,
      target: c.target ?? null,
      prizeNote: c.prizeNote ?? '',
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
  if (o.campaigns.length === 0) return o.sponsors.length ? `${o.sponsors.length} sponsors, none on a game yet` : 'No sponsors yet';
  const live = o.campaigns.filter((c) => c.status === 'live').map((c) => `${c.name} on ${SURFACE_LABEL[c.surface]}`);
  return `${live.length ? `Live: ${live.join(', ')}` : 'None live'} · this week ${o.week.views.toLocaleString()} seen, ${seenTime(o.week.seconds)}, ${o.week.taps} taps`;
}
