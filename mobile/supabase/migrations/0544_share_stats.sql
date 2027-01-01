-- 0544: share cards open on Stats (Steve, Jan 2027: "I want a default one to be
-- with the details of the activity, without a picture of the Yard or Hound";
-- S1-S5 in project files share-stats/stats-first-mock.png). The cards are drawn
-- on the phone; the server only counts which picture went out:
--   note_workout_share   takes 'stats' (the numbers big) and 'numbers' (the
--                        see-through sticker with only the numbers)
--   note_year_recap      takes 'pic_stats' (and 'pic_card', a card's own picture)
-- Admin's Workout share card and 2026 in Hound card show them.
-- Safe to run before or after the app update: older phones never send them.

alter table public.workout_shares drop constraint if exists workout_shares_picture_check;
alter table public.workout_shares add constraint workout_shares_picture_check
  check (picture in ('stats', 'track', 'route', 'photo', 'sticker', 'numbers', 'video'));

create or replace function public.note_workout_share(
  p_session uuid,
  p_picture text,
  p_size text,
  p_sky text,
  p_shown text,
  p_weather text,
  p_metrics text[],
  p_action text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  known text[] := array['time', 'pace', 'calories', 'temp', 'steps', 'climb', 'points', 'laps'];
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_picture not in ('stats', 'track', 'route', 'photo', 'sticker', 'numbers') or p_size not in ('story', 'post', 'square')
     or p_sky not in ('auto', 'dawn', 'day', 'night') or p_action not in ('share', 'copy') then
    return;
  end if;
  -- Counts only: a phone that taps Share all day still writes 50 a day at most.
  if (select count(*) from public.workout_shares w where w.user_id = me and w.created_at > now() - interval '1 day') >= 50 then
    return;
  end if;
  insert into public.workout_shares (user_id, session_id, picture, size, sky, sky_shown, weather, metrics, action)
  values (
    me,
    (select s.id from public.move_sessions s where s.id = p_session and s.user_id = me),
    p_picture, p_size, p_sky,
    case when p_shown in ('dawn', 'day', 'night') then p_shown end,
    case when p_weather in ('rain', 'snow') then p_weather end,
    coalesce((select array_agg(m order by o) from unnest(coalesce(p_metrics, '{}')) with ordinality as x(m, o)
              where m = any (known) and o <= 4), '{}'),
    p_action
  );
  -- The route's own count (0321), as the old card did.
  if p_action = 'share' and p_session is not null then
    update public.move_routes
       set shares = shares + 1, last_shared_at = now()
     where session_id = p_session and user_id = me;
  end if;
end;
$$;
revoke execute on function public.note_workout_share(uuid, text, text, text, text, text, text[], text) from public, anon;
grant execute on function public.note_workout_share(uuid, text, text, text, text, text, text[], text) to authenticated;

create or replace function public.note_year_recap(p_action text, p_page int default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  y int := (select c.year from public.year_recap_config c);
  src text;
begin
  if me is null then
    return;
  end if;
  if p_action not in ('popup', 'later', 'open_popup', 'open_box', 'open_card', 'open_push', 'page', 'share', 'save', 'hide',
                      'pic_yard3d', 'pic_yard2d', 'pic_hound', 'pic_hound3d', 'pic_stats', 'pic_card') then
    raise exception 'Unknown action.';
  end if;
  insert into public.year_recap_views (user_id, year) values (me, y) on conflict do nothing;
  if p_action like 'open_%' then
    src := substr(p_action, 6);
    update public.year_recap_views set
      opened_at = coalesce(opened_at, now()),
      first_from = coalesce(first_from, src),
      popup_at = coalesce(popup_at, case when src in ('popup', 'push') then now() end),
      opens = opens + 1,
      from_popup = from_popup + (src = 'popup')::int,
      from_box = from_box + (src = 'box')::int,
      from_card = from_card + (src = 'card')::int,
      from_push = from_push + (src = 'push')::int
    where user_id = me and year = y;
  elsif p_action = 'popup' then
    update public.year_recap_views set popup_at = coalesce(popup_at, now()) where user_id = me and year = y;
  elsif p_action = 'later' then
    update public.year_recap_views set popup_at = coalesce(popup_at, now()), later_at = coalesce(later_at, now())
      where user_id = me and year = y;
  elsif p_action = 'page' then
    update public.year_recap_views set max_page = greatest(max_page, least(greatest(coalesce(p_page, 0), 0), 4))
      where user_id = me and year = y;
  elsif p_action = 'share' then
    update public.year_recap_views set shares = shares + 1 where user_id = me and year = y;
  elsif p_action = 'save' then
    update public.year_recap_views set saves = saves + 1 where user_id = me and year = y;
  elsif p_action like 'pic_%' then
    -- The picture on a card shared or saved (0477): a count each.
    update public.year_recap_views set pictures = jsonb_set(pictures, array[substr(p_action, 5)],
        to_jsonb(coalesce((pictures ->> substr(p_action, 5))::int, 0) + 1))
      where user_id = me and year = y;
  elsif p_action = 'hide' then
    update public.year_recap_views set hidden_at = coalesce(hidden_at, now()) where user_id = me and year = y;
  end if;
end;
$$;
revoke execute on function public.note_year_recap(text, int) from public, anon;
grant execute on function public.note_year_recap(text, int) to authenticated;
