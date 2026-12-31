import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { codeFrom, joinByCode } from '../challenges/communityApi';
import { clubCodeFrom } from '../clubs/ClubJoinCard';
import { joinClubByCode } from '../clubs/clubsApi';
import { supabaseFriendsProvider } from '../friends/supabaseFriends';

// An invite that survives the install (0484; Steve, Dec 2026: "anything
// else that can get someone to be connected in under 30 seconds"). The
// website's invite pages copy their link when Get Hound is tapped
// (site/open-app.js, copyInviteOnStoreTap), the welcome screen's Paste
// reads it (or a link tapped while signed out lands here), and it's kept
// on the phone until they're signed in, then used: the friend added, the
// challenge or club joined. Only what was pasted or tapped: Hound never
// matches a phone to an invite any other way.

// 'global' (0543): a Global's link, opened on its page rather than joined,
// so a goal each still asks for the goal first.
export type InviteKind = 'friend' | 'challenge' | 'club' | 'global';
export type InviteHow = 'paste' | 'link';
export interface PendingInvite {
  kind: InviteKind;
  code: string;
  how: InviteHow;
  // Who or what, from the signed-out previews: "Sam", "Hoop Hounds".
  name: string | null;
}

const KEY = 'hound.invite.pending';
let current: PendingInvite | null = null;
let loaded = false;
const listeners = new Set<(p: PendingInvite | null) => void>();

function publish(p: PendingInvite | null) {
  current = p;
  listeners.forEach((f) => f(p));
}

export function getPendingInvite(): PendingInvite | null {
  return current;
}

export function onPendingInvite(fn: (p: PendingInvite | null) => void): () => void {
  listeners.add(fn);
  if (!loaded) {
    loaded = true;
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw && !current) publish(JSON.parse(raw) as PendingInvite);
      })
      .catch(() => {});
  }
  return () => listeners.delete(fn);
}

// A friend's link (houndchallenge.net/f/<code>, hound://f/<code>), a
// challenge's or a club's (/c/<code>, 7 or 6 characters), or a bare
// challenge or club code. Anything else isn't an invite.
export function inviteFrom(text: string): { kind: InviteKind; code: string } | null {
  const t = (text ?? '').trim();
  if (!t || t.length > 300) return null;
  const url = /(?:hound(?:-staging)?:\/\/|houndchallenge\.net\/)[^\s]*/i.exec(t)?.[0];
  if (url && /(?:\/\/|\.net\/)f\//i.test(url)) {
    // The last part of the path, without a query a messaging app adds
    // (codeLinks.ts's friendCodeFrom).
    const path = url.split(/[?#]/)[0].replace(/\/+$/, '');
    const last = path.slice(path.lastIndexOf('/') + 1);
    const code = /^[A-Za-z0-9_-]{4,32}$/.test(last) ? last : null;
    return code ? { kind: 'friend', code } : null;
  }
  const global = url ? globalIdFrom(url) : null;
  if (global) return { kind: 'global', code: global };
  if (url && !/(?:\/\/|\.net\/)c\//i.test(url)) return null;
  const src = url ?? t;
  const challenge = codeFrom(src);
  if (challenge) return { kind: 'challenge', code: challenge };
  const club = clubCodeFrom(src);
  return club ? { kind: 'club', code: club } : null;
}

// The name to show, signed out (each of these is callable signed out:
// 0019, 0152, 0185). Null when the code doesn't work.
async function previewName(kind: InviteKind, code: string): Promise<string | null | undefined> {
  if (!supabase) return undefined;
  if (kind === 'global') {
    const { data, error } = await supabase.rpc('global_challenge_public', { p_id: code });
    if (error) return undefined;
    const row = Array.isArray(data) ? data[0] : null;
    return row?.name ?? null;
  }
  if (kind === 'friend') {
    const { data, error } = await supabase.rpc('friend_code_owner_name', { code });
    if (error) return undefined;
    const row = Array.isArray(data) ? data[0] : null;
    return row?.name ?? null;
  }
  const { data, error } = await supabase.rpc(kind === 'club' ? 'club_code_public' : 'community_code_public', { p_code: code });
  if (error) return undefined;
  const row = Array.isArray(data) ? data[0] : null;
  return row?.name ?? null;
}

// Keeps what was pasted or tapped. 'none': it isn't an invite; 'dead': a
// code that no longer works.
export async function keepInvite(text: string, how: InviteHow): Promise<'kept' | 'none' | 'dead'> {
  const found = inviteFrom(text);
  if (!found) return 'none';
  const name = await previewName(found.kind, found.code).catch(() => undefined);
  if (name === null) return 'dead';
  const p: PendingInvite = { ...found, how, name: name ?? null };
  await AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
  publish(p);
  return 'kept';
}

export async function dropInvite(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => {});
  publish(null);
}

export interface UsedInvite {
  kind: InviteKind;
  name: string | null;
  // The challenge or club to open.
  id: string | null;
  error?: string;
}

// Signed in now: the invite waiting on the phone, used, and noted for
// Admin (note_paste_invite). Null when there's none.
export async function redeemInvite(lane: boolean): Promise<UsedInvite | null> {
  const raw = await AsyncStorage.getItem(KEY).catch(() => null);
  const p = raw ? (JSON.parse(raw) as PendingInvite) : current;
  if (!p) return null;
  await dropInvite();
  try {
    let id: string | null = null;
    if (p.kind === 'friend') await supabaseFriendsProvider.addFriendByCode(p.code);
    else if (p.kind === 'challenge') id = await joinByCode(p.code);
    else if (p.kind === 'global') id = p.code;
    else id = await joinClubByCode(p.code);
    notePaste(p, 'used', lane);
    return { kind: p.kind, name: p.name, id };
  } catch (e) {
    notePaste(p, 'failed', lane);
    return { kind: p.kind, name: p.name, id: null, error: e instanceof Error ? e.message : 'Try the invite again.' };
  }
}

function notePaste(p: PendingInvite, result: 'used' | 'failed', lane: boolean) {
  supabase
    ?.rpc('note_paste_invite', { p_kind: p.kind === 'global' ? 'challenge' : p.kind, p_how: p.how, p_result: result, p_lane: lane })
    .then(
      () => {},
      () => {},
    );
}

// For Admin's card (0484).
export interface PasteInviteOverview {
  days: number;
  used: number;
  failed: number;
  lane: number;
  by_kind: { kind: InviteKind; used: number }[];
  by_how: { how: InviteHow; used: number }[];
  new_people: number;
  new_connected: number;
}

export async function getPasteInviteOverview(): Promise<PasteInviteOverview | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_paste_invite_overview');
  if (error) throw new Error(error.message);
  return (data ?? null) as PasteInviteOverview | null;
}
// The challenge id in a Global's link: hound://g/<id> or
// houndchallenge.net/g/<id>, a messaging app's query left off.
export function globalIdFrom(url: string): string | null {
  const m = /(?:^hound(?:-staging)?:\/\/|houndchallenge\.net\/)g\/([0-9a-f-]{36})(?:[/?#]|$)/i.exec((url ?? '').trim());
  return m ? m[1].toLowerCase() : null;
}

