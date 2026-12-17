import { supabase } from '../lib/supabase';
import type { ChallengeKind } from '../challenges/types';
import { ASK_COPY, offerPushAsk } from '../notifications/pushAsk';

// Clubs (0185): run clubs, cycling clubs, walking groups. Members post
// challenges to their clubs; the rest of the club sees them and joins.
// A club never narrows who you can play with.

export type ClubSport = 'running' | 'cycling' | 'walking' | 'hiking' | 'swimming' | 'mixed' | 'fasting' | 'sports';
export type ClubColor = 'orange' | 'blue' | 'green' | 'purple' | 'red' | 'teal';
export type ClubRole = 'owner' | 'organizer' | 'member';

// The kinds that can be posted to a club (club_kind_ok on the server).
export const CLUB_KINDS: ChallengeKind[] = [
  'steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'hunt', 'bullseye', 'longshot', 'slots', 'roulette',
  // 0386: the newer games, and the ten that were Global only (0387).
  'golf', 'puttputt', 'ramproll', 'pinball', 'range', 'dunk',
  'threept', 'nets', 'breakaway', 'bowling', 'football', 'shootout', 'derby', 'titlebout', 'doors', 'packs',
];

// The games a club starts in one tap (club_start_game): nothing to pick but
// the length. The rest open New challenge with the club set.
export const CLUB_QUICK_KINDS: ChallengeKind[] = [
  'dunk', 'threept', 'range', 'puttputt', 'pinball', 'ramproll', 'bowling', 'breakaway', 'football', 'shootout', 'derby', 'nets', 'titlebout',
  'steps', 'doors', 'packs', 'slots', 'roulette', 'longshot', 'bullseye',
];

export interface Club {
  id: string;
  name: string;
  sport: ClubSport;
  city: string | null;
  description: string | null;
  color: ClubColor;
  isPublic: boolean;
  // A Hound club (0262): open to everyone, no member cap, featured.
  hound: boolean;
  // The club's games (0386): they head its page; the first sets its badge.
  games: ChallengeKind[];
  members: number;
  // Null when you're not in it.
  role: ClubRole | null;
  muted: boolean;
  // Open challenges you haven't joined, and how many are new to you.
  open: number;
  fresh: number;
}

export interface ClubChallenge {
  id: string;
  name: string;
  kind: ChallengeKind;
  startsAt: string;
  endsAt: string;
  durationDays: number;
  postedBy: string | null;
  postedByMe: boolean;
  players: number;
  clubPlayers: number;
  faces: { initials: string; frameId: string | null; backgroundId: string | null; iconId: string | null }[];
  joined: boolean;
  open: boolean;
}

export interface ClubMember {
  userId: string;
  name: string;
  initials: string;
  role: ClubRole;
  frameId: string | null;
  backgroundId: string | null;
  iconId: string | null;
  me: boolean;
}

export interface ClubPage extends Club {
  // Members only.
  code: string | null;
  // Why you can't join it (not a member): 'age' and 'username' are asks.
  problem: string | null;
  week: { mi: number; lastMi: number; people: number };
  top: { name: string; mi: number; me: boolean }[];
  challenges: ClubChallenge[];
  memberList: ClubMember[];
  // A public club you're not in: just the names of what's on.
  openNames: string[];
}

export interface ClubStatus {
  createProblem: string | null;
  minLevel: number;
  searchOn: boolean;
  communityListOn: boolean;
  enabled: boolean;
}

function client() {
  if (!supabase) throw new Error('Not connected to Hound.');
  return supabase;
}

async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await client().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

function toClub(d: any): Club {
  return {
    id: d.id,
    name: d.name,
    sport: d.sport,
    city: d.city ?? null,
    description: d.description ?? null,
    color: d.color ?? 'orange',
    isPublic: !!d.is_public,
    hound: !!d.hound,
    games: ((d.games ?? []) as string[]).filter((k) => (CLUB_KINDS as string[]).includes(k)) as ChallengeKind[],
    members: Number(d.members ?? 0),
    role: d.role ?? null,
    muted: !!d.muted,
    open: Number(d.open ?? 0),
    fresh: Number(d.new ?? 0),
  };
}

export async function getClubStatus(): Promise<ClubStatus> {
  const d = await rpc('my_club_status');
  return {
    createProblem: d?.create_problem ?? null,
    minLevel: Number(d?.min_level ?? 3),
    searchOn: d?.search_on !== false,
    communityListOn: d?.community_list_on !== false,
    enabled: d?.enabled !== false,
  };
}

export async function getMyClubs(): Promise<Club[]> {
  return ((await rpc<any[]>('my_clubs')) ?? []).map(toClub);
}

export interface HoundClub extends Club {
  // Fasting clubs: how many there fast, and are fasting now.
  fasters: number;
  fastingNow: number;
}

// The Hound clubs (0262), for the Clubs tab and the Fasting screen.
export async function getHoundClubs(): Promise<HoundClub[]> {
  return ((await rpc<any[]>('hound_clubs')) ?? []).map((d) => ({
    ...toClub(d),
    fasters: Number(d.fasters ?? 0),
    fastingNow: Number(d.fasting_now ?? 0),
  }));
}

// Admin only: make a public club a Hound club, or stop.
export async function setHoundClub(clubId: string, on: boolean): Promise<void> {
  await rpc('admin_set_hound_club', { p_club_id: clubId, p_on: on });
}

export interface HoundClubNumbers {
  id: string;
  name: string;
  sport: ClubSport;
  members: number;
  joined7d: number;
  fasters: number;
  fasted7d: number;
  fastingNow: number;
}

export async function getHoundClubsOverview(): Promise<HoundClubNumbers[]> {
  return ((await rpc<any[]>('admin_hound_clubs_overview')) ?? []).map((d) => ({
    id: d.id,
    name: d.name,
    sport: d.sport,
    members: Number(d.members ?? 0),
    joined7d: Number(d.joined_7d ?? 0),
    fasters: Number(d.fasters ?? 0),
    fasted7d: Number(d.fasted_7d ?? 0),
    fastingNow: Number(d.fasting_now ?? 0),
  }));
}

export async function getClubsBadge(): Promise<number> {
  return Number((await rpc('clubs_badge')) ?? 0);
}

export async function searchClubs(query: string, sport: ClubSport | null): Promise<Club[]> {
  return ((await rpc<any[]>('search_clubs', { p_query: query, p_sport: sport })) ?? []).map(toClub);
}

// A server before 0386 has no p_games: try with the games, then without.
const noGamesYet = (e: unknown) => e instanceof Error && /p_games|Could not find the function/i.test(e.message);

export async function createClub(input: {
  name: string;
  sport: ClubSport;
  city: string;
  description: string;
  color: ClubColor;
  isPublic: boolean;
  games?: ChallengeKind[];
}): Promise<{ id: string; code: string }> {
  const args = {
    p_name: input.name,
    p_sport: input.sport,
    p_city: input.city,
    p_description: input.description,
    p_color: input.color,
    p_public: input.isPublic,
  };
  let d: any;
  try {
    d = await rpc('create_club', { ...args, p_games: input.games ?? [] });
  } catch (e) {
    if (!noGamesYet(e)) throw e;
    d = await rpc('create_club', args);
  }
  return { id: d.id, code: d.code };
}

export async function updateClub(
  id: string,
  input: { name: string; sport: ClubSport; city: string; description: string; color: ClubColor; games?: ChallengeKind[] },
): Promise<void> {
  const args = {
    p_club_id: id,
    p_name: input.name,
    p_sport: input.sport,
    p_city: input.city,
    p_description: input.description,
    p_color: input.color,
  };
  try {
    await rpc('update_club', { ...args, p_games: input.games ?? [] });
  } catch (e) {
    if (!noGamesYet(e)) throw e;
    await rpc('update_club', args);
  }
}

// ── Club games (0386) ──

export interface ClubGameRun {
  id: string;
  kind: ChallengeKind;
  name: string;
  startsAt: string;
  endsAt: string;
  players: number;
  joined: boolean;
  open: boolean;
}

export interface ClubGames {
  games: ChallengeKind[];
  running: ClubGameRun[];
  last: { id: string; kind: ChallengeKind; name: string; endsAt: string; days: number }[];
}

export async function getClubGames(clubId: string): Promise<ClubGames> {
  const d = await rpc<any>('club_games_state', { p_club_id: clubId });
  return {
    games: ((d?.games ?? []) as ChallengeKind[]).filter((k) => CLUB_KINDS.includes(k)),
    running: ((d?.running ?? []) as any[]).map((r) => ({
      id: String(r.id),
      kind: r.kind,
      name: String(r.name ?? ''),
      startsAt: String(r.starts_at ?? ''),
      endsAt: String(r.ends_at ?? ''),
      players: Number(r.players ?? 0),
      joined: !!r.joined,
      open: !!r.open,
    })),
    last: ((d?.last ?? []) as any[]).map((r) => ({ id: String(r.id), kind: r.kind, name: String(r.name ?? ''), endsAt: String(r.ends_at ?? ''), days: Number(r.days ?? 7) })),
  };
}

// Any member starts one of the quick games for the club; it's posted with a
// push. Returns the new challenge's id.
export async function startClubGame(input: { clubId: string; kind: ChallengeKind; name: string; days: number; startsAt: Date; startDay: string }): Promise<string> {
  return String(
    await rpc('club_start_game', {
      p_club_id: input.clubId,
      p_kind: input.kind,
      p_name: input.name,
      p_days: input.days,
      p_starts_at: input.startsAt.toISOString(),
      p_start_day: input.startDay,
    }),
  );
}

export interface ChallengeClub {
  id: string;
  name: string;
  sport: ClubSport;
  color: ClubColor;
  games: ChallengeKind[];
  member: boolean;
  // 0422: started for the club (a club game) or posted to it; whether it
  // takes new players, and whether you can open or close that (its creator,
  // or the club's owner or organizers). Before 0422: a club game, open.
  startedHere: boolean;
  open: boolean;
  ended: boolean;
  canEdit: boolean;
}

function toChallengeClub(d: any): ChallengeClub | null {
  if (!d) return null;
  return {
    id: String(d.id),
    name: String(d.name ?? ''),
    sport: d.sport,
    color: d.color ?? 'orange',
    games: d.games ?? [],
    member: !!d.member,
    startedHere: d.started_here !== false,
    open: d.open !== false,
    ended: !!d.ended,
    canEdit: !!d.can_edit,
  };
}

// The club a challenge is in (started for it, or since 0422 posted to it), or
// null (and null on a server before 0386).
export async function getChallengeClub(challengeId: string): Promise<ChallengeClub | null> {
  try {
    return toChallengeClub(await rpc<any>('challenge_club', { p_challenge: challengeId }));
  } catch {
    return null;
  }
}

// Open or close a club challenge to new players (0422). Throws the server's
// words.
export async function setClubChallengeOpen(challengeId: string, open: boolean): Promise<ChallengeClub | null> {
  return toChallengeClub(await rpc<any>('club_challenge_set_open', { p_challenge: challengeId, p_open: open }));
}

export interface ClubJoiningOverview {
  openNow: number;
  closedNow: number;
  closes: number;
  reopens: number;
  late7d: number;
  lateEver: number;
  lateNewMembers: number;
  latePeople: number;
}

// Admin (0422): club challenges joined after they'd have closed before.
export async function getClubJoiningOverview(): Promise<ClubJoiningOverview | null> {
  try {
    const d = await rpc<any>('admin_club_joining_overview');
    if (!d) return null;
    const n = (k: string) => Number(d[k] ?? 0);
    return {
      openNow: n('open_now'),
      closedNow: n('closed_now'),
      closes: n('closes'),
      reopens: n('reopens'),
      late7d: n('late_7d'),
      lateEver: n('late_ever'),
      lateNewMembers: n('late_new_members'),
      latePeople: n('late_people'),
    };
  } catch {
    return null;
  }
}

export interface ClubGamesOverview {
  sportsClubs: number;
  clubsWithGames: number;
  games7d: number;
  gamesEver: number;
  live: number;
  clubsStarted: number;
  playersEver: number;
  byKind: { kind: string; games: number; players: number }[];
  picked: { kind: string; clubs: number }[];
  topClubs: { id: string; name: string; games: number }[];
}

export async function getClubGamesOverview(): Promise<ClubGamesOverview | null> {
  try {
    const d = await rpc<any>('admin_club_games_overview');
    const n = (v: unknown) => Number(v ?? 0);
    return {
      sportsClubs: n(d.sports_clubs),
      clubsWithGames: n(d.clubs_with_games),
      games7d: n(d.games_7d),
      gamesEver: n(d.games_ever),
      live: n(d.live),
      clubsStarted: n(d.clubs_started),
      playersEver: n(d.players_ever),
      byKind: ((d.by_kind ?? []) as any[]).map((x) => ({ kind: String(x.kind), games: n(x.games), players: n(x.players) })),
      picked: ((d.picked ?? []) as any[]).map((x) => ({ kind: String(x.kind), clubs: n(x.clubs) })),
      topClubs: ((d.top_clubs ?? []) as any[]).map((x) => ({ id: String(x.id), name: String(x.name ?? ''), games: n(x.games) })),
    };
  } catch {
    return null;
  }
}

// Admin's one line: "3 club games this week · 2 Sports clubs".
export function clubGamesSummary(o: ClubGamesOverview): string {
  if (o.gamesEver === 0 && o.clubsWithGames === 0) return 'No club games yet';
  return `${o.games7d} club ${o.games7d === 1 ? 'game' : 'games'} this week · ${o.live} live · ${o.clubsWithGames} clubs with games`;
}

export async function getClubPage(id: string, weekStart: string): Promise<ClubPage> {
  const d = await rpc('club_page', { p_club_id: id, p_week_start: weekStart });
  return {
    ...toClub(d),
    code: d.code ?? null,
    problem: d.problem ?? null,
    week: { mi: Number(d.week?.mi ?? 0), lastMi: Number(d.week?.last_mi ?? 0), people: Number(d.week?.people ?? 0) },
    top: ((d.top ?? []) as any[]).map((t) => ({ name: t.name, mi: Number(t.mi), me: !!t.me })),
    challenges: ((d.challenges ?? []) as any[]).map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      startsAt: c.starts_at,
      endsAt: c.ends_at,
      durationDays: Number(c.duration_days ?? 0),
      postedBy: c.posted_by ?? null,
      postedByMe: !!c.posted_by_me,
      players: Number(c.players ?? 0),
      clubPlayers: Number(c.club_players ?? 0),
      faces: ((c.from_club ?? []) as any[]).map((f) => ({ initials: f.initials, frameId: f.frame ?? null, backgroundId: f.background ?? null, iconId: f.icon ?? null })),
      joined: !!c.joined,
      open: !!c.open,
    })),
    memberList: ((d.members_list ?? []) as any[]).map((m) => ({
      userId: m.user_id,
      name: m.name,
      initials: m.initials,
      role: m.role,
      frameId: m.frame ?? null,
      backgroundId: m.background ?? null,
      iconId: m.icon ?? null,
      me: !!m.me,
    })),
    openNames: (d.open_names ?? []) as string[],
  };
}

export async function previewClubByCode(code: string): Promise<(Club & { problem: string | null }) | null> {
  const d = await rpc('preview_club_by_code', { p_code: code });
  return d ? { ...toClub(d), problem: d.problem ?? null } : null;
}

export async function joinClubByCode(code: string): Promise<string> {
  return rpc<string>('join_club_by_code', { p_code: code });
}

export async function joinClub(id: string): Promise<void> {
  await rpc('join_club', { p_club_id: id });
}

export async function leaveClub(id: string): Promise<void> {
  await rpc('leave_club', { p_club_id: id });
}

// The owner deletes the club for everyone (0268). Returns how many members
// were told by push.
export async function deleteClub(id: string): Promise<number> {
  return rpc<number>('delete_club', { p_club_id: id });
}

export async function setClubMuted(id: string, muted: boolean): Promise<void> {
  await rpc('set_club_muted', { p_club_id: id, p_muted: muted });
}

export async function setClubRole(id: string, userId: string, role: 'organizer' | 'member'): Promise<void> {
  await rpc('set_club_role', { p_club_id: id, p_user: userId, p_role: role });
}

export async function removeClubMember(id: string, userId: string): Promise<void> {
  await rpc('remove_club_member', { p_club_id: id, p_user: userId });
}

export async function newClubCode(id: string): Promise<string> {
  return rpc<string>('new_club_code', { p_club_id: id });
}

// via: where they joined from, for Admin (0252): the club's page or Needs you.
export async function joinClubChallenge(clubId: string, challengeId: string, via?: 'needs_you'): Promise<void> {
  await rpc('join_club_challenge', via ? { p_club_id: clubId, p_challenge_id: challengeId, p_via: via } : { p_club_id: clubId, p_challenge_id: challengeId });
  // A good moment to ask for notifications (0358).
  offerPushAsk('joined', ASK_COPY.joined(null), 900);
}

// A club game waiting on you in Today's Needs you (0252): posted to one of
// your (unmuted) clubs by someone else, still open to join, not joined,
// not invited to directly, and not put off with Not now.
export interface ClubWaiting {
  clubId: string;
  clubName: string;
  clubSport: ClubSport;
  clubColor: ClubColor;
  challengeId: string;
  challengeName: string;
  kind: ChallengeKind;
  startsAt: string;
  endsAt: string;
  closesAt: string;
  postedBy: string | null;
  players: number;
}

export async function getClubWaiting(): Promise<ClubWaiting[]> {
  return ((await rpc<any[]>('club_waiting')) ?? []).map((r) => ({
    clubId: r.club_id,
    clubName: r.club_name,
    clubSport: r.club_sport,
    clubColor: r.club_color,
    challengeId: r.challenge_id,
    challengeName: r.challenge_name,
    kind: r.kind,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    closesAt: r.closes_at,
    postedBy: r.posted_by ?? null,
    players: Number(r.players ?? 0),
  }));
}

// Not now: it leaves Needs you, and stays on the club's page.
export async function dismissClubWaiting(challengeId: string): Promise<void> {
  await rpc('dismiss_club_waiting', { p_challenge_id: challengeId });
}

export interface ClubNeedsOverview {
  peopleWaiting: number;
  gamesWaiting: number;
  joinedNeedsYou30d: number;
  joinedClubPage30d: number;
  peopleNeedsYou: number;
  notNow30d: number;
}

export async function getClubNeedsOverview(): Promise<ClubNeedsOverview> {
  const d = (await rpc('admin_club_needs_overview')) ?? {};
  const n = (v: unknown) => Number(v ?? 0);
  return {
    peopleWaiting: n(d.people_waiting),
    gamesWaiting: n(d.games_waiting),
    joinedNeedsYou30d: n(d.joined_needs_you_30d),
    joinedClubPage30d: n(d.joined_club_page_30d),
    peopleNeedsYou: n(d.people_needs_you),
    notNow30d: n(d.not_now_30d),
  };
}

export async function removeClubPost(clubId: string, challengeId: string): Promise<void> {
  await rpc('remove_club_post', { p_club_id: clubId, p_challenge_id: challengeId });
}

export async function postToClubs(challengeId: string, clubIds: string[]): Promise<number> {
  return Number(await rpc('post_to_clubs', { p_challenge_id: challengeId, p_club_ids: clubIds }));
}

export interface ShareableClub {
  id: string;
  name: string;
  sport: ClubSport;
  color: ClubColor;
  members: number;
  posted: boolean;
}

export async function clubsForChallenge(challengeId: string | null): Promise<ShareableClub[]> {
  const rows = (await rpc<any[]>('clubs_for_challenge', { p_challenge_id: challengeId })) ?? [];
  return rows.map((r) => ({ id: r.id, name: r.name, sport: r.sport, color: r.color, members: Number(r.members ?? 0), posted: !!r.posted }));
}

// ── Community challenges, listed on the Clubs tab ──

export interface CommunityListing {
  id: string;
  name: string;
  description: string | null;
  kind: ChallengeKind;
  creator: string | null;
  players: number;
  startsAt: string;
  endsAt: string;
  durationDays: number;
  code: string;
  joined: boolean;
}

// The Clubs tab's badge changed here (Community challenges opened): the tab
// bar reads it again (0306).
const badgeListeners = new Set<() => void>();
export function onClubsBadgeChanged(fn: () => void): () => void {
  badgeListeners.add(fn);
  return () => {
    badgeListeners.delete(fn);
  };
}
// Opening Community challenges: the new ones are seen (0306).
export async function markCommunitySeen(): Promise<void> {
  await rpc('mark_community_seen');
  badgeListeners.forEach((fn) => fn());
}

export async function listCommunityChallenges(): Promise<{ featured: CommunityListing[]; popular: CommunityListing[]; newCount: number }> {
  const d = await rpc('list_community_challenges');
  const row = (r: any): CommunityListing => ({
    id: r.id,
    name: r.name,
    description: r.description ?? null,
    kind: r.kind,
    creator: r.creator ?? null,
    players: Number(r.players ?? 0),
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    durationDays: Number(r.duration_days ?? 0),
    code: r.code,
    joined: !!r.joined,
  });
  return {
    featured: ((d?.featured ?? []) as any[]).map(row),
    popular: ((d?.popular ?? []) as any[]).map(row),
    // New since Community challenges was last opened (0306).
    newCount: Number(d?.new_count ?? 0),
  };
}

// ── Admin ──

export interface ClubConfig {
  enabled: boolean;
  minLevel: number;
  minAccountDays: number;
  searchOn: boolean;
  communityListOn: boolean;
  // Popular this week: the fewest people a community challenge needs (0306).
  communityPopularMin: number;
  maxOwned: number;
  maxJoined: number;
  maxMembers: number;
}

export interface ClubsOverview {
  config: ClubConfig;
  clubs: number;
  publicClubs: number;
  privateClubs: number;
  new7d: number;
  people: number;
  memberships: number;
  joined7d: number;
  active30d: number;
  posts30d: number;
  clubJoins30d: number;
  // 0187
  invites30d: number;
  invitesAccepted30d: number;
  // Opened Community challenges this week (0306: new ones flag the tab).
  communityOpened7d: number;
  // 0252: club games in Needs you (null before 0252 is run).
  needs?: ClubNeedsOverview | null;
  bySport: Partial<Record<ClubSport, number>>;
  newest: { id: string; name: string; sport: ClubSport; city: string | null; isPublic: boolean; createdAt: string; members: number; posts: number; owner: string | null }[];
}

export async function getClubsOverview(): Promise<ClubsOverview> {
  const d = (await rpc('admin_clubs_overview')) ?? {};
  const n = (v: unknown) => Number(v ?? 0);
  const c = d.config ?? {};
  return {
    config: {
      enabled: c.enabled !== false,
      minLevel: n(c.min_level),
      minAccountDays: n(c.min_account_days),
      searchOn: c.search_on !== false,
      communityListOn: c.community_list_on !== false,
      communityPopularMin: Math.max(1, Number(c.community_popular_min ?? 1)),
      maxOwned: n(c.max_owned),
      maxJoined: n(c.max_joined),
      maxMembers: n(c.max_members),
    },
    clubs: n(d.clubs),
    publicClubs: n(d.public),
    privateClubs: n(d.private),
    new7d: n(d.new_7d),
    people: n(d.people),
    memberships: n(d.memberships),
    joined7d: n(d.joined_7d),
    active30d: n(d.active_30d),
    posts30d: n(d.posts_30d),
    clubJoins30d: n(d.club_joins_30d),
    invites30d: n(d.invites_30d),
    invitesAccepted30d: n(d.invites_accepted_30d),
    communityOpened7d: n(d.community_opened_7d),
    bySport: d.by_sport ?? {},
    newest: ((d.newest ?? []) as any[]).map((r) => ({
      id: r.id,
      name: r.name,
      sport: r.sport,
      city: r.city ?? null,
      isPublic: !!r.is_public,
      createdAt: r.created_at,
      members: n(r.members),
      posts: n(r.posts),
      owner: r.owner ?? null,
    })),
  };
}

export async function setClubConfig(patch: Partial<{ enabled: boolean; min_level: number; search_on: boolean; community_list_on: boolean; community_popular_min: number }>): Promise<void> {
  await rpc('admin_set_club_config', { p: patch });
}

export async function adminRemoveClub(id: string, reason: string): Promise<void> {
  await rpc('admin_remove_club', { p_club_id: id, p_reason: reason });
}

// ── Invites (0187) ──

export interface ClubFriend {
  userId: string;
  name: string;
  initials: string;
  frameId: string | null;
  backgroundId: string | null;
  iconId: string | null;
  member: boolean;
  invited: boolean;
}

export async function friendsForClub(clubId: string): Promise<ClubFriend[]> {
  const rows = (await rpc<any[]>('friends_for_club', { p_club_id: clubId })) ?? [];
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    initials: r.initials,
    frameId: r.frame ?? null,
    backgroundId: r.background ?? null,
    iconId: r.icon ?? null,
    member: !!r.member,
    invited: !!r.invited,
  }));
}

export async function inviteToClub(clubId: string, userIds: string[]): Promise<number> {
  return Number(await rpc('invite_to_club', { p_club_id: clubId, p_user_ids: userIds }));
}

export type ClubInvite = Club & { invitedBy: string | null };

export async function getMyClubInvites(): Promise<ClubInvite[]> {
  return ((await rpc<any[]>('my_club_invites')) ?? []).map((d) => ({ ...toClub(d), invitedBy: d.invited_by ?? null }));
}

export async function acceptClubInvite(clubId: string): Promise<void> {
  await rpc('accept_club_invite', { p_club_id: clubId });
}

export async function declineClubInvite(clubId: string): Promise<void> {
  await rpc('decline_club_invite', { p_club_id: clubId });
}

// ── The Clubs tab with many clubs (0407) ──

export interface ClubTabRow extends Club {
  // Pinned to the top of the tab (up to 3), and when.
  pinnedAt: string | null;
  raceGroup: string | null;
  // People training for a race with the club (0404).
  training: number;
  fastingNow: number;
  // The club's games you're playing now, newest first.
  playing: { id: string; kind: ChallengeKind; name: string }[];
}

export interface ClubsTab {
  clubs: ClubTabRow[];
  // Public clubs made since you last opened the tab (up to 5), and how many.
  newClubs: Club[];
  newClubsCount: number;
}

export async function getClubsTab(): Promise<ClubsTab> {
  const d = await rpc<any>('my_clubs_tab');
  return {
    clubs: ((d?.clubs ?? []) as any[]).map((r) => ({
      ...toClub(r),
      pinnedAt: r.pinned_at ?? null,
      raceGroup: r.race_group ?? null,
      training: Number(r.training ?? 0),
      fastingNow: Number(r.fasting_now ?? 0),
      playing: ((r.playing ?? []) as any[]).map((g) => ({ id: g.id, kind: g.kind, name: g.name })),
    })),
    newClubs: ((d?.new_clubs ?? []) as any[]).map(toClub),
    newClubsCount: Number(d?.new_clubs_count ?? 0),
  };
}

// Pin (up to 3) or unpin a club; returns how many are pinned.
export async function pinClub(clubId: string, on: boolean): Promise<number> {
  return Number((await rpc('pin_club', { p_club: clubId, p_on: on })) ?? 0);
}

// Opening the Clubs tab: the new public clubs are seen, and the tab's badge reads again.
export async function markClubsSeen(): Promise<void> {
  await rpc('mark_clubs_seen');
  badgeListeners.forEach((fn) => fn());
}

export type ClubsTabEvent = 'see_all' | 'filter' | 'search' | 'pin' | 'unpin' | 'open_pinned' | 'open_new' | 'open_all' | 'open_new_club';
export function noteClubsTab(what: ClubsTabEvent): void {
  rpc('note_clubs_tab', { p_what: what }).catch(() => {});
}

export interface ClubsTabOverview {
  pinners: number;
  pins: number;
  many: number;
  top: { name: string; pins: number }[];
  newPublic7d: number;
  events: Partial<Record<ClubsTabEvent, { times: number; people: number }>>;
}
export async function getClubsTabOverview(): Promise<ClubsTabOverview | null> {
  let d: any;
  try {
    d = await rpc<any>('admin_clubs_tab_overview');
  } catch {
    return null;
  }
  return {
    pinners: Number(d?.pinners ?? 0),
    pins: Number(d?.pins ?? 0),
    many: Number(d?.many ?? 0),
    top: (d?.top ?? []).map((t: any) => ({ name: t.name, pins: Number(t.pins ?? 0) })),
    newPublic7d: Number(d?.new_public_7d ?? 0),
    events: d?.events ?? {},
  };
}

export function clubsTabSummary(o: ClubsTabOverview): string {
  const seeAll = o.events.see_all?.people ?? 0;
  return `${o.pinners} pinning clubs · ${seeAll} opened Your clubs (30 days)`;
}

// Games → Join's clubs (0429): public clubs you're not in, your friends' first,
// then new ones, then ones with people near you.
export type ClubSuggestion = Club & { friends: string[]; friendCount: number; local: number; isNew: boolean };

export async function getClubSuggestions(): Promise<ClubSuggestion[]> {
  return ((await rpc<any[]>('join_clubs_suggest')) ?? []).map((d) => ({
    ...toClub(d),
    friends: ((d.friends ?? []) as string[]).filter(Boolean),
    friendCount: Number(d.friend_count ?? 0),
    local: Number(d.local ?? 0),
    isNew: !!d.is_new,
  }));
}
