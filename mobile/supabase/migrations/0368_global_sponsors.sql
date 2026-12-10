-- Hound: a Global challenge picks its sponsor from the shared list (Steve,
-- Dec 2026: "let Globals pick from the same sponsors"). 0367 entered each
-- sponsor once for the games' campaigns; a Global's own sponsor (0111,
-- 0203) was still typed in on the challenge.
--
--   challenges.sponsor_id   the Global's sponsor. Its name, message, link,
--                           logo and colour are copied onto the challenge's
--                           sponsor columns as it's picked and whenever the
--                           sponsor changes (sponsor_sync), so everything
--                           that reads a Global's sponsor is as it was. The
--                           Global keeps its own: where they show, the
--                           sponsored hole, the finish message, the prize
--                           line.
--   challenge_sponsor_link  an Admin from before this one types the
--                           sponsor's name instead: the sponsor of that name
--                           is linked, or made from what was typed.
--   set_challenge_sponsor_v2 takes 'sponsor_id'.
--   sponsors.link_url       may be blank now (a Global's sponsor needn't
--                           have a link); a game's campaign still needs one.
--   admin_sponsor_list      the sponsors to pick from (not archived).
--   admin_sponsor_globals   each Global with a sponsor, for the Sponsors card.
--   the Globals already sponsored  each linked to its sponsor (one per name).
--
-- Run this once, after 0367, in the SQL Editor.

alter table public.challenges add column if not exists sponsor_id uuid references public.sponsors(id) on delete set null;
create index if not exists challenges_sponsor_id on public.challenges (sponsor_id) where sponsor_id is not null;

alter table public.sponsors alter column link_url drop not null;
alter table public.sponsors drop constraint if exists sponsors_link_url_check;
alter table public.sponsors add constraint sponsors_link_url_check
  check (link_url is null or (link_url ~ '^https://[^\s]+$' and char_length(link_url) <= 300));

-- A shared sponsor's message and link can be a little longer than 0111's.
alter table public.challenges
  drop constraint if exists challenges_sponsor_valid,
  add constraint challenges_sponsor_valid check (
    (sponsor_name is null and sponsor_message is null and sponsor_url is null)
    or (
      is_global
      and char_length(sponsor_name) between 1 and 40
      and (sponsor_message is null or char_length(sponsor_message) between 1 and 120)
      and (sponsor_url is null or (sponsor_url ~ '^https://[^\s]+$' and char_length(sponsor_url) <= 300))
    )
  );

-- The Globals already sponsored: a sponsor for each name (the latest one's
-- details), and each Global pointed at it. Before the trigger, so their own
-- words stay as they are.
insert into public.sponsors (name, logo_url, color, link_url, message, created_by, created_at)
select distinct on (lower(c.sponsor_name)) c.sponsor_name, c.sponsor_logo_url, coalesce(c.sponsor_color, '#f08a24'),
       c.sponsor_url, c.sponsor_message, c.created_by, c.created_at
from public.challenges c
where c.sponsor_name is not null and c.sponsor_id is null
  and not exists (select 1 from public.sponsors s where lower(s.name) = lower(c.sponsor_name))
order by lower(c.sponsor_name), c.created_at desc;
update public.challenges c set sponsor_id = (
    select s.id from public.sponsors s where lower(s.name) = lower(c.sponsor_name)
    order by s.archived_at nulls first, s.created_at limit 1)
where c.sponsor_name is not null and c.sponsor_id is null;

-- Picking a sponsor copies it on; clearing the name unlinks it; a name typed
-- by an older Admin links the sponsor of that name, or makes one.
create or replace function public.challenge_sponsor_link()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  s public.sponsors%rowtype;
begin
  if new.sponsor_id is not null and (tg_op = 'INSERT' or new.sponsor_id is distinct from old.sponsor_id) then
    select * into s from public.sponsors x where x.id = new.sponsor_id;
    if s.id is null then
      raise exception 'No such sponsor.';
    end if;
    new.sponsor_name := s.name;
    new.sponsor_message := s.message;
    new.sponsor_url := s.link_url;
    new.sponsor_logo_url := s.logo_url;
    new.sponsor_color := s.color;
    return new;
  end if;
  if new.sponsor_name is null then
    new.sponsor_id := null;
    return new;
  end if;
  -- Still its sponsor (sponsor_sync renaming it, or an edit of the rest).
  if new.sponsor_id is not null
     and exists (select 1 from public.sponsors x where x.id = new.sponsor_id and lower(x.name) = lower(new.sponsor_name)) then
    return new;
  end if;
  select * into s from public.sponsors x where lower(x.name) = lower(new.sponsor_name)
    order by x.archived_at nulls first, x.created_at limit 1;
  if s.id is null then
    insert into public.sponsors (name, logo_url, color, link_url, message, created_by)
    values (new.sponsor_name, new.sponsor_logo_url, coalesce(new.sponsor_color, '#f08a24'), new.sponsor_url, new.sponsor_message, auth.uid())
    returning * into s;
  end if;
  new.sponsor_id := s.id;
  return new;
end;
$$;
revoke execute on function public.challenge_sponsor_link() from public, anon, authenticated;
drop trigger if exists challenge_sponsor_link on public.challenges;
create trigger challenge_sponsor_link before insert or update of sponsor_id, sponsor_name on public.challenges
  for each row execute procedure public.challenge_sponsor_link();

-- 0367's, reaching the Globals too.
create or replace function public.sponsor_sync()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  update public.sponsor_campaigns set
    name = new.name, logo_url = new.logo_url, color = new.color, link_url = new.link_url,
    link_label = new.link_label, message = new.message, sign_text = new.sign_text, updated_at = now()
  where sponsor_id = new.id and new.link_url is not null;
  update public.challenges set
    sponsor_name = new.name, sponsor_message = new.message, sponsor_url = new.link_url,
    sponsor_logo_url = new.logo_url, sponsor_color = new.color
  where sponsor_id = new.id;
  return null;
end;
$$;
revoke execute on function public.sponsor_sync() from public, anon, authenticated;

-- 0203's, taking a sponsor from the list ('sponsor_id') as well as typed in.
create or replace function public.set_challenge_sponsor_v2(p_challenge_id uuid, p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges;
  s public.sponsors%rowtype;
  v_sid uuid := nullif(p ->> 'sponsor_id', '')::uuid;
  v_name text := nullif(btrim(coalesce(p ->> 'name', '')), '');
  v_message text := nullif(btrim(coalesce(p ->> 'message', '')), '');
  v_url text := nullif(btrim(coalesce(p ->> 'url', '')), '');
  v_logo text := nullif(btrim(coalesce(p ->> 'logo_url', '')), '');
  v_color text := nullif(btrim(coalesce(p ->> 'color', '')), '');
  v_finish text := nullif(btrim(coalesce(p ->> 'finish_message', '')), '');
  v_label text := nullif(btrim(coalesce(p ->> 'finish_label', '')), '');
  v_note text := nullif(btrim(coalesce(p ->> 'prize_note', '')), '');
  v_hole int := nullif(p ->> 'hole', '')::int;
  v_hole_bones int := coalesce(nullif(p ->> 'hole_bones', '')::int, 5);
begin
  if not exists (select 1 from public.profiles x where x.id = auth.uid() and x.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges x where x.id = p_challenge_id for update;
  if not found or not c.is_global then
    raise exception 'Only a global challenge can have a sponsor.';
  end if;
  if v_sid is not null then
    select * into s from public.sponsors x where x.id = v_sid;
    if s.id is null then
      raise exception 'No such sponsor.';
    end if;
    v_name := s.name;
    v_message := s.message;
    v_url := s.link_url;
    v_logo := s.logo_url;
    v_color := s.color;
  end if;
  if v_name is null then
    perform public.clear_challenge_sponsor(p_challenge_id);
    return;
  end if;
  if v_sid is null then
    if char_length(v_name) > 40 then
      raise exception 'Keep the sponsor''s name to 40 characters.';
    end if;
    if v_message is not null and char_length(v_message) > 100 then
      raise exception 'Keep the sponsor''s message to 100 characters.';
    end if;
    if v_url is not null and (v_url !~ '^https://[^\s]+$' or char_length(v_url) > 200) then
      raise exception 'The sponsor''s link must start with https://';
    end if;
    if v_logo is not null and (v_logo !~ '^https://[^\s]+$' or char_length(v_logo) > 300) then
      raise exception 'The logo must be an https:// link.';
    end if;
    if v_color is not null and v_color !~ '^#[0-9a-fA-F]{6}$' then
      raise exception 'The sponsor''s colour is a hex colour like #F08A24.';
    end if;
  end if;
  if v_hole is not null and (v_hole not between 1 and 9 or c.kind::text <> 'golf') then
    raise exception 'A sponsored hole is 1 to 9, on a Golf challenge.';
  end if;
  if v_hole_bones not between 0 and 100 then
    raise exception 'The hole''s Bones are 0 to 100.';
  end if;
  if v_finish is not null and char_length(v_finish) > 120 then
    raise exception 'Keep the finish message to 120 characters.';
  end if;
  if v_label is not null and char_length(v_label) > 30 then
    raise exception 'Keep the link''s label to 30 characters.';
  end if;
  if v_note is not null and char_length(v_note) > 120 then
    raise exception 'Keep the prize line to 120 characters.';
  end if;
  update public.challenges set
    sponsor_id = v_sid,
    sponsor_name = v_name, sponsor_message = v_message, sponsor_url = v_url,
    sponsor_logo_url = v_logo, sponsor_color = v_color,
    sponsor_presented = coalesce((p ->> 'presented')::boolean, false),
    sponsor_boards = coalesce((p ->> 'boards')::boolean, false) and c.kind::text = 'golf',
    sponsor_hole = v_hole,
    sponsor_hole_bones = case when v_hole is null then null else v_hole_bones end,
    sponsor_finish_message = v_finish,
    sponsor_finish_label = case when v_finish is null then null else v_label end,
    sponsor_prizes = coalesce((p ->> 'prizes')::boolean, false),
    sponsor_prize_note = v_note
  where id = p_challenge_id;
end;
$$;
revoke execute on function public.set_challenge_sponsor_v2(uuid, jsonb) from public, anon;
grant execute on function public.set_challenge_sponsor_v2(uuid, jsonb) to authenticated;

-- ── Admin ──

-- The sponsors to pick from, by name.
create or replace function public.admin_sponsor_list()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'logo', s.logo_url, 'color', s.color, 'link', s.link_url, 'label', s.link_label,
      'message', s.message, 'sign', s.sign_text, 'archived', false) order by lower(s.name))
    from public.sponsors s where s.archived_at is null), '[]'::jsonb);
end;
$$;
revoke execute on function public.admin_sponsor_list() from public, anon;
grant execute on function public.admin_sponsor_list() to authenticated;

-- Each sponsored Global: its sponsor, dates, views and taps (0203's counts).
create or replace function public.admin_sponsor_globals()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'kind', c.kind, 'sponsorId', c.sponsor_id,
      'startsAt', c.starts_at, 'endsAt', c.ends_at,
      'status', case when now() >= c.ends_at then 'ended' when now() < c.starts_at then 'scheduled' else 'live' end,
      'views', (select coalesce(sum(v.views), 0) from public.sponsor_views v
                where v.challenge_id = c.id and not public.is_test_account(v.user_id)),
      'taps', (select count(*) from public.sponsor_link_clicks k
               where k.challenge_id = c.id and not public.is_test_account(k.user_id)))
      order by c.starts_at desc)
    from public.challenges c
    where c.is_global and c.sponsor_id is not null), '[]'::jsonb);
end;
$$;
revoke execute on function public.admin_sponsor_globals() from public, anon;
grant execute on function public.admin_sponsor_globals() to authenticated;

-- Undo, if needed:
--   drop trigger challenge_sponsor_link on public.challenges;
--   alter table public.challenges drop column sponsor_id;
--   drop function public.admin_sponsor_list(), public.admin_sponsor_globals();
