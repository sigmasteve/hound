-- 0466: Fetch Trail's Spring paws and Treat magnet from every kind of
-- Move points, and a run counts as cardio.
--
-- Steve, Dec 2026: "What is needed, move points, for spring paws and treat
-- magnets ... I have 14950 and don't have either ... That's way too much";
-- "Plus my 45 min run which had an avg HR of 153 should have been
-- considered cardio".
--
-- Two things kept them empty on a day of walking and running:
-- * Spring paws came only from strength Move points and the Treat magnet
--   only from cardio Move points, so steps earned neither.
-- * A walk, run or hike is Move points activity 'steps' (rate 0): its
--   steps are its Move points, so move_day_items gives the workout itself
--   0 points and a 45-minute run added nothing to "cardio".
--
-- Now (fetch_gear only; Move points and every other game are unchanged):
-- * cardio for the gear is each counted non-strength workout's points with
--   its own steps added back (`pts + steps`), so a run's steps count as its
--   cardio, and a ride's points are what they were before its steps came off.
-- * every `any_per` (5,000, Admin's; 0 is off) of the day's Move points
--   (steps included) also puts one Spring paws and one Treat magnet in the
--   bag, on top of what strength and cardio earn. Still `gear_max` of each.

alter table public.fetch_config
  add column if not exists any_per int not null default 5000 check (any_per between 0 and 1000000);

create or replace function public.fetch_gear(p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.fetch_config;
  pts int;
  strength int;
  cardio int;
  extra int;
  used jsonb;
  earned jsonb;
  k text;
  out jsonb := '{}'::jsonb;
begin
  select * into c from public.fetch_config where id;
  pts := coalesce((select d.steps from public.daily_step_totals d where d.user_id = p_user and d.day = p_day), 0)
         + public.move_points_day(p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength, cardio
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  extra := case when coalesce(c.any_per, 0) > 0 then pts / c.any_per else 0 end;
  earned := jsonb_build_object(
    'board', least(c.gear_max, pts / c.board_per), 'rocket', least(c.gear_max, pts / c.rocket_per),
    'jump', least(c.gear_max, strength / c.jump_per + extra), 'magnet', least(c.gear_max, cardio / c.magnet_per + extra));
  select jsonb_build_object(
      'board', coalesce(sum((r.gear ->> 'board')::int), 0), 'rocket', coalesce(sum((r.gear ->> 'rocket')::int), 0),
      'jump', coalesce(sum((r.gear ->> 'jump')::int), 0), 'magnet', coalesce(sum((r.gear ->> 'magnet')::int), 0))
    into used from public.fetch_runs r where r.user_id = p_user and r.day = p_day;
  for k in select unnest(array['board', 'rocket', 'jump', 'magnet']) loop
    out := out || jsonb_build_object(k, jsonb_build_object('left', greatest(0, (earned ->> k)::int - (used ->> k)::int), 'earned', (earned ->> k)::int));
  end loop;
  return out || jsonb_build_object('points', pts, 'strength', strength, 'cardio', cardio,
    'per', jsonb_build_object('board', c.board_per, 'rocket', c.rocket_per, 'jump', c.jump_per, 'magnet', c.magnet_per, 'any', coalesce(c.any_per, 0)));
end;
$$;
revoke execute on function public.fetch_gear(uuid, date) from public, anon, authenticated;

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
    elsif k = 'any_per' then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 0 or (p ->> k)::numeric > 1000000 or (p ->> k)::numeric <> floor((p ->> k)::numeric) then
        raise exception 'Enter a whole number of Move points from 0 (off) to 1,000,000.';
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
    any_per = coalesce((p ->> 'any_per')::int, c.any_per),
    speed_start = coalesce((p ->> 'speed_start')::numeric, c.speed_start),
    speed_per100 = coalesce((p ->> 'speed_per100')::numeric, c.speed_per100),
    speed_max = coalesce((p ->> 'speed_max')::numeric, c.speed_max),
    updated_at = now()
  where c.id;
end;
$$;

revoke execute on function public.admin_set_fetch_config(jsonb) from public, anon;
grant execute on function public.admin_set_fetch_config(jsonb) to authenticated;

-- Admin's Fetch Trail card reads the new rate.
create or replace function public.admin_fetch_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
  c public.fetch_config;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.fetch_config where id;
  return jsonb_build_object(
    'config', jsonb_build_object('enabled', c.enabled, 'board_per', c.board_per, 'rocket_per', c.rocket_per, 'jump_per', c.jump_per, 'magnet_per', c.magnet_per, 'any_per', c.any_per,
                                 'speed_start', c.speed_start, 'speed_per100', c.speed_per100, 'speed_max', c.speed_max,
                                 'treats_per_bone', c.treats_per_bone, 'treats_day_cap', c.treats_day_cap),
    -- 0344: the Treat jar: treats banked and spent, by how many, and what they bought.
    'jar', jsonb_build_object(
      'banked', (select coalesce(sum(least(b.t, c.treats_day_cap)), 0) from (select max(r.treats) as t from public.fetch_runs r
                  where r.finished_at is not null and coalesce(r.treats, 0) > 0 and not public.is_test_account(r.user_id) group by r.user_id, r.day) b),
      'spent', (select coalesce(sum(j.spent), 0) from public.fetch_jar j where not public.is_test_account(j.user_id)),
      'spenders', (select count(*) from public.fetch_jar j where j.spent > 0 and not public.is_test_account(j.user_id)),
      'bought_treats', (select count(*) from public.fetch_owned o where o.treats > 0 and not public.is_test_account(o.user_id)),
      'bought_bones', (select count(*) from public.fetch_owned o where o.bones > 0 and not public.is_test_account(o.user_id)),
      'bought_treats_7d', (select count(*) from public.fetch_owned o where o.treats > 0 and o.created_at >= since and not public.is_test_account(o.user_id))),
    -- The dog doors this week: each kind run through, squirrels caught, and by how many people.
    'doors_7d', (select jsonb_build_object(
                   'skip', coalesce(sum((r.doors ->> 'skip')::int), 0), 'room', coalesce(sum((r.doors ->> 'room')::int), 0),
                   'squirrel', coalesce(sum((r.doors ->> 'squirrel')::int), 0), 'caught', coalesce(sum((r.doors ->> 'caught')::int), 0),
                   'people', count(distinct r.user_id) filter (where r.doors <> '{}'::jsonb))
                 from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    -- 0338: the power-ups picked up this week, the crashes a Shield saved,
    -- and by how many people.
    'powers_7d', (select jsonb_build_object(
                   'double', coalesce(sum((r.powers ->> 'double')::int), 0), 'slow', coalesce(sum((r.powers ->> 'slow')::int), 0),
                   'shield', coalesce(sum((r.powers ->> 'shield')::int), 0), 'saved', coalesce(sum((r.powers ->> 'saved')::int), 0),
                   'people', count(distinct r.user_id) filter (where r.powers <> '{}'::jsonb))
                 from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'tried', (select count(distinct r.user_id) from public.fetch_runs r where not public.is_test_account(r.user_id)),
    'people_7d', (select count(distinct r.user_id) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'runs_7d', (select count(*) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'avg_meters_7d', (select coalesce(round(avg(r.meters)), 0) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'best_meters_7d', (select coalesce(max(r.meters), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'avg_score_7d', (select coalesce(round(avg(r.score)), 0) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'best_score_7d', (select coalesce(max(r.score), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'golden_7d', (select coalesce(sum(r.golden), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'golden_people_7d', (select count(distinct r.user_id) from public.fetch_runs r where r.started_at >= since and r.golden > 0 and not public.is_test_account(r.user_id)),
    'golden_bones_7d', (select coalesce(sum(r.golden_bones), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'golden_extra_meters_7d', (select coalesce(round(avg(r.meters) filter (where r.golden > 0) - avg(r.meters) filter (where r.golden = 0)), 0)
                                 from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'packs_open_7d', (select count(*) from public.fetch_events e where e.event = 'packs_open' and e.created_at >= since),
    'packs_bought_7d', (select count(*) from public.fetch_events e where e.event = 'pack_bought' and e.created_at >= since),
    'gear_7d', (select jsonb_build_object(
                  'board', coalesce(sum((r.gear ->> 'board')::int), 0), 'rocket', coalesce(sum((r.gear ->> 'rocket')::int), 0),
                  'jump', coalesce(sum((r.gear ->> 'jump')::int), 0), 'magnet', coalesce(sum((r.gear ->> 'magnet')::int), 0))
                from public.fetch_runs r where r.started_at >= since),
    'shop_bones_7d', (select coalesce(sum(o.bones), 0) from public.fetch_owned o where o.created_at >= since),
    'shop_top', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'owners', x.n) order by x.n desc)
                          from (select i.name, count(*) as n from public.fetch_owned o join public.fetch_items i on i.id = o.item_id
                                group by i.name order by count(*) desc limit 6) x), '[]'::jsonb));
end;
$$;
revoke execute on function public.admin_fetch_overview() from public, anon;
grant execute on function public.admin_fetch_overview() to authenticated;
