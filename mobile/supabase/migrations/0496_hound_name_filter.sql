-- 0496: no slurs in a hound's name.
--
-- A hound's name shows to friends, on boards, in pushes and in the hound
-- game, so it gets the same slur check as trash talk and chats
-- (trash_talk_has_slur, 0083). set_kennel (0104) is the only place a name is
-- saved; hound_intro_name (0483) and the hound game go through it.
--
-- A refused name raises "That name isn't allowed on Hound. Try another."
-- with the hint 'name_not_allowed', so an app can match the hint and show
-- its own words if it likes. The app already shows the message as it is.
--
-- Only a new name is checked: a name that's already saved is left as it is,
-- and saving the same name again (or only the care style, with no name)
-- goes through, so nobody is locked out of their other Kennel settings.
-- Swear words aren't masked in names (the check is slurs only, like the
-- trash talk filter's hard line).
--
-- Rollback: run 0104's set_kennel again.

create or replace function public.set_kennel(p_local_date date, p_name text, p_care_mode text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.kennel_caller(p_local_date);
  clean text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
  old_name text;
begin
  if clean is not null and char_length(clean) > 20 then
    raise exception 'Keep the name to 20 characters.';
  end if;
  if clean is not null then
    select k.name into old_name from public.kennels k where k.user_id = me;
    if clean is distinct from old_name and public.trash_talk_has_slur(clean) then
      raise exception using
        message = 'That name isn''t allowed on Hound. Try another.',
        hint = 'name_not_allowed';
    end if;
  end if;
  if p_care_mode is not null and p_care_mode not in ('gentle', 'classic') then
    raise exception 'Unknown care style.';
  end if;
  update public.kennels k
    set name = coalesce(clean, k.name),
        hearts = case when p_care_mode = 'classic' and k.care_mode <> 'classic' then 3 else k.hearts end,
        hearts_on = case when p_care_mode = 'classic' and k.care_mode <> 'classic' then p_local_date else k.hearts_on end,
        care_mode = coalesce(p_care_mode, k.care_mode),
        updated_at = now()
    where k.user_id = me;
end;
$$;

revoke execute on function public.set_kennel(date, text, text) from public, anon;
grant execute on function public.set_kennel(date, text, text) to authenticated;
