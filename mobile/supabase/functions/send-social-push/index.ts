// Pushes for nudges, challenge reactions (0082_nudges_reactions.sql) and
// trash talk (0083_trash_talk.sql), called from inside send_nudge /
// toggle_reaction / post_trash_talk via pg_net (social_notify):
//   'nudge'       "Jordan nudged you 👋"
//   'reaction'    "Jordan reacted 🔥 to your progress in Week Race"
//   'trash_talk'  "Jordan in Week Race: Catch me if you can 🐾" — to
//                 everyone in to_users (the RPC already applied mutes and
//                 the 2-hour limit)
//   'bounty_posted'  "Jordan posted a bounty: first to 15,000 steps
//                 today gets 30 Bones 🎯" — to everyone in to_users
//                 (post_bounty, 0102_bounties.sql)
//   'bounty_claimed' "Jordan hit 15,000 steps and claimed your 30-Bone
//                 bounty" — to the poster (claim_bounty)
//   'journey_finished' "Jordan finished the Windy City 26.2 🏅" — to
//                 their friends (check_journey_finish, 0120_journeys.sql)
//   'yard_pawprint' "Jordan left a pawprint in Scout's yard 🐾" — to the
//                 yard's owner (leave_pawprint, 0150_yard_visits.sql)
//   'yard_treat'  "Jordan tossed Scout a treat 🦴" (toss_yard_treat)
//   'gift'        "Jordan sent Scout a Santa Hat 🎁" (gift_kennel_item,
//                 0157_shop_phase2.sql)
//   'club_post'   "Eastside Runners: annruns posted 5K a Day. Tap to
//                 join." — to the club's members in to_users (post_to_clubs,
//                 0185_clubs.sql, applied mutes)
//   'club_invite' "annruns invited you to Waffle House Crew. Tap to
//                 join." — to the friends picked (invite_to_club, 0187)
//   'club_closed' "annruns closed Waffle House Crew. Its challenges carry
//                 on." — to the members in to_users (delete_club, 0268,
//                 applied mutes)
//   'bones_given' "Hound sent you 250 Bones 🦴" — to the member an admin
//                 gave Bones (admin_give_bones, 0219). Not a social push,
//                 so it doesn't wait on their social-push switch.
//   'pack_fun'    a Pack Activities' own message (0192_pack_fun.sql): an
//                 invite, a scent trail opening, a flash challenge, "wait
//                 up!" — to the pack members in to_users, titled with the
//                 Pack Activities' name; {name} is the sender's name
//   'move'        Move together (0275): an invite, a join, everyone done.
//   'social_comment'  "Sam commented on your run: ..." (0433)
//   'chat'        a chat message (0433): to the chat's members in to_users
//   'fasting'     Fasting (0261_fasting.sql): a cheer, a pack fast invite,
//                 a join, a pack note, "everyone made it" — to to_users,
//                 titled Fasting; {name} is the sender's name (no sender
//                 for "everyone made it"). Opens the pack fast if there
//                 is one, else Fasting.
// The RPC has already checked who can do what, and that each recipient
// has these pushes on; a failure here never undoes the nudge, reaction
// or message — the calling side swallows it.
//
// Deploy with the Supabase CLI:
//   supabase functions deploy send-social-push

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EMOJI = ['🔥', '💪', '👏', '😮'];

type Kind =
  | 'nudge'
  | 'reaction'
  | 'trash_talk'
  | 'bounty_posted'
  | 'bounty_claimed'
  | 'journey_finished'
  | 'yard_pawprint'
  | 'yard_treat'
  | 'gift'
  | 'bones_given'
  | 'club_post'
  | 'club_invite'
  | 'club_closed'
  | 'pack_fun'
  | 'fasting'
  | 'move'
  | 'global_added'
  | 'social_comment'
  | 'chat'
  | 'game_call';

interface RequestBody {
  kind: Kind;
  from_user: string;
  // nudge / reaction
  to_user?: string;
  // trash_talk
  to_users?: string[];
  message?: string;
  challenge_id: string | null;
  emoji?: string;
  // bounty_posted / bounty_claimed
  target_steps?: number;
  bones?: number;
  // 0309: 'move' when the bounty is on Move points.
  counts?: 'steps' | 'move';
  // journey_finished
  course_name?: string;
  miles?: number;
  // yard_pawprint / yard_treat / gift: the owner's hound
  hound_name?: string;
  // gift: what was sent
  item_name?: string;
  // club_post
  club_id?: string;
  club_name?: string;
  challenge_name?: string;
  // pack_fun
  pack_id?: string;
  pack_name?: string;
  // social_comment (0433): the feed item commented on
  item?: string;
  // chat (0433)
  chat_id?: string;
  chat_name?: string | null;
  // game_call (0510): flag | crates | play, the call's id, and the caller's
  // name as the friend sees it (board_name)
  game?: string;
  call_id?: string;
  name?: string;
}

interface ProfileRow {
  name: string;
  initials: string;
  username: string | null;
  use_username: boolean;
  alert_social_push_enabled: boolean;
  equipped_frame_id: string | null;
  equipped_background_id: string | null;
  equipped_icon_id: string | null;
}

const PROFILE_COLUMNS =
  'name, initials, username, use_username, alert_social_push_enabled, equipped_frame_id, equipped_background_id, equipped_icon_id';

// Same rule as send-tag-notification's own copy — Edge Functions can't
// import from mobile/src.
function displayName(p: { name: string; username: string | null; use_username: boolean }): string {
  return p.use_username && p.username ? p.username : p.name;
}

// Pushes from one person to a friend that the default first friend only gets
// from real friends (0480's social_held_recipients).
const HELD_KINDS = new Set([
  'nudge', 'reaction', 'yard_pawprint', 'yard_treat', 'gift', 'trash_talk',
  'bounty_posted', 'journey_finished', 'club_invite', 'social_comment', 'game_call',
]);

Deno.serve(async (req) => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Only Postgres calls this — with the service role key.
  const authHeader = req.headers.get('Authorization') ?? '';
  if (authHeader !== `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const body = (await req.json()) as RequestBody;
  // The default first friend (0480): an automatic friend's pings, invites and
  // posts don't reach them until they've started something with that person
  // or marked them a real friend. Chats are gated as they're opened instead.
  if (body?.from_user && HELD_KINDS.has(body.kind)) {
    const ids = [body.to_user, ...(body.to_users ?? [])].filter((x): x is string => typeof x === 'string');
    if (ids.length > 0) {
      const { data: held, error } = await supabase.rpc('social_held_recipients', { p_from: body.from_user, p_to: ids });
      if (!error && Array.isArray(held) && held.length > 0) {
        const drop = new Set(held as string[]);
        if (body.to_user && drop.has(body.to_user)) {
          return new Response(JSON.stringify({ sent: false, reason: 'Held for the default friend' }));
        }
        if (body.to_users) body.to_users = body.to_users.filter((id) => !drop.has(id));
      }
    }
  }
  if (body?.kind === 'trash_talk') return trashTalk(supabase, body);
  if (body?.kind === 'bounty_posted') return bountyPosted(supabase, body);
  if (body?.kind === 'journey_finished') return journeyFinished(supabase, body);
  if (body?.kind === 'club_post') return clubPost(supabase, body);
  if (body?.kind === 'club_invite') return clubInvite(supabase, body);
  if (body?.kind === 'club_closed') return clubClosed(supabase, body);
  if (body?.kind === 'pack_fun') return packFun(supabase, body);
  if (body?.kind === 'social_comment') return socialComment(supabase, body);
  if (body?.kind === 'chat') return chat(supabase, body);
  if (body?.kind === 'game_call') return gameCall(supabase, body);
  if (body?.kind === 'fasting') return fasting(supabase, body);
  if (body?.kind === 'move') return move(supabase, body);
  if (body?.kind === 'global_added') return globalAdded(supabase, body);
  if (
    !body?.from_user ||
    !body?.to_user ||
    !['nudge', 'reaction', 'bounty_claimed', 'yard_pawprint', 'yard_treat', 'gift', 'bones_given'].includes(body.kind) ||
    (body.kind === 'reaction' && (!body.challenge_id || !EMOJI.includes(body.emoji ?? '')))
  ) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }

  const [{ data: recipient }, { data: sender }, { data: challenge }] = await Promise.all([
    supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', body.to_user).single<ProfileRow>(),
    supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', body.from_user).single<ProfileRow>(),
    body.challenge_id
      ? supabase.from('challenges').select('name').eq('id', body.challenge_id).single<{ name: string }>()
      : Promise.resolve({ data: null }),
  ]);

  if (!recipient || !sender) {
    return new Response(JSON.stringify({ sent: false, reason: 'Profile not found' }), { status: 404 });
  }
  if (!recipient.alert_social_push_enabled && body.kind !== 'bones_given') {
    return new Response(JSON.stringify({ sent: false, reason: 'Turned off by the recipient' }));
  }

  const { data: tokenRows } = await supabase
    .from('device_push_tokens')
    .select('expo_push_token')
    .eq('user_id', body.to_user);
  const tokens = (tokenRows ?? []).map((r) => r.expo_push_token);
  if (tokens.length === 0) {
    return new Response(JSON.stringify({ sent: false, reason: 'No registered device' }));
  }

  const name = displayName(sender);
  const challengeName = challenge?.name ?? null;
  const hound = body.hound_name || 'your hound';
  const messageBody =
    body.kind === 'bones_given'
      ? `Hound sent you ${(body.bones ?? 0).toLocaleString('en-US')} Bones 🦴 Spend them in Your look or the Kennel.`
      : body.kind === 'gift'
      ? `${name} sent ${hound} ${body.item_name ? `a ${body.item_name}` : 'a gift'} 🎁`
      : body.kind === 'yard_pawprint'
      ? `${name} left a pawprint in ${hound}'s yard 🐾`
      : body.kind === 'yard_treat'
      ? `${name} tossed ${hound} a treat 🦴`
      : body.kind === 'bounty_claimed'
      ? `${name} hit ${steps(body.target_steps)} ${unit(body)} and claimed your ${body.bones ?? ''}-Bone bounty 🎯`
      : body.kind === 'nudge'
      ? challengeName
        ? `${name} nudged you in ${challengeName} 👋 Time to get moving!`
        : `${name} nudged you 👋 Time to get moving!`
      : `${name} reacted ${body.emoji} to your progress${challengeName ? ` in ${challengeName}` : ''}.`;

  // Lets the app open the right screen when the push is tapped
  // (src/notifications/notificationTaps.ts): the challenge it came from,
  // or the sender's profile for a nudge from their friend page.
  const data = {
    type: body.kind,
    challengeId: body.challenge_id,
    fromUserId: body.from_user,
    fromName: name,
    fromInitials: sender.initials ?? '?',
    fromFrameId: sender.equipped_frame_id,
    fromBackgroundId: sender.equipped_background_id,
    fromIconId: sender.equipped_icon_id,
  };
  const messages = tokens.map((to) => ({ to, title: 'Hound', body: messageBody, sound: 'default', data }));
  await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages),
  }).catch(() => {
    // One failed send shouldn't surface as a 500 — same as the other jobs.
  });

  return new Response(JSON.stringify({ sent: true, recipients: tokens.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});

// One new trash-talk message, to everyone post_trash_talk picked.
async function trashTalk(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const toUsers = (body.to_users ?? []).filter((id) => typeof id === 'string');
  if (!body.from_user || !body.challenge_id || !body.message || toUsers.length === 0) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  const [{ data: sender }, { data: challenge }, { data: recipients }, { data: tokenRows }] = await Promise.all([
    supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', body.from_user).single<ProfileRow>(),
    supabase.from('challenges').select('name').eq('id', body.challenge_id).single<{ name: string }>(),
    supabase.from('profiles').select('id, alert_social_push_enabled').in('id', toUsers),
    supabase.from('device_push_tokens').select('user_id, expo_push_token').in('user_id', toUsers),
  ]);
  if (!sender) {
    return new Response(JSON.stringify({ sent: false, reason: 'Profile not found' }), { status: 404 });
  }
  // Re-checked here in case someone turned these off in the meantime.
  const allowed = new Set(
    ((recipients ?? []) as { id: string; alert_social_push_enabled: boolean }[])
      .filter((r) => r.alert_social_push_enabled)
      .map((r) => r.id),
  );
  const tokens = ((tokenRows ?? []) as { user_id: string; expo_push_token: string }[])
    .filter((t) => allowed.has(t.user_id))
    .map((t) => t.expo_push_token);
  if (tokens.length === 0) {
    return new Response(JSON.stringify({ sent: false, reason: 'No registered device' }));
  }

  const name = displayName(sender);
  const where = challenge?.name ? ` in ${challenge.name}` : '';
  const message = body.message.length > 120 ? `${body.message.slice(0, 117)}…` : body.message;
  const data = { type: 'trash_talk', challengeId: body.challenge_id, fromUserId: body.from_user, fromName: name };
  const messages = tokens.map((to) => ({ to, title: `${name}${where}`, body: message, sound: 'default', data }));
  // Expo takes up to 100 messages per request.
  for (let i = 0; i < messages.length; i += 100) {
    await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    }).catch(() => {
      // One failed send shouldn't surface as a 500 — same as the other jobs.
    });
  }
  return new Response(JSON.stringify({ sent: true, recipients: tokens.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
}

function steps(n: number | undefined): string {
  return (n ?? 0).toLocaleString('en-US');
}

// What a bounty counts (0309): steps, or Move points.
function unit(body: RequestBody): string {
  return body.counts === 'move' ? 'Move points' : 'steps';
}

// A new bounty, to the poster's friends post_bounty picked.
async function bountyPosted(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  if (!body.target_steps || !body.bones) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  return toFriends(
    supabase,
    body,
    (name) => `${name} posted a bounty: first to ${steps(body.target_steps)} ${unit(body)} today gets ${body.bones} Bones 🎯`,
  );
}

async function journeyFinished(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const course = (body.course_name ?? '').trim();
  if (!course) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  return toFriends(supabase, body, (name) => `${name} finished the ${course} 🏅`);
}

// A challenge posted to a club, to its members. Clubs show usernames.
async function clubPost(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const club = (body.club_name ?? '').trim();
  const challenge = (body.challenge_name ?? '').trim();
  if (!club || !challenge || !body.club_id) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  return toFriends(supabase, body, (name) => `${name} posted ${challenge}. Tap to join.`, {
    title: club,
    data: { type: 'club_post', clubId: body.club_id, challengeId: body.challenge_id },
    username: true,
  });
}

// Friends invited to a club. Opens the Clubs tab, where the invite is.
async function clubInvite(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const club = (body.club_name ?? '').trim();
  if (!club || !body.club_id) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  return toFriends(supabase, body, (name) => `${name} invited you to ${club}. Tap to join.`, {
    title: 'Club invite',
    data: { type: 'club_invite', clubId: body.club_id },
  });
}

// A club's owner deleted it (0268), to its members. Opens the Clubs tab.
async function clubClosed(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const club = (body.club_name ?? '').trim();
  if (!club || !body.club_id) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  return toFriends(supabase, body, (name) => `${name} closed ${club}. Its challenges carry on.`, {
    title: 'Club closed',
    data: { type: 'club_closed', clubId: body.club_id },
    username: true,
  });
}

// A comment on your recording or news (0433). Opens the Friends feed at it.
async function socialComment(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const message = (body.message ?? '').trim();
  if (!message || !body.item) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  return toFriends(supabase, body, (name) => message.replaceAll('{name}', name), {
    title: 'Together',
    data: { type: 'social_comment', item: body.item },
    username: true,
  });
}

// A chat message (0433). The RPC already left out anyone muted, blocked or
// with chat pushes off (their own switch, not the social one), and at most
// one a chat every 2 minutes. A group or club chat is titled with its name.
async function chat(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const text = (body.message ?? '').trim();
  const toUsers = (body.to_users ?? []).filter((id) => typeof id === 'string');
  if (!text || !body.chat_id || !body.from_user || toUsers.length === 0) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  const [{ data: sender }, { data: tokenRows }] = await Promise.all([
    supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', body.from_user).single<ProfileRow>(),
    supabase.from('device_push_tokens').select('user_id, expo_push_token').in('user_id', toUsers),
  ]);
  if (!sender) return new Response(JSON.stringify({ sent: false, reason: 'Profile not found' }), { status: 404 });
  const name = sender.username ?? displayName(sender);
  const title = body.chat_name ? body.chat_name : name;
  const line = body.chat_name ? `${name}: ${text}` : text;
  const data = { type: 'chat', chatId: body.chat_id };
  const messages = ((tokenRows ?? []) as { user_id: string; expo_push_token: string }[])
    .map((t) => ({ to: t.expo_push_token, title, body: line, sound: 'default', data }));
  for (let i = 0; i < messages.length; i += 100) {
    await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    }).catch(() => {});
  }
  return new Response(JSON.stringify({ sent: messages.length > 0, recipients: messages.length }));
}

// A friend calling you into Hound Legends (0510). hg_call already checked the
// friendship, both switches, the limits and the friend's clock; the switches
// are read again here in case one changed since. A tap opens the game
// (notificationTaps.ts, legends/openLegends.ts).
const GAME_CALL_LINES: Record<string, (name: string) => string> = {
  flag: (name) => `${name} wants to play capture the flag`,
  crates: (name) => `${name} wants to raid with you`,
  play: (name) => `${name} is in the valley. Come play`,
};

async function gameCall(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const line = GAME_CALL_LINES[body.game ?? ''];
  if (!line || !body.from_user || !body.to_user || !body.call_id) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  const [{ data: recipient }, { data: tokenRows }] = await Promise.all([
    supabase
      .from('profiles')
      .select('alert_social_push_enabled, alert_game_call_push_enabled')
      .eq('id', body.to_user)
      .single<{ alert_social_push_enabled: boolean; alert_game_call_push_enabled: boolean }>(),
    supabase.from('device_push_tokens').select('expo_push_token').eq('user_id', body.to_user),
  ]);
  if (!recipient?.alert_social_push_enabled || !recipient?.alert_game_call_push_enabled) {
    return new Response(JSON.stringify({ sent: false, reason: 'Turned off by the recipient' }));
  }
  const name = (body.name ?? '').trim() || 'A friend';
  const data = { type: 'game_call', callId: body.call_id, game: body.game, fromUserId: body.from_user };
  const messages = ((tokenRows ?? []) as { expo_push_token: string }[]).map((t) => ({
    to: t.expo_push_token,
    title: 'Hound Legends',
    body: line(name),
    sound: 'default',
    data,
  }));
  if (messages.length > 0) {
    await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages),
    }).catch(() => {});
  }
  return new Response(JSON.stringify({ sent: messages.length > 0, recipients: messages.length }));
}

// A Pack Activity message. Opens the Pack Activity.
async function packFun(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const message = (body.message ?? '').trim();
  if (!message || !body.pack_id) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  return toFriends(supabase, body, (name) => message.replaceAll('{name}', name), {
    title: (body.pack_name ?? '').trim() || 'Pack Activity',
    data: { type: 'pack_fun', packId: body.pack_id },
    username: true,
  });
}

// A Fasting message. The sender is optional (the pack's "everyone made
// it" has none).
async function fasting(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const text = (body.message ?? '').trim();
  const toUsers = (body.to_users ?? []).filter((id) => typeof id === 'string');
  if (!text || toUsers.length === 0) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  const data = { type: 'fasting', packId: body.pack_id ?? null };
  if (body.from_user) {
    return toFriends(supabase, body, (name) => text.replaceAll('{name}', name), { title: 'Fasting', data, username: true });
  }
  const [{ data: recipients }, { data: tokenRows }] = await Promise.all([
    supabase.from('profiles').select('id, alert_social_push_enabled').in('id', toUsers),
    supabase.from('device_push_tokens').select('user_id, expo_push_token').in('user_id', toUsers),
  ]);
  const allowed = new Set(
    ((recipients ?? []) as { id: string; alert_social_push_enabled: boolean }[])
      .filter((r) => r.alert_social_push_enabled)
      .map((r) => r.id),
  );
  const messages = ((tokenRows ?? []) as { user_id: string; expo_push_token: string }[])
    .filter((t) => allowed.has(t.user_id))
    .map((t) => ({ to: t.expo_push_token, title: 'Fasting', body: text, sound: 'default', data }));
  for (let i = 0; i < messages.length; i += 100) {
    await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    }).catch(() => {});
  }
  return new Response(JSON.stringify({ sent: messages.length > 0, recipients: messages.length }));
}

// Admin added power users to a Global challenge (0288). No sender; opens
// the challenge.
async function globalAdded(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const text = (body.message ?? '').trim();
  const toUsers = (body.to_users ?? []).filter((id) => typeof id === 'string');
  if (!text || toUsers.length === 0 || !body.challenge_id) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  const data = { type: 'global_added', challengeId: body.challenge_id };
  const [{ data: recipients }, { data: tokenRows }] = await Promise.all([
    supabase.from('profiles').select('id, alert_social_push_enabled').in('id', toUsers),
    supabase.from('device_push_tokens').select('user_id, expo_push_token').in('user_id', toUsers),
  ]);
  const allowed = new Set(
    ((recipients ?? []) as { id: string; alert_social_push_enabled: boolean }[])
      .filter((r) => r.alert_social_push_enabled)
      .map((r) => r.id),
  );
  const messages = ((tokenRows ?? []) as { user_id: string; expo_push_token: string }[])
    .filter((t) => allowed.has(t.user_id))
    .map((t) => ({ to: t.expo_push_token, title: 'You’re in', body: text, sound: 'default', data }));
  for (let i = 0; i < messages.length; i += 100) {
    await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    }).catch(() => {});
  }
  return new Response(JSON.stringify({ sent: messages.length > 0, recipients: messages.length }));
}

// Move together (0275): an invite, someone joining, or "you all
// finished" (no sender). Opens the pack's lobby.
async function move(supabase: SupabaseClient, body: RequestBody): Promise<Response> {
  const text = (body.message ?? '').trim();
  const toUsers = (body.to_users ?? []).filter((id) => typeof id === 'string');
  if (!text || toUsers.length === 0 || !body.pack_id) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  const data = { type: 'move', packId: body.pack_id };
  if (body.from_user) {
    return toFriends(supabase, body, (name) => text.replaceAll('{name}', name), { title: 'Move together', data, username: true });
  }
  const [{ data: recipients }, { data: tokenRows }] = await Promise.all([
    supabase.from('profiles').select('id, alert_social_push_enabled').in('id', toUsers),
    supabase.from('device_push_tokens').select('user_id, expo_push_token').in('user_id', toUsers),
  ]);
  const allowed = new Set(
    ((recipients ?? []) as { id: string; alert_social_push_enabled: boolean }[])
      .filter((r) => r.alert_social_push_enabled)
      .map((r) => r.id),
  );
  const messages = ((tokenRows ?? []) as { user_id: string; expo_push_token: string }[])
    .filter((t) => allowed.has(t.user_id))
    .map((t) => ({ to: t.expo_push_token, title: 'Move together', body: text, sound: 'default', data }));
  for (let i = 0; i < messages.length; i += 100) {
    await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    }).catch(() => {});
  }
  return new Response(JSON.stringify({ sent: messages.length > 0, recipients: messages.length }));
}

// One message to everyone in to_users who still has these pushes on.
async function toFriends(
  supabase: SupabaseClient,
  body: RequestBody,
  text: (senderName: string) => string,
  opts: { title?: string; data?: Record<string, unknown>; username?: boolean } = {},
): Promise<Response> {
  const toUsers = (body.to_users ?? []).filter((id) => typeof id === 'string');
  if (!body.from_user || toUsers.length === 0) {
    return new Response(JSON.stringify({ error: 'Missing or invalid fields' }), { status: 400 });
  }
  const [{ data: sender }, { data: recipients }, { data: tokenRows }] = await Promise.all([
    supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', body.from_user).single<ProfileRow>(),
    supabase.from('profiles').select('id, alert_social_push_enabled').in('id', toUsers),
    supabase.from('device_push_tokens').select('user_id, expo_push_token').in('user_id', toUsers),
  ]);
  if (!sender) {
    return new Response(JSON.stringify({ sent: false, reason: 'Profile not found' }), { status: 404 });
  }
  const allowed = new Set(
    ((recipients ?? []) as { id: string; alert_social_push_enabled: boolean }[])
      .filter((r) => r.alert_social_push_enabled)
      .map((r) => r.id),
  );
  const tokens = ((tokenRows ?? []) as { user_id: string; expo_push_token: string }[])
    .filter((t) => allowed.has(t.user_id))
    .map((t) => t.expo_push_token);
  if (tokens.length === 0) {
    return new Response(JSON.stringify({ sent: false, reason: 'No registered device' }));
  }

  const name = opts.username && sender.username ? sender.username : displayName(sender);
  const message = text(name);
  const data = opts.data ?? { type: body.kind, fromUserId: body.from_user, fromName: name };
  const messages = tokens.map((to) => ({ to, title: opts.title ?? 'Hound', body: message, sound: 'default', data }));
  for (let i = 0; i < messages.length; i += 100) {
    await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages.slice(i, i + 100)),
    }).catch(() => {
      // One failed send shouldn't surface as a 500 — same as the other jobs.
    });
  }
  return new Response(JSON.stringify({ sent: true, recipients: tokens.length }), {
    headers: { 'Content-Type': 'application/json' },
  });
}
