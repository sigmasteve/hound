import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';

// Rivalries (0411): sides against each other, scored by each side's average
// Move points a member, joined with a team code or a captain's email invite.

export type RivalryColor = 'red' | 'green' | 'blue' | 'orange' | 'purple' | 'teal' | 'gold' | 'navy';
export const RIVALRY_COLORS: RivalryColor[] = ['red', 'blue', 'green', 'orange', 'purple', 'teal', 'gold', 'navy'];
export const RIVALRY_HEX: Record<RivalryColor, string> = {
  red: '#d94b4b', green: '#2e9e5b', blue: '#3b74d9', orange: '#e8772e',
  purple: '#8a5cd6', teal: '#1f9e9a', gold: '#c99a1d', navy: '#2b3f73',
};
export function rivalryHex(c: string | null | undefined): string {
  return RIVALRY_HEX[(c ?? 'blue') as RivalryColor] ?? RIVALRY_HEX.blue;
}

export type Phase = 'upcoming' | 'on' | 'over' | 'cancelled';

export type SideScore = {
  id: string;
  name: string;
  color: RivalryColor;
  club_id?: string | null;
  members: number;
  today: number;
  total: number;
  moved_today?: number;
  invited?: number;
  waiting?: number;
};

export type RivalryRow = {
  id: string;
  name: string;
  starts_on: string;
  days: number;
  phase: Phase;
  day: number;
  my_side: string | null;
  captain: boolean;
  my_today: number;
  sides: SideScore[];
};

export type Invite = {
  id: number;
  email: string;
  name: string | null;
  sent_at: string | null;
  opened_at: string | null;
  joined_at: string | null;
  user: string | null;
  health: boolean | null;
};

export type CaptainSide = {
  side_id: string;
  name: string;
  code: string;
  code_on: boolean;
  club_id: string | null;
  invites: Invite[];
  via_code: { id: string; name: string; username: string | null }[];
};

export type RivalryState = RivalryRow & {
  today: string;
  my_total: number;
  teammates: { id: string; name: string; username: string | null; me: boolean; moved: boolean }[];
  captain_of: CaptainSide[];
};

export type CodePreview = {
  side_id: string;
  rivalry_id: string;
  side: string;
  color: RivalryColor;
  rivalry: string;
  starts_on: string;
  days: number;
  others: { name: string; color: RivalryColor }[];
  teammates: number;
  captain: string | null;
  phase: Phase;
};

function client() {
  if (!supabase) throw new Error('Hound isn’t connected right now.');
  return supabase;
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await client().rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}

export function normCode(s: string): string {
  return s.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
}
export function prettyCode(s: string): string {
  const c = normCode(s);
  return c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c;
}

// ── Reads ──
let cache: RivalryRow[] | null = null;
const listeners = new Set<(r: RivalryRow[]) => void>();
export function cachedRivalries(): RivalryRow[] | null {
  return cache;
}
export function onRivalries(fn: (r: RivalryRow[]) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export async function myRivalries(): Promise<RivalryRow[]> {
  const rows = (await rpc<RivalryRow[]>('my_rivalries')) ?? [];
  cache = rows;
  listeners.forEach((f) => f(rows));
  return rows;
}
export function refreshRivalries(): void {
  myRivalries().catch(() => {});
}

export const rivalryState = (id: string) => rpc<RivalryState>('rivalry_state', { p_rivalry: id });
export const codePreview = (code: string) => rpc<CodePreview | null>('rivalry_code_preview', { p_code: normCode(code) });
export const myOrganizedClubs = () =>
  rpc<{ id: string; name: string; color: string; members: number }[]>('rivalry_my_clubs');
// The share card's code: a member's side and its code while it's on (0413).
export const rivalryShareCode = (id: string) =>
  rpc<{ side_id: string; side: string; code: string | null } | null>('rivalry_share', { p_rivalry: id });
export function noteRivalryShare(id: string): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_rivalry_share', { p_rivalry: id })).catch(() => {});
}

// The card's words: who leads and by how much, from the viewer's side.
export function rivalryHeadline(s: { phase: Phase; sides: SideScore[]; my_side: string | null }): string {
  const sorted = [...s.sides].sort((a, b) => b.total - a.total);
  const [a, b] = sorted;
  if (!a || a.total === 0) return s.phase === 'upcoming' ? 'Game on' : 'All square';
  const gap = Math.round(a.total - (b?.total ?? 0));
  if (gap === 0) return s.phase === 'over' ? 'A tie!' : 'Dead level';
  if (s.phase === 'over') return `${a.name} won!`;
  const mine = s.sides.find((x) => x.id === s.my_side);
  if (mine && mine.id !== a.id) return `${mine.name} is ${(a.total - mine.total).toLocaleString()} behind`;
  return `${a.name} leads by ${gap.toLocaleString()}`;
}

export const anyRivalryOpen = () => rpc<boolean>('rivalry_any_open').catch(() => false);

// ── Joining ──
export async function joinWithCode(code: string): Promise<{ rivalry_id: string; side_id: string }> {
  const r = await rpc<{ rivalry_id: string; side_id: string }>('rivalry_join_code', { p_code: normCode(code) });
  refreshRivalries();
  return r;
}
export async function claimInvite(token: string): Promise<{ rivalry_id: string; side_id: string }> {
  const r = await rpc<{ rivalry_id: string; side_id: string }>('rivalry_claim_invite', { p_token: token });
  refreshRivalries();
  return r;
}
export async function leaveRivalry(id: string): Promise<void> {
  await rpc('rivalry_leave', { p_rivalry: id });
  refreshRivalries();
}

// ── Making one, and a captain's tools ──
export type NewSide = { name: string; color: RivalryColor; club_id?: string | null };
export async function createRivalry(name: string, startsOn: string, days: number, sides: NewSide[]): Promise<string> {
  const id = await rpc<string>('rivalry_create', { p_name: name, p_starts_on: startsOn, p_days: days, p_sides: sides });
  refreshRivalries();
  return id;
}
export const addInvites = (side: string, people: { email: string; name?: string }[]) =>
  rpc<{ added: number; joined: number; skipped: number; bad: number }>('rivalry_add_invites', { p_side: side, p_people: people });
export const addClubMembers = (side: string) => rpc<number>('rivalry_add_club_members', { p_side: side });
export const setCode = (side: string, on: boolean | null, fresh: boolean) =>
  rpc<string>('rivalry_set_code', { p_side: side, p_on: on, p_new: fresh });
export const matchInvite = (invite: number, user: string) => rpc('rivalry_match', { p_invite: invite, p_user: user });
export const removeFromSide = (side: string, user: string | null, invite: number | null) =>
  rpc('rivalry_remove', { p_side: side, p_user: user, p_invite: invite });
export const cancelRivalry = (id: string) => rpc('rivalry_cancel', { p_rivalry: id });

// Emails the side's invites (or nudges the ones not in), through the
// rivalry-invite Edge Function.
export async function sendInvites(side: string, nudge: boolean): Promise<{ sent: number; failed: number }> {
  const { data, error } = await client().functions.invoke('rivalry-invite', { body: { action: 'send', side, nudge } });
  if (error) throw new Error('The emails didn’t go. Try again in a minute.');
  if (data?.error) throw new Error(data.error);
  return data as { sent: number; failed: number };
}

// A list pasted in: one person a line, "Name <email>", "email, Name" or
// just the email.
export function parsePeople(text: string): { people: { email: string; name?: string }[]; bad: number } {
  const people: { email: string; name?: string }[] = [];
  let bad = 0;
  for (const raw of text.split(/[\n;]+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/.exec(line);
    if (!m) {
      bad++;
      continue;
    }
    const email = m[0].toLowerCase();
    const name = line.replace(m[0], '').replace(/[<>,"']/g, ' ').replace(/\s+/g, ' ').trim();
    people.push(name ? { email, name: name.slice(0, 60) } : { email });
  }
  return { people, bad };
}

export function noteRivalry(rivalry: string | null, what: 'page' | 'fast_lane' | 'fast_done' | 'code_early'): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_rivalry', { p_rivalry: rivalry, p_what: what })).catch(() => {});
}

// ── Before signing in: a code or an invite link waits on the phone ──
const PENDING_CODE = 'hound.rivalry.pendingCode';
const PENDING_TOKEN = 'hound.rivalry.pendingToken';

export type PendingTeam = { side: string; rivalry: string; color: RivalryColor; code?: string } | null;
let pendingTeam: PendingTeam = null;
const pendingListeners = new Set<(p: PendingTeam) => void>();
export function getPendingTeam(): PendingTeam {
  return pendingTeam;
}
export function onPendingTeam(fn: (p: PendingTeam) => void): () => void {
  pendingListeners.add(fn);
  return () => pendingListeners.delete(fn);
}
function publishPending(p: PendingTeam) {
  pendingTeam = p;
  pendingListeners.forEach((f) => f(p));
}

export async function setPendingCode(code: string, preview?: CodePreview | null): Promise<void> {
  await AsyncStorage.setItem(PENDING_CODE, normCode(code));
  if (preview) publishPending({ side: preview.side, rivalry: preview.rivalry, color: preview.color, code: normCode(code) });
}
export async function setPendingToken(token: string): Promise<void> {
  await AsyncStorage.setItem(PENDING_TOKEN, token);
}
export async function clearPending(): Promise<void> {
  await AsyncStorage.multiRemove([PENDING_CODE, PENDING_TOKEN]).catch(() => {});
  publishPending(null);
}

// Signed in now: the code or invite waiting on the phone, used. Returns the
// rivalry it put you in, or null (nothing waiting, or it didn't work).
export async function redeemPending(): Promise<{ rivalryId: string; error?: string } | null> {
  const [[, code], [, token]] = await AsyncStorage.multiGet([PENDING_CODE, PENDING_TOKEN]);
  if (!code && !token) return null;
  try {
    const r = token ? await claimInvite(token) : await joinWithCode(code!);
    if (!token) noteRivalry(r.rivalry_id, 'code_early');
    await clearPending();
    return { rivalryId: r.rivalry_id };
  } catch (e) {
    await clearPending();
    return { rivalryId: '', error: e instanceof Error ? e.message : 'That team didn’t work.' };
  }
}

// An invite's link, tapped signed out: signs in as the invited email (the
// account is made on the first tap). 'has_account': they were on Hound
// already, so they sign in as usual and the invite is used after.
export async function signInWithInvite(token: string): Promise<'ok' | 'has_account' | 'expired' | 'over' | 'unknown'> {
  const c = client();
  await setPendingToken(token);
  const { data, error } = await c.functions.invoke('rivalry-invite', { body: { action: 'signin', token } });
  if (error || !data) throw new Error('Couldn’t sign you in from the link. Check your connection and tap it again.');
  if (!data.ok) {
    if (data.reason !== 'has_account') await clearPending();
    return data.reason ?? 'unknown';
  }
  const v = await c.auth.verifyOtp({ token_hash: data.token_hash, type: 'email' });
  if (v.error) throw new Error('That sign-in link didn’t work. Tap it again from the email.');
  return 'ok';
}

// hound://j/<token>, houndchallenge.net/j/<token>; hound://r/<code>, /r/<code>.
export function rivalryLinkFrom(url: string): { token?: string; code?: string } | null {
  const path = url.split(/[?#]/)[0];
  const j = /(?:^hound(?:-staging)?:\/\/|houndchallenge\.net\/)j\/([a-f0-9]{20,64})/i.exec(path);
  if (j) return { token: j[1].toLowerCase() };
  const r = /(?:^hound(?:-staging)?:\/\/|houndchallenge\.net\/)r\/([A-Za-z0-9-]{6,7})/i.exec(path);
  if (r && normCode(r[1]).length === 6) return { code: normCode(r[1]) };
  return null;
}

// ── Admin ──
export type RivalriesOverview = {
  config: { enabled: boolean; link_days: number; link_uses: number };
  rivalries: number;
  live: number;
  members: number;
  by_via: Record<string, number>;
  invited: number;
  sent: number;
  opened: number;
  joined: number;
  new_accounts: number;
  median_hours_to_join: number | null;
  fast_lane: number;
  fast_done: number;
  link_signins: number;
  nudges: number;
  left: number;
  list: { id: string; name: string; starts_on: string; days: number; phase: Phase; sides: { name: string; color: RivalryColor; members: number; total: number; invited: number; joined: number }[] }[];
};
export type RivalryEngagement = {
  config: { push_lead: boolean; push_evening: boolean; push_final: boolean; evening_hour: number; lead_margin: number };
  pushes: Record<string, { sent: number; opened: number }>;
  lead_changes: number;
  shares: number;
  sharers: number;
  push_off: number;
};
export const adminRivalryEngagement = () => rpc<RivalryEngagement>('admin_rivalry_engagement');
export const adminSetRivalryPushes = (p: { lead?: boolean; evening?: boolean; final?: boolean; hour?: number }) =>
  rpc<RivalryEngagement>('admin_set_rivalry_pushes', {
    p_lead: p.lead ?? null,
    p_evening: p.evening ?? null,
    p_final: p.final ?? null,
    p_evening_hour: p.hour ?? null,
  });

// Settings → Notifications → Rivalries (0413).
export async function getRivalryPushEnabled(userId: string): Promise<boolean | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('profiles').select('alert_rivalry_push_enabled').eq('id', userId).single<{ alert_rivalry_push_enabled: boolean }>();
  if (error || !data) return null;
  return data.alert_rivalry_push_enabled;
}
export async function setRivalryPushEnabled(userId: string, enabled: boolean): Promise<void> {
  const { error } = await client().from('profiles').update({ alert_rivalry_push_enabled: enabled }).eq('id', userId);
  if (error) throw new Error(error.message);
}

export const adminRivalriesOverview = () => rpc<RivalriesOverview>('admin_rivalries_overview');
export const adminSetRivalries = (enabled: boolean) => rpc<RivalriesOverview>('admin_set_rivalry_config', { p_enabled: enabled });
