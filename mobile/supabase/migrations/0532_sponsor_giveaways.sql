-- 0532: sponsor giveaways (Steve, Dec 2026, after the partners plan: "We may
-- need to add some additional functionality to support different
-- giveaways/discounts/etc."; GV1-GV7 on the design canvas, "Let's build
-- this"). On top of 0391's sponsor prizes:
--
--   Goal prizes   a prize for everyone who reaches a number (20 miles,
--                 100,000 steps) in a Global, given the moment they pass it,
--                 not when it ends. Up to 3 a Global (milestones). Steps,
--                 Distance and Journey Globals, counted the way their board
--                 counts (miles, else steps + Move points).
--   Prize kinds   'code' (a discount code, as before), 'card' (a gift card
--                 link a winner, pasted in the pool like codes) and 'ship'
--                 (something the brand mails: Hound never takes an address;
--                 the winner gets a claim code and the brand's claim link).
--   Value, expiry a prize's value in cents (taxes: who passed $2,000 this
--                 year) and a use-by / claim-by date.
--   Countries     who can win, by country (country_of_user). A shipped
--                 prize is US-only unless Admin picks other countries
--                 (Steve: "tangible prizes should stay US-only, unless the
--                 brand is outside the U.S."); codes and cards anywhere
--                 unless set.
--   18+ tick      before a first code shows, the winner ticks "I'm 18 or
--                 older" and agrees to the official rules, once
--                 (prize_ok). Steve: "A plain I'm 18+ tick is enough (do not
--                 want to store or take in PII data)": no birthdate, no
--                 address. Awards are made either way; a code waits for the
--                 tick.
--   Casino block  no sponsor prizes on Paw Slots, Hound Craps or Roulette
--                 Globals: a real prize there is the simulated gambling
--                 Apple rejected. (Fetch Trail and Bone Pile, where bought
--                 Bones extend a run, aren't Globals.)
--
-- New reads: my_prizes() (every prize you've won, for Your prizes),
-- sponsor_prize_confirm() (the tick), sponsor_goal_award(ch), and
-- sponsor_goal_tick() (pg_cron hound-sponsor-goals, every 15 minutes, for
-- Globals running or ended in the last 2 days).

-- ── Columns ──

alter table public.sponsor_prizes add column if not exists goal numeric;
alter table public.sponsor_prizes add column if not exists kind text not null default 'code';
alter table public.sponsor_prizes add column if not exists value_cents int;
alter table public.sponsor_prizes add column if not exists expires_on date;
alter table public.sponsor_prizes add column if not exists countries text[];

alter table public.sponsor_prizes drop constraint if exists sponsor_prizes_kind_check;
alter table public.sponsor_prizes add constraint sponsor_prizes_kind_check check (kind in ('code', 'card', 'ship'));
alter table public.sponsor_prizes drop constraint if exists sponsor_prizes_value_check;
alter table public.sponsor_prizes add constraint sponsor_prizes_value_check check (value_cents is null or value_cents between 0 and 10000000);
alter table public.sponsor_prizes drop constraint if exists sponsor_prizes_goal_check;
alter table public.sponsor_prizes add constraint sponsor_prizes_goal_check check (goal is null or (goal > 0 and goal <= 100000000));
-- Who: everyone, a goal, or places.
alter table public.sponsor_prizes drop constraint if exists sponsor_prizes_check;
alter table public.sponsor_prizes drop constraint if exists sponsor_prizes_who_check;
alter table public.sponsor_prizes add constraint sponsor_prizes_who_check
  check (everyone or goal is not null or (place_from between 1 and 1000 and place_to between place_from and 1000));

-- A gift card link can be longer than a code.
alter table public.sponsor_prize_codes drop constraint if exists sponsor_prize_codes_code_check;
alter table public.sponsor_prize_codes add constraint sponsor_prize_codes_code_check check (char_length(code) between 1 and 300);

-- The tick: once a person, kept with when.
create table if not exists public.prize_ok (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  adult_at timestamptz not null default now()
);
alter table public.prize_ok enable row level security;
-- No policies: through the functions below.

-- ── Helpers ──

create or replace function public.prize_kind_ok(p_kind text)
returns boolean
language sql
immutable
as $$
  select p_kind not in ('slots', 'craps', 'roulette');
$$;
revoke execute on function public.prize_kind_ok(text) from public, anon, authenticated;

create or replace function public.prize_goal_kind_ok(c public.challenges)
returns boolean
language sql
stable
as $$
  select c.kind::text in ('steps', 'distance', 'journey');
$$;
revoke execute on function public.prize_goal_kind_ok(public.challenges) from public, anon, authenticated;

-- Miles for a miles Distance or a Journey, else steps (+ Move points when
-- the Global counts them: they're in steps already).
create or replace function public.prize_goal_unit(p_challenge uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case when c.kind::text = 'journey' or (c.kind::text = 'distance' and c.distance_goal_unit = 'miles')
    then 'miles' else 'steps' end
  from public.challenges c where c.id = p_challenge;
$$;
revoke execute on function public.prize_goal_unit(uuid) from public, anon, authenticated;

create or replace function public.prize_goal_totals(p_challenge uuid)
returns table (user_id uuid, total numeric)
language sql
stable
security definer set search_path = public
as $$
  select cp.user_id,
    case when public.prize_goal_unit(p_challenge) = 'miles'
      then coalesce(sum(ps.distance_mi), 0)::numeric else coalesce(sum(ps.steps), 0)::numeric end
  from public.challenge_participants cp
  left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
  where cp.challenge_id = p_challenge
  group by cp.user_id;
$$;
revoke execute on function public.prize_goal_totals(uuid) from public, anon, authenticated;

-- Can this person win this prize where they live? Null countries: anywhere.
-- A country we can't tell isn't a match for a prize limited to some.
create or replace function public.prize_country_ok(p_countries text[], p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select p_countries is null or cardinality(p_countries) = 0
    or coalesce(public.country_of_user(p_user) = any (p_countries), false);
$$;
revoke execute on function public.prize_country_ok(text[], uuid) from public, anon, authenticated;

-- Hands each waiting winner of a prize the next code in its pool, once
-- they've ticked 18+. A shared code is read off the prize, so it needs none.
create or replace function public.sponsor_prize_fill(p_prize bigint)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  a record;
  v_code text;
begin
  if exists (select 1 from public.sponsor_prizes p where p.id = p_prize and p.shared_code is not null) then return; end if;
  for a in
    select w.id, w.user_id from public.sponsor_prize_awards w
    where w.prize_id = p_prize and w.code is null
      and exists (select 1 from public.prize_ok o where o.user_id = w.user_id)
    order by w.place nulls last, w.id
  loop
    select k.code into v_code from public.sponsor_prize_codes k
      where k.prize_id = p_prize and k.user_id is null and k.given_at is null
      order by k.id limit 1 for update skip locked;
    exit when v_code is null;
    update public.sponsor_prize_codes k set user_id = a.user_id, given_at = now()
      where k.prize_id = p_prize and k.code = v_code;
    update public.sponsor_prize_awards w set code = v_code where w.id = a.id;
    v_code := null;
  end loop;
end;
$$;
revoke execute on function public.sponsor_prize_fill(bigint) from public, anon, authenticated;

-- ── Giving them out ──

-- 0391's, with goal prizes left to sponsor_goal_award, the countries
-- checked, and codes only for winners who've ticked 18+.
create or replace function public.sponsor_prize_award(p_challenge uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pr public.sponsor_prizes%rowtype;
  a record;
  v_new int := 0;
  v_won jsonb := '[]'::jsonb;
  v_sponsor text;
  r record;
begin
  select * into c from public.challenges x where x.id = p_challenge;
  if not found or not c.is_global or c.places_paid_at is null then return 0; end if;
  if not exists (select 1 from public.sponsor_prizes p where p.challenge_id = p_challenge and p.goal is null) then return 0; end if;
  v_sponsor := coalesce(nullif(c.sponsor_name, ''), 'the sponsor');

  for pr in select * from public.sponsor_prizes p where p.challenge_id = p_challenge and p.goal is null order by p.sort, p.id for update loop
    for a in
      select pl.user_id, pl.place from public.global_final_places(p_challenge) pl
      where (pr.everyone or pl.place between pr.place_from and pr.place_to)
        and not public.is_test_account(pl.user_id)
        and public.prize_country_ok(pr.countries, pl.user_id)
        and not exists (select 1 from public.sponsor_prize_awards w where w.prize_id = pr.id and w.user_id = pl.user_id)
      order by pl.place, pl.user_id
    loop
      insert into public.sponsor_prize_awards (prize_id, user_id, place, code)
        values (pr.id, a.user_id, a.place, pr.shared_code);
      v_won := v_won || jsonb_build_object('user_id', a.user_id, 'title', pr.title, 'place', a.place, 'everyone', pr.everyone);
      v_new := v_new + 1;
    end loop;
    perform public.sponsor_prize_fill(pr.id);
    update public.sponsor_prizes p set awarded_at = coalesce(p.awarded_at, now()) where p.id = pr.id;
  end loop;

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

-- Everyone who has passed a goal prize's number and doesn't have it yet.
-- While the Global runs and for 2 days after (late syncs). One push each:
-- the biggest goal they just passed.
create or replace function public.sponsor_goal_award(p_challenge uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pr public.sponsor_prizes%rowtype;
  a record;
  v_new int := 0;
  v_won jsonb := '[]'::jsonb;
  v_sponsor text;
  v_unit text;
  r record;
begin
  select * into c from public.challenges x where x.id = p_challenge;
  if not found or not c.is_global or c.starts_at > now() or c.ends_at < now() - interval '2 days' then return 0; end if;
  if not exists (select 1 from public.sponsor_prizes p where p.challenge_id = p_challenge and p.goal is not null) then return 0; end if;
  v_sponsor := coalesce(nullif(c.sponsor_name, ''), 'the sponsor');
  v_unit := public.prize_goal_unit(p_challenge);

  for pr in select * from public.sponsor_prizes p where p.challenge_id = p_challenge and p.goal is not null order by p.goal, p.id for update loop
    for a in
      select t.user_id from public.prize_goal_totals(p_challenge) t
      where t.total >= pr.goal
        and not public.is_test_account(t.user_id)
        and public.prize_country_ok(pr.countries, t.user_id)
        and not exists (select 1 from public.sponsor_prize_awards w where w.prize_id = pr.id and w.user_id = t.user_id)
    loop
      insert into public.sponsor_prize_awards (prize_id, user_id, place, code)
        values (pr.id, a.user_id, null, pr.shared_code);
      v_won := v_won || jsonb_build_object('user_id', a.user_id, 'title', pr.title, 'goal', pr.goal);
      v_new := v_new + 1;
    end loop;
    perform public.sponsor_prize_fill(pr.id);
    if v_new > 0 then
      update public.sponsor_prizes p set awarded_at = coalesce(p.awarded_at, now()) where p.id = pr.id;
    end if;
  end loop;

  for r in
    select distinct on (n.user_id) n.user_id, n.title, n.goal
    from jsonb_to_recordset(v_won) as n(user_id uuid, title text, goal numeric)
    order by n.user_id, n.goal desc
  loop
    perform public.golf_notify('prize', p_challenge, r.user_id, jsonb_build_object(
      'title', 'A prize from ' || v_sponsor,
      'message', 'You reached ' || to_char(r.goal, 'FM999,999,990.##') || ' ' || v_unit || ' in ' || c.name || ': '
        || r.title || '. Tap for your code.'));
  end loop;
  return v_new;
end;
$$;
revoke execute on function public.sponsor_goal_award(uuid) from public, anon, authenticated;

create or replace function public.sponsor_goal_tick()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  g record;
  n int := 0;
begin
  for g in
    select distinct c.id from public.challenges c
    join public.sponsor_prizes p on p.challenge_id = c.id and p.goal is not null
    where c.is_global and c.starts_at <= now() and c.ends_at >= now() - interval '2 days'
  loop
    begin
      n := n + public.sponsor_goal_award(g.id);
    exception when others then
      null;
    end;
  end loop;
  return n;
end;
$$;
revoke execute on function public.sponsor_goal_tick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'hound-sponsor-goals';
    perform cron.schedule('hound-sponsor-goals', '3,18,33,48 * * * *', 'select public.sponsor_goal_tick();');
  end if;
end $$;

-- ── The tick ──

-- "I'm 18 or older" and the official rules, once. Then any codes waiting
-- for this person are handed out.
create or replace function public.sponsor_prize_confirm()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  p record;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  insert into public.prize_ok (user_id) values (me) on conflict (user_id) do nothing;
  for p in
    select distinct w.prize_id from public.sponsor_prize_awards w where w.user_id = me and w.code is null
  loop
    perform public.sponsor_prize_fill(p.prize_id);
  end loop;
  return public.my_prizes();
end;
$$;
revoke execute on function public.sponsor_prize_confirm() from public, anon;
grant execute on function public.sponsor_prize_confirm() to authenticated;

-- ── Reads ──

create or replace function public.prize_json(w public.sponsor_prize_awards, p public.sponsor_prizes, c public.challenges, p_ok boolean)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'id', w.id, 'challengeId', c.id, 'challenge', c.name,
    'title', p.title, 'detail', p.detail, 'everyone', p.everyone, 'goal', p.goal,
    'kind', p.kind, 'expires', p.expires_on, 'awardedAt', w.awarded_at,
    'place', w.place,
    -- No code until the 18+ tick.
    'code', case when p_ok then w.code end,
    'check', not p_ok,
    'link', coalesce(p.link, c.sponsor_url), 'sponsor', c.sponsor_name, 'color', c.sponsor_color,
    'logo', c.sponsor_logo_url, 'seen', w.seen_at is not null);
$$;
revoke execute on function public.prize_json(public.sponsor_prize_awards, public.sponsor_prizes, public.challenges, boolean) from public, anon, authenticated;

-- The prizes, for the page (no codes), and with goal prizes your total and
-- its unit, and what the prizes need (adults, countries).
create or replace function public.challenge_sponsor_prizes(p_challenge uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'everyone', p.everyone, 'from', p.place_from, 'to', p.place_to,
      'goal', p.goal, 'unit', case when p.goal is not null then public.prize_goal_unit(p_challenge) end,
      'mine', case when p.goal is not null then (
        select t.total from public.prize_goal_totals(p_challenge) t where t.user_id = auth.uid()) end,
      'kind', p.kind, 'value', p.value_cents, 'expires', p.expires_on, 'countries', p.countries,
      'title', p.title, 'detail', p.detail)
      order by (p.goal is null), p.goal, p.everyone, p.place_from, p.sort, p.id), '[]'::jsonb)
  from public.sponsor_prizes p
  join public.challenges c on c.id = p.challenge_id
  where p.challenge_id = p_challenge and c.is_global and auth.uid() is not null;
$$;
revoke execute on function public.challenge_sponsor_prizes(uuid) from public, anon;
grant execute on function public.challenge_sponsor_prizes(uuid) to authenticated;

-- What you won in a Global. Hands out place prizes first if it's paid and
-- they haven't gone out, and goal prizes you've reached.
create or replace function public.my_sponsor_prizes(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  me uuid := auth.uid();
  v_ok boolean;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.challenges x where x.id = p_challenge;
  if not found or not c.is_global then return '[]'::jsonb; end if;
  if c.places_paid_at is not null and exists (
       select 1 from public.sponsor_prizes p where p.challenge_id = p_challenge and p.goal is null and p.awarded_at is null) then
    perform public.sponsor_prize_award(p_challenge);
  end if;
  if exists (select 1 from public.sponsor_prizes p where p.challenge_id = p_challenge and p.goal is not null) then
    perform public.sponsor_goal_award(p_challenge);
  end if;
  v_ok := exists (select 1 from public.prize_ok o where o.user_id = me);
  return coalesce((
    select jsonb_agg(public.prize_json(w, p, c, v_ok) order by (p.goal is null), p.goal, p.everyone, w.place, p.id)
    from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id
    where p.challenge_id = p_challenge and w.user_id = me), '[]'::jsonb);
end;
$$;
revoke execute on function public.my_sponsor_prizes(uuid) from public, anon;
grant execute on function public.my_sponsor_prizes(uuid) to authenticated;

-- Every prize you've won, newest first: Your prizes.
create or replace function public.my_prizes()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_ok boolean;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  v_ok := exists (select 1 from public.prize_ok o where o.user_id = me);
  return jsonb_build_object('ok', v_ok, 'prizes', coalesce((
    select jsonb_agg(public.prize_json(w, p, c, v_ok) order by w.awarded_at desc, w.id desc)
    from public.sponsor_prize_awards w
    join public.sponsor_prizes p on p.id = w.prize_id
    join public.challenges c on c.id = p.challenge_id
    where w.user_id = me), '[]'::jsonb));
end;
$$;
revoke execute on function public.my_prizes() from public, anon;
grant execute on function public.my_prizes() to authenticated;

-- ── Admin ──

create or replace function public.admin_sponsor_prizes(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.sponsor_prize_admin_check();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'everyone', p.everyone, 'from', p.place_from, 'to', p.place_to, 'goal', p.goal,
      'kind', p.kind, 'value', p.value_cents, 'expires', p.expires_on, 'countries', p.countries,
      'title', p.title, 'detail', p.detail, 'link', p.link, 'sharedCode', p.shared_code,
      'awarded', p.awarded_at is not null,
      'codes', coalesce((select jsonb_agg(k.code order by k.id) from public.sponsor_prize_codes k
                         where k.prize_id = p.id and k.user_id is null and k.given_at is null), '[]'::jsonb),
      'winners', coalesce((select jsonb_agg(jsonb_build_object(
          'name', coalesce(nullif(pf.username, ''), nullif(pf.name, ''), 'Someone'),
          'place', w.place, 'code', w.code, 'seen', w.seen_at is not null, 'copied', w.copied_at is not null,
          'check', not exists (select 1 from public.prize_ok o where o.user_id = w.user_id))
          order by w.place nulls last, w.id)
        from public.sponsor_prize_awards w left join public.profiles pf on pf.id = w.user_id
        where w.prize_id = p.id), '[]'::jsonb)
    ) order by (p.goal is null), p.goal, p.everyone, p.place_from, p.sort, p.id)
    from public.sponsor_prizes p where p.challenge_id = p_challenge), '[]'::jsonb);
end;
$$;
revoke execute on function public.admin_sponsor_prizes(uuid) from public, anon;
grant execute on function public.admin_sponsor_prizes(uuid) to authenticated;

-- 0391's save, with a goal, the kind, value, expiry and countries. Twelve
-- prizes at most, three goal prizes; no prizes on casino Globals; a goal
-- only on Steps, Distance and Journey. A shipped prize with no countries is
-- the US.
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
  v_goal numeric;
  v_from int;
  v_to int;
  v_shared text;
  v_kind text;
  v_value int;
  v_expires date;
  v_countries text[];
  v_goals int := 0;
  k text;
begin
  perform public.sponsor_prize_admin_check();
  select * into c from public.challenges x where x.id = p_challenge;
  if not found or not c.is_global then raise exception 'Sponsor prizes are for Global challenges.'; end if;
  if jsonb_typeof(coalesce(p_prizes, '[]'::jsonb)) <> 'array' then raise exception 'Prizes must be a list.'; end if;
  if jsonb_array_length(coalesce(p_prizes, '[]'::jsonb)) > 12 then raise exception 'Twelve prizes at most.'; end if;
  if jsonb_array_length(coalesce(p_prizes, '[]'::jsonb)) > 0 and not public.prize_kind_ok(c.kind::text) then
    raise exception 'Real prizes can''t go on casino games (Paw Slots, Hound Craps, Roulette): app stores treat that as gambling.';
  end if;

  for e in select * from jsonb_array_elements(coalesce(p_prizes, '[]'::jsonb)) loop
    v_sort := v_sort + 1;
    v_goal := nullif(e ->> 'goal', '')::numeric;
    v_every := v_goal is null and coalesce((e ->> 'everyone')::boolean, false);
    v_from := case when v_every or v_goal is not null then null else (e ->> 'from')::int end;
    v_to := case when v_every or v_goal is not null then null else coalesce((e ->> 'to')::int, (e ->> 'from')::int) end;
    v_shared := nullif(btrim(coalesce(e ->> 'sharedCode', '')), '');
    v_kind := coalesce(nullif(e ->> 'kind', ''), 'code');
    v_value := nullif(e ->> 'value', '')::int;
    v_expires := nullif(e ->> 'expires', '')::date;
    v_countries := case when jsonb_typeof(e -> 'countries') = 'array'
      then (select array_agg(distinct upper(btrim(x))) from jsonb_array_elements_text(e -> 'countries') x where btrim(x) ~ '^[A-Za-z]{2}$')
      else null end;
    if nullif(btrim(coalesce(e ->> 'title', '')), '') is null then
      raise exception 'Each prize needs what it is, like "$50 gift card".';
    end if;
    if v_kind not in ('code', 'card', 'ship') then raise exception 'Unknown prize kind: %', v_kind; end if;
    if v_goal is not null then
      v_goals := v_goals + 1;
      if not public.prize_goal_kind_ok(c) then
        raise exception 'Goal prizes are for Steps, Distance and Journey Globals.';
      end if;
      if v_goal <= 0 then raise exception 'A goal must be more than 0.'; end if;
    end if;
    if v_goals > 3 then raise exception 'Three goal prizes at most.'; end if;
    if not v_every and v_goal is null and (v_from is null or v_from < 1 or v_to < v_from) then
      raise exception 'Pick the places for "%".', e ->> 'title';
    end if;
    if v_value is not null and (v_value < 0 or v_value > 10000000) then raise exception 'A prize''s value is $0 to $100,000.'; end if;
    -- Tangible prizes stay in the US unless Admin names other countries.
    if v_kind = 'ship' and (v_countries is null or cardinality(v_countries) = 0) then v_countries := array['US']; end if;
    v_id := (e ->> 'id')::bigint;
    if v_id is not null and exists (select 1 from public.sponsor_prizes p where p.id = v_id and p.challenge_id = p_challenge) then
      update public.sponsor_prizes p set everyone = v_every, place_from = v_from, place_to = v_to, goal = v_goal,
        title = btrim(e ->> 'title'), detail = nullif(btrim(coalesce(e ->> 'detail', '')), ''),
        link = nullif(btrim(coalesce(e ->> 'link', '')), ''), shared_code = v_shared, sort = v_sort,
        kind = v_kind, value_cents = v_value, expires_on = v_expires, countries = v_countries
        where p.id = v_id;
    else
      insert into public.sponsor_prizes (challenge_id, everyone, place_from, place_to, goal, title, detail, link, shared_code, sort,
                                         kind, value_cents, expires_on, countries)
        values (p_challenge, v_every, v_from, v_to, v_goal, btrim(e ->> 'title'), nullif(btrim(coalesce(e ->> 'detail', '')), ''),
                nullif(btrim(coalesce(e ->> 'link', '')), ''), v_shared, v_sort, v_kind, v_value, v_expires, v_countries)
        returning id into v_id;
    end if;
    v_keep := v_keep || v_id;
    delete from public.sponsor_prize_codes k2 where k2.prize_id = v_id and k2.user_id is null and k2.given_at is null;
    if v_shared is null and jsonb_typeof(e -> 'codes') = 'array' then
      for k in select distinct btrim(x) from jsonb_array_elements_text(e -> 'codes') x where btrim(x) <> '' loop
        if char_length(k) > 300 then raise exception 'A code or link is 300 characters at most.'; end if;
        if v_kind <> 'card' and char_length(k) > 80 then raise exception 'A code is 80 characters at most.'; end if;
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
  perform public.sponsor_goal_award(p_challenge);
  -- New codes for anyone waiting on a goal prize too.
  perform public.sponsor_prize_fill(x) from unnest(v_keep) x;
  return public.admin_sponsor_prizes(p_challenge);
end;
$$;
revoke execute on function public.admin_save_sponsor_prizes(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_sponsor_prizes(uuid, jsonb) to authenticated;

-- 0391's overview, plus: 'short' counts goal prizes' winners waiting for a
-- code, 'waiting' those who haven't ticked 18+, and for the whole list
-- 'taxPeople', anyone whose prizes this calendar year (Eastern) are worth
-- $2,000 or more, which needs a tax form.
create or replace function public.admin_sponsor_prizes_overview(p_sponsor uuid default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v jsonb;
  v_tax jsonb;
  v_year int := extract(year from now() at time zone 'America/New_York')::int;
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
      (select count(*) from public.sponsor_prizes p where p.challenge_id = g.id and p.goal is not null) as goals,
      (select string_agg(p.title, ' · ' order by (p.goal is null), p.goal, p.everyone, p.place_from, p.sort) from public.sponsor_prizes p where p.challenge_id = g.id) as titles,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id) as won,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id and w.seen_at is not null) as seen,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id and w.copied_at is not null) as copied,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id and w.visited_at is not null) as visited,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = g.id
         and not exists (select 1 from public.prize_ok o where o.user_id = w.user_id)) as waiting,
      (select count(*) from public.sponsor_prize_codes k join public.sponsor_prizes p on p.id = k.prize_id where p.challenge_id = g.id and k.user_id is null and k.given_at is null) as codes_left,
      (select count(*) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id
         where p.challenge_id = g.id and w.code is null and p.shared_code is null
           and exists (select 1 from public.prize_ok o where o.user_id = w.user_id)
           and (p.goal is not null or g.places_paid_at is not null))
      + case when g.places_paid_at is not null then 0 else
        (select coalesce(sum(greatest(0, (p.place_to - p.place_from + 1)
           - (select count(*) from public.sponsor_prize_codes k where k.prize_id = p.id and k.user_id is null))), 0)
         from public.sponsor_prizes p where p.challenge_id = g.id and not p.everyone and p.goal is null and p.shared_code is null)
      end as short
    from g
  )
  select jsonb_build_object(
    'globals', coalesce(jsonb_agg(jsonb_build_object(
      'id', per.id, 'name', per.name, 'sponsor', per.sponsor_name, 'sponsorId', per.sponsor_id,
      'startsAt', per.starts_at, 'endsAt', per.ends_at, 'given', per.places_paid_at is not null,
      'prizes', per.prizes, 'goals', per.goals, 'titles', per.titles, 'won', per.won, 'seen', per.seen, 'copied', per.copied,
      'visited', per.visited, 'waiting', per.waiting, 'codesLeft', per.codes_left, 'short', per.short) order by per.ends_at desc), '[]'::jsonb),
    'won', coalesce(sum(per.won), 0), 'seen', coalesce(sum(per.seen), 0),
    'copied', coalesce(sum(per.copied), 0), 'visited', coalesce(sum(per.visited), 0))
  into v from per;

  select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'userId', t.user_id, 'cents', t.cents) order by t.cents desc), '[]'::jsonb)
  into v_tax
  from (
    select w.user_id, coalesce(nullif(pf.username, ''), nullif(pf.name, ''), 'Someone') as name, sum(p.value_cents)::bigint as cents
    from public.sponsor_prize_awards w
    join public.sponsor_prizes p on p.id = w.prize_id
    left join public.profiles pf on pf.id = w.user_id
    where p.value_cents is not null
      and extract(year from w.awarded_at at time zone 'America/New_York')::int = v_year
    group by w.user_id, pf.username, pf.name
    having sum(p.value_cents) >= 200000
  ) t;
  return v || jsonb_build_object('taxPeople', v_tax, 'taxYear', v_year);
end;
$$;
revoke execute on function public.admin_sponsor_prizes_overview(uuid) from public, anon;
grant execute on function public.admin_sponsor_prizes_overview(uuid) to authenticated;
