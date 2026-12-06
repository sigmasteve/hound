-- Hound: Today's one line is off until turned on (Steve, Dec 2026: "the
-- Today page has too many words, is there anyway to turn the one-liner OFF
-- by default"). It was the one Customize Today switch that started on
-- (0283), so every saved set of switches carries "one_line": true unless
-- someone turned it off; this takes that out, so it's off for everyone,
-- and the app's default is off (NO_EXTRAS). Anyone who wants it turns it
-- on in Customize Today. Admin's Customize Today card counts who has it on
-- (line_on). updated_at stays as it was, so "changed in 7 days" isn't
-- everyone.
--
-- Run this once in the SQL Editor.

update public.today_prefs set prefs = prefs - 'one_line' where prefs -> 'one_line' = 'true'::jsonb;

-- Admin (0318's), with who has the one line on.
create or replace function public.admin_today_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
  since date := (now() at time zone 'UTC')::date - 7;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;

  select jsonb_build_object(
    -- An extra on (the one line is on unless turned off, and water's look
    -- isn't an extra, so neither counts).
    'customized', (select count(*) from public.today_prefs t where exists (select 1 from jsonb_each(t.prefs - 'one_line' - 'water_big') e where e.value = 'true'::jsonb)),
    -- 0283: the one line turned off.
    'line_off', (select count(*) from public.today_prefs t where t.prefs -> 'one_line' = 'false'::jsonb),
    -- 0342: it's off until turned on now; who turned it on.
    'line_on', (select count(*) from public.today_prefs t where t.prefs -> 'one_line' = 'true'::jsonb),
    'saved', (select count(*) from public.today_prefs),
    'customized_7d', (select count(*) from public.today_prefs t where t.updated_at >= now() - interval '7 days'),
    'extras', (
      select jsonb_object_agg(k, (select count(*) from public.today_prefs t where t.prefs -> k = 'true'::jsonb))
      from unnest(array['week', 'rank', 'journey', 'fasting_card', 'holiday', 'hound_top', 'goals_card']) k
    ),
    -- 0318: water on Your day, among people with a water goal.
    'water', jsonb_build_object(
      'big', (select count(*) from public.water_goals w join public.today_prefs t using (user_id) where t.prefs -> 'water_big' = 'true'::jsonb),
      'slim', (select count(*) from public.water_goals w left join public.today_prefs t using (user_id) where coalesce(t.prefs -> 'water_big', 'false'::jsonb) <> 'true'::jsonb)
    ),
    'taps_7d', coalesce((
      select jsonb_object_agg(what, jsonb_build_object('people', people, 'taps', taps))
      from (
        select what, count(distinct user_id) as people, sum(n) as taps
        from public.today_taps where day > since group by what
      ) g
    ), '{}'::jsonb),
    'tapped_ever', (select count(distinct user_id) from public.today_taps where what <> 'customize')
  ) into result;
  return result;
end;
$$;
