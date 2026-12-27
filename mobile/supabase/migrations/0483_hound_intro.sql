-- 0483: meeting your hound after sign-up, not during it (On7-On8).
--
-- Steve, Dec 2026, for the Jan 1 launch: sign-up should get people in fast,
-- but "This app is called Hound because of the necessity to have a pet that
-- you can name." So the welcome wizard no longer has Meet your hound; instead
--   On7: the first Today asks for the hound's name in the hound's own spot
--        (one field, Done, or Keep Scout), and
--   On8: on its first days the hound is hungry until its first meal, which is
--        free and given in the Kennel; that first visit opens "make <name>
--        yours" (coat, ears, a photo of their own dog).
-- Only for accounts made after this runs (`hound_intro_config.start_after`):
-- everyone before met their hound in the wizard.
--
--   my_hound_intro(local_date)   what Today and the Kennel show
--   hound_intro_name(date, name) named (or null: kept Scout)
--   hound_intro_feed(date)       the free first meal
--   hound_intro_met(how)         the Kennel's first visit: 'done' or 'skipped'
--   note_hound_intro(what)       counts for Admin
--   admin_hound_intro_overview() / admin_set_hound_intro(enabled)

create table public.hound_intro_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  start_after timestamptz not null default now(),
  -- The hungry nudge and the Kennel card stop after this many days.
  days integer not null default 7 check (days between 1 and 60)
);
insert into public.hound_intro_config default values;
alter table public.hound_intro_config enable row level security;
revoke all on public.hound_intro_config from public, anon, authenticated;

create table public.hound_intros (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  named_at timestamptz,
  named_how text check (named_how in ('named', 'kept')),
  fed_at timestamptz,
  met_at timestamptz,
  met_how text check (met_how in ('done', 'skipped')),
  -- Seen and tapped, for Admin: {"name_seen": 1, ...}.
  counts jsonb not null default '{}'::jsonb
);
alter table public.hound_intros enable row level security;
revoke all on public.hound_intros from public, anon, authenticated;

-- Is this account one that meets its hound after sign-up?
create or replace function public.hound_intro_active(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((
    select c.enabled and p.created_at >= c.start_after
    from public.hound_intro_config c, public.profiles p
    where p.id = p_user
  ), false);
$$;
revoke execute on function public.hound_intro_active(uuid) from public, anon, authenticated;

create or replace function public.my_hound_intro(p_local_date date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.hound_intro_config;
  i public.hound_intros;
  k public.kennels;
  made timestamptz;
  age integer;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.hound_intro_config;
  select p.created_at into made from public.profiles p where p.id = me;
  if not public.hound_intro_active(me) then
    return jsonb_build_object('active', false);
  end if;
  select * into i from public.hound_intros x where x.user_id = me;
  select * into k from public.kennels x where x.user_id = me;
  age := greatest(0, p_local_date - (made at time zone 'utc')::date);
  return jsonb_build_object(
    'active', true,
    'name', coalesce(k.name, 'Scout'),
    'named', i.named_at is not null,
    'fed', i.fed_at is not null or k.treated_on is not null,
    'met', i.met_at is not null,
    'day', age + 1,
    'within', age < c.days
  );
end;
$$;
revoke execute on function public.my_hound_intro(date) from public, anon;
grant execute on function public.my_hound_intro(date) to authenticated;

-- Named, or with no name kept Scout. The name goes through set_kennel's rules.
create or replace function public.hound_intro_name(p_local_date date, p_name text)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.kennel_caller(p_local_date);
  clean text := nullif(trim(coalesce(p_name, '')), '');
  now_name text;
begin
  if clean is not null then
    perform public.set_kennel(p_local_date, clean, null);
  end if;
  insert into public.hound_intros (user_id, named_at, named_how)
    values (me, now(), case when clean is null then 'kept' else 'named' end)
    on conflict (user_id) do update
      set named_at = coalesce(hound_intros.named_at, now()),
          named_how = coalesce(hound_intros.named_how, excluded.named_how);
  select k.name into now_name from public.kennels k where k.user_id = me;
  return now_name;
end;
$$;
revoke execute on function public.hound_intro_name(date, text) from public, anon;
grant execute on function public.hound_intro_name(date, text) to authenticated;

-- The first meal is on Hound: give_treat without the Bones, once.
create or replace function public.hound_intro_feed(p_local_date date)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.kennel_caller(p_local_date);
  k public.kennels;
  h integer;
begin
  if not public.hound_intro_active(me) then
    raise exception 'Not a new hound.';
  end if;
  select * into k from public.kennels x where x.user_id = me for update;
  if k.treated_on is not null or exists (select 1 from public.hound_intros i where i.user_id = me and i.fed_at is not null) then
    raise exception 'Already fed.';
  end if;
  h := least(3, public.kennel_hearts(k, p_local_date) + 1);
  update public.kennels x
    set treated_on = p_local_date,
        hearts = case when x.care_mode = 'classic' then h else x.hearts end,
        hearts_on = case when x.care_mode = 'classic' then p_local_date else x.hearts_on end,
        updated_at = now()
    where x.user_id = me;
  insert into public.hound_intros (user_id, fed_at) values (me, now())
    on conflict (user_id) do update set fed_at = coalesce(hound_intros.fed_at, now());
end;
$$;
revoke execute on function public.hound_intro_feed(date) from public, anon;
grant execute on function public.hound_intro_feed(date) to authenticated;

create or replace function public.hound_intro_met(p_how text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_how not in ('done', 'skipped') then
    raise exception 'Unknown answer.';
  end if;
  insert into public.hound_intros (user_id, met_at, met_how) values (me, now(), p_how)
    on conflict (user_id) do update
      set met_at = coalesce(hound_intros.met_at, now()),
          met_how = coalesce(hound_intros.met_how, excluded.met_how);
end;
$$;
revoke execute on function public.hound_intro_met(text) from public, anon;
grant execute on function public.hound_intro_met(text) to authenticated;

create or replace function public.note_hound_intro(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_what not in ('name_seen', 'feed_seen', 'feed_tap', 'card_seen', 'photo') then
    return;
  end if;
  insert into public.hound_intros (user_id, counts) values (me, jsonb_build_object(p_what, 1))
    on conflict (user_id) do update
      set counts = hound_intros.counts || jsonb_build_object(p_what, coalesce((hound_intros.counts ->> p_what)::int, 0) + 1);
end;
$$;
revoke execute on function public.note_hound_intro(text) from public, anon;
grant execute on function public.note_hound_intro(text) to authenticated;

create or replace function public.admin_hound_intro_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.hound_intro_config;
  out jsonb;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.hound_intro_config;
  with people as (
    select p.id, p.created_at, i.*
    from public.profiles p
    left join public.hound_intros i on i.user_id = p.id
    where p.created_at >= c.start_after and not public.is_test_account(p.id)
  )
  select jsonb_build_object(
    'enabled', c.enabled,
    'start_after', c.start_after,
    'days', c.days,
    'people', count(*),
    'saw_name', count(*) filter (where coalesce((counts ->> 'name_seen')::int, 0) > 0),
    'named', count(*) filter (where named_how = 'named'),
    'kept', count(*) filter (where named_how = 'kept'),
    'name_minutes', round((percentile_cont(0.5) within group (order by extract(epoch from named_at - created_at) / 60)
      filter (where named_at is not null))::numeric, 1),
    'saw_hungry', count(*) filter (where coalesce((counts ->> 'feed_seen')::int, 0) > 0),
    'tapped_feed', count(*) filter (where coalesce((counts ->> 'feed_tap')::int, 0) > 0),
    'fed', count(*) filter (where fed_at is not null),
    'fed_hours', round((percentile_cont(0.5) within group (order by extract(epoch from fed_at - created_at) / 3600)
      filter (where fed_at is not null))::numeric, 1),
    'met_done', count(*) filter (where met_how = 'done'),
    'met_skipped', count(*) filter (where met_how = 'skipped'),
    'photo', count(*) filter (where coalesce((counts ->> 'photo')::int, 0) > 0)
  ) into out
  from people;
  return out;
end;
$$;
revoke execute on function public.admin_hound_intro_overview() from public, anon;
grant execute on function public.admin_hound_intro_overview() to authenticated;

create or replace function public.admin_set_hound_intro(p_enabled boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.hound_intro_config set enabled = coalesce(p_enabled, enabled);
end;
$$;
revoke execute on function public.admin_set_hound_intro(boolean) from public, anon;
grant execute on function public.admin_set_hound_intro(boolean) to authenticated;
