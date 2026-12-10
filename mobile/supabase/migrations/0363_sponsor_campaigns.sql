-- Hound: sponsor campaigns, one system for any game's sponsors, starting
-- with Fetch Trail (Steve, Dec 2026: "For Fetch Trail, need to find a way
-- to add Sponsorships (which can be time-limited, set in the admin console,
-- allows for engagement numbers, as well as time seen, along with links
-- placed in a place that doesn't disrupt. Also clicking a link can add a
-- golden bone or something else to keep going)"; "build the shared sponsor
-- system with Fetch Trail first"; mock-ups Spons1-5 on
-- claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Hound Range joins it next
-- (surface 'range').
--
--   sponsor_campaigns      a sponsor on a surface ('fetch_trail' now): name,
--                          logo, colour, link and its label, a message, the
--                          LED sign's words, start and end, the placements
--                          it shows in, and what a visit earns. One live a
--                          surface at a time (the latest to start); Admin
--                          pauses, resumes or ends it.
--   sponsor_stats          per campaign, person, day and placement: times
--                          seen, seconds on screen, taps. Counts only:
--                          nothing about a person goes to the sponsor.
--   sponsor_rewards        what a visit earned: a free Golden Bone continue
--                          (Fetch Trail's crash card, "Visit & keep going")
--                          or treats into the Treat jar (the after-run strip,
--                          once a day).
--   sponsor_live(surface)  the live campaign for the app, with what's left
--                          for you today.
--   note_sponsor           the app's counts, in batches.
--   sponsor_visit_continue the free continue: once a run, up to the
--                          campaign's number a day, within the run's
--                          Golden Bones.
--   sponsor_look_reward    the after-run treats, once a day.
--   admin_*                save, pause / resume / end, and the report.
--
-- The Treat jar (0344) gains `gift`: treats given (a sponsor's look), on top
-- of the ones banked from runs.
--
-- Run this once, after 0362, in the SQL Editor.

create table if not exists public.sponsor_campaigns (
  id uuid primary key default gen_random_uuid(),
  surface text not null default 'fetch_trail' check (surface in ('fetch_trail', 'range')),
  name text not null check (char_length(name) between 1 and 40),
  logo_url text check (logo_url is null or (logo_url ~ '^https://[^\s]+$' and char_length(logo_url) <= 300)),
  color text not null default '#1f9e8f' check (color ~ '^#[0-9a-fA-F]{6}$'),
  link_url text not null check (link_url ~ '^https://[^\s]+$' and char_length(link_url) <= 300),
  link_label text not null default 'See the offer' check (char_length(link_label) between 1 and 30),
  message text check (message is null or char_length(message) between 1 and 120),
  sign_text text check (sign_text is null or char_length(sign_text) between 1 and 28),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  paused boolean not null default false,
  ended_at timestamptz,
  placements text[] not null default array['chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run'],
  visit_continues_day int not null default 1 check (visit_continues_day between 0 and 5),
  look_treats int not null default 25 check (look_treats between 0 and 500),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (placements <@ array['chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run'])
);
alter table public.sponsor_campaigns enable row level security;

create table if not exists public.sponsor_stats (
  campaign_id uuid not null references public.sponsor_campaigns(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  placement text not null check (placement in ('chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run')),
  views int not null default 0,
  seconds int not null default 0,
  taps int not null default 0,
  primary key (campaign_id, user_id, day, placement)
);
alter table public.sponsor_stats enable row level security;

create table if not exists public.sponsor_rewards (
  id bigserial primary key,
  campaign_id uuid not null references public.sponsor_campaigns(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('continue', 'treats')),
  run_id uuid,
  amount int not null default 0,
  at timestamptz not null default now()
);
create index if not exists sponsor_rewards_user on public.sponsor_rewards (user_id, campaign_id, day);
alter table public.sponsor_rewards enable row level security;

-- The Treat jar: treats given on top of the ones banked from runs.
alter table public.fetch_jar add column if not exists gift bigint not null default 0;

create or replace function public.fetch_jar_balance(p_user uuid)
returns bigint
language sql
stable
security definer set search_path = public
as $$
  select greatest(0, public.fetch_jar_banked(p_user)
    + coalesce((select j.gift from public.fetch_jar j where j.user_id = p_user), 0)
    - coalesce((select j.spent from public.fetch_jar j where j.user_id = p_user), 0));
$$;
revoke execute on function public.fetch_jar_balance(uuid) from public, anon, authenticated;

-- ── The live campaign ──

create or replace function public.sponsor_is_live(c public.sponsor_campaigns)
returns boolean
language sql
stable
as $$
  select not c.paused and c.ended_at is null and now() >= c.starts_at and now() < c.ends_at;
$$;
revoke execute on function public.sponsor_is_live(public.sponsor_campaigns) from public, anon, authenticated;

create or replace function public.sponsor_live_campaign(p_surface text)
returns public.sponsor_campaigns
language sql
stable
security definer set search_path = public
as $$
  select c.* from public.sponsor_campaigns c
  where c.surface = p_surface and public.sponsor_is_live(c)
  order by c.starts_at desc, c.created_at desc
  limit 1;
$$;
revoke execute on function public.sponsor_live_campaign(text) from public, anon, authenticated;

create or replace function public.sponsor_live(p_surface text default 'fetch_trail')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.sponsor_campaigns;
  d date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  c := public.sponsor_live_campaign(p_surface);
  if c.id is null then
    return null;
  end if;
  d := public.soccer_today(me);
  return jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'logo', c.logo_url,
    'color', c.color,
    'link', c.link_url,
    'label', c.link_label,
    'message', c.message,
    'sign', coalesce(c.sign_text, upper(left(c.name, 28))),
    'placements', to_jsonb(c.placements),
    'endsAt', c.ends_at,
    'continuesLeft', greatest(0, c.visit_continues_day - (select count(*) from public.sponsor_rewards r
                       where r.campaign_id = c.id and r.user_id = me and r.day = d and r.kind = 'continue')),
    'lookTreats', c.look_treats,
    'lookDone', exists (select 1 from public.sponsor_rewards r
                        where r.campaign_id = c.id and r.user_id = me and r.day = d and r.kind = 'treats'));
end;
$$;
revoke execute on function public.sponsor_live(text) from public, anon;
grant execute on function public.sponsor_live(text) to authenticated;

-- The app's counts, a batch at a time: [{placement, views, seconds, taps}].
create or replace function public.note_sponsor(p_campaign uuid, p_events jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  e jsonb;
  d date;
begin
  if me is null or p_campaign is null or jsonb_typeof(p_events) <> 'array' then
    return;
  end if;
  if not exists (select 1 from public.sponsor_campaigns c where c.id = p_campaign) then
    return;
  end if;
  d := public.soccer_today(me);
  for e in select * from jsonb_array_elements(p_events) limit 12 loop
    continue when coalesce(e ->> 'placement', '') not in ('chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run');
    insert into public.sponsor_stats as s (campaign_id, user_id, day, placement, views, seconds, taps)
    values (p_campaign, me, d, e ->> 'placement',
            least(greatest(coalesce((e ->> 'views')::int, 0), 0), 500),
            least(greatest(coalesce((e ->> 'seconds')::int, 0), 0), 3600),
            least(greatest(coalesce((e ->> 'taps')::int, 0), 0), 20))
    on conflict (campaign_id, user_id, day, placement) do update set
      views = s.views + excluded.views,
      seconds = s.seconds + excluded.seconds,
      taps = s.taps + excluded.taps;
  end loop;
exception when others then
  -- Counts never get in the way.
  null;
end;
$$;
revoke execute on function public.note_sponsor(uuid, jsonb) from public, anon;
grant execute on function public.note_sponsor(uuid, jsonb) to authenticated;

-- "Visit & keep going": back from the sponsor's page, a free Golden Bone
-- for this run (it counts as one of the run's Golden Bones).
create or replace function public.sponsor_visit_continue(p_campaign uuid, p_run uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.sponsor_campaigns := public.sponsor_live_campaign('fetch_trail');
  r public.fetch_runs := public.fetch_open_run(p_run);
  prices int[] := (select golden_prices from public.fetch_config where id);
  d date := public.soccer_today(me);
begin
  if c.id is null or c.id <> p_campaign or not ('crash_visit' = any (c.placements)) then
    raise exception 'That offer has ended.';
  end if;
  if exists (select 1 from public.sponsor_rewards x where x.run_id = r.id and x.kind = 'continue') then
    raise exception 'Once a run.';
  end if;
  if (select count(*) from public.sponsor_rewards x where x.campaign_id = c.id and x.user_id = me and x.day = d and x.kind = 'continue') >= c.visit_continues_day then
    raise exception 'That''s today''s free ones used.';
  end if;
  if r.golden >= coalesce(array_length(prices, 1), 0) then
    raise exception 'No more Golden Bones this run.';
  end if;
  update public.fetch_runs set golden = golden + 1 where id = r.id;
  insert into public.sponsor_rewards (campaign_id, user_id, day, kind, run_id) values (c.id, me, d, 'continue', r.id);
  return jsonb_build_object('golden', r.golden + 1, 'next_price', prices[r.golden + 2]);
end;
$$;
revoke execute on function public.sponsor_visit_continue(uuid, uuid) from public, anon;
grant execute on function public.sponsor_visit_continue(uuid, uuid) to authenticated;

-- The after-run strip's treats for a look at the sponsor's page, once a day.
create or replace function public.sponsor_look_reward(p_campaign uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.sponsor_campaigns := public.sponsor_live_campaign('fetch_trail');
  d date := public.soccer_today(me);
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if c.id is null or c.id <> p_campaign or not ('after_run' = any (c.placements)) or c.look_treats <= 0 then
    raise exception 'That offer has ended.';
  end if;
  if exists (select 1 from public.sponsor_rewards x where x.campaign_id = c.id and x.user_id = me and x.day = d and x.kind = 'treats') then
    return jsonb_build_object('treats', 0, 'balance', public.fetch_jar_balance(me));
  end if;
  insert into public.fetch_jar (user_id) values (me) on conflict (user_id) do nothing;
  update public.fetch_jar set gift = gift + c.look_treats, updated_at = now() where user_id = me;
  insert into public.sponsor_rewards (campaign_id, user_id, day, kind, amount) values (c.id, me, d, 'treats', c.look_treats);
  return jsonb_build_object('treats', c.look_treats, 'balance', public.fetch_jar_balance(me));
end;
$$;
revoke execute on function public.sponsor_look_reward(uuid) from public, anon;
grant execute on function public.sponsor_look_reward(uuid) to authenticated;

-- ── Admin ──

create or replace function public.admin_save_sponsor_campaign(p jsonb)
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
    insert into public.sponsor_campaigns (surface, name, logo_url, color, link_url, link_label, message, sign_text,
                                          starts_at, ends_at, placements, visit_continues_day, look_treats, created_by)
    values (coalesce(p ->> 'surface', 'fetch_trail'), p ->> 'name', nullif(p ->> 'logo', ''), coalesce(nullif(p ->> 'color', ''), '#1f9e8f'),
            p ->> 'link', coalesce(nullif(p ->> 'label', ''), 'See the offer'), nullif(p ->> 'message', ''), nullif(upper(p ->> 'sign'), ''),
            (p ->> 'startsAt')::timestamptz, (p ->> 'endsAt')::timestamptz,
            coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'placements') x), array[]::text[]),
            coalesce((p ->> 'continuesDay')::int, 1), coalesce((p ->> 'lookTreats')::int, 25), auth.uid())
    returning id into v_id;
  else
    update public.sponsor_campaigns set
      name = p ->> 'name',
      logo_url = nullif(p ->> 'logo', ''),
      color = coalesce(nullif(p ->> 'color', ''), color),
      link_url = p ->> 'link',
      link_label = coalesce(nullif(p ->> 'label', ''), 'See the offer'),
      message = nullif(p ->> 'message', ''),
      sign_text = nullif(upper(p ->> 'sign'), ''),
      starts_at = (p ->> 'startsAt')::timestamptz,
      ends_at = (p ->> 'endsAt')::timestamptz,
      placements = coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'placements') x), array[]::text[]),
      visit_continues_day = coalesce((p ->> 'continuesDay')::int, visit_continues_day),
      look_treats = coalesce((p ->> 'lookTreats')::int, look_treats),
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

create or replace function public.admin_set_sponsor_campaign(p_id uuid, p_action text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  if p_action = 'pause' then
    update public.sponsor_campaigns set paused = true, updated_at = now() where id = p_id;
  elsif p_action = 'resume' then
    update public.sponsor_campaigns set paused = false, updated_at = now() where id = p_id;
  elsif p_action = 'end' then
    update public.sponsor_campaigns set ended_at = coalesce(ended_at, now()), updated_at = now() where id = p_id;
  else
    raise exception 'pause, resume or end.';
  end if;
end;
$$;
revoke execute on function public.admin_set_sponsor_campaign(uuid, text) from public, anon;
grant execute on function public.admin_set_sponsor_campaign(uuid, text) to authenticated;

-- Every campaign with its report (test accounts left out), newest first,
-- and this week across them for the fold's line.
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
            'lookers', (select count(distinct r.user_id) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'treats' and not public.is_test_account(r.user_id)))
          from public.sponsor_stats s
          where s.campaign_id = c.id and not public.is_test_account(s.user_id))
      ) order by c.starts_at desc, c.created_at desc)
      from public.sponsor_campaigns c), '[]'::jsonb),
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
