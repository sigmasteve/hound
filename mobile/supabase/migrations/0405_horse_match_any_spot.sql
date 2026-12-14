-- H-O-R-S-E: a shot set from a far spot can be matched without unlocking it
-- (0405; Steve, Dec 2026: "I set a shot, and my opponent should be able to
-- match it, within his time frame. It looks like he has to unlock it, but
-- it's still within 24 hours").
--
-- Until now matching a shot from the stands, the rafters, the lot or the
-- rooftop needed the matcher's own big day too (0209), so someone who
-- couldn't reach 15,000 in their 24 hours took the letter without a try.
-- Unlocking a spot is still what lets you SET a shot from it; the shot
-- you're matching is open to you because the setter earned it.
--
-- Run once in the SQL Editor (after 0209; independent of 0403 and 0404).

create or replace function public.horse_locked(p_challenge_id uuid, p_user uuid, p_spot jsonb)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  far jsonb := public.horse_far(p_spot ->> 'kind');
  place text;
begin
  if far is null or public.horse_best_day(p_challenge_id, p_user) >= (far ->> 'need')::int then
    return null;
  end if;
  -- Matching the shot that's waiting on you: its spot is open.
  if exists (
    select 1 from public.horse_games g
    where g.challenge_id = p_challenge_id and g.status = 'active'
      and g.turn_user = p_user and g.turn_kind = 'match'
      and g.pending -> 'spot' ->> 'kind' = p_spot ->> 'kind'
  ) then
    return null;
  end if;
  place := case p_spot ->> 'kind' when 'stands' then 'the stands' when 'rafters' then 'the rafters'
    when 'lot' then 'the parking lot' else 'the rooftop across the street' end;
  return 'A ' || ((far ->> 'need')::int / 1000) || 'K day unlocks ' || place || ' for the rest of the game.';
end;
$$;
revoke execute on function public.horse_locked(uuid, uuid, jsonb) from public, anon, authenticated;

-- To undo: horse_locked as in 0209 (without the match check).
