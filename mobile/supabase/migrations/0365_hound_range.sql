-- Hound: Hound Range, a target driving range (Steve, Dec 2026: "let's
-- workshop a Top-Golf style Global Challenge, especially since I may want to
-- get sponsorships for this"; "build the shared sponsor system with Fetch
-- Trail first. Hound Range should be open to friends as well",
-- "friends/community/etc"; mock-ups Range1-5 on
-- claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). 0364 adds the kind, 'range'.
-- Global first, and anyone's game like Ramp Roll (0345) and Pinball (0353).
--
--   the range    seven ringed targets down the range (range_targets: 25 to
--                200 yards, staggered left and right, bigger the farther
--                out, each worth more), seen from behind your hound in its
--                bay. Three clubs: Wedge 25-75, Iron 75-160, Driver 150-210.
--   a ball       range_hit(club, aim, yards, timing): you drag the line to
--                where you want it (the direction and the carry, inside
--                the club's yards), then stop the swing meter; timing is
--                -100..100, 0 dead centre, within 12 is the green. The
--                server flies it (range_fly): off the green it comes up
--                short and hooks (early) or pushes (late); every ball has a
--                little wobble (range_noise: hashtext of the challenge, you,
--                the day and the ball, so a retry can't re-roll), more at
--                the top of a club's yards; the day's wind (range_wind, the
--                same for everyone) carries it; then it rolls a little. It
--                scores where it stops: the bull (the inner third) x3, the
--                middle x2, the outer x1.
--   the game     rotates daily, the same for everyone
--                (range_games.rotation, day by day):
--                  points  Target Points: any target, its worth x the ring.
--                  around  Around the Range: 25, 50 ... 200 in order; only
--                          the one you're on scores; +50 a lap.
--                  lit     Closest to the Lit Target: one target lit a day;
--                          40 less 2 a yard off its centre, +20 in its bull.
--                  long    Long Bomb: a ball in any target scores its yards
--                          / 4, twice that in a bull.
--   the bucket   Every new game runs on Move points (CLAUDE.md): 6 free
--                balls a day, +2 per 1,500 Move points, up to 18
--                (range_config, Admin's numbers). Today's bucket is every
--                ball you hit today, so it grows as you move. The day's score
--                is the bucket's; the board adds the days.
--   perks        1,500 strength Move points today: Power (+10 yards on every
--                club's top end, so the far targets are easier). 1,500 cardio:
--                Steady (the wobble across the aim is 40% smaller).
--   golden ball  one ball a day (2nd to 5th, yours) scores x3 wherever it
--                lands; in the sponsor's colour while one is live.
--   sponsors     the shared system (0363), surface 'range': "Presented by",
--                a named target (sponsor_campaigns.range_target) that scores
--                x2, the golden ball in their colour, the bay screen between
--                balls, the back-wall boards, "Prizes from" with a note, and a
--                finish message with their link. Counts only; target hits and
--                golden balls come from range_balls.
--   bays         up to 4 friends (each a friend of the bay's maker) ranked
--                together on the Bays board, their totals added.
--   Paw Coins    a Global's balls pay points / 10 into the Prize Counter's
--                wallet (0243), like Ramp Roll's; no other Range game does.
--   prizes       a Global: 1st 500, 2nd 300, 3rd 200, 4th-10th 100, through
--                pay_global_places. A friends' or community game: places
--                and its push from range_pay at the end, and the Hound Score
--                35 / 25 / 15, 5 for hitting.
--
-- Run this once, after 0364, in the SQL Editor. Then redeploy
-- send-golf-notification (its 'range' push).

-- ── Tables ──

create table if not exists public.range_config (
  id boolean primary key default true check (id),
  free_balls integer not null default 6 check (free_balls between 1 and 30),
  per_pts integer not null default 1500 check (per_pts between 100 and 50000),
  balls_per integer not null default 2 check (balls_per between 1 and 10),
  max_balls integer not null default 18 check (max_balls between 1 and 60),
  power_need integer not null default 1500 check (power_need between 0 and 50000),
  steady_need integer not null default 1500 check (steady_need between 0 and 50000),
  power_yd integer not null default 10 check (power_yd between 0 and 40),
  golden_mult integer not null default 3 check (golden_mult between 1 and 10),
  sponsor_mult integer not null default 2 check (sponsor_mult between 1 and 10),
  paw_rate integer not null default 10 check (paw_rate between 1 and 1000),
  updated_at timestamptz not null default now()
);
insert into public.range_config (id) values (true) on conflict do nothing;

create table if not exists public.range_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  rotation text[] not null default array['points', 'around', 'lit', 'long'],
  prizes jsonb not null default '{"places":[500,300,200],"top10":100}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check (array_length(rotation, 1) between 1 and 7 and rotation <@ array['points', 'around', 'lit', 'long'])
);

create table if not exists public.range_bays (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists range_bays_challenge on public.range_bays (challenge_id);

create table if not exists public.range_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  bay_id uuid references public.range_bays (id) on delete set null,
  total integer not null default 0,
  balls integer not null default 0,
  bulls integer not null default 0,
  best_day integer not null default 0,
  best_day_at timestamptz,
  coins integer not null default 0,
  last_score_at timestamptz,
  place integer,
  place_bones integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists range_players_rank on public.range_players (challenge_id, total desc);
create index if not exists range_players_bay on public.range_players (bay_id);

create table if not exists public.range_balls (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  ball_no integer not null check (ball_no between 1 and 60),
  game text not null check (game in ('points', 'around', 'lit', 'long')),
  club text not null check (club in ('wedge', 'iron', 'driver')),
  aim_deg numeric not null,
  aim_yd integer not null,
  timing integer not null check (timing between -100 and 100),
  power boolean not null default false,
  steady boolean not null default false,
  golden boolean not null default false,
  sponsor_id uuid references public.sponsor_campaigns (id) on delete set null,
  sponsor_hit boolean not null default false,
  target integer,
  ring text check (ring in ('bull', 'mid', 'outer')),
  points integer not null,
  coins integer not null default 0,
  result jsonb not null,
  hit_at timestamptz not null default now(),
  unique (challenge_id, user_id, day, ball_no)
);
create index if not exists range_balls_at on public.range_balls (hit_at desc);
create index if not exists range_balls_sponsor on public.range_balls (sponsor_id) where sponsor_id is not null;

alter table public.range_config enable row level security;
alter table public.range_games enable row level security;
alter table public.range_bays enable row level security;
alter table public.range_players enable row level security;
alter table public.range_balls enable row level security;
revoke all on public.range_config, public.range_games, public.range_bays, public.range_players, public.range_balls from anon;
revoke insert, update, delete on public.range_config, public.range_games, public.range_bays, public.range_players, public.range_balls from authenticated;
drop policy if exists "Players see their own range" on public.range_players;
create policy "Players see their own range" on public.range_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own range balls" on public.range_balls;
create policy "Players see their own range balls" on public.range_balls for select to authenticated using (user_id = auth.uid());


-- ── Sponsors on the range (0363's campaigns) ──
--
-- Hound Range's placements: chip ("Presented by"), target (a named target
-- scoring x2), golden (the golden ball in their colour), bay_screen
-- (between balls, never mid-swing), wall (the back-wall boards), prizes
-- ("Prizes from" and the prize note) and finish (their message and link
-- after your last ball).

alter table public.sponsor_campaigns add column if not exists range_target integer
  check (range_target is null or range_target in (25, 50, 75, 100, 125, 150, 200));
alter table public.sponsor_campaigns add column if not exists prize_note text
  check (prize_note is null or char_length(prize_note) between 1 and 80);

do $$
declare
  r record;
begin
  for r in
    select con.conname, rel.relname from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    where rel.relname in ('sponsor_campaigns', 'sponsor_stats') and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%placement%'
  loop
    execute format('alter table public.%I drop constraint %I', r.relname, r.conname);
  end loop;
end;
$$;
alter table public.sponsor_campaigns add constraint sponsor_campaigns_placements_check check (placements <@ array[
  'chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run',
  'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish']);
alter table public.sponsor_stats add constraint sponsor_stats_placement_check check (placement in (
  'chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run',
  'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish'));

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
                        where r.campaign_id = c.id and r.user_id = me and r.day = d and r.kind = 'treats'),
    -- 0365: Hound Range's named target and prize note.
    'target', case when 'target' = any (c.placements) then coalesce(c.range_target, 200) end,
    'prizeNote', c.prize_note);
end;
$$;
revoke execute on function public.sponsor_live(text) from public, anon;
grant execute on function public.sponsor_live(text) to authenticated;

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
    continue when coalesce(e ->> 'placement', '') not in ('chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run',
                                                           'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish');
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
                                          starts_at, ends_at, placements, visit_continues_day, look_treats, created_by,
                                          range_target, prize_note)
    values (coalesce(p ->> 'surface', 'fetch_trail'), p ->> 'name', nullif(p ->> 'logo', ''), coalesce(nullif(p ->> 'color', ''), '#1f9e8f'),
            p ->> 'link', coalesce(nullif(p ->> 'label', ''), 'See the offer'), nullif(p ->> 'message', ''), nullif(upper(p ->> 'sign'), ''),
            (p ->> 'startsAt')::timestamptz, (p ->> 'endsAt')::timestamptz,
            coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'placements') x), array[]::text[]),
            coalesce((p ->> 'continuesDay')::int, 1), coalesce((p ->> 'lookTreats')::int, 25), auth.uid(),
            nullif(p ->> 'target', '')::int, nullif(p ->> 'prizeNote', ''))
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

-- Every campaign with its report, now with Hound Range's target hits and
-- golden balls (from range_balls).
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


-- ── The range ──

-- The targets: yards down the range, yards left (-) or right (+) of the
-- middle, the outer ring's radius in yards, and what a hit is worth.
create or replace function public.range_targets()
returns jsonb
language sql
immutable
as $$
  select '[{"yd":25,"x":-6,"r":4.5,"base":5},{"yd":50,"x":9,"r":5.5,"base":8},{"yd":75,"x":-12,"r":6.5,"base":10},
           {"yd":100,"x":6,"r":7.5,"base":12},{"yd":125,"x":-9,"r":8.5,"base":13},{"yd":150,"x":13,"r":9.5,"base":15},
           {"yd":200,"x":0,"r":12,"base":20}]'::jsonb;
$$;
grant execute on function public.range_targets() to authenticated;
revoke execute on function public.range_targets() from public, anon;

-- A club's yards: [min, max] (max + Power's yards with Power), how far it
-- rolls (a share of the carry) and how high it flies (feet, for the replay).
create or replace function public.range_club(p_club text, p_power boolean, p_power_yd int)
returns table (lo int, hi int, roll numeric, apex int)
language sql
immutable
as $$
  select z.lo, z.hi + case when p_power then p_power_yd else 0 end, z.roll, z.apex
  from (values ('wedge', 25, 75, 0.03, 70), ('iron', 75, 160, 0.06, 85), ('driver', 150, 210, 0.10, 110))
    as z (club, lo, hi, roll, apex)
  where z.club = p_club;
$$;
revoke execute on function public.range_club(text, boolean, int) from public, anon, authenticated;

create or replace function public.range_noise(p_challenge uuid, p_user uuid, p_day date, p_ball int, p_which int)
returns numeric
language sql
immutable
as $$
  select round(hashtext(p_challenge::text || ':' || p_user::text || ':' || p_day::text || ':' || p_ball::text
                        || ':range' || p_which::text)::numeric / 2147483648, 6);
$$;
revoke execute on function public.range_noise(uuid, uuid, date, int, int) from public, anon, authenticated;

-- The day's wind, the same for everyone in a challenge: x across (mph, +
-- blows right), y down the range (mph, + helps).
create or replace function public.range_wind(p_challenge uuid, p_day date)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'x', (abs(hashtext(p_challenge::text || ':' || p_day::text || ':windx')) % 17) - 8,
    'y', (abs(hashtext(p_challenge::text || ':' || p_day::text || ':windy')) % 13) - 6);
$$;
revoke execute on function public.range_wind(uuid, date) from public, anon, authenticated;

-- The day's lit target (Closest to the Lit Target): 75 yards or farther.
create or replace function public.range_lit(p_challenge uuid, p_day date)
returns integer
language sql
immutable
as $$
  select (array[75, 100, 125, 150, 200])[1 + abs(hashtext(p_challenge::text || ':' || p_day::text || ':lit')) % 5];
$$;
revoke execute on function public.range_lit(uuid, date) from public, anon, authenticated;

-- Your golden ball today: the 2nd to the 5th.
create or replace function public.range_golden_no(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
immutable
as $$
  select 2 + abs(hashtext(p_challenge::text || ':' || p_user::text || ':' || p_day::text || ':gold')) % 4;
$$;
revoke execute on function public.range_golden_no(uuid, uuid, date) from public, anon, authenticated;

-- The game on a day of the challenge (day 1 is the first).
create or replace function public.range_game_of(p_rotation text[], p_day_no int)
returns text
language sql
immutable
as $$
  select p_rotation[1 + ((greatest(p_day_no, 1) - 1) % array_length(p_rotation, 1))];
$$;
revoke execute on function public.range_game_of(text[], int) from public, anon, authenticated;

-- A ball's flight. aim: degrees off straight (+ right, -25..25); yards:
-- the carry you aimed for; timing: -100..100 (0 dead centre, within 12 the
-- green). The yards are where you want it to stop. Returns where it lands
-- (carry, side) and stops (d, x), in yards.
create or replace function public.range_fly(p_club text, p_aim numeric, p_yards int, p_timing int,
                                            p_n1 float8, p_n2 float8, p_n3 float8,
                                            p_power boolean, p_steady boolean, p_power_yd int, p_wind jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  cl record;
  aim float8 := greatest(-25, least(25, coalesce(p_aim, 0)));
  yd float8;
  t float8 := greatest(-100, least(100, coalesce(p_timing, 0)));
  e float8;
  stretch float8;
  carry float8;
  side float8;
  roll float8;
  d float8;
  x float8;
  wx float8 := coalesce((p_wind ->> 'x')::float8, 0);
  wy float8 := coalesce((p_wind ->> 'y')::float8, 0);
begin
  select * into cl from public.range_club(p_club, p_power, p_power_yd);
  -- The yards you aim for are where it stops; it carries a little short
  -- of that and rolls the rest.
  yd := greatest(cl.lo, least(cl.hi, coalesce(p_yards, cl.lo)));
  e := greatest(0, abs(t) - 12) / 88.0;
  stretch := greatest(0, (yd - (cl.hi - 20)) / 20.0);
  carry := yd / (1 + cl.roll) * (1 - 0.30 * e) + p_n2 * (yd * 0.035 * (1 + stretch) + 1.5) + wy * 0.4 * yd / 100;
  carry := greatest(5, carry);
  side := carry * tan(radians(aim))
        + sign(t) * e * yd * 0.22
        + p_n1 * (yd * 0.03 * (1 + stretch) + 1.2) * case when p_steady then 0.6 else 1 end
        + wx * 0.5 * yd / 100;
  roll := carry * cl.roll * (1 + 0.3 * p_n3);
  d := carry + roll;
  x := side + roll * side / carry;
  return jsonb_build_object('club', p_club, 'aim', round(aim::numeric, 2), 'yards', yd,
    'carry', round(carry::numeric, 1), 'side', round(side::numeric, 1),
    'd', round(d::numeric, 1), 'x', round(x::numeric, 1), 'apex', cl.apex,
    'green', abs(t) <= 12);
end;
$$;
revoke execute on function public.range_fly(text, numeric, int, int, float8, float8, float8, boolean, boolean, int, jsonb) from public, anon, authenticated;

-- Which target a spot is in, and its ring; with the yards to every target's
-- centre for the lit target.
create or replace function public.range_where(p_d numeric, p_x numeric)
returns table (target int, ring text, off numeric, base int)
language sql
immutable
as $$
  select (t ->> 'yd')::int,
         case when o <= (t ->> 'r')::numeric / 3 then 'bull' when o <= (t ->> 'r')::numeric * 2 / 3 then 'mid' else 'outer' end,
         round(o, 1), (t ->> 'base')::int
  from (select t, sqrt((p_d - (t ->> 'yd')::numeric) ^ 2 + (p_x - (t ->> 'x')::numeric) ^ 2) as o
        from jsonb_array_elements(public.range_targets()) t) z
  where o <= (t ->> 'r')::numeric
  order by o / (t ->> 'r')::numeric
  limit 1;
$$;
revoke execute on function public.range_where(numeric, numeric) from public, anon, authenticated;

create or replace function public.range_off(p_d numeric, p_x numeric, p_yd int)
returns numeric
language sql
immutable
as $$
  select round(sqrt((p_d - (t ->> 'yd')::numeric) ^ 2 + (p_x - (t ->> 'x')::numeric) ^ 2), 1)
  from jsonb_array_elements(public.range_targets()) t where (t ->> 'yd')::int = p_yd;
$$;
revoke execute on function public.range_off(numeric, numeric, int) from public, anon, authenticated;

-- The next target in Around the Range: hits so far today, 25 to 200 and
-- round again.
create or replace function public.range_around_next(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select (array[25, 50, 75, 100, 125, 150, 200])[1 + (count(*) % 7)::int]
  from public.range_balls b
  where b.challenge_id = p_challenge and b.user_id = p_user and b.day = p_day and b.game = 'around'
    and (b.result ->> 'on_next')::boolean;
$$;
revoke execute on function public.range_around_next(uuid, uuid, date) from public, anon, authenticated;


-- ── A person's day ──

create or replace function public.range_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, balls int, next_at int, strength_pts int, cardio_pts int, power boolean, steady boolean)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.range_config;
begin
  select * into cfg from public.range_config where id;
  points := public.game_steps(p_challenge, p_user, p_day);
  balls := least(cfg.max_balls, cfg.free_balls + cfg.balls_per * (points / cfg.per_pts));
  next_at := case when balls < cfg.max_balls then (points / cfg.per_pts + 1) * cfg.per_pts end;
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  power := strength_pts >= cfg.power_need;
  steady := cardio_pts >= cfg.steady_need;
  return next;
end;
$$;
revoke execute on function public.range_allow(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.range_day_score(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(b.points), 0)::int from public.range_balls b
  where b.challenge_id = p_challenge and b.user_id = p_user and b.day = p_day;
$$;
revoke execute on function public.range_day_score(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.range_refresh(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  old_total int;
  new_total int;
  v_best int;
begin
  select p.total into old_total from public.range_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  select coalesce(sum(b.points), 0) into new_total from public.range_balls b where b.challenge_id = p_challenge and b.user_id = p_user;
  select coalesce(max(s), 0) into v_best from (
    select sum(b.points) as s from public.range_balls b
    where b.challenge_id = p_challenge and b.user_id = p_user group by b.day) z;
  update public.range_players p set
      total = new_total,
      balls = (select count(*) from public.range_balls b where b.challenge_id = p_challenge and b.user_id = p_user),
      bulls = (select count(*) from public.range_balls b where b.challenge_id = p_challenge and b.user_id = p_user and b.ring = 'bull'),
      coins = (select coalesce(sum(b.coins), 0) from public.range_balls b where b.challenge_id = p_challenge and b.user_id = p_user),
      best_day_at = case when v_best > p.best_day then now() else p.best_day_at end,
      best_day = v_best,
      last_score_at = case when new_total > coalesce(old_total, 0) then now() else p.last_score_at end
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.range_refresh(uuid, uuid) from public, anon, authenticated;

create or replace function public.range_positions(p_challenge uuid)
returns table (user_id uuid, pos integer, idx integer, tied boolean, total integer, best_day integer)
language sql
stable
security definer set search_path = public
as $$
  select z.user_id, z.pos, z.idx, count(*) over (partition by z.pos) > 1, z.total, z.best_day
  from (
    select p.user_id,
      (rank() over (order by p.total desc, p.best_day desc))::int as pos,
      (row_number() over (order by p.total desc, p.best_day desc, p.last_score_at asc nulls last, p.user_id))::int as idx,
      p.total, p.best_day
    from public.range_players p
    where p.challenge_id = p_challenge and p.balls > 0
  ) z;
$$;
revoke execute on function public.range_positions(uuid) from public, anon, authenticated;

create or replace function public.range_reason(p_challenge uuid, p_user uuid)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  today date;
  first_day date;
begin
  select * into c from public.challenges where id = p_challenge;
  if not exists (select 1 from public.range_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join Hound Range to play.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'Hound Range hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'Hound Range is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.range_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.range_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('range', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.range_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Setting it up ──

-- Right after publishing a Global, an admin sets the prizes and the games
-- (the rotation, day by day). Move points on, as every new game.
create or replace function public.range_setup_global(p_challenge uuid, p_prizes jsonb default null, p_rotation text[] default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pz jsonb := coalesce(p_prizes, '{"places":[500,300,200],"top10":100}'::jsonb);
  v jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can set up Hound Range.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'range' or not c.is_global then
    raise exception 'That isn''t a Hound Range game.';
  end if;
  if exists (select 1 from public.range_games g where g.challenge_id = p_challenge) then
    raise exception 'This Hound Range is already set up.';
  end if;
  if jsonb_typeof(pz -> 'places') is distinct from 'array' or jsonb_array_length(pz -> 'places') <> 3 then
    raise exception 'Prizes need Bones for 1st, 2nd and 3rd.';
  end if;
  for v in select x from jsonb_array_elements(pz -> 'places') x union all select pz -> 'top10' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 5000 then
      raise exception 'Each prize is 0 to 5,000 Bones.';
    end if;
  end loop;
  if p_rotation is not null and (coalesce(array_length(p_rotation, 1), 0) not between 1 and 7
                                 or not p_rotation <@ array['points', 'around', 'lit', 'long']) then
    raise exception 'Pick the games: Target Points, Around the Range, Closest to the Lit Target or Long Bomb.';
  end if;
  insert into public.range_games (challenge_id, prizes, rotation)
    values (p_challenge, pz, coalesce(p_rotation, array['points', 'around', 'lit', 'long']));
  update public.challenges set counts = 'move' where id = p_challenge;
end;
$$;
revoke execute on function public.range_setup_global(uuid, jsonb, text[]) from public, anon;
grant execute on function public.range_setup_global(uuid, jsonb, text[]) to authenticated;

-- A friends' or community game is set up as it's made: no Bones prizes,
-- Move points on, every game in turn.
create or replace function public.range_on_create()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.kind::text = 'range' and not new.is_global then
    insert into public.range_games (challenge_id, prizes)
      values (new.id, '{"places":[0,0,0],"top10":0}'::jsonb)
      on conflict do nothing;
    update public.challenges set counts = 'move' where id = new.id and counts is distinct from 'move';
  end if;
  return null;
end;
$$;
revoke execute on function public.range_on_create() from public, anon, authenticated;

drop trigger if exists range_on_create on public.challenges;
create trigger range_on_create
  after insert on public.challenges
  for each row execute procedure public.range_on_create();

-- The creator's pick in Create: which games, in order. It can change until
-- someone else has hit a ball.
create or replace function public.range_setup(p_challenge uuid, p_rotation text[])
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or c.kind::text <> 'range' or c.is_global or c.created_by is distinct from me then
    raise exception 'Only the person who made this game can set it up.';
  end if;
  if coalesce(array_length(p_rotation, 1), 0) not between 1 and 7 or not p_rotation <@ array['points', 'around', 'lit', 'long'] then
    raise exception 'Pick the games: Target Points, Around the Range, Closest to the Lit Target or Long Bomb.';
  end if;
  if exists (select 1 from public.range_balls b where b.challenge_id = p_challenge and b.user_id <> me) then
    raise exception 'Someone has hit already, so it stays as it is.';
  end if;
  update public.range_games set rotation = p_rotation where challenge_id = p_challenge;
end;
$$;
revoke execute on function public.range_setup(uuid, text[]) from public, anon;
grant execute on function public.range_setup(uuid, text[]) to authenticated;

create or replace function public.range_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'range')
     and not exists (select 1 from public.range_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This Hound Range isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.range_before_join() from public, anon, authenticated;

drop trigger if exists range_before_join on public.challenge_participants;
create trigger range_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.range_before_join();

create or replace function public.range_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'range' then
    insert into public.range_players (challenge_id, user_id, joined_day)
      values (new.challenge_id, new.user_id, greatest(public.soccer_first_day(c), public.soccer_today(new.user_id)))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.range_after_join() from public, anon, authenticated;

drop trigger if exists range_after_join on public.challenge_participants;
create trigger range_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.range_after_join();


-- ── Bays ──

-- Your bay, with its members.
create or replace function public.range_bay_json(p_bay uuid, p_me uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('id', b.id, 'name', b.name, 'mine', b.created_by = p_me,
    'score', (select coalesce(sum(p.total), 0) from public.range_players p where p.bay_id = b.id),
    'members', (select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', public.golf_name(p.user_id),
                    'total', p.total, 'is_me', p.user_id = p_me) order by p.total desc, p.user_id), '[]'::jsonb)
                from public.range_players p where p.bay_id = b.id))
  from public.range_bays b where b.id = p_bay;
$$;
revoke execute on function public.range_bay_json(uuid, uuid) from public, anon, authenticated;

create or replace function public.range_bay_leave_core(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_bay uuid;
begin
  select p.bay_id into v_bay from public.range_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  if v_bay is null then
    return;
  end if;
  update public.range_players set bay_id = null where challenge_id = p_challenge and user_id = p_user;
  if not exists (select 1 from public.range_players p where p.bay_id = v_bay) then
    delete from public.range_bays where id = v_bay;
  end if;
end;
$$;
revoke execute on function public.range_bay_leave_core(uuid, uuid) from public, anon, authenticated;

create or replace function public.range_bay_create(p_challenge uuid, p_name text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  nm text := btrim(coalesce(p_name, ''));
  v_id uuid;
  problem text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if not exists (select 1 from public.range_players p where p.challenge_id = p_challenge and p.user_id = me) then
    raise exception 'Join Hound Range to open a bay.';
  end if;
  if char_length(nm) < 1 or char_length(nm) > 24 then
    raise exception 'Give your bay a name of up to 24 characters.';
  end if;
  problem := public.community_words_problem(nm);
  if problem is not null then
    raise exception '%', problem;
  end if;
  perform public.range_bay_leave_core(p_challenge, me);
  insert into public.range_bays (challenge_id, name, created_by) values (p_challenge, nm, me) returning id into v_id;
  update public.range_players set bay_id = v_id where challenge_id = p_challenge and user_id = me;
  return public.range_bay_json(v_id, me);
end;
$$;
revoke execute on function public.range_bay_create(uuid, text) from public, anon;
grant execute on function public.range_bay_create(uuid, text) to authenticated;

-- A friend's bay with room: up to 4.
create or replace function public.range_bay_join(p_bay uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  b public.range_bays%rowtype;
begin
  select * into b from public.range_bays where id = p_bay for update;
  if b.id is null then
    raise exception 'That bay has closed.';
  end if;
  if not exists (select 1 from public.range_players p where p.challenge_id = b.challenge_id and p.user_id = me) then
    raise exception 'Join Hound Range first.';
  end if;
  if b.created_by <> me and not public.golf_are_friends(b.created_by, me) then
    raise exception 'A bay is for friends of the person who opened it.';
  end if;
  if exists (select 1 from public.range_players p where p.challenge_id = b.challenge_id and p.user_id = me and p.bay_id = b.id) then
    return public.range_bay_json(b.id, me);
  end if;
  if (select count(*) from public.range_players p where p.bay_id = b.id) >= 4 then
    raise exception 'That bay is full: 4 at most.';
  end if;
  perform public.range_bay_leave_core(b.challenge_id, me);
  update public.range_players set bay_id = b.id where challenge_id = b.challenge_id and user_id = me;
  return public.range_bay_json(b.id, me);
end;
$$;
revoke execute on function public.range_bay_join(uuid) from public, anon;
grant execute on function public.range_bay_join(uuid) to authenticated;

create or replace function public.range_bay_leave(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  perform public.range_bay_leave_core(p_challenge, auth.uid());
end;
$$;
revoke execute on function public.range_bay_leave(uuid) from public, anon;
grant execute on function public.range_bay_leave(uuid) to authenticated;


-- ── The state of play for the caller ──

create or replace function public.range_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.range_games%rowtype;
  p public.range_players%rowtype;
  cfg public.range_config;
  a record;
  sp public.sponsor_campaigns;
  today date;
  raw_day int;
  day_no int;
  started boolean;
  over boolean;
  v_rank int;
  v_used int;
  v_game text;
  v_golden int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'range' then
    raise exception 'That isn''t a Hound Range game.';
  end if;
  select * into g from public.range_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Hound Range isn''t set up yet.';
  end if;
  if not c.is_global and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join the challenge to see it.';
  end if;
  select * into cfg from public.range_config where id;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  select * into p from public.range_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  day_no := greatest(1, least(c.duration_days, raw_day));
  started := now() >= c.starts_at and raw_day >= 1;
  over := c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days;
  select * into a from public.range_allow(p_challenge, me, today);
  select count(*) into v_used from public.range_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today;
  select x.pos into v_rank from public.range_positions(p_challenge) x where x.user_id = me;
  v_game := public.range_game_of(g.rotation, day_no);
  v_golden := public.range_golden_no(p_challenge, me, today);
  sp := public.sponsor_live_campaign('range');

  return jsonb_build_object(
    'day', today,
    'day_no', day_no,
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', started,
    'over', over,
    'counts', c.counts,
    'is_global', c.is_global,
    'game', v_game,
    'tomorrow', case when day_no < c.duration_days then public.range_game_of(g.rotation, day_no + 1) end,
    'rotation', to_jsonb(g.rotation),
    'lit', public.range_lit(p_challenge, today),
    'around_next', public.range_around_next(p_challenge, me, today),
    'wind', public.range_wind(p_challenge, today),
    'targets', public.range_targets(),
    'clubs', (select jsonb_agg(jsonb_build_object('id', k, 'lo', z.lo, 'hi', z.hi, 'apex', z.apex) order by z.lo)
              from unnest(array['wedge', 'iron', 'driver']) k, lateral public.range_club(k, a.power, cfg.power_yd) z),
    'points', a.points,
    'bucket', jsonb_build_object('balls', a.balls, 'used', v_used, 'free', cfg.free_balls, 'per', cfg.per_pts,
                                 'balls_per', cfg.balls_per, 'max', cfg.max_balls, 'next_at', a.next_at),
    'perks', jsonb_build_object('power', a.power, 'steady', a.steady, 'power_yd', cfg.power_yd,
                                'strength_pts', a.strength_pts, 'cardio_pts', a.cardio_pts,
                                'power_need', cfg.power_need, 'steady_need', cfg.steady_need),
    'golden', jsonb_build_object('ball', v_golden, 'mult', cfg.golden_mult,
                                 'used', v_used >= v_golden, 'next', v_used + 1 = v_golden and v_golden <= a.balls),
    'sponsor_mult', cfg.sponsor_mult,
    'sponsor_target', case when sp.id is not null and 'target' = any (sp.placements) then coalesce(sp.range_target, 200) end,
    'balls', (select coalesce(jsonb_agg(jsonb_build_object('ball', b.ball_no, 'club', b.club, 'target', b.target, 'ring', b.ring,
                                                            'points', b.points, 'golden', b.golden, 'sponsor', b.sponsor_hit,
                                                            'd', b.result -> 'd', 'x', b.result -> 'x') order by b.ball_no), '[]'::jsonb)
              from public.range_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today),
    'today_score', public.range_day_score(p_challenge, me, today),
    'coins_today', (select coalesce(sum(b.coins), 0) from public.range_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today),
    'total', coalesce(p.total, 0),
    'best_day', coalesce(p.best_day, 0),
    'bulls', coalesce(p.bulls, 0),
    'rank', v_rank,
    'players', (select count(*) from public.range_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'bay', case when p.bay_id is not null then public.range_bay_json(p.bay_id, me) end,
    'friend_bays', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'by', public.golf_name(b.created_by),
                                                                  'members', (select count(*) from public.range_players q where q.bay_id = b.id))
                                              order by b.created_at), '[]'::jsonb)
                    from public.range_bays b
                    where b.challenge_id = p_challenge and b.id is distinct from p.bay_id
                      and public.golf_are_friends(b.created_by, me)
                      and (select count(*) from public.range_players q where q.bay_id = b.id) < 4),
    'reason', public.range_reason(p_challenge, me));
end;
$$;
revoke execute on function public.range_state(uuid, int) from public, anon;
grant execute on function public.range_state(uuid, int) to authenticated;


-- ── A ball ──

create or replace function public.range_hit(p_challenge uuid, p_club text, p_aim numeric, p_yards int, p_timing int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.range_games%rowtype;
  cfg public.range_config;
  a record;
  w record;
  sp public.sponsor_campaigns;
  today date;
  day_no int;
  v_reason text;
  v_game text;
  v_used int;
  v_ball int;
  v_timing int := greatest(-100, least(100, coalesce(p_timing, 0)));
  v_word text;
  n1 numeric;
  n2 numeric;
  n3 numeric;
  f jsonb;
  fd numeric;
  fx numeric;
  v_lit int;
  v_next int;
  v_off numeric;
  v_on_next boolean := false;
  v_points int := 0;
  v_mult int;
  v_golden boolean;
  v_sponsor_target int;
  v_sponsor_hit boolean := false;
  v_coins int := 0;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.range_games where challenge_id = p_challenge;
  if c.id is null or c.kind::text <> 'range' or g.challenge_id is null then
    raise exception 'That isn''t a Hound Range game.';
  end if;
  if p_club is null or p_club not in ('wedge', 'iron', 'driver') then
    raise exception 'Pick the Wedge, the Iron or the Driver.';
  end if;

  perform 1 from public.range_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.range_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;

  select * into cfg from public.range_config where id;
  today := public.soccer_today(me);
  day_no := today - public.soccer_first_day(c) + 1;
  select * into a from public.range_allow(p_challenge, me, today);
  select count(*) into v_used from public.range_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today;
  if v_used >= a.balls then
    if a.next_at is null then
      raise exception 'That''s today''s bucket. Back tomorrow.';
    end if;
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    raise exception 'That''s your bucket for now: % more balls at %.', cfg.balls_per, to_char(a.next_at, 'FM999,999') || v_word;
  end if;
  v_ball := v_used + 1;
  v_game := public.range_game_of(g.rotation, day_no);

  n1 := public.range_noise(p_challenge, me, today, v_ball, 1);
  n2 := public.range_noise(p_challenge, me, today, v_ball, 2);
  n3 := public.range_noise(p_challenge, me, today, v_ball, 3);
  f := public.range_fly(p_club, p_aim, p_yards, v_timing, n1, n2, n3, a.power, a.steady, cfg.power_yd,
                        public.range_wind(p_challenge, today));
  fd := (f ->> 'd')::numeric;
  fx := (f ->> 'x')::numeric;
  select * into w from public.range_where(fd, fx);
  v_lit := public.range_lit(p_challenge, today);
  v_next := public.range_around_next(p_challenge, me, today);
  v_mult := case w.ring when 'bull' then 3 when 'mid' then 2 when 'outer' then 1 else 0 end;

  if v_game = 'points' then
    v_points := coalesce(w.base, 0) * v_mult;
  elsif v_game = 'around' then
    v_on_next := w.target = v_next;
    if v_on_next then
      v_points := w.base * v_mult + case when v_next = 200 then 50 else 0 end;
    end if;
  elsif v_game = 'lit' then
    v_off := public.range_off(fd, fx, v_lit);
    v_points := greatest(0, round(40 - 2 * v_off))::int + case when w.target = v_lit and w.ring = 'bull' then 20 else 0 end;
  else
    if w.target is not null then
      v_points := round(fd / 4)::int * case when w.ring = 'bull' then 2 else 1 end;
    end if;
  end if;

  -- The sponsor's target: x2 on a ball that scores off it.
  sp := public.sponsor_live_campaign('range');
  if sp.id is not null and 'target' = any (sp.placements) then
    v_sponsor_target := coalesce(sp.range_target, 200);
    if v_points > 0 and ((v_game = 'lit' and v_lit = v_sponsor_target) or (v_game <> 'lit' and w.target = v_sponsor_target)) then
      v_sponsor_hit := true;
      v_points := v_points * cfg.sponsor_mult;
    end if;
  end if;
  v_golden := v_ball = public.range_golden_no(p_challenge, me, today);
  if v_golden then
    v_points := v_points * cfg.golden_mult;
  end if;
  if c.is_global then
    v_coins := v_points / cfg.paw_rate;
  end if;

  f := f || jsonb_build_object('target', w.target, 'ring', w.ring, 'off', w.off, 'lit_off', v_off, 'on_next', v_on_next,
                               'next', v_next, 'lit', v_lit, 'game', v_game);
  insert into public.range_balls (challenge_id, user_id, day, ball_no, game, club, aim_deg, aim_yd, timing, power, steady,
                                  golden, sponsor_id, sponsor_hit, target, ring, points, coins, result)
    values (p_challenge, me, today, v_ball, v_game, p_club, (f ->> 'aim')::numeric, (f ->> 'yards')::int, v_timing, a.power, a.steady,
            v_golden, sp.id, v_sponsor_hit, w.target, w.ring, v_points, v_coins, f);
  -- Paw Coins with a Global only, into the Prize Counter's wallet (0243).
  if v_coins > 0 then
    insert into public.paw_wallet_log (user_id, challenge_id, amount) values (me, p_challenge, v_coins)
      on conflict (user_id, challenge_id) where challenge_id is not null
      do update set amount = public.paw_wallet_log.amount + excluded.amount, created_at = now();
    insert into public.paw_wallets (user_id, balance, earned) values (me, v_coins, v_coins)
      on conflict (user_id) do update set balance = public.paw_wallets.balance + excluded.balance,
                                          earned = public.paw_wallets.earned + excluded.earned, updated_at = now();
  end if;
  perform public.range_refresh(p_challenge, me);

  return jsonb_build_object('ball', v_ball, 'points', v_points, 'coins', v_coins, 'golden', v_golden,
    'sponsor', v_sponsor_hit, 'target', w.target, 'ring', w.ring, 'flight', f,
    'state', public.range_state(p_challenge, null));
end;
$$;
revoke execute on function public.range_hit(uuid, text, numeric, int, int) from public, anon;
grant execute on function public.range_hit(uuid, text, numeric, int, int) to authenticated;


-- ── The leaderboard ──

create or replace function public.range_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.range_games%rowtype;
  me_row public.range_players%rowtype;
  mine record;
  today date;
  v_status text;
  v_field int;
  v_played int;
  v_rows jsonb;
  v_bays jsonb;
  v_more int;
  v_me jsonb;
  v_podium jsonb;
  v_mine_paid jsonb;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.range_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'range' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'bays') then
    raise exception 'Pick Everyone, Friends or Bays.';
  end if;
  today := public.soccer_today(caller);
  v_status := case when c.score_settled_at is not null or now() >= c.ends_at or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.range_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.range_positions(p_challenge);

  select * into me_row from public.range_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.range_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object(
      'pos', mine.pos, 'tied', coalesce(mine.tied, false), 'total', me_row.total,
      'today', public.range_day_score(p_challenge, caller, today),
      'best_day', me_row.best_day, 'bulls', me_row.bulls, 'balls', me_row.balls);
  end if;

  if p_tab = 'bays' then
    select coalesce(jsonb_agg(z.j order by z.score desc, z.created_at), '[]'::jsonb) into v_bays
    from (
      select b.created_at, s.score,
        jsonb_build_object('id', b.id, 'name', b.name, 'score', s.score,
          'pos', rank() over (order by s.score desc),
          'mine', b.id = me_row.bay_id,
          'members', (select coalesce(jsonb_agg(public.golf_name(p.user_id) order by p.total desc), '[]'::jsonb)
                      from public.range_players p where p.bay_id = b.id)) as j
      from public.range_bays b
      cross join lateral (select coalesce(sum(p.total), 0)::int as score from public.range_players p where p.bay_id = b.id) s
      where b.challenge_id = p_challenge
    ) z;
  else
    with ord as (select * from public.range_positions(p_challenge)),
    base as (
      select p.user_id, p.total, p.best_day, p.bulls, p.balls, o.pos, o.idx, o.tied
      from public.range_players p
      left join ord o on o.user_id = p.user_id
      where p.challenge_id = p_challenge
        and case p_tab
          when 'top' then o.idx <= 25 or p.user_id = caller
          else p.user_id = caller or public.golf_are_friends(p.user_id, caller)
        end
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'pos', b.pos, 'tied', coalesce(b.tied, false), 'user_id', b.user_id, 'name', public.golf_name(b.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'frame_id', pr.equipped_frame_id, 'background_id', pr.equipped_background_id,
        'country', public.country_of(pr.time_zone, pr.region),
        'total', b.total, 'today', public.range_day_score(p_challenge, b.user_id, public.soccer_today(b.user_id)),
        'best_day', b.best_day, 'bulls', b.bulls, 'balls', b.balls,
        'is_me', b.user_id = caller,
        'is_friend', b.user_id <> caller and public.golf_are_friends(b.user_id, caller))
      order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
      into v_rows
    from base b join public.profiles pr on pr.id = b.user_id;

    if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
      select count(*) into v_more from public.range_positions(p_challenge) o
        where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
    end if;
  end if;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'total', x.total, 'bones', coalesce(p.place_bones, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.range_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.range_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3 and x.total > 0;
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place, 'place_bones', me_row.place_bones);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status, 'tab', p_tab,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null,
    'me', v_me, 'rows', coalesce(v_rows, '[]'::jsonb), 'bays', v_bays, 'more', v_more,
    'prizes', g.prizes, 'is_global', c.is_global,
    'bulls_total', (select coalesce(sum(p.bulls), 0) from public.range_players p where p.challenge_id = p_challenge),
    'podium', v_podium, 'my_bones', v_mine_paid);
end;
$$;
revoke execute on function public.range_board(uuid, text) from public, anon;
grant execute on function public.range_board(uuid, text) to authenticated;


-- ── Paying it ──

create or replace function public.range_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.range_games%rowtype;
  r record;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.range_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  update public.range_games set paid_at = now() where challenge_id = p_challenge;

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.range_positions(p_challenge) x where x.total > 0
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones
    from placed z
  )
  update public.range_players p set place = z.pos, place_bones = z.bones
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;

  for r in
    select p.* from public.range_players p where p.challenge_id = p_challenge and p.balls > 0
  loop
    if r.place_bones > 0 then
      update public.profiles x set bones_balance = x.bones_balance + r.place_bones, bones_earned_total = x.bones_earned_total + r.place_bones
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, r.place_bones);
    end if;
    perform public.range_notify(p_challenge, r.user_id, c.name,
      'Hound Range is over: ' || case when r.place is null then 'you scored ' || to_char(r.total, 'FM999,999')
                                       else '#' || r.place || ' with ' || to_char(r.total, 'FM999,999') end
      || case when r.place_bones > 0 then '. You won ' || r.place_bones || ' Bones.' else '.' end);
  end loop;
end;
$$;
revoke execute on function public.range_pay(uuid) from public, anon, authenticated;


-- ── Admin → Overview → Games → Hound Range ──

create or replace function public.admin_range_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.range_config;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into cfg from public.range_config where id;
  return (
    with wk as (
      select b.* from public.range_balls b
      where b.hit_at > now() - interval '7 days' and not public.is_test_account(b.user_id)
    ),
    days as (
      select wk.challenge_id, wk.user_id, wk.day, wk.game, count(*) as balls, sum(wk.points) as score
      from wk group by wk.challenge_id, wk.user_id, wk.day, wk.game
    )
    select jsonb_build_object(
      'games_live', (select count(*) from public.range_games g join public.challenges c on c.id = g.challenge_id
                     where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
      'games_all', (select count(*) from public.range_games),
      'globals_all', (select count(*) from public.range_games g join public.challenges c on c.id = g.challenge_id where c.is_global),
      'players', (select count(*) from public.range_players p where not public.is_test_account(p.user_id)),
      'played_ever', (select count(*) from public.range_players p where p.balls > 0 and not public.is_test_account(p.user_id)),
      'players_7d', (select count(distinct wk.user_id) from wk),
      'balls_7d', (select count(*) from wk),
      'days_7d', (select count(*) from days),
      'avg_balls_day', (select round(avg(days.balls), 1) from days),
      'move_balls_7d', (select coalesce(sum(greatest(0, days.balls - cfg.free_balls)), 0) from days),
      'by_game', (select coalesce(jsonb_object_agg(z.game, jsonb_build_object('days', z.n, 'avg', z.avg)), '{}'::jsonb)
                  from (select days.game, count(*) as n, round(avg(days.score), 1) as avg from days group by days.game) z),
      'clubs_7d', (select jsonb_build_object('wedge', count(*) filter (where wk.club = 'wedge'),
                                             'iron', count(*) filter (where wk.club = 'iron'),
                                             'driver', count(*) filter (where wk.club = 'driver')) from wk),
      'rings_7d', (select jsonb_build_object('bull', count(*) filter (where wk.ring = 'bull'), 'mid', count(*) filter (where wk.ring = 'mid'),
                                             'outer', count(*) filter (where wk.ring = 'outer'), 'miss', count(*) filter (where wk.ring is null)) from wk),
      'green_7d', (select count(*) from wk where abs(wk.timing) <= 12),
      'power_7d', (select count(*) from wk where wk.power),
      'steady_7d', (select count(*) from wk where wk.steady),
      'golden_7d', (select count(*) from wk where wk.golden),
      'sponsor_hits_7d', (select count(*) from wk where wk.sponsor_hit),
      'coins_7d', (select coalesce(sum(wk.coins), 0) from wk),
      'bays', (select count(*) from public.range_bays),
      'in_bays', (select count(*) from public.range_players p where p.bay_id is not null),
      'best_day_7d', (select jsonb_build_object('score', d.score, 'name', public.golf_name(d.user_id))
                      from (select wk.user_id, sum(wk.points) as score from wk group by wk.challenge_id, wk.user_id, wk.day
                            order by 2 desc limit 1) d),
      'prize_bones_all', (select coalesce(sum(p.place_bones), 0) from public.range_players p),
      'config', to_jsonb(cfg) - 'id')
  );
end;
$$;
revoke execute on function public.admin_range_overview() from public, anon;
grant execute on function public.admin_range_overview() to authenticated;

create or replace function public.admin_set_range_config(p_config jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.range_config set
    free_balls = coalesce((p_config ->> 'free_balls')::int, free_balls),
    per_pts = coalesce((p_config ->> 'per_pts')::int, per_pts),
    balls_per = coalesce((p_config ->> 'balls_per')::int, balls_per),
    max_balls = coalesce((p_config ->> 'max_balls')::int, max_balls),
    power_need = coalesce((p_config ->> 'power_need')::int, power_need),
    steady_need = coalesce((p_config ->> 'steady_need')::int, steady_need),
    power_yd = coalesce((p_config ->> 'power_yd')::int, power_yd),
    golden_mult = coalesce((p_config ->> 'golden_mult')::int, golden_mult),
    sponsor_mult = coalesce((p_config ->> 'sponsor_mult')::int, sponsor_mult),
    paw_rate = coalesce((p_config ->> 'paw_rate')::int, paw_rate),
    updated_at = now()
  where id;
  return (select to_jsonb(x) - 'id' from public.range_config x where x.id);
end;
$$;
revoke execute on function public.admin_set_range_config(jsonb) from public, anon;
grant execute on function public.admin_set_range_config(jsonb) to authenticated;


-- ── The shared definitions again, now with Hound Range ──
--
-- Move points count in it, Global and community publishing take it, the end
-- ranks it by its board, pay_global_places pays a Global's prizes, and a
-- new user's first Globals count a ball as playing.


CREATE OR REPLACE FUNCTION public.move_counts_kind_ok(c challenges)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball', 'range')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$function$;

CREATE OR REPLACE FUNCTION public.publish_global_challenge(p_name text, p_kind challenge_kind, p_duration_days integer, p_starts_at timestamp with time zone, p_join_closes_at timestamp with time zone, p_daily_goal_steps integer DEFAULT NULL::integer, p_distance_goal_unit text DEFAULT NULL::text, p_distance_goal_mi numeric DEFAULT NULL::numeric, p_distance_goal_steps integer DEFAULT NULL::integer, p_bingo_card_type text DEFAULT NULL::text, p_course_id text DEFAULT NULL::text, p_distance_source text DEFAULT NULL::text, p_bingo_size integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ends timestamptz;
  new_id uuid;
begin
  if p_bingo_size is not null and p_bingo_size not in (3, 4, 5) then
    raise exception 'A Bingo card is 3×3, 4×4 or 5×5.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can publish a global challenge.';
  end if;
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball', 'range') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye, Punt, Pass & Kick, Kennel Lanes, Ramp Roll, Putt-Putt or Breakaway.';
  end if;
  if p_duration_days is null or p_duration_days < 1 or p_duration_days > 365 then
    raise exception 'A global challenge runs between 1 and 365 days.';
  end if;
  if p_starts_at is null or p_starts_at < now() - interval '1 day' then
    raise exception 'Pick a start date from today on.';
  end if;
  ends := p_starts_at + make_interval(days => p_duration_days);
  if p_join_closes_at is null or p_join_closes_at <= now() or p_join_closes_at > ends then
    raise exception 'Joining has to close after now and no later than the challenge ends.';
  end if;
  if p_kind = 'packs' and (p_duration_days < 7 or p_duration_days > 30) then
    raise exception 'Pack Wars runs 7 to 30 days.';
  end if;
  if p_kind = 'doors' and (p_duration_days < 3 or p_duration_days > 60) then
    raise exception 'Daily Doors runs 3 to 60 days, a door a day.';
  end if;
  if p_kind::text = 'golf' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'A Global Golf runs 3 to 30 days.';
  end if;
  if p_kind::text = 'derby' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'The Home Run Derby runs 3 to 30 days.';
  end if;
  if p_kind::text = 'shootout' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'The Hound Shootout runs 3 to 30 days.';
  end if;
  if p_kind::text = 'football' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Punt, Pass & Kick runs 3 to 30 days.';
  end if;
  -- 0313: Kennel Lanes.
  if p_kind::text = 'bowling' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Kennel Lanes runs 3 to 30 days.';
  end if;
  -- 0314: Ramp Roll.
  if p_kind::text = 'ramproll' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Ramp Roll runs 3 to 30 days.';
  end if;
  -- 0331: Putt-Putt (18 holes, at most 3 a day unless it's set to Unlimited).
  if p_kind::text = 'puttputt' and (p_duration_days < 6 or p_duration_days > 30) then
    raise exception 'Putt-Putt runs 6 to 30 days.';
  end if;
  -- 0334: Breakaway.
  if p_kind::text = 'breakaway' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Breakaway runs 3 to 30 days.';
  end if;
  -- 0353: Hound Pinball.
  if p_kind::text = 'pinball' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Hound Pinball runs 3 to 30 days.';
  end if;
  -- 0365: Hound Range.
  if p_kind::text = 'range' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Hound Range runs 3 to 30 days.';
  end if;
  if p_kind::text = 'bullseye' and (p_duration_days < 3 or p_duration_days > 14) then
    raise exception 'Bullseye runs 3 to 14 days.';
  end if;
  if p_kind::text = 'longshot' and (p_duration_days < 3 or p_duration_days > 14) then
    raise exception 'Long Shot runs 3 to 14 days.';
  end if;
  if p_kind::text = 'slots' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Paw Slots runs 3 to 30 days.';
  end if;
  if p_kind::text = 'titlebout' and p_duration_days <> 7 then
    raise exception 'The Title Bout runs 7 days: 5 on the ladder, then the title fight.';
  end if;
  -- Joining closes after day 3 of the Title Bout at the latest.
  if p_kind::text = 'titlebout' and p_join_closes_at > p_starts_at + interval '3 days' then
    raise exception 'Joining the Title Bout closes by the end of day 3.';
  end if;
  if p_kind = 'streak' and coalesce(p_daily_goal_steps, 0) <= 0 then
    raise exception 'A Daily Streak needs a daily step goal.';
  end if;
  if p_kind = 'distance' and not (
    (p_distance_goal_unit = 'miles' and coalesce(p_distance_goal_mi, 0) > 0)
    or (p_distance_goal_unit = 'steps' and coalesce(p_distance_goal_steps, 0) > 0)
  ) then
    raise exception 'A Distance challenge needs a group target.';
  end if;
  if p_kind = 'journey' and (p_course_id is null or coalesce(p_distance_goal_mi, 0) <= 0) then
    raise exception 'A Journey needs a course.';
  end if;
  if p_distance_source is not null and p_distance_source not in ('workouts', 'all') then
    raise exception 'Miles count from logged workouts or every mile.';
  end if;

  insert into public.challenges (
    name, kind, created_by, duration_days, starts_at, ends_at,
    daily_goal_steps, distance_goal_unit, distance_goal_mi, distance_goal_steps, bingo_card_type, course_id,
    distance_source, bingo_size, is_global, join_closes_at
  ) values (
    trim(p_name), p_kind, auth.uid(), p_duration_days, p_starts_at, ends,
    case when p_kind = 'streak' then p_daily_goal_steps end,
    case when p_kind = 'distance' then p_distance_goal_unit when p_kind = 'journey' then 'miles' end,
    case when (p_kind = 'distance' and p_distance_goal_unit = 'miles') or p_kind = 'journey' then p_distance_goal_mi end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'steps' then p_distance_goal_steps end,
    case when p_kind = 'bingo' then coalesce(p_bingo_card_type, 'variety') end,
    case when p_kind = 'journey' or (p_kind = 'distance' and p_distance_goal_unit = 'miles') then p_course_id end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'miles' then p_distance_source end,
    case when p_kind = 'bingo' and coalesce(p_bingo_card_type, 'variety') = 'hound' then p_bingo_size end,
    true, p_join_closes_at
  )
  returning id into new_id;

  return new_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.publish_community_challenge(p_name text, p_description text, p_kind challenge_kind, p_duration_days integer, p_starts_at timestamp with time zone, p_join_closes_at timestamp with time zone, p_org_only boolean DEFAULT false, p_daily_goal_steps integer DEFAULT NULL::integer, p_distance_goal_unit text DEFAULT NULL::text, p_distance_goal_mi numeric DEFAULT NULL::numeric, p_distance_goal_steps integer DEFAULT NULL::integer, p_bingo_card_type text DEFAULT NULL::text, p_course_id text DEFAULT NULL::text, p_distance_source text DEFAULT NULL::text, p_bingo_size integer DEFAULT NULL::integer, p_distance_per_person boolean DEFAULT false, p_hand_miles_cap numeric DEFAULT NULL::numeric)
 RETURNS TABLE(id uuid, join_code text, review_state text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  cfg public.community_config;
  problem text;
  ends timestamptz;
  new_id uuid;
  code text;
  state text;
  my_org uuid;
  nm text := trim(coalesce(p_name, ''));
  descr text := nullif(trim(coalesce(p_description, '')), '');
begin
  if p_bingo_size is not null and p_bingo_size not in (3, 4, 5) then
    raise exception 'A Bingo card is 3×3, 4×4 or 5×5.';
  end if;
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into cfg from public.community_config;
  problem := public.community_publish_problem(me);
  if problem is not null then
    raise exception '%', problem;
  end if;
  if cfg.age_gate and not exists (select 1 from public.community_age_ok a where a.user_id = me) then
    raise exception 'Confirm you''re 13 or older first.';
  end if;
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'puttputt', 'ramproll', 'pinball', 'range') then
    raise exception 'That kind of challenge can''t be a community challenge.';
  end if;
  if char_length(nm) < 1 or char_length(nm) > 40 then
    raise exception 'Give it a name of up to 40 characters.';
  end if;
  if char_length(coalesce(descr, '')) > 120 then
    raise exception 'Keep the description to 120 characters.';
  end if;
  problem := coalesce(public.community_words_problem(nm), public.community_words_problem(descr));
  if problem is not null then
    raise exception '%', problem;
  end if;
  if p_kind = 'seventyfive' then
    if p_duration_days <> 75 then
      raise exception 'A 75 Day Challenge runs 75 days.';
    end if;
  elsif p_duration_days is null or p_duration_days < 3 or p_duration_days > 31 then
    raise exception 'A community challenge runs 3 to 31 days.';
  end if;
  if p_starts_at is null or p_starts_at < now() - interval '1 day' or p_starts_at > now() + interval '15 days' then
    raise exception 'Pick a start date in the next two weeks.';
  end if;
  ends := p_starts_at + make_interval(days => p_duration_days);
  if p_join_closes_at is null or p_join_closes_at <= now() or p_join_closes_at > ends then
    raise exception 'Joining has to close after now and no later than the challenge ends.';
  end if;
  if p_kind = 'streak' and coalesce(p_daily_goal_steps, 0) <= 0 then
    raise exception 'A Daily Streak needs a daily step goal.';
  end if;
  if p_kind = 'distance' and not (
    (p_distance_goal_unit = 'miles' and coalesce(p_distance_goal_mi, 0) > 0)
    or (p_distance_goal_unit = 'steps' and coalesce(p_distance_goal_steps, 0) > 0)
  ) then
    raise exception 'A Distance challenge needs a group target.';
  end if;
  if p_kind = 'journey' and (p_course_id is null or coalesce(p_distance_goal_mi, 0) <= 0) then
    raise exception 'A Journey needs a course.';
  end if;
  if p_distance_source is not null and p_distance_source not in ('workouts', 'all') then
    raise exception 'Miles count from logged workouts or every mile.';
  end if;
  if (
    select count(*) from public.challenges c
    where c.created_by = me and c.community and c.ends_at > now() and c.review_state <> 'removed'
  ) >= cfg.max_live then
    raise exception 'You have % community challenges running. Wait for one to end first.', cfg.max_live;
  end if;
  if (
    select count(*) from public.challenges c
    where c.created_by = me and c.community and c.created_at > now() - interval '7 days'
  ) >= cfg.max_per_week then
    raise exception 'You''ve published % this week. Try again in a few days.', cfg.max_per_week;
  end if;
  if p_org_only then
    select p.organization_id into my_org from public.profiles p where p.id = me;
    if my_org is null then
      raise exception 'You''re not in an organization.';
    end if;
  end if;

  code := public.community_new_code();
  state := case when cfg.pre_review then 'pending' else 'listed' end;
  insert into public.challenges (
    name, kind, created_by, duration_days, starts_at, ends_at,
    daily_goal_steps, distance_goal_unit, distance_goal_mi, distance_goal_steps, bingo_card_type, course_id,
    distance_source, bingo_size, is_global, join_closes_at, organization_id,
    community, join_code, description, review_state,
    distance_per_person, hand_miles_cap
  ) values (
    nm, p_kind, me, p_duration_days, p_starts_at, ends,
    case when p_kind = 'streak' then p_daily_goal_steps end,
    case when p_kind = 'distance' then p_distance_goal_unit when p_kind = 'journey' then 'miles' end,
    case when (p_kind = 'distance' and p_distance_goal_unit = 'miles') or p_kind = 'journey' then p_distance_goal_mi end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'steps' then p_distance_goal_steps end,
    case when p_kind = 'bingo' then coalesce(p_bingo_card_type, 'variety') end,
    case when p_kind = 'journey' or (p_kind = 'distance' and p_distance_goal_unit = 'miles') then p_course_id end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'miles' then p_distance_source end,
    case when p_kind = 'bingo' and coalesce(p_bingo_card_type, 'variety') = 'hound' then p_bingo_size end,
    false, p_join_closes_at, my_org,
    true, code, descr, state,
    -- 0305: a miles challenge's goal for each person, and miles by hand.
    p_kind = 'distance' and p_distance_goal_unit = 'miles' and coalesce(p_distance_per_person, false),
    case when p_kind = 'distance' and p_distance_goal_unit = 'miles' then p_hand_miles_cap end
  )
  returning challenges.id into new_id;
  insert into public.challenge_participants (challenge_id, user_id) values (new_id, me)
    on conflict (challenge_id, user_id) do nothing;
  return query select new_id, code, state;
end;
$function$;

CREATE OR REPLACE FUNCTION public.settle_challenge_score_core(p_challenge_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges%rowtype;
  concluded boolean;
  hunt_fully_caught boolean := false;
  goal numeric;
  total numeric;
  ttt public.tictacgo_games%rowtype;
  rg public.rally_games%rowtype;
  sg public.soccer_games%rowtype;
  cg public.cricket_games%rowtype;
  bg public.baseball_games%rowtype;
  chg public.chess_games%rowtype;
  hg public.hoops_games%rowtype;
  xg public.horse_games%rowtype;
  xb public.bout_games%rowtype;
  hcfg public.hoops_config%rowtype;
  gg public.golf_games%rowtype;
  gcfg public.golf_config%rowtype;
  bones_trickle constant int := 5;
  bones_per_level constant int := 25;
  first_day date;
begin
  select * into c from public.challenges where id = p_challenge_id for update;
  if not found or c.score_settled_at is not null then
    return;
  end if;

  concluded := now() >= c.ends_at;

  if not concluded and c.kind = 'tag' and c.tag_mode is distinct from 'chase' then
    goal := case when c.distance_goal_unit = 'steps' then c.distance_goal_steps else c.distance_goal_mi end;
    if goal is not null then
      select coalesce(sum(case when c.distance_goal_unit = 'steps' then ps.steps else ps.distance_mi end), 0)
        into total
        from public.progress_snapshots ps
        where ps.challenge_id = p_challenge_id;
      if total >= goal then
        concluded := true;
      end if;
    end if;
  end if;

  -- A Journey ends the moment someone reaches the end of the course.
  if not concluded and c.kind = 'journey' and c.distance_goal_mi is not null then
    if exists (
      select 1 from public.progress_snapshots ps
      where ps.challenge_id = p_challenge_id
      group by ps.user_id
      having coalesce(sum(ps.distance_mi), 0) >= c.distance_goal_mi
    ) then
      concluded := true;
    end if;
  end if;

  if c.kind = 'hunt' then
    hunt_fully_caught :=
      exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.role in ('hunted', 'zombie'))
      and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.role = 'hunted');
    if hunt_fully_caught then
      concluded := true;
    end if;
  end if;

  if c.kind = 'tictacgo' then
    select * into ttt from public.tictacgo_games where challenge_id = p_challenge_id;
    concluded := found and ttt.status in ('won', 'draw');
  end if;

  -- A Cricket match ends once the second innings is over: that can be
  -- well before ends_at, or the morning after it.
  if c.kind = 'cricket' then
    perform public.cricket_advance(p_challenge_id);
    select * into cg from public.cricket_games where challenge_id = p_challenge_id;
    concluded := found and cg.status = 'final';
  end if;

  -- A Tag chase (0181) ends once its last day is settled, the morning
  -- after ends_at.
  if c.kind = 'tag' and c.tag_mode = 'chase' then
    perform public.tag_chase_advance(p_challenge_id);
    concluded := (select count(*) from public.tag_chase_days d where d.challenge_id = p_challenge_id) >= c.duration_days;
  end if;

  -- A Baseball game ends after its last inning, which can be days past
  -- ends_at in extra innings, or before it on a skipped bottom half.
  if c.kind = 'baseball' then
    perform public.baseball_advance(p_challenge_id);
    select * into bg from public.baseball_games where challenge_id = p_challenge_id;
    concluded := found and bg.status = 'final';
  end if;

  -- A Hoops game ends after its last quarter, or its last overtime: the
  -- morning after ends_at at the earliest.
  if c.kind::text = 'hoops' then
    perform public.hoops_advance(p_challenge_id);
    select * into hg from public.hoops_games where challenge_id = p_challenge_id;
    concluded := found and hg.status = 'final';
  end if;

  -- H-O-R-S-E ends when someone spells the word, or after its last day.
  if c.kind::text = 'horse' then
    perform public.horse_advance(p_challenge_id);
    select * into xg from public.horse_games where challenge_id = p_challenge_id;
    concluded := found and xg.status = 'final';
  end if;

  -- 0225: a Hound Bout ends with a KO, or after its last round.
  if c.kind::text = 'bout' then
    perform public.bout_advance(p_challenge_id);
    select * into xb from public.bout_games where challenge_id = p_challenge_id;
    concluded := found and xb.status = 'final';
  end if;

  -- Golf ends once everyone's holed out, or at ends_at with every
  -- unfinished hole at par + 4 (hands-off walks played first).
  if c.kind::text = 'golf' then
    perform public.golf_advance(p_challenge_id, false);
    select * into gg from public.golf_games where challenge_id = p_challenge_id;
    concluded := found and gg.status = 'final';
  end if;

  -- A Soccer match ends after its last day is resolved, which can be the
  -- morning after ends_at — never before.
  if c.kind = 'soccer' then
    perform public.soccer_advance(p_challenge_id);
    select * into sg from public.soccer_games where challenge_id = p_challenge_id;
    concluded := found and sg.status = 'final';
  end if;

  -- A Rally ends on two games, or on time with the leading team winning.
  if c.kind = 'rally' then
    perform public.rally_settle(p_challenge_id);
    select * into rg from public.rally_games where challenge_id = p_challenge_id;
    concluded := found and rg.status in ('won', 'draw');
  end if;

  -- 0238: Hound Chess ends on mate, a resignation, two missed turns or a
  -- draw; or on the last day, decided on the pieces left.
  if c.kind::text = 'chess' then
    perform public.chess_tick_game(p_challenge_id);
    select * into chg from public.chess_games where challenge_id = p_challenge_id;
    concluded := found and chg.status = 'final';
  end if;

  if not concluded then
    return;
  end if;

  update public.challenges set score_settled_at = now() where id = p_challenge_id;

  if c.kind = 'hunt' then
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select
      cp.user_id,
      p_challenge_id,
      'hunt_result',
      case cp.role
        when 'hunter' then case when hunt_fully_caught then 40 else 10 end
        when 'zombie' then 10
        when 'hunted' then 30
        else 5
      end,
      25,
      bones_trickle
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind = 'tag' and c.tag_mode = 'chase' then
    -- Placed by points (+3 a tag, +1 a day got away), fewer days as IT
    -- breaking a tie, and scored like a Step Race.
    with ranked as (
      select s.user_id, row_number() over (order by s.points desc, s.days_it asc) as rnk
      from public.tag_chase_standings(p_challenge_id) s
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'tag_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
      25,
      bones_trickle
    from ranked;

  elsif c.kind = 'tag' then
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'tag_result', 10 + least(cp.tags_made, 5) * 5, 25, bones_trickle
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind = 'distance' then
    goal := case when c.distance_goal_unit = 'steps' then c.distance_goal_steps else c.distance_goal_mi end;
    select coalesce(sum(case when c.distance_goal_unit = 'steps' then ps.steps else ps.distance_mi end), 0)
      into total
      from public.progress_snapshots ps
      where ps.challenge_id = p_challenge_id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'distance_result',
      case when goal is not null and total >= goal then 15 else 10 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind = 'journey' then
    -- Furthest along the course places first, like a Step Race by
    -- miles; finishing the course is worth a little more on top.
    with totals as (
      select cp.user_id, coalesce(sum(ps.distance_mi), 0) as total_mi
      from public.challenge_participants cp
      left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    ),
    ranked as (
      select user_id, total_mi, row_number() over (order by total_mi desc) as rnk from totals
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'journey_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end
        + case when c.distance_goal_mi is not null and total_mi >= c.distance_goal_mi then 10 else 0 end,
      25,
      bones_trickle
    from ranked;

  elsif c.kind = 'steps' then
    with totals as (
      -- Not named `total` — see 0058's own comment on why that collides
      -- with this function's declared `total` variable.
      select cp.user_id, coalesce(sum(ps.steps), 0) as total_steps
      from public.challenge_participants cp
      left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    ),
    ranked as (
      select user_id, row_number() over (order by total_steps desc) as rnk from totals
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'steps_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
      25,
      bones_trickle
    from ranked;

  elsif c.kind = 'streak' and c.daily_goal_steps is not null then
    -- Every day from the challenge's first day (or the day they joined,
    -- if later) through its last day. The join day is taken in UTC,
    -- which never makes someone west of UTC answer for a day before
    -- they joined.
    first_day := coalesce(c.start_day, (c.starts_at at time zone 'America/New_York')::date);
    with survival as (
      select cp.user_id,
        not exists (
          select 1
          from generate_series(
            greatest(first_day, (cp.joined_at at time zone 'UTC')::date)::timestamp,
            (first_day + c.duration_days - 1)::timestamp,
            interval '1 day'
          ) d
          left join public.progress_snapshots ps
            on ps.challenge_id = p_challenge_id and ps.user_id = cp.user_id and ps.day = d::date
          where coalesce(ps.steps, 0) < c.daily_goal_steps
        ) as survived
      from public.challenge_participants cp
      where cp.challenge_id = p_challenge_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'streak_result',
      case when survived then 40 else 10 end,
      case when survived then 30 else 25 end,
      bones_trickle
    from survival;

  elsif c.kind = 'bingo' and c.bingo_card_type = 'hound' then
    -- Squares count only if they're on the player's card. BINGOs are
    -- placed in the order Hound saw them.
    with st as (
      select cp.user_id, bc.bingo_at, bc.blackout_at,
        count(bp.category) filter (where bp.category = any (bc.squares)) as n
      from public.challenge_participants cp
      left join public.bingo_cards bc on bc.challenge_id = cp.challenge_id and bc.user_id = cp.user_id
      left join public.bingo_progress bp on bp.challenge_id = cp.challenge_id and bp.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id, bc.bingo_at, bc.blackout_at
    ),
    placed as (
      select st.*, case when st.bingo_at is not null then rank() over (order by st.bingo_at) end as place
      from st
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'bingo_result',
      case
        when blackout_at is not null then 40
        when place = 1 then 35
        when place = 2 then 30
        when place = 3 then 25
        when bingo_at is not null then 20
        else least(n, 15)
      end,
      25 + n::int,
      bones_trickle
    from placed;

  elsif c.kind = 'bingo' then
    with counts as (
      select cp.user_id, count(bp.category) as n
      from public.challenge_participants cp
      left join public.bingo_progress bp on bp.challenge_id = cp.challenge_id and bp.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'bingo_result',
      case when n = 9 then 40 else n * 4 end,
      25 + n,
      bones_trickle
    from counts;

  elsif c.kind = 'tictacgo' then
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select uid, p_challenge_id, 'tictacgo_result',
      case
        when ttt.status = 'draw' then 15
        when uid = ttt.winner_user_id then 35
        else 5
      end,
      25,
      bones_trickle
    from (values (ttt.x_user_id), (ttt.o_user_id)) as players (uid);

  elsif c.kind = 'rally' then
    -- The winning team scores like a Tic-Tac-Go winner, a draw on time
    -- like a Tic-Tac-Go draw.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'rally_result',
      case
        when rg.status = 'draw' then 15
        when p.team = rg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle
    from public.rally_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind = 'cricket' then
    -- The winning side scores like a Soccer winner, a tie like a draw.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'cricket_result',
      case
        when cg.winner_team is null then 15
        when p.team = cg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle
    from public.cricket_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind = 'baseball' then
    -- The winning side scores like a Soccer winner, a tie like a draw.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'baseball_result',
      case
        when bg.winner_team is null then 15
        when p.team = bg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle
    from public.baseball_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind::text = 'hoops' then
    -- The winning side scores like a Soccer winner and gets Admin's win
    -- Bones; everyone who played gets the play Bones.
    select * into hcfg from public.hoops_config where id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'hoops_result',
      case
        when hg.winner_team is null then 15
        when p.team = hg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle + coalesce(hcfg.play_bones, 10)
        + case when p.team = hg.winner_team then coalesce(hcfg.win_bones, 40) else 0 end
    from public.hoops_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind::text = 'horse' then
    select * into hcfg from public.hoops_config where id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'horse_result',
      case
        when xg.winner is null then 15
        when cp.user_id = xg.winner then 35
        else 5
      end,
      25,
      bones_trickle + coalesce(hcfg.play_bones, 10)
        + case when cp.user_id = xg.winner then coalesce(hcfg.win_bones, 40) else 0 end
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'bout' then
    -- Like H-O-R-S-E: the winner gets Hoops' win Bones, both the play Bones.
    select * into hcfg from public.hoops_config where id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'bout_result',
      case
        when xb.winner is null then 15
        when cp.user_id = xb.winner then 35
        else 5
      end,
      25,
      bones_trickle + coalesce(hcfg.play_bones, 10)
        + case when cp.user_id = xb.winner then coalesce(hcfg.win_bones, 40) else 0 end
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'golf' then
    -- The winner scores like a Soccer winner and gets Admin's win Bones;
    -- everyone who finished every hole gets the play Bones, and each
    -- player their skins (a round alone has neither win nor skins).
    select * into gcfg from public.golf_config where id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'golf_result',
      case
        when gg.winner is null then 15
        when p.user_id = gg.winner then 35
        else 5
      end,
      25,
      bones_trickle
        + case when p.finished_at is not null then coalesce(gg.finish_bones, gcfg.play_bones, 10) else 0 end
        -- In a global game the prizes are the places (pay_global_places).
        + case when p.user_id = gg.winner and not c.is_global then coalesce(gcfg.win_bones, 40) else 0 end
        + public.golf_skin_bones(gg.skins, p.user_id)
        + p.sponsor_bones
    from public.golf_players p
    where p.challenge_id = p_challenge_id and p.joined
      -- A global game pays the field: whoever swung.
      and (not c.is_global
           or exists (select 1 from public.golf_shots sh where sh.challenge_id = p_challenge_id and sh.user_id = p.user_id));

  elsif c.kind = 'soccer' then
    -- The winning side scores like a Rally winner, a draw like a Rally draw.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'soccer_result',
      case
        when sg.winner_team is null then 15
        when p.team = sg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle
    from public.soccer_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind = 'seventyfive' then
    -- Total complete days (all 6 items true), not the reset-on-a-miss
    -- streak computeSeventyFiveStatus tracks client-side — same
    -- acceptable divergence Daily Streak's own "survived" scoring
    -- already has from its own richer client display: scoring reads a
    -- simpler, independently-derived signal from the same durable rows
    -- rather than replicating the display's own reset logic in SQL.
    with counts as (
      select cp.user_id,
        count(*) filter (
          where sc.workout1_done and sc.workout2_outdoor_done and sc.diet_done
            and sc.water_done and sc.reading_done and sc.photo_done
        ) as complete_days
      from public.challenge_participants cp
      left join public.seventyfive_checkins sc
        on sc.challenge_id = cp.challenge_id and sc.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'seventyfive_result', complete_days * 3, 25 + complete_days, bones_trickle
    from counts;

  elsif c.kind = 'checklist' then
    -- Complete days: every shared item ticked, and the person's own
    -- line too if they wrote one. Same shape as 75 Day above: total
    -- complete days, not the reset-on-a-miss streak the app shows.
    with days as (
      select ck.user_id, ck.day, count(distinct ck.item_id) as ticked
      from public.checklist_checkins ck
      where ck.challenge_id = p_challenge_id and ck.done
      group by ck.user_id, ck.day
    ),
    counts as (
      select cp.user_id,
        -- Every shared item, plus your own line from the day you wrote
        -- it (so a line added on day 10 doesn't undo days 1 to 9).
        count(d.day) filter (where d.ticked >= (
          select count(*) from public.checklist_items i
          where i.challenge_id = p_challenge_id
            and (i.owner_id is null
              or (i.owner_id = cp.user_id
                  and coalesce(i.from_day, (i.created_at at time zone 'utc')::date) <= d.day))
        )) as complete_days
      from public.challenge_participants cp
      left join days d on d.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'checklist_result', complete_days * 3, 25 + complete_days, bones_trickle
    from counts;

  elsif c.kind = 'houndopoly' then
    -- Every day rolled first, then richest wins: net worth is cash plus
    -- the price of every square owned. Places like a Step Race.
    perform public.houndopoly_advance(p_challenge_id);
    with worth as (
      select cp.user_id, public.houndopoly_net_worth(p_challenge_id, cp.user_id) as net
      from public.challenge_participants cp
      where cp.challenge_id = p_challenge_id
    ),
    ranked as (
      select user_id, rank() over (order by net desc) as rnk from worth
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'houndopoly_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
      25,
      bones_trickle
    from ranked;

  elsif c.kind = 'doors' then
    -- Most points wins, placed like a Step Race, and everyone gets the
    -- Bones for finishing. Every door's day is past by now, so each is
    -- counted as done, opened or missed.
    with ranked as (
      select b.user_id, rank() over (order by s.points desc, s.done desc) as rnk
      from public.challenge_participants b
      cross join lateral public.doors_points(p_challenge_id, b.user_id, public.doors_first_day(c) + c.duration_days) s
      where b.challenge_id = p_challenge_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'doors_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
      25,
      -- Everyone gets Admin's Bones for finishing, on top of the trickle.
      bones_trickle + coalesce((select d.finish_bones from public.doors_settings d), 25)
    from ranked;

  elsif c.kind::text = 'chess' then
    -- Like any one on one: a win 35, a draw 15, a loss 5; the winner gets
    -- Admin's win Bones (fewer against the bot).
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select u, p_challenge_id, 'chess_result',
      case when chg.result = 'draw' then 15 when (u = chg.white) = (chg.result = 'white') then 35 else 5 end,
      25,
      bones_trickle + case when chg.result <> 'draw' and (u = chg.white) = (chg.result = 'white')
                           then (select case when chg.bot is null then s.win_bones else s.bot_win_bones end from public.chess_settings s) else 0 end
    from (values (chg.white), (chg.black)) as players (u)
    where u is not null;

  elsif c.kind::text = 'roulette' then
    -- 0236: every day resolved and the rest of each ride banked; most
    -- banked wins, placed like a Step Race. Everyone gets the finishing
    -- Bones and one a banked point (Admin's cap); the winner's hound the
    -- Lucky Bandana.
    perform public.roulette_finish(p_challenge_id);
    with ranked as (
      select cp.user_id, coalesce(rp.banked, 0) as banked, rank() over (order by coalesce(rp.banked, 0) desc) as rnk
      from public.challenge_participants cp
      left join public.roulette_players rp on rp.challenge_id = cp.challenge_id and rp.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
    ),
    paid as (
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
      select r.user_id, p_challenge_id, 'roulette_result',
        case r.rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
        25,
        bones_trickle + s.finish_bones + least(s.bones_cap, r.banked * s.bones_per_point)
      from ranked r cross join public.roulette_settings s
      returning user_id
    )
    insert into public.kennel_purchases (user_id, item_id, bones)
    select r.user_id, 'bandana_lucky', 0 from ranked r where r.rnk = 1 and r.banked > 0
    on conflict do nothing;

  elsif c.kind::text = 'bullseye' then
    -- 0249: the pool paid by points; the Hound Score by place.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select x.user_id, p_challenge_id, 'bullseye_result', x.score, 25, bones_trickle + x.bones
    from public.bullseye_payout(p_challenge_id) x;

  elsif c.kind::text = 'longshot' then
    -- 0247: the pool paid by points; the Hound Score by place.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select x.user_id, p_challenge_id, 'longshot_result', x.score, 25, bones_trickle + x.bones
    from public.longshot_payout(p_challenge_id) x;

  elsif c.kind::text = 'slots' then
    -- 0242: the pool paid by place (solo) or by team and each hound's
    -- share of its team's Paw Coins; the Hound Score by place.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select x.user_id, p_challenge_id, 'slots_result', x.score, 25, bones_trickle + x.bones
    from public.slots_payout(p_challenge_id) x;

  elsif c.kind::text = 'puttputt' then
    -- 0335: by the board (to par, every hole not finished counting 6), not
    -- by steps: 35 the winner, 25 second, 15 third, 5 everyone else who
    -- putted, 0 who never did. A friends' or community game's places and
    -- end-of-game push come from putt_pay here (a Global's come from
    -- pay_global_places, with its prizes).
    if not c.is_global then
      perform public.putt_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'puttputt_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.putt_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'ramproll' then
    -- 0345: by the board (the days' best games added up), not by steps:
    -- 35 the winner, 25 second, 15 third, 5 everyone else who rolled, 0
    -- who never did. A friends' or community game's places and "Ramp Roll
    -- is over" push come from ramp_pay here (a Global's come from
    -- pay_global_places, with its prizes).
    if not c.is_global then
      perform public.ramp_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'ramproll_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.ramp_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'pinball' then
    -- 0353: by the board (the days added up), not by steps: 35 the winner,
    -- 25 second, 15 third, 5 everyone else who played, 0 who never did. A
    -- friends' or community game's places and push come from pinball_pay
    -- here (a Global's come from pay_global_places, with its prizes).
    if not c.is_global then
      perform public.pinball_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'pinball_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.pinball_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'range' then
    -- 0365: by the board (the days added up), not by steps: 35 the winner,
    -- 25 second, 15 third, 5 everyone else who hit, 0 who never did. A
    -- friends' or community game's places and push come from range_pay here
    -- (a Global's come from pay_global_places, with its prizes).
    if not c.is_global then
      perform public.range_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'range_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.range_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind = 'packs' then
    -- Every day played first, then the pack with the most ground wins (a
    -- tie shares it). Its members get Admin's win Bones, everyone else the
    -- finishing Bones, all on top of the trickle.
    perform public.pack_advance(p_challenge_id);
    with held as (
      select p as pack, (select count(*) from public.pack_territories t where t.challenge_id = p_challenge_id and t.owner = p) as n
      from unnest(array['wolves', 'goldens', 'collies', 'beagles']) p
    ),
    top as (select max(n) as n from held)
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select m.user_id, p_challenge_id, 'packs_result',
      case when h.n = (select n from top) and h.n > 0 then 40 else 10 end,
      25,
      bones_trickle + case when h.n = (select n from top) and h.n > 0
        then coalesce((select s.win_bones from public.pack_settings s), 50)
        else coalesce((select s.finish_bones from public.pack_settings s), 20) end
    from public.pack_members m
    join held h on h.pack = m.pack
    join public.challenge_participants cp on cp.challenge_id = m.challenge_id and cp.user_id = m.user_id
    where m.challenge_id = p_challenge_id;

  else
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'participation', 10, 25, bones_trickle
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;
  end if;

  -- Safe to read activity_events back by challenge_id alone: the
  -- score_settled_at guard above means a challenge is only ever settled
  -- once, so every row here was inserted by this exact call, not a mix
  -- with some earlier run.
  with events as (
    select user_id, score_points, xp_points, bones_points
    from public.activity_events
    where challenge_id = p_challenge_id
  ),
  per_user as (
    select
      e.user_id, e.score_points, e.xp_points, e.bones_points,
      public.level_for_xp(p.xp_total) as old_level,
      public.level_for_xp(p.xp_total + e.xp_points) as new_level
    from events e
    join public.profiles p on p.id = e.user_id
  )
  update public.profiles p
    set hound_score = p.hound_score + pu.score_points,
        xp_total = p.xp_total + pu.xp_points,
        bones_balance = p.bones_balance + pu.bones_points + (pu.new_level - pu.old_level) * bones_per_level,
        bones_earned_total = p.bones_earned_total + pu.bones_points + (pu.new_level - pu.old_level) * bones_per_level
    from per_user pu
    where p.id = pu.user_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pay_global_places(p_challenge_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges;
begin
  select * into c from public.challenges x where x.id = p_challenge_id for update;
  if not found or not c.is_global or c.places_paid_at is not null or c.score_settled_at is null then
    return;
  end if;
  update public.challenges x set places_paid_at = now() where x.id = p_challenge_id;
  -- 0211: the Derby pays its own prizes.
  if c.kind::text = 'derby' then
    perform public.derby_pay(p_challenge_id);
    return;
  end if;
  -- 0221: so does the Shootout.
  if c.kind::text = 'shootout' then
    perform public.shootout_pay(p_challenge_id);
    return;
  end if;
  -- 0227: and the Title Bout (places, KOs, five days, and the picks).
  if c.kind::text = 'titlebout' then
    perform public.tb_pay(p_challenge_id);
    return;
  end if;
  -- 0298: and Punt, Pass & Kick (places and the longest run).
  if c.kind::text = 'football' then
    perform public.football_pay(p_challenge_id);
    return;
  end if;
  -- 0313: and Kennel Lanes (places and the high game).
  if c.kind::text = 'bowling' then
    perform public.lanes_pay(p_challenge_id);
    return;
  end if;
  -- 0314: and Ramp Roll (places and the high game).
  if c.kind::text = 'ramproll' then
    perform public.ramp_pay(p_challenge_id);
    return;
  end if;
  -- 0331: and Putt-Putt (places and the holes in one).
  if c.kind::text = 'puttputt' then
    perform public.putt_pay(p_challenge_id);
    return;
  end if;
  -- 0334: and Breakaway (places and the touchdowns).
  if c.kind::text = 'breakaway' then
    perform public.breakaway_pay(p_challenge_id);
    return;
  end if;
  -- 0353: and Hound Pinball (places and the Jackpots).
  if c.kind::text = 'pinball' then
    perform public.pinball_pay(p_challenge_id);
    return;
  end if;
  -- 0365: and Hound Range (places).
  if c.kind::text = 'range' then
    perform public.range_pay(p_challenge_id);
    return;
  end if;
  if c.kind::text in ('seventyfive', 'checklist') or c.prize_bones is null then
    return;
  end if;

  -- Golf: fewest strokes first among everyone who swung. A tie covering
  -- places p to p + n - 1 shares those places' Bones (the ones in the top
  -- three), split evenly.
  if c.kind::text = 'golf' then
    with s as (
      select p.user_id, public.golf_total(p.scores) as total
      from public.golf_players p
      where p.challenge_id = p_challenge_id and p.joined
        and exists (select 1 from public.golf_shots sh where sh.challenge_id = p_challenge_id and sh.user_id = p.user_id)
    ),
    placed as (
      select s.user_id, rank() over (order by s.total) as place, count(*) over (partition by s.total) as n
      from s
    ),
    prizes as (
      select z.user_id,
        (select coalesce(sum(c.prize_bones[k]), 0) from generate_series(z.place::int, least(z.place + z.n - 1, 3)::int) k
         where k <= 3 and c.prize_bones[k] is not null)::int / z.n as bones
      from placed z
      where z.place <= 3
    ),
    paid as (
      update public.profiles p
        set bones_balance = p.bones_balance + z.bones,
            bones_earned_total = p.bones_earned_total + z.bones
        from prizes z
        where p.id = z.user_id and z.bones > 0
        returning p.id, z.bones
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
      select id, p_challenge_id, 'global_place', 0, 0, bones from paid;
    return;
  end if;

  with scores as (
    select cp.user_id,
      -- What decides the order first.
      case
        -- Hound Bingo: a BINGO beats any number of squares, and an
        -- earlier one beats a later one.
        when c.kind::text = 'bingo' and c.bingo_card_type = 'hound' then coalesce((
          select case
            when bc.bingo_at is not null then 1e12 - extract(epoch from bc.bingo_at)
            else (select count(*) from public.bingo_progress bp
                  where bp.challenge_id = p_challenge_id and bp.user_id = cp.user_id and bp.category = any (bc.squares))
          end
          from public.bingo_cards bc where bc.challenge_id = p_challenge_id and bc.user_id = cp.user_id), 0)
        when c.kind::text in ('streak', 'bingo') then coalesce((
          select max(a.score_points) from public.activity_events a
          where a.challenge_id = p_challenge_id and a.user_id = cp.user_id and a.kind in ('streak_result', 'bingo_result')), 0)
        when c.kind::text = 'houndopoly' then public.houndopoly_net_worth(p_challenge_id, cp.user_id)
        when c.kind::text = 'journey' then coalesce(sum(ps.distance_mi), 0)
        when c.kind::text = 'distance' and c.distance_goal_unit = 'miles' then coalesce(sum(ps.distance_mi), 0)
        else coalesce(sum(ps.steps), 0)
      end as main,
      coalesce(sum(ps.steps), 0) as steps
    from public.challenge_participants cp
    left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id
    group by cp.user_id
  ),
  placed as (
    select user_id, rank() over (order by main desc, steps desc) as place
    from scores
    where main > 0 or steps > 0
  ),
  prizes as (
    select user_id, c.prize_bones[place::int] as bones
    from placed
    where place <= 3 and c.prize_bones[place::int] > 0
  ),
  paid as (
    update public.profiles p
      set bones_balance = p.bones_balance + z.bones,
          bones_earned_total = p.bones_earned_total + z.bones
      from prizes z
      where p.id = z.user_id
      returning p.id, z.bones
  )
  insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select id, p_challenge_id, 'global_place', 0, 0, bones from paid;
end;
$function$;

CREATE OR REPLACE FUNCTION public.auto_join_played(j global_auto_joins)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.progress_snapshots ps
                 where ps.challenge_id = j.challenge_id and ps.user_id = j.user_id and ps.steps > 0
                   and ps.day <= (j.joined_at + interval '3 days')::date)
      or exists (select 1 from public.shootout_kicks k
                 where k.challenge_id = j.challenge_id and k.user_id = j.user_id and k.kicked_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.derby_swings s
                 where s.challenge_id = j.challenge_id and s.user_id = j.user_id and s.swung_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.golf_shots g
                 where g.challenge_id = j.challenge_id and g.user_id = j.user_id and g.created_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.football_tries t
                 where t.challenge_id = j.challenge_id and t.user_id = j.user_id and t.tried_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.football_runs r
                 where r.challenge_id = j.challenge_id and r.user_id = j.user_id and r.ran_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.lanes_balls b
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.rolled_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.ramp_balls b
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.rolled_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.putt_strokes s
                 where s.challenge_id = j.challenge_id and s.user_id = j.user_id and s.at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.breakaway_runs r
                 where r.challenge_id = j.challenge_id and r.user_id = j.user_id and r.ran_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.range_balls b
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.hit_at <= j.joined_at + interval '3 days');
$function$;
revoke execute on function public.auto_join_played(public.global_auto_joins) from public, anon, authenticated;
