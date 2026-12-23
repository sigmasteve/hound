-- 0477: the year card's picture (Steve, Dec 2026: "Can we add options to share,
-- maybe the 2D Hound, the 3D Hound, and a picture of our Yard (2D/3D)"; SP1-SP4
-- on the design canvas). The picture is drawn on the phone; the server only
-- counts which one went out with each card shared or saved, for Admin's card.

alter table public.year_recap_views add column if not exists pictures jsonb not null default '{}'::jsonb;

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
                      'pic_yard3d', 'pic_yard2d', 'pic_hound', 'pic_hound3d') then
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

create or replace function public.admin_year_recap_overview()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.year_recap_config;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.year_recap_config;
  return jsonb_build_object(
    'config', to_jsonb(c),
    'people', (select count(*) from public.profiles p where not coalesce(p.is_test, false)),
    'popup', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
              where v.year = c.year and v.popup_at is not null and not coalesce(p.is_test, false)),
    'later', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
              where v.year = c.year and v.later_at is not null and not coalesce(p.is_test, false)),
    'opened', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
               where v.year = c.year and v.opened_at is not null and not coalesce(p.is_test, false)),
    'first_from', coalesce((select jsonb_object_agg(first_from, n) from (
        select v.first_from, count(*) n from public.year_recap_views v join public.profiles p on p.id = v.user_id
        where v.year = c.year and v.first_from is not null and not coalesce(p.is_test, false) group by 1) x), '{}'::jsonb),
    'pages', coalesce((select jsonb_object_agg(max_page, n) from (
        select v.max_page, count(*) n from public.year_recap_views v join public.profiles p on p.id = v.user_id
        where v.year = c.year and v.opened_at is not null and not coalesce(p.is_test, false) group by 1) x), '{}'::jsonb),
    'shared', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
               where v.year = c.year and v.shares > 0 and not coalesce(p.is_test, false)),
    'saved', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
              where v.year = c.year and v.saves > 0 and not coalesce(p.is_test, false)),
    -- Cards shared or saved, by picture (0477).
    'pictures', coalesce((select jsonb_object_agg(k, n) from (
        select e.key k, sum(e.value::int) n from public.year_recap_views v join public.profiles p on p.id = v.user_id,
          jsonb_each_text(v.pictures) e
        where v.year = c.year and not coalesce(p.is_test, false) group by 1) x), '{}'::jsonb),
    'hidden', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
               where v.year = c.year and v.hidden_at is not null and not coalesce(p.is_test, false)),
    'pushed', (select count(*) from public.daily_push_log l where l.kind = 'year_recap'),
    'push_opened', (select count(*) from public.daily_push_log l where l.kind = 'year_recap' and l.opened_at is not null),
    'together', (select t.data from public.year_recap_totals t where t.year = c.year));
end;
$$;
revoke execute on function public.admin_year_recap_overview() from public, anon;
grant execute on function public.admin_year_recap_overview() to authenticated;
