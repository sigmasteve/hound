-- 0388: a club runs as many games at once as its members start.
--
-- Steve, Dec 2026: starting the 3-Point Contest for Hoop Hounds a moment
-- after Hound Dunk said "One at a time: that one's just started", which
-- read as one game a club at a time. That guard was only for a double tap
-- (any club game by the same person in the last minute). Now it's the same
-- game only, and it hands back the one just made, so the phone opens it;
-- a different game starts at once.

create or replace function public.club_start_game(
  p_club_id uuid,
  p_kind text,
  p_name text,
  p_days int,
  p_starts_at timestamptz,
  p_start_day date
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cl public.clubs;
  v_starts timestamptz;
  v_ends timestamptz;
  v_id uuid;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_kind public.challenge_kind;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into cl from public.clubs where id = p_club_id and removed_at is null;
  if not found then
    raise exception 'That club isn''t on Hound anymore.';
  end if;
  if not exists (select 1 from public.club_members m where m.club_id = cl.id and m.user_id = me) then
    raise exception 'Join the club first.';
  end if;
  if not public.club_quick_kind(p_kind) then
    raise exception 'That game is started from New challenge, with the club picked.';
  end if;
  begin
    v_kind := p_kind::public.challenge_kind;
  exception when invalid_text_representation then
    raise exception 'That game isn''t on this server yet.';
  end;
  if p_days is null or p_days < 1 or p_days > 30 then
    raise exception 'A club game runs 1 to 30 days.';
  end if;
  if v_name is null or char_length(v_name) > 60 then
    raise exception 'Give it a name (up to 60 letters).';
  end if;
  perform public.club_words_check(v_name, null, null);
  v_starts := greatest(coalesce(p_starts_at, now()), now() - interval '1 day');
  if v_starts > now() + interval '8 days' then
    raise exception 'Start it within the week.';
  end if;
  v_ends := v_starts + make_interval(days => p_days);
  -- A double tap: the same game by the same person in the last minute
  -- opens the one just made instead of making a second (0388). Any other
  -- game starts, so a club runs as many at once as its members like.
  select c.id into v_id from public.challenges c
  where c.club_id = cl.id and c.created_by = me and c.kind = v_kind
    and c.created_at > now() - interval '1 minute'
  order by c.created_at desc limit 1;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, join_closes_at, club_id)
  values (v_name, v_kind, me, p_days, v_starts, v_ends, least(v_ends, v_starts + interval '3 days'), cl.id)
  returning id into v_id;
  -- Move points on where the game can count them (the ten Global-only games
  -- and the anyone's games set it up themselves, 0387 and their triggers).
  update public.challenges c set counts = 'move' where c.id = v_id and public.move_counts_kind_ok(c);
  if p_start_day is not null and abs(p_start_day - (v_starts at time zone 'UTC')::date) <= 1 then
    update public.challenges set start_day = p_start_day where id = v_id;
  end if;
  insert into public.challenge_participants (challenge_id, user_id) values (v_id, me) on conflict do nothing;
  perform public.post_to_clubs(v_id, array[cl.id]);
  return v_id;
end;
$$;
revoke execute on function public.club_start_game(uuid, text, text, int, timestamptz, date) from public, anon;
grant execute on function public.club_start_game(uuid, text, text, int, timestamptz, date) to authenticated;
