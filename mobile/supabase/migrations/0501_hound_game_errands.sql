-- 0501: neighbors and errands in the hound game (the game's project, Dec
-- 2026; Steve there: characters in each area of the valley who give clues
-- and mini-quests, and "As the admin, I would be able to configure when
-- something is available"; he picked "Start with two": Tansy and the badger,
-- about six errands, and Admin's list with switches and dates).
--
-- Hound keeps the list and who did what; the game plays them, carries its
-- own six as a fallback, and leaves out any errand whose neighbor, kind or
-- target its version doesn't know. Sticks, stones, shells and scents are
-- given on the phone: nothing here pays Paw Coins or Bones.
--
--   game.neighbors      id (tansy, badger), name, on or off, order.
--   game.errands        id, neighbor, kind (clue, go, play, bring), target
--                       (go: a spot id, like park-stream; play: a puzzle id,
--                       like raft or digs; bring: stick, stone or shell),
--                       count (bring only), title (24), ask, remind, thanks
--                       (160 each), after (a puzzle's id or an earlier
--                       errand's id: won once / finished once), weekly, gives
--                       {stick, stone, shell, scent} (at most 10 of a
--                       material, 2 scents), status (off, draft, on), first
--                       and last day (the player's own days), who (test:
--                       test accounts and admins; everyone), order.
--   game.errand_asks    a row each time a person takes one, with when it was
--                       finished. The run ids make a resend count once.
--
-- The rules, kept here and in the game:
--   - one errand at a time a neighbor, and at most one new errand a day in
--     the whole valley (the player's day);
--   - weekly: open again 7 days after it was last finished; not weekly: once;
--   - drafts and test-only errands show to test accounts and admins only.
-- Finishing one adds valley_config.errand_pts (5) Valley points, kind
-- 'errand', outside the 40 a day.
--
--   hg_errands(p_day)  { errands: [the open ones, in order], done: {id: last
--                      day finished}, open: {id: day taken, not finished},
--                      asked: the last day a new one was taken, or null }
--   hg_errand_step(p_run, p_errand, p_step 'asked' | 'done', p_day)
--                      -> hg_errands(p_day) plus points (this step's Valley
--                      points) and valley (hg_valley's).
--   Admin: admin_hg_errands_overview(), admin_hg_set_neighbor(p_id, p_name,
--          p_enabled, p_sort), admin_hg_save_errand(p_errand jsonb),
--          admin_hg_set_errand_status(p_id, p_status).
--
-- Run this once, after 0500, in the SQL Editor.

create table if not exists game.neighbors (
  id text primary key check (id ~ '^[a-z0-9_-]{1,40}$'),
  name text not null check (length(name) between 1 and 24),
  enabled boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
alter table game.neighbors enable row level security;
insert into game.neighbors (id, name, sort) values ('tansy', 'Tansy', 1), ('badger', 'The badger', 2)
on conflict (id) do nothing;

create table if not exists game.errands (
  id text primary key check (id ~ '^[a-z0-9_-]{1,40}$'),
  neighbor text not null references game.neighbors (id) on update cascade,
  kind text not null check (kind in ('clue', 'go', 'play', 'bring')),
  target text check (target is null or target ~ '^[a-z0-9_-]{1,40}$'),
  count int check (count is null or count between 1 and 20),
  title text not null check (length(title) between 1 and 24),
  ask text not null check (length(ask) between 1 and 160),
  remind text not null default '' check (length(remind) <= 160),
  thanks text not null default '' check (length(thanks) <= 160),
  after text check (after is null or after ~ '^[a-z0-9_-]{1,40}$'),
  weekly boolean not null default false,
  gives jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('off', 'draft', 'on')),
  first_day date,
  last_day date,
  who text not null default 'everyone' check (who in ('test', 'everyone')),
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  check (kind <> 'clue' or target is null),
  check (kind = 'clue' or target is not null),
  check (kind <> 'bring' or (target in ('stick', 'stone', 'shell') and count is not null)),
  check (kind = 'bring' or count is null),
  check (first_day is null or last_day is null or first_day <= last_day),
  check (after is distinct from id)
);
alter table game.errands enable row level security;

create table if not exists game.errand_asks (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  errand_id text not null references game.errands (id) on update cascade on delete cascade,
  day date not null,
  asked_run uuid not null,
  done_day date,
  done_run uuid,
  at timestamptz not null default now(),
  done_at timestamptz,
  unique (user_id, asked_run),
  unique (user_id, done_run)
);
create index if not exists errand_asks_user on game.errand_asks (user_id, errand_id, day desc);
create index if not exists errand_asks_errand on game.errand_asks (errand_id);
alter table game.errand_asks enable row level security;

alter table game.valley_config add column if not exists errand_pts int not null default 5;

alter table game.valley_points drop constraint if exists valley_points_kind_check;
alter table game.valley_points add constraint valley_points_kind_check
  check (kind in ('puzzle', 'place', 'doghouse', 'build', 'keepsake', 'daily_win', 'free_win', 'battle', 'errand'));

-- What an errand gives: the four keys, whole numbers, inside the limits.
create or replace function public.hg_errand_gives(p_gives jsonb)
returns jsonb
language plpgsql
immutable
security definer set search_path = public
as $$
declare
  g jsonb := coalesce(p_gives, '{}'::jsonb);
  out jsonb := '{}'::jsonb;
  k text;
  n int;
begin
  if jsonb_typeof(g) <> 'object' or exists (select 1 from jsonb_object_keys(g) x where x not in ('stick', 'stone', 'shell', 'scent')) then
    raise exception 'A reward is sticks, stones, shells and scents.';
  end if;
  foreach k in array array['stick', 'stone', 'shell', 'scent'] loop
    begin
      n := coalesce((g ->> k)::int, 0);
    exception when others then
      raise exception 'A reward is whole numbers.';
    end;
    if n < 0 or n > (case when k = 'scent' then 2 else 10 end) then
      raise exception 'A reward is at most 10 of a material and 2 scents.';
    end if;
    out := out || jsonb_build_object(k, n);
  end loop;
  return out;
end;
$$;
revoke execute on function public.hg_errand_gives(jsonb) from public, anon, authenticated;

create or replace function public.hg_errand_json(e game.errands)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', e.id, 'neighbor', e.neighbor, 'kind', e.kind, 'target', e.target, 'count', e.count,
    'title', e.title, 'ask', e.ask, 'remind', e.remind, 'thanks', e.thanks, 'after', e.after,
    'weekly', e.weekly, 'gives', public.hg_errand_gives(e.gives), 'status', e.status,
    'first_day', e.first_day, 'last_day', e.last_day, 'who', e.who, 'sort', e.sort);
$$;
revoke execute on function public.hg_errand_json(game.errands) from public, anon, authenticated;

-- Whether an errand is open to this person on day d: on (a draft for a
-- tester), its neighbor on, inside its days, for them, what opens it done,
-- and not finished (weekly: not in the last 7 days).
create or replace function public.hg_errand_open(p_user uuid, p_errand text, p_day date)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  with t as (select public.is_test_account(p_user)
                    or coalesce((select p.is_admin from public.profiles p where p.id = p_user), false) as tester)
  select exists (
    select 1
    from game.errands e
    join game.neighbors n on n.id = e.neighbor and n.enabled
    cross join t
    where e.id = p_errand
      and (e.status = 'on' or (e.status = 'draft' and t.tester))
      and (e.who = 'everyone' or t.tester)
      and (e.first_day is null or p_day >= e.first_day)
      and (e.last_day is null or p_day <= e.last_day)
      and (e.after is null
           or exists (select 1 from game.errand_asks a
                      where a.user_id = p_user and a.errand_id = e.after and a.done_day is not null)
           or (not exists (select 1 from game.errands x where x.id = e.after)
               and exists (select 1 from game.scores s where s.user_id = p_user and s.level_id = e.after and s.won)))
      and not exists (select 1 from game.errand_asks a
                      where a.user_id = p_user and a.errand_id = e.id and a.done_day is not null
                        and (not e.weekly or a.done_day > p_day - 7)));
$$;
revoke execute on function public.hg_errand_open(uuid, text, date) from public, anon, authenticated;

create or replace function public.hg_errands_json(p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'errands', coalesce((
      select jsonb_agg(public.hg_errand_json(e) order by n.sort, e.sort, e.id)
      from game.errands e join game.neighbors n on n.id = e.neighbor
      where public.hg_errand_open(p_user, e.id, p_day)), '[]'::jsonb),
    'done', coalesce((
      select jsonb_object_agg(d.errand_id, d.day)
      from (select a.errand_id, max(a.done_day) as day from game.errand_asks a
            where a.user_id = p_user and a.done_day is not null group by a.errand_id) d), '{}'::jsonb),
    'open', coalesce((
      select jsonb_object_agg(o.errand_id, o.day)
      from (select a.errand_id, max(a.day) as day from game.errand_asks a
            where a.user_id = p_user and a.done_day is null group by a.errand_id) o), '{}'::jsonb),
    'asked', (select max(a.day) from game.errand_asks a where a.user_id = p_user));
$$;
revoke execute on function public.hg_errands_json(uuid, date) from public, anon, authenticated;

create or replace function public.hg_errands(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  return public.hg_errands_json(auth.uid(), public.hg_day(p_day));
end;
$$;
revoke execute on function public.hg_errands(date) from public, anon;
grant execute on function public.hg_errands(date) to authenticated;

create or replace function public.hg_errand_step(p_run uuid, p_errand text, p_step text, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  v_id text := lower(trim(p_errand));
  e game.errands%rowtype;
  a game.errand_asks%rowtype;
  pts int := 0;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_run is null or p_step is null or p_step not in ('asked', 'done') then
    raise exception 'A step is asked or done, with its run.';
  end if;
  perform pg_advisory_xact_lock(hashtext('hg_errand'), hashtext(me::text));

  -- The same run again counts once.
  if exists (select 1 from game.errand_asks x where x.user_id = me
             and ((p_step = 'asked' and x.asked_run = p_run) or (p_step = 'done' and x.done_run = p_run))) then
    return public.hg_errands_json(me, d) || jsonb_build_object('points', 0, 'valley', public.hg_valley_json(me, d));
  end if;

  select * into e from game.errands x where x.id = v_id;
  if not found then
    raise exception 'That isn''t on the list.';
  end if;
  select * into a from game.errand_asks x
  where x.user_id = me and x.errand_id = v_id and x.done_day is null
  order by x.day desc, x.id desc limit 1;

  if p_step = 'asked' then
    if a.id is not null then
      -- Taken already and not finished: nothing new.
      return public.hg_errands_json(me, d) || jsonb_build_object('points', 0, 'valley', public.hg_valley_json(me, d));
    end if;
    if not public.hg_errand_open(me, v_id, d) then
      raise exception 'That isn''t on the list.';
    end if;
    if exists (select 1 from game.errand_asks x join game.errands y on y.id = x.errand_id
               where x.user_id = me and x.done_day is null and y.neighbor = e.neighbor) then
      raise exception 'One errand at a time for each neighbor.';
    end if;
    if exists (select 1 from game.errand_asks x where x.user_id = me and x.day = d) then
      raise exception 'One new errand a day.';
    end if;
    insert into game.errand_asks (user_id, errand_id, day, asked_run) values (me, v_id, d, p_run);
  else
    if a.id is null then
      raise exception 'Take the errand first.';
    end if;
    -- Off since it was taken, or its neighbor off: not on the list any more.
    if not exists (select 1 from game.errands y join game.neighbors n on n.id = y.neighbor and n.enabled
                   where y.id = v_id and y.status <> 'off') then
      raise exception 'That isn''t on the list.';
    end if;
    update game.errand_asks set done_day = greatest(d, a.day), done_run = p_run, done_at = now() where id = a.id;
    insert into game.valley_points (user_id, kind, ref, day, pts)
    select me, 'errand', a.id::text, d, greatest(0, c.errand_pts) from game.valley_config c
    on conflict (user_id, kind, ref) do nothing
    returning game.valley_points.pts into pts;
    pts := coalesce(pts, 0);
    perform public.hg_valley_level_up(me);
  end if;
  return public.hg_errands_json(me, d) || jsonb_build_object('points', pts, 'valley', public.hg_valley_json(me, d));
end;
$$;
revoke execute on function public.hg_errand_step(uuid, text, text, date) from public, anon;
grant execute on function public.hg_errand_step(uuid, text, text, date) to authenticated;

-- ── Admin ──

create or replace function public.admin_hg_errands_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with real as (select p.id from public.profiles p where not p.is_test),
         n as (
           select a.errand_id,
                  count(*) as asked,
                  count(*) filter (where a.done_day is not null) as done,
                  count(distinct a.user_id) as people,
                  count(*) filter (where a.at > now() - interval '7 days') as asked_7d,
                  count(*) filter (where a.done_at > now() - interval '7 days') as done_7d
           from game.errand_asks a join real r on r.id = a.user_id
           group by a.errand_id)
    select jsonb_build_object(
      'errand_pts', (select c.errand_pts from game.valley_config c),
      'neighbors', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'enabled', x.enabled, 'sort', x.sort) order by x.sort, x.id)
        from game.neighbors x), '[]'::jsonb),
      'errands', coalesce((
        select jsonb_agg(public.hg_errand_json(e) || jsonb_build_object(
                 'asked', coalesce(n.asked, 0), 'done', coalesce(n.done, 0), 'people', coalesce(n.people, 0),
                 'asked_7d', coalesce(n.asked_7d, 0), 'done_7d', coalesce(n.done_7d, 0))
               order by nb.sort, e.sort, e.id)
        from game.errands e join game.neighbors nb on nb.id = e.neighbor left join n on n.errand_id = e.id), '[]'::jsonb),
      'puzzles', coalesce((select jsonb_agg(l.id order by l.sort, l.id) from game.levels l), '[]'::jsonb),
      'people_7d', (select count(distinct a.user_id) from game.errand_asks a join real r on r.id = a.user_id
                    where a.at > now() - interval '7 days'),
      'done_7d', (select count(*) from game.errand_asks a join real r on r.id = a.user_id
                  where a.done_at > now() - interval '7 days')));
end;
$$;
revoke execute on function public.admin_hg_errands_overview() from public, anon;
grant execute on function public.admin_hg_errands_overview() to authenticated;

create or replace function public.admin_hg_set_neighbor(p_id text, p_name text default null, p_enabled boolean default null,
                                                        p_sort int default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_id text := lower(trim(p_id));
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if v_id is null or v_id !~ '^[a-z0-9_-]{1,40}$' then
    raise exception 'An id is a-z, 0-9, - or _.';
  end if;
  if p_name is not null and length(trim(p_name)) not between 1 and 24 then
    raise exception 'A name is 1 to 24 letters.';
  end if;
  if not exists (select 1 from game.neighbors n where n.id = v_id) and p_name is null then
    raise exception 'A new neighbor needs a name.';
  end if;
  update game.neighbors n set
    name = coalesce(trim(p_name), n.name),
    enabled = coalesce(p_enabled, n.enabled),
    sort = coalesce(p_sort, n.sort),
    updated_at = now()
  where n.id = v_id;
  if not found then
    insert into game.neighbors (id, name, enabled, sort)
    values (v_id, trim(p_name), coalesce(p_enabled, true), coalesce(p_sort, (select coalesce(max(sort), 0) + 1 from game.neighbors)));
  end if;
end;
$$;
revoke execute on function public.admin_hg_set_neighbor(text, text, boolean, int) from public, anon;
grant execute on function public.admin_hg_set_neighbor(text, text, boolean, int) to authenticated;

-- p_errand: the errand's fields as hg_errands sends them (id, neighbor, kind,
-- target, count, title, ask, remind, thanks, after, weekly, gives, status,
-- first_day, last_day, who, sort). Saves a new one or changes one.
create or replace function public.admin_hg_save_errand(p_errand jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  j jsonb := coalesce(p_errand, '{}'::jsonb);
  v_id text := lower(trim(j ->> 'id'));
  v_kind text := j ->> 'kind';
  v_target text := nullif(lower(trim(j ->> 'target')), '');
  v_after text := nullif(lower(trim(j ->> 'after')), '');
  v_count int;
  v_first date;
  v_last date;
  v_gives jsonb;
  cur text;
  hops int := 0;
  r game.errands%rowtype;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if v_id is null or v_id !~ '^[a-z0-9_-]{1,40}$' then
    raise exception 'An id is a-z, 0-9, - or _.';
  end if;
  if not exists (select 1 from game.neighbors n where n.id = j ->> 'neighbor') then
    raise exception 'Pick a neighbor.';
  end if;
  if v_kind is null or v_kind not in ('clue', 'go', 'play', 'bring') then
    raise exception 'The kind is clue, go, play or bring.';
  end if;
  if v_kind = 'clue' then
    v_target := null;
  elsif v_target is null or v_target !~ '^[a-z0-9_-]{1,40}$' then
    raise exception 'Go, play and bring need a target (a-z, 0-9, - or _).';
  end if;
  if v_kind = 'play' and not exists (select 1 from game.levels l where l.id = v_target) then
    raise exception 'Play needs one of the puzzles.';
  end if;
  if v_kind = 'bring' then
    if v_target not in ('stick', 'stone', 'shell') then
      raise exception 'Bring is sticks, stones or shells.';
    end if;
    v_count := nullif(j ->> 'count', '')::int;
    if v_count is null or v_count not between 1 and 20 then
      raise exception 'Bring needs how many, 1 to 20.';
    end if;
  end if;
  if length(coalesce(j ->> 'title', '')) not between 1 and 24 then
    raise exception 'A title is 1 to 24 letters.';
  end if;
  if length(coalesce(j ->> 'ask', '')) not between 1 and 160
     or length(coalesce(j ->> 'remind', '')) > 160 or length(coalesce(j ->> 'thanks', '')) > 160 then
    raise exception 'The ask is 1 to 160 letters, the reminder and the thanks up to 160.';
  end if;
  if v_after is not null then
    if v_after = v_id then
      raise exception 'An errand can''t open itself.';
    end if;
    if not exists (select 1 from game.errands x where x.id = v_after)
       and not exists (select 1 from game.levels l where l.id = v_after) then
      raise exception 'What opens it is a puzzle or another errand.';
    end if;
    -- No circles: follow what opens what back from v_after.
    cur := v_after;
    while cur is not null and hops < 50 loop
      if cur = v_id then
        raise exception 'That makes a circle: each errand would wait for the other.';
      end if;
      select x.after into cur from game.errands x where x.id = cur;
      if not found then
        cur := null;
      end if;
      hops := hops + 1;
    end loop;
  end if;
  begin
    v_first := nullif(j ->> 'first_day', '')::date;
    v_last := nullif(j ->> 'last_day', '')::date;
  exception when others then
    raise exception 'Days are YYYY-MM-DD.';
  end;
  if v_first is not null and v_last is not null and v_first > v_last then
    raise exception 'The first day comes before the last.';
  end if;
  if coalesce(j ->> 'status', 'draft') not in ('off', 'draft', 'on') then
    raise exception 'The status is off, draft or on.';
  end if;
  if coalesce(j ->> 'who', 'everyone') not in ('test', 'everyone') then
    raise exception 'Who is test accounts or everyone.';
  end if;
  v_gives := public.hg_errand_gives(j -> 'gives');

  insert into game.errands as x (id, neighbor, kind, target, count, title, ask, remind, thanks, after, weekly, gives,
                                 status, first_day, last_day, who, sort)
  values (v_id, j ->> 'neighbor', v_kind, v_target, v_count, j ->> 'title', j ->> 'ask', coalesce(j ->> 'remind', ''),
          coalesce(j ->> 'thanks', ''), v_after, coalesce((j ->> 'weekly')::boolean, false), v_gives,
          coalesce(j ->> 'status', 'draft'), v_first, v_last, coalesce(j ->> 'who', 'everyone'),
          coalesce(nullif(j ->> 'sort', '')::int, (select coalesce(max(e.sort), 0) + 1 from game.errands e where e.neighbor = j ->> 'neighbor')))
  on conflict (id) do update set
    neighbor = excluded.neighbor, kind = excluded.kind, target = excluded.target, count = excluded.count,
    title = excluded.title, ask = excluded.ask, remind = excluded.remind, thanks = excluded.thanks, after = excluded.after,
    weekly = excluded.weekly, gives = excluded.gives, status = excluded.status, first_day = excluded.first_day,
    last_day = excluded.last_day, who = excluded.who,
    sort = coalesce(nullif(j ->> 'sort', '')::int, x.sort), updated_at = now()
  returning * into r;
  return public.hg_errand_json(r);
end;
$$;
revoke execute on function public.admin_hg_save_errand(jsonb) from public, anon;
grant execute on function public.admin_hg_save_errand(jsonb) to authenticated;

create or replace function public.admin_hg_set_errand_status(p_id text, p_status text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p_status is null or p_status not in ('off', 'draft', 'on') then
    raise exception 'The status is off, draft or on.';
  end if;
  update game.errands set status = p_status, updated_at = now() where id = p_id;
  if not found then
    raise exception 'No such errand.';
  end if;
end;
$$;
revoke execute on function public.admin_hg_set_errand_status(text, text) from public, anon;
grant execute on function public.admin_hg_set_errand_status(text, text) to authenticated;

-- The game's six errands, word for word from its project (Dec 2026).
insert into game.errands (id, neighbor, kind, target, count, title, ask, remind, thanks, after, weekly, gives, status, who, sort)
values
  ('tansy-bridge', 'tansy', 'clue', null, null, 'A word with Tansy',
   $t$You have his house, so you have his nose. If the ground looks freshly turned, dig there. Moss never put a thing down that he did not bury.$t$,
   '', '', null, false, '{"scent":1}', 'on', 'everyone', 1),
  ('tansy-button', 'tansy', 'go', 'park-stream', null, 'Look by the stream',
   $t$Moss hid something by the stream the day before he left. I saw him. My legs take all day. Yours don't.$t$,
   $t$By the stream, on this side of it, right of the bridge.$t$,
   $t$Ranger Wren's coat button. So that's where it went. Moss always did hide the things he meant to come back for.$t$,
   'bridge', false, '{"shell":2}', 'on', 'everyone', 2),
  ('badger-bristle', 'badger', 'clue', null, null, 'A word with the badger',
   $t$That grumbling under the floor is only Old Bristle. He charges, he hits the wall, he sits down dizzy. Moss used to wait for the dizzy part.$t$,
   '', '', null, false, '{"stone":2}', 'on', 'everyone', 3),
  ('badger-stones', 'badger', 'bring', 'stone', 5, 'Bring five stones',
   $t$The stall has a wobble. Five good stones would see to it.$t$,
   $t$Five stones, for the wobble in the stall.$t$,
   $t$Solid as a hill. Until the next time I lean on it.$t$,
   null, true, '{"scent":1}', 'on', 'everyone', 4),
  ('tansy-logs', 'tansy', 'play', 'raft', null, 'Clear the log jam',
   $t$The logs have drifted into the cove again. I can hear them knocking from here. Would you set them loose?$t$,
   $t$Win the log jam at the lake dock, then tell Tansy.$t$,
   $t$Quiet at last. Now I can hear the frogs, and they are no better.$t$,
   'raft', true, '{"stick":2,"shell":1}', 'on', 'everyone', 5),
  ('badger-visit', 'badger', 'play', 'digs', null, 'Visit Old Bristle',
   $t$Bristle has had nobody to chase all week, and he is sulking. Go down and give him a good run.$t$,
   $t$Get to the bottom of the Old Diggings, then tell the badger.$t$,
   $t$I heard the wall go from up here. He will be cheerful for days.$t$,
   'digs', true, '{"stone":3}', 'on', 'everyone', 6)
on conflict (id) do nothing;
