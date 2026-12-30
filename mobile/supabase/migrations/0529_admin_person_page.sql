-- 0529: a person's page on Admin in pills, and People → Growth → Stopped coming
-- (Steve, Dec 2026: "I need more user-centric data in people"; AR3 and AR4 on
-- the design canvas, option A).
--
-- admin_person_page(user): one read for the pills (Summary, Moving, Games,
-- Friends, Bones, Flags). Summary is who they are and their week (the Hound
-- streak's last 7 days, Move points, games now, friends, Bones, flags);
-- Moving is their latest workouts, recordings and fasts; Games what they're
-- in now and every game's play table (0528's list, now one helper both read);
-- Friends their friends, clubs, pair streaks and chats; Bones the balance,
-- earned and bought; Flags miles days, reports, app errors, test and review.
--
-- admin_stopped_coming(quiet, was): people who opened Hound on `was` (3) or
-- more days in the 28 days before the last `quiet` (7) days and not since,
-- most regular first, with their last open, what kept their streak last and
-- whether a push can reach them. Opens are Return rates' (0509), so test
-- accounts, the default friend and game-made accounts are out.

-- The games' play tables, one list for every read over them (0458's, 0528's).
create or replace function public.admin_play_tables()
returns table (tbl text, game text, label text)
language sql
immutable
set search_path = public
as $$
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
  ) as t(tbl, game, label);
$$;
revoke execute on function public.admin_play_tables() from public, anon, authenticated;

-- A play table's day, player and challenge columns, as SQL over alias t (null
-- when the table isn't there or has no day or player).
create or replace function public.admin_play_cols(p_tbl text, p_tz text default 'America/New_York')
returns table (day_sql text, who_sql text, ch_sql text)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cols text[];
  v_day text;
  v_who text;
begin
  if to_regclass('public.' || p_tbl) is null then return; end if;
  select array_agg(column_name::text) into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = p_tbl;
  v_day := case
    when 'day' = any(cols) then 't.day'
    when 'played_at' = any(cols) then format('(t.played_at at time zone %L)::date', p_tz)
    when 'created_at' = any(cols) then format('(t.created_at at time zone %L)::date', p_tz)
    when 'started_at' = any(cols) then format('(t.started_at at time zone %L)::date', p_tz)
    else null end;
  v_who := case when 'user_id' = any(cols) then 't.user_id' when 'by_user' = any(cols) then 't.by_user' else null end;
  if v_day is null or v_who is null then return; end if;
  return query select v_day, v_who, case when 'challenge_id' = any(cols) then 't.challenge_id' else 'null::uuid' end;
end;
$$;
revoke execute on function public.admin_play_cols(text, text) from public, anon, authenticated;

-- 0528's read, now over the shared list.
create or replace function public.admin_games_glance()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  g record;
  c record;
  v_row jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_today date := (now() at time zone 'America/New_York')::date;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only';
  end if;

  for g in select * from public.admin_play_tables() loop
    select * into c from public.admin_play_cols(g.tbl);
    if c.day_sql is null then continue; end if;

    execute format($q$
      with p as (
        select %2$s as u, %1$s as d, %3$s as ch
          from public.%4$I t
          join public.profiles pr on pr.id = %2$s and not coalesce(pr.is_test, false)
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
    $q$, c.day_sql, c.who_sql, c.ch_sql, g.tbl)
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

create or replace function public.admin_person_page(p_user uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  pr public.profiles;
  v_tz text;
  v_today date;
  g record;
  c record;
  v_row jsonb;
  v_plays jsonb := '[]'::jsonb;
  v_streak jsonb;
  v_week jsonb;
  v_summary jsonb;
  v_moving jsonb;
  v_games_now jsonb;
  v_friends jsonb;
  v_bones jsonb;
  v_flags jsonb;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only';
  end if;
  select * into pr from public.profiles where id = p_user;
  if not found then return null; end if;
  v_tz := coalesce(nullif(pr.time_zone, ''), 'America/New_York');
  begin
    v_today := (now() at time zone v_tz)::date;
  exception when others then
    v_tz := 'America/New_York';
    v_today := (now() at time zone v_tz)::date;
  end;

  -- Every game they've played: plays, days, first and last, this week.
  for g in select * from public.admin_play_tables() loop
    select * into c from public.admin_play_cols(g.tbl, v_tz);
    if c.day_sql is null then continue; end if;
    execute format($q$
      with p as (select %1$s as d from public.%3$I t where %2$s = $1)
      select case when count(*) = 0 then null else jsonb_build_object(
        'plays', count(*),
        'days', count(distinct d),
        'first_day', min(d),
        'last_day', max(d),
        'week', count(*) filter (where d > $2 - 7 and d <= $2)) end
      from p
    $q$, c.day_sql, c.who_sql, g.tbl)
    into v_row using p_user, v_today;
    if v_row is not null then
      v_plays := v_plays || jsonb_build_array(v_row || jsonb_build_object('game', g.game, 'label', g.label));
    end if;
  end loop;
  v_plays := (select coalesce(jsonb_agg(r order by r ->> 'last_day' desc, (r ->> 'plays')::int desc), '[]'::jsonb)
                from jsonb_array_elements(v_plays) r);

  -- The Hound streak and its last 7 days (0458), on their own days.
  select jsonb_build_object('streak', s.streak, 'best', s.best, 'freezes', s.freezes)
    into v_streak from public.hound_streaks s where s.user_id = p_user;
  select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'how', h.how) order by d), '[]'::jsonb)
    into v_week
    from generate_series(v_today - 6, v_today, interval '1 day') d
    left join public.hound_streak_days h on h.user_id = p_user and h.day = d::date;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', ch.id, 'name', ch.name, 'kind', ch.kind, 'global', ch.is_global,
      'club', ch.club_id is not null, 'community', coalesce(ch.community, false),
      'ends_at', ch.ends_at, 'joined_at', cp.joined_at,
      'players', (select count(*) from public.challenge_participants x where x.challenge_id = ch.id))
      order by ch.is_global desc, ch.ends_at), '[]'::jsonb)
    into v_games_now
    from public.challenge_participants cp
    join public.challenges ch on ch.id = cp.challenge_id
   where cp.user_id = p_user and ch.starts_at <= now() and ch.ends_at > now();

  v_moving := jsonb_build_object(
    'move_week', (select coalesce(sum(m.total), 0) from public.move_board_totals m
                   where m.user_id = p_user and m.day > v_today - 7 and m.day <= v_today),
    'move_prev', (select coalesce(sum(m.total), 0) from public.move_board_totals m
                   where m.user_id = p_user and m.day > v_today - 14 and m.day <= v_today - 7),
    'workouts', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', w.name, 'at', w.occurred_at, 'min', w.duration_min, 'mi', w.distance_mi,
                    'app', w.app, 'source', w.source) order by w.occurred_at desc), '[]'::jsonb)
                  from (select * from public.workout_history w
                         where w.user_id = p_user and w.occurred_at > now() - interval '30 days'
                         order by w.occurred_at desc limit 12) w),
    'workouts_30', (select count(*) from public.workout_history w
                     where w.user_id = p_user and w.occurred_at > now() - interval '30 days'),
    'recordings_30', (select count(*) from public.move_routes r
                       where r.user_id = p_user and r.created_at > now() - interval '30 days'),
    'fasts_30', (select count(*) from public.fasts f
                  where f.user_id = p_user and f.ended_at > now() - interval '30 days'),
    'fasts_on_plan_30', (select count(*) from public.fasts f
                          where f.user_id = p_user and f.ended_at > now() - interval '30 days' and f.on_plan),
    'league', (select jsonb_build_object('tier', l.tier, 'week', l.week, 'place', l.place, 'result', l.result)
                 from public.league_members l where l.user_id = p_user order by l.week desc limit 1));

  v_friends := jsonb_build_object(
    'real', (select count(*) from public.friendships f
              where f.status = 'accepted' and not coalesce(f.auto, false)
                and p_user in (f.requester_id, f.recipient_id)),
    'auto', (select count(*) from public.friendships f
              where f.status = 'accepted' and coalesce(f.auto, false)
                and p_user in (f.requester_id, f.recipient_id)),
    'pending', (select count(*) from public.friendships f
                 where f.status = 'pending' and p_user in (f.requester_id, f.recipient_id)),
    'clubs', (select coalesce(jsonb_agg(jsonb_build_object('name', cl.name, 'role', m.role, 'joined_at', m.joined_at)
                 order by m.joined_at), '[]'::jsonb)
                from public.club_members m join public.clubs cl on cl.id = m.club_id and cl.removed_at is null
               where m.user_id = p_user),
    'pairs', (select coalesce(jsonb_agg(jsonb_build_object(
                 'with', coalesce(nullif(o.name, ''), 'Someone'), 'status', ps.status,
                 'streak', ps.streak, 'best', ps.best) order by ps.streak desc), '[]'::jsonb)
                from public.pair_streaks ps
                join public.profiles o on o.id = case when ps.a = p_user then ps.b else ps.a end
               where p_user in (ps.a, ps.b) and ps.status in ('invited', 'active')),
    'chats_sent_30', (select count(*) from public.chat_messages cm
                       where cm.user_id = p_user and cm.created_at > now() - interval '30 days'),
    'comments_30', (select count(*) from public.social_comments sc
                     where sc.user_id = p_user and sc.created_at > now() - interval '30 days'));

  v_bones := jsonb_build_object(
    'balance', coalesce(pr.bones_balance, 0),
    'earned', coalesce(pr.bones_earned_total, 0),
    'given', (select coalesce(sum(g2.bones), 0) from public.admin_bones_grants g2 where g2.user_id = p_user),
    'bought', (select coalesce(jsonb_agg(jsonb_build_object(
                  'product', b.product_id, 'bones', b.bones_credited, 'store', b.store,
                  'status', b.status, 'at', b.created_at) order by b.created_at desc), '[]'::jsonb)
                 from public.bones_purchases b where b.user_id = p_user));

  v_flags := jsonb_build_object(
    'miles', (select coalesce(jsonb_agg(jsonb_build_object(
                 'challenge', ch.name, 'day', mf.day, 'kind', mf.kind, 'sent_mi', mf.sent_mi,
                 'counted_mi', mf.counted_mi, 'steps', mf.steps, 'decided', mf.decided)
                 order by mf.day desc), '[]'::jsonb)
                from (select * from public.miles_flags mf where mf.user_id = p_user order by mf.day desc limit 20) mf
                join public.challenges ch on ch.id = mf.challenge_id),
    'miles_waiting', (select count(*) from public.miles_flags mf where mf.user_id = p_user and mf.decided is null),
    'reported', (select count(*) from public.social_reports r
                  where (r.kind = 'message' and exists (select 1 from public.chat_messages cm where cm.id = r.ref_id and cm.user_id = p_user))
                     or (r.kind = 'comment' and exists (select 1 from public.social_comments sc where sc.id = r.ref_id and sc.user_id = p_user))),
    'reported_open', (select count(*) from public.social_reports r
                       where r.resolved_at is null
                         and ((r.kind = 'message' and exists (select 1 from public.chat_messages cm where cm.id = r.ref_id and cm.user_id = p_user))
                           or (r.kind = 'comment' and exists (select 1 from public.social_comments sc where sc.id = r.ref_id and sc.user_id = p_user)))),
    'reports_made', (select count(*) from public.social_reports r where r.reporter = p_user),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object(
                  'kind', e.kind, 'message', e.message, 'screen', e.screen, 'times', e.times,
                  'version', e.app_version, 'at', e.at) order by e.at desc), '[]'::jsonb)
                 from (select * from public.app_errors e where e.user_id = p_user and e.at > now() - interval '30 days'
                        order by e.at desc limit 10) e),
    'errors_30', (select coalesce(sum(e.times), 0) from public.app_errors e
                   where e.user_id = p_user and e.at > now() - interval '30 days'),
    'test', coalesce(pr.is_test, false),
    'review', (select ra.platform from public.review_accounts ra where ra.user_id = p_user));

  v_summary := jsonb_build_object(
    'today', v_today,
    'time_zone', v_tz,
    'last_open', pr.last_active_at,
    'streak', v_streak,
    'week', v_week,
    'move_week', v_moving -> 'move_week',
    'games_now', jsonb_array_length(v_games_now),
    'friends', v_friends -> 'real',
    'clubs', jsonb_array_length(v_friends -> 'clubs'),
    'bones', coalesce(pr.bones_balance, 0),
    'packs', jsonb_array_length(v_bones -> 'bought'),
    'flags', (v_flags ->> 'miles_waiting')::int + (v_flags ->> 'reported_open')::int,
    'push', exists (select 1 from public.device_push_tokens t where t.user_id = p_user));

  return jsonb_build_object(
    'summary', v_summary,
    'moving', v_moving,
    'games', jsonb_build_object('now', v_games_now, 'plays', v_plays),
    'friends', v_friends,
    'bones', v_bones,
    'flags', v_flags);
end;
$$;
revoke execute on function public.admin_person_page(uuid) from public, anon;
grant execute on function public.admin_person_page(uuid) to authenticated;

create or replace function public.admin_stopped_coming(p_quiet int default 7, p_was int default 3)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_today date := (now() at time zone 'America/New_York')::date;
  v_quiet int := greatest(3, least(coalesce(p_quiet, 7), 60));
  v_was int := greatest(1, least(coalesce(p_was, 3), 28));
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only';
  end if;
  return (
    with opens as (
      select o.user_id, o.day from public.retention_opens() o
       where o.day > v_today - v_quiet - 28
    ),
    made_here as (
      select g.user_id from game.players g where g.made_here
    ),
    per as (
      select o.user_id,
        count(distinct o.day) filter (where o.day <= v_today - v_quiet) as days_before,
        count(*) filter (where o.day > v_today - v_quiet) as recent,
        max(o.day) as last_open
      from opens o
      where o.user_id not in (select user_id from made_here)
      group by o.user_id
    ),
    gone as (
      select * from per where recent = 0 and days_before >= v_was
    )
    select jsonb_build_object(
      'quiet', v_quiet,
      'was', v_was,
      'count', (select count(*) from gone),
      'regulars', (select count(*) from per where days_before >= v_was),
      'people', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', p.id, 'name', p.name, 'initials', p.initials, 'username', p.username,
          'use_username', p.use_username, 'email', p.email, 'is_admin', p.is_admin,
          'last_active_at', p.last_active_at, 'created_at', p.created_at,
          'organization_id', p.organization_id, 'equipped_frame_id', p.equipped_frame_id,
          'equipped_background_id', p.equipped_background_id, 'equipped_icon_id', p.equipped_icon_id,
          'last_open', g.last_open, 'days_before', g.days_before,
          'best', (select s.best from public.hound_streaks s where s.user_id = p.id),
          'last_kept', (select jsonb_build_object('day', h.day, 'how', h.how) from public.hound_streak_days h
                         where h.user_id = p.id and h.how <> 'freeze' order by h.day desc limit 1),
          'push', exists (select 1 from public.device_push_tokens t where t.user_id = p.id))
          order by g.days_before desc, g.last_open desc)
        from gone g join public.profiles p on p.id = g.user_id), '[]'::jsonb)));
end;
$$;
revoke execute on function public.admin_stopped_coming(int, int) from public, anon;
grant execute on function public.admin_stopped_coming(int, int) to authenticated;
