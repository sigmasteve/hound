-- 0528: Admin → Games → At a glance (Steve, Dec 2026: "I need ... game-centric
-- data in games"; AR1-AR8 on the design canvas, option A). One row a game from
-- its play table (0458's list, the same one the Hound streak reads): who has
-- ever played, who played in the last 7 days against the 7 before, the plays,
-- who's new this week, who came back on 2 or more days, and where they played
-- (a Global, a club's game, a community challenge, with friends, or the
-- hound's own games with no challenge). Test accounts left out. Each game's
-- card on Admin shows its own row, so the numbers read the same everywhere.

create or replace function public.admin_games_glance()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  g record;
  cols text[];
  v_day text;
  v_who text;
  v_ch text;
  v_row jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only';
  end if;

  for g in
    select * from (values
      ('bone_runs', 'bone_pile', 'Bone Pile'), ('bout_punches', 'bout', 'Bout'),
      ('breakaway_runs', 'breakaway', 'Breakaway'), ('bullseye_shots', 'bullseye', 'Bullseye'),
      ('chess_moves', 'chess', 'Hound Chess'), ('craps_rolls', 'craps', 'Hound Craps'),
      ('cricket_hand_balls', 'cricket', 'Cricket'), ('derby_swings', 'derby', 'Home Run Derby'),
      ('dunk_attempts', 'dunk', 'Hound Dunk'), ('fetch_runs', 'fetch_trail', 'Fetch Trail'),
      ('football_tries', 'football', 'Punt, Pass & Kick'), ('football_runs', 'football_run', 'PPK runs'),
      ('golf_shots', 'golf', 'Golf'), ('horse_shots', 'horse', 'H-O-R-S-E'),
      ('houndopoly_turns', 'houndopoly', 'Houndopoly'), ('lanes_balls', 'bowling', 'Kennel Lanes'),
      ('longshot_shots', 'longshot', 'Long Shot'), ('nets_balls', 'nets', 'Cricket Nets'),
      ('pinball_balls', 'pinball', 'Hound Pinball'), ('pup_runs', 'pup_up', 'Pup Up'),
      ('putt_strokes', 'puttputt', 'Putt-Putt'), ('ramp_balls', 'ramproll', 'Ramp Roll'),
      ('range_balls', 'range', 'Hound Range'), ('roulette_spins', 'roulette', 'Hound Roulette'),
      ('shootout_kicks', 'shootout', 'Hound Shootout'), ('slots_spins', 'slots', 'Paw Slots'),
      ('sniff_runs', 'daily_sniff', 'The Daily Sniff'), ('threept_rounds', 'threept', '3-Point Contest'),
      ('tb_punches', 'title_bout', 'Title Bout'), ('hoops_live_shots', 'hoops', 'Hoops')
    ) as t(tbl, game, label)
  loop
    if to_regclass('public.' || g.tbl) is null then continue; end if;
    select array_agg(column_name::text) into cols
      from information_schema.columns
     where table_schema = 'public' and table_name = g.tbl;
    v_day := case
      when 'day' = any(cols) then 't.day'
      when 'played_at' = any(cols) then '(t.played_at at time zone ''America/New_York'')::date'
      when 'created_at' = any(cols) then '(t.created_at at time zone ''America/New_York'')::date'
      when 'started_at' = any(cols) then '(t.started_at at time zone ''America/New_York'')::date'
      else null end;
    v_who := case when 'user_id' = any(cols) then 'user_id' when 'by_user' = any(cols) then 'by_user' else null end;
    if v_day is null or v_who is null then continue; end if;
    v_ch := case when 'challenge_id' = any(cols) then 't.challenge_id' else 'null::uuid' end;

    execute format($q$
      with p as (
        select t.%2$s as u, %1$s as d, %3$s as ch
          from public.%4$I t
          join public.profiles pr on pr.id = t.%2$s and not coalesce(pr.is_test, false)
      ),
      firsts as (select u, min(d) as first_d from p group by u),
      wk as (select * from p where d > $1 - 7 and d <= $1),
      prev as (select * from p where d > $1 - 14 and d <= $1 - 7),
      wk_days as (select u, count(distinct d) as n from wk group by u),
      wk_where as (
        select distinct wk.u,
          case when wk.ch is null then 'own'
               when c.is_global then 'global'
               when c.club_id is not null then 'club'
               when coalesce(c.community, false) then 'community'
               else 'friends' end as place
          from wk left join public.challenges c on c.id = wk.ch
      )
      select jsonb_build_object(
        'ever', (select count(*) from firsts),
        'week', (select count(*) from wk_days),
        'prev_week', (select count(distinct u) from prev),
        'plays_week', (select count(*) from wk),
        'new_week', (select count(*) from firsts where first_d > $1 - 7),
        'back_week', (select count(*) from wk_days where n >= 2),
        'last_day', (select max(d) from p),
        'where', jsonb_build_object(
          'global', (select count(distinct u) from wk_where where place = 'global'),
          'club', (select count(distinct u) from wk_where where place = 'club'),
          'community', (select count(distinct u) from wk_where where place = 'community'),
          'friends', (select count(distinct u) from wk_where where place = 'friends'),
          'own', (select count(distinct u) from wk_where where place = 'own')))
    $q$, v_day, v_who, v_ch, g.tbl)
    into v_row using v_today;

    v_rows := v_rows || jsonb_build_array(v_row || jsonb_build_object('game', g.game, 'label', g.label));
  end loop;

  return jsonb_build_object(
    'day', v_today,
    'games', (select coalesce(jsonb_agg(r order by (r ->> 'week')::int desc, (r ->> 'ever')::int desc, r ->> 'label'), '[]'::jsonb)
                from jsonb_array_elements(v_rows) r));
end;
$$;
revoke execute on function public.admin_games_glance() from public, anon;
grant execute on function public.admin_games_glance() to authenticated;
