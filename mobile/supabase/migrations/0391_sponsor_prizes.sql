-- 0391: a Global's prizes from its sponsor (Steve, Dec 2026: "how do I set
-- it up, if a sponsor wanted to reward a gift card to the winners ... or
-- 15% off"). Bones prizes stay Hound's; these are the sponsor's own, given
-- out in codes Admin types in.
--
--   sponsor_prizes        a prize on a Global: who it's for (places from..to,
--                         or everyone who played), what it is ("$50 gift
--                         card"), how to use it, where (a link, the
--                         sponsor's when blank), and one code for everyone
--                         or a pool of codes, one a winner.
--   sponsor_prize_codes   the pool: a code each, kept with whoever got it.
--   sponsor_prize_awards  who won what: their place, their code (or the
--                         shared one), and when they saw, copied it and
--                         opened the link. Counts only go to the sponsor.
--
-- When a Global pays its places (pay_global_places sets places_paid_at, then
-- the game writes its places), a deferred trigger hands the prizes out at
-- commit (sponsor_prize_award), so the places are final; each winner gets a
-- push (golf_notify kind 'prize', send-golf-notification). It can run again
-- (Admin adding codes or a prize later): a prize already given isn't given
-- twice, and a winner still waiting for a code gets the next one added.
--
-- Places are the game's own: the newer games keep them in <game>_players.
-- place, Golf in golf_positions, and the rest are ranked the way
-- pay_global_places ranks them. Ties all win the places they're in.
--
-- Reads:
--   challenge_sponsor_prizes(ch)   the prizes, no codes (anyone signed in)
--   my_sponsor_prizes(ch)          what you won, with your code, once given
--   note_sponsor_prize(award, what) seen / copy / visit
--   admin_sponsor_prizes(ch)       Admin's editor: prizes, unused codes, winners
--   admin_save_sponsor_prizes(ch, prizes)
--   admin_sponsor_prizes_overview(sponsor?)  every Global with prizes, and
--                                  each one's numbers (the report reads it
--                                  for one sponsor)

create table if not exists public.sponsor_prizes (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  everyone boolean not null default false,
  place_from int,
  place_to int,
  title text not null check (char_length(title) between 1 and 60),
  detail text check (detail is null or char_length(detail) between 1 and 200),
  link text check (link is null or (link ~ '^https://[^\s]+$' and char_length(link) <= 300)),
  shared_code text check (shared_code is null or char_length(shared_code) between 1 and 80),
  sort int not null default 0,
  awarded_at timestamptz,
  created_at timestamptz not null default now(),
  check (everyone or (place_from between 1 and 1000 and place_to between place_from and 1000))
);
create index if not exists sponsor_prizes_challenge on public.sponsor_prizes (challenge_id);
alter table public.sponsor_prizes enable row level security;

create table if not exists public.sponsor_prize_codes (
  id bigserial primary key,
  prize_id bigint not null references public.sponsor_prizes(id) on delete cascade,
  code text not null check (char_length(code) between 1 and 80),
  user_id uuid references public.profiles(id) on delete set null,
  given_at timestamptz,
  added_at timestamptz not null default now(),
  unique (prize_id, code)
);
alter table public.sponsor_prize_codes enable row level security;

create table if not exists public.sponsor_prize_awards (
  id bigserial primary key,
  prize_id bigint not null references public.sponsor_prizes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  place int,
  code text,
  awarded_at timestamptz not null default now(),
  seen_at timestamptz,
  copied_at timestamptz,
  visited_at timestamptz,
  unique (prize_id, user_id)
);
create index if not exists sponsor_prize_awards_user on public.sponsor_prize_awards (user_id);
alter table public.sponsor_prize_awards enable row level security;
-- No policies: everything goes through the functions below.


-- ── Places ──

-- Everyone placed when a Global ended, with their place. Mirrors
-- pay_global_places (and the games' own pays).
create or replace function public.global_final_places(p_challenge uuid)
returns table (user_id uuid, place int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  tbl text;
begin
  select * into c from public.challenges x where x.id = p_challenge;
  if not found then return; end if;
  tbl := case c.kind::text
    when 'derby' then 'derby_players' when 'shootout' then 'shootout_players'
    when 'titlebout' then 'tb_players' when 'football' then 'football_players'
    when 'bowling' then 'lanes_players' when 'ramproll' then 'ramp_players'
    when 'puttputt' then 'putt_players' when 'breakaway' then 'breakaway_players'
    when 'pinball' then 'pinball_players' when 'range' then 'range_players'
    when 'nets' then 'nets_players' when 'threept' then 'threept_players'
    when 'dunk' then 'dunk_players' else null end;
  if tbl is not null then
    return query execute format(
      'select t.user_id, t.place::int from public.%I t where t.challenge_id = $1 and t.place is not null', tbl)
      using p_challenge;
    return;
  end if;
  if c.kind::text = 'golf' then
    return query select g.user_id, g.pos::int from public.golf_positions(p_challenge) g where g.pos is not null;
    return;
  end if;
  return query
  with scores as (
    select cp.user_id,
      case
        when c.kind::text = 'bingo' and c.bingo_card_type = 'hound' then coalesce((
          select case
            when bc.bingo_at is not null then 1e12 - extract(epoch from bc.bingo_at)
            else (select count(*) from public.bingo_progress bp
                  where bp.challenge_id = p_challenge and bp.user_id = cp.user_id and bp.category = any (bc.squares))
          end
          from public.bingo_cards bc where bc.challenge_id = p_challenge and bc.user_id = cp.user_id), 0)
        when c.kind::text in ('streak', 'bingo') then coalesce((
          select max(a.score_points) from public.activity_events a
          where a.challenge_id = p_challenge and a.user_id = cp.user_id and a.kind in ('streak_result', 'bingo_result')), 0)
        when c.kind::text = 'houndopoly' then public.houndopoly_net_worth(p_challenge, cp.user_id)
        when c.kind::text = 'journey' then coalesce(sum(ps.distance_mi), 0)
        when c.kind::text = 'distance' and c.distance_goal_unit = 'miles' then coalesce(sum(ps.distance_mi), 0)
        else coalesce(sum(ps.steps), 0)
      end as main,
      coalesce(sum(ps.steps), 0) as steps
    from public.challenge_participants cp
    left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
    where cp.challenge_id = p_challenge
    group by cp.user_id
  )
  select s.user_id, (rank() over (order by s.main desc, s.steps desc))::int
  from scores s
  where s.main > 0 or s.steps > 0;
end;
$$;
revoke execute on function public.global_final_places(uuid) from public, anon, authenticated;


-- ── Giving them out ──

create or replace function public.sponsor_prize_award(p_challenge uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pr public.sponsor_prizes%rowtype;
  a record;
  v_code text;
  v_new int := 0;
  v_won jsonb := '[]'::jsonb;
  v_sponsor text;
  r record;
begin
  select * into c from public.challenges x where x.id = p_challenge;
  if not found or not c.is_global or c.places_paid_at is null then return 0; end if;
  if not exists (select 1 from public.sponsor_prizes p where p.challenge_id = p_challenge) then return 0; end if;
  v_sponsor := coalesce(nullif(c.sponsor_name, ''), 'the sponsor');

  for pr in select * from public.sponsor_prizes p where p.challenge_id = p_challenge order by p.sort, p.id for update loop
    -- Winners not yet given this prize, best place first.
    for a in
      select pl.user_id, pl.place from public.global_final_places(p_challenge) pl
      where (pr.everyone or pl.place between pr.place_from and pr.place_to)
        and not public.is_test_account(pl.user_id)
        and not exists (select 1 from public.sponsor_prize_awards w where w.prize_id = pr.id and w.user_id = pl.user_id)
      order by pl.place, pl.user_id
    loop
      insert into public.sponsor_prize_awards (prize_id, user_id, place, code)
        values (pr.id, a.user_id, a.place, pr.shared_code);
      v_won := v_won || jsonb_build_object('user_id', a.user_id, 'title', pr.title, 'place', a.place, 'everyone', pr.everyone);
      v_new := v_new + 1;
    end loop;
    -- Anyone waiting for a code gets the next one in the pool.
    if pr.shared_code is null then
      for a in
        select w.id from public.sponsor_prize_awards w
        where w.prize_id = pr.id and w.code is null order by w.place nulls last, w.id
      loop
        select k.code into v_code from public.sponsor_prize_codes k
          where k.prize_id = pr.id and k.user_id is null and k.given_at is null
          order by k.id limit 1 for update skip locked;
        exit when v_code is null;
        update public.sponsor_prize_codes k set user_id = (select w.user_id from public.sponsor_prize_awards w where w.id = a.id), given_at = now()
          where k.prize_id = pr.id and k.code = v_code;
        update public.sponsor_prize_awards w set code = v_code where w.id = a.id;
        v_code := null;
      end loop;
    end if;
    update public.sponsor_prizes p set awarded_at = coalesce(p.awarded_at, now()) where p.id = pr.id;
  end loop;

  -- One push each: the best prize they just won.
  for r in
    select distinct on (n.user_id) n.user_id, n.title, n.place, n.everyone
    from jsonb_to_recordset(v_won) as n(user_id uuid, title text, place int, everyone boolean)
    order by n.user_id, n.everyone, n.place
  loop
    perform public.golf_notify('prize', p_challenge, r.user_id, jsonb_build_object(
      'title', 'A prize from ' || v_sponsor,
      'message', case when r.everyone
        then 'For playing ' || c.name || ': ' || r.title || '. Tap for your code.'
        else 'You finished #' || r.place || ' in ' || c.name || ': ' || r.title || '. Tap for your code.' end));
  end loop;
  return v_new;
end;
$$;
revoke execute on function public.sponsor_prize_award(uuid) from public, anon, authenticated;

-- At commit, once the game has written its places. Never stops the payout.
create or replace function public.sponsor_prize_on_paid()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  begin
    perform public.sponsor_prize_award(new.id);
  exception when others then
    null;
  end;
  return null;
end;
$$;
revoke execute on function public.sponsor_prize_on_paid() from public, anon, authenticated;
drop trigger if exists sponsor_prize_on_paid on public.challenges;
create constraint trigger sponsor_prize_on_paid
  after update of places_paid_at on public.challenges
  deferrable initially deferred
  for each row
  when (old.places_paid_at is null and new.places_paid_at is not null)
  execute function public.sponsor_prize_on_paid();


-- ── Reads ──

-- The prizes, for the page (no codes). Empty for a challenge with none.
create or replace function public.challenge_sponsor_prizes(p_challenge uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'everyone', p.everyone, 'from', p.place_from, 'to', p.place_to,
      'title', p.title, 'detail', p.detail) order by p.everyone, p.place_from, p.sort, p.id), '[]'::jsonb)
  from public.sponsor_prizes p
  join public.challenges c on c.id = p.challenge_id
  where p.challenge_id = p_challenge and c.is_global and auth.uid() is not null;
$$;
revoke execute on function public.challenge_sponsor_prizes(uuid) from public, anon;
grant execute on function public.challenge_sponsor_prizes(uuid) to authenticated;

-- What you won in a Global, with your code. Hands the prizes out first if
-- the Global has paid its places and they haven't been (a Global that ended
-- before this migration, or a missed trigger).
create or replace function public.my_sponsor_prizes(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.challenges x where x.id = p_challenge;
  if not found or not c.is_global then return '[]'::jsonb; end if;
  if c.places_paid_at is not null and exists (
       select 1 from public.sponsor_prizes p where p.challenge_id = p_challenge and p.awarded_at is null) then
    perform public.sponsor_prize_award(p_challenge);
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', w.id, 'title', p.title, 'detail', p.detail, 'everyone', p.everyone,
      'place', w.place, 'code', w.code,
      'link', coalesce(p.link, c.sponsor_url), 'sponsor', c.sponsor_name, 'color', c.sponsor_color,
      'logo', c.sponsor_logo_url, 'seen', w.seen_at is not null) order by p.everyone, w.place, p.id)
    from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id
    where p.challenge_id = p_challenge and w.user_id = me), '[]'::jsonb);
end;
$$;
revoke execute on function public.my_sponsor_prizes(uuid) from public, anon;
grant execute on function public.my_sponsor_prizes(uuid) to authenticated;

create or replace function public.note_sponsor_prize(p_award bigint, p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if p_what not in ('seen', 'copy', 'visit') then raise exception 'Unknown: %', p_what; end if;
  update public.sponsor_prize_awards w set
    seen_at = coalesce(w.seen_at, now()),
    copied_at = case when p_what = 'copy' then coalesce(w.copied_at, now()) else w.copied_at end,
    visited_at = case when p_what = 'visit' then coalesce(w.visited_at, now()) else w.visited_at end
  where w.id = p_award and w.user_id = auth.uid();
end;
$$;
revoke execute on function public.note_sponsor_prize(bigint, text) from public, anon;
grant execute on function public.note_sponsor_prize(bigint, text) to authenticated;


-- ── Admin ──

create or replace function public.sponsor_prize_admin_check()
returns void
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can do that.';
  end if;
end;
$$;
revoke execute on function public.sponsor_prize_admin_check() from public, anon, authenticated;

create or replace function public.admin_sponsor_prizes(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.sponsor_prize_admin_check();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'everyone', p.everyone, 'from', p.place_from, 'to', p.place_to,
      'title', p.title, 'detail', p.detail, 'link', p.link, 'sharedCode', p.shared_code,
      'awarded', p.awarded_at is not null,
      'codes', coalesce((select jsonb_agg(k.code order by k.id) from public.sponsor_prize_codes k
                         where k.prize_id = p.id and k.user_id is null and k.given_at is null), '[]'::jsonb),
      'winners', coalesce((select jsonb_agg(jsonb_build_object(
          'name', coalesce(nullif(pf.username, ''), nullif(pf.name, ''), 'Someone'),
          'place', w.place, 'code', w.code, 'seen', w.seen_at is not null, 'copied', w.copied_at is not null)
          order by w.place nulls last, w.id)
        from public.sponsor_prize_awards w left join public.profiles pf on pf.id = w.user_id
        where w.prize_id = p.id), '[]'::jsonb)
    ) order by p.everyone, p.place_from, p.sort, p.id)
    from public.sponsor_prizes p where p.challenge_id = p_challenge), '[]'::jsonb);
end;
$$;
revoke execute on function public.admin_sponsor_prizes(uuid) from public, anon;
grant execute on function public.admin_sponsor_prizes(uuid) to authenticated;

-- Replaces a Global's prizes with the list given: [{id?, everyone, from, to,
-- title, detail, link, sharedCode, codes: [...]}]. A prize keeps its id (and
-- its winners); one left out goes, unless it's been given to someone. A
-- prize's unused codes become the list given; codes already given stay.
-- After the Global has paid its places, the prizes go out again (new
-- prizes, new codes for anyone waiting).
create or replace function public.admin_save_sponsor_prizes(p_challenge uuid, p_prizes jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  e jsonb;
  v_id bigint;
  v_keep bigint[] := '{}';
  v_sort int := 0;
  v_every boolean;
  v_from int;
  v_to int;
  v_shared text;
  k text;
begin
  perform public.sponsor_prize_admin_check();
  select * into c from public.challenges x where x.id = p_challenge;
  if not found or not c.is_global then raise exception 'Sponsor prizes are for Global challenges.'; end if;
  if jsonb_typeof(coalesce(p_prizes, '[]'::jsonb)) <> 'array' then raise exception 'Prizes must be a list.'; end if;
  if jsonb_array_length(coalesce(p_prizes, '[]'::jsonb)) > 12 then raise exception 'Twelve prizes at most.'; end if;

  for e in select * from jsonb_array_elements(coalesce(p_prizes, '[]'::jsonb)) loop
    v_sort := v_sort + 1;
    v_every := coalesce((e ->> 'everyone')::boolean, false);
    v_from := case when v_every then null else (e ->> 'from')::int end;
    v_to := case when v_every then null else coalesce((e ->> 'to')::int, (e ->> 'from')::int) end;
    v_shared := nullif(btrim(coalesce(e ->> 'sharedCode', '')), '');
    if nullif(btrim(coalesce(e ->> 'title', '')), '') is null then
      raise exception 'Each prize needs what it is, like "$50 gift card".';
    end if;
    if not v_every and (v_from is null or v_from < 1 or v_to < v_from) then
      raise exception 'Pick the places for "%".', e ->> 'title';
    end if;
    v_id := (e ->> 'id')::bigint;
    if v_id is not null and exists (select 1 from public.sponsor_prizes p where p.id = v_id and p.challenge_id = p_challenge) then
      update public.sponsor_prizes p set everyone = v_every, place_from = v_from, place_to = v_to,
        title = btrim(e ->> 'title'), detail = nullif(btrim(coalesce(e ->> 'detail', '')), ''),
        link = nullif(btrim(coalesce(e ->> 'link', '')), ''), shared_code = v_shared, sort = v_sort
        where p.id = v_id;
    else
      insert into public.sponsor_prizes (challenge_id, everyone, place_from, place_to, title, detail, link, shared_code, sort)
        values (p_challenge, v_every, v_from, v_to, btrim(e ->> 'title'), nullif(btrim(coalesce(e ->> 'detail', '')), ''),
                nullif(btrim(coalesce(e ->> 'link', '')), ''), v_shared, v_sort)
        returning id into v_id;
    end if;
    v_keep := v_keep || v_id;
    -- The pool: unused codes become the list.
    delete from public.sponsor_prize_codes k2 where k2.prize_id = v_id and k2.user_id is null and k2.given_at is null;
    if v_shared is null and jsonb_typeof(e -> 'codes') = 'array' then
      for k in select distinct btrim(x) from jsonb_array_elements_text(e -> 'codes') x where btrim(x) <> '' loop
        if char_length(k) > 80 then raise exception 'A code is 80 characters at most.'; end if;
        insert into public.sponsor_prize_codes (prize_id, code) values (v_id, k) on conflict (prize_id, code) do nothing;
      end loop;
    end if;
  end loop;

  delete from public.sponsor_prizes p
    where p.challenge_id = p_challenge and not (p.id = any (v_keep))
      and not exists (select 1 from public.sponsor_prize_awards w where w.prize_id = p.id);

  if c.places_paid_at is not null then
    perform public.sponsor_prize_award(p_challenge);
  end if;
  return public.admin_sponsor_prizes(p_challenge);
end;
$$;
revoke execute on function public.admin_save_sponsor_prizes(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_sponsor_prizes(uuid, jsonb) to authenticated;

-- Every Global with sponsor prizes (or one sponsor's): its prizes, how many
-- winners and codes, and what the winners did. Test accounts never win.
-- 'short' is codes still needed: winners waiting now, or for a Global not
-- yet ended, places a prize covers beyond the codes loaded.
create or replace function public.admin_sponsor_prizes_overview(p_sponsor uuid default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v jsonb;
begin
  perform public.sponsor_prize_admin_check();
  with g as (
    select c.id, c.name, c.sponsor_name, c.sponsor_id, c.starts_at, c.ends_at, c.places_paid_at
    from public.challenges c
    where c.is_global and exists (select 1 from public.sponsor_prizes p where p.challenge_id = c.id)
      and (p_sponsor is null or c.sponsor_id = p_sponsor)
  ),
  per as (
    select g.*,
      (select count(*) from public.sponsor_prizes p where p.challenge_id = g.id) as prizes,
      (select string_agg(p.title, ' · ' order by p.everyone, p.place_from, p.sort) from public.sponsor_prizes p where p.challenge_id = g.id) as titles,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id) as won,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id and w.seen_at is not null) as seen,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id and w.copied_at is not null) as copied,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id and w.visited_at is not null) as visited,
      (select count(*) from public.sponsor_prize_codes k join public.sponsor_prizes p on p.id = k.prize_id where p.challenge_id = g.id and k.user_id is null and k.given_at is null) as codes_left,
      case when g.places_paid_at is not null then
        (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id and w.code is null)
      else
        (select coalesce(sum(greatest(0, (p.place_to - p.place_from + 1)
           - (select count(*) from public.sponsor_prize_codes k where k.prize_id = p.id and k.user_id is null))), 0)
         from public.sponsor_prizes p where p.challenge_id = g.id and not p.everyone and p.shared_code is null)
      end as short
    from g
  )
  select jsonb_build_object(
    'globals', coalesce(jsonb_agg(jsonb_build_object(
      'id', per.id, 'name', per.name, 'sponsor', per.sponsor_name, 'sponsorId', per.sponsor_id,
      'startsAt', per.starts_at, 'endsAt', per.ends_at, 'given', per.places_paid_at is not null,
      'prizes', per.prizes, 'titles', per.titles, 'won', per.won, 'seen', per.seen, 'copied', per.copied,
      'visited', per.visited, 'codesLeft', per.codes_left, 'short', per.short) order by per.ends_at desc), '[]'::jsonb),
    'won', coalesce(sum(per.won), 0), 'seen', coalesce(sum(per.seen), 0),
    'copied', coalesce(sum(per.copied), 0), 'visited', coalesce(sum(per.visited), 0))
  into v from per;
  return v;
end;
$$;
revoke execute on function public.admin_sponsor_prizes_overview(uuid) from public, anon;
grant execute on function public.admin_sponsor_prizes_overview(uuid) to authenticated;
