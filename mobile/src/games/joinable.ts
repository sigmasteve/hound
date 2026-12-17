import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { supabaseChallengesProvider } from '../challenges/supabaseChallenges';
import type { ChallengeInvite } from '../challenges/types';
import { dismissClubWaiting, getClubWaiting, joinClubChallenge, type ClubWaiting } from '../clubs/clubsApi';

// What you could join right now (Dec 2026, Inv1-Inv4 on the design canvas;
// Steve: "the Games tab should also highlight with a flag that something is
// now joinable and if it's in a club, the club should have a flag"): the
// challenges you've been invited to, and the games in your clubs you haven't
// joined or put off (0252's club_waiting). The Games tab's red count is the two
// added up, and stays until each is joined or declined: Today's Not now hides
// the card, not the question.

export interface Joinable {
  invites: ChallengeInvite[];
  club: ClubWaiting[];
}

let last: Joinable | null = null;
const listeners = new Set<(j: Joinable) => void>();

function emit(j: Joinable) {
  last = j;
  listeners.forEach((fn) => fn(j));
}

export function peekJoinable(): Joinable | null {
  return last;
}

export function joinableCount(j: Joinable | null): number {
  return j ? j.invites.length + j.club.length : 0;
}

export function onJoinableChanged(fn: (j: Joinable) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// Invited directly wins over the same game posted in a club.
function merge(invites: ChallengeInvite[], club: ClubWaiting[]): Joinable {
  const invited = new Set(invites.map((i) => i.challengeId));
  return { invites, club: club.filter((w) => !invited.has(w.challengeId)) };
}

// Each part on its own: a server without club_waiting still counts invites.
// The tab bar asks on every tab change, so a read in the last 15 s is reused
// unless a screen asks for a fresh one.
let loadedAt = 0;
let inFlight: Promise<Joinable> | null = null;
export async function loadJoinable(opts?: { fresh?: boolean }): Promise<Joinable> {
  if (!isSupabaseConfigured) return { invites: [], club: [] };
  if (!opts?.fresh && last && Date.now() - loadedAt < 15_000) return last;
  if (inFlight) return inFlight;
  inFlight = readJoinable().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function readJoinable(): Promise<Joinable> {
  const [invites, club] = await Promise.all([
    supabaseChallengesProvider.listMyChallengeInvites().catch(() => last?.invites ?? []),
    getClubWaiting().catch(() => last?.club ?? []),
  ]);
  const j = merge(invites, club);
  loadedAt = Date.now();
  emit(j);
  return j;
}

// Another screen loaded the same lists (Today does): share them, so the
// badge agrees without a second read.
export function shareJoinable(invites: ChallengeInvite[] | null, club: ClubWaiting[] | null): void {
  if (!invites && !club) return;
  emit(merge(invites ?? last?.invites ?? [], club ?? last?.club ?? []));
}

// Where a yes or no came from, for Admin (0428): Today's Needs you card, the
// Games tab's Invited, the club strip on Together, or the club's page.
export type JoinPlace =
  | 'today'
  | 'games'
  | 'club_card'
  | 'club_page'
  // Games → Join (0429), a place a kind.
  | 'join_all'
  | 'join_games'
  | 'join_clubs'
  | 'join_community'
  | 'join_pack'
  | 'join_teams';
export type JoinAction = 'seen' | 'join' | 'decline' | 'not_now' | 'badge';

export function noteJoin(place: JoinPlace, action: JoinAction): void {
  if (!supabase) return;
  Promise.resolve(supabase.rpc('note_invite_flag', { p_place: place, p_action: action })).catch(() => {});
}

export async function joinInvite(invite: ChallengeInvite, place: JoinPlace): Promise<void> {
  await supabaseChallengesProvider.acceptChallengeInvite(invite.id);
  noteJoin(place, 'join');
  drop(invite.challengeId);
}

export async function declineInvite(invite: ChallengeInvite, place: JoinPlace): Promise<void> {
  await supabaseChallengesProvider.declineChallengeInvite(invite.id);
  // Declined, so it doesn't come back as a club game.
  dismissClubWaiting(invite.challengeId).catch(() => {});
  noteJoin(place, 'decline');
  drop(invite.challengeId);
}

export async function joinClubGame(w: ClubWaiting, place: JoinPlace): Promise<void> {
  await joinClubChallenge(w.clubId, w.challengeId, place === 'today' ? 'needs_you' : undefined);
  noteJoin(place, 'join');
  drop(w.challengeId);
}

export async function declineClubGame(w: ClubWaiting, place: JoinPlace): Promise<void> {
  await dismissClubWaiting(w.challengeId);
  noteJoin(place, 'decline');
  drop(w.challengeId);
}

// Off the lists at once, so the badge drops before the next read.
function drop(challengeId: string) {
  if (!last) return;
  emit({
    invites: last.invites.filter((i) => i.challengeId !== challengeId),
    club: last.club.filter((w) => w.challengeId !== challengeId),
  });
}
