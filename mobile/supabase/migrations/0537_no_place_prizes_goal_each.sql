-- 0537: no top-three prizes on a challenge where each person chases their
-- own goal (Steve, Dec 2026: "I do want to drop the top-three prizes for
-- these type of accountability challenges on a platform level"; "You vs
-- You"). That's a goal each (`distance_per_person`, which every Extended
-- distance challenge is, miles or Move points) and, as before, 75 Day and
-- Checklist, which pay_global_places already skipped. Reaching your own
-- goal still pays extended_config.finish_bones and the Distance Finisher
-- badge (0423).
--
-- A trigger keeps prize_bones empty on those rows, so an older app's
-- Create (which sets prizes after extended_setup) or the Admin screen
-- can't put them back: the prizes quietly don't save, and the challenge
-- shows none. Sponsor prizes (0391/0532) are the sponsor's and untouched.

create or replace function public.challenge_has_no_places(c public.challenges)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(c.distance_per_person, false)
      or coalesce(c.extended, false)
      or c.kind::text in ('seventyfive', 'checklist');
$$;
revoke execute on function public.challenge_has_no_places(public.challenges) from public, anon, authenticated;

create or replace function public.challenges_no_place_prizes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.prize_bones is null then
    return new;
  end if;
  if public.challenge_has_no_places(new) then
    new.prize_bones := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.challenges_no_place_prizes() from public, anon, authenticated;

-- "zz_" so it runs after every other BEFORE trigger on challenges and sees
-- the row as it will be saved.
drop trigger if exists zz_challenges_no_place_prizes on public.challenges;
create trigger zz_challenges_no_place_prizes
  before insert or update of prize_bones, distance_per_person, extended, kind on public.challenges
  for each row execute function public.challenges_no_place_prizes();

-- The ones already made with prizes and not yet paid (Steve said yes for
-- the two 2027 mile challenges, Dec 31).
update public.challenges c
  set prize_bones = null
  where c.prize_bones is not null
    and c.places_paid_at is null
    and public.challenge_has_no_places(c);
