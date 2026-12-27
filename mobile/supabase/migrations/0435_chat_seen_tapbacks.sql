-- 0435: chats get Seen receipts, tapbacks like the leaderboard's, replies and
-- a softer delete (Steve, Dec 2026: "is there a mechanism to show 'read' when
-- someone reads a message (and maybe, how many read for a group message)";
-- "also mock up ability to tapback messages, similar to the leaderboard
-- tapbacks. Also, delete message"; Rd1-Rd7 on the design canvas, "Build it as
-- drawn").
--
--   Seen          each member's chat_members.last_read_at (0433) against your
--                 messages: chat_seen_json, read with the chat. Only people
--                 who send read receipts are counted or listed, and someone
--                 with them off sees no one's (profiles.read_receipts, null
--                 follows social_config.receipts_default).
--   Tapbacks      0433's chat_reactions; chat_reactors says who.
--   Reply         chat_messages.reply_to, quoted on the reply.
--   Delete        a deleted message stays as a line ("You deleted a
--                 message", "Message deleted", "Removed by an organizer"):
--                 chat_messages.deleted_by; Undo within a minute
--                 (chat_undelete_message).
--   Admin         admin_chat_extras_overview, admin_set_receipts_default.

alter table public.social_config add column if not exists receipts_default boolean not null default true;
alter table public.profiles add column if not exists read_receipts boolean;
alter table public.chat_messages add column if not exists deleted_by uuid references public.profiles (id) on delete set null;
alter table public.chat_messages add column if not exists reply_to uuid references public.chat_messages (id) on delete set null;

create or replace function public.social_receipts(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select read_receipts from public.profiles where id = p_user),
                  (select receipts_default from public.social_config), true);
$$;
revoke execute on function public.social_receipts(uuid) from public, anon, authenticated;

create or replace function public.my_read_receipts()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('on', public.social_receipts(auth.uid()),
    'mine', (select read_receipts from public.profiles where id = auth.uid()),
    'default', (select receipts_default from public.social_config));
$$;
revoke execute on function public.my_read_receipts() from public, anon;
grant execute on function public.my_read_receipts() to authenticated;

create or replace function public.set_read_receipts(p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  update public.profiles set read_receipts = p_on where id = auth.uid();
  return public.my_read_receipts();
end;
$$;
revoke execute on function public.set_read_receipts(boolean) from public, anon;
grant execute on function public.set_read_receipts(boolean) to authenticated;

-- Who in a chat could have read your messages, and when they last did. Only
-- people sending receipts; nothing at all while yours are off.
create or replace function public.chat_seen_json(p_chat uuid, p_me uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.chats;
begin
  if not public.social_receipts(p_me) then return jsonb_build_object('on', false); end if;
  select * into c from public.chats where id = p_chat;
  return (
    with others as (
      select m.user_id as u from public.chat_members m
       where c.kind <> 'club' and m.chat_id = p_chat and m.left_at is null and m.user_id <> p_me
      union
      select cm.user_id from public.club_members cm where c.kind = 'club' and cm.club_id = c.club_id and cm.user_id <> p_me
    ), shown as (
      select o.u, (select last_read_at from public.chat_members x where x.chat_id = p_chat and x.user_id = o.u) as read_at
      from others o
      where public.social_receipts(o.u) and not public.social_blocked(p_me, o.u) and not public.is_test_account(o.u)
    )
    select jsonb_build_object('on', true, 'total', (select count(*) from shown),
      'people', coalesce((select jsonb_agg(public.social_person(s.u) || jsonb_build_object('read_at', s.read_at)
                                           order by s.read_at desc nulls last)
                          from (select * from shown order by read_at desc nulls last limit 200) s), '[]'::jsonb)));
end;
$$;
revoke execute on function public.chat_seen_json(uuid, uuid) from public, anon, authenticated;

-- A message as the chat shows it (0433's), with its reply's quote, and a
-- deleted one as a line: no words, no share, no reactions.
create or replace function public.chat_message_json(p_me uuid, m public.chat_messages)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  extra jsonb := null;
  ch public.challenges;
  q public.chat_messages;
  quote jsonb := null;
begin
  if m.deleted_at is not null then
    return jsonb_build_object('id', m.id, 'kind', m.kind, 'body', null, 'ref', null, 'at', m.created_at,
      'user', public.social_person(m.user_id), 'mine', m.user_id = p_me, 'share', null,
      'reactions', '{}'::jsonb, 'my_reaction', null,
      'deleted', case when m.deleted_by is null or m.deleted_by = m.user_id then 'own' else 'removed' end,
      'deleted_by_me', m.deleted_by = p_me, 'reply', null);
  end if;
  if m.kind = 'recording' and m.ref is not null then
    if public.social_can_see(p_me, 'rec:' || m.ref) or m.user_id = p_me then
      extra := public.social_recording_json(p_me, m.ref::uuid);
    end if;
  elsif m.kind = 'game' and m.ref is not null then
    select * into ch from public.challenges where id = m.ref::uuid;
    if ch.id is not null then
      extra := jsonb_build_object('id', ch.id, 'name', ch.name, 'kind', ch.kind, 'ends_at', ch.ends_at,
        'players', (select count(*) from public.challenge_participants cp where cp.challenge_id = ch.id),
        'joined', exists (select 1 from public.challenge_participants cp where cp.challenge_id = ch.id and cp.user_id = p_me),
        'join_code', ch.join_code);
    end if;
  end if;
  if m.reply_to is not null then
    select * into q from public.chat_messages where id = m.reply_to;
    if q.id is not null then
      quote := jsonb_build_object('id', q.id, 'mine', q.user_id = p_me,
        'name', (select coalesce(nullif(split_part(trim(p.name), ' ', 1), ''), p.username, 'Hound friend') from public.profiles p where p.id = q.user_id),
        'text', case when q.deleted_at is null and not public.social_blocked(p_me, q.user_id) then left(public.chat_preview(q), 120) end,
        'deleted', q.deleted_at is not null);
    end if;
  end if;
  return jsonb_build_object('id', m.id, 'kind', m.kind, 'body', public.chat_decrypt(m.body_enc), 'ref', m.ref, 'at', m.created_at,
    'user', public.social_person(m.user_id), 'mine', m.user_id = p_me, 'share', extra,
    'reactions', coalesce((select jsonb_object_agg(r.emoji, r.n) from (
        select emoji, count(*) as n from public.chat_reactions where message_id = m.id group by emoji) r), '{}'::jsonb),
    'my_reaction', (select r.emoji from public.chat_reactions r where r.message_id = m.id and r.user_id = p_me),
    'deleted', null, 'reply', quote);
end;
$$;
revoke execute on function public.chat_message_json(uuid, public.chat_messages) from public, anon, authenticated;

-- 0433's, with deleted messages as lines (a day back) and who's seen what.
create or replace function public.chat_messages_list(p_chat uuid, p_before timestamptz default null, p_limit int default 40)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  n int := least(greatest(coalesce(p_limit, 40), 1), 100);
  c public.chats;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.chats where id = p_chat;
  if c.id is null or not public.chat_is_member(p_chat, me) then raise exception 'That chat isn''t yours.'; end if;
  if p_before is null then
    insert into public.chat_members (chat_id, user_id, last_read_at) values (p_chat, me, now())
      on conflict (chat_id, user_id) do update set last_read_at = now();
  end if;
  return public.chat_title(p_chat, me) || jsonb_build_object(
    'id', c.id, 'kind', c.kind,
    'muted', coalesce((select muted from public.chat_members where chat_id = p_chat and user_id = me), false),
    'blocked', c.kind = 'dm' and public.social_blocked(me, public.chat_other(c.id, me)),
    'can_moderate', c.kind = 'club' and exists (select 1 from public.club_members m where m.club_id = c.club_id and m.user_id = me and m.role in ('owner', 'organizer')),
    'seen', case when p_before is null then public.chat_seen_json(p_chat, me) end,
    'messages', coalesce((
      select jsonb_agg(public.chat_message_json(me, x) order by x.created_at)
      from (select * from public.chat_messages msg
            where msg.chat_id = p_chat and not public.social_blocked(me, msg.user_id)
              and (msg.deleted_at is null or msg.deleted_at > now() - interval '1 day')
              and (p_before is null or msg.created_at < p_before)
            order by msg.created_at desc limit n) x
    ), '[]'::jsonb));
end;
$$;
revoke execute on function public.chat_messages_list(uuid, timestamptz, int) from public, anon;
grant execute on function public.chat_messages_list(uuid, timestamptz, int) to authenticated;

-- 0433's, and a reply to a message in the same chat.
drop function if exists public.chat_send(uuid, text, text, text);
create or replace function public.chat_send(p_chat uuid, p_kind text, p_body text default null, p_ref text default null, p_reply uuid default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.chats;
  t text;
  kind text := coalesce(p_kind, 'text');
  msg public.chat_messages;
  title text;
  to_users uuid[];
  other uuid;
  reply uuid := null;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select chats_on from public.social_config) then raise exception 'Chats are off right now.'; end if;
  select * into c from public.chats where id = p_chat;
  if c.id is null or not public.chat_is_member(p_chat, me) then raise exception 'That chat isn''t yours.'; end if;
  if c.kind = 'dm' then
    other := public.chat_other(p_chat, me);
    if public.social_blocked(me, other) then raise exception 'You can''t message them.'; end if;
    if not public.social_are_friends(me, other) then raise exception 'You can message friends.'; end if;
  end if;
  if kind not in ('text', 'sticker', 'recording', 'game', 'nudge') then raise exception 'That can''t be sent.'; end if;
  if (select count(*) from public.chat_messages where user_id = me and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Slow down a little.';
  end if;
  if p_reply is not null then
    select id into reply from public.chat_messages where id = p_reply and chat_id = p_chat and deleted_at is null;
  end if;
  if kind = 'text' then
    if char_length(trim(coalesce(p_body, ''))) > 1000 then raise exception 'Keep it under 1,000 characters.'; end if;
    t := public.social_clean(p_body);
  elsif kind = 'nudge' then
    t := left(coalesce(nullif(trim(p_body), ''), 'Walk later?'), 60);
    t := public.social_clean(t);
  elsif kind = 'recording' then
    if p_ref is null or not exists (select 1 from public.move_sessions s join public.move_routes r on r.session_id = s.id
                                    where s.id = p_ref::uuid and s.user_id = me) then
      raise exception 'Share one of your own recordings.';
    end if;
  elsif kind = 'game' then
    if p_ref is null or not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_ref::uuid and cp.user_id = me) then
      raise exception 'Share a game you''re in.';
    end if;
    t := (select name from public.challenges where id = p_ref::uuid);
  elsif kind = 'sticker' then
    t := left(coalesce(p_body, '🐾'), 16);
  end if;
  insert into public.chat_messages (chat_id, user_id, kind, body_enc, ref, reply_to)
    values (p_chat, me, kind, public.chat_encrypt(t), p_ref, reply) returning * into msg;
  update public.chats set last_at = now() where id = p_chat;
  insert into public.chat_members (chat_id, user_id, last_read_at) values (p_chat, me, now())
    on conflict (chat_id, user_id) do update set last_read_at = now();

  -- A push to everyone else (not muted, not blocked, chat pushes on), at most
  -- one a chat every 2 minutes a person.
  to_users := array(
    select u from (
      select m.user_id as u from public.chat_members m where c.kind <> 'club' and m.chat_id = p_chat and m.left_at is null
      union
      select cm.user_id from public.club_members cm where c.kind = 'club' and cm.club_id = c.club_id
    ) x
    where u <> me and not public.social_blocked(me, u)
      and not coalesce((select muted from public.chat_members where chat_id = p_chat and user_id = u), false)
      and coalesce((select p.alert_chat_push_enabled from public.profiles p where p.id = u), true)
      and coalesce((select pushed_at from public.chat_members where chat_id = p_chat and user_id = u), 'epoch') < now() - interval '2 minutes'
      and not public.is_test_account(u));
  if cardinality(to_users) > 0 then
    insert into public.chat_members (chat_id, user_id, last_read_at, pushed_at)
      select p_chat, u, coalesce((select cl.joined_at from public.club_members cl where cl.club_id = c.club_id and cl.user_id = u), now()), now()
      from unnest(to_users) u
      on conflict (chat_id, user_id) do update set pushed_at = now();
    title := case c.kind when 'dm' then null else public.chat_title(p_chat, me) ->> 'name' end;
    perform public.social_notify(jsonb_build_object('kind', 'chat', 'from_user', me, 'to_users', to_jsonb(to_users),
      'chat_id', p_chat, 'chat_name', title,
      'message', case when (select push_preview from public.social_config) then left(public.chat_preview(msg), 140)
                      else 'New message' end));
  end if;
  return public.chat_message_json(me, msg);
end;
$$;
revoke execute on function public.chat_send(uuid, text, text, text, uuid) from public, anon;
grant execute on function public.chat_send(uuid, text, text, text, uuid) to authenticated;

-- Who reacted to a message, by emoji.
create or replace function public.chat_reactors(p_message uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  m public.chat_messages;
begin
  select * into m from public.chat_messages where id = p_message;
  if me is null or m.id is null or not public.chat_is_member(m.chat_id, me) then raise exception 'You can''t see that.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('emoji', x.emoji, 'people', x.people) order by x.n desc)
    from (
      select r.emoji, count(*) as n,
        jsonb_agg(public.social_person(r.user_id) || jsonb_build_object('me', r.user_id = me) order by r.created_at) as people
      from public.chat_reactions r
      where r.message_id = p_message and not public.social_blocked(me, r.user_id)
      group by r.emoji
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.chat_reactors(uuid) from public, anon;
grant execute on function public.chat_reactors(uuid) to authenticated;

-- 0433's, keeping who deleted it.
create or replace function public.chat_delete_message(p_message uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  m public.chat_messages;
  c public.chats;
begin
  select * into m from public.chat_messages where id = p_message and deleted_at is null;
  select * into c from public.chats where id = m.chat_id;
  if me is null or m.id is null then raise exception 'You can''t delete that.'; end if;
  if not (m.user_id = me
          or (c.kind = 'club' and exists (select 1 from public.club_members cm where cm.club_id = c.club_id and cm.user_id = me and cm.role in ('owner', 'organizer')))
          or coalesce((select is_admin from public.profiles where id = me), false)) then
    raise exception 'You can''t delete that.';
  end if;
  update public.chat_messages set deleted_at = now(), deleted_by = me where id = p_message;
end;
$$;
revoke execute on function public.chat_delete_message(uuid) from public, anon;
grant execute on function public.chat_delete_message(uuid) to authenticated;

-- Undo: whoever deleted it, within a minute.
create or replace function public.chat_undelete_message(p_message uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  m public.chat_messages;
begin
  select * into m from public.chat_messages where id = p_message;
  if me is null or m.id is null or m.deleted_at is null or m.deleted_by is distinct from me
     or m.deleted_at < now() - interval '1 minute' then
    raise exception 'It can''t come back now.';
  end if;
  update public.chat_messages set deleted_at = null, deleted_by = null where id = p_message returning * into m;
  return public.chat_message_json(me, m);
end;
$$;
revoke execute on function public.chat_undelete_message(uuid) from public, anon;
grant execute on function public.chat_undelete_message(uuid) to authenticated;

-- 0433's, keeping who removed it.
create or replace function public.admin_resolve_social_report(p_id uuid, p_remove boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  r public.social_reports;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into r from public.social_reports where id = p_id;
  if r.id is null then raise exception 'No such report.'; end if;
  if coalesce(p_remove, false) then
    if r.kind = 'comment' then update public.social_comments set deleted_at = now() where id = r.ref_id;
    else update public.chat_messages set deleted_at = now(), deleted_by = auth.uid() where id = r.ref_id; end if;
  end if;
  update public.social_reports set resolved_at = now(), removed = coalesce(p_remove, false)
    where kind = r.kind and ref_id = r.ref_id and resolved_at is null;
end;
$$;
revoke execute on function public.admin_resolve_social_report(uuid, boolean) from public, anon;
grant execute on function public.admin_resolve_social_report(uuid, boolean) to authenticated;

-- Admin: receipts on and off, and how Seen, tapbacks, replies and deletes
-- get used (taps through note_social: seen_open, seen_nudge, reactors_open,
-- double_tap, reply, undo).
create or replace function public.admin_chat_extras_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  tap jsonb;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select coalesce(jsonb_object_agg(place, n), '{}'::jsonb) into tap from (
    select t.place, sum(t.n) as n from public.social_taps t
    where t.day > current_date - 7 and t.place in ('seen_open', 'seen_nudge', 'reactors_open', 'double_tap', 'reply', 'undo')
    group by t.place) x;
  return jsonb_build_object(
    'receipts_default', (select receipts_default from public.social_config),
    'receipts_on', (select count(*) from public.profiles p where public.social_receipts(p.id) and not public.is_test_account(p.id)),
    'receipts_off', (select count(*) from public.profiles p where not public.social_receipts(p.id) and not public.is_test_account(p.id)),
    'turned_off', (select count(*) from public.profiles p where p.read_receipts is false and not public.is_test_account(p.id)),
    'taps_7d', tap,
    'reactions_7d', (select count(*) from public.chat_reactions r where r.created_at > now() - interval '7 days' and not public.is_test_account(r.user_id)),
    'replies_7d', (select count(*) from public.chat_messages m where m.reply_to is not null and m.created_at > now() - interval '7 days' and not public.is_test_account(m.user_id)),
    'deleted_own_7d', (select count(*) from public.chat_messages m where m.deleted_at > now() - interval '7 days' and m.deleted_by = m.user_id),
    'removed_7d', (select count(*) from public.chat_messages m where m.deleted_at > now() - interval '7 days' and m.deleted_by is distinct from m.user_id));
end;
$$;
revoke execute on function public.admin_chat_extras_overview() from public, anon;
grant execute on function public.admin_chat_extras_overview() to authenticated;

create or replace function public.admin_set_receipts_default(p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.social_config set receipts_default = coalesce(p_on, true), updated_at = now() where id;
  return public.admin_chat_extras_overview();
end;
$$;
revoke execute on function public.admin_set_receipts_default(boolean) from public, anon;
grant execute on function public.admin_set_receipts_default(boolean) to authenticated;
