-- 0424: Today's sections close each morning unless you keep them open
-- (Steve, Dec 2026: "I want the Today sections to be close each morning. The
-- Customize today can be reversed to ask to keep them open. Default closed is
-- a better view"). 0400's "Close them each morning" (close_daily) was off
-- unless turned on, and the app saves every switch with each change, so most
-- people have it stored off; a new key, keep_open, starts off for everyone:
-- off, a section opened on an earlier day starts closed again; on, it stays
-- open. close_daily is no longer read. Admin's Customize Today counts who
-- keeps them open.

create or replace function public.set_today_prefs(p_prefs jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  allowed constant text[] := array['week', 'rank', 'journey', 'fasting_card', 'holiday', 'hound_top', 'one_line', 'goals_card', 'water_big', 'board_high', 'close_daily', 'keep_open'];
  cleaned jsonb;
  kept jsonb;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into cleaned
    from jsonb_each(case when jsonb_typeof(p_prefs) = 'object' then p_prefs else '{}'::jsonb end) e
    where e.key = any (allowed) and jsonb_typeof(e.value) = 'boolean';
  -- 0400: the order of Today's three sections, kept when not sent.
  if jsonb_typeof(p_prefs -> 'order') = 'array' and jsonb_array_length(p_prefs -> 'order') = 3
     and (select count(distinct v) from jsonb_array_elements_text(p_prefs -> 'order') v where v in ('hound', 'move', 'games')) = 3 then
    cleaned := cleaned || jsonb_build_object('order', p_prefs -> 'order');
  else
    select t.prefs -> 'order' into kept from public.today_prefs t where t.user_id = caller;
    if jsonb_typeof(kept) = 'array' then
      cleaned := cleaned || jsonb_build_object('order', kept);
    end if;
  end if;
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
    'customized', (select count(*) from public.today_prefs t where exists (select 1 from jsonb_each(t.prefs - 'one_line' - 'water_big' - 'order') e where e.value = 'true'::jsonb)),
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
    -- 0400: who moved Today's sections, and what they put first.
    'ordered', (select count(*) from public.today_prefs t where jsonb_typeof(t.prefs -> 'order') = 'array'),
    'close_daily', (select count(*) from public.today_prefs t where t.prefs -> 'close_daily' = 'true'::jsonb),
    'keep_open', (select count(*) from public.today_prefs t where t.prefs -> 'keep_open' = 'true'::jsonb),
    'first', jsonb_build_object(
      'hound', (select count(*) from public.today_prefs t where t.prefs -> 'order' ->> 0 = 'hound'),
      'move', (select count(*) from public.today_prefs t where t.prefs -> 'order' ->> 0 = 'move'),
      'games', (select count(*) from public.today_prefs t where t.prefs -> 'order' ->> 0 = 'games')),
    'tapped_ever', (select count(distinct user_id) from public.today_taps where what <> 'customize')
  ) into result;
  return result;
end;
$$;
revoke execute on function public.admin_today_overview() from public, anon;
grant execute on function public.admin_today_overview() to authenticated;
