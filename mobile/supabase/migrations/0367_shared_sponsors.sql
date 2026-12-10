-- Hound: sponsors once, then put on each game (Steve, Dec 2026: "Is it
-- possible to have a single shared Sponsor's card. Then for each type of
-- challenge, we can select the sponsor and add the additional,
-- challenge-specific entries. This current state is going to duplicate a ton
-- of information"). Until now each game's campaign (0363, 0365) carried the
-- sponsor's name, logo, colour, link, label, message and sign of its own.
--
--   sponsors                     a sponsor, entered once: name, logo, colour,
--                                link and its label, message, the LED sign's
--                                words. Archive hides one from new campaigns.
--   sponsor_campaigns.sponsor_id each game's campaign points at its sponsor;
--                                the sponsor's fields are copied onto it as
--                                it's saved and whenever the sponsor changes
--                                (sponsor_sync), so every read the games use
--                                (sponsor_live, the reports) is as it was.
--                                A campaign keeps only its own: the game,
--                                dates, where it shows, and the game's extras
--                                (Fetch Trail's continues and treats, Hound
--                                Range's named target and prize note).
--   the campaigns already made   each becomes its sponsor (one per name).
--
-- Run this once, after 0366, in the SQL Editor.

create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  logo_url text check (logo_url is null or (logo_url ~ '^https://[^\s]+$' and char_length(logo_url) <= 300)),
  color text not null default '#1f9e8f' check (color ~ '^#[0-9a-fA-F]{6}$'),
  link_url text not null check (link_url ~ '^https://[^\s]+$' and char_length(link_url) <= 300),
  link_label text not null default 'See the offer' check (char_length(link_label) between 1 and 30),
  message text check (message is null or char_length(message) between 1 and 120),
  sign_text text check (sign_text is null or char_length(sign_text) between 1 and 28),
  archived_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.sponsors enable row level security;
revoke all on public.sponsors from anon, authenticated;

alter table public.sponsor_campaigns add column if not exists sponsor_id uuid references public.sponsors(id) on delete set null;

-- The campaigns already made: a sponsor for each name (the latest one's
-- details), and the campaigns pointed at it.
insert into public.sponsors (name, logo_url, color, link_url, link_label, message, sign_text, created_by, created_at)
select distinct on (lower(c.name)) c.name, c.logo_url, c.color, c.link_url, c.link_label, c.message, c.sign_text, c.created_by, c.created_at
from public.sponsor_campaigns c
where c.sponsor_id is null
  and not exists (select 1 from public.sponsors s where lower(s.name) = lower(c.name))
order by lower(c.name), c.created_at desc;
update public.sponsor_campaigns c set sponsor_id = s.id
from public.sponsors s
where c.sponsor_id is null and lower(s.name) = lower(c.name);

-- A sponsor's change reaches its campaigns.
create or replace function public.sponsor_sync()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.sponsor_campaigns set
    name = new.name, logo_url = new.logo_url, color = new.color, link_url = new.link_url,
    link_label = new.link_label, message = new.message, sign_text = new.sign_text, updated_at = now()
  where sponsor_id = new.id;
  return null;
end;
$$;
revoke execute on function public.sponsor_sync() from public, anon, authenticated;
drop trigger if exists sponsor_sync on public.sponsors;
create trigger sponsor_sync after update on public.sponsors for each row execute procedure public.sponsor_sync();

-- ── Admin ──

create or replace function public.admin_save_sponsor(p jsonb)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  if v_id is null then
    insert into public.sponsors (name, logo_url, color, link_url, link_label, message, sign_text, created_by)
    values (btrim(p ->> 'name'), nullif(p ->> 'logo', ''), coalesce(nullif(p ->> 'color', ''), '#1f9e8f'), p ->> 'link',
            coalesce(nullif(p ->> 'label', ''), 'See the offer'), nullif(p ->> 'message', ''), nullif(upper(p ->> 'sign'), ''), auth.uid())
    returning id into v_id;
  else
    update public.sponsors set
      name = btrim(p ->> 'name'),
      logo_url = nullif(p ->> 'logo', ''),
      color = coalesce(nullif(p ->> 'color', ''), color),
      link_url = p ->> 'link',
      link_label = coalesce(nullif(p ->> 'label', ''), 'See the offer'),
      message = nullif(p ->> 'message', ''),
      sign_text = nullif(upper(p ->> 'sign'), ''),
      updated_at = now()
    where id = v_id;
    if not found then
      raise exception 'No such sponsor.';
    end if;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.admin_save_sponsor(jsonb) from public, anon;
grant execute on function public.admin_save_sponsor(jsonb) to authenticated;

create or replace function public.admin_set_sponsor_archived(p_id uuid, p_archived boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  update public.sponsors set archived_at = case when p_archived then coalesce(archived_at, now()) end, updated_at = now() where id = p_id;
end;
$$;
revoke execute on function public.admin_set_sponsor_archived(uuid, boolean) from public, anon;
grant execute on function public.admin_set_sponsor_archived(uuid, boolean) to authenticated;

-- A game's campaign: the sponsor (its details copied on), the game, the
-- dates, where it shows and the game's extras.
create or replace function public.admin_save_sponsor_campaign(p jsonb)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  s public.sponsors%rowtype;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  select * into s from public.sponsors where id = nullif(p ->> 'sponsorId', '')::uuid;
  -- An Admin from before this one sends the sponsor's details instead: the
  -- sponsor of that name, made from them if there's none yet.
  if s.id is null and nullif(btrim(p ->> 'name'), '') is not null then
    select * into s from public.sponsors x where lower(x.name) = lower(btrim(p ->> 'name')) order by x.created_at limit 1;
    if s.id is null then
      insert into public.sponsors (name, logo_url, color, link_url, link_label, message, sign_text, created_by)
      values (btrim(p ->> 'name'), nullif(p ->> 'logo', ''), coalesce(nullif(p ->> 'color', ''), '#1f9e8f'), p ->> 'link',
              coalesce(nullif(p ->> 'label', ''), 'See the offer'), nullif(p ->> 'message', ''), nullif(upper(p ->> 'sign'), ''), auth.uid())
      returning * into s;
    end if;
  end if;
  if s.id is null then
    raise exception 'Pick the sponsor.';
  end if;
  if v_id is null then
    insert into public.sponsor_campaigns (sponsor_id, surface, name, logo_url, color, link_url, link_label, message, sign_text,
                                          starts_at, ends_at, placements, visit_continues_day, look_treats, created_by,
                                          range_target, prize_note)
    values (s.id, coalesce(p ->> 'surface', 'fetch_trail'), s.name, s.logo_url, s.color, s.link_url, s.link_label, s.message, s.sign_text,
            (p ->> 'startsAt')::timestamptz, (p ->> 'endsAt')::timestamptz,
            coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'placements') x), array[]::text[]),
            coalesce((p ->> 'continuesDay')::int, 1), coalesce((p ->> 'lookTreats')::int, 25), auth.uid(),
            nullif(p ->> 'target', '')::int, nullif(p ->> 'prizeNote', ''))
    returning id into v_id;
  else
    update public.sponsor_campaigns set
      sponsor_id = s.id,
      name = s.name, logo_url = s.logo_url, color = s.color, link_url = s.link_url,
      link_label = s.link_label, message = s.message, sign_text = s.sign_text,
      starts_at = (p ->> 'startsAt')::timestamptz,
      ends_at = (p ->> 'endsAt')::timestamptz,
      placements = coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'placements') x), array[]::text[]),
      visit_continues_day = coalesce((p ->> 'continuesDay')::int, visit_continues_day),
      look_treats = coalesce((p ->> 'lookTreats')::int, look_treats),
      range_target = nullif(p ->> 'target', '')::int,
      prize_note = nullif(p ->> 'prizeNote', ''),
      updated_at = now()
    where id = v_id;
    if not found then
      raise exception 'No such campaign.';
    end if;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.admin_save_sponsor_campaign(jsonb) from public, anon;
grant execute on function public.admin_save_sponsor_campaign(jsonb) to authenticated;

-- Every campaign with its report and its sponsor, and the sponsors.
create or replace function public.admin_sponsor_campaigns()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  return jsonb_build_object(
    'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'surface', c.surface, 'name', c.name, 'logo', c.logo_url, 'color', c.color,
        'link', c.link_url, 'label', c.link_label, 'message', c.message, 'sign', c.sign_text,
        'startsAt', c.starts_at, 'endsAt', c.ends_at, 'paused', c.paused, 'endedAt', c.ended_at,
        'placements', to_jsonb(c.placements), 'continuesDay', c.visit_continues_day, 'lookTreats', c.look_treats,
        'target', c.range_target, 'prizeNote', c.prize_note,
        'sponsorId', c.sponsor_id,
        'status', case when c.ended_at is not null or now() >= c.ends_at then 'ended'
                       when c.paused then 'paused'
                       when now() < c.starts_at then 'scheduled'
                       when (public.sponsor_live_campaign(c.surface)).id = c.id then 'live'
                       else 'waiting' end,
        'report', (
          select jsonb_build_object(
            'people', count(distinct s.user_id),
            'views', coalesce(sum(s.views), 0),
            'seconds', coalesce(sum(s.seconds), 0),
            'taps', coalesce(sum(s.taps), 0),
            'byPlacement', coalesce((
              select jsonb_object_agg(x.placement, jsonb_build_object('views', x.v, 'seconds', x.s, 'taps', x.t))
              from (select s2.placement, sum(s2.views) v, sum(s2.seconds) s, sum(s2.taps) t
                    from public.sponsor_stats s2
                    where s2.campaign_id = c.id and not public.is_test_account(s2.user_id)
                    group by s2.placement) x), '{}'::jsonb),
            'continues', (select count(*) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'continue' and not public.is_test_account(r.user_id)),
            'treats', (select coalesce(sum(r.amount), 0) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'treats' and not public.is_test_account(r.user_id)),
            'lookers', (select count(distinct r.user_id) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'treats' and not public.is_test_account(r.user_id)),
            'targetHits', (select count(*) from public.range_balls b where b.sponsor_id = c.id and b.sponsor_hit and not public.is_test_account(b.user_id)),
            'goldenBalls', (select count(*) from public.range_balls b where b.sponsor_id = c.id and b.golden and not public.is_test_account(b.user_id)))
          from public.sponsor_stats s
          where s.campaign_id = c.id and not public.is_test_account(s.user_id))
      ) order by c.starts_at desc, c.created_at desc)
      from public.sponsor_campaigns c), '[]'::jsonb),
    'sponsors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'logo', s.logo_url, 'color', s.color, 'link', s.link_url, 'label', s.link_label,
        'message', s.message, 'sign', s.sign_text, 'archived', s.archived_at is not null)
        order by s.archived_at nulls first, lower(s.name))
      from public.sponsors s), '[]'::jsonb),
    'week', (
      select jsonb_build_object(
        'live', (select count(*) from public.sponsor_campaigns c where public.sponsor_is_live(c)),
        'people', count(distinct s.user_id),
        'views', coalesce(sum(s.views), 0),
        'seconds', coalesce(sum(s.seconds), 0),
        'taps', coalesce(sum(s.taps), 0))
      from public.sponsor_stats s
      where s.day > (now() at time zone 'utc')::date - 7 and not public.is_test_account(s.user_id)));
end;
$$;
revoke execute on function public.admin_sponsor_campaigns() from public, anon;
grant execute on function public.admin_sponsor_campaigns() to authenticated;
