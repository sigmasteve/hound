-- Pair streaks across time zones (Steve, Dec 2026, paired with a friend in
-- Germany: at 6:25 PM in New York her card read 0 and "Waiting on Elisabeth",
-- though she'd done 27,565 on her Monday; "I dont want a shared clock, I just
-- want to make sure we both can see the other is on target").
--
-- Each person's day is still their own calendar day, as 0439 settles it. What
-- changes is which day the card shows: the pair's open day, the earliest day
-- that isn't over for both (least of their todays, the day pair_settle settles
-- next). For the one whose day has already rolled over, that day is shown
-- finished ('over'), with what their new day has so far ('next'), instead of
-- their new day's 0. Today counts for the streak, and the "your turn" and
-- "ends tonight" pushes, read the same day.

create or replace function public.pair_open_day(p public.pair_streaks)
returns date
language sql
stable
security definer set search_path = public
as $$
  select least(public.pair_today(p.a), public.pair_today(p.b));
$$;
revoke execute on function public.pair_open_day(public.pair_streaks) from public, anon, authenticated;

drop function if exists public.pair_side(uuid, text, int);

-- One person's side of the pair's open day.
create or replace function public.pair_side(p_user uuid, p_kind text, p_number int, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with t as (select public.pair_today(p_user) as today)
  select jsonb_build_object(
    'day', p_day,
    'done', public.pair_done(p_user, p_day, p_kind, p_number),
    'total', public.pair_total(p_user, p_day),
    'target', public.pair_target(p_user, p_kind, p_number),
    'over', t.today > p_day,
    'next', case when t.today > p_day then public.pair_total(p_user, t.today) end)
  from t;
$$;
revoke execute on function public.pair_side(uuid, text, int, date) from public, anon, authenticated;

create or replace function public.pair_json(p_viewer uuid, p public.pair_streaks)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.pair_config;
  fr uuid := case when p.a = p_viewer then p.b else p.a end;
  me_side text := case when p.a = p_viewer then 'a' else 'b' end;
  d date := public.pair_open_day(p);
  mine jsonb;
  theirs jsonb;
  both_today boolean;
begin
  select * into c from public.pair_config;
  mine := public.pair_side(p_viewer, p.goal_kind, p.goal_number, d);
  theirs := public.pair_side(fr, p.goal_kind, p.goal_number, d);
  both_today := p.status = 'active' and (mine->>'done')::boolean and (theirs->>'done')::boolean;
  return jsonb_build_object(
    'id', p.id,
    'status', p.status,
    'asked_by_me', p.a = p_viewer,
    'friend', (select jsonb_build_object('id', pr.id,
                 'name', coalesce(nullif(btrim(pr.name), ''), pr.username, 'Friend'),
                 'initials', coalesce(nullif(pr.initials, ''), upper(left(coalesce(nullif(btrim(pr.name), ''), pr.username, '?'), 1))))
               from public.profiles pr where pr.id = fr),
    'goal_kind', p.goal_kind,
    'goal_number', p.goal_number,
    -- The open day counts as soon as both have done it.
    'streak', p.streak + case when both_today then 1 else 0 end,
    'best', greatest(p.best, p.streak + case when both_today then 1 else 0 end),
    'started_on', p.started_on,
    'day', d,
    'me', mine,
    'them', theirs,
    'freezes_left', greatest(0, c.freezes_week - public.pair_freezes_used(p.id, me_side, d)),
    'freezes_week', c.freezes_week,
    'matched', p.matched,
    'match', case when p.matched and p.status = 'invited' then jsonb_build_object(
               'me_hits', (public.pair_match_stats(p_viewer)->>'hits')::int,
               'them_hits', (public.pair_match_stats(fr)->>'hits')::int) end,
    'next_bones', (select jsonb_build_object('at', k::int, 'bones', (c.bones->>k)::int)
                   from jsonb_object_keys(c.bones) k
                   where k::int > p.streak + case when both_today then 1 else 0 end
                   order by k::int limit 1));
end;
$$;
revoke execute on function public.pair_json(uuid, public.pair_streaks) from public, anon, authenticated;

-- The pushes read the open day: a friend whose day is over and done is "done",
-- and nobody is pushed about a day that's already over for them.
create or replace function public.pair_tick()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.pair_config;
  r record;
  n int := 0;
  hr int;
  fr_name text;
  left_pts bigint;
  d date;
begin
  select * into c from public.pair_config;
  if not c.enabled then return 0; end if;
  for r in select id from public.pair_streaks where status = 'active' loop
    perform public.pair_settle(r.id);
  end loop;
  for r in
    select p.*, s.me, case when s.me = p.a then p.b else p.a end as fr
    from public.pair_streaks p
    cross join lateral (values (p.a), (p.b)) s(me)
    where p.status = 'active'
  loop
    hr := extract(hour from public.board_local_now(r.me));
    if hr < 9 or hr >= 21 then continue; end if;
    d := least(public.pair_today(r.me), public.pair_today(r.fr));
    if public.pair_today(r.me) <> d then continue; end if;
    if public.pair_done(r.me, d, r.goal_kind, r.goal_number) then continue; end if;
    select coalesce(nullif(split_part(btrim(name), ' ', 1), ''), username, 'Your friend') into fr_name from public.profiles where id = r.fr;
    if public.pair_done(r.fr, d, r.goal_kind, r.goal_number) then
      if not c.push_turn then continue; end if;
      left_pts := greatest(0, coalesce(public.pair_target(r.me, r.goal_kind, r.goal_number), 0) - public.pair_total(r.me, d));
      if public.pair_push(r.me, 'pair_turn', fr_name || '''s done. Your turn 🔥',
           case when r.goal_kind = 'fast' then 'Finish your fast today and your streak grows to ' || (r.streak + 1) || '.'
                else 'Day ' || (r.streak + 1) || ' needs you both: ' || to_char(left_pts, 'FM999,999') || ' Move points to go. ' || public.board_walk(left_pts) end) then
        n := n + 1;
      end if;
    elsif hr >= 19 and r.streak >= 3 and c.push_risk then
      if public.pair_push(r.me, 'pair_risk', 'Your ' || r.streak || '-day streak with ' || fr_name || ' ends tonight',
           'Neither of you has done today''s goal yet. A walk keeps it alive.') then
        n := n + 1;
      end if;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.pair_tick() from public, anon, authenticated;
