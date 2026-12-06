-- Hound: Fetch Trail's board in three tabs (Steve, Dec 2026: "For the
-- leaderboard, can we add 'Today's runs, Friends, All-time'").
--
--   today     everyone's best run today, by score (what fetch_state's
--             board already is)
--   friends   the same, but only you and your friends
--   alltime   everyone's best run ever, with the day it was run
--
-- fetch_board(day, tab) sends the top 25, your own row and place (when
-- you've run), and how many are on that board. Test accounts are left out,
-- as everywhere else.
--
-- Run this once, after 0336, in the SQL Editor.

create or replace function public.fetch_board(p_local_date date, p_tab text default 'today')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := public.fetch_caller(p_local_date);
  v_rows jsonb;
  v_me jsonb;
  v_count int;
begin
  if p_tab is null or p_tab not in ('today', 'friends', 'alltime') then
    raise exception 'Pick Today, Friends or All-time.';
  end if;
  with bests as (
    select distinct on (r.user_id) r.user_id, r.score, r.meters, r.treats, r.golden, r.day
    from public.fetch_runs r
    where r.finished_at is not null and r.score is not null
      and (p_tab = 'alltime' or r.day = p_local_date)
      and not public.is_test_account(r.user_id)
      and (p_tab <> 'friends' or r.user_id = me or public.golf_are_friends(r.user_id, me))
    order by r.user_id, r.score desc, r.meters desc, r.day
  ),
  ranked as (
    select b.*, (row_number() over (order by b.score desc, b.meters desc, b.user_id))::int as place,
           coalesce(nullif(p.username, ''), nullif(p.name, ''), 'A hound') as name
    from bests b join public.profiles p on p.id = b.user_id
  )
  select
    coalesce((select jsonb_agg(jsonb_build_object('place', x.place, 'user_id', x.user_id, 'name', x.name, 'score', x.score, 'meters', x.meters,
                'treats', x.treats, 'golden', x.golden, 'day', x.day, 'me', x.user_id = me) order by x.place)
              from ranked x where x.place <= 25), '[]'::jsonb),
    (select jsonb_build_object('place', x.place, 'user_id', x.user_id, 'name', x.name, 'score', x.score, 'meters', x.meters,
              'treats', x.treats, 'golden', x.golden, 'day', x.day, 'me', true)
     from ranked x where x.user_id = me),
    (select count(*)::int from ranked)
    into v_rows, v_me, v_count;
  return jsonb_build_object('tab', p_tab, 'rows', v_rows, 'me', v_me, 'count', v_count);
end;
$$;
revoke execute on function public.fetch_board(date, text) from public, anon;
grant execute on function public.fetch_board(date, text) to authenticated;
