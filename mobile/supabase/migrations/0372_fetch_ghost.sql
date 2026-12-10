-- 0372: Fetch Trail's ghost mode (Steve, Dec 2026: "Build out ghost mode in
-- Fetch trail with a friend").
--
-- Race a friend's run, or your own best: their hound runs beside yours as a
-- see-through ghost, on the very same trail. The phone does the trail and
-- the ghost (src/fetchTrail/ghost.ts); the server keeps what that needs and
-- what came of it:
--
--   fetch_runs.seed      the trail the run ran: where the rows and dog doors
--                        are, and what's in them, come from it and the
--                        distance only
--   fetch_runs.trace     where the hound was through the run: a sample every
--                        0.3 s of run time, [centiseconds, decimeters, lane x
--                        in cm, treats so far, flags], flat; kept for each
--                        person's best run each day (14 days), runs that beat
--                        a ghost (14 days) and their best ever
--   fetch_runs.ghost_of  the run this one raced, and ghost_won whether it
--                        scored more
--
--   fetch_run_finish(..., p_seed, p_trace, p_ghost)   the run's seed and
--                        trace, and the ghost it raced (yours or a friend's;
--                        the race runs on the ghost's seed). Beating a
--                        friend's ghost tells them ("Sam beat your ghost on
--                        Fetch Trail"), once a day, through board_push and
--                        their Move board & Fetch Trail switch, while
--                        fetch_config.ghost_push is on (Admin)
--   fetch_ghosts(day)    the ghosts you can race: your best, your friends'
--                        best today and best ever, and whoever beat your
--                        ghost lately ("race back")
--   fetch_ghost(run)     one ghost to race: its seed, trace, numbers and
--                        hound
--   admin_fetch_ghost_overview()   Admin → Overview → Hound → Fetch Trail
--
-- Run this once, after 0371, in the SQL Editor. Old phones send no trace and
-- run as before; their runs aren't ghosts.

alter table public.fetch_runs add column if not exists seed int;
alter table public.fetch_runs add column if not exists trace jsonb;
alter table public.fetch_runs add column if not exists ghost_of uuid references public.fetch_runs (id) on delete set null;
alter table public.fetch_runs add column if not exists ghost_won boolean;
create index if not exists fetch_runs_ghost_of on public.fetch_runs (ghost_of) where ghost_of is not null;
create index if not exists fetch_runs_traced on public.fetch_runs (user_id, score desc) where trace is not null;

alter table public.fetch_config add column if not exists ghost_push boolean not null default true;

-- The ghost push joins the Move board's and Fetch Trail's (0359) log.
alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in ('passed', 'morning', 'trail', 'ghost'));

-- A trace the phone sent, if it's sound: a flat list of whole numbers, five
-- to a sample, times rising, no further than the run went and no longer than
-- it lasted. Anything else is dropped (the run still counts).
create or replace function public.fetch_trace_ok(p_trace jsonb, p_meters int, p_secs numeric)
returns boolean
language plpgsql
immutable
as $$
declare
  n int;
  last_cs numeric;
  last_dm numeric;
begin
  if p_trace is null or jsonb_typeof(p_trace) <> 'array' then return false; end if;
  n := jsonb_array_length(p_trace);
  if n < 10 or n > 20000 or n % 5 <> 0 then return false; end if;
  if exists (select 1 from jsonb_array_elements(p_trace) e where jsonb_typeof(e) <> 'number') then return false; end if;
  last_cs := (p_trace ->> (n - 5))::numeric;
  last_dm := (p_trace ->> (n - 4))::numeric;
  if last_cs > p_secs * 100 + 500 or last_dm > p_meters * 10 + 30 then return false; end if;
  return not exists (
    select 1 from generate_series(5, n - 5, 5) i
    where (p_trace ->> i)::numeric < (p_trace ->> (i - 5))::numeric);
end;
$$;
revoke execute on function public.fetch_trace_ok(jsonb, int, numeric) from public, anon, authenticated;

-- Who may race whose run: your own, and your friends'.
create or replace function public.fetch_ghost_visible(p_viewer uuid, p_owner uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select p_viewer = p_owner or public.board_are_friends(p_viewer, p_owner);
$$;
revoke execute on function public.fetch_ghost_visible(uuid, uuid) from public, anon, authenticated;

drop function if exists public.fetch_run_finish(uuid, int, int, text, jsonb, jsonb);
create or replace function public.fetch_run_finish(p_run uuid, p_meters int, p_treats int, p_crash text, p_doors jsonb default '{}'::jsonb,
                                                   p_powers jsonb default '{}'::jsonb, p_seed int default null, p_trace jsonb default null,
                                                   p_ghost uuid default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.fetch_runs := public.fetch_open_run(p_run);
  secs numeric := extract(epoch from (now() - r.started_at));
  dn int := least(greatest(coalesce((p_doors ->> 'skip')::int, 0) + coalesce((p_doors ->> 'room')::int, 0) + coalesce((p_doors ->> 'squirrel')::int, 0), 0),
                  1 + (secs * 26 + 30)::int / 200);
  sk int := least(greatest(coalesce((p_doors ->> 'skip')::int, 0), 0), dn);
  rm int := least(greatest(coalesce((p_doors ->> 'room')::int, 0), 0), dn - sk);
  sq int := least(greatest(coalesce((p_doors ->> 'squirrel')::int, 0), 0), dn - sk - rm);
  ca int := least(greatest(coalesce((p_doors ->> 'caught')::int, 0), 0), sq);
  pn int;
  pd int;
  ps int;
  ph int;
  pv int;
  m int;
  t int;
  s int;
  best int;
  g public.fetch_runs;
  won boolean;
  v_seed int := case when p_seed > 0 then p_seed end;
  cfg public.fetch_config;
begin
  m := least(greatest(coalesce(p_meters, 0), 0), (secs * 26 + 30 + 150 * sk)::int);
  -- Power-ups: one per 200 m at most, then each kind within what's left.
  pn := 1 + m / 200;
  pd := least(greatest(coalesce((p_powers ->> 'double')::int, 0), 0), pn);
  ps := least(greatest(coalesce((p_powers ->> 'slow')::int, 0), 0), pn - pd);
  ph := least(greatest(coalesce((p_powers ->> 'shield')::int, 0), 0), pn - pd - ps);
  pv := least(greatest(coalesce((p_powers ->> 'saved')::int, 0), 0), ph);
  t := least(greatest(coalesce(p_treats, 0), 0), m / 2 + 30 + 200 * rm + 25 * ca + 100 * pd);
  -- The ghost it raced: a finished run of yours or a friend's, not itself;
  -- the race ran on its trail.
  if p_ghost is not null then
    select * into g from public.fetch_runs x where x.id = p_ghost and x.finished_at is not null and x.id <> r.id;
    if g.id is not null and public.fetch_ghost_visible(r.user_id, g.user_id) then
      v_seed := coalesce(g.seed, v_seed);
    else
      g := null;
    end if;
  end if;
  update public.fetch_runs set finished_at = now(), meters = m, treats = t,
    doors = case when sk + rm + sq > 0 then jsonb_build_object('skip', sk, 'room', rm, 'squirrel', sq, 'caught', ca) else '{}'::jsonb end,
    powers = case when pd + ps + ph > 0 then jsonb_build_object('double', pd, 'slow', ps, 'shield', ph, 'saved', pv) else '{}'::jsonb end,
    crash = case when p_crash in ('log', 'bush', 'fence', 'root', 'quit') then p_crash else 'quit' end,
    seed = v_seed,
    trace = case when v_seed is not null and public.fetch_trace_ok(p_trace, m, secs) then p_trace end,
    ghost_of = g.id
  where id = r.id
    returning score into s;
  if g.id is not null then
    won := s > coalesce(g.score, 0);
    update public.fetch_runs set ghost_won = won where id = r.id;
    -- Beating a friend's ghost tells them, so they can race back.
    select * into cfg from public.fetch_config where id;
    if won and g.user_id <> r.user_id and coalesce(cfg.ghost_push, true) then
      begin
        perform public.board_push(g.user_id, 'ghost',
          public.board_name(g.user_id, r.user_id) || ' beat your ghost on Fetch Trail',
          'By ' || to_char(s - coalesce(g.score, 0), 'FM999,999,999') || ' on your ' || to_char(coalesce(g.score, 0), 'FM999,999,999') || ' run. Race theirs back?',
          jsonb_build_object('type', 'fetch_trail', 'ghost', r.id));
      exception when others then
        null;
      end;
    end if;
  end if;
  -- Keep the traces worth racing: each day's best (14 days), the runs that
  -- beat a ghost (14 days) and the best ever.
  update public.fetch_runs x set trace = null
  where x.user_id = r.user_id and x.trace is not null
    and x.id <> coalesce((select y.id from public.fetch_runs y where y.user_id = r.user_id and y.trace is not null
                          order by y.score desc nulls last, y.finished_at limit 1), x.id)
    and (x.day < r.day - 14
         or (not coalesce(x.ghost_won, false)
             and exists (select 1 from public.fetch_runs y where y.user_id = x.user_id and y.day = x.day and y.trace is not null and y.id <> x.id
                           and (y.score > x.score or (y.score = x.score and y.finished_at < x.finished_at)))));
  select max(x.score) into best from public.fetch_runs x where x.user_id = r.user_id and x.day = r.day and x.finished_at is not null;
  return jsonb_build_object('meters', m, 'treats', t, 'score', s, 'best', best, 'new_best', s >= best and s > 0,
    'ghost', case when g.id is not null then jsonb_build_object('won', won, 'score', g.score, 'by', s - coalesce(g.score, 0)) end);
end;
$$;
revoke execute on function public.fetch_run_finish(uuid, int, int, text, jsonb, jsonb, int, jsonb, uuid) from public, anon;
grant execute on function public.fetch_run_finish(uuid, int, int, text, jsonb, jsonb, int, jsonb, uuid) to authenticated;

-- A ghost row for the list.
create or replace function public.fetch_ghost_row(p_viewer uuid, x public.fetch_runs, p_kind text)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('run', x.id, 'user_id', x.user_id, 'me', x.user_id = p_viewer, 'name', public.board_name(p_viewer, x.user_id),
    'hound', (select k.name from public.kennels k where k.user_id = x.user_id),
    'kind', p_kind, 'score', x.score, 'meters', x.meters, 'treats', x.treats, 'day', x.day,
    'tries', (select count(*) from public.fetch_runs y where y.user_id = p_viewer and y.ghost_of = x.id and y.finished_at is not null),
    'beaten', exists (select 1 from public.fetch_runs y where y.user_id = p_viewer and y.ghost_of = x.id and y.ghost_won));
$$;
revoke execute on function public.fetch_ghost_row(uuid, public.fetch_runs, text) from public, anon, authenticated;

-- The ghosts you can race: who beat yours lately (race back), your friends'
-- best today and best ever, and your own best.
create or replace function public.fetch_ghosts(p_local_date date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date;
  v_back jsonb;
  v_today jsonb;
  v_ever jsonb;
  v_mine jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  d := coalesce(p_local_date, current_date);
  -- Friends' runs that beat your ghost in the last 7 days, newest first, one each.
  select coalesce(jsonb_agg(z.j order by z.at desc), '[]'::jsonb) into v_back from (
    select distinct on (x.user_id) public.fetch_ghost_row(me, x, 'back') || jsonb_build_object('by', x.score - g.score) as j, x.finished_at as at
    from public.fetch_runs x join public.fetch_runs g on g.id = x.ghost_of
    where g.user_id = me and x.user_id <> me and x.ghost_won and x.trace is not null
      and x.finished_at > now() - interval '7 days' and public.board_are_friends(me, x.user_id)
    order by x.user_id, x.finished_at desc) z;
  -- Each friend's best run today, best first.
  select coalesce(jsonb_agg(z.j order by z.score desc), '[]'::jsonb) into v_today from (
    select distinct on (x.user_id) public.fetch_ghost_row(me, x, 'today') as j, x.score
    from public.fetch_runs x
    where x.day = d and x.user_id <> me and x.trace is not null and public.board_are_friends(me, x.user_id)
    order by x.user_id, x.score desc, x.finished_at) z;
  -- Each friend's best ever (when it isn't today's), best first, 20 at most.
  select coalesce(jsonb_agg(z.j order by z.score desc), '[]'::jsonb) into v_ever from (
    select * from (
      select distinct on (x.user_id) public.fetch_ghost_row(me, x, 'best') as j, x.score, x.day
      from public.fetch_runs x
      where x.user_id <> me and x.trace is not null and public.board_are_friends(me, x.user_id)
      order by x.user_id, x.score desc, x.finished_at) b
    where b.day <> d order by b.score desc limit 20) z;
  -- Your own best today and best ever.
  select coalesce(jsonb_agg(z.j), '[]'::jsonb) into v_mine from (
    (select public.fetch_ghost_row(me, x, 'mine_best') as j from public.fetch_runs x
     where x.user_id = me and x.trace is not null order by x.score desc, x.finished_at limit 1)
    union all
    (select public.fetch_ghost_row(me, x, 'mine_today') from public.fetch_runs x
     where x.user_id = me and x.day = d and x.trace is not null
       and x.id <> (select y.id from public.fetch_runs y where y.user_id = me and y.trace is not null order by y.score desc, y.finished_at limit 1)
     order by x.score desc, x.finished_at limit 1)) z;
  return jsonb_build_object('back', v_back, 'today', v_today, 'best', v_ever, 'mine', v_mine,
    'friends', (select count(*) from public.friendships f where f.status = 'accepted' and me in (f.requester_id, f.recipient_id)));
end;
$$;
revoke execute on function public.fetch_ghosts(date) from public, anon;
grant execute on function public.fetch_ghosts(date) to authenticated;

-- One ghost to race: its trail (seed), its trace, its numbers and its hound.
create or replace function public.fetch_ghost(p_run uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  x public.fetch_runs;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into x from public.fetch_runs r where r.id = p_run and r.finished_at is not null;
  if x.id is null or x.trace is null or x.seed is null or not public.fetch_ghost_visible(me, x.user_id) then
    raise exception 'That ghost has gone. Pick another.';
  end if;
  return public.fetch_ghost_row(me, x, case when x.user_id = me then 'mine' else 'friend' end)
    || jsonb_build_object('seed', x.seed, 'trace', x.trace,
      'look', (select jsonb_build_object('coat_id', k.coat_id, 'breed_id', k.breed_id, 'ears', k.ears, 'neck_id', k.neck_id)
               from public.kennels k where k.user_id = x.user_id));
end;
$$;
revoke execute on function public.fetch_ghost(uuid) from public, anon;
grant execute on function public.fetch_ghost(uuid) to authenticated;

create or replace function public.admin_set_fetch_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
  cfg public.fetch_config;
begin
  if not coalesce((select pr.is_admin from public.profiles pr where pr.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  for k in select jsonb_object_keys(p) loop
    if k in ('enabled', 'ghost_push') then
      if jsonb_typeof(p -> k) <> 'boolean' then raise exception 'On or off.'; end if;
    elsif k in ('board_per', 'rocket_per', 'jump_per', 'magnet_per') then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 1 or (p ->> k)::numeric > 1000000 or (p ->> k)::numeric <> floor((p ->> k)::numeric) then
        raise exception 'Enter a whole number of Move points from 1 to 1,000,000.';
      end if;
    elsif k = 'treats_day_cap' then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 1 or (p ->> k)::numeric > 100000 or (p ->> k)::numeric <> floor((p ->> k)::numeric) then
        raise exception 'The daily cap is a whole number of treats from 1 to 100,000.';
      end if;
    elsif k = 'treats_per_bone' then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 0.1 or (p ->> k)::numeric > 100 then
        raise exception 'Treats per Bone is 0.1 to 100.';
      end if;
    elsif k in ('speed_start', 'speed_per100', 'speed_max') then
      if jsonb_typeof(p -> k) <> 'number' then raise exception 'Enter a number.'; end if;
    else
      raise exception 'Unknown setting %.', k;
    end if;
  end loop;
  select * into cfg from public.fetch_config where id;
  if coalesce((p ->> 'speed_start')::numeric, cfg.speed_start) not between 4 and 15 then
    raise exception 'The starting speed is 4 to 15 meters a second.';
  end if;
  if coalesce((p ->> 'speed_per100')::numeric, cfg.speed_per100) not between 0 and 3 then
    raise exception 'Faster by 0 to 3 meters a second every 100 m.';
  end if;
  if coalesce((p ->> 'speed_max')::numeric, cfg.speed_max) not between coalesce((p ->> 'speed_start')::numeric, cfg.speed_start) and 22 then
    raise exception 'The top speed is from the starting speed up to 22 meters a second.';
  end if;
  update public.fetch_config c set
    enabled = coalesce((p ->> 'enabled')::boolean, c.enabled),
    ghost_push = coalesce((p ->> 'ghost_push')::boolean, c.ghost_push),
    board_per = coalesce((p ->> 'board_per')::int, c.board_per),
    treats_per_bone = coalesce((p ->> 'treats_per_bone')::numeric, c.treats_per_bone),
    treats_day_cap = coalesce((p ->> 'treats_day_cap')::int, c.treats_day_cap),
    rocket_per = coalesce((p ->> 'rocket_per')::int, c.rocket_per),
    jump_per = coalesce((p ->> 'jump_per')::int, c.jump_per),
    magnet_per = coalesce((p ->> 'magnet_per')::int, c.magnet_per),
    speed_start = coalesce((p ->> 'speed_start')::numeric, c.speed_start),
    speed_per100 = coalesce((p ->> 'speed_per100')::numeric, c.speed_per100),
    speed_max = coalesce((p ->> 'speed_max')::numeric, c.speed_max),
    updated_at = now()
  where c.id;
end;
$$;


-- ── Admin ──

create or replace function public.admin_fetch_ghost_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with races as (
      select x.user_id, x.ghost_won, x.finished_at, g.user_id as owner
      from public.fetch_runs x join public.fetch_runs g on g.id = x.ghost_of
      where x.finished_at is not null and not public.is_test_account(x.user_id))
    select jsonb_build_object(
      'push_on', coalesce((select c.ghost_push from public.fetch_config c where c.id), true),
      'tried', (select count(distinct user_id) from races),
      'races', (select count(*) from races),
      'racers_7d', (select count(distinct user_id) from races where finished_at >= since),
      'races_7d', (select count(*) from races where finished_at >= since),
      'friend_races_7d', (select count(*) from races where finished_at >= since and owner <> user_id),
      'own_races_7d', (select count(*) from races where finished_at >= since and owner = user_id),
      'wins_7d', (select count(*) from races where finished_at >= since and ghost_won),
      'friend_wins_7d', (select count(*) from races where finished_at >= since and ghost_won and owner <> user_id),
      -- Racing back: a race against someone who'd beaten your ghost first.
      'race_backs_7d', (select count(*) from public.fetch_runs x join public.fetch_runs g on g.id = x.ghost_of
                        where x.finished_at >= since and g.ghost_of is not null and g.ghost_won
                          and exists (select 1 from public.fetch_runs h where h.id = g.ghost_of and h.user_id = x.user_id)
                          and not public.is_test_account(x.user_id)),
      'pushes_7d', (select count(*) from public.daily_push_log l where l.kind = 'ghost' and l.sent_at >= since),
      'push_opens_7d', (select count(*) from public.daily_push_log l where l.kind = 'ghost' and l.sent_at >= since and l.opened_at is not null),
      'traced_runs_7d', (select count(*) from public.fetch_runs x where x.finished_at >= since and x.seed is not null and not public.is_test_account(x.user_id)),
      'runs_7d', (select count(*) from public.fetch_runs x where x.finished_at >= since and not public.is_test_account(x.user_id)),
      'top', coalesce((select jsonb_agg(jsonb_build_object('name', public.golf_name(z.owner), 'races', z.n) order by z.n desc)
                       from (select owner, count(*) as n from races where finished_at >= since and owner <> user_id
                             group by owner order by count(*) desc limit 5) z), '[]'::jsonb))
  );
end;
$$;
revoke execute on function public.admin_fetch_ghost_overview() from public, anon;
grant execute on function public.admin_fetch_ghost_overview() to authenticated;
