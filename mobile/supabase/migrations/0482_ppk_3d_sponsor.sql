-- 0482: Punt, Pass & Kick in 3D, and its sponsor (Steve, Dec 2026: "update
-- Punt, Pass, and Kick for more interaction and maybe 3D ... I like the
-- swiping of the dunk contest and the 3pt shootout"; then "Swipe as the
-- default. Passing read the field and throw. Sponsor on the posts and other
-- places"; PK1-PK7 on the design canvas).
--
-- The swipe is read on the phone into the meter's own two numbers (power,
-- accuracy), so the scoring is 0298 / 0300's as before. This adds:
--   football_tries.via     'swipe' or 'meter' (null from an older app), and
--                          timing_ms, the swipe's release against its ring.
--   The sponsor surface 'football' (0363's campaigns), placements:
--     chip       "Presented by" on the screen
--     posts      the post's pad and a banner under the crossbar
--     endzone    their name in the far end zone
--     screen     the big screen over the stand
--     stand      boards along the sideline walls
--     gold_kick  the golden ball: the day's first try is in their gold and
--                scores football_config.gold_mult (×2)
--     box        a box in the punt's coffin corner: a punt that stops 88 to
--                99 and aimed right (0300's lateral 8 or more) scores
--                football_config.box_mult (×2)
--     extra_try  a visit to their page from the game: football_config
--                .visit_tries more tries today (1), once a challenge a day
--                (sponsor_rewards kind 'try', with its challenge)
--     finish     their message and link when the day's tries are done
--   football_allow's extras add the visit's tries.
--   football_sponsor(challenge): the live campaign as the game shows it.
--   football_sponsor_visit(challenge): the visit's tries.
--   admin_football_overview: swipe vs meter, the timing, the golden balls,
--   the box, the visits; admin_set_football_config for the three numbers.
--
-- Run this once, in the SQL Editor.

-- ── The tries: how each was played ──

alter table public.football_tries add column if not exists via text check (via in ('swipe', 'meter'));
alter table public.football_tries add column if not exists timing_ms integer check (timing_ms between -5000 and 5000);
alter table public.football_tries add column if not exists gold boolean not null default false;
alter table public.football_tries add column if not exists box boolean not null default false;

create table if not exists public.football_config (
  id int primary key default 1 check (id = 1),
  visit_tries int not null default 1 check (visit_tries between 0 and 5),
  gold_mult numeric not null default 2 check (gold_mult between 1 and 5),
  box_mult numeric not null default 2 check (box_mult between 1 and 5),
  updated_at timestamptz not null default now()
);
insert into public.football_config (id) values (1) on conflict (id) do nothing;
alter table public.football_config enable row level security;

-- ── The sponsor surface ──

alter table public.sponsor_campaigns drop constraint if exists sponsor_campaigns_surface_check;
alter table public.sponsor_campaigns add constraint sponsor_campaigns_surface_check
  check (surface in ('fetch_trail', 'range', 'threept', 'dunk', 'football'));

alter table public.sponsor_campaigns drop constraint if exists sponsor_campaigns_placements_check;
alter table public.sponsor_campaigns add constraint sponsor_campaigns_placements_check check (placements <@ array[
  'chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run',
  'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish',
  'court', 'rafters', 'money', 'deep', 'car',
  'posts', 'endzone', 'screen', 'stand', 'gold_kick', 'box', 'extra_try']);
alter table public.sponsor_stats drop constraint if exists sponsor_stats_placement_check;
alter table public.sponsor_stats add constraint sponsor_stats_placement_check check (placement in (
  'chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run',
  'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish',
  'court', 'rafters', 'money', 'deep', 'car',
  'posts', 'endzone', 'screen', 'stand', 'gold_kick', 'box', 'extra_try'));

alter table public.sponsor_rewards drop constraint if exists sponsor_rewards_kind_check;
alter table public.sponsor_rewards add constraint sponsor_rewards_kind_check check (kind in ('continue', 'treats', 'ball', 'car', 'try'));

-- 0384's, with Punt, Pass & Kick's placements.
CREATE OR REPLACE FUNCTION public.note_sponsor(p_campaign uuid, p_events jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  e jsonb;
  d date;
begin
  if me is null or p_campaign is null or jsonb_typeof(p_events) <> 'array' then
    return;
  end if;
  if not exists (select 1 from public.sponsor_campaigns c where c.id = p_campaign) then
    return;
  end if;
  d := public.soccer_today(me);
  for e in select * from jsonb_array_elements(p_events) limit 12 loop
    continue when coalesce(e ->> 'placement', '') not in ('chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run',
                                                           'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish',
                                                           'court', 'rafters', 'money', 'deep', 'car',
                                                           'posts', 'endzone', 'screen', 'stand', 'gold_kick', 'box', 'extra_try');
    insert into public.sponsor_stats as s (campaign_id, user_id, day, placement, views, seconds, taps)
    values (p_campaign, me, d, e ->> 'placement',
            least(greatest(coalesce((e ->> 'views')::int, 0), 0), 500),
            least(greatest(coalesce((e ->> 'seconds')::int, 0), 0), 3600),
            least(greatest(coalesce((e ->> 'taps')::int, 0), 0), 20))
    on conflict (campaign_id, user_id, day, placement) do update set
      views = s.views + excluded.views,
      seconds = s.seconds + excluded.seconds,
      taps = s.taps + excluded.taps;
  end loop;
exception when others then
  -- Counts never get in the way.
  null;
end;
$function$;
revoke execute on function public.note_sponsor(uuid, jsonb) from public, anon;
grant execute on function public.note_sponsor(uuid, jsonb) to authenticated;

-- The tries a visit gave today, in this challenge.
create or replace function public.football_visit_tries(p_challenge uuid, p_user uuid, p_day date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(r.amount), 0)::int from public.sponsor_rewards r
  join public.sponsor_campaigns x on x.id = r.campaign_id and x.surface = 'football'
  where r.user_id = p_user and r.challenge_id = p_challenge and r.day = p_day and r.kind = 'try';
$$;
revoke execute on function public.football_visit_tries(uuid, uuid, date) from public, anon, authenticated;

-- 0298's, with the visit's tries in the extras.
create or replace function public.football_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, strength numeric, extra_steps int, td_today boolean, extra_total int, extra_used int,
               used_punt int, used_pass int, used_kick int, runs_total int, runs_used int,
               juice int, spins int, stiff_arms int, next_extra_at int)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  points := public.game_steps(p_challenge, p_user, p_day);
  strength := public.football_strength(points);
  extra_steps := least(3, points / 2500);
  td_today := exists (select 1 from public.football_runs r
                      where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day and r.end_reason = 'td');
  extra_total := extra_steps + case when td_today then 1 else 0 end + public.football_visit_tries(p_challenge, p_user, p_day);
  select count(*) filter (where t.extra), count(*) filter (where t.event = 'punt' and not t.extra),
         count(*) filter (where t.event = 'pass' and not t.extra), count(*) filter (where t.event = 'kick' and not t.extra)
    into extra_used, used_punt, used_pass, used_kick
    from public.football_tries t where t.challenge_id = p_challenge and t.user_id = p_user and t.day = p_day;
  runs_total := least(4, 2 + points / 5000);
  select count(*) into runs_used from public.football_runs r
    where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day;
  juice := least(70, 15 + points / 200);
  spins := 1 + least(2, (select count(*) from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered')))::int;
  stiff_arms := least(3, public.move_strength_days(p_user, date_trunc('week', p_day)::date));
  next_extra_at := case when extra_steps < 3 then (extra_steps + 1) * 2500 end;
  return next;
end;
$$;
revoke execute on function public.football_allow(uuid, uuid, date) from public, anon, authenticated;

-- Whether today's golden ball is still to come (the day's first try with a
-- sponsor showing it).
create or replace function public.football_gold_ready(p_challenge uuid, p_user uuid, p_day date)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce('gold_kick' = any ((public.sponsor_live_campaign('football')).placements), false)
     and not exists (select 1 from public.football_tries t where t.challenge_id = p_challenge and t.user_id = p_user and t.day = p_day and t.gold);
$$;
revoke execute on function public.football_gold_ready(uuid, uuid, date) from public, anon, authenticated;

-- The live 'football' campaign, as the game shows it.
create or replace function public.football_sponsor_json(p_challenge uuid, p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  sp public.sponsor_campaigns := public.sponsor_live_campaign('football');
  cf public.football_config := (select x from public.football_config x where x.id = 1);
  given int;
begin
  if sp.id is null then
    return null;
  end if;
  given := public.football_visit_tries(p_challenge, p_user, p_day);
  return jsonb_build_object(
    'campaign', sp.id,
    'name', sp.name,
    'color', sp.color,
    'sign', coalesce(sp.sign_text, upper(left(sp.name, 28))),
    'link', sp.link_url,
    'link_label', sp.link_label,
    'message', sp.message,
    'logo_url', sp.logo_url,
    'placements', to_jsonb(sp.placements),
    'tries', jsonb_build_object(
      'offer', 'extra_try' = any (sp.placements) and coalesce(cf.visit_tries, 0) > 0,
      'n', coalesce(cf.visit_tries, 0),
      'claimed', given > 0),
    'gold', jsonb_build_object('ready', public.football_gold_ready(p_challenge, p_user, p_day), 'mult', coalesce(cf.gold_mult, 2)),
    'box', jsonb_build_object('on', 'box' = any (sp.placements), 'mult', coalesce(cf.box_mult, 2)));
end;
$$;
revoke execute on function public.football_sponsor_json(uuid, uuid, date) from public, anon, authenticated;

-- The game's sponsor, for a player (or anyone who can see the Global).
create or replace function public.football_sponsor(p_challenge uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or c.kind::text <> 'football' then
    raise exception 'That isn''t a Punt, Pass & Kick game.';
  end if;
  if not c.is_global and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    return null;
  end if;
  return public.football_sponsor_json(p_challenge, me, public.soccer_today(me));
end;
$$;
revoke execute on function public.football_sponsor(uuid) from public, anon;
grant execute on function public.football_sponsor(uuid) to authenticated;

-- Back from the sponsor's page: today's extra tries, once a challenge a day
-- (0369's way). The tries given (0 when they were given already).
create or replace function public.football_sponsor_visit(p_challenge uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  sp public.sponsor_campaigns := public.sponsor_live_campaign('football');
  n int := (select visit_tries from public.football_config where id = 1);
  d date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if sp.id is null or coalesce(n, 0) <= 0 or not ('extra_try' = any (sp.placements)) then
    raise exception 'That offer has ended.';
  end if;
  if public.football_reason(p_challenge, me) is not null then
    raise exception 'Join Punt, Pass & Kick to play.';
  end if;
  d := public.soccer_today(me);
  perform 1 from public.football_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  if public.football_visit_tries(p_challenge, me, d) > 0 then
    return 0;
  end if;
  insert into public.sponsor_rewards (campaign_id, user_id, day, kind, amount, challenge_id) values (sp.id, me, d, 'try', n, p_challenge);
  return n;
end;
$$;
revoke execute on function public.football_sponsor_visit(uuid) from public, anon;
grant execute on function public.football_sponsor_visit(uuid) to authenticated;

-- ── A try, with how it was played, the golden ball and the box ──

drop function if exists public.football_try(uuid, text, int, int, int, int);
create or replace function public.football_try(p_challenge uuid, p_event text, p_choice int, p_power int, p_accuracy int, p_spin int default 0,
                                               p_via text default null, p_timing int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.football_games%rowtype;
  cf public.football_config := (select x from public.football_config x where x.id = 1);
  sp public.sponsor_campaigns := public.sponsor_live_campaign('football');
  a record;
  today date;
  v_reason text;
  v_choice int;
  pw int;
  acc int;
  spn int;
  is_extra boolean;
  used int;
  n int;
  v_noise numeric;
  r jsonb;
  v_score int;
  v_word text;
  v_gold boolean := false;
  v_box boolean := false;
  res jsonb;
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
  spn := case when p_event = 'punt' then greatest(-100, least(100, coalesce(p_spin, 0))) else 0 end;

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
    when 'punt' then public.football_punt(pw, acc, a.strength, v_noise, spn)
    when 'pass' then public.football_pass(v_choice, pw, acc, a.strength, v_noise)
    else public.football_kick(v_choice, pw, acc, a.strength, v_noise) end;
  v_score := (r ->> 'score')::int;
  res := r -> 'result';

  -- The sponsor's golden ball: the day's first try.
  v_gold := public.football_gold_ready(p_challenge, me, today);
  -- The sponsor's box: a punt that stops 88 to 99, aimed right.
  v_box := p_event = 'punt' and sp.id is not null and 'box' = any (sp.placements)
           and (res ->> 'spot')::int between 88 and 99 and (res ->> 'lateral')::int >= 8;
  if v_gold and v_score > 0 then
    v_score := round(v_score * coalesce(cf.gold_mult, 2));
  end if;
  if v_box then
    v_score := round(v_score * coalesce(cf.box_mult, 2));
  end if;
  if v_gold then
    res := res || jsonb_build_object('gold', true);
  end if;
  if v_box then
    res := res || jsonb_build_object('box', true);
  end if;

  insert into public.football_tries (challenge_id, user_id, day, n, event, choice, power, accuracy, spin, noise, strength, extra, score, result,
                                     via, timing_ms, gold, box)
    values (p_challenge, me, today, n, p_event, v_choice, pw, acc, spn, v_noise, a.strength, is_extra, v_score, res,
            case when p_via in ('swipe', 'meter') then p_via end,
            case when p_via = 'swipe' and p_timing is not null then greatest(-5000, least(5000, p_timing)) end,
            v_gold, v_box);
  perform public.football_refresh(p_challenge, me);

  return jsonb_build_object('score', v_score, 'result', res, 'n', n, 'extra', is_extra,
    'state', public.football_state(p_challenge, null));
end;
$$;
revoke execute on function public.football_try(uuid, text, int, int, int, int, text, int) from public, anon;
grant execute on function public.football_try(uuid, text, int, int, int, int, text, int) to authenticated;

-- ── Admin ──

create or replace function public.admin_set_football_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.football_config set
    visit_tries = coalesce((p ->> 'visit_tries')::int, visit_tries),
    gold_mult = coalesce((p ->> 'gold_mult')::numeric, gold_mult),
    box_mult = coalesce((p ->> 'box_mult')::numeric, box_mult),
    updated_at = now()
  where id = 1;
  return public.admin_football_overview();
end;
$$;
revoke execute on function public.admin_set_football_config(jsonb) from public, anon;
grant execute on function public.admin_set_football_config(jsonb) to authenticated;

-- 0300's, with how the tries were played and the sponsor's part.
CREATE OR REPLACE FUNCTION public.admin_football_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_best record;
  cf public.football_config := (select x from public.football_config x where x.id = 1);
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
    'avg_day_score_7d', (select round(avg(public.football_day_score(d.challenge_id, d.user_id, d.day)), 1) from (
        select t.challenge_id, t.user_id, t.day from public.football_tries t where t.tried_at > now() - interval '7 days'
        union select r.challenge_id, r.user_id, r.day from public.football_runs r where r.ran_at > now() - interval '7 days') d),
    'best_run_7d', v_best.yards,
    'best_run_7d_name', v_best.name,
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.run_bones), 0) from public.football_players p),
    -- 0482: swipe or meter, the swipes' timing, each event's average score by way.
    'via_7d', (select jsonb_build_object(
        'swipe', count(*) filter (where t.via = 'swipe'),
        'meter', count(*) filter (where t.via = 'meter'),
        'older', count(*) filter (where t.via is null),
        'swipers', count(distinct t.user_id) filter (where t.via = 'swipe'),
        'perfect', count(*) filter (where t.via = 'swipe' and abs(t.timing_ms) <= 90),
        'good', count(*) filter (where t.via = 'swipe' and abs(t.timing_ms) > 90 and abs(t.timing_ms) <= 175),
        'early', count(*) filter (where t.via = 'swipe' and t.timing_ms < -175),
        'late', count(*) filter (where t.via = 'swipe' and t.timing_ms > 175),
        'avg_swipe', round(avg(t.score) filter (where t.via = 'swipe'), 1),
        'avg_meter', round(avg(t.score) filter (where t.via = 'meter'), 1))
      from public.football_tries t where t.tried_at > now() - interval '7 days'),
    'sponsor_7d', (select jsonb_build_object(
        'gold', count(*) filter (where t.gold),
        'box', count(*) filter (where t.box),
        'visits', (select count(*) from public.sponsor_rewards r join public.sponsor_campaigns x on x.id = r.campaign_id and x.surface = 'football'
                   where r.kind = 'try' and r.at > now() - interval '7 days' and not public.is_test_account(r.user_id)),
        'visit_tries_used', count(*) filter (where t.extra and public.football_visit_tries(t.challenge_id, t.user_id, t.day) > 0))
      from public.football_tries t where t.tried_at > now() - interval '7 days'),
    'config', jsonb_build_object('visit_tries', cf.visit_tries, 'gold_mult', cf.gold_mult, 'box_mult', cf.box_mult));
end;
$function$;
revoke execute on function public.admin_football_overview() from public, anon;
grant execute on function public.admin_football_overview() to authenticated;
