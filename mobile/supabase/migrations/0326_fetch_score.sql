-- 0326: Fetch Trail's score (Steve, Dec 2026: "a score - that takes into
-- account meters travels, treats collected, and time/distance traversed").
--
-- The trail speeds up the further you go, so each meter is worth more the
-- longer you last: ×1 at the start, rising evenly to ×3 at 2 km, ×3 after.
-- That's the meters' points, added up meter by meter:
--   up to 2,000 m:  m + m² / 2000      (1 km is 1,500; 2 km is 4,000)
--   past 2,000 m:   4,000 + 3 × (m − 2,000)
-- plus 5 a treat (a stick is 5 treats, so 25). Golden Bones keep a run going,
-- so their meters and treats count like any others; the board still shows
-- how many a run used.
--
-- The phone works out the same score live (`fetchScore` in
-- src/fetchTrail/score.ts): change the two together. Today's board and your
-- best today rank by score now, not meters.

alter table public.fetch_runs add column if not exists score int;

create or replace function public.fetch_score(p_meters int, p_treats int)
returns int
language sql
immutable
set search_path = public
as $$
  select (case
            when greatest(coalesce(p_meters, 0), 0) <= 2000
              then greatest(coalesce(p_meters, 0), 0) + greatest(coalesce(p_meters, 0), 0)::numeric ^ 2 / 2000
            else 4000 + 3 * (p_meters - 2000)
          end + 5 * greatest(coalesce(p_treats, 0), 0))::int;
$$;
revoke execute on function public.fetch_score(int, int) from public, anon, authenticated;

update public.fetch_runs set score = public.fetch_score(meters, treats) where finished_at is not null and score is null;
create index if not exists fetch_runs_day_score on public.fetch_runs (day, score desc);

-- fetch_run_start ends a run left open as a quit; give it its score too.
create or replace function public.fetch_runs_score()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.finished_at is not null then
    new.score := public.fetch_score(new.meters, new.treats);
  end if;
  return new;
end;
$$;
revoke execute on function public.fetch_runs_score() from public, anon, authenticated;
drop trigger if exists fetch_runs_score on public.fetch_runs;
create trigger fetch_runs_score before insert or update of finished_at, meters, treats on public.fetch_runs
  for each row execute function public.fetch_runs_score();

-- ── What the screen reads: best and board by score ──

create or replace function public.fetch_state(p_local_date date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.fetch_caller(p_local_date);
  c public.fetch_config;
  eq public.fetch_equipped;
begin
  select * into c from public.fetch_config where id;
  insert into public.fetch_equipped (user_id) values (me) on conflict do nothing;
  select * into eq from public.fetch_equipped where user_id = me;
  return jsonb_build_object(
    'enabled', c.enabled,
    'gear', public.fetch_gear(me, p_local_date),
    'golden_prices', to_jsonb(c.golden_prices),
    'bones', (select p.bones_balance from public.profiles p where p.id = me),
    'best', (select jsonb_build_object('score', r.score, 'meters', r.meters, 'treats', r.treats, 'golden', r.golden) from public.fetch_runs r
             where r.user_id = me and r.day = p_local_date and r.finished_at is not null order by r.score desc, r.meters desc limit 1),
    'runs_today', (select count(*) from public.fetch_runs r where r.user_id = me and r.day = p_local_date and r.finished_at is not null),
    -- Today's best run per person by score, with its meters, treats and the
    -- Golden Bones it used.
    'board', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'name', b.name, 'score', b.score, 'meters', b.meters, 'treats', b.treats,
                                          'golden', b.golden, 'me', b.user_id = me) order by b.score desc, b.meters desc)
      from (
        select * from (
          select distinct on (r.user_id) r.user_id, r.score, r.meters, r.treats, r.golden,
                 coalesce(nullif(p.username, ''), nullif(p.name, ''), 'A hound') as name
          from public.fetch_runs r join public.profiles p on p.id = r.user_id
          where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)
          order by r.user_id, r.score desc, r.meters desc
        ) d order by d.score desc, d.meters desc limit 10
      ) b), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category', i.category, 'name', i.name, 'price', i.price, 'seasonal', i.seasonal,
                         'owned', i.price = 0 or exists (select 1 from public.fetch_owned o where o.user_id = me and o.item_id = i.id)) order by i.category, i.sort)
                       from public.fetch_items i), '[]'::jsonb),
    'equipped', jsonb_build_object('board', eq.board, 'rocket', eq.rocket, 'trail', eq.trail, 'extra', eq.extra));
end;
$$;
revoke execute on function public.fetch_state(date) from public, anon;
grant execute on function public.fetch_state(date) to authenticated;

-- The run ends: its distance and treats checked against the time it ran
-- (as 0325), and its score; a new best is by score.
create or replace function public.fetch_run_finish(p_run uuid, p_meters int, p_treats int, p_crash text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.fetch_runs := public.fetch_open_run(p_run);
  secs numeric := extract(epoch from (now() - r.started_at));
  m int;
  t int;
  s int;
  best int;
begin
  m := least(greatest(coalesce(p_meters, 0), 0), (secs * 26 + 30)::int);
  t := least(greatest(coalesce(p_treats, 0), 0), m / 2 + 30);
  update public.fetch_runs set finished_at = now(), meters = m, treats = t,
    crash = case when p_crash in ('log', 'bush', 'quit') then p_crash else 'quit' end where id = r.id
    returning score into s;
  select max(x.score) into best from public.fetch_runs x where x.user_id = r.user_id and x.day = r.day and x.finished_at is not null;
  return jsonb_build_object('meters', m, 'treats', t, 'score', s, 'best', best, 'new_best', s >= best and s > 0);
end;
$$;
revoke execute on function public.fetch_run_finish(uuid, int, int, text) from public, anon;
grant execute on function public.fetch_run_finish(uuid, int, int, text) to authenticated;

-- ── Admin: the week's average and best score ──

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
    'config', jsonb_build_object('enabled', c.enabled, 'board_per', c.board_per, 'rocket_per', c.rocket_per, 'jump_per', c.jump_per, 'magnet_per', c.magnet_per),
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
