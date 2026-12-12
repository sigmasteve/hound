-- H-O-R-S-E replays (Steve, Dec 2026, a player in Talk: "I couldn't see it
-- go in ... Should have a replay option"). A shot as the game hands it back
-- (horse_live's last, the card's recent shots) now carries how the release
-- went: its timing (the meter's mark less the middle, -0.5..0.5) and the
-- green's width it was judged against, so the phone can replay a miss short,
-- long or rimmed out as it really went. Nothing else changes.

create or replace function public.horse_shot_json(s public.horse_shots, p_over_chair boolean)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'by', s.user_id, 'kind', s.kind, 'spot', s.spot, 'calls', to_jsonb(s.calls), 'made', s.made, 'swish', s.swish,
    'stars', s.stars, 'highlight', s.highlight, 'timeout', s.timeout, 'at', s.created_at,
    'timing', s.timing, 'win', s.win,
    'description', case when s.spot is not null then public.horse_describe(s.spot, s.calls, p_over_chair) end);
$$;
revoke execute on function public.horse_shot_json(public.horse_shots, boolean) from public, anon, authenticated;
