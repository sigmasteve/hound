-- 0447: the yard in 2D (Steve, Dec 2026, his daughter's ask: "Can there be a
-- way to switch between 2D and 3d view for it? I like the 2D a lot and would
-- want to have that version as my main view of that screen"; the mock-up
-- "Today: the yard in 2D", and the side-by-side video she liked).
--
-- The yard can be drawn in 3D (as before, the default) or in 2D, from the
-- Kennel's own art. Only 1.3.0 phones have the yard at all, and both looks are
-- theirs; the web and older phones keep Classic. Each person's pick is kept
-- with their view, so it follows them to a new phone, and counted for Admin.

alter table public.today_view
  add column if not exists look text not null default '3d' check (look in ('3d', '2d')),
  add column if not exists first_2d_at timestamptz;

create or replace function public.my_today_view()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  v public.today_view;
  open boolean;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into v from public.today_view where user_id = caller;
  open := public.today_yard_open_for(caller);
  return jsonb_build_object(
    -- A yard picked before the switch went off (or by an admin since demoted)
    -- falls back to Classic.
    'view', case when open and v.view = 'yard' then 'yard' else 'classic' end,
    'can_pick', open,
    -- The tour, once, only while Admin's tour switch is on.
    'tour', coalesce((select tour from public.today_yard_config), false) and v.tour_at is null,
    -- The yard drawn in 3D or 2D (0446).
    'look', coalesce(v.look, '3d')
  );
end;
$$;
revoke execute on function public.my_today_view() from public, anon;
grant execute on function public.my_today_view() to authenticated;

-- 3D or 2D: the chip in the yard, or Customize Today.
create or replace function public.set_today_yard_look(p_look text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  was text;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_look is null or p_look not in ('3d', '2d') then
    raise exception 'Pick 3D or 2D.';
  end if;
  select look into was from public.today_view where user_id = caller;
  insert into public.today_view (user_id, look, first_2d_at)
    values (caller, p_look, case when p_look = '2d' then now() end)
    on conflict (user_id) do update set
      look = excluded.look,
      first_2d_at = coalesce(public.today_view.first_2d_at, excluded.first_2d_at),
      updated_at = now();
  if coalesce(was, '3d') <> p_look then
    -- note_today_yard takes letters only.
    perform public.note_today_yard(case p_look when '2d' then 'look_two_d' else 'look_three_d' end);
  end if;
  return public.my_today_view();
end;
$$;
revoke execute on function public.set_today_yard_look(text) from public, anon;
grant execute on function public.set_today_yard_look(text) to authenticated;

create or replace function public.admin_today_yard_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := (now() at time zone 'UTC')::date - 7;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'customize', (select customize from public.today_yard_config),
    'tour_on', (select tour from public.today_yard_config),
    'on_yard', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
                 where v.view = 'yard' and not coalesce(p.is_test, false)),
    'tried', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
               where v.first_yard_at is not null and not coalesce(p.is_test, false)),
    'back_to_classic', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
                         where v.first_yard_at is not null and v.view = 'classic' and not coalesce(p.is_test, false)),
    -- The yard in 2D (0446): on it now, and ever tried it.
    'on_2d', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
               where v.view = 'yard' and v.look = '2d' and not coalesce(p.is_test, false)),
    'tried_2d', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
                  where v.first_2d_at is not null and not coalesce(p.is_test, false)),
    'tour', jsonb_build_object(
      'shown', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
                 where v.tour_at is not null and not coalesce(p.is_test, false)),
      'yes', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
               where v.tour_answer = 'yes' and not coalesce(p.is_test, false)),
      'no', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
              where v.tour_answer = 'no' and not coalesce(p.is_test, false))
    ),
    -- This week: what people did in the yard, people and times.
    'week', coalesce((
      select jsonb_object_agg(what, jsonb_build_object('people', people, 'n', n))
      from (
        select e.what, count(distinct e.user_id) as people, sum(e.n) as n
        from public.today_yard_events e join public.profiles p on p.id = e.user_id
        where e.day >= since and not coalesce(p.is_test, false)
        group by e.what
      ) w
    ), '{}'::jsonb)
  );
end;
$$;
revoke execute on function public.admin_today_yard_overview() from public, anon;
grant execute on function public.admin_today_yard_overview() to authenticated;
