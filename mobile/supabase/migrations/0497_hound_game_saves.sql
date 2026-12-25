-- 0497: the hound game's progress saved to the account (asked by the game's
-- project, Dec 2026; Steve there: "We absolutely have to save progress,
-- especially if it's a small footprint"). One save an account, the game's own
-- JSON: Hound never reads inside it. About 1 KB for a new player, 5-10 KB late
-- in the game (an estimate).
--
--   hg_save_get()               { rev, data, updated_at }, or null with no save.
--   hg_save_put(p_rev, p_data)  p_rev is the rev the game last read (0 with no
--                                 save). It matches: stored, the old copy kept in
--                                 prev, rev + 1 ->
--                                 { saved: true, rev, updated_at }
--                               Otherwise nothing changes ->
--                                 { saved: false, why, rev, data, updated_at }
--                               with what's stored (rev 0 and data null with no
--                               save). why: 'conflict' (another phone saved
--                               first, or a reinstall sent 0: merge or take the
--                               stored copy), 'too_big' (over 64 KB as JSON
--                               text) or 'limit' (600 saves in the account's UTC
--                               day). For too_big and limit, keep it on the
--                               phone and try later.
--   Refusals are answers, not errors, so they're counted in the same call
--   (an error would roll the count back). Only a signed-out call or data that
--   isn't a JSON object raises.
--   admin_hg_saves_overview()   Admin -> Overview -> Hound Game -> Saved games.
--
-- Run this once, after 0496, in the SQL Editor.

create table if not exists game.saves (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  data jsonb not null,
  rev int not null check (rev > 0),
  bytes int not null,
  -- The copy before the last save, for a repair by hand.
  prev jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table game.saves enable row level security;

-- Each account's day of saves (UTC): the day's limit and Admin's counts.
create table if not exists game.save_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  saves int not null default 0,
  conflicts int not null default 0,
  too_big int not null default 0,
  limited int not null default 0,
  primary key (user_id, day)
);
create index if not exists game_save_days_day on game.save_days (day);
alter table game.save_days enable row level security;

revoke all on game.saves, game.save_days from public, anon, authenticated;

create or replace function public.hg_save_get()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  return (select jsonb_build_object('rev', s.rev, 'data', s.data, 'updated_at', s.updated_at)
          from game.saves s where s.user_id = me);
end;
$$;
revoke execute on function public.hg_save_get() from public, anon;
grant execute on function public.hg_save_get() to authenticated;

create or replace function public.hg_save_put(p_rev int, p_data jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := (now() at time zone 'utc')::date;
  s game.saves%rowtype;
  v_bytes int;
  v_why text;
  v_today int;
  max_bytes constant int := 65536;
  max_day constant int := 600;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'A save is a JSON object.';
  end if;
  -- One save at a time for an account, so two phones can't both match a rev.
  perform pg_advisory_xact_lock(hashtext('hg_save'), hashtext(me::text));
  select * into s from game.saves x where x.user_id = me;
  v_bytes := octet_length(p_data::text);
  v_today := coalesce((select x.saves from game.save_days x where x.user_id = me and x.day = d), 0);

  if v_bytes > max_bytes then
    v_why := 'too_big';
  elsif v_today >= max_day then
    v_why := 'limit';
  elsif p_rev is distinct from coalesce(s.rev, 0) then
    v_why := 'conflict';
  end if;

  insert into game.save_days as x (user_id, day, saves, conflicts, too_big, limited)
  values (me, d, (v_why is null)::int, (v_why is not distinct from 'conflict')::int,
          (v_why is not distinct from 'too_big')::int, (v_why is not distinct from 'limit')::int)
  on conflict (user_id, day) do update set
    saves = x.saves + excluded.saves, conflicts = x.conflicts + excluded.conflicts,
    too_big = x.too_big + excluded.too_big, limited = x.limited + excluded.limited;

  if v_why is not null then
    return jsonb_build_object('saved', false, 'why', v_why, 'rev', coalesce(s.rev, 0),
                              'data', s.data, 'updated_at', s.updated_at);
  end if;

  insert into game.saves as x (user_id, data, rev, bytes)
  values (me, p_data, 1, v_bytes)
  on conflict (user_id) do update set
    prev = x.data, data = excluded.data, rev = x.rev + 1, bytes = excluded.bytes, updated_at = now()
  returning * into s;
  return jsonb_build_object('saved', true, 'rev', s.rev, 'updated_at', s.updated_at);
end;
$$;
revoke execute on function public.hg_save_put(int, jsonb) from public, anon;
grant execute on function public.hg_save_put(int, jsonb) to authenticated;

-- Admin, read only. Test accounts left out.
create or replace function public.admin_hg_saves_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  d date := (now() at time zone 'utc')::date;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with s as (select x.* from game.saves x where not public.is_test_account(x.user_id)),
         n as (select x.* from game.save_days x where not public.is_test_account(x.user_id) and x.day > d - 7)
    select jsonb_build_object(
      'accounts', (select count(*) from s),
      'saved_today', (select count(*) from s where (updated_at at time zone 'utc')::date = d),
      'saved_7d', (select count(*) from s where updated_at > now() - interval '7 days'),
      'avg_bytes', (select coalesce(round(avg(bytes)), 0) from s),
      'max_bytes', (select coalesce(max(bytes), 0) from s),
      'saves_today', (select coalesce(sum(saves), 0) from n where day = d),
      'saves_7d', (select coalesce(sum(saves), 0) from n),
      'conflicts_7d', (select coalesce(sum(conflicts), 0) from n),
      'too_big_7d', (select coalesce(sum(too_big), 0) from n),
      'limited_7d', (select coalesce(sum(limited), 0) from n),
      'limited_people_7d', (select count(distinct user_id) from n where limited > 0)
    )
  );
end;
$$;
revoke execute on function public.admin_hg_saves_overview() from public, anon;
grant execute on function public.admin_hg_saves_overview() to authenticated;
