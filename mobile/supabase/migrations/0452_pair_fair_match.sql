-- Fair match in Pair streaks (Steve, Dec 2026, from the competitor brief:
-- "I like the Fair match in Pair streaks"; FM1-FM3 on the design canvas; he
-- picked consistency over volume: "Consistency, Move points tie-break").
--
-- A pair streak breaks on whichever of you misses, and with your own Move
-- goal each a walker and a runner already pair fairly. So the best match is
-- the friend who hits their goal on as many of the last 7 days as you do
-- (each person's own days, move_board_totals against their step goal); the
-- closer your average Move points (within 30% is "close"), the better among
-- those. Friends only, not test accounts, not already paired, moved this week.
--
--   pair_match_stats(user)   the last 7 finished days: totals, goal days, average
--   pair_match_number(a, b)  "the same number": the highest 500 both passed on 4 of 7
--   pair_matches()           you, then every friend: their days, and the top 3 matches
--   pair_streaks.matched     asked from a match (pair_invite's p_matched), so the
--                            ask says why and Admin can compare
--   pair_match_log, note_pair_match   shown / next / pick / picker for Admin
--   admin_pair_matches_overview       Admin → Fitness → Pair streaks

alter table public.pair_streaks add column if not exists matched boolean not null default false;

create table if not exists public.pair_match_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null check (action in ('shown', 'next', 'pick', 'picker')),
  at timestamptz not null default now()
);
create index if not exists pair_match_log_at on public.pair_match_log (at);
alter table public.pair_match_log enable row level security;
revoke all on public.pair_match_log from anon, authenticated;

-- The last 7 finished days of a person's own calendar, oldest first.
create or replace function public.pair_match_stats(p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with g as (select public.pair_target(p_user, 'own', null) as target, public.pair_today(p_user) as today),
  t as (
    select k, coalesce(m.total, 0) as total
    from g cross join generate_series(1, 7) k
    left join public.move_board_totals m on m.user_id = p_user and m.day = g.today - k
  )
  select jsonb_build_object(
    'totals', (select jsonb_agg(t.total order by t.k desc) from t),
    'days', (select jsonb_agg(t.total >= g.target order by t.k desc) from t, g),
    'hits', (select count(*)::int from t, g where t.total >= g.target),
    'avg', (select round(avg(t.total))::int from t),
    'target', (select target from g));
$$;
revoke execute on function public.pair_match_stats(uuid) from public, anon, authenticated;

-- One number for both: the highest multiple of 500 that both passed on at
-- least 4 of the 7 days (day k of each person's own week), and on how many.
create or replace function public.pair_match_number(p_a jsonb, p_b jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  with m as (
    select least(coalesce((p_a->>i)::bigint, 0), coalesce((p_b->>i)::bigint, 0)) as v from generate_series(0, 6) i
  ),
  n as (select (floor(v / 500.0) * 500)::int as num from m order by v desc offset 3 limit 1)
  select case when n.num >= 1000 then jsonb_build_object(
    'number', least(n.num, 100000),
    'days', (select count(*)::int from m where m.v >= n.num)) end
  from n;
$$;
revoke execute on function public.pair_match_number(jsonb, jsonb) from public, anon, authenticated;

create or replace function public.pair_matches()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  mine jsonb;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  mine := public.pair_match_stats(me);
  return jsonb_build_object('me', mine, 'friends', coalesce((
    with f as (
      select r.uid, public.pair_match_stats(r.uid) as s,
        exists (select 1 from public.pair_streaks p where p.status in ('invited', 'active')
                and least(p.a, p.b) = least(me, r.uid) and greatest(p.a, p.b) = greatest(me, r.uid)) as paired
      from public.social_friend_rows(me) r
      where not public.is_test_account(r.uid)
    ),
    sc as (
      select f.*,
        abs((f.s->>'hits')::int - (mine->>'hits')::int) as hit_gap,
        case when greatest((f.s->>'avg')::int, (mine->>'avg')::int) = 0 then 1.0
             else abs((f.s->>'avg')::int - (mine->>'avg')::int)::numeric / greatest((f.s->>'avg')::int, (mine->>'avg')::int) end as gap,
        not f.paired and (f.s->>'avg')::int > 0 and abs((f.s->>'hits')::int - (mine->>'hits')::int) <= 2 as can
      from f
    ),
    rk as (
      select sc.*, row_number() over (partition by sc.can order by sc.hit_gap, sc.gap, sc.uid) as n from sc
    )
    select jsonb_agg(jsonb_build_object(
        'id', rk.uid,
        'name', coalesce(nullif(btrim(pr.name), ''), pr.username, 'Friend'),
        'initials', coalesce(nullif(pr.initials, ''), upper(left(coalesce(nullif(btrim(pr.name), ''), pr.username, '?'), 1))),
        'days', rk.s->'days',
        'hits', (rk.s->>'hits')::int,
        'avg', (rk.s->>'avg')::int,
        'paired', rk.paired,
        'moved', (rk.s->>'avg')::int > 0,
        'match', rk.can and rk.n <= 3,
        'close', rk.gap <= 0.3,
        'number', public.pair_match_number(mine->'totals', rk.s->'totals'))
      order by (rk.can and rk.n <= 3) desc, rk.paired, ((rk.s->>'avg')::int > 0) desc, rk.hit_gap, rk.gap, rk.uid)
    from rk join public.profiles pr on pr.id = rk.uid
  ), '[]'::jsonb));
end;
$$;
revoke execute on function public.pair_matches() from public, anon;
grant execute on function public.pair_matches() to authenticated;

create or replace function public.note_pair_match(p_action text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_action not in ('shown', 'next', 'pick', 'picker') then return; end if;
  if public.is_test_account(me) then return; end if;
  -- 'shown' once a person a day is enough to count who saw one.
  if p_action = 'shown' and exists (select 1 from public.pair_match_log l where l.user_id = me and l.action = 'shown'
                                      and l.at > date_trunc('day', now())) then return; end if;
  insert into public.pair_match_log (user_id, action) values (me, p_action);
end;
$$;
revoke execute on function public.note_pair_match(text) from public, anon;
grant execute on function public.note_pair_match(text) to authenticated;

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
  mine jsonb;
  theirs jsonb;
  both_today boolean;
begin
  select * into c from public.pair_config;
  mine := public.pair_side(p_viewer, p.goal_kind, p.goal_number);
  theirs := public.pair_side(fr, p.goal_kind, p.goal_number);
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
    -- Today counts as soon as both have done it.
    'streak', p.streak + case when both_today then 1 else 0 end,
    'best', greatest(p.best, p.streak + case when both_today then 1 else 0 end),
    'started_on', p.started_on,
    'me', mine,
    'them', theirs,
    'freezes_left', greatest(0, c.freezes_week - public.pair_freezes_used(p.id, me_side, public.pair_today(p_viewer))),
    'freezes_week', c.freezes_week,
    'matched', p.matched,
    -- Asked from a match: each side's goal days in the last 7, for "why".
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

drop function if exists public.pair_invite(uuid, text, int);
create or replace function public.pair_invite(p_friend uuid, p_kind text default 'own', p_number int default null, p_matched boolean default false)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.pair_config;
  v_id uuid;
  my_name text;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.pair_config;
  if not c.enabled then raise exception 'Pair streaks are off right now.'; end if;
  if p_friend is null or p_friend = me then raise exception 'Pick a friend.'; end if;
  if p_kind not in ('own', 'number', 'fast') then raise exception 'Pick a goal.'; end if;
  if p_kind = 'number' and (p_number is null or p_number not between 1000 and 100000) then
    raise exception 'Pick a number of Move points.';
  end if;
  if not exists (select 1 from public.friendships f where f.status = 'accepted'
                   and ((f.requester_id = me and f.recipient_id = p_friend) or (f.recipient_id = me and f.requester_id = p_friend))) then
    raise exception 'You can pair up with friends only.';
  end if;
  if exists (select 1 from public.pair_streaks p where p.status in ('invited', 'active')
               and least(p.a, p.b) = least(me, p_friend) and greatest(p.a, p.b) = greatest(me, p_friend)) then
    raise exception 'You two already have a pair streak.';
  end if;
  if (select count(*) from public.pair_streaks p where p.status in ('invited', 'active') and (p.a = me or p.b = me)) >= c.max_pairs then
    raise exception 'That''s the most pairs at once (%). End one to start another.', c.max_pairs;
  end if;
  insert into public.pair_streaks (a, b, goal_kind, goal_number, matched)
    values (me, p_friend, p_kind, case when p_kind = 'number' then p_number end, coalesce(p_matched, false))
    returning id into v_id;
  select coalesce(nullif(btrim(name), ''), username, 'A friend') into my_name from public.profiles where id = me;
  perform public.pair_push(p_friend, null, my_name || ' wants a pair streak with you 🔥',
    case p_kind when 'fast' then 'Finish your fast each day, both of you, and the streak grows.'
                when 'number' then 'Both reach ' || to_char(p_number, 'FM999,999') || ' Move points a day, and the streak grows.'
                else 'Both hit your own Move goal each day, and the streak grows.' end
    || case when p_matched then ' Hound matched you: you keep going on the same days.' else '' end);
  return jsonb_build_object('id', v_id);
end;
$$;
revoke execute on function public.pair_invite(uuid, text, int, boolean) from public, anon;
grant execute on function public.pair_invite(uuid, text, int, boolean) to authenticated;

create or replace function public.admin_pair_matches_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'shown_people_30', (select count(distinct user_id) from public.pair_match_log where action = 'shown' and at > now() - interval '30 days'),
    'next_30', (select count(*) from public.pair_match_log where action = 'next' and at > now() - interval '30 days'),
    'pick_30', (select count(*) from public.pair_match_log where action = 'pick' and at > now() - interval '30 days'),
    'picker_30', (select count(*) from public.pair_match_log where action = 'picker' and at > now() - interval '30 days'),
    'asked_matched_30', (select count(*) from public.pair_streaks where matched and created_at > now() - interval '30 days'),
    'accepted_matched_30', (select count(*) from public.pair_streaks where matched and accepted_at is not null and created_at > now() - interval '30 days'),
    'asked_other_30', (select count(*) from public.pair_streaks where not matched and created_at > now() - interval '30 days'),
    'accepted_other_30', (select count(*) from public.pair_streaks where not matched and accepted_at is not null and created_at > now() - interval '30 days'),
    'active_matched', (select count(*) from public.pair_streaks where matched and status = 'active'),
    'avg_best_matched', (select coalesce(round(avg(best), 1), 0) from public.pair_streaks where matched and accepted_at is not null),
    'avg_best_other', (select coalesce(round(avg(best), 1), 0) from public.pair_streaks where not matched and accepted_at is not null));
end;
$$;
revoke execute on function public.admin_pair_matches_overview() from public, anon;
grant execute on function public.admin_pair_matches_overview() to authenticated;
