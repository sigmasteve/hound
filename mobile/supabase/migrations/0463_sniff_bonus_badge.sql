-- The Daily Sniff: who played the Bonus 5, on the boards (Steve, Dec 2026:
-- "For Hound, I'm supposed to see Bones or bonus questions for others").
-- A day's score and right answers add the paper and the Bonus 5 together, so
-- a row now says what the Bonus 5 was: `bonus` on each Friends today, Today's
-- top and sniff_board row ({right, n, runs}, null when none was played), which
-- the app shows as "🦴 2/5". sniff_state and sniff_board are 0455's with that
-- one field added.

-- A person's finished Bonus 5 runs from p_from to p_to: right answers, out of
-- how many questions, and how many runs. Null when they played none.
create or replace function public.sniff_bonus_json(p_user uuid, p_from date, p_to date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select case when count(*) = 0 then null else jsonb_build_object(
    'right', coalesce(sum(r.right_n), 0)::int,
    'n', coalesce(sum(array_length(s.qids, 1)), 0)::int,
    'runs', count(*)::int) end
  from public.sniff_runs r
  join public.sniff_sets s on s.id = r.set_id
  where r.user_id = p_user and r.kind = 'bonus' and r.finished_at is not null
    and r.day between p_from and p_to;
$$;
revoke execute on function public.sniff_bonus_json(uuid, date, date) from public, anon, authenticated;

create or replace function public.sniff_state(p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  c public.sniff_config;
  s public.sniff_sets;
  d public.sniff_runs;
  b public.sniff_runs;
  perks jsonb;
begin
  select * into c from public.sniff_config where id;
  if not public.sniff_open() then
    return jsonb_build_object('enabled', false);
  end if;
  begin
    s := public.sniff_make_set(p_day, 'daily');
  exception when others then
    return jsonb_build_object('enabled', false, 'empty', true);
  end;
  -- A paper left open (Hound closed mid-question) runs out its clock.
  for d in select * from public.sniff_runs r where r.user_id = me and r.finished_at is null loop
    perform public.sniff_expire(d.id);
  end loop;
  perform public.sniff_close_stale(me);
  select * into d from public.sniff_runs r where r.user_id = me and r.set_id = s.id;
  select * into b from public.sniff_runs r where r.user_id = me and r.day = p_day and r.kind = 'bonus';
  perks := public.sniff_perks(me, p_day);
  return jsonb_build_object(
    'enabled', true,
    'day', p_day,
    'cats', (select jsonb_object_agg(x.cat, x.n) from (select q.cat, count(*)::int as n from public.sniff_questions q where q.id = any (s.qids) group by q.cat) x),
    'n', array_length(s.qids, 1),
    'secs', to_jsonb(c.secs[1:array_length(s.qids, 1)]),
    'rules', jsonb_build_object('base', c.base_pts, 'speed', c.speed_pts, 'last_mult', c.last_mult, 'paws_s', c.paws_s,
      'sniff_per', c.sniff_per, 'paws_per', c.paws_per, 'bonus_at', c.bonus_at, 'perfect_bones', c.perfect_bones,
      'daily_bones', (select x.sniff_bones from public.daily_play_config x where x.id)),
    'run', case when d.id is not null then jsonb_build_object('id', d.id, 'done', d.finished_at is not null, 'idx', d.idx,
      'score', d.score, 'right', d.right_n, 'fast', d.fast_n) end,
    'read', d.finished_at is not null,
    'bonus_run', case when b.id is not null then jsonb_build_object('id', b.id, 'done', b.finished_at is not null, 'idx', b.idx,
      'score', b.score, 'right', b.right_n) end,
    'perks', perks,
    'streak', public.sniff_streak(me, p_day),
    'days', (select count(*)::int from public.sniff_runs r where r.user_id = me and r.kind = 'daily' and r.finished_at is not null),
    'my_score', (select x.score from public.sniff_day_scores(p_day) x where x.user_id = me),
    'my_place', (select x.place from public.sniff_day_scores(p_day) x where x.user_id = me),
    'players', (select count(*)::int from public.sniff_day_scores(p_day)),
    -- You and your friends today: who played and their scores (never their
    -- answers before you've played).
    'friends', coalesce((
      select jsonb_agg(f.j order by f.score desc nulls last, f.name)
      from (
        select public.bone_who(u.id, me) || jsonb_build_object('score', x.score, 'right', x.right_n,
                 'played', x.score is not null, 'bonus', public.sniff_bonus_json(u.id, p_day, p_day)) as j, x.score, public.bone_name(u.id) as name
        from (select me as id union select fid from public.bone_friend_ids(me) fid) u
        left join lateral (select y.score, y.right_n from public.sniff_day_scores(p_day) y where y.user_id = u.id) x on true
        where u.id = me or not public.is_test_account(u.id)
      ) f), '[]'::jsonb),
    'top', coalesce((select jsonb_agg(public.bone_who(x.user_id, me) || jsonb_build_object('score', x.score, 'right', x.right_n, 'place', x.place,
                       'bonus', public.sniff_bonus_json(x.user_id, p_day, p_day))
                       order by x.place)
                     from public.sniff_day_scores(p_day) x where x.place <= 10), '[]'::jsonb));
end;
$$;
revoke execute on function public.sniff_state(date) from public, anon;
grant execute on function public.sniff_state(date) to authenticated;

create or replace function public.sniff_board(p_day date, p_tab text default 'today')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  wk date := p_day - ((extract(isodow from p_day)::int) - 1);
  v_rows jsonb;
  v_me jsonb;
  v_count int;
  -- The days a row's Bonus 5 is counted over, as the board's own runs are.
  v_from date := case p_tab when 'alltime' then date '2000-01-01' when 'week' then p_day - ((extract(isodow from p_day)::int) - 1) else p_day end;
begin
  if p_tab is null or p_tab not in ('today', 'friends', 'week', 'alltime') then
    raise exception 'Pick Today, Friends, This week or All time.';
  end if;
  with runs as (
    select r.user_id, r.day, r.score, r.right_n from public.sniff_runs r
    where r.finished_at is not null and not public.is_test_account(r.user_id)
      and case p_tab when 'alltime' then true when 'week' then r.day between wk and wk + 6 else r.day = p_day end
      and (p_tab <> 'friends' or r.user_id = me or public.board_are_friends(r.user_id, me))
  ),
  totals as (
    select x.user_id, sum(x.score)::int as score, count(distinct x.day)::int as days, sum(x.right_n)::int as right_n
    from runs x group by x.user_id
  ),
  ranked as (
    select t.*, (row_number() over (order by case when p_tab = 'alltime' then t.days else 0 end desc, t.score desc, t.user_id))::int as place
    from totals t
  )
  select
    coalesce((select jsonb_agg(public.bone_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score,
                'days', x.days, 'right', x.right_n, 'bonus', public.sniff_bonus_json(x.user_id, v_from, p_day)) order by x.place)
              from ranked x where x.place <= 25), '[]'::jsonb),
    (select public.bone_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score, 'days', x.days, 'right', x.right_n,
                                                 'bonus', public.sniff_bonus_json(x.user_id, v_from, p_day))
     from ranked x where x.user_id = me),
    (select count(*)::int from ranked)
    into v_rows, v_me, v_count;
  return jsonb_build_object('tab', p_tab, 'rows', v_rows, 'me_row', v_me, 'players', v_count);
end;
$$;
revoke execute on function public.sniff_board(date, text) from public, anon;
grant execute on function public.sniff_board(date, text) to authenticated;
