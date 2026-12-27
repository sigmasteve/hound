-- 0487: Free play in the hound game (Steve, Dec 2026: "I like the Free play").
-- Today's puzzle is one deal for everyone and starts fresh each day; Free play
-- takes every reshuffled deal and keeps each person's best ever, so nobody
-- beats today's board by reshuffling until an easy deal comes. Works for every
-- level.
--
--   hg_submit_free(...)   a reshuffled round: hg_submit_score's parameters and
--                         answer, any deal, against the Free play board.
--   hg_board(..., 'free') the Free play board, Top or Friends. 'day' and 'all'
--                         stay today's puzzle only.
--   hg_levels(day)        also has best_free, your best in Free play.
--   admin_hg_overview()   counts Free play on its own.
--
-- Nothing else changes for the game: the same names, parameters and answers.
-- Each board has its own 200 runs a day. Run this once, after 0486, in the SQL
-- Editor.

alter table game.scores add column if not exists free boolean not null default false;
create index if not exists game_scores_free on game.scores (level_id, user_id, score desc) where free;

create or replace function public.hg_levels(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  d date := public.hg_day(p_day);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'seed', public.hg_seed(l.id, d),
        'daily', l.seed is null, 'moves', l.moves,
        'best', (select max(s.score) from game.scores s where s.user_id = auth.uid() and s.level_id = l.id and s.day = d and not s.free),
        'best_ever', (select max(s.score) from game.scores s where s.user_id = auth.uid() and s.level_id = l.id and not s.free),
        'best_free', (select max(s.score) from game.scores s where s.user_id = auth.uid() and s.level_id = l.id and s.free))
      order by l.sort, l.id)
    from game.levels l where l.enabled), '[]'::jsonb);
end;
$$;
revoke execute on function public.hg_levels(date) from public, anon;
grant execute on function public.hg_levels(date) to authenticated;

-- Both boards' submit. For Free play "best", "new_best" and "place" are of all
-- time; for today's puzzle, of the day.
create or replace function public.hg_save(
  p_free boolean, p_run uuid, p_level text, p_day date, p_seed bigint, p_score int, p_moves_left int, p_seconds int, p_won boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  l game.levels%rowtype;
  v_sent game.scores%rowtype;
  v_before int;
  v_best int;
  v_place int;
begin
  if p_run is null then
    raise exception 'That score has no run.';
  end if;
  select * into l from game.levels x where x.id = p_level and x.enabled;
  if not found then
    raise exception 'That level isn''t open.';
  end if;
  if p_free then
    if p_seed is null or p_seed not between 1 and 4294967295 then
      raise exception 'That isn''t a deal.';
    end if;
  elsif p_seed is distinct from public.hg_seed(l.id, d) then
    raise exception 'That isn''t today''s deal.';
  end if;
  if p_score is null or p_score < 0 or p_score > l.max_score
     or p_moves_left is null or p_moves_left < 0 or p_moves_left >= l.moves
     or p_seconds is null or p_seconds < l.min_seconds or p_seconds > 86400
     or p_won is null then
    raise exception 'That score doesn''t add up.';
  end if;
  -- One at a time a person, so the day's limit and the best hold.
  perform pg_advisory_xact_lock(hashtext('hg_score'), hashtext(me::text));
  select * into v_sent from game.scores s where s.user_id = me and s.run_id = p_run;
  if found and (v_sent.free <> p_free or v_sent.level_id <> l.id) then
    raise exception 'That run is already on another board.';
  end if;
  select max(s.score) into v_before from game.scores s
  where s.user_id = me and s.level_id = l.id and s.free = p_free and (p_free or s.day = d) and s.run_id <> p_run;
  if v_sent.id is null then
    if (select count(*) from game.scores s where s.user_id = me and s.free = p_free and s.at > now() - interval '1 day') >= 200 then
      raise exception 'That''s plenty for one day. Come back tomorrow.';
    end if;
    insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won, free)
    values (me, p_run, l.id, d, p_seed, p_score, p_moves_left, p_seconds, p_won, p_free);
  end if;
  select max(s.score) into v_best from game.scores s
  where s.user_id = me and s.level_id = l.id and s.free = p_free and (p_free or s.day = d);
  if not public.is_test_account(me) then
    select 1 + count(*) into v_place from (
      select s.user_id from game.scores s
      where s.level_id = l.id and s.free = p_free and (p_free or s.day = d)
        and s.user_id <> me and not public.is_test_account(s.user_id)
      group by s.user_id having max(s.score) > v_best) o;
  end if;
  return jsonb_build_object('best', v_best, 'new_best', v_best > coalesce(v_before, -1), 'place', v_place);
end;
$$;
revoke execute on function public.hg_save(boolean, uuid, text, date, bigint, int, int, int, boolean) from public, anon, authenticated;

-- Today's puzzle, as before.
create or replace function public.hg_submit_score(
  p_run uuid, p_level text, p_day date, p_seed bigint, p_score int, p_moves_left int, p_seconds int, p_won boolean)
returns jsonb
language sql
security definer set search_path = public
as $$
  select public.hg_save(false, p_run, p_level, p_day, p_seed, p_score, p_moves_left, p_seconds, p_won);
$$;
revoke execute on function public.hg_submit_score(uuid, text, date, bigint, int, int, int, boolean) from public, anon;
grant execute on function public.hg_submit_score(uuid, text, date, bigint, int, int, int, boolean) to authenticated;

-- A reshuffled round.
create or replace function public.hg_submit_free(
  p_run uuid, p_level text, p_day date, p_seed bigint, p_score int, p_moves_left int, p_seconds int, p_won boolean)
returns jsonb
language sql
security definer set search_path = public
as $$
  select public.hg_save(true, p_run, p_level, p_day, p_seed, p_score, p_moves_left, p_seconds, p_won);
$$;
revoke execute on function public.hg_submit_free(uuid, text, date, bigint, int, int, int, boolean) from public, anon;
grant execute on function public.hg_submit_free(uuid, text, date, bigint, int, int, int, boolean) to authenticated;

-- p_scope 'top' or 'friends'; p_period 'day' or 'all' (today's puzzle), or
-- 'free' (each person's best Free play run ever).
create or replace function public.hg_board(p_level text, p_day date, p_scope text default 'top', p_period text default 'day')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
begin
  if p_scope not in ('top', 'friends') or p_period not in ('day', 'all', 'free') then
    raise exception 'No such board.';
  end if;
  return (
    with best as (
      select distinct on (s.user_id) s.user_id, s.score, s.moves_left, s.seconds, s.day, s.at
      from game.scores s
      where s.level_id = p_level and s.free = (p_period = 'free') and (p_period <> 'day' or s.day = d)
        and not public.is_test_account(s.user_id)
        and (p_scope = 'top' or s.user_id = me or public.board_are_friends(me, s.user_id))
        and not public.social_blocked(me, s.user_id)
      order by s.user_id, s.score desc, s.at
    ),
    ranked as (
      select b.*, rank() over (order by b.score desc) as place,
        row_number() over (order by b.score desc, b.at, b.user_id) as n
      from best b
    )
    select jsonb_build_object(
      'players', (select count(*) from ranked),
      'rows', coalesce((select jsonb_agg(public.hg_row(me, r.user_id, r.place, r.score, r.moves_left, r.seconds, r.day) order by r.n)
        from ranked r where r.n <= 100), '[]'::jsonb),
      'you', (select public.hg_row(me, r.user_id, r.place, r.score, r.moves_left, r.seconds, r.day) from ranked r where r.user_id = me))
  );
end;
$$;
revoke execute on function public.hg_board(text, date, text, text) from public, anon;
grant execute on function public.hg_board(text, date, text, text) to authenticated;

-- A level's runs, wins, average and best are today's puzzle; Free play's are
-- beside them.
create or replace function public.admin_hg_overview()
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
    with pl as (select g.*, (p.last_active_at is not null) as opened_hound
                from game.players g join public.profiles p on p.id = g.user_id where not p.is_test),
    sc as (select s.* from game.scores s where not public.is_test_account(s.user_id))
    select jsonb_build_object(
      'players', (select count(*) from pl),
      'today', (select count(*) from pl where last_at > now() - interval '1 day'),
      'week', (select count(*) from pl where last_at > now() - interval '7 days'),
      'made_here', (select count(*) from pl where made_here),
      'made_here_hound', (select count(*) from pl where made_here and opened_hound),
      'scored', (select count(distinct user_id) from sc),
      'runs_7d', (select count(*) from sc where at > now() - interval '7 days'),
      'wins_7d', (select count(*) from sc where at > now() - interval '7 days' and won),
      'free_7d', (select count(*) from sc where at > now() - interval '7 days' and free),
      'free_people_7d', (select count(distinct user_id) from sc where at > now() - interval '7 days' and free),
      'came_back_7d', (select count(*) from (select user_id from sc where at > now() - interval '7 days'
                         group by user_id having count(distinct day) > 1) x),
      'levels', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'sort', l.sort, 'seed', l.seed,
          'moves', l.moves, 'max_score', l.max_score, 'min_seconds', l.min_seconds, 'enabled', l.enabled,
          'players', (select count(distinct user_id) from sc where level_id = l.id and not free),
          'runs', (select count(*) from sc where level_id = l.id and not free),
          'wins', (select count(*) from sc where level_id = l.id and won and not free),
          'avg', (select round(avg(score)) from sc where level_id = l.id and not free),
          'top', (select max(score) from sc where level_id = l.id and not free),
          'free_players', (select count(distinct user_id) from sc where level_id = l.id and free),
          'free_runs', (select count(*) from sc where level_id = l.id and free),
          'free_top', (select max(score) from sc where level_id = l.id and free)) order by l.sort, l.id) from game.levels l), '[]'::jsonb))
  );
end;
$$;
revoke execute on function public.admin_hg_overview() from public, anon;
grant execute on function public.admin_hg_overview() to authenticated;
