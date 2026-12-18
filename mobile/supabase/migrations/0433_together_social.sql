-- 0433: Together, more social (Steve, Dec 2026: "we need a better way of
-- highlighting what's possible on the friends page ... I think we should also
-- be able to see friends workouts recorded in Hound. This page may need to be
-- redesigned to make it more social. Maybe even a different type of social /
-- chat functionality"; "Build all of it, including chats. Sharing recordings
-- can be a toggle per user, as well as a global setting I can modify"; Fr1-Fr5
-- on the design canvas).
--
--   social_config            Admin's switches: recordings shared by default,
--                            comments, chats, the privacy zone, a group's size.
--   profiles.share_recordings  each person's own switch (null: Admin's default).
--   social_feed              friends' walks, runs, hikes and rides recorded in
--                            Hound (the route without its first and last
--                            privacy_m metres), reps, wins, records, badges.
--   social_moving_today      who's moved today, who's recording now.
--   social_friends           every friend with today's total, for the list.
--   social_cheers / social_comments  a cheer and comments on any feed item.
--   chats, chat_members, chat_messages  one-on-one with a friend, a group of
--                            friends, a club's chat for its members; things
--                            to share (a recording, a game, a sticker, a nudge).
--   user_blocks, social_reports  block anyone; report a comment or message.
--   Chat messages are stored encrypted (Steve: "how can we secure/encrypt
--   chats to not be read from the database in clear text?"): AES-256 under a
--   key kept in Supabase Vault (chat_key, made here), so the table, a backup or
--   an export holds only ciphertext; only these functions decrypt, for the
--   chat's members. Push previews can be turned off (push_preview).
--   admin_social_overview    Admin → Overview → Fitness → Together.

create table if not exists public.social_config (
  id boolean primary key default true check (id),
  share_default boolean not null default true,
  comments_on boolean not null default true,
  chats_on boolean not null default true,
  privacy_m int not null default 322 check (privacy_m between 0 and 2000),
  max_group int not null default 20 check (max_group between 3 and 100),
  -- A chat push says what was written, or only who wrote.
  push_preview boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.social_config (id) values (true) on conflict do nothing;
alter table public.social_config enable row level security;
revoke all on public.social_config from anon, authenticated;

alter table public.profiles add column if not exists share_recordings boolean;
alter table public.profiles add column if not exists alert_chat_push_enabled boolean not null default true;

create table if not exists public.user_blocks (
  blocker uuid not null references public.profiles (id) on delete cascade,
  blocked uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated;

create table if not exists public.social_cheers (
  item text not null check (char_length(item) <= 120),
  user_id uuid not null references public.profiles (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item, user_id)
);
create index if not exists social_cheers_owner on public.social_cheers (owner_id, created_at desc);
alter table public.social_cheers enable row level security;
revoke all on public.social_cheers from anon, authenticated;

create table if not exists public.social_comments (
  id uuid primary key default gen_random_uuid(),
  item text not null check (char_length(item) <= 120),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists social_comments_item on public.social_comments (item, created_at);
create index if not exists social_comments_user on public.social_comments (user_id, created_at desc);
alter table public.social_comments enable row level security;
revoke all on public.social_comments from anon, authenticated;

create table if not exists public.social_reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('comment', 'message')),
  ref_id uuid not null,
  reporter uuid not null references public.profiles (id) on delete cascade,
  reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  removed boolean not null default false,
  unique (kind, ref_id, reporter)
);
alter table public.social_reports enable row level security;
revoke all on public.social_reports from anon, authenticated;

-- Where people tap (the feed opened, the list, a recording, chats): Admin's.
create table if not exists public.social_taps (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default current_date,
  place text not null check (char_length(place) <= 40),
  n int not null default 1,
  primary key (user_id, day, place)
);
alter table public.social_taps enable row level security;
revoke all on public.social_taps from anon, authenticated;

-- ── Helpers ──

create or replace function public.social_are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.friendships f
                 where f.status = 'accepted'
                   and ((f.requester_id = a and f.recipient_id = b) or (f.requester_id = b and f.recipient_id = a)));
$$;
revoke execute on function public.social_are_friends(uuid, uuid) from public, anon, authenticated;

create or replace function public.social_blocked(a uuid, b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.user_blocks u where (u.blocker = a and u.blocked = b) or (u.blocker = b and u.blocked = a));
$$;
revoke execute on function public.social_blocked(uuid, uuid) from public, anon, authenticated;

-- Whether this person's recordings show to their friends.
create or replace function public.social_shares(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select p.share_recordings from public.profiles p where p.id = p_user),
                  (select c.share_default from public.social_config c), true);
$$;
revoke execute on function public.social_shares(uuid) from public, anon, authenticated;

-- A route without its first and last p_m metres, so where someone starts and
-- finishes (often home) never shows. Points are [[lat, lng], ...].
create or replace function public.social_trim_route(p_points jsonb, p_m int)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  n int := coalesce(jsonb_array_length(p_points), 0);
  a int := 0;
  b int;
  lat0 float8; lng0 float8;
  lat float8; lng float8;
  k float8;
  d float8;
begin
  if n < 2 or p_m <= 0 then return coalesce(p_points, '[]'::jsonb); end if;
  b := n - 1;
  lat0 := (p_points -> 0 ->> 0)::float8; lng0 := (p_points -> 0 ->> 1)::float8;
  k := cos(radians(lat0));
  while a < n loop
    lat := (p_points -> a ->> 0)::float8; lng := (p_points -> a ->> 1)::float8;
    d := 111320 * sqrt((lat - lat0) ^ 2 + ((lng - lng0) * k) ^ 2);
    exit when d >= p_m;
    a := a + 1;
  end loop;
  lat0 := (p_points -> (n - 1) ->> 0)::float8; lng0 := (p_points -> (n - 1) ->> 1)::float8;
  while b >= 0 loop
    lat := (p_points -> b ->> 0)::float8; lng := (p_points -> b ->> 1)::float8;
    d := 111320 * sqrt((lat - lat0) ^ 2 + ((lng - lng0) * k) ^ 2);
    exit when d >= p_m;
    b := b - 1;
  end loop;
  if b - a < 1 then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(e order by i), '[]'::jsonb)
          from jsonb_array_elements(p_points) with ordinality t(e, i) where i - 1 between a and b);
end;
$$;
revoke execute on function public.social_trim_route(jsonb, int) from public, anon, authenticated;

create or replace function public.social_person(p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(nullif(trim(p.name), ''), p.username, 'Hound friend'),
    'username', p.username, 'initials', p.initials, 'icon_id', p.equipped_icon_id,
    'frame_id', p.equipped_frame_id, 'background_id', p.equipped_background_id)
  from public.profiles p where p.id = p_user;
$$;
revoke execute on function public.social_person(uuid) from public, anon, authenticated;

-- Who an item belongs to: 'rec:<session>' and 'reps:<session>' (Hound's own
-- sessions), and the older feed's ids ('r:', 'a:<user>:<badge>', 'p:').
create or replace function public.social_item_owner(p_item text)
returns uuid
language plpgsql
stable
security definer set search_path = public
as $$
declare
  k text := split_part(p_item, ':', 1);
  v text := substr(p_item, char_length(k) + 2);
  o uuid;
begin
  if k in ('rec', 'reps') then
    select s.user_id into o from public.move_sessions s where s.id = v::uuid;
  elsif k = 'r' then
    select e.user_id into o from public.activity_events e where e.id::text = v;
  elsif k = 'a' then
    o := split_part(v, ':', 1)::uuid;
  elsif k = 'p' then
    select e.user_id into o from public.personal_record_events e where e.id::text = v;
  end if;
  return o;
exception when others then
  return null;
end;
$$;
revoke execute on function public.social_item_owner(text) from public, anon, authenticated;

-- Whether p_me can see p_item (and so cheer and comment on it).
create or replace function public.social_can_see(p_me uuid, p_item text)
returns boolean
language plpgsql
stable
security definer set search_path = public
as $$
declare
  o uuid := public.social_item_owner(p_item);
begin
  if o is null then return false; end if;
  if o = p_me then return true; end if;
  if public.social_blocked(p_me, o) or not public.social_are_friends(p_me, o) then return false; end if;
  if split_part(p_item, ':', 1) in ('rec', 'reps') and not public.social_shares(o) then return false; end if;
  return true;
end;
$$;
revoke execute on function public.social_can_see(uuid, text) from public, anon, authenticated;

-- Cheers and comments on an item, as the feed shows them.
create or replace function public.social_item_meta(p_me uuid, p_item text)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'cheers', (select count(*) from public.social_cheers c where c.item = p_item),
    'cheered', exists (select 1 from public.social_cheers c where c.item = p_item and c.user_id = p_me),
    'cheerers', coalesce((select jsonb_agg(x.n order by x.mine desc, x.at desc) from (
        select coalesce(nullif(split_part(trim(p.name), ' ', 1), ''), p.username) as n, c.user_id = p_me as mine, c.created_at as at
        from public.social_cheers c join public.profiles p on p.id = c.user_id
        where c.item = p_item and not public.social_blocked(p_me, c.user_id)
        order by c.user_id = p_me desc, c.created_at desc limit 3) x), '[]'::jsonb),
    'comments', (select count(*) from public.social_comments m where m.item = p_item and m.deleted_at is null
                  and not public.social_blocked(p_me, m.user_id)));
$$;
revoke execute on function public.social_item_meta(uuid, text) from public, anon, authenticated;

-- ── Settings ──

create or replace function public.social_state()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.social_config;
  p public.profiles;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.social_config;
  select * into p from public.profiles where id = me;
  return jsonb_build_object(
    'share_recordings', public.social_shares(me), 'share_mine', p.share_recordings, 'share_default', c.share_default,
    'comments_on', c.comments_on, 'chats_on', c.chats_on, 'privacy_m', c.privacy_m, 'max_group', c.max_group,
    'chat_push', p.alert_chat_push_enabled,
    'unread_chats', public.chat_unread_count_for(me));
end;
$$;

create or replace function public.set_share_recordings(p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  update public.profiles set share_recordings = p_on where id = auth.uid();
  return public.social_state();
end;
$$;
revoke execute on function public.set_share_recordings(boolean) from public, anon;
grant execute on function public.set_share_recordings(boolean) to authenticated;

create or replace function public.set_chat_push(p_on boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  update public.profiles set alert_chat_push_enabled = coalesce(p_on, true) where id = auth.uid();
end;
$$;
revoke execute on function public.set_chat_push(boolean) from public, anon;
grant execute on function public.set_chat_push(boolean) to authenticated;

create or replace function public.note_social(p_place text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_place is null or char_length(p_place) > 40 then return; end if;
  insert into public.social_taps (user_id, place) values (auth.uid(), p_place)
    on conflict (user_id, day, place) do update set n = social_taps.n + 1;
end;
$$;
revoke execute on function public.note_social(text) from public, anon;
grant execute on function public.note_social(text) to authenticated;

-- ── The feed ──

create or replace function public.social_recording_json(p_me uuid, p_session uuid, p_full boolean default false)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'item', 'rec:' || s.id, 'kind', 'recording', 'activity', r.kind, 'session_id', s.id,
    'at', coalesce(s.finished_at, s.started_at), 'started_at', s.started_at,
    'minutes', s.minutes, 'distance_mi', r.distance_mi, 'climb_ft', r.climb_ft, 'steps', r.steps, 'pts', s.pts,
    'pace_s', case when r.distance_mi > 0.05 and s.minutes > 0 then round(s.minutes * 60 / r.distance_mi) end,
    'health_saved', r.health_saved,
    'points', case when s.user_id = p_me then r.points
                   else public.social_trim_route(r.points, (select c.privacy_m from public.social_config c)) end,
    'trimmed', s.user_id <> p_me and (select c.privacy_m from public.social_config c) > 0,
    'user', public.social_person(s.user_id), 'mine', s.user_id = p_me)
    || public.social_item_meta(p_me, 'rec:' || s.id)
  from public.move_sessions s join public.move_routes r on r.session_id = s.id
  where s.id = p_session;
$$;
revoke execute on function public.social_recording_json(uuid, uuid, boolean) from public, anon, authenticated;

create or replace function public.social_feed(p_before timestamptz default null, p_limit int default 20)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  n int := least(greatest(coalesce(p_limit, 20), 1), 40);
  since timestamptz := now() - interval '14 days';
  cut timestamptz := coalesce(p_before, now() + interval '1 minute');
begin
  if me is null then raise exception 'Sign in first.'; end if;
  return coalesce((
    with fr as (
      select case when f.requester_id = me then f.recipient_id else f.requester_id end as fid
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = me or f.recipient_id = me)
    ),
    who as (
      select fid as uid from fr
      where not public.social_blocked(me, fid)
    ),
    sharers as (
      select uid from who where public.social_shares(uid)
      union select me
    ),
    recs as (
      select 'rec:' || s.id as item, coalesce(s.finished_at, s.started_at) as at, s.id as sid, 'rec' as t
      from public.move_sessions s join public.move_routes r on r.session_id = s.id
      where s.user_id in (select uid from sharers) and s.finished_at is not null and not s.cancelled
        and s.finished_at > since and s.finished_at < cut and r.distance_mi >= 0.1
    ),
    reps as (
      select 'reps:' || s.id as item, s.finished_at as at, s.id as sid, 'reps' as t
      from public.move_sessions s
      where s.user_id in (select uid from sharers) and s.ref = 'reps' and s.finished_at is not null and not s.cancelled
        and s.finished_at > since and s.finished_at < cut
        and exists (select 1 from public.move_sets m where m.session_id = s.id)
    ),
    evs as (
      select 'r:' || ae.id as item, ae.created_at as at, ae.user_id as uid,
        case when ae.kind = 'steps_result' then 'won_steps' when ae.kind = 'tictacgo_result' then 'won_tictacgo'
             when ae.kind = 'hunt_result' and ae.score_points = 40 then 'won_chase_hunter'
             when ae.kind = 'hunt_result' then 'won_chase_escape' when ae.kind = 'bingo_result' then 'bingo_blackout'
             else 'streak_survived' end as ek, null::text as detail
      from public.activity_events ae
      where ae.user_id in (select uid from who) and ae.created_at > since and ae.created_at < cut
        and ((ae.kind = 'steps_result' and ae.score_points = 50) or (ae.kind = 'tictacgo_result' and ae.score_points = 35)
          or (ae.kind = 'hunt_result' and ae.score_points in (40, 30)) or (ae.kind = 'bingo_result' and ae.score_points = 40)
          or (ae.kind = 'streak_result' and ae.score_points = 40))
      union all
      select 'a:' || ua.user_id || ':' || ua.achievement_id, ua.earned_at, ua.user_id, 'achievement', a.name
      from public.user_achievements ua join public.achievements a on a.id = ua.achievement_id
      where ua.user_id in (select uid from who) and ua.earned_at > since and ua.earned_at < cut
      union all
      select 'p:' || pre.id, pre.created_at, pre.user_id, 'personal_record', pre.kind || ':' || pre.value::text
      from public.personal_record_events pre
      where pre.user_id in (select uid from who) and pre.created_at > since and pre.created_at < cut
    ),
    allx as (
      select item, at, sid, t, null::uuid as uid, null::text as ek, null::text as detail from recs
      union all select item, at, sid, t, null, null, null from reps
      union all select item, at, null, 'ev', uid, ek, detail from evs
    ),
    page as (select * from allx order by at desc limit n)
    select jsonb_agg(
      case when p.t = 'rec' then public.social_recording_json(me, p.sid)
           when p.t = 'reps' then (
             select jsonb_build_object('item', p.item, 'kind', 'reps', 'at', p.at, 'session_id', s.id,
               'minutes', s.minutes, 'pts', s.pts, 'user', public.social_person(s.user_id), 'mine', s.user_id = me,
               'reps', (select sum(m.reps) from public.move_sets m where m.session_id = s.id),
               'exercise', (select m.exercise from public.move_sets m where m.session_id = s.id
                            group by m.exercise order by sum(m.reps) desc limit 1),
               'exercises', (select count(distinct m.exercise) from public.move_sets m where m.session_id = s.id))
               || public.social_item_meta(me, p.item)
             from public.move_sessions s where s.id = p.sid)
           else jsonb_build_object('item', p.item, 'kind', p.ek, 'detail', p.detail, 'at', p.at,
                  'user', public.social_person(p.uid), 'mine', false) || public.social_item_meta(me, p.item)
      end order by p.at desc)
    from page p
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.social_feed(timestamptz, int) from public, anon;
grant execute on function public.social_feed(timestamptz, int) to authenticated;

-- One recording, opened (a friend's, when they share; or your own).
create or replace function public.social_recording(p_session uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not public.social_can_see(me, 'rec:' || p_session) then raise exception 'That recording isn''t shared with you.'; end if;
  return public.social_recording_json(me, p_session, true);
end;
$$;
revoke execute on function public.social_recording(uuid) from public, anon;
grant execute on function public.social_recording(uuid) to authenticated;

-- A friend's today: their own day's steps + Move points, and recording now.
create or replace function public.social_friend_rows(p_me uuid)
returns table (uid uuid, total bigint, recording text, since timestamptz, friended_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  with fr as (
    select case when f.requester_id = p_me then f.recipient_id else f.requester_id end as fid, f.created_at
    from public.friendships f
    where f.status = 'accepted' and (f.requester_id = p_me or f.recipient_id = p_me)
  )
  select fr.fid,
    coalesce((select t.total from public.move_board_totals t
              where t.user_id = fr.fid and t.day = public.board_local_now(fr.fid)::date), 0),
    case when public.social_shares(fr.fid) then (
      select s.kind from public.move_sessions s
      where s.user_id = fr.fid and s.kind in ('walk', 'run', 'hike', 'ride') and s.finished_at is null and not s.cancelled
        and s.started_at > now() - interval '8 hours'
      order by s.started_at desc limit 1) end,
    case when public.social_shares(fr.fid) then (
      select s.started_at from public.move_sessions s
      where s.user_id = fr.fid and s.kind in ('walk', 'run', 'hike', 'ride') and s.finished_at is null and not s.cancelled
        and s.started_at > now() - interval '8 hours'
      order by s.started_at desc limit 1) end,
    fr.created_at
  from fr
  where not public.social_blocked(p_me, fr.fid);
$$;
revoke execute on function public.social_friend_rows(uuid) from public, anon, authenticated;

create or replace function public.social_moving_today()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  return (
    with r as (select * from public.social_friend_rows(me))
    select jsonb_build_object(
      'friends', (select count(*) from r),
      'moved', (select count(*) from r where total > 0 or recording is not null),
      'people', coalesce((select jsonb_agg(public.social_person(x.uid) || jsonb_build_object('total', x.total, 'recording', x.recording, 'since', x.since)
                                  order by (x.recording is not null) desc, x.total desc)
                          from (select * from r where total > 0 or recording is not null
                                order by (recording is not null) desc, total desc limit 20) x), '[]'::jsonb)));
end;
$$;
revoke execute on function public.social_moving_today() from public, anon;
grant execute on function public.social_moving_today() to authenticated;

-- Every friend, for the full list: today's total, recording now, games
-- together (running challenges you're both in), when you became friends.
create or replace function public.social_friends()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  return coalesce((
    with r as (select * from public.social_friend_rows(me)),
    mine as (
      select cp.challenge_id from public.challenge_participants cp join public.challenges c on c.id = cp.challenge_id
      where cp.user_id = me and c.ends_at > now() and c.starts_at < now()
    )
    select jsonb_agg(public.social_person(r.uid) || jsonb_build_object(
        'total', r.total, 'recording', r.recording, 'since', r.since, 'friended_at', r.friended_at,
        'games', (select count(*) from public.challenge_participants cp where cp.user_id = r.uid and cp.challenge_id in (select challenge_id from mine)))
      order by (r.recording is not null) desc, r.total desc)
    from r
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.social_friends() from public, anon;
grant execute on function public.social_friends() to authenticated;

-- ── Cheers and comments ──

create or replace function public.social_cheer(p_item text, p_on boolean default true)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  o uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not public.social_can_see(me, p_item) then raise exception 'You can''t cheer that.'; end if;
  o := public.social_item_owner(p_item);
  if coalesce(p_on, true) then
    if o = me then raise exception 'Cheer your friends, not yourself.'; end if;
    insert into public.social_cheers (item, user_id, owner_id) values (p_item, me, o) on conflict do nothing;
    if found then
      -- Kudos as before (Friend stats count them): once a day a friend.
      begin
        insert into public.kudos (giver_id, receiver_id) values (me, o);
      exception when others then null;
      end;
    end if;
  else
    delete from public.social_cheers where item = p_item and user_id = me;
  end if;
  return public.social_item_meta(me, p_item);
end;
$$;
revoke execute on function public.social_cheer(text, boolean) from public, anon;
grant execute on function public.social_cheer(text, boolean) to authenticated;

create or replace function public.social_comments_list(p_item text)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  o uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not public.social_can_see(me, p_item) then raise exception 'That isn''t shared with you.'; end if;
  o := public.social_item_owner(p_item);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body, 'at', m.created_at,
             'user', public.social_person(m.user_id), 'mine', m.user_id = me,
             'can_delete', m.user_id = me or o = me) order by m.created_at)
    from public.social_comments m
    where m.item = p_item and m.deleted_at is null and not public.social_blocked(me, m.user_id)
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.social_comments_list(text) from public, anon;
grant execute on function public.social_comments_list(text) to authenticated;

-- What a person writes: no slurs; swear words masked when the trash talk
-- filter is on; trimmed.
create or replace function public.social_clean(p_text text)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  t text := trim(coalesce(p_text, ''));
begin
  if t = '' then raise exception 'Write something first.'; end if;
  if public.trash_talk_has_slur(t) then raise exception 'That word isn''t allowed on Hound.'; end if;
  if coalesce((select c.filter_profanity from public.trash_talk_config c), true) then
    t := public.trash_talk_mask(t);
  end if;
  return t;
end;
$$;
revoke execute on function public.social_clean(text) from public, anon, authenticated;

create or replace function public.social_comment_add(p_item text, p_body text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  o uuid;
  t text;
  kind text := split_part(p_item, ':', 1);
  what text;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select comments_on from public.social_config) then raise exception 'Comments are off right now.'; end if;
  if not public.social_can_see(me, p_item) then raise exception 'You can''t comment on that.'; end if;
  if char_length(trim(coalesce(p_body, ''))) > 500 then raise exception 'Keep it under 500 characters.'; end if;
  if (select count(*) from public.social_comments where user_id = me and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'Slow down a little: try again in a few minutes.';
  end if;
  t := public.social_clean(p_body);
  o := public.social_item_owner(p_item);
  insert into public.social_comments (item, owner_id, user_id, body) values (p_item, o, me, t);
  if o <> me and public.social_push_reachable(o) then
    what := case kind when 'rec' then 'your ' || coalesce((select r.kind from public.move_routes r where r.session_id = substr(p_item, 5)::uuid), 'walk')
                      when 'reps' then 'your reps' else 'your news' end;
    perform public.social_notify(jsonb_build_object('kind', 'social_comment', 'from_user', me, 'to_users', jsonb_build_array(o),
      'item', p_item, 'message', '{name} commented on ' || what || ': ' || left(t, 120)));
  end if;
  return public.social_comments_list(p_item);
end;
$$;
revoke execute on function public.social_comment_add(text, text) from public, anon;
grant execute on function public.social_comment_add(text, text) to authenticated;

create or replace function public.social_comment_delete(p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  update public.social_comments set deleted_at = now()
    where id = p_id and deleted_at is null
      and (user_id = me or owner_id = me or coalesce((select is_admin from public.profiles where id = me), false));
  if not found then raise exception 'You can''t delete that.'; end if;
end;
$$;
revoke execute on function public.social_comment_delete(uuid) from public, anon;
grant execute on function public.social_comment_delete(uuid) to authenticated;

create or replace function public.social_block(p_user uuid, p_on boolean default true)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if p_user is null or p_user = me then raise exception 'Pick someone else.'; end if;
  if coalesce(p_on, true) then
    insert into public.user_blocks (blocker, blocked) values (me, p_user) on conflict do nothing;
  else
    delete from public.user_blocks where blocker = me and blocked = p_user;
  end if;
end;
$$;
revoke execute on function public.social_block(uuid, boolean) from public, anon;
grant execute on function public.social_block(uuid, boolean) to authenticated;

create or replace function public.my_blocks()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(public.social_person(u.blocked) order by u.created_at desc), '[]'::jsonb)
  from public.user_blocks u where u.blocker = auth.uid();
$$;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

-- ── Chats ──

create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('dm', 'group', 'club')),
  club_id uuid references public.clubs (id) on delete cascade,
  name text check (char_length(name) <= 60),
  dm_key text unique,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create unique index if not exists chats_club on public.chats (club_id) where kind = 'club';
alter table public.chats enable row level security;
revoke all on public.chats from anon, authenticated;

-- Who's in a one-on-one or a group (a club chat's are the club's members:
-- a row here only keeps when they last read it and whether it's muted).
create table if not exists public.chat_members (
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  muted boolean not null default false,
  left_at timestamptz,
  pushed_at timestamptz,
  primary key (chat_id, user_id)
);
create index if not exists chat_members_user on public.chat_members (user_id);
alter table public.chat_members enable row level security;
revoke all on public.chat_members from anon, authenticated;

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'sticker', 'recording', 'game', 'nudge')),
  -- Never written: what was said is in body_enc.
  body text check (body is null),
  body_enc bytea,
  ref text check (char_length(ref) <= 80),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists chat_messages_chat on public.chat_messages (chat_id, created_at desc);
create index if not exists chat_messages_user on public.chat_messages (user_id, created_at desc);
alter table public.chat_messages enable row level security;
revoke all on public.chat_messages from anon, authenticated;

create table if not exists public.chat_reactions (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('👏', '🔥', '🐾', '😂', '❤️', '💪')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
alter table public.chat_reactions enable row level security;
revoke all on public.chat_reactions from anon, authenticated;

-- The chat key: 32 random bytes in Supabase Vault, made once. Vault keeps it
-- encrypted with a root key that lives outside the database.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'chat_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'chat_key', 'Hound chat messages (0433)');
  end if;
end;
$$;

create or replace function public.chat_key()
returns text
language sql
stable
security definer set search_path = public
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'chat_key';
$$;
revoke execute on function public.chat_key() from public, anon, authenticated;

create or replace function public.chat_encrypt(p_text text)
returns bytea
language sql
stable
security definer set search_path = public
as $$
  select case when p_text is null then null
              else extensions.pgp_sym_encrypt(p_text, public.chat_key(), 'cipher-algo=aes256, s2k-mode=1') end;
$$;
revoke execute on function public.chat_encrypt(text) from public, anon, authenticated;

create or replace function public.chat_decrypt(p_data bytea)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case when p_data is null then null else extensions.pgp_sym_decrypt(p_data, public.chat_key()) end;
$$;
revoke execute on function public.chat_decrypt(bytea) from public, anon, authenticated;

-- Whether p_user is in the chat (a club chat: a member of the club).
create or replace function public.chat_is_member(p_chat uuid, p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select case c.kind
    when 'club' then exists (select 1 from public.club_members m where m.club_id = c.club_id and m.user_id = p_user)
    else exists (select 1 from public.chat_members m where m.chat_id = c.id and m.user_id = p_user and m.left_at is null) end
  from public.chats c where c.id = p_chat;
$$;
revoke execute on function public.chat_is_member(uuid, uuid) from public, anon, authenticated;

-- The other person in a one-on-one.
create or replace function public.chat_other(p_chat uuid, p_me uuid)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select m.user_id from public.chat_members m where m.chat_id = p_chat and m.user_id <> p_me limit 1;
$$;
revoke execute on function public.chat_other(uuid, uuid) from public, anon, authenticated;

create or replace function public.chat_unread_count_for(p_me uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(x.n), 0)::int from (
    select (select count(*) from public.chat_messages msg
            where msg.chat_id = c.id and msg.user_id <> p_me and msg.deleted_at is null
              and msg.created_at > coalesce(cm.last_read_at, cl.joined_at, now())
              and not public.social_blocked(p_me, msg.user_id)) as n
    from public.chats c
    left join public.chat_members cm on cm.chat_id = c.id and cm.user_id = p_me
    left join public.club_members cl on c.kind = 'club' and cl.club_id = c.club_id and cl.user_id = p_me
    where ((c.kind <> 'club' and cm.user_id is not null and cm.left_at is null)
           or (c.kind = 'club' and cl.user_id is not null and cm.user_id is not null))
      and not coalesce(cm.muted, false)
      and c.last_at > now() - interval '60 days'
  ) x;
$$;
revoke execute on function public.chat_unread_count_for(uuid) from public, anon, authenticated;

revoke execute on function public.social_state() from public, anon;
grant execute on function public.social_state() to authenticated;

create or replace function public.chat_unread_count()
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when auth.uid() is null then 0 else public.chat_unread_count_for(auth.uid()) end;
$$;
revoke execute on function public.chat_unread_count() from public, anon;
grant execute on function public.chat_unread_count() to authenticated;

create or replace function public.chat_open_dm(p_friend uuid)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  k text;
  cid uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select chats_on from public.social_config) then raise exception 'Chats are off right now.'; end if;
  if p_friend is null or p_friend = me then raise exception 'Pick a friend.'; end if;
  if public.social_blocked(me, p_friend) then raise exception 'You can''t message them.'; end if;
  k := least(me::text, p_friend::text) || ':' || greatest(me::text, p_friend::text);
  select id into cid from public.chats where dm_key = k;
  if cid is null then
    if not public.social_are_friends(me, p_friend) then raise exception 'You can message friends.'; end if;
    insert into public.chats (kind, dm_key, created_by) values ('dm', k, me) returning id into cid;
    insert into public.chat_members (chat_id, user_id) values (cid, me), (cid, p_friend);
  else
    update public.chat_members set left_at = null where chat_id = cid and user_id = me;
  end if;
  return cid;
end;
$$;
revoke execute on function public.chat_open_dm(uuid) from public, anon;
grant execute on function public.chat_open_dm(uuid) to authenticated;

create or replace function public.chat_create_group(p_name text, p_members uuid[])
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cid uuid;
  u uuid;
  maxg int := (select max_group from public.social_config);
  ppl uuid[] := array(select distinct x from unnest(coalesce(p_members, '{}'::uuid[])) x where x is not null and x <> me);
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select chats_on from public.social_config) then raise exception 'Chats are off right now.'; end if;
  if cardinality(ppl) < 1 then raise exception 'Add at least one friend.'; end if;
  if cardinality(ppl) + 1 > maxg then raise exception 'A group can have % people.', maxg; end if;
  foreach u in array ppl loop
    if not public.social_are_friends(me, u) or public.social_blocked(me, u) then
      raise exception 'Only your friends can be added.';
    end if;
  end loop;
  insert into public.chats (kind, name, created_by)
    values ('group', nullif(left(trim(coalesce(p_name, '')), 60), ''), me) returning id into cid;
  insert into public.chat_members (chat_id, user_id) select cid, x from unnest(ppl || me) x;
  return cid;
end;
$$;
revoke execute on function public.chat_create_group(text, uuid[]) from public, anon;
grant execute on function public.chat_create_group(text, uuid[]) to authenticated;

create or replace function public.chat_add_members(p_chat uuid, p_members uuid[])
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.chats;
  u uuid;
  maxg int := (select max_group from public.social_config);
begin
  select * into c from public.chats where id = p_chat;
  if me is null or c.id is null or c.kind <> 'group' or not public.chat_is_member(p_chat, me) then
    raise exception 'You can''t add people to that chat.';
  end if;
  foreach u in array coalesce(p_members, '{}'::uuid[]) loop
    if not public.social_are_friends(me, u) or public.social_blocked(me, u) then
      raise exception 'Only your friends can be added.';
    end if;
    insert into public.chat_members (chat_id, user_id) values (p_chat, u)
      on conflict (chat_id, user_id) do update set left_at = null, joined_at = now();
  end loop;
  if (select count(*) from public.chat_members where chat_id = p_chat and left_at is null) > maxg then
    raise exception 'A group can have % people.', maxg;
  end if;
end;
$$;
revoke execute on function public.chat_add_members(uuid, uuid[]) from public, anon;
grant execute on function public.chat_add_members(uuid, uuid[]) to authenticated;

create or replace function public.chat_leave(p_chat uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  update public.chat_members set left_at = now() where chat_id = p_chat and user_id = auth.uid();
end;
$$;
revoke execute on function public.chat_leave(uuid) from public, anon;
grant execute on function public.chat_leave(uuid) to authenticated;

-- A club's chat, made the first time a member opens it.
create or replace function public.chat_club(p_club uuid)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cid uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select chats_on from public.social_config) then raise exception 'Chats are off right now.'; end if;
  if not exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = me) then
    raise exception 'Join the club to chat.';
  end if;
  select id into cid from public.chats where kind = 'club' and club_id = p_club;
  if cid is null then
    insert into public.chats (kind, club_id, created_by) values ('club', p_club, me)
      on conflict do nothing returning id into cid;
    if cid is null then select id into cid from public.chats where kind = 'club' and club_id = p_club; end if;
  end if;
  insert into public.chat_members (chat_id, user_id) values (cid, me) on conflict do nothing;
  return cid;
end;
$$;
revoke execute on function public.chat_club(uuid) from public, anon;
grant execute on function public.chat_club(uuid) to authenticated;

create or replace function public.chat_title(p_chat uuid, p_me uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select case c.kind
    when 'dm' then jsonb_build_object('name', public.social_person(public.chat_other(c.id, p_me)) ->> 'name',
                                      'people', jsonb_build_array(public.social_person(public.chat_other(c.id, p_me))))
    when 'club' then (select jsonb_build_object('name', cl.name, 'club_id', cl.id, 'sport', cl.sport, 'color', cl.color, 'games', cl.games,
                              'count', (select count(*) from public.club_members m where m.club_id = cl.id))
                      from public.clubs cl where cl.id = c.club_id)
    else jsonb_build_object(
      'name', coalesce(c.name, (select string_agg(coalesce(nullif(split_part(trim(p.name), ' ', 1), ''), p.username), ', ' order by m.joined_at)
                                from public.chat_members m join public.profiles p on p.id = m.user_id
                                where m.chat_id = c.id and m.user_id <> p_me and m.left_at is null)),
      'people', coalesce((select jsonb_agg(public.social_person(m.user_id) order by m.joined_at)
                          from (select * from public.chat_members m where m.chat_id = c.id and m.user_id <> p_me and m.left_at is null
                                order by m.joined_at limit 4) m), '[]'::jsonb),
      'count', (select count(*) from public.chat_members m where m.chat_id = c.id and m.left_at is null)) end
  from public.chats c where c.id = p_chat;
$$;
revoke execute on function public.chat_title(uuid, uuid) from public, anon, authenticated;

create or replace function public.chat_preview(m public.chat_messages)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case m.kind when 'text' then public.chat_decrypt(m.body_enc) when 'sticker' then '🐾 a sticker'
                     when 'nudge' then '👋 ' || coalesce(public.chat_decrypt(m.body_enc), 'a nudge')
                     when 'recording' then '🏃 shared a recording'
                     when 'game' then '🎮 ' || coalesce(public.chat_decrypt(m.body_enc), 'a game') end;
$$;
revoke execute on function public.chat_preview(public.chat_messages) from public, anon, authenticated;

create or replace function public.chat_list()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  return coalesce((
    with mine as (
      select c.*, cm.last_read_at, cm.muted, cl.joined_at as club_joined
      from public.chats c
      left join public.chat_members cm on cm.chat_id = c.id and cm.user_id = me
      left join public.club_members cl on c.kind = 'club' and cl.club_id = c.club_id and cl.user_id = me
      where (c.kind <> 'club' and cm.user_id is not null and cm.left_at is null)
         or (c.kind = 'club' and cl.user_id is not null)
    )
    select jsonb_agg(x.j order by x.last_at desc)
    from (
      select m.last_at, public.chat_title(m.id, me) || jsonb_build_object(
        'id', m.id, 'kind', m.kind, 'last_at', m.last_at, 'muted', coalesce(m.muted, false),
        'blocked', m.kind = 'dm' and public.social_blocked(me, public.chat_other(m.id, me)),
        'last', (select jsonb_build_object('text', public.chat_preview(msg), 'by', coalesce(nullif(split_part(trim(p.name), ' ', 1), ''), p.username), 'mine', msg.user_id = me, 'at', msg.created_at)
                 from public.chat_messages msg join public.profiles p on p.id = msg.user_id
                 where msg.chat_id = m.id and msg.deleted_at is null and not public.social_blocked(me, msg.user_id)
                 order by msg.created_at desc limit 1),
        'unread', (select count(*) from public.chat_messages msg
                   where msg.chat_id = m.id and msg.user_id <> me and msg.deleted_at is null
                     and msg.created_at > coalesce(m.last_read_at, m.club_joined, now())
                     and not public.social_blocked(me, msg.user_id))) as j
      from mine m
      where m.kind <> 'club' or exists (select 1 from public.chat_messages msg where msg.chat_id = m.id and msg.deleted_at is null)
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.chat_list() from public, anon;
grant execute on function public.chat_list() to authenticated;

-- A message as the chat shows it: a shared recording with its route, a game
-- with Join.
create or replace function public.chat_message_json(p_me uuid, m public.chat_messages)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  extra jsonb := null;
  ch public.challenges;
begin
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
  return jsonb_build_object('id', m.id, 'kind', m.kind, 'body', public.chat_decrypt(m.body_enc), 'ref', m.ref, 'at', m.created_at,
    'user', public.social_person(m.user_id), 'mine', m.user_id = p_me, 'share', extra,
    'reactions', coalesce((select jsonb_object_agg(r.emoji, r.n) from (
        select emoji, count(*) as n from public.chat_reactions where message_id = m.id group by emoji) r), '{}'::jsonb),
    'my_reaction', (select r.emoji from public.chat_reactions r where r.message_id = m.id and r.user_id = p_me));
end;
$$;
revoke execute on function public.chat_message_json(uuid, public.chat_messages) from public, anon, authenticated;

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
    'messages', coalesce((
      select jsonb_agg(public.chat_message_json(me, x) order by x.created_at)
      from (select * from public.chat_messages msg
            where msg.chat_id = p_chat and msg.deleted_at is null and not public.social_blocked(me, msg.user_id)
              and (p_before is null or msg.created_at < p_before)
            order by msg.created_at desc limit n) x
    ), '[]'::jsonb));
end;
$$;
revoke execute on function public.chat_messages_list(uuid, timestamptz, int) from public, anon;
grant execute on function public.chat_messages_list(uuid, timestamptz, int) to authenticated;

create or replace function public.chat_send(p_chat uuid, p_kind text, p_body text default null, p_ref text default null)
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
  insert into public.chat_messages (chat_id, user_id, kind, body_enc, ref) values (p_chat, me, kind, public.chat_encrypt(t), p_ref) returning * into msg;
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
revoke execute on function public.chat_send(uuid, text, text, text) from public, anon;
grant execute on function public.chat_send(uuid, text, text, text) to authenticated;

create or replace function public.chat_react(p_message uuid, p_emoji text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  m public.chat_messages;
begin
  select * into m from public.chat_messages where id = p_message and deleted_at is null;
  if me is null or m.id is null or not public.chat_is_member(m.chat_id, me) then raise exception 'You can''t react to that.'; end if;
  if p_emoji is null or exists (select 1 from public.chat_reactions where message_id = p_message and user_id = me and emoji = p_emoji) then
    delete from public.chat_reactions where message_id = p_message and user_id = me;
  else
    insert into public.chat_reactions (message_id, user_id, emoji) values (p_message, me, p_emoji)
      on conflict (message_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
  return public.chat_message_json(me, m);
end;
$$;
revoke execute on function public.chat_react(uuid, text) from public, anon;
grant execute on function public.chat_react(uuid, text) to authenticated;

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
  update public.chat_messages set deleted_at = now() where id = p_message;
end;
$$;
revoke execute on function public.chat_delete_message(uuid) from public, anon;
grant execute on function public.chat_delete_message(uuid) to authenticated;

create or replace function public.chat_set_muted(p_chat uuid, p_muted boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or not public.chat_is_member(p_chat, auth.uid()) then raise exception 'That chat isn''t yours.'; end if;
  insert into public.chat_members (chat_id, user_id, muted) values (p_chat, auth.uid(), coalesce(p_muted, false))
    on conflict (chat_id, user_id) do update set muted = coalesce(p_muted, false);
end;
$$;
revoke execute on function public.chat_set_muted(uuid, boolean) from public, anon;
grant execute on function public.chat_set_muted(uuid, boolean) to authenticated;

-- ── Reports ──

create or replace function public.social_report(p_kind text, p_id uuid, p_reason text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if p_kind = 'comment' then
    if not exists (select 1 from public.social_comments m where m.id = p_id and public.social_can_see(me, m.item)) then
      raise exception 'You can''t report that.';
    end if;
  elsif p_kind = 'message' then
    if not exists (select 1 from public.chat_messages m where m.id = p_id and public.chat_is_member(m.chat_id, me)) then
      raise exception 'You can''t report that.';
    end if;
  else
    raise exception 'You can''t report that.';
  end if;
  insert into public.social_reports (kind, ref_id, reporter, reason) values (p_kind, p_id, me, left(nullif(trim(p_reason), ''), 300))
    on conflict (kind, ref_id, reporter) do nothing;
end;
$$;
revoke execute on function public.social_report(text, uuid, text) from public, anon;
grant execute on function public.social_report(text, uuid, text) to authenticated;

-- ── Admin ──

create or replace function public.admin_social_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.social_config;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.social_config;
  return jsonb_build_object(
    'config', to_jsonb(c) - 'id',
    'sharing', jsonb_build_object(
      'turned_on', (select count(*) from public.profiles p where p.share_recordings is true and not public.is_test_account(p.id)),
      'turned_off', (select count(*) from public.profiles p where p.share_recordings is false and not public.is_test_account(p.id)),
      'recordings_7d', (select count(*) from public.move_sessions s join public.move_routes r on r.session_id = s.id
                        where s.finished_at > now() - interval '7 days' and not s.cancelled and public.social_shares(s.user_id)
                          and not public.is_test_account(s.user_id))),
    'feed', jsonb_build_object(
      'openers_7d', (select count(distinct t.user_id) from public.social_taps t where t.place = 'feed' and t.day > current_date - 7),
      'opens_7d', (select coalesce(sum(t.n), 0) from public.social_taps t where t.place = 'feed' and t.day > current_date - 7),
      'recording_opens_7d', (select coalesce(sum(t.n), 0) from public.social_taps t where t.place = 'recording' and t.day > current_date - 7),
      'list_opens_7d', (select coalesce(sum(t.n), 0) from public.social_taps t where t.place = 'friends_list' and t.day > current_date - 7),
      'invite_taps_7d', (select coalesce(sum(t.n), 0) from public.social_taps t where t.place like 'invite%' and t.day > current_date - 7)),
    'cheers', jsonb_build_object(
      'n_7d', (select count(*) from public.social_cheers x where x.created_at > now() - interval '7 days' and not public.is_test_account(x.user_id)),
      'people_7d', (select count(distinct x.user_id) from public.social_cheers x where x.created_at > now() - interval '7 days' and not public.is_test_account(x.user_id))),
    'comments', jsonb_build_object(
      'n_7d', (select count(*) from public.social_comments x where x.created_at > now() - interval '7 days' and not public.is_test_account(x.user_id)),
      'people_7d', (select count(distinct x.user_id) from public.social_comments x where x.created_at > now() - interval '7 days' and not public.is_test_account(x.user_id))),
    'chats', jsonb_build_object(
      'dm', (select count(*) from public.chats where kind = 'dm'),
      'group', (select count(*) from public.chats where kind = 'group'),
      'club', (select count(*) from public.chats where kind = 'club'),
      'messages_7d', (select count(*) from public.chat_messages m where m.created_at > now() - interval '7 days' and not public.is_test_account(m.user_id)),
      'senders_7d', (select count(distinct m.user_id) from public.chat_messages m where m.created_at > now() - interval '7 days' and not public.is_test_account(m.user_id)),
      'by_kind_7d', coalesce((select jsonb_object_agg(k, n) from (
          select m.kind as k, count(*) as n from public.chat_messages m where m.created_at > now() - interval '7 days' group by m.kind) x), '{}'::jsonb),
      'push_off', (select count(*) from public.profiles p where not p.alert_chat_push_enabled and not public.is_test_account(p.id))),
    'safety', jsonb_build_object(
      'reports_open', (select count(*) from public.social_reports r where r.resolved_at is null),
      'reports_30d', (select count(*) from public.social_reports r where r.created_at > now() - interval '30 days'),
      'blocks', (select count(*) from public.user_blocks)),
    'reports', coalesce((select jsonb_agg(x.j order by x.at desc) from (
        select r.created_at as at, jsonb_build_object('id', r.id, 'kind', r.kind, 'ref_id', r.ref_id, 'reason', r.reason, 'at', r.created_at,
          'reporter', public.social_person(r.reporter),
          'text', case r.kind when 'comment' then (select body from public.social_comments where id = r.ref_id)
                              else (select public.chat_preview(m) from public.chat_messages m where m.id = r.ref_id) end,
          'author', public.social_person(case r.kind when 'comment' then (select user_id from public.social_comments where id = r.ref_id)
                                                     else (select user_id from public.chat_messages where id = r.ref_id) end)) as j
        from public.social_reports r where r.resolved_at is null order by r.created_at desc limit 30) x), '[]'::jsonb));
end;
$$;
revoke execute on function public.admin_social_overview() from public, anon;
grant execute on function public.admin_social_overview() to authenticated;

create or replace function public.admin_set_social_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.social_config set
    share_default = coalesce((p ->> 'share_default')::boolean, share_default),
    comments_on = coalesce((p ->> 'comments_on')::boolean, comments_on),
    chats_on = coalesce((p ->> 'chats_on')::boolean, chats_on),
    privacy_m = coalesce((p ->> 'privacy_m')::int, privacy_m),
    max_group = coalesce((p ->> 'max_group')::int, max_group),
    push_preview = coalesce((p ->> 'push_preview')::boolean, push_preview),
    updated_at = now()
  where id;
  return public.admin_social_overview();
end;
$$;
revoke execute on function public.admin_set_social_config(jsonb) from public, anon;
grant execute on function public.admin_set_social_config(jsonb) to authenticated;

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
    else update public.chat_messages set deleted_at = now() where id = r.ref_id; end if;
  end if;
  update public.social_reports set resolved_at = now(), removed = coalesce(p_remove, false)
    where kind = r.kind and ref_id = r.ref_id and resolved_at is null;
end;
$$;
revoke execute on function public.admin_resolve_social_report(uuid, boolean) from public, anon;
grant execute on function public.admin_resolve_social_report(uuid, boolean) to authenticated;

-- To undo: drop the functions above, then
-- drop table public.chat_reactions, public.chat_messages, public.chat_members, public.chats,
--   public.social_taps, public.social_reports, public.social_comments, public.social_cheers,
--   public.user_blocks, public.social_config;
-- alter table public.profiles drop column share_recordings, drop column alert_chat_push_enabled;
