-- Hound: a Global for some countries opens at their midnight (Steve, Dec
-- 2026, for Cricket Nets in India: "Can India's day start at their
-- midnight instead?").
--
-- Every player's day is their own date (start_day, 0085), so days 2 onward
-- already turn over at each player's midnight and the last day ends at it.
-- But a challenge opens at starts_at, the creator's midnight: in India a
-- Global made in New York opened at 10:30 AM on its first day.
--
-- Now, when an admin sets a Global's countries (Create → Global → Who sees
-- it, admin_set_challenge_audience), a Global that hasn't opened yet moves
-- to them: starts_at is the first midnight of start_day in any of their
-- time zones, ends_at the last midnight after its last day (so nobody
-- loses the end of their last day), and joining closes as many days in as
-- before. Taking the countries off puts it back on the creator's midnight.
-- start_day, and so every day's number, doesn't change.
--
-- Run this once, after 0001-0375, in the SQL Editor.

create or replace function public.challenge_align_to_audience(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  zones text[];
  first_day date;
  new_start timestamptz;
  new_end timestamptz;
begin
  select * into c from public.challenges where id = p_challenge for update;
  -- Only before it opens: once it has, everyone's day 1 is open already.
  if not found or not c.is_global or now() >= c.starts_at then
    return;
  end if;
  first_day := coalesce(c.start_day, (c.starts_at at time zone 'America/New_York')::date);
  if c.audience_countries is not null and cardinality(c.audience_countries) > 0 then
    select array_agg(distinct z.zone) into zones
      from public.tz_countries z
      join pg_timezone_names n on n.name = z.zone
      where z.country = any(c.audience_countries);
  end if;
  if zones is null then
    -- Everyone: the creator's midnight, as Create sets it.
    zones := array[coalesce((select p.time_zone from public.profiles p
                              join pg_timezone_names n on n.name = p.time_zone
                              where p.id = c.created_by), 'America/New_York')];
  end if;
  select min(first_day::timestamp at time zone z), max((first_day + c.duration_days)::timestamp at time zone z)
    into new_start, new_end
    from unnest(zones) z;
  if new_start is null or new_start = c.starts_at and new_end = c.ends_at then
    return;
  end if;
  update public.challenges set
      starts_at = new_start,
      ends_at = new_end,
      join_closes_at = case when c.join_closes_at is null then null
                            else least(new_end, c.join_closes_at + (new_start - c.starts_at)) end,
      start_day = first_day
    where id = p_challenge;
end;
$$;
revoke execute on function public.challenge_align_to_audience(uuid) from public, anon, authenticated;

create or replace function public.admin_set_challenge_audience(p_challenge uuid, p_countries text[])
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  cs text[];
begin
  perform public.admin_require();
  if not exists (select 1 from public.challenges c where c.id = p_challenge and c.is_global) then
    raise exception 'Only a Global challenge has an audience.';
  end if;
  select array_agg(distinct upper(trim(x)) order by upper(trim(x))) into cs
    from unnest(coalesce(p_countries, '{}'::text[])) x where upper(trim(x)) ~ '^[A-Z]{2}$';
  update public.challenges set audience_countries = case when cardinality(cs) > 0 then cs end where id = p_challenge;
  -- 0376: and it opens at their midnight.
  perform public.challenge_align_to_audience(p_challenge);
end;
$$;
revoke execute on function public.admin_set_challenge_audience(uuid, text[]) from public, anon;
grant execute on function public.admin_set_challenge_audience(uuid, text[]) to authenticated;
