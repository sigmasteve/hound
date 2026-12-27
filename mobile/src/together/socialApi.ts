// Together, more social (0433): the Friends feed (friends' recordings, reps,
// wins and records, with cheers and comments), who's moving today, the full
// friends list, chats (one-on-one, groups, a club's), blocks and reports.
import { supabase } from '../lib/supabase';

async function rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.rpc(fn, args ?? {});
  if (error) throw new Error(error.message);
  return data as T;
}

export interface SocialPerson {
  id: string;
  name: string;
  username: string | null;
  initials: string;
  iconId: string | null;
  frameId: string | null;
  backgroundId: string | null;
}

const person = (p: any): SocialPerson => ({
  id: String(p?.id ?? ''),
  name: String(p?.name ?? 'Hound friend'),
  username: p?.username ?? null,
  initials: String(p?.initials ?? '?'),
  iconId: p?.icon_id ?? null,
  frameId: p?.frame_id ?? null,
  backgroundId: p?.background_id ?? null,
});
const num = (v: any) => (v == null ? 0 : Number(v));
const numOrNull = (v: any) => (v == null ? null : Number(v));

export interface SocialState {
  shareRecordings: boolean;
  // Your own choice; null follows Hound's default.
  shareMine: boolean | null;
  shareDefault: boolean;
  commentsOn: boolean;
  chatsOn: boolean;
  privacyM: number;
  maxGroup: number;
  chatPush: boolean;
  unreadChats: number;
}

export async function getSocialState(): Promise<SocialState> {
  const d = await rpc<any>('social_state', {});
  return {
    shareRecordings: !!d?.share_recordings,
    shareMine: d?.share_mine ?? null,
    shareDefault: !!d?.share_default,
    commentsOn: d?.comments_on !== false,
    chatsOn: d?.chats_on !== false,
    privacyM: num(d?.privacy_m),
    maxGroup: num(d?.max_group) || 20,
    chatPush: d?.chat_push !== false,
    unreadChats: num(d?.unread_chats),
  };
}

export async function setShareRecordings(on: boolean | null): Promise<SocialState> {
  await rpc('set_share_recordings', { p_on: on });
  return getSocialState();
}

export async function setChatPush(on: boolean): Promise<void> {
  await rpc('set_chat_push', { p_on: on });
}

// Where people tap: 'feed', 'friends_list', 'recording', 'chats', 'chat',
// 'invite_link', 'invite_code', 'invite_find' ...
export function noteSocial(place: string): void {
  rpc('note_social', { p_place: place }).catch(() => {});
}

export interface Cheers {
  cheers: number;
  cheered: boolean;
  // First names of up to 3 who cheered, you first.
  cheerers: string[];
  comments: number;
}
const cheersOf = (d: any): Cheers => ({
  cheers: num(d?.cheers),
  cheered: !!d?.cheered,
  cheerers: Array.isArray(d?.cheerers) ? d.cheerers.map(String) : [],
  comments: num(d?.comments),
});

export type RouteKind = 'walk' | 'run' | 'hike' | 'ride';

export interface FeedRecording extends Cheers {
  kind: 'recording';
  item: string;
  at: string;
  user: SocialPerson;
  mine: boolean;
  sessionId: string;
  activity: RouteKind;
  minutes: number | null;
  distanceMi: number;
  climbFt: number | null;
  steps: number | null;
  pts: number | null;
  // Seconds a mile.
  paceS: number | null;
  healthSaved: boolean;
  // [[lat, lng], ...], without its first and last privacy_m metres for a
  // friend's.
  points: [number, number][];
  trimmed: boolean;
}

export interface FeedReps extends Cheers {
  kind: 'reps';
  item: string;
  at: string;
  user: SocialPerson;
  mine: boolean;
  sessionId: string;
  reps: number;
  exercise: string | null;
  exercises: number;
  minutes: number | null;
}

// The older feed's events: wins, a badge, a personal record ("kind:value").
export interface FeedEventItem extends Cheers {
  kind: 'won_steps' | 'won_tictacgo' | 'won_chase_hunter' | 'won_chase_escape' | 'bingo_blackout' | 'streak_survived' | 'achievement' | 'personal_record';
  item: string;
  at: string;
  user: SocialPerson;
  mine: boolean;
  detail: string | null;
}

export type FeedEntry = FeedRecording | FeedReps | FeedEventItem;

export function recordingOf(d: any): FeedRecording {
  return {
    kind: 'recording',
    item: String(d.item),
    at: String(d.at),
    user: person(d.user),
    mine: !!d.mine,
    sessionId: String(d.session_id),
    activity: (d.activity ?? 'walk') as RouteKind,
    minutes: numOrNull(d.minutes),
    distanceMi: num(d.distance_mi),
    climbFt: numOrNull(d.climb_ft),
    steps: numOrNull(d.steps),
    pts: numOrNull(d.pts),
    paceS: numOrNull(d.pace_s),
    healthSaved: !!d.health_saved,
    points: Array.isArray(d.points) ? d.points.map((p: any) => [Number(p[0]), Number(p[1])] as [number, number]) : [],
    trimmed: !!d.trimmed,
    ...cheersOf(d),
  };
}

function entryOf(d: any): FeedEntry {
  if (d.kind === 'recording') return recordingOf(d);
  if (d.kind === 'reps') {
    return {
      kind: 'reps',
      item: String(d.item),
      at: String(d.at),
      user: person(d.user),
      mine: !!d.mine,
      sessionId: String(d.session_id),
      reps: num(d.reps),
      exercise: d.exercise ?? null,
      exercises: num(d.exercises),
      minutes: numOrNull(d.minutes),
      ...cheersOf(d),
    };
  }
  return {
    kind: d.kind,
    item: String(d.item),
    at: String(d.at),
    user: person(d.user),
    mine: !!d.mine,
    detail: d.detail ?? null,
    ...cheersOf(d),
  };
}

export async function getSocialFeed(before?: string | null, limit = 20): Promise<FeedEntry[]> {
  const d = await rpc<any[]>('social_feed', { p_before: before ?? null, p_limit: limit });
  return (d ?? []).filter(Boolean).map(entryOf);
}

export async function getSocialRecording(sessionId: string): Promise<FeedRecording> {
  return recordingOf(await rpc<any>('social_recording', { p_session: sessionId }));
}

export interface MovingFriend extends SocialPerson {
  // Today's steps + Move points, on their own day.
  total: number;
  // Recording now: what (walk, run ...) and since when.
  recording: RouteKind | null;
  since: string | null;
}

export interface MovingToday {
  friends: number;
  moved: number;
  people: MovingFriend[];
}

const moving = (p: any): MovingFriend => ({ ...person(p), total: num(p.total), recording: p.recording ?? null, since: p.since ?? null });

export async function getMovingToday(): Promise<MovingToday> {
  const d = await rpc<any>('social_moving_today', {});
  return { friends: num(d?.friends), moved: num(d?.moved), people: (d?.people ?? []).map(moving) };
}

export interface SocialFriend extends MovingFriend {
  friendedAt: string | null;
  // Running challenges you're both in.
  games: number;
}

export async function getSocialFriends(): Promise<SocialFriend[]> {
  const d = await rpc<any[]>('social_friends', {});
  return (d ?? []).map((p) => ({ ...moving(p), friendedAt: p.friended_at ?? null, games: num(p.games) }));
}

export async function cheer(item: string, on = true): Promise<Cheers> {
  return cheersOf(await rpc<any>('social_cheer', { p_item: item, p_on: on }));
}

export interface SocialComment {
  id: string;
  body: string;
  at: string;
  user: SocialPerson;
  mine: boolean;
  canDelete: boolean;
}
const commentsOf = (d: any[]): SocialComment[] =>
  (d ?? []).map((c) => ({ id: String(c.id), body: String(c.body), at: String(c.at), user: person(c.user), mine: !!c.mine, canDelete: !!c.can_delete }));

export async function getComments(item: string): Promise<SocialComment[]> {
  return commentsOf(await rpc<any[]>('social_comments_list', { p_item: item }));
}

export async function addComment(item: string, body: string): Promise<SocialComment[]> {
  return commentsOf(await rpc<any[]>('social_comment_add', { p_item: item, p_body: body }));
}

export async function deleteComment(id: string): Promise<void> {
  await rpc('social_comment_delete', { p_id: id });
}

export async function report(kind: 'comment' | 'message', id: string, reason?: string): Promise<void> {
  await rpc('social_report', { p_kind: kind, p_id: id, p_reason: reason ?? null });
}

export async function setBlocked(userId: string, on: boolean): Promise<void> {
  await rpc('social_block', { p_user: userId, p_on: on });
}

export async function getMyBlocks(): Promise<SocialPerson[]> {
  return ((await rpc<any[]>('my_blocks', {})) ?? []).map(person);
}

// ── Chats ──

export type ChatKind = 'dm' | 'group' | 'club';

export interface ChatTitle {
  name: string;
  // A one-on-one: the other person; a group: up to 4 of the others.
  people: SocialPerson[];
  // A club's chat.
  clubId: string | null;
  sport: string | null;
  color: string | null;
  games: string[];
  count: number;
}
const titleOf = (d: any): ChatTitle => ({
  name: String(d?.name ?? 'Chat'),
  people: (d?.people ?? []).map(person),
  clubId: d?.club_id ?? null,
  sport: d?.sport ?? null,
  color: d?.color ?? null,
  games: Array.isArray(d?.games) ? d.games.map(String) : [],
  count: num(d?.count),
});

export interface ChatRow extends ChatTitle {
  id: string;
  kind: ChatKind;
  lastAt: string;
  muted: boolean;
  blocked: boolean;
  last: { text: string; by: string; mine: boolean; at: string } | null;
  unread: number;
}

export async function getChats(): Promise<ChatRow[]> {
  const d = await rpc<any[]>('chat_list', {});
  return (d ?? []).map((c) => ({
    ...titleOf(c),
    id: String(c.id),
    kind: c.kind as ChatKind,
    lastAt: String(c.last_at),
    muted: !!c.muted,
    blocked: !!c.blocked,
    last: c.last ? { text: String(c.last.text ?? ''), by: String(c.last.by ?? ''), mine: !!c.last.mine, at: String(c.last.at) } : null,
    unread: num(c.unread),
  }));
}

export async function getUnreadChats(): Promise<number> {
  return num(await rpc<number>('chat_unread_count', {}));
}

export type MessageKind = 'text' | 'sticker' | 'recording' | 'game' | 'nudge';

export interface SharedGame {
  id: string;
  name: string;
  kind: string;
  endsAt: string | null;
  players: number;
  joined: boolean;
  joinCode: string | null;
}

export interface ChatMessage {
  id: string;
  kind: MessageKind;
  body: string | null;
  ref: string | null;
  at: string;
  user: SocialPerson;
  mine: boolean;
  recording: FeedRecording | null;
  game: SharedGame | null;
  reactions: Record<string, number>;
  myReaction: string | null;
  // A deleted message stays as a line (0435): by its writer, or removed by an
  // organizer or Hound.
  deleted: 'own' | 'removed' | null;
  deletedByMe: boolean;
  // The message it answers, quoted.
  reply: { id: string; mine: boolean; name: string; text: string | null; deleted: boolean } | null;
}

export function messageOf(m: any): ChatMessage {
  const share = m?.share ?? null;
  return {
    id: String(m.id),
    kind: m.kind as MessageKind,
    body: m.body ?? null,
    ref: m.ref ?? null,
    at: String(m.at),
    user: person(m.user),
    mine: !!m.mine,
    recording: m.kind === 'recording' && share ? recordingOf(share) : null,
    game:
      m.kind === 'game' && share
        ? { id: String(share.id), name: String(share.name), kind: String(share.kind), endsAt: share.ends_at ?? null, players: num(share.players), joined: !!share.joined, joinCode: share.join_code ?? null }
        : null,
    reactions: (m.reactions ?? {}) as Record<string, number>,
    myReaction: m.my_reaction ?? null,
    deleted: m.deleted === 'own' || m.deleted === 'removed' ? m.deleted : null,
    deletedByMe: !!m.deleted_by_me,
    reply: m.reply
      ? { id: String(m.reply.id), mine: !!m.reply.mine, name: String(m.reply.name ?? ''), text: m.reply.text ?? null, deleted: !!m.reply.deleted }
      : null,
  };
}

// Who in a chat could have read your messages (0435): only people who send
// read receipts; off when yours are.
export interface SeenPerson extends SocialPerson {
  readAt: string | null;
}
export interface ChatSeen {
  on: boolean;
  total: number;
  people: SeenPerson[];
}
function seenOf(d: any): ChatSeen | null {
  if (!d) return null;
  return {
    on: !!d.on,
    total: num(d.total),
    people: (d.people ?? []).map((p: any) => ({ ...person(p), readAt: p.read_at ?? null })),
  };
}

export interface ChatThread extends ChatTitle {
  id: string;
  kind: ChatKind;
  muted: boolean;
  blocked: boolean;
  // A club chat's owner or organizers can remove anyone's message.
  canModerate: boolean;
  // Oldest first.
  messages: ChatMessage[];
  // Who's read what (0435); null before it, or on an older page.
  seen: ChatSeen | null;
}

export async function getChat(chatId: string, before?: string | null): Promise<ChatThread> {
  const d = await rpc<any>('chat_messages_list', { p_chat: chatId, p_before: before ?? null, p_limit: 40 });
  return {
    ...titleOf(d),
    id: String(d.id),
    kind: d.kind as ChatKind,
    muted: !!d.muted,
    blocked: !!d.blocked,
    canModerate: !!d.can_moderate,
    messages: (d.messages ?? []).map(messageOf),
    seen: seenOf(d.seen),
  };
}

export async function sendMessage(
  chatId: string,
  kind: MessageKind,
  body?: string | null,
  ref?: string | null,
  replyTo?: string | null,
): Promise<ChatMessage> {
  const args: Record<string, unknown> = { p_chat: chatId, p_kind: kind, p_body: body ?? null, p_ref: ref ?? null };
  // Only with a reply, so a server before 0435 still takes the rest.
  if (replyTo) args.p_reply = replyTo;
  return messageOf(await rpc<any>('chat_send', args));
}

// The tapback bar's six, in the mock-up's order (Rd6).
export const REACTIONS = ['👏', '🔥', '💪', '😂', '❤️', '🐾'] as const;

export interface Reactors {
  emoji: string;
  people: (SocialPerson & { me: boolean })[];
}
export async function getReactors(messageId: string): Promise<Reactors[]> {
  const d = await rpc<any[]>('chat_reactors', { p_message: messageId });
  return (d ?? []).map((r) => ({ emoji: String(r.emoji), people: (r.people ?? []).map((p: any) => ({ ...person(p), me: !!p.me })) }));
}

export async function undeleteMessage(messageId: string): Promise<ChatMessage> {
  return messageOf(await rpc<any>('chat_undelete_message', { p_message: messageId }));
}

// Read receipts: yours (null follows Hound's default), and what's in effect.
export interface ReadReceipts {
  on: boolean;
  mine: boolean | null;
  default: boolean;
}
const receiptsOf = (d: any): ReadReceipts => ({ on: d?.on !== false, mine: d?.mine ?? null, default: d?.default !== false });
export async function getReadReceipts(): Promise<ReadReceipts> {
  return receiptsOf(await rpc<any>('my_read_receipts', {}));
}
export async function setReadReceipts(on: boolean | null): Promise<ReadReceipts> {
  return receiptsOf(await rpc<any>('set_read_receipts', { p_on: on }));
}

export async function react(messageId: string, emoji: string | null): Promise<ChatMessage> {
  return messageOf(await rpc<any>('chat_react', { p_message: messageId, p_emoji: emoji }));
}

export async function deleteMessage(messageId: string): Promise<void> {
  await rpc('chat_delete_message', { p_message: messageId });
}

export async function openDm(friendId: string): Promise<string> {
  return String(await rpc<string>('chat_open_dm', { p_friend: friendId }));
}

export async function createGroup(name: string, memberIds: string[]): Promise<string> {
  return String(await rpc<string>('chat_create_group', { p_name: name, p_members: memberIds }));
}

export async function addToGroup(chatId: string, memberIds: string[]): Promise<void> {
  await rpc('chat_add_members', { p_chat: chatId, p_members: memberIds });
}

export async function leaveChat(chatId: string): Promise<void> {
  await rpc('chat_leave', { p_chat: chatId });
}

export async function openClubChat(clubId: string): Promise<string> {
  return String(await rpc<string>('chat_club', { p_club: clubId }));
}

export async function setChatMuted(chatId: string, muted: boolean): Promise<void> {
  await rpc('chat_set_muted', { p_chat: chatId, p_muted: muted });
}

// Pace "9:12 /mi" from seconds a mile.
export function paceText(paceS: number | null, unitMi = true): string {
  if (!paceS || !isFinite(paceS)) return '—';
  const s = unitMi ? paceS : paceS / 1.609344;
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function agoText(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
