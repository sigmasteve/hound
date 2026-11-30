-- 0300: A punt's spin and roll (Steve, Nov 2026: "can the ball bounce some
-- after landing and maybe a vertical slider for spin/backspin (if folks
-- want to use it)").
--
-- A punt now rolls after it lands, and where it stops is what scores:
--   roll    about 4 yards with no spin; topspin (spin 100) rolls up to
--           about 11, backspin (-100) checks up and comes back about 3
--           (4 + 7 * spin/100, give or take 1.5 by the try's noise).
--   carry   heavy spin of either kind costs up to 3 yards in the air
--           (3 * |spin|/100), so the slider is a choice, not free yards.
--   score   where it stops: 100 or past is a touchback (45), carried in
--           or rolled in; 90-99 is inside the 10 (net yards + 10); else
--           the net yards (from your 35 to where it stopped).
-- So a big leg backspins to stop inside the 10, and a short one adds
-- topspin for the roll. Spin is optional: the slider starts in the middle.
-- football_try takes p_spin (default 0, the punt's only) and keeps it on
-- the try; admin_football_overview counts punts with backspin and topspin.
--
-- Run this once, after 0299, in the SQL Editor.

alter table public.football_tries add column if not exists spin integer not null default 0 check (spin between -100 and 100);

drop function if exists public.football_punt(int, int, numeric, numeric);
create or replace function public.football_punt(p_power int, p_accuracy int, s numeric, n numeric, p_spin int default 0)
returns jsonb
language plpgsql
immutable
as $$
declare
  p numeric := p_power / 100.0;
  a numeric := p_accuracy / 100.0;
  sp numeric := greatest(-100, least(100, coalesce(p_spin, 0))) / 100.0;
  q numeric;
  carry int;
  shank boolean;
  landing int;
  roll int;
  spot int;
  net int;
  score int;
  outcome text;
begin
  q := greatest(0, 1 - abs(p - 0.66) * 2.2);
  carry := round((25 + 35 * q) * s + 3 * n - 3 * abs(sp));
  shank := abs(a) > 0.8;
  if shank then
    carry := round(carry * 0.6);
  end if;
  landing := 35 + carry;
  roll := round(4 + 7 * sp + 1.5 * n);
  spot := landing + roll;
  if landing >= 100 then
    -- Carried into the end zone: no roll.
    roll := 0;
    spot := 100;
    score := 45;
    outcome := 'touchback';
  elsif spot >= 100 then
    roll := 100 - landing;
    spot := 100;
    score := 45;
    outcome := 'rolled_in';
  elsif spot >= 90 then
    score := spot - 35 + 10;
    outcome := 'inside10';
  else
    score := greatest(0, spot - 35);
    outcome := case when shank then 'shank' else 'punt' end;
  end if;
  net := spot - 35;
  return jsonb_build_object('score', score, 'result', jsonb_build_object(
    'distance', net, 'carry', carry, 'landing', landing, 'roll', roll, 'spot', spot,
    'spin', round(sp * 100)::int, 'lateral', round(a * 20)::int, 'outcome', outcome));
end;
$$;
revoke execute on function public.football_punt(int, int, numeric, numeric, int) from public, anon, authenticated;

-- A try, now with the punt's spin. The old five-argument one goes, so a
-- call with five arguments isn't ambiguous (the spin defaults to 0).
drop function if exists public.football_try(uuid, text, int, int, int);
create or replace function public.football_try(p_challenge uuid, p_event text, p_choice int, p_power int, p_accuracy int, p_spin int default 0)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.football_games%rowtype;
  a record;
  today date;
  v_reason text;
  v_choice int;
  pw int;
  acc int;
  sp int;
  is_extra boolean;
  used int;
  n int;
  v_noise numeric;
  r jsonb;
  v_score int;
  v_word text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.football_games where challenge_id = p_challenge;
  if c.id is null or c.kind::text <> 'football' or g.challenge_id is null then
    raise exception 'That isn''t a Punt, Pass & Kick game.';
  end if;
  if p_event is null or p_event not in ('punt', 'pass', 'kick') then
    raise exception 'Pick Punt, Pass or Kick.';
  end if;
  if not g.events ? p_event then
    raise exception 'This game doesn''t have the %.', public.football_label(p_event);
  end if;
  if p_event = 'pass' and (p_choice is null or p_choice not in (10, 25, 40)) then
    raise exception 'A pass goes 10, 25 or 40 yards.';
  end if;
  if p_event = 'kick' and (p_choice is null or p_choice not in (30, 40, 50)) then
    raise exception 'A field goal is from 30, 40 or 50 yards.';
  end if;
  if p_event = 'punt' and coalesce(p_choice, 0) <> 0 then
    raise exception 'A punt has no distance to pick.';
  end if;
  v_choice := coalesce(p_choice, 0);
  pw := greatest(0, least(100, coalesce(p_power, 0)));
  acc := greatest(-100, least(100, coalesce(p_accuracy, 0)));
  -- Spin is the punt's alone (0300): -100 backspin to 100 topspin.
  sp := case when p_event = 'punt' then greatest(-100, least(100, coalesce(p_spin, 0))) else 0 end;

  perform 1 from public.football_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.football_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;

  today := public.soccer_today(me);
  select * into a from public.football_allow(p_challenge, me, today);
  used := case p_event when 'punt' then a.used_punt when 'pass' then a.used_pass else a.used_kick end;
  if used < 3 then
    is_extra := false;
  elsif a.extra_used < a.extra_total then
    is_extra := true;
  else
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    raise exception 'No % tries left today.%', public.football_label(p_event),
      case when a.next_extra_at is not null
        then ' Your next extra try comes at ' || to_char(a.next_extra_at, 'FM999,999') || v_word || '.'
        else ' Back tomorrow.' end;
  end if;

  select count(*) + 1 into n from public.football_tries t where t.challenge_id = p_challenge and t.user_id = me and t.day = today;
  v_noise := public.football_noise(p_challenge, me, today, n);
  r := case p_event
    when 'punt' then public.football_punt(pw, acc, a.strength, v_noise, sp)
    when 'pass' then public.football_pass(v_choice, pw, acc, a.strength, v_noise)
    else public.football_kick(v_choice, pw, acc, a.strength, v_noise) end;
  v_score := (r ->> 'score')::int;

  insert into public.football_tries (challenge_id, user_id, day, n, event, choice, power, accuracy, spin, noise, strength, extra, score, result)
    values (p_challenge, me, today, n, p_event, v_choice, pw, acc, sp, v_noise, a.strength, is_extra, v_score, r -> 'result');
  perform public.football_refresh(p_challenge, me);

  return jsonb_build_object('score', v_score, 'result', r -> 'result', 'n', n, 'extra', is_extra,
    'state', public.football_state(p_challenge, null));
end;
$$;
revoke execute on function public.football_try(uuid, text, int, int, int, int) from public, anon;
grant execute on function public.football_try(uuid, text, int, int, int, int) to authenticated;

-- Admin: how the punts are spun this week.
CREATE OR REPLACE FUNCTION public.admin_football_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_best record;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select r.yards, r.end_reason, public.golf_name(r.user_id) as name into v_best
    from public.football_runs r where r.ran_at > now() - interval '7 days'
    order by r.yards desc, r.score desc, r.ran_at limit 1;
  return jsonb_build_object(
    'games_live', (select count(*) from public.football_games g join public.challenges c on c.id = g.challenge_id
                   where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
    'games_all', (select count(*) from public.football_games),
    'players', (select count(*) from public.football_players),
    'played_ever', (select count(*) from public.football_players p where p.tries + p.runs > 0),
    'players_7d', (select count(distinct u) from (
        select t.user_id as u from public.football_tries t where t.tried_at > now() - interval '7 days'
        union select r.user_id from public.football_runs r where r.ran_at > now() - interval '7 days') z),
    'tries_7d', (select jsonb_build_object(
        'punt', count(*) filter (where t.event = 'punt'),
        'pass', count(*) filter (where t.event = 'pass'),
        'kick', count(*) filter (where t.event = 'kick'))
      from public.football_tries t where t.tried_at > now() - interval '7 days'),
    'punt_spin_7d', (select jsonb_build_object(
        'back', count(*) filter (where t.spin < 0),
        'none', count(*) filter (where t.spin = 0),
        'top', count(*) filter (where t.spin > 0))
      from public.football_tries t where t.tried_at > now() - interval '7 days' and t.event = 'punt'),
    'extra_tries_7d', (select count(*) from public.football_tries t where t.tried_at > now() - interval '7 days' and t.extra),
    'runs_7d', (select count(*) from public.football_runs r where r.ran_at > now() - interval '7 days'),
    'tds_7d', (select count(*) from public.football_runs r where r.ran_at > now() - interval '7 days' and r.end_reason = 'td'),
    -- A day someone played in the last 7 days: its score, on average.
    'avg_day_score_7d', (select round(avg(public.football_day_score(d.challenge_id, d.user_id, d.day)), 1) from (
        select t.challenge_id, t.user_id, t.day from public.football_tries t where t.tried_at > now() - interval '7 days'
        union select r.challenge_id, r.user_id, r.day from public.football_runs r where r.ran_at > now() - interval '7 days') d),
    'best_run_7d', v_best.yards,
    'best_run_7d_name', v_best.name,
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.run_bones), 0) from public.football_players p));
end;
$function$;
revoke execute on function public.admin_football_overview() from public, anon;
grant execute on function public.admin_football_overview() to authenticated;
