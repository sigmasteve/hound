-- Rivalries (Steve, Dec 2026: "a process that when a user is somehow
-- pre-registered (think of inviting a team), then when they log in with email
-- pre-registered, it short-circuits the onboarding wizard ... colleges against
-- each other, clubs vs clubs (UGA club vs UAB club), school vs school, church
-- vs school, company vs company"; "Build rivalries with team codes, average
-- per member scoring"; the Roster1-6 and Code1-4 rows of
-- claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
-- A rivalry is 2 to 8 sides over 3 to 60 days. A side's score is its
-- members' average Move points (steps + Move points, move_board_totals), so
-- a 40-person company can take on a 12-person church. Each side has:
--   * a team code (6 letters and numbers, rivalry_join_code): one code a side,
--     so a code only ever puts you on that side;
--   * a captain's list of emails (rivalry_add_invites): an email that's
--     already on Hound is put on the side at once; any other waits as an
--     invite with its own token, sent by the rivalry-invite Edge Function.
--     The invite's link signs them in (the function makes the account on the
--     first tap), and an account made with that email, however it signs in,
--     is put on the side as it's made (rivalry_on_profile);
--   * optionally a club behind it: joining the side joins the club.
-- Captains: whoever made it (every side) and the backing club's owner and
-- organizers. Who can make one: an admin, or the owner / an organizer of
-- every club used as a side (a side with no club needs an admin).
-- Teammates see each other's names on their side; a captain sees the emails
-- they invited and who joined, never anyone's steps.

create table if not exists public.rivalry_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  -- How long an invite's link can sign someone in, and how often.
  link_days int not null default 30 check (link_days between 1 and 120),
  link_uses int not null default 10 check (link_uses between 1 and 50),
  updated_at timestamptz not null default now()
);
alter table public.rivalry_config enable row level security;
insert into public.rivalry_config (id) values (true) on conflict (id) do nothing;

create table if not exists public.rivalries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  starts_on date not null,
  days int not null check (days between 3 and 60),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
alter table public.rivalries enable row level security;

create table if not exists public.rivalry_sides (
  id uuid primary key default gen_random_uuid(),
  rivalry_id uuid not null references public.rivalries (id) on delete cascade,
  ord int not null default 0,
  name text not null check (char_length(name) between 2 and 30),
  color text not null default 'blue' check (color in ('red', 'green', 'blue', 'orange', 'purple', 'teal', 'gold', 'navy')),
  club_id uuid references public.clubs (id) on delete set null,
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  code_on boolean not null default true
);
alter table public.rivalry_sides enable row level security;
create index if not exists rivalry_sides_rivalry on public.rivalry_sides (rivalry_id);

create table if not exists public.rivalry_captains (
  side_id uuid not null references public.rivalry_sides (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (side_id, user_id)
);
alter table public.rivalry_captains enable row level security;

create table if not exists public.rivalry_members (
  rivalry_id uuid not null references public.rivalries (id) on delete cascade,
  side_id uuid not null references public.rivalry_sides (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  via text not null check (via in ('invite', 'code', 'club', 'link')),
  joined_at timestamptz not null default now(),
  primary key (rivalry_id, user_id)
);
alter table public.rivalry_members enable row level security;
create index if not exists rivalry_members_side on public.rivalry_members (side_id);
create index if not exists rivalry_members_user on public.rivalry_members (user_id);

create table if not exists public.rivalry_invites (
  id bigserial primary key,
  rivalry_id uuid not null references public.rivalries (id) on delete cascade,
  side_id uuid not null references public.rivalry_sides (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name text check (name is null or char_length(name) <= 60),
  token text not null unique,
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  sends int not null default 0,
  opened_at timestamptz,
  link_uses int not null default 0,
  -- Who it ended up as: the account with this email, or one a captain
  -- matched it to (someone who came in with the code).
  user_id uuid references public.profiles (id) on delete set null,
  joined_at timestamptz,
  unique (rivalry_id, email)
);
alter table public.rivalry_invites enable row level security;
create index if not exists rivalry_invites_email on public.rivalry_invites (email) where user_id is null;

-- What the fast lane and the phone count (opened from the email, the
-- wizard's fast lane, the code entered before signing in).
create table if not exists public.rivalry_events (
  id bigserial primary key,
  rivalry_id uuid references public.rivalries (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  what text not null check (what in ('page', 'fast_lane', 'fast_done', 'code_early', 'nudge', 'link_signin', 'leave')),
  at timestamptz not null default now()
);
alter table public.rivalry_events enable row level security;

-- ── Helpers ──────────────────────────────────────────────────────────

create or replace function public.rivalry_new_code()
returns text
language plpgsql
volatile
security definer set search_path = public
as $$
declare
  abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
begin
  loop
    c := '';
    for i in 1..6 loop
      c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1);
    end loop;
    exit when not exists (select 1 from public.rivalry_sides s where s.code = c);
  end loop;
  return c;
end;
$$;
revoke execute on function public.rivalry_new_code() from public, anon, authenticated;

create or replace function public.rivalry_norm_code(p_code text)
returns text
language sql
immutable
set search_path = public
as $$ select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); $$;
revoke execute on function public.rivalry_norm_code(text) from public, anon, authenticated;

create or replace function public.rivalry_is_captain(p_side uuid, p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.rivalry_captains c where c.side_id = p_side and c.user_id = p_user)
      or coalesce((select is_admin from public.profiles where id = p_user), false);
$$;
revoke execute on function public.rivalry_is_captain(uuid, uuid) from public, anon, authenticated;

-- The day it ends on (inclusive), and whether it's upcoming, on or over.
create or replace function public.rivalry_phase(p_rivalry uuid, p_today date)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case
    when r.cancelled_at is not null then 'cancelled'
    when p_today < r.starts_on then 'upcoming'
    when p_today > r.starts_on + r.days - 1 then 'over'
    else 'on' end
  from public.rivalries r where r.id = p_rivalry;
$$;
revoke execute on function public.rivalry_phase(uuid, date) from public, anon, authenticated;

-- Put someone on a side (and in its club). One side a rivalry; a second side
-- is refused. Returns the side they're on.
create or replace function public.rivalry_add_member(p_side uuid, p_user uuid, p_via text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  s public.rivalry_sides;
  cur uuid;
begin
  select * into s from public.rivalry_sides where id = p_side;
  if s.id is null then raise exception 'That side isn''t there.'; end if;
  select side_id into cur from public.rivalry_members where rivalry_id = s.rivalry_id and user_id = p_user;
  if cur is not null then
    if cur <> p_side then
      raise exception 'You''re already on %.', (select name from public.rivalry_sides where id = cur);
    end if;
    return cur;
  end if;
  insert into public.rivalry_members (rivalry_id, side_id, user_id, via) values (s.rivalry_id, p_side, p_user, p_via)
    on conflict (rivalry_id, user_id) do nothing;
  if s.club_id is not null then
    insert into public.club_members (club_id, user_id, role) values (s.club_id, p_user, 'member')
      on conflict (club_id, user_id) do nothing;
  end if;
  return p_side;
end;
$$;
revoke execute on function public.rivalry_add_member(uuid, uuid, text) from public, anon, authenticated;

-- Each side's average Move points a member: today (the viewer's day) and over
-- the rivalry so far. Members with nothing yet count as 0.
create or replace function public.rivalry_scores(p_rivalry uuid, p_today date)
returns table (side_id uuid, members int, today_avg numeric, total_avg numeric, moved_today int)
language sql
stable
security definer set search_path = public
as $$
  with r as (select * from public.rivalries where id = p_rivalry),
  per as (
    select m.side_id, m.user_id,
      coalesce((select t.total from public.move_board_totals t where t.user_id = m.user_id and t.day = p_today), 0) as today,
      coalesce((select sum(t.total) from public.move_board_totals t, r
                where t.user_id = m.user_id and t.day between r.starts_on and least(r.starts_on + r.days - 1, p_today)), 0) as total
    from public.rivalry_members m where m.rivalry_id = p_rivalry
  )
  select s.id, count(p.user_id)::int,
    case when count(p.user_id) = 0 then 0 else round(sum(p.today) / count(p.user_id)) end,
    case when count(p.user_id) = 0 then 0 else round(sum(p.total) / count(p.user_id)) end,
    count(p.user_id) filter (where p.today > 0)::int
  from public.rivalry_sides s left join per p on p.side_id = s.id
  where s.rivalry_id = p_rivalry
  group by s.id;
$$;
revoke execute on function public.rivalry_scores(uuid, date) from public, anon, authenticated;

-- ── Making one ──────────────────────────────────────────────────────

-- p_sides: [{ name, color, club_id? }]. An admin, or the owner / an organizer
-- of every club used as a side.
create or replace function public.rivalry_create(p_name text, p_starts_on date, p_days int, p_sides jsonb)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  admin boolean;
  rid uuid;
  e jsonb;
  sid uuid;
  club uuid;
  i int := 0;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select enabled from public.rivalry_config) then raise exception 'Rivalries are off right now.'; end if;
  admin := coalesce((select is_admin from public.profiles where id = me), false);
  if jsonb_typeof(p_sides) <> 'array' or jsonb_array_length(p_sides) not between 2 and 8 then
    raise exception 'A rivalry has 2 to 8 sides.';
  end if;
  if p_starts_on is null or p_starts_on < current_date - 1 or p_starts_on > current_date + 90 then
    raise exception 'Pick a start in the next 90 days.';
  end if;
  for e in select * from jsonb_array_elements(p_sides) loop
    club := nullif(e ->> 'club_id', '')::uuid;
    if club is null and not admin then raise exception 'Each side needs a club you organize.'; end if;
    if club is not null and not admin and not exists (
      select 1 from public.club_members m where m.club_id = club and m.user_id = me and m.role in ('owner', 'organizer')) then
      raise exception 'You can only use clubs you organize.';
    end if;
  end loop;

  insert into public.rivalries (name, starts_on, days, created_by)
    values (trim(p_name), p_starts_on, p_days, me) returning id into rid;
  for e in select * from jsonb_array_elements(p_sides) loop
    club := nullif(e ->> 'club_id', '')::uuid;
    insert into public.rivalry_sides (rivalry_id, ord, name, color, club_id, code)
      values (rid, i, trim(e ->> 'name'), coalesce(nullif(e ->> 'color', ''), 'blue'), club, public.rivalry_new_code())
      returning id into sid;
    insert into public.rivalry_captains (side_id, user_id) values (sid, me) on conflict do nothing;
    if club is not null then
      insert into public.rivalry_captains (side_id, user_id)
        select sid, m.user_id from public.club_members m where m.club_id = club and m.role in ('owner', 'organizer')
        on conflict do nothing;
    end if;
    i := i + 1;
  end loop;
  return rid;
end;
$$;
revoke execute on function public.rivalry_create(text, date, int, jsonb) from public, anon;
grant execute on function public.rivalry_create(text, date, int, jsonb) to authenticated;

-- ── Invites ─────────────────────────────────────────────────────────

-- A captain's list: [{ email, name? }]. Someone already on Hound is put on the
-- side now; anyone else waits as an invite. An email already invited to this
-- rivalry (any side) is left as it is.
create or replace function public.rivalry_add_invites(p_side uuid, p_people jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  s public.rivalry_sides;
  e jsonb;
  em text;
  nm text;
  uid uuid;
  added int := 0;
  joined int := 0;
  skipped int := 0;
  bad int := 0;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into s from public.rivalry_sides where id = p_side;
  if s.id is null or not public.rivalry_is_captain(p_side, me) then raise exception 'Only the side''s captain can do that.'; end if;
  if jsonb_typeof(p_people) <> 'array' then raise exception 'No one to invite.'; end if;
  if jsonb_array_length(p_people) > 500
     or (select count(*) from public.rivalry_invites where side_id = p_side) + jsonb_array_length(p_people) > 2000 then
    raise exception 'That''s more than a side can take at once.';
  end if;
  for e in select * from jsonb_array_elements(p_people) loop
    em := lower(trim(coalesce(e ->> 'email', '')));
    nm := nullif(left(trim(coalesce(e ->> 'name', '')), 60), '');
    if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then bad := bad + 1; continue; end if;
    if exists (select 1 from public.rivalry_invites i where i.rivalry_id = s.rivalry_id and i.email = em) then
      skipped := skipped + 1; continue;
    end if;
    select p.id into uid from public.profiles p where lower(p.email) = em limit 1;
    insert into public.rivalry_invites (rivalry_id, side_id, email, name, token, invited_by, user_id, joined_at)
      values (s.rivalry_id, p_side, em, nm, left(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 40), me, uid, case when uid is not null then now() end);
    added := added + 1;
    if uid is not null then
      begin
        perform public.rivalry_add_member(p_side, uid, 'invite');
        joined := joined + 1;
      exception when others then
        -- Already on another side: the invite stays, unjoined.
        update public.rivalry_invites set user_id = null, joined_at = null
          where rivalry_id = s.rivalry_id and email = em;
      end;
    end if;
  end loop;
  return jsonb_build_object('added', added, 'joined', joined, 'skipped', skipped, 'bad', bad);
end;
$$;
revoke execute on function public.rivalry_add_invites(uuid, jsonb) from public, anon;
grant execute on function public.rivalry_add_invites(uuid, jsonb) to authenticated;

-- Everyone in the side's club, put on the side (not anyone already on another).
create or replace function public.rivalry_add_club_members(p_side uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  s public.rivalry_sides;
  n int;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into s from public.rivalry_sides where id = p_side;
  if s.id is null or not public.rivalry_is_captain(p_side, me) then raise exception 'Only the side''s captain can do that.'; end if;
  if s.club_id is null then raise exception 'This side has no club.'; end if;
  insert into public.rivalry_members (rivalry_id, side_id, user_id, via)
    select s.rivalry_id, s.id, m.user_id, 'club' from public.club_members m
    where m.club_id = s.club_id and not public.is_test_account(m.user_id)
    on conflict (rivalry_id, user_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.rivalry_add_club_members(uuid) from public, anon;
grant execute on function public.rivalry_add_club_members(uuid) to authenticated;

-- The invites to email now: never sent, or (p_nudge) not joined and not sent
-- in the last day. Stamps them sent. Only the rivalry-invite Edge Function
-- (service role) calls it, for the captain whose sign-in it checked: the
-- tokens it returns sign people in, so they never reach a phone.
create or replace function public.rivalry_invites_to_send(p_caller uuid, p_side uuid, p_nudge boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := p_caller;
  s public.rivalry_sides;
  out jsonb;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into s from public.rivalry_sides where id = p_side;
  if s.id is null or not public.rivalry_is_captain(p_side, me) then raise exception 'Only the side''s captain can do that.'; end if;
  with picked as (
    select i.id from public.rivalry_invites i
    where i.side_id = p_side and i.joined_at is null
      and (case when p_nudge then i.sent_at is null or i.sent_at < now() - interval '20 hours' else i.sent_at is null end)
    order by i.id limit 500
  ),
  stamped as (
    update public.rivalry_invites i set sent_at = now(), sends = i.sends + 1
    from picked where i.id = picked.id
    returning i.id, i.email, i.name, i.token, i.sends
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'name', name, 'token', token, 'nudge', sends > 1)), '[]')
    into out from stamped;
  if p_nudge then insert into public.rivalry_events (rivalry_id, user_id, what) values (s.rivalry_id, me, 'nudge'); end if;
  return jsonb_build_object(
    'invites', out,
    'rivalry', (select name from public.rivalries where id = s.rivalry_id),
    'side', s.name, 'code', s.code, 'color', s.color,
    'starts_on', (select starts_on from public.rivalries where id = s.rivalry_id),
    'others', (select string_agg(o.name, ', ' order by o.ord) from public.rivalry_sides o where o.rivalry_id = s.rivalry_id and o.id <> s.id),
    'captain', (select split_part(name, ' ', 1) from public.profiles where id = me),
    'teammates', (select count(*) from public.rivalry_members m where m.side_id = s.id));
end;
$$;
revoke execute on function public.rivalry_invites_to_send(uuid, uuid, boolean) from public, anon, authenticated;

-- An email that didn't go (Resend refused it): back to waiting.
create or replace function public.rivalry_invites_unsend(p_ids bigint[])
returns void
language sql
security definer set search_path = public
as $$
  update public.rivalry_invites set sends = greatest(sends - 1, 0), sent_at = case when sends <= 1 then null else sent_at end
  where id = any (p_ids);
$$;
revoke execute on function public.rivalry_invites_unsend(bigint[]) from public, anon, authenticated;

-- An invite's link, signing someone in (the Edge Function, service role):
-- its email and name, while the link is good. Counts the use.
create or replace function public.rivalry_invite_for_signin(p_token text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  i public.rivalry_invites;
  c public.rivalry_config;
begin
  select * into c from public.rivalry_config;
  select * into i from public.rivalry_invites where token = p_token;
  if i.id is null then return jsonb_build_object('ok', false, 'reason', 'unknown'); end if;
  if i.created_at < now() - make_interval(days => c.link_days) or i.link_uses >= c.link_uses then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  if public.rivalry_phase(i.rivalry_id, current_date) in ('over', 'cancelled') then
    return jsonb_build_object('ok', false, 'reason', 'over');
  end if;
  -- The link only signs in an account it made (or none yet): someone who was
  -- on Hound before the invite signs in as they always do, so a captain can
  -- never use an invite to get into someone's account.
  if exists (select 1 from public.profiles p where lower(p.email) = i.email
             and (p.created_at < i.created_at or p.is_admin)) then
    return jsonb_build_object('ok', false, 'reason', 'has_account');
  end if;
  update public.rivalry_invites set link_uses = link_uses + 1, opened_at = coalesce(opened_at, now()) where id = i.id;
  insert into public.rivalry_events (rivalry_id, user_id, what) values (i.rivalry_id, i.user_id, 'link_signin');
  return jsonb_build_object('ok', true, 'email', i.email, 'name', i.name);
end;
$$;
revoke execute on function public.rivalry_invite_for_signin(text) from public, anon, authenticated;

-- The invite's link, tapped by someone already signed in (perhaps with
-- Apple's private email): puts this account on the side and ties the invite
-- to it.
create or replace function public.rivalry_claim_invite(p_token text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  i public.rivalry_invites;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into i from public.rivalry_invites where token = p_token;
  if i.id is null then raise exception 'That invite isn''t there any more.'; end if;
  if public.rivalry_phase(i.rivalry_id, current_date) in ('over', 'cancelled') then raise exception 'That rivalry is over.'; end if;
  if i.user_id is not null and i.user_id <> me then raise exception 'That invite was already used by someone else.'; end if;
  perform public.rivalry_add_member(i.side_id, me, 'link');
  update public.rivalry_invites set user_id = me, joined_at = coalesce(joined_at, now()), opened_at = coalesce(opened_at, now())
    where id = i.id;
  return jsonb_build_object('rivalry_id', i.rivalry_id, 'side_id', i.side_id);
end;
$$;
revoke execute on function public.rivalry_claim_invite(text) from public, anon;
grant execute on function public.rivalry_claim_invite(text) to authenticated;

-- An account made with an invited email, however it signed in: on its side.
create or replace function public.rivalry_on_profile()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  i record;
begin
  if new.email is null or not exists (select 1 from public.rivalry_invites x where x.email = lower(new.email) and x.user_id is null) then
    return new;
  end if;
  for i in select * from public.rivalry_invites x where x.email = lower(new.email) and x.user_id is null loop
    begin
      perform public.rivalry_add_member(i.side_id, new.id, 'invite');
      update public.rivalry_invites set user_id = new.id, joined_at = now() where id = i.id;
    exception when others then
      null;
    end;
  end loop;
  return new;
end;
$$;
revoke execute on function public.rivalry_on_profile() from public, anon, authenticated;
drop trigger if exists rivalry_on_profile on public.profiles;
create trigger rivalry_on_profile after insert on public.profiles
  for each row execute function public.rivalry_on_profile();

-- ── The team code ───────────────────────────────────────────────────

create or replace function public.rivalry_side_preview(s public.rivalry_sides)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'side', s.name, 'color', s.color, 'rivalry', r.name, 'starts_on', r.starts_on, 'days', r.days,
    'others', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'color', o.color) order by o.ord)
                        from public.rivalry_sides o where o.rivalry_id = r.id and o.id <> s.id), '[]'),
    'teammates', (select count(*) from public.rivalry_members m where m.side_id = s.id),
    'captain', (select split_part(p.name, ' ', 1) from public.profiles p where p.id = r.created_by),
    'phase', public.rivalry_phase(r.id, current_date))
  from public.rivalries r where r.id = s.rivalry_id;
$$;
revoke execute on function public.rivalry_side_preview(public.rivalry_sides) from public, anon, authenticated;

-- What a code joins, before joining (the app's Team code screen).
create or replace function public.rivalry_code_preview(p_code text)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  s public.rivalry_sides;
begin
  select * into s from public.rivalry_sides where code = public.rivalry_norm_code(p_code) and code_on;
  if s.id is null then return null; end if;
  if public.rivalry_phase(s.rivalry_id, current_date) in ('over', 'cancelled') then return null; end if;
  return public.rivalry_side_preview(s) || jsonb_build_object('side_id', s.id, 'rivalry_id', s.rivalry_id);
end;
$$;
revoke execute on function public.rivalry_code_preview(text) from public;
grant execute on function public.rivalry_code_preview(text) to anon, authenticated;

-- The website's /r/<code> and /j/<token> pages: the side, nothing personal.
create or replace function public.rivalry_public(p_code text, p_token text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  s public.rivalry_sides;
  i public.rivalry_invites;
begin
  if p_token is not null and p_token <> '' then
    select * into i from public.rivalry_invites where token = p_token;
    if i.id is null then return null; end if;
    update public.rivalry_invites set opened_at = coalesce(opened_at, now()) where id = i.id;
    select * into s from public.rivalry_sides where id = i.side_id;
    return public.rivalry_side_preview(s) || jsonb_build_object('code', case when s.code_on then s.code end,
      'name', split_part(coalesce(i.name, ''), ' ', 1), 'joined', i.joined_at is not null);
  end if;
  select * into s from public.rivalry_sides where code = public.rivalry_norm_code(p_code) and code_on;
  if s.id is null then return null; end if;
  return public.rivalry_side_preview(s) || jsonb_build_object('code', s.code);
end;
$$;
revoke execute on function public.rivalry_public(text, text) from public;
grant execute on function public.rivalry_public(text, text) to anon, authenticated;

create or replace function public.rivalry_join_code(p_code text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  s public.rivalry_sides;
  inv public.rivalry_invites;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into s from public.rivalry_sides where code = public.rivalry_norm_code(p_code) and code_on;
  if s.id is null then raise exception 'That code doesn''t match a team. Check it and try again.'; end if;
  if public.rivalry_phase(s.rivalry_id, current_date) in ('over', 'cancelled') then raise exception 'That rivalry is over.'; end if;
  perform public.rivalry_add_member(s.id, me, 'code');
  -- An invite to this account's own email, on this side: it's joined.
  update public.rivalry_invites set user_id = me, joined_at = coalesce(joined_at, now())
    where side_id = s.id and user_id is null and email = (select lower(email) from public.profiles where id = me);
  return jsonb_build_object('rivalry_id', s.rivalry_id, 'side_id', s.id);
end;
$$;
revoke execute on function public.rivalry_join_code(text) from public, anon;
grant execute on function public.rivalry_join_code(text) to authenticated;

-- Code entered before signing in (the sign-in screen): noted once it's used.
create or replace function public.note_rivalry(p_rivalry uuid, p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_what not in ('page', 'fast_lane', 'fast_done', 'code_early') then return; end if;
  if p_what in ('fast_lane', 'fast_done', 'code_early')
     and exists (select 1 from public.rivalry_events e where e.user_id = auth.uid() and e.what = p_what and e.rivalry_id is not distinct from p_rivalry) then
    return;
  end if;
  insert into public.rivalry_events (rivalry_id, user_id, what) values (p_rivalry, auth.uid(), p_what);
end;
$$;
revoke execute on function public.note_rivalry(uuid, text) from public, anon;
grant execute on function public.note_rivalry(uuid, text) to authenticated;

-- ── Captain's tools ─────────────────────────────────────────────────

create or replace function public.rivalry_set_code(p_side uuid, p_on boolean, p_new boolean)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c text;
begin
  if me is null or not public.rivalry_is_captain(p_side, me) then raise exception 'Only the side''s captain can do that.'; end if;
  update public.rivalry_sides
    set code_on = coalesce(p_on, code_on), code = case when p_new then public.rivalry_new_code() else code end
    where id = p_side returning code into c;
  return c;
end;
$$;
revoke execute on function public.rivalry_set_code(uuid, boolean, boolean) from public, anon;
grant execute on function public.rivalry_set_code(uuid, boolean, boolean) to authenticated;

-- Tie a waiting invite to someone on the side who came in another way.
create or replace function public.rivalry_match(p_invite bigint, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  i public.rivalry_invites;
begin
  select * into i from public.rivalry_invites where id = p_invite;
  if i.id is null or me is null or not public.rivalry_is_captain(i.side_id, me) then raise exception 'Only the side''s captain can do that.'; end if;
  if not exists (select 1 from public.rivalry_members m where m.side_id = i.side_id and m.user_id = p_user) then
    raise exception 'They aren''t on this side.';
  end if;
  if exists (select 1 from public.rivalry_invites x where x.rivalry_id = i.rivalry_id and x.user_id = p_user and x.id <> i.id) then
    raise exception 'They''re already matched to another invite.';
  end if;
  update public.rivalry_invites set user_id = p_user, joined_at = coalesce(joined_at, now()) where id = p_invite;
end;
$$;
revoke execute on function public.rivalry_match(bigint, uuid) from public, anon;
grant execute on function public.rivalry_match(bigint, uuid) to authenticated;

-- Take someone off the side, or an invite off the list.
create or replace function public.rivalry_remove(p_side uuid, p_user uuid, p_invite bigint)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not public.rivalry_is_captain(p_side, me) then raise exception 'Only the side''s captain can do that.'; end if;
  if p_user is not null then
    delete from public.rivalry_members where side_id = p_side and user_id = p_user;
    update public.rivalry_invites set user_id = null, joined_at = null where side_id = p_side and user_id = p_user;
  end if;
  if p_invite is not null then
    delete from public.rivalry_invites where id = p_invite and side_id = p_side;
  end if;
end;
$$;
revoke execute on function public.rivalry_remove(uuid, uuid, bigint) from public, anon;
grant execute on function public.rivalry_remove(uuid, uuid, bigint) to authenticated;

create or replace function public.rivalry_leave(p_rivalry uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  delete from public.rivalry_members where rivalry_id = p_rivalry and user_id = auth.uid();
  insert into public.rivalry_events (rivalry_id, user_id, what) values (p_rivalry, auth.uid(), 'leave');
end;
$$;
revoke execute on function public.rivalry_leave(uuid) from public, anon;
grant execute on function public.rivalry_leave(uuid) to authenticated;

-- ── Reads ───────────────────────────────────────────────────────────

-- My rivalries (on a side, or a captain), live and upcoming and the last 7
-- days of finished ones: for Today's card and the You tab.
create or replace function public.my_rivalries()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  today date;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select enabled from public.rivalry_config) then return '[]'; end if;
  today := (now() at time zone public.workout_log_tz(me))::date;
  return coalesce((
    select jsonb_agg(x order by (x ->> 'starts_on'))
    from (
      select jsonb_build_object(
        'id', r.id, 'name', r.name, 'starts_on', r.starts_on, 'days', r.days,
        'phase', public.rivalry_phase(r.id, today),
        'day', today - r.starts_on + 1,
        'my_side', (select m.side_id from public.rivalry_members m where m.rivalry_id = r.id and m.user_id = me),
        'captain', exists (select 1 from public.rivalry_captains c join public.rivalry_sides s on s.id = c.side_id where s.rivalry_id = r.id and c.user_id = me),
        'my_today', coalesce((select t.total from public.move_board_totals t where t.user_id = me and t.day = today), 0),
        'sides', (select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'color', s.color,
                    'members', sc.members, 'today', sc.today_avg, 'total', sc.total_avg) order by s.ord)
                  from public.rivalry_sides s join public.rivalry_scores(r.id, today) sc on sc.side_id = s.id)
      ) as x
      from public.rivalries r
      where r.cancelled_at is null and r.starts_on + r.days - 1 >= today - 7
        and (exists (select 1 from public.rivalry_members m where m.rivalry_id = r.id and m.user_id = me)
          or exists (select 1 from public.rivalry_captains c join public.rivalry_sides s on s.id = c.side_id where s.rivalry_id = r.id and c.user_id = me))
    ) q), '[]');
end;
$$;
revoke execute on function public.my_rivalries() from public, anon;
grant execute on function public.my_rivalries() to authenticated;

-- A rivalry's page: the sides and their scores, my side's teammates (names,
-- and who has moved today: never their numbers), and for a captain their
-- side's code, invites and who came in with the code.
create or replace function public.rivalry_state(p_rivalry uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  r public.rivalries;
  today date;
  mine uuid;
  capt uuid[];
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into r from public.rivalries where id = p_rivalry;
  if r.id is null then raise exception 'That rivalry isn''t there.'; end if;
  today := (now() at time zone public.workout_log_tz(me))::date;
  select m.side_id into mine from public.rivalry_members m where m.rivalry_id = r.id and m.user_id = me;
  select coalesce(array_agg(s.id), '{}') into capt from public.rivalry_sides s
    where s.rivalry_id = r.id and public.rivalry_is_captain(s.id, me);
  if mine is null and cardinality(capt) = 0 then raise exception 'You''re not in that rivalry.'; end if;
  return jsonb_build_object(
    'id', r.id, 'name', r.name, 'starts_on', r.starts_on, 'days', r.days, 'today', today,
    'phase', public.rivalry_phase(r.id, today), 'day', today - r.starts_on + 1,
    'my_side', mine,
    'my_today', coalesce((select t.total from public.move_board_totals t where t.user_id = me and t.day = today), 0),
    'my_total', coalesce((select sum(t.total) from public.move_board_totals t
                          where t.user_id = me and t.day between r.starts_on and least(r.starts_on + r.days - 1, today)), 0),
    'sides', (select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'color', s.color, 'club_id', s.club_id,
                'members', sc.members, 'today', sc.today_avg, 'total', sc.total_avg, 'moved_today', sc.moved_today,
                'invited', (select count(*) from public.rivalry_invites i where i.side_id = s.id),
                'waiting', (select count(*) from public.rivalry_invites i where i.side_id = s.id and i.joined_at is null)) order by s.ord)
              from public.rivalry_sides s join public.rivalry_scores(r.id, today) sc on sc.side_id = s.id),
    'teammates', case when mine is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username, 'me', p.id = me,
               'moved', coalesce((select t.total > 0 from public.move_board_totals t where t.user_id = p.id and t.day = today), false))
             order by (p.id = me) desc, p.name)
      from public.rivalry_members m join public.profiles p on p.id = m.user_id where m.side_id = mine), '[]') end,
    'captain_of', (select coalesce(jsonb_agg(jsonb_build_object(
        'side_id', s.id, 'name', s.name, 'code', s.code, 'code_on', s.code_on, 'club_id', s.club_id,
        'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'name', i.name,
                    'sent_at', i.sent_at, 'opened_at', i.opened_at, 'joined_at', i.joined_at,
                    'user', (select coalesce(p.username, p.name) from public.profiles p where p.id = i.user_id),
                    'health', case when i.user_id is null then null else exists (
                      select 1 from public.daily_step_totals d where d.user_id = i.user_id and d.day >= today - 3) end)
                    order by (i.joined_at is null) desc, i.email)
                  from public.rivalry_invites i where i.side_id = s.id), '[]'),
        'via_code', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username) order by m.joined_at)
                  from public.rivalry_members m join public.profiles p on p.id = m.user_id
                  where m.side_id = s.id and m.via in ('code', 'club')
                    and not exists (select 1 from public.rivalry_invites i where i.rivalry_id = r.id and i.user_id = m.user_id)), '[]')
      ) order by s.ord), '[]') from public.rivalry_sides s where s.id = any (capt))
  );
end;
$$;
revoke execute on function public.rivalry_state(uuid) from public, anon;
grant execute on function public.rivalry_state(uuid) to authenticated;

-- Is any rivalry taking people now (the wizard's "Joining a team?" for an
-- Apple private email)?
create or replace function public.rivalry_any_open()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select (select enabled from public.rivalry_config) and exists (
    select 1 from public.rivalries r join public.rivalry_sides s on s.rivalry_id = r.id
    where r.cancelled_at is null and r.starts_on + r.days - 1 >= current_date and s.code_on);
$$;
revoke execute on function public.rivalry_any_open() from public, anon;
grant execute on function public.rivalry_any_open() to authenticated;

-- My clubs I could use as a side (owner or organizer), for Create.
create or replace function public.rivalry_my_clubs()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'color', c.color,
           'members', (select count(*) from public.club_members x where x.club_id = c.id)) order by c.name), '[]')
  from public.clubs c join public.club_members m on m.club_id = c.id
  where m.user_id = auth.uid() and m.role in ('owner', 'organizer') and c.removed_at is null;
$$;
revoke execute on function public.rivalry_my_clubs() from public, anon;
grant execute on function public.rivalry_my_clubs() to authenticated;

-- Today's Rivalry card opens and closes like the others (note_today_tap,
-- as 0406 left it, with its two keys).
create or replace function public.note_today_tap(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  today date;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what is null or p_what not in (
    'steps', 'fasting', 'move', 'water', 'customize',
    'upnext', 'play_start', 'play_turn', 'play_done', 'play_stop',
    'try_seen', 'try_open', 'try_join', 'try_dismiss', 'hound_strip',
    'line_steps', 'line_fast', 'line_games', 'line_starter', 'line_streak', 'line_hound', 'line_spoken',
    'goals_card_seen', 'goals_card', 'breathless',
    'recording_seen', 'recording', 'fetch_trail', 'bone_pile',
    'games_hold', 'games_unpin', 'games_order',
    'ring_hold_steps', 'ring_hold_fasting', 'ring_hold_move',
    'ring_record', 'ring_recording', 'ring_reps', 'ring_log', 'ring_move',
    'ring_fast_start', 'ring_fast_end', 'ring_fasting', 'ring_goals', 'ring_rank', 'ring_stats',
    'section_open_hound', 'section_open_move', 'section_open_games',
    'section_close_hound', 'section_close_move', 'section_close_games',
    -- 0406: the Training card opens and closes too.
    'section_open_train', 'section_close_train',
    -- 0411: the Rivalry card.
    'section_open_rivalry', 'section_close_rivalry'
  ) then
    return;
  end if;
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into today
    from public.profiles p where p.id = caller;
  insert into public.today_taps (user_id, day, what, n)
    values (caller, coalesce(today, (now() at time zone 'UTC')::date), p_what, 1)
    on conflict (user_id, day, what) do update set n = public.today_taps.n + 1;
end;
$$;
revoke execute on function public.note_today_tap(text) from public, anon;
grant execute on function public.note_today_tap(text) to authenticated;

-- ── Admin ───────────────────────────────────────────────────────────

create or replace function public.admin_rivalries_overview()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'config', (select to_jsonb(c) - 'id' from public.rivalry_config c),
    'rivalries', (select count(*) from public.rivalries where cancelled_at is null),
    'live', (select count(*) from public.rivalries where cancelled_at is null and current_date between starts_on and starts_on + days - 1),
    'members', (select count(*) from public.rivalry_members m where not public.is_test_account(m.user_id)),
    'by_via', coalesce((select jsonb_object_agg(via, n) from (select via, count(*) n from public.rivalry_members m
                        where not public.is_test_account(m.user_id) group by via) v), '{}'),
    'invited', (select count(*) from public.rivalry_invites),
    'sent', (select count(*) from public.rivalry_invites where sent_at is not null),
    'opened', (select count(*) from public.rivalry_invites where opened_at is not null),
    'joined', (select count(*) from public.rivalry_invites where joined_at is not null),
    'new_accounts', (select count(*) from public.rivalry_invites i join public.profiles p on p.id = i.user_id
                     where p.created_at >= i.created_at),
    'median_hours_to_join', (select round((percentile_cont(0.5) within group (order by extract(epoch from i.joined_at - i.sent_at)) / 3600)::numeric, 1)
                             from public.rivalry_invites i where i.joined_at is not null and i.sent_at is not null and i.joined_at > i.sent_at),
    'fast_lane', (select count(*) from public.rivalry_events where what = 'fast_lane'),
    'fast_done', (select count(*) from public.rivalry_events where what = 'fast_done'),
    'link_signins', (select count(*) from public.rivalry_events where what = 'link_signin'),
    'nudges', (select count(*) from public.rivalry_events where what = 'nudge'),
    'left', (select count(*) from public.rivalry_events where what = 'leave'),
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'starts_on', r.starts_on, 'days', r.days,
               'phase', public.rivalry_phase(r.id, current_date),
               'sides', (select jsonb_agg(jsonb_build_object('name', s.name, 'color', s.color, 'members', sc.members,
                          'total', sc.total_avg, 'invited', (select count(*) from public.rivalry_invites i where i.side_id = s.id),
                          'joined', (select count(*) from public.rivalry_invites i where i.side_id = s.id and i.joined_at is not null)) order by s.ord)
                         from public.rivalry_sides s join public.rivalry_scores(r.id, current_date) sc on sc.side_id = s.id))
             order by r.starts_on desc)
           from (select * from public.rivalries where cancelled_at is null order by starts_on desc limit 20) r), '[]'));
end;
$$;
revoke execute on function public.admin_rivalries_overview() from public, anon;
grant execute on function public.admin_rivalries_overview() to authenticated;

create or replace function public.admin_set_rivalry_config(p_enabled boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'not authorized';
  end if;
  update public.rivalry_config set enabled = coalesce(p_enabled, enabled), updated_at = now() where id;
  return public.admin_rivalries_overview();
end;
$$;
revoke execute on function public.admin_set_rivalry_config(boolean) from public, anon;
grant execute on function public.admin_set_rivalry_config(boolean) to authenticated;

-- A rivalry called off (its maker or an admin).
create or replace function public.rivalry_cancel(p_rivalry uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not (coalesce((select is_admin from public.profiles where id = auth.uid()), false)
          or exists (select 1 from public.rivalries where id = p_rivalry and created_by = auth.uid())) then
    raise exception 'Only whoever made it can call it off.';
  end if;
  update public.rivalries set cancelled_at = now() where id = p_rivalry;
end;
$$;
revoke execute on function public.rivalry_cancel(uuid) from public, anon;
grant execute on function public.rivalry_cancel(uuid) to authenticated;
