-- 0535: a Global's place prizes up to 10,000 Bones each (Steve, Dec 2026: he
-- typed 5,000 / 3,000 / 1,000 for the Annual Move points challenge and Create
-- quietly cut each to 1,000, 0107's limit from when Globals were small).
-- The column allows up to 25,000 so an Extreme Golf Global (0401, prizes
-- times golf_config.extreme_mult) still fits; what an admin types is 0 to
-- 10,000.

alter table public.challenges drop constraint if exists challenges_prize_bones_check;
alter table public.challenges add constraint challenges_prize_bones_check check (
  prize_bones is null or (array_length(prize_bones, 1) = 3 and 0 <= all (prize_bones) and 25000 >= all (prize_bones))
);

create or replace function public.set_global_prizes(p_challenge_id uuid, p_first integer, p_second integer, p_third integer)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges x where x.id = p_challenge_id for update;
  if not found or not c.is_global then
    raise exception 'That isn''t a global challenge.';
  end if;
  if c.places_paid_at is not null then
    raise exception 'Its places have already been paid.';
  end if;
  if least(p_first, p_second, p_third) < 0 or greatest(p_first, p_second, p_third) > 10000 then
    raise exception 'Prizes are 0 to 10,000 Bones.';
  end if;
  update public.challenges x
    set prize_bones = case when coalesce(p_first, 0) + coalesce(p_second, 0) + coalesce(p_third, 0) = 0 then null
                           else array[coalesce(p_first, 0), coalesce(p_second, 0), coalesce(p_third, 0)] end
    where x.id = p_challenge_id;
end;
$$;
revoke execute on function public.set_global_prizes(uuid, integer, integer, integer) from public, anon;
grant execute on function public.set_global_prizes(uuid, integer, integer, integer) to authenticated;
