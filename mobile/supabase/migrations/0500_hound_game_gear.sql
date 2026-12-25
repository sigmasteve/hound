-- 0500: the hound game's battle gear on the hound in Hound (Steve, Dec 2026, in
-- the game's project: "if we equip gear, I want the gear to show up in Hound:
-- fitness", then "Wear it in both": a helmet on in the game puts it on in Hound,
-- in place of a Kennel hat, and the hat goes back on when the helmet comes off).
-- Off until Admin turns it on (game.gear_config.enabled); while it's off the
-- game shows gear only in the game.
--
-- Run it only once the app update that draws the three pieces is out (the
-- update came first): an older update doesn't know these ids and would draw
-- that spot empty.
--
-- 1. Three Kennel items, never sold (cost 0, available_until 2000-01-01, like
--    0404's Finisher Collar): game_helmet (head), game_boots (feet), game_bell
--    (neck). A new piece is a new game_... row in kennel_items and in the app's
--    kennelItems.ts.
-- 2. What the game calls (the game's save holds what was spent on gear, so
--    Hound can't check a piece was really made: they're looks worth no Bones,
--    so known ids and once each are enough):
--
--   hg_gear_state(day)     { on, owned: [ids], worn: id | null, kennel }
--   hg_gear(gear, day)     the player made this piece: in kennel_purchases at
--                          0 Bones, once. Answers as hg_gear_state.
--   hg_wear(gear, day)     puts on a piece they own (null takes game gear off).
--                          One piece at a time: putting one on remembers what
--                          was in its slot (game.gear_worn.was); switching puts
--                          the first slot back first; taking off puts back what
--                          was there, but only if the gear is still in that
--                          slot (picked something else in the Kennel since: it
--                          stays). Answers as hg_gear_state.
--
--   kennel is my_kennel's row as JSON (neck_id, head_id, feet_id, owned ...).
--   Off: owned and worn are as they are, hg_gear adds nothing and hg_wear
--   puts nothing on (taking gear off still works). equip_kennel_item is unchanged: the Kennel still picks any
--   look, and what gear does in a battle is the game's.
-- 3. admin_hg_gear_overview(), admin_hg_set_gear(enabled): Admin -> Overview ->
--    Hound Game -> Battle gear in Hound.
--
-- Run this once, after 0499, in the SQL Editor.

-- ── 1. The pieces ──

insert into public.kennel_items (id, slot, name, cost_bones, available_until) values
  ('game_helmet', 'head', 'Miner''s Helmet', 0, '2000-01-01'),
  ('game_boots', 'feet', 'Grip Boots', 0, '2000-01-01'),
  ('game_bell', 'neck', 'Brass Bell', 0, '2000-01-01')
on conflict (id) do nothing;

-- ── 2. Settings and what's worn ──

create table if not exists game.gear_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into game.gear_config (id) values (true) on conflict (id) do nothing;
alter table game.gear_config enable row level security;

-- The one piece the game has on a player, and what was in its slot before.
create table if not exists game.gear_worn (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  item_id text not null references public.kennel_items (id),
  slot text not null check (slot in ('head', 'feet', 'neck')),
  was text references public.kennel_items (id),
  at timestamptz not null default now()
);
alter table game.gear_worn enable row level security;

revoke all on all tables in schema game from public, anon, authenticated;

-- A piece of game gear: a kennel item whose id starts game_, and its slot.
create or replace function public.hg_gear_slot(p_gear text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select i.slot from public.kennel_items i
  where i.id = p_gear and i.id like 'game\_%' and i.slot in ('head', 'feet', 'neck');
$$;
revoke execute on function public.hg_gear_slot(text) from public, anon, authenticated;

create or replace function public.hg_kennel_slot(p_user uuid, p_slot text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case p_slot when 'head' then k.head_id when 'feet' then k.feet_id when 'neck' then k.neck_id end
  from public.kennels k where k.user_id = p_user;
$$;
revoke execute on function public.hg_kennel_slot(uuid, text) from public, anon, authenticated;

create or replace function public.hg_set_kennel_slot(p_user uuid, p_slot text, p_item text)
returns void
language sql
security definer set search_path = public
as $$
  update public.kennels k
    set head_id = case when p_slot = 'head' then p_item else k.head_id end,
        feet_id = case when p_slot = 'feet' then p_item else k.feet_id end,
        neck_id = case when p_slot = 'neck' then p_item else k.neck_id end,
        updated_at = now()
  where k.user_id = p_user;
$$;
revoke execute on function public.hg_set_kennel_slot(uuid, text, text) from public, anon, authenticated;

-- Takes the game's piece off, putting back what was there if the piece is
-- still in its slot.
create or replace function public.hg_gear_off(p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  w game.gear_worn%rowtype;
begin
  select * into w from game.gear_worn g where g.user_id = p_user for update;
  if not found then
    return;
  end if;
  if public.hg_kennel_slot(p_user, w.slot) is not distinct from w.item_id then
    perform public.hg_set_kennel_slot(p_user, w.slot, w.was);
  end if;
  delete from game.gear_worn g where g.user_id = p_user;
end;
$$;
revoke execute on function public.hg_gear_off(uuid) from public, anon, authenticated;

create or replace function public.hg_gear_json(p_user uuid, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  k jsonb;
begin
  select to_jsonb(m) into k from public.my_kennel(p_day) m;
  return jsonb_build_object(
    'on', (select c.enabled from game.gear_config c),
    'owned', coalesce((
      select jsonb_agg(pu.item_id order by pu.item_id) from public.kennel_purchases pu
      where pu.user_id = p_user and pu.item_id like 'game\_%'), '[]'::jsonb),
    'worn', (select g.item_id from game.gear_worn g where g.user_id = p_user),
    'kennel', k);
end;
$$;
revoke execute on function public.hg_gear_json(uuid, date) from public, anon, authenticated;

create or replace function public.hg_gear_state(p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.kennel_caller(p_day);
begin
  return public.hg_gear_json(me, p_day);
end;
$$;
revoke execute on function public.hg_gear_state(date) from public, anon;
grant execute on function public.hg_gear_state(date) to authenticated;

create or replace function public.hg_gear(p_gear text, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.kennel_caller(p_day);
  v_id text := lower(trim(p_gear));
begin
  if public.hg_gear_slot(v_id) is null then
    raise exception 'That isn''t a piece of gear.';
  end if;
  if (select c.enabled from game.gear_config c) then
    insert into public.kennel_purchases (user_id, item_id, bones) values (me, v_id, 0)
      on conflict (user_id, item_id) do nothing;
  end if;
  return public.hg_gear_json(me, p_day);
end;
$$;
revoke execute on function public.hg_gear(text, date) from public, anon;
grant execute on function public.hg_gear(text, date) to authenticated;

create or replace function public.hg_wear(p_gear text, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.kennel_caller(p_day);
  v_id text := nullif(lower(trim(coalesce(p_gear, ''))), '');
  v_slot text;
begin
  if v_id is not null then
    v_slot := public.hg_gear_slot(v_id);
    if v_slot is null then
      raise exception 'That isn''t a piece of gear.';
    end if;
  end if;
  -- Off: nothing goes on, but game gear still comes off, so turning the switch
  -- off never leaves a helmet stuck on the hound.
  if v_id is not null and not (select c.enabled from game.gear_config c) then
    return public.hg_gear_json(me, p_day);
  end if;
  if v_id is not null and not exists (
    select 1 from public.kennel_purchases pu where pu.user_id = me and pu.item_id = v_id
  ) then
    raise exception 'Make that piece first.';
  end if;

  -- Already on, and still in its slot: nothing to do.
  if v_id is not null and exists (select 1 from game.gear_worn g where g.user_id = me and g.item_id = v_id)
     and public.hg_kennel_slot(me, v_slot) is not distinct from v_id then
    return public.hg_gear_json(me, p_day);
  end if;

  perform public.hg_gear_off(me);
  if v_id is not null then
    insert into game.gear_worn (user_id, item_id, slot, was)
      values (me, v_id, v_slot, public.hg_kennel_slot(me, v_slot));
    perform public.hg_set_kennel_slot(me, v_slot, v_id);
  end if;
  return public.hg_gear_json(me, p_day);
end;
$$;
revoke execute on function public.hg_wear(text, date) from public, anon;
grant execute on function public.hg_wear(text, date) to authenticated;

-- ── 3. Admin ──

create or replace function public.admin_hg_gear_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'enabled', (select c.enabled from game.gear_config c),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'name', i.name,
        'slot', i.slot,
        'owners', (select count(*) from public.kennel_purchases pu
                   where pu.item_id = i.id and not public.is_test_account(pu.user_id)),
        'wearing', (select count(*) from public.kennels k
                    where i.id in (k.head_id, k.feet_id, k.neck_id) and not public.is_test_account(k.user_id)),
        'from_game', (select count(*) from game.gear_worn g
                      where g.item_id = i.id and not public.is_test_account(g.user_id)))
        order by i.id)
      from public.kennel_items i where i.id like 'game\_%'), '[]'::jsonb),
    'owners', (select count(distinct pu.user_id) from public.kennel_purchases pu
               where pu.item_id like 'game\_%' and not public.is_test_account(pu.user_id)),
    'wearing', (select count(*) from public.kennels k
                where (k.head_id like 'game\_%' or k.feet_id like 'game\_%' or k.neck_id like 'game\_%')
                  and not public.is_test_account(k.user_id)));
end;
$$;
revoke execute on function public.admin_hg_gear_overview() from public, anon;
grant execute on function public.admin_hg_gear_overview() to authenticated;

create or replace function public.admin_hg_set_gear(p_enabled boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update game.gear_config set enabled = coalesce(p_enabled, enabled), updated_at = now() where id;
end;
$$;
revoke execute on function public.admin_hg_set_gear(boolean) from public, anon;
grant execute on function public.admin_hg_set_gear(boolean) to authenticated;
