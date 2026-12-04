-- Hound: Breathless minutes' history (Steve, Dec 2026: "Is there a way to
-- see history or at least click on the bar graphs to see the total, along
-- with adding a trend line").
--
-- The Breathless screen shows 7, 30 or 90 days. Days from before it was
-- turned on (or that the phone never sent) are worked out from Health's
-- heart rate on the phone and saved here once, so:
--
--   my_breathless_days(p_from, p_to)   your days in a range (120 at most)
--   record_breathless                  takes up to 31 days at a time, from
--                                      120 days back (it was 8 and 8)
--
-- Run this once, after 0315, in the SQL Editor.

create or replace function public.my_breathless_days(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 120 then
    raise exception 'A range of up to 120 days.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('day', d.day, 'minutes', d.minutes, 'zone_bpm', d.zone_bpm, 'stretches', d.stretches) order by d.day)
    from public.breathless_days d where d.user_id = me and d.day between p_from and p_to), '[]'::jsonb);
end;
$$;
revoke execute on function public.my_breathless_days(date, date) from public, anon;
grant execute on function public.my_breathless_days(date, date) to authenticated;

-- The phone's count for its days: [{day, minutes, zone, max, stretches}],
-- recent ones as they change and older ones once, from Health.
create or replace function public.record_breathless(p_days jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  today date := (now() at time zone coalesce((select p.time_zone from public.profiles p where p.id = auth.uid()), 'UTC'))::date;
  d jsonb;
  v_day date;
  v_zone int;
  v_max int;
  v_max_day date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if jsonb_typeof(p_days) is distinct from 'array' or jsonb_array_length(p_days) > 31 then
    raise exception 'Up to 31 days at a time.';
  end if;
  for d in select x from jsonb_array_elements(p_days) x loop
    v_day := (d ->> 'day')::date;
    -- From 120 days back (history from Health) to today in any time
    -- zone (the phone's own date).
    continue when v_day < today - 120 or v_day > today + 1;
    v_zone := (d ->> 'zone')::int;
    if v_zone is not null and v_zone not between 81 and 230 then
      v_zone := null;
    end if;
    insert into public.breathless_days (user_id, day, minutes, zone_bpm, max_bpm, stretches, updated_at)
      -- No heart rate (no zone): no minutes.
      values (me, v_day, case when v_zone is null then 0 else greatest(0, least(1440, coalesce((d ->> 'minutes')::int, 0))) end,
              v_zone,
              nullif(greatest(120, least(230, coalesce((d ->> 'max')::int, 0))), 120),
              case when jsonb_typeof(d -> 'stretches') = 'array' and jsonb_array_length(d -> 'stretches') <= 50 then d -> 'stretches' else '[]'::jsonb end,
              now())
    on conflict (user_id, day) do update set
      minutes = excluded.minutes, zone_bpm = excluded.zone_bpm, max_bpm = excluded.max_bpm,
      stretches = excluded.stretches, updated_at = now();
    -- The newest day's max is the one to keep.
    if (d ->> 'max')::int between 120 and 230 and (v_max_day is null or v_day >= v_max_day) then
      v_max := (d ->> 'max')::int;
      v_max_day := v_day;
    end if;
  end loop;
  if v_max is not null then
    update public.breathless_prefs set max_bpm = v_max where user_id = me;
  end if;
end;
$$;
revoke execute on function public.record_breathless(jsonb) from public, anon;
grant execute on function public.record_breathless(jsonb) to authenticated;
