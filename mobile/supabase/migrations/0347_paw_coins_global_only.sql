-- Hound: Paw Coins only from Global challenges (Steve, Dec 2026: "Paw
-- coins only for Global challenges").
--
-- The Prize Counter's wallet (0243) filled from two places: a Paw Slots
-- challenge's coins when it's settled, and Ramp Roll's balls (0314; 0345
-- already pays those in a Global only). A friends' or community game can be
-- made by anyone, as often as they like, so only a Global fills the
-- wallet now: in any other Paw Slots game the coins are its score and its
-- place, as they are during play, and stay there.
--
-- Run this once, after 0346, in the SQL Editor.

create or replace function public.paw_wallet_on_settle()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  coins int;
begin
  if new.kind is distinct from 'slots_result' or new.challenge_id is null then
    return new;
  end if;
  -- 0347: a Global only.
  if not exists (select 1 from public.challenges c where c.id = new.challenge_id and c.is_global) then
    return new;
  end if;
  select sp.coins into coins from public.slots_players sp where sp.challenge_id = new.challenge_id and sp.user_id = new.user_id;
  if coalesce(coins, 0) <= 0 then
    return new;
  end if;
  insert into public.paw_wallet_log (user_id, challenge_id, amount) values (new.user_id, new.challenge_id, coins)
  on conflict do nothing;
  if found then
    insert into public.paw_wallets (user_id, balance, earned) values (new.user_id, coins, coins)
    on conflict (user_id) do update set balance = public.paw_wallets.balance + excluded.balance,
                                        earned = public.paw_wallets.earned + excluded.earned, updated_at = now();
  end if;
  return new;
end;
$$;
revoke execute on function public.paw_wallet_on_settle() from public, anon, authenticated;
