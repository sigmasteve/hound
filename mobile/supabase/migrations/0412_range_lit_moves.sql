-- Hound Range: the lit target moves (Steve, Dec 2026, a screenshot of
-- Closest to the Lit Target: "this is not fun. the lit target doesnt move...
-- 4 times in a row, 125"). It was one target for the whole day; now a new one
-- lights after every ball, never the same one twice in a row. The order is
-- the same for everyone (by the challenge, the day and the ball's number), so
-- the board stays fair.

-- The lit target for ball p_ball today: 75 yards or farther, as before.
create or replace function public.range_lit_at(p_challenge uuid, p_day date, p_ball int)
returns integer
language plpgsql
immutable
set search_path = public
as $$
declare
  t int[] := array[75, 100, 125, 150, 200];
  i int;
begin
  i := abs(hashtext(p_challenge::text || ':' || p_day::text || ':lit')) % 5;
  for n in 2 .. greatest(1, least(coalesce(p_ball, 1), 60)) loop
    -- One of the other four: never the one just played.
    i := (i + 1 + abs(hashtext(p_challenge::text || ':' || p_day::text || ':lit:' || n)) % 4) % 5;
  end loop;
  return t[i + 1];
end;
$$;
revoke execute on function public.range_lit_at(uuid, date, int) from public, anon, authenticated;

-- What range_state and range_hit ask for: the lit target for the caller's
-- next ball today (in range_hit, the ball being hit, as it's asked before the
-- ball is saved).
create or replace function public.range_lit(p_challenge uuid, p_day date)
returns integer
language plpgsql
stable
security definer set search_path = public
as $$
declare
  used int;
begin
  select count(*) into used from public.range_balls b
    where b.challenge_id = p_challenge and b.user_id = auth.uid() and b.day = p_day;
  return public.range_lit_at(p_challenge, p_day, used + 1);
end;
$$;
revoke execute on function public.range_lit(uuid, date) from public, anon, authenticated;
