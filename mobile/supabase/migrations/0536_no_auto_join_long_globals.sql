-- 0536: new accounts are never put in a long Global without choosing it
-- (Steve, Dec 31 2026: "I wouldn't want someone to be auto-joined to an
-- annual 1500 cycling miles challenge").
--
-- auto_join_candidates (0222, last changed by 0417) is the list the welcome
-- wizard's "Your first games" ticks (welcome_join_globals) and Today's first
-- open sweeps (auto_join_open_globals). It now leaves out Extended distance
-- (challenges.extended, 0423: the year-long miles and Move points ones) and
-- any Global longer than 45 days, extended or not. They still show in Games
-- → Join, Try this and the yard, and anyone can join them there.
--
-- Run this once, after 0535, in the SQL Editor. No app update needed.

CREATE OR REPLACE FUNCTION public.auto_join_candidates(p_user uuid)
 RETURNS SETOF challenges
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    select x.* from public.challenges x
    where x.is_global and not coalesce(x.community, false)
      and x.kind::text not in ('seventyfive', 'checklist')
      and now() < x.ends_at
      and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = x.id and cp.user_id = p_user)
      -- The Derby and the Shootout take nobody until they're set up.
      and (x.kind::text <> 'derby' or exists (select 1 from public.derby_games g where g.challenge_id = x.id))
      and (x.kind::text <> 'shootout' or exists (select 1 from public.shootout_games g where g.challenge_id = x.id))
      -- 0298: nor does Punt, Pass & Kick.
      and (x.kind::text <> 'football' or exists (select 1 from public.football_games g where g.challenge_id = x.id))
      -- 0313: nor Kennel Lanes.
      and (x.kind::text <> 'bowling' or exists (select 1 from public.lanes_games g where g.challenge_id = x.id))
      -- 0314: nor Ramp Roll.
      and (x.kind::text <> 'ramproll' or exists (select 1 from public.ramp_games g where g.challenge_id = x.id))
      -- 0331: nor Putt-Putt.
      and (x.kind::text <> 'puttputt' or exists (select 1 from public.putt_games g where g.challenge_id = x.id))
      -- 0334: nor Breakaway.
      and (x.kind::text <> 'breakaway' or exists (select 1 from public.breakaway_games g where g.challenge_id = x.id))
      -- 0375: nor Cricket Nets.
      and (x.kind::text <> 'nets' or exists (select 1 from public.nets_games g where g.challenge_id = x.id))
      -- 0382: nor the 3-Point Contest.
      and (x.kind::text <> 'threept' or exists (select 1 from public.threept_games g where g.challenge_id = x.id))
      -- 0384: nor Hound Dunk.
      and (x.kind::text <> 'dunk' or exists (select 1 from public.dunk_games g where g.challenge_id = x.id))
      -- 0417: nor Hound Craps.
      and (x.kind::text <> 'craps' or exists (select 1 from public.craps_games g where g.challenge_id = x.id))
      -- 0536: never a long one (Extended distance, or over 45 days).
      and not coalesce(x.extended, false)
      and x.ends_at - x.starts_at <= interval '45 days'
      -- 0351: a Global for some countries offers itself only there.
      and (x.audience_countries is null or public.country_of_user(p_user) = any(x.audience_countries))
    order by
      case when x.starts_at <= now() and x.ends_at > now() + interval '2 days' then 0
           when x.starts_at > now() then 1 else 2 end,
      case when x.starts_at <= now() then x.ends_at else x.starts_at end
$function$;
revoke execute on function public.auto_join_candidates(uuid) from public, anon, authenticated;
