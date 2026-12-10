-- Hound: Customize Today → "Move board higher" (Steve, Dec 2026: "the
-- Kennel / Fetch Trail should still be above it and add an option to
-- customize today to shift Move Board higher (below rings)"). The Move
-- board (0359) sits under the Kennel and Fetch Trail; with board_high on,
-- right under Your day. A Today extra like the rest: set_today_prefs keeps
-- it, and Admin → Overview → Status → Customize Today counts it.
--
-- Run this once, after 0359, in the SQL Editor.

create or replace function public.set_today_prefs(p_prefs jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  allowed constant text[] := array['week', 'rank', 'journey', 'fasting_card', 'holiday', 'hound_top', 'one_line', 'goals_card', 'water_big', 'board_high'];
  cleaned jsonb;
  kept jsonb;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into cleaned
    from jsonb_each(case when jsonb_typeof(p_prefs) = 'object' then p_prefs else '{}'::jsonb end) e
    where e.key = any (allowed) and jsonb_typeof(e.value) = 'boolean';
  if not cleaned ? 'water_big' then
    select t.prefs -> 'water_big' into kept from public.today_prefs t where t.user_id = caller;
    if jsonb_typeof(kept) = 'boolean' then
      cleaned := cleaned || jsonb_build_object('water_big', kept);
    end if;
  end if;
  insert into public.today_prefs (user_id, prefs, updated_at)
    values (caller, cleaned, now())
    on conflict (user_id) do update set prefs = excluded.prefs, updated_at = now();
  return cleaned;
end;
$$;

revoke execute on function public.set_today_prefs(jsonb) from public, anon;
grant execute on function public.set_today_prefs(jsonb) to authenticated;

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
      from unnest(array['week', 'rank', 'journey', 'fasting_card', 'holiday', 'hound_top', 'goals_card', 'board_high']) k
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
