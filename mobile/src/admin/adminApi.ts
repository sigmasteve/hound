import { supabase } from '../lib/supabase';
import { isMissingFunction } from '../lib/rpcFallback';
import { displayInitials, displayName } from '../profiles/displayName';

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.');
  return supabase;
}

export interface AdminUserSummary {
  id: string;
  // The real name/initials — used for the delete-confirmation alert and
  // carried into AdminUserDetailScreen, which always shows the real
  // identity behind an account regardless of that account's own
  // username preference (admin tooling is support/moderation, not
  // another player). displayName/displayInitials below are what the
  // search list itself renders, same as everywhere else a challenge
  // context shows someone else's identity.
  name: string;
  initials: string;
  displayName: string;
  displayInitials: string;
  email: string;
  isAdmin: boolean;
  lastActiveAt: string | null;
  createdAt: string;
  // From profiles.organization_id (0035_organizations.sql) — used by the
  // org-management screen's "add member" search to grey out/block anyone
  // already in an org, same constraint admin_add_org_member itself
  // enforces server-side; this is just so that shows up before the tap
  // instead of only as a thrown error after.
  organizationId: string | null;
  // This user's own equipped cosmetics (profiles.equipped_frame_id/
  // equipped_background_id/equipped_icon_id) — straight through to
  // Avatar's own props, same reasoning GitHub issue #229's first
  // fast-follow already applies to every other list of other people's
  // avatars (leaderboards, Friends, challenge participants).
  frameId: string | null;
  backgroundId: string | null;
  iconId: string | null;
}

export interface AdminUserOverview {
  activeChallengesCount: number;
  // Null means never — either genuinely no sync yet, or (per
  // admin_user_overview's own comment) this is only ever set by a
  // progress_snapshots write, so someone who's never joined a challenge
  // reads the same as someone who has one but hasn't synced.
  lastHealthSyncAt: string | null;
  // auth.users.banned_until, straight through — null/past means not
  // banned, 'infinity' or any future timestamp means banned. See
  // isBanned() below for the one bit of parsing that needs: Postgres's
  // 'infinity' timestamptz doesn't parse as a JS Date.
  bannedUntil: string | null;
}

export function isBanned(bannedUntil: string | null): boolean {
  if (!bannedUntil) return false;
  if (bannedUntil === 'infinity') return true;
  return new Date(bannedUntil).getTime() > Date.now();
}

// Platform admins only. Email addresses aren't readable by signed-in
// users (0092_hide_private_profile_columns.sql), so this goes through
// admin_search_users() (0091), which checks for an admin; before 0091 has
// run, the old direct query still works.
// 0232: a page at a time (offset, page size); before 0232 has run, the
// one-argument call (its first 25) still answers.
export const USER_PAGE = 50;

// The directory's activity filters (0267), by when someone last opened the
// app. The "last" ones include the shorter ones; 'over7' is everyone not
// seen in the last 7 days, never-opened included.
export type ActiveFilter = 'all' | 'day' | '3d' | '7d' | 'over7';
export type UserActivityCounts = Record<ActiveFilter, number> & { never: number };

const FILTER_MS: Record<Exclude<ActiveFilter, 'all' | 'over7'>, number> = {
  day: 24 * 3600000,
  '3d': 3 * 24 * 3600000,
  '7d': 7 * 24 * 3600000,
};

export function matchesActive(lastActiveAt: string | null, f: ActiveFilter): boolean {
  if (f === 'all') return true;
  const t = lastActiveAt ? new Date(lastActiveAt).getTime() : NaN;
  if (f === 'over7') return Number.isNaN(t) || t <= Date.now() - 7 * 24 * 3600000;
  return !Number.isNaN(t) && t > Date.now() - FILTER_MS[f];
}

export async function searchUsers(
  query: string,
  offset = 0,
  limit = USER_PAGE,
  active: ActiveFilter = 'all',
): Promise<AdminUserSummary[]> {
  const client = requireClient();
  const trimmed = query.trim();
  if (active !== 'all') {
    const f = await client.rpc('admin_search_users_active', {
      p_query: trimmed,
      p_limit: limit,
      p_offset: offset,
      p_active: active,
    });
    if (!f.error) return ((f.data ?? []) as AdminUserRow[]).map(rowToSummary);
    if (!isMissingFunction(f.error)) throw new Error(f.error.message);
    // Before 0267: filter what the plain search gives (first page only).
    if (offset > 0) return [];
    const rows = await searchUsers(query, 0, 200);
    return rows.filter((u) => matchesActive(u.lastActiveAt, active));
  }
  const paged = await client.rpc('admin_search_users', { p_query: trimmed, p_limit: limit, p_offset: offset });
  if (!paged.error) return ((paged.data ?? []) as AdminUserRow[]).map(rowToSummary);
  if (!isMissingFunction(paged.error)) throw new Error(paged.error.message);
  if (offset > 0) return [];
  const { data: rpcRows, error: rpcError } = await client.rpc('admin_search_users', { p_query: trimmed });
  if (!rpcError) return ((rpcRows ?? []) as AdminUserRow[]).map(rowToSummary);
  if (!isMissingFunction(rpcError)) throw new Error(rpcError.message);
  let q = client
    .from('profiles')
    .select(
      'id, name, initials, username, use_username, email, is_admin, last_active_at, created_at, organization_id, equipped_frame_id, equipped_background_id, equipped_icon_id',
    )
    // Most recently active first (0266).
    .order('last_active_at', { ascending: false, nullsFirst: false })
    .order('name', { ascending: true })
    .limit(25);
  if (trimmed) q = q.or(`name.ilike.%${trimmed}%,username.ilike.%${trimmed}%,email.ilike.%${trimmed}%`);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as AdminUserRow[]).map(rowToSummary);
}

// How many people fall in each filter, for the same search; null before 0267.
export async function getUserActivityCounts(query: string): Promise<UserActivityCounts | null> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_user_activity_counts', { p_query: query.trim() });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw new Error(error.message);
  }
  const d = (data ?? {}) as Record<string, number>;
  return {
    all: Number(d.all ?? 0),
    day: Number(d.day ?? 0),
    '3d': Number(d['3d'] ?? 0),
    '7d': Number(d['7d'] ?? 0),
    over7: Number(d.over7 ?? 0),
    never: Number(d.never ?? 0),
  };
}

export interface AdminUserRow {
  id: string;
  name: string;
  initials: string;
  username: string | null;
  use_username: boolean;
  email: string;
  is_admin: boolean;
  last_active_at: string | null;
  created_at: string;
  organization_id: string | null;
  equipped_frame_id: string | null;
  equipped_background_id: string | null;
  equipped_icon_id: string | null;
}

export function rowToSummary(row: AdminUserRow): AdminUserSummary {
  const displayable = { name: row.name, username: row.username, useUsername: row.use_username };
  return {
    id: row.id,
    name: row.name,
    initials: row.initials,
    displayName: displayName(displayable),
    displayInitials: displayInitials({ ...displayable, initials: row.initials }),
    email: row.email,
    isAdmin: row.is_admin,
    lastActiveAt: row.last_active_at,
    createdAt: row.created_at,
    organizationId: row.organization_id,
    frameId: row.equipped_frame_id,
    backgroundId: row.equipped_background_id,
    iconId: row.equipped_icon_id,
  };
}

// Without test accounts (0319); before 0319 has run, everyone.
export async function getTotalUserCount(): Promise<number> {
  const client = requireClient();
  const counted = await client.rpc('admin_user_counts');
  if (!counted.error && counted.data) return Number((counted.data as { registered?: number }).registered ?? 0);
  const { count, error } = await client.from('profiles').select('id', { count: 'exact', head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

interface AdminUserOverviewRow {
  active_challenges_count: number | string | null;
  last_health_sync_at: string | null;
  banned_until: string | null;
}

export async function getUserOverview(userId: string): Promise<AdminUserOverview> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_user_overview', { target_user_id: userId }).single();
  if (error) throw new Error(error.message);
  const row = data as unknown as AdminUserOverviewRow;
  return {
    activeChallengesCount: Number(row.active_challenges_count ?? 0),
    lastHealthSyncAt: row.last_health_sync_at,
    bannedUntil: row.banned_until,
  };
}

// durationDays omitted (or 'forever') falls through to admin_ban_user's
// own default — a 100-year ban_duration, not literal SQL NULL passed as
// an interval, which PostgREST can't cast — see 0031_admin_ban_user.sql.
export async function banUser(userId: string, durationDays?: number): Promise<void> {
  const client = requireClient();
  const params: { target_user_id: string; ban_duration?: string } = { target_user_id: userId };
  if (durationDays != null) params.ban_duration = `${durationDays} days`;
  const { error } = await client.rpc('admin_ban_user', params);
  if (error) throw new Error(error.message);
}

export async function unbanUser(userId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('admin_unban_user', { target_user_id: userId });
  if (error) throw new Error(error.message);
}

// Deleting an auth.users row needs the service role key (auth.admin.* is
// never something the app's own anon/publishable key can do — same
// reasoning as every other admin.* Supabase API), so this goes through
// the admin-delete-user Edge Function rather than a direct client call.
// profiles.id cascades off auth.users (0001_challenges_schema.sql), so
// the function only has to delete the auth user — everything hanging off
// their profile row (friendships, kudos, progress_snapshots, challenges
// they only participated in) cascades with it. See that function's own
// comment for the one thing that doesn't cascade: challenges they
// *created*, which blocks the delete with a clear error instead of
// silently destroying other people's shared challenge data.
export async function deleteUser(userId: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.functions.invoke('admin-delete-user', { body: { userId } });
  if (error) {
    // A non-2xx response only ever surfaces as this generic message
    // (FunctionsHttpError) unless the actual JSON body — where
    // admin-delete-user's real "why" lives, e.g. the created-challenges
    // block — is read back out of it.
    const context = (error as { context?: Response }).context;
    const detail = await context
      ?.clone()
      .json()
      .then((body) => (typeof body?.error === 'string' ? body.error : null))
      .catch(() => null);
    throw new Error(detail ?? error.message);
  }
}

// ── Testing (0160) ───────────────────────────────────────────────────

// What a member owns, and which of it an admin gave.
export async function getMemberItems(userId: string): Promise<{ itemId: string; given: boolean }[]> {
  const { data, error } = await requireClient().rpc('admin_member_items', { p_user: userId });
  if (error) throw new Error(error.message);
  return ((data ?? []) as any[]).map((r) => ({ itemId: r.item_id, given: !!r.given }));
}

// Gives items they don't have yet (the Porch skips its level and Bones).
export async function giveItems(userId: string, itemIds: string[]): Promise<number> {
  const { data, error } = await requireClient().rpc('admin_give_items', { p_user: userId, p_item_ids: itemIds });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

// Takes back only what an admin gave.
export async function takeItems(userId: string, itemIds: string[]): Promise<number> {
  const { data, error } = await requireClient().rpc('admin_take_items', { p_user: userId, p_item_ids: itemIds });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

// ── Giving Bones (0218) ──
// Spendable only: they never count as Bones earned by playing.

export interface MemberBonesGrant {
  bones: number;
  note: string | null;
  by: string;
  at: string;
}

export interface MemberBones {
  balance: number;
  earned: number;
  givenTotal: number;
  grants: MemberBonesGrant[];
}

const toGrant = (g: any): MemberBonesGrant => ({ bones: Number(g.bones ?? 0), note: g.note ?? null, by: String(g.by ?? 'An admin'), at: String(g.at) });

export async function getMemberBones(userId: string): Promise<MemberBones> {
  const { data, error } = await requireClient().rpc('admin_member_bones', { p_user: userId });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  return {
    balance: Number(d.balance ?? 0),
    earned: Number(d.earned ?? 0),
    givenTotal: Number(d.given_total ?? 0),
    grants: ((d.grants ?? []) as any[]).map(toGrant),
  };
}

// Gives them Bones; returns their new balance.
export async function giveBones(userId: string, bones: number, note: string | null): Promise<number> {
  const { data, error } = await requireClient().rpc('admin_give_bones', { p_user: userId, p_bones: bones, p_note: note });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export interface BonesGrantsOverview {
  bones30d: number;
  grants30d: number;
  people30d: number;
  bonesAll: number;
  peopleAll: number;
  recent: (MemberBonesGrant & { name: string })[];
}

export async function getBonesGrantsOverview(): Promise<BonesGrantsOverview> {
  const { data, error } = await requireClient().rpc('admin_bones_grants_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  return {
    bones30d: Number(d.bones_30d ?? 0),
    grants30d: Number(d.grants_30d ?? 0),
    people30d: Number(d.people_30d ?? 0),
    bonesAll: Number(d.bones_all ?? 0),
    peopleAll: Number(d.people_all ?? 0),
    recent: ((d.recent ?? []) as any[]).map((g) => ({ ...toGrant(g), name: String(g.name ?? 'Someone') })),
  };
}

// ── Phones that sync but send 0 steps (0205) ──

export interface HealthZeroPerson {
  userId: string;
  name: string;
  zeroDays: number;
  lastActiveAt: string | null;
  lastNonzeroDay: string | null;
}

export interface HealthZeroOverview {
  count: number;
  people: HealthZeroPerson[];
}

// Everyone who opened Hound in the last 3 days whose last 3+ saved days
// were all 0 steps: Hound probably can't read their steps.
export async function getHealthZeroOverview(): Promise<HealthZeroOverview> {
  const { data, error } = await requireClient().rpc('admin_health_zero_overview');
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  return {
    count: Number(d.count ?? 0),
    people: ((d.people ?? []) as any[]).map((p) => ({
      userId: p.user_id,
      name: p.name ?? 'Someone',
      zeroDays: Number(p.zero_days ?? 0),
      lastActiveAt: p.last_active_at ?? null,
      lastNonzeroDay: p.last_nonzero_day ?? null,
    })),
  };
}

export function healthZeroSummary(o: HealthZeroOverview): string {
  return o.count === 0 ? 'Everyone’s steps are coming through' : `${o.count} syncing 0 steps for 3+ days`;
}

// Admin → Status → Health syncs (0457): what phones' Health reads and
// background syncs did, counted on the phone.
export interface HealthSyncRow {
  platform: string;
  reason: string;
  count: number;
  people: number;
  inBackground?: number;
}
export interface HealthSyncPerson {
  userId: string;
  name: string;
  platform: string;
  version: string | null;
  refused: number;
  bgOk: number;
  bgSkipped: number;
  topReason: string | null;
  lastAt: string | null;
  lastDetail: string | null;
  bgAccess: string | null;
}
export interface HealthSyncOverview {
  days: number;
  reporting: number;
  byPlatform: { platform: string; people: number }[];
  bgRuns: HealthSyncRow[];
  bgAccess: { granted: number; missing: number; unsupported: number };
  refused: HealthSyncRow[];
  people: HealthSyncPerson[];
}

export async function getHealthSyncOverview(days = 7): Promise<HealthSyncOverview> {
  const { data, error } = await requireClient().rpc('admin_health_sync_overview', { p_days: days });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as any;
  const rows = (list: any[], countKey: string): HealthSyncRow[] =>
    (list ?? []).map((r) => ({
      platform: String(r.platform ?? ''),
      reason: String(r.reason ?? ''),
      count: Number(r[countKey] ?? 0),
      people: Number(r.people ?? 0),
      inBackground: r.in_bg != null ? Number(r.in_bg) : undefined,
    }));
  return {
    days: Number(d.days ?? days),
    reporting: Number(d.reporting ?? 0),
    byPlatform: ((d.by_platform ?? []) as any[]).map((p) => ({ platform: String(p.platform), people: Number(p.people ?? 0) })),
    bgRuns: rows(d.bg_runs, 'runs'),
    bgAccess: {
      granted: Number(d.bg_access?.granted ?? 0),
      missing: Number(d.bg_access?.missing ?? 0),
      unsupported: Number(d.bg_access?.unsupported ?? 0),
    },
    refused: rows(d.refused, 'times'),
    people: ((d.people ?? []) as any[]).map((p) => ({
      userId: p.user_id,
      name: p.name ?? 'Someone',
      platform: String(p.platform ?? ''),
      version: p.version ?? null,
      refused: Number(p.refused ?? 0),
      bgOk: Number(p.bg_ok ?? 0),
      bgSkipped: Number(p.bg_skipped ?? 0),
      topReason: p.top_reason ?? null,
      lastAt: p.last_at ?? null,
      lastDetail: p.last_detail ?? null,
      bgAccess: p.bg_access ?? null,
    })),
  };
}

// 0485: the same people sorted by what Admin can do: who needs to reconnect
// (listed), locked iPhones and Android phones refused in the background
// (counts), anything else (listed). Null on a server without 0485.
export interface HealthSyncReconnect {
  userId: string;
  name: string;
  username: string | null;
  platform: string;
  version: string | null;
  why: string;
  since: string | null;
  lastAt: string | null;
  openedAt: string | null;
  detail: string | null;
}
export interface HealthSyncOther {
  userId: string;
  name: string;
  platform: string;
  version: string | null;
  why: string;
  times: number;
  lastAt: string | null;
  detail: string | null;
}
export interface HealthSyncPeople {
  reconnect: HealthSyncReconnect[];
  reconnected: number;
  locked: { people: number; times: number };
  background: { people: number; times: number };
  other: HealthSyncOther[];
}

export async function getHealthSyncPeople(days = 7): Promise<HealthSyncPeople | null> {
  const { data, error } = await requireClient().rpc('admin_health_sync_people', { p_days: days });
  if (error || !data) return null;
  const d = data as any;
  const count = (c: any) => ({ people: Number(c?.people ?? 0), times: Number(c?.times ?? 0) });
  return {
    reconnect: ((d.reconnect ?? []) as any[]).map((p) => ({
      userId: p.user_id,
      name: p.name ?? 'Someone',
      username: p.username ?? null,
      platform: String(p.platform ?? ''),
      version: p.version ?? null,
      why: String(p.why ?? ''),
      since: p.since ?? null,
      lastAt: p.last_at ?? null,
      openedAt: p.opened_at ?? null,
      detail: p.detail ?? null,
    })),
    reconnected: Number(d.reconnected ?? 0),
    locked: count(d.locked),
    background: count(d.background),
    other: ((d.other ?? []) as any[]).map((p) => ({
      userId: p.user_id,
      name: p.name ?? 'Someone',
      platform: String(p.platform ?? ''),
      version: p.version ?? null,
      why: String(p.why ?? ''),
      times: Number(p.times ?? 0),
      lastAt: p.last_at ?? null,
      detail: p.detail ?? null,
    })),
  };
}

// 0474: Apple Health asked again for a Hound with no answer on Steps, and
// iPhones against iPads. Null on a server without 0474.
export interface HealthSyncExtra {
  asks: { reason: string; times: number; people: number }[];
  devices: { iphone: number; ipad: number };
  // 0514 (1.4.1): Apple Health waking Hound, by result, and the Apple
  // Watch sending its steps. Empty before 0514.
  wakes: { reason: string; times: number; people: number }[];
  watchSteps: { people: number; sends: number; raises: number; raisedPeople: number } | null;
}

export async function getHealthSyncExtra(days = 7): Promise<HealthSyncExtra | null> {
  const { data, error } = await requireClient().rpc('admin_health_sync_extra', { p_days: days });
  if (error) return null;
  const d = (data ?? {}) as any;
  return {
    asks: ((d.asks ?? []) as any[]).map((a) => ({
      reason: String(a.reason ?? ''),
      times: Number(a.times ?? 0),
      people: Number(a.people ?? 0),
    })),
    devices: { iphone: Number(d.devices?.iphone ?? 0), ipad: Number(d.devices?.ipad ?? 0) },
    wakes: ((d.wakes ?? []) as any[]).map((a) => ({
      reason: String(a.reason ?? ''),
      times: Number(a.times ?? 0),
      people: Number(a.people ?? 0),
    })),
    watchSteps: d.watch_steps
      ? {
          people: Number(d.watch_steps.people ?? 0),
          sends: Number(d.watch_steps.sends ?? 0),
          raises: Number(d.watch_steps.raises ?? 0),
          raisedPeople: Number(d.watch_steps.raised_people ?? 0),
        }
      : null,
  };
}

// The live health check (0478): checks by place and result, the problems
// found and the fixes tapped. Null before 0478.
export interface HealthCheckOverview {
  people: number;
  checks: { place: string; tone: string; platform: string; times: number; people: number }[];
  problems: { code: string; platform: string; times: number; people: number }[];
  fixes: { fix: string; times: number; people: number }[];
}
export async function getHealthCheckOverview(days = 7): Promise<HealthCheckOverview | null> {
  const { data, error } = await requireClient().rpc('admin_health_check_overview', { p_days: days });
  if (error || !data) return null;
  const d = data as any;
  return {
    people: Number(d.people ?? 0),
    checks: ((d.checks ?? []) as any[]).map((c) => ({
      place: String(c.place ?? ''),
      tone: String(c.tone ?? ''),
      platform: String(c.platform ?? ''),
      times: Number(c.times ?? 0),
      people: Number(c.people ?? 0),
    })),
    problems: ((d.problems ?? []) as any[]).map((c) => ({
      code: String(c.code ?? ''),
      platform: String(c.platform ?? ''),
      times: Number(c.times ?? 0),
      people: Number(c.people ?? 0),
    })),
    fixes: ((d.fixes ?? []) as any[]).map((c) => ({ fix: String(c.fix ?? ''), times: Number(c.times ?? 0), people: Number(c.people ?? 0) })),
  };
}

export function healthSyncSummary(o: HealthSyncOverview): string {
  if (o.reporting === 0) return 'Refused Health reads and skipped background syncs';
  const refused = new Set(o.people.filter((p) => p.refused > 0).map((p) => p.userId)).size;
  const skipped = o.people.filter((p) => p.bgSkipped > 0).length;
  return `${refused} with refused reads · ${skipped} with skipped background syncs`;
}

export interface UserStepsRecent {
  days: { day: string; steps: number }[];
  zeroStreak: number;
  lastNonzeroDay: string | null;
}

// One person's last 7 saved days and how many recent ones in a row were 0.
export async function getUserStepsRecent(userId: string): Promise<UserStepsRecent | null> {
  const { data, error } = await requireClient().rpc('admin_user_steps_recent', { p_user: userId });
  if (error) {
    if (isMissingFunction(error)) return null;
    throw new Error(error.message);
  }
  const d = (data ?? {}) as any;
  return {
    days: ((d.days ?? []) as any[]).map((x) => ({ day: String(x.day), steps: Number(x.steps ?? 0) })),
    zeroStreak: Number(d.zero_streak ?? 0),
    lastNonzeroDay: d.last_nonzero_day ?? null,
  };
}

// Who's in a Global challenge (0296), for Admin → Publish: each member as
// the user list shows them (a tap opens their page), when and how they
// joined, and what they've synced into it.
export interface GlobalMember {
  user: AdminUserSummary;
  joinedAt: string;
  how: 'self' | 'auto' | 'power' | 'admin';
  total: number;
  days: number;
}

export async function getGlobalMembers(challengeId: string): Promise<GlobalMember[]> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_global_members', { p_challenge: challengeId });
  if (error) throw new Error(isMissingFunction(error) ? 'Run 0296_admin_global_members.sql to see the members.' : error.message);
  return ((data ?? []) as (AdminUserRow & { joined_at: string; how: string; total: number | string; days: number | string })[]).map((r) => ({
    user: rowToSummary(r),
    joinedAt: r.joined_at,
    how: r.how === 'auto' || r.how === 'power' || r.how === 'admin' ? r.how : 'self',
    total: Number(r.total ?? 0),
    days: Number(r.days ?? 0),
  }));
}

// Add one person to a Global by name (0296), with or without the push a
// power-user add sends. Throws the server's reason (already in it, the
// game won't take them...).
export async function addGlobalMember(challengeId: string, userId: string, push: boolean): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('admin_global_add_person', { p_challenge: challengeId, p_user: userId, p_push: push });
  if (error) throw new Error(error.message);
}

// Steps you can trust (0475): how fresh everyone's steps are, the Today
// pill and board tags, and the 6 PM nudge. Null on a server without 0475.
export interface StepFreshOverview {
  config: { nudgeEnabled: boolean; staleHours: number; boardHours: number };
  fresh: { hour: number; hours: number; stale: number; day: number };
  events: Record<string, { times: number; people: number }>;
  nudges: { sent: number; people: number; synced2h: number };
}

export async function getStepFreshOverview(days = 7): Promise<StepFreshOverview | null> {
  const { data, error } = await requireClient().rpc('admin_step_fresh_overview', { p_days: days });
  if (error || !data) return null;
  const d = data as any;
  const events: StepFreshOverview['events'] = {};
  for (const [k, v] of Object.entries((d.events ?? {}) as Record<string, any>)) events[k] = { times: Number(v?.times ?? 0), people: Number(v?.people ?? 0) };
  return {
    config: {
      nudgeEnabled: d.config?.nudge_enabled !== false,
      staleHours: Number(d.config?.stale_hours ?? 5),
      boardHours: Number(d.config?.board_hours ?? 3),
    },
    fresh: { hour: Number(d.fresh?.hour ?? 0), hours: Number(d.fresh?.hours ?? 0), stale: Number(d.fresh?.stale ?? 0), day: Number(d.fresh?.day ?? 0) },
    events,
    nudges: { sent: Number(d.nudges?.sent ?? 0), people: Number(d.nudges?.people ?? 0), synced2h: Number(d.nudges?.synced_2h ?? 0) },
  };
}

export async function setStepFreshConfig(c: { nudgeEnabled?: boolean; staleHours?: number; boardHours?: number }): Promise<void> {
  const { error } = await requireClient().rpc('admin_set_step_fresh_config', {
    p_nudge_enabled: c.nudgeEnabled ?? null,
    p_stale_hours: c.staleHours ?? null,
    p_board_hours: c.boardHours ?? null,
  });
  if (error) throw new Error(error.message);
}

// 0531: the walks card on workout-miles challenges (NW5). Null on a server
// without 0531.
export interface WalksPromptOverview {
  days: number;
  needNow: number;
  need: { userId: string; name: string; phone: string | null }[];
  seen: number;
  fixed: number;
  taps: { what: string; times: number; people: number }[];
}
export async function getWalksPromptOverview(days = 30): Promise<WalksPromptOverview | null> {
  const { data, error } = await requireClient().rpc('admin_walks_prompt_overview', { p_days: days });
  if (error || !data) return null;
  const d = data as any;
  return {
    days: Number(d.days ?? days),
    needNow: Number(d.need_now ?? 0),
    need: ((d.need ?? []) as any[]).map((p) => ({ userId: String(p.user_id), name: String(p.name ?? ''), phone: p.phone ?? null })),
    seen: Number(d.seen ?? 0),
    fixed: Number(d.fixed ?? 0),
    taps: ((d.taps ?? []) as any[]).map((t) => ({ what: String(t.what ?? ''), times: Number(t.times ?? 0), people: Number(t.people ?? 0) })),
  };
}
