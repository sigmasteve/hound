-- 0323: End early works on Pack Wars and a Chase (Steve, Dec 2026: ending
-- a Pack Wars on day 6 of 14 said "Pack Wars runs 7 to 30 days"). Their
-- lengths were checked on every save, and End early (0127) saves a
-- shorter one: today's day number. The lengths still hold when one is
-- made (or turned into one); after that it may only get shorter, never
-- longer than the most it may run.
--
-- Run this once, after 0322, in the SQL Editor.

create or replace function public.pack_check_length()
returns trigger
language plpgsql
as $$
begin
  if new.kind <> 'packs' then
    return new;
  end if;
  if tg_op = 'INSERT' or old.kind is distinct from new.kind then
    if new.duration_days < 7 or new.duration_days > 30 then
      raise exception 'Pack Wars runs 7 to 30 days.';
    end if;
  elsif new.duration_days > greatest(old.duration_days, 30) or new.duration_days < 1 then
    raise exception 'Pack Wars runs 7 to 30 days.';
  end if;
  return new;
end;
$$;
revoke execute on function public.pack_check_length() from public, anon, authenticated;

-- A Chase (0181) was a table rule, which can't tell a new one from one
-- ended early: now a trigger, the same way.
alter table public.challenges drop constraint if exists challenges_tag_chase_length;

create or replace function public.tag_chase_check_length()
returns trigger
language plpgsql
as $$
begin
  if new.tag_mode is distinct from 'chase' then
    return new;
  end if;
  if tg_op = 'INSERT' or old.tag_mode is distinct from new.tag_mode then
    if new.duration_days not between 3 and 14 then
      raise exception using errcode = 'check_violation', message = 'A chase runs 3 to 14 days.';
    end if;
  elsif new.duration_days > greatest(old.duration_days, 14) or new.duration_days < 1 then
    raise exception using errcode = 'check_violation', message = 'A chase runs 3 to 14 days.';
  end if;
  return new;
end;
$$;
revoke execute on function public.tag_chase_check_length() from public, anon, authenticated;

drop trigger if exists tag_chase_check_length on public.challenges;
create trigger tag_chase_check_length
  before insert or update of tag_mode, duration_days on public.challenges
  for each row execute procedure public.tag_chase_check_length();

-- To undo: drop trigger tag_chase_check_length on public.challenges;
-- drop function public.tag_chase_check_length();
-- alter table public.challenges add constraint challenges_tag_chase_length
--   check (tag_mode is distinct from 'chase' or duration_days between 3 and 14);
-- and 0174's pack_check_length.
