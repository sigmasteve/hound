-- 0414: 25 Bones a day for playing Fetch Trail and Bone Pile (Steve, Dec 2026:
-- "add daily bones for playing fetch trail and bones pile. 25 bones the first
-- time open each day").
--
-- The first run (Fetch Trail) or pile (Bone Pile, today's or free play) you
-- start each day pays, once a game a day: a trigger on each game's runs, so
-- every app that can start a run pays with no app change. The day is the run's
-- own day (the phone's date, which fetch_caller / bone_caller keep within a
-- day of the server's); a second payout of the same game needs 18 hours since
-- the last, so moving the phone's date can't collect three days at once.
-- Admin's switch and numbers (daily_play_config); Admin → Overview → Hound →
-- Daily play Bones (admin_daily_play_overview).
--
-- Run this once, after 0413, in the SQL Editor.

create table if not exists public.daily_play_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  fetch_bones int not null default 25 check (fetch_bones between 0 and 1000),
  bone_bones int not null default 25 check (bone_bones between 0 and 1000),
  updated_at timestamptz not null default now()
);
insert into public.daily_play_config (id) values (true) on conflict (id) do nothing;
alter table public.daily_play_config enable row level security;

-- One row a game a day for whoever was paid.
create table if not exists public.daily_play_bones (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game text not null check (game in ('fetch', 'bone')),
  day date not null,
  bones int not null,
  paid_at timestamptz not null default now(),
  primary key (user_id, game, day)
);
create index if not exists daily_play_bones_day on public.daily_play_bones (day, game);
alter table public.daily_play_bones enable row level security;

-- Pay the day's Bones for a game, once. Returns what it paid (0 if nothing).
create or replace function public.daily_play_pay(p_user uuid, p_game text, p_day date)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_play_config;
  amount int;
  got int;
begin
  select * into c from public.daily_play_config where id;
  if c.id is null or not c.enabled then
    return 0;
  end if;
  amount := case p_game when 'fetch' then c.fetch_bones else c.bone_bones end;
  if amount <= 0 then
    return 0;
  end if;
  if exists (select 1 from public.daily_play_bones d
              where d.user_id = p_user and d.game = p_game and d.paid_at > now() - interval '18 hours') then
    return 0;
  end if;
  insert into public.daily_play_bones (user_id, game, day, bones)
    values (p_user, p_game, p_day, amount)
    on conflict (user_id, game, day) do nothing;
  get diagnostics got = row_count;
  if got = 0 then
    return 0;
  end if;
  update public.profiles set bones_balance = bones_balance + amount where id = p_user;
  insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
    values (p_user, 'daily_play', 0, 0, amount);
  return amount;
end;
$$;
revoke execute on function public.daily_play_pay(uuid, text, date) from public, anon, authenticated;

-- The triggers: a run starting is a run row inserted. A payout that fails
-- never stops the run.
create or replace function public.daily_play_on_fetch_run()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  begin
    perform public.daily_play_pay(new.user_id, 'fetch', new.day);
  exception when others then
    null;
  end;
  return null;
end;
$$;
revoke execute on function public.daily_play_on_fetch_run() from public, anon, authenticated;

create or replace function public.daily_play_on_bone_run()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  begin
    perform public.daily_play_pay(new.user_id, 'bone', new.day);
  exception when others then
    null;
  end;
  return null;
end;
$$;
revoke execute on function public.daily_play_on_bone_run() from public, anon, authenticated;

drop trigger if exists daily_play_fetch on public.fetch_runs;
create trigger daily_play_fetch after insert on public.fetch_runs
  for each row execute function public.daily_play_on_fetch_run();
drop trigger if exists daily_play_bone on public.bone_runs;
create trigger daily_play_bone after insert on public.bone_runs
  for each row execute function public.daily_play_on_bone_run();

-- For the app: whether today's Bones are still waiting in each game.
create or replace function public.my_daily_play_bones(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.daily_play_config;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.daily_play_config where id;
  return jsonb_build_object(
    'enabled', coalesce(c.enabled, false),
    'fetch', jsonb_build_object('bones', coalesce(c.fetch_bones, 0),
      'paid', exists (select 1 from public.daily_play_bones d where d.user_id = me and d.game = 'fetch'
                      and (d.day = p_day or d.paid_at > now() - interval '18 hours'))),
    'bone', jsonb_build_object('bones', coalesce(c.bone_bones, 0),
      'paid', exists (select 1 from public.daily_play_bones d where d.user_id = me and d.game = 'bone'
                      and (d.day = p_day or d.paid_at > now() - interval '18 hours'))));
end;
$$;
revoke execute on function public.my_daily_play_bones(date) from public, anon;
grant execute on function public.my_daily_play_bones(date) to authenticated;

-- Admin → Overview → Hound → Daily play Bones.
create or replace function public.admin_daily_play_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.daily_play_config;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into c from public.daily_play_config where id;
  return jsonb_build_object(
    'enabled', c.enabled,
    'fetch_bones', c.fetch_bones,
    'bone_bones', c.bone_bones,
    'games', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'game', g.game,
        'today', (select count(*) from public.daily_play_bones d
                   where d.game = g.game and d.paid_at > now() - interval '24 hours' and not public.is_test_account(d.user_id)),
        'people_7d', (select count(distinct d.user_id) from public.daily_play_bones d
                       where d.game = g.game and d.paid_at > now() - interval '7 days' and not public.is_test_account(d.user_id)),
        'days_7d', (select count(*) from public.daily_play_bones d
                     where d.game = g.game and d.paid_at > now() - interval '7 days' and not public.is_test_account(d.user_id)),
        'bones_7d', (select coalesce(sum(d.bones), 0) from public.daily_play_bones d
                      where d.game = g.game and d.paid_at > now() - interval '7 days' and not public.is_test_account(d.user_id)),
        'people_ever', (select count(distinct d.user_id) from public.daily_play_bones d
                         where d.game = g.game and not public.is_test_account(d.user_id))
      ) order by g.ord), '[]'::jsonb)
      from (values ('fetch', 1), ('bone', 2)) g(game, ord)),
    'both_7d', (select count(*) from (
        select d.user_id from public.daily_play_bones d
        where d.paid_at > now() - interval '7 days' and not public.is_test_account(d.user_id)
        group by d.user_id having count(distinct d.game) = 2) x),
    'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'fetch', x.f, 'bone', x.b) order by x.day desc), '[]'::jsonb)
      from (select d.day,
                   count(*) filter (where d.game = 'fetch') f,
                   count(*) filter (where d.game = 'bone') b
              from public.daily_play_bones d
             where d.day > current_date - 14 and not public.is_test_account(d.user_id)
             group by d.day) x)
  );
end;
$$;
revoke execute on function public.admin_daily_play_overview() from public, anon;
grant execute on function public.admin_daily_play_overview() to authenticated;

create or replace function public.admin_set_daily_play(p_enabled boolean, p_fetch_bones int, p_bone_bones int)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.daily_play_config set
    enabled = coalesce(p_enabled, enabled),
    fetch_bones = coalesce(p_fetch_bones, fetch_bones),
    bone_bones = coalesce(p_bone_bones, bone_bones),
    updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_set_daily_play(boolean, int, int) from public, anon;
grant execute on function public.admin_set_daily_play(boolean, int, int) to authenticated;
