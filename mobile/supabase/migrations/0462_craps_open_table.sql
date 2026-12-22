-- 0462: Hound Craps, open the whole table in a game already running
-- (Steve, Dec 2026: "Users are complaining about craps not having everything
-- unlocked"). Create's Bets: Any bet (0417) is set only before the first
-- roll, so a game made with Unlock as you play stayed that way. Now the
-- game's creator (or an admin, for any game) can open every bet at any time
-- while it runs. One way only: a table never closes bets people may already
-- have down, and everyone at the table gets the same table.

-- Whether the caller may open this game's whole table now.
create or replace function public.craps_can_open(p_challenge uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1
    from public.challenges c
    join public.craps_games g on g.challenge_id = c.id
    where c.id = p_challenge
      and c.kind::text = 'craps'
      and g.bets = 'unlock'
      and c.score_settled_at is null and now() < c.ends_at
      and auth.uid() is not null
      and (c.created_by = auth.uid()
           or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin))
  );
$$;
revoke execute on function public.craps_can_open(uuid) from public, anon;
grant execute on function public.craps_can_open(uuid) to authenticated;

-- Open it: every bet, for everyone in the game, from the next roll.
create or replace function public.craps_open_table(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' then
    raise exception 'That isn''t a Hound Craps game.';
  end if;
  select * into g from public.craps_games where challenge_id = p_challenge for update;
  if g.challenge_id is null then
    raise exception 'This Hound Craps isn''t set up yet.';
  end if;
  if not (c.created_by = me or exists (select 1 from public.profiles p where p.id = me and p.is_admin)) then
    raise exception 'Only the game''s creator can open the table.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at then
    raise exception 'This game is over.';
  end if;
  if g.bets <> 'any' then
    update public.craps_games set bets = 'any' where challenge_id = p_challenge returning * into g;
  end if;
  return jsonb_build_object('chips_mode', g.chips_mode, 'top_up', g.top_up, 'bets', g.bets, 'training', g.training);
end;
$$;
revoke execute on function public.craps_open_table(uuid) from public, anon;
grant execute on function public.craps_open_table(uuid) to authenticated;
