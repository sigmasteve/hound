-- Hound: the 3-Point Contest, a Global Hound Challenge (0381 adds the kind,
-- 'threept'). Steve, Dec 2026: "build the 3-point contest as a Global -
-- don't forget about sponsorship placements: On the court, potential sign
-- from rafters, extra ball if go to link, etc." Mock-up: claude.ai/artifact/
-- DqjwNpwwn1dqL7fZUtW6dV (its suggestions are the decisions here).
--
-- Everyone in one contest for 3 to 30 days, built like Cricket Nets (0375):
-- publish_global_challenge takes 'threept' (a Global for some countries
-- comes from 0351's audience, like any Global), threept_setup_global
-- (admins) sets the prizes and Move points on, threept_board reads the
-- leaderboard, and pay_global_places pays it at the end.
--
--   a round     5 racks round the arc (0 left corner, 1 left wing, 2 top,
--               3 right wing, 4 right corner), 5 balls each, a 60-second
--               clock (threept_config.secs). The last ball on each rack is a
--               money ball (money_pts, 2); the rest are 1. Before a round you
--               pick a money rack: every ball on it is a money ball. At most
--               4 × 6 + 10 = 34.
--   a shot      judged from a mark 0..1 (the meter's stop, or a swipe turned
--               into one, like H-O-R-S-E): d = |m - 0.5| against the green
--               (green, 0.16 of the bar): d <= green/4 'swish', <= green/2
--               'roll' (both made), <= green 'rimout', else 'short' or
--               'long' (threept_judge). The phone judges each ball live with
--               the same rule; the server judges the whole round again at
--               the end (threept_round_finish), and its answer counts.
--   fair play   the phone sends every shot's mark and its time since the
--               round started: racks 0..4 in order, balls 0..4 in order, then
--               the deep ball, no repeats, at most 26; each shot 200 ms or
--               more after the one before, the last within the clock plus
--               1.5 s, and the round no quicker in wall time than its last
--               shot, give or take 3 s. Anything else: 'That round doesn't
--               add up.' A round left open is closed at 0 at the next start,
--               or after 10 minutes.
--   the day     your own local day (soccer_today). rounds_free (1) a day, 1
--               more every round_per (1,500) Move points, up to rounds_max
--               (3). A day counts its best round; the board adds the days.
--   perks       1,500 strength Move points today: Hot hand (the green
--               hot_widen, 25%, wider). 1,500 cardio: Fresh legs (fresh_secs,
--               5, more seconds on the clock). One each a round.
--   sponsors    the shared system (0363/0367), surface 'threept': chip
--               ("Presented by"), court (their name at centre court),
--               rafters (a banner from the rafters), money (the money balls
--               in their colour), deep (the deep ball for a visit) and finish
--               (their message and link after a round). The deep ball: a
--               visit to their page from the game (threept_sponsor_visit,
--               sponsor_rewards kind 'ball' with its challenge, 0369's way)
--               gives today's deep ball, once a day: one more ball after the
--               fifth rack from the top of the key (about 28 ft), worth
--               deep_pts (3), carried by the next round you start. The
--               sponsor's report counts the deep balls given, shot and made.
--   prizes      (threept_setup_global; defaults) 1st 500, 2nd 300, 3rd 200,
--               4th-10th 100 (a tie shares). Paid by pay_global_places after
--               settlement, with a push (send-golf-notification's new
--               'threept' kind).
--   numbers     Admin → Overview → Games → 3-Point Contest (threept_config,
--               admin_set_threept_config); each round keeps what it was
--               played with.
--   who shoots  the golf games' pick (your hound, a man or a woman):
--               note_golfer and golfer_picks take 'threept', as 0378 did for
--               H-O-R-S-E.
--
-- Run this once, after 0381, in the SQL Editor. Then redeploy
-- send-golf-notification for the end-of-game push.

-- ── Tables ──

create table if not exists public.threept_config (
  id integer primary key default 1 check (id = 1),
  rounds_free integer not null default 1 check (rounds_free between 1 and 6),
  round_per integer not null default 1500 check (round_per between 100 and 50000),
  rounds_max integer not null default 3 check (rounds_max between 1 and 10),
  secs integer not null default 60 check (secs between 30 and 120),
  fresh_secs integer not null default 5 check (fresh_secs between 0 and 30),
  green numeric(5, 4) not null default 0.16 check (green between 0.04 and 0.5),
  hot_widen integer not null default 25 check (hot_widen between 0 and 100),
  money_pts integer not null default 2 check (money_pts between 1 and 5),
  deep_pts integer not null default 3 check (deep_pts between 1 and 10),
  hot_need integer not null default 1500 check (hot_need between 100 and 20000),
  fresh_need integer not null default 1500 check (fresh_need between 100 and 20000),
  -- The sponsor's deep ball for a visit: 1 on, 0 off.
  sponsor_deep integer not null default 1 check (sponsor_deep between 0 and 1),
  updated_at timestamptz not null default now(),
  check (rounds_max >= rounds_free)
);
insert into public.threept_config (id) values (1) on conflict do nothing;

create table if not exists public.threept_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  prizes jsonb not null default '{"places":[500,300,200],"top10":100}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.threept_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  total integer not null default 0,
  rounds integer not null default 0,
  best_round integer not null default 0,
  made integer not null default 0,
  swishes integer not null default 0,
  money integer not null default 0,
  last_score_at timestamptz,
  place integer,
  place_bones integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists threept_players_rank on public.threept_players (challenge_id, total desc);

create table if not exists public.threept_rounds (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  day_no integer not null,
  round_no integer not null check (round_no between 1 and 10),
  money_rack integer not null check (money_rack between 0 and 4),
  -- The numbers it was played with.
  hot boolean not null default false,
  fresh boolean not null default false,
  secs integer not null,
  green numeric(5, 4) not null,
  money_pts integer not null,
  deep_pts integer not null,
  -- The sponsor's deep ball, and whose it was.
  deep boolean not null default false,
  sponsor_id uuid references public.sponsor_campaigns (id) on delete set null,
  deep_shot boolean not null default false,
  deep_made boolean not null default false,
  score integer not null default 0,
  made integer not null default 0,
  swishes integer not null default 0,
  money integer not null default 0,
  -- Every shot as the server judged it: [{rack, i, m, t, how, pts}].
  shots jsonb not null default '[]'::jsonb,
  done boolean not null default false,
  -- Left open and closed at 0 (by the next start, or after 10 minutes).
  closed boolean not null default false,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (challenge_id, user_id, day, round_no)
);
create index if not exists threept_rounds_at on public.threept_rounds (started_at desc);
create index if not exists threept_rounds_sponsor on public.threept_rounds (sponsor_id) where sponsor_id is not null;

alter table public.threept_config enable row level security;
alter table public.threept_games enable row level security;
alter table public.threept_players enable row level security;
alter table public.threept_rounds enable row level security;
revoke all on public.threept_config, public.threept_games, public.threept_players, public.threept_rounds from anon;
revoke insert, update, delete on public.threept_config, public.threept_games, public.threept_players, public.threept_rounds from authenticated;
revoke select on public.threept_config from authenticated;
drop policy if exists "Players see their own 3-point contest" on public.threept_players;
create policy "Players see their own 3-point contest" on public.threept_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own 3-point rounds" on public.threept_rounds;
create policy "Players see their own 3-point rounds" on public.threept_rounds for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their 3-point game's settings" on public.threept_games;
create policy "Players see their 3-point game's settings" on public.threept_games for select to authenticated
  using (exists (select 1 from public.challenges c where c.id = threept_games.challenge_id and c.is_global));


-- ── Sponsors on the court (0363's campaigns) ──
--
-- The 3-Point Contest's placements: chip ("Presented by"), court (their
-- name painted at centre court), rafters (a banner hanging from the
-- rafters), money (the money balls in their colour), deep (the deep ball
-- for a visit) and finish (their message and link after a round).

alter table public.sponsor_campaigns drop constraint if exists sponsor_campaigns_surface_check;
alter table public.sponsor_campaigns add constraint sponsor_campaigns_surface_check
  check (surface in ('fetch_trail', 'range', 'threept'));

alter table public.sponsor_campaigns drop constraint if exists sponsor_campaigns_placements_check;
alter table public.sponsor_campaigns add constraint sponsor_campaigns_placements_check check (placements <@ array[
  'chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run',
  'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish',
  'court', 'rafters', 'money', 'deep']);
alter table public.sponsor_stats drop constraint if exists sponsor_stats_placement_check;
alter table public.sponsor_stats add constraint sponsor_stats_placement_check check (placement in (
  'chip', 'arch', 'billboards', 'bones', 'crash_visit', 'after_run',
  'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish',
  'court', 'rafters', 'money', 'deep'));


-- ── Who shoots (0366's pick, as 0378 did for H-O-R-S-E) ──

alter table public.golfer_picks drop constraint if exists golfer_picks_game_check;
alter table public.golfer_picks add constraint golfer_picks_game_check
  check (game in ('golf', 'puttputt', 'range', 'derby', 'baseball', 'horse', 'threept'));

create or replace function public.note_golfer(p_kind text, p_tone int, p_game text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_kind not in ('hound', 'man', 'woman') or p_game not in ('golf', 'puttputt', 'range', 'derby', 'baseball', 'horse', 'threept')
     or coalesce(p_tone, 0) not between 1 and 5 then
    return;
  end if;
  insert into public.golfer_picks (user_id, kind, tone, game) values (me, p_kind, p_tone, p_game)
    on conflict (user_id) do update set kind = excluded.kind, tone = excluded.tone, game = excluded.game, updated_at = now();
  insert into public.golfer_pick_log (user_id, kind, tone, game) values (me, p_kind, p_tone, p_game);
end;
$$;
revoke execute on function public.note_golfer(text, int, text) from public, anon;
grant execute on function public.note_golfer(text, int, text) to authenticated;


-- ── A shot ──

-- d = |m - 0.5| against the round's green: swish, roll (made), rimout,
-- short or long. The phone's rule too.
create or replace function public.threept_judge(p_m numeric, p_green numeric)
returns text
language sql
immutable
as $$
  select case
    when abs(p_m - 0.5) <= p_green / 4 then 'swish'
    when abs(p_m - 0.5) <= p_green / 2 then 'roll'
    when abs(p_m - 0.5) <= p_green then 'rimout'
    when p_m < 0.5 then 'short'
    else 'long' end;
$$;
revoke execute on function public.threept_judge(numeric, numeric) from public, anon;
grant execute on function public.threept_judge(numeric, numeric) to authenticated;


-- ── A person's day ──

create or replace function public.threept_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, cardio_pts int, strength_pts int, rounds_total int, rounds_started int, rounds_done int,
               hot boolean, fresh boolean, next_round_at int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.threept_config%rowtype;
begin
  select * into cfg from public.threept_config where id = 1;
  points := public.game_steps(p_challenge, p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  rounds_total := least(cfg.rounds_max, cfg.rounds_free + points / cfg.round_per);
  select count(*)::int, count(*) filter (where r.done)::int into rounds_started, rounds_done
    from public.threept_rounds r where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day;
  hot := strength_pts >= cfg.hot_need;
  fresh := cardio_pts >= cfg.fresh_need;
  next_round_at := case when rounds_total < cfg.rounds_max then (rounds_total - cfg.rounds_free + 1) * cfg.round_per end;
  return next;
end;
$$;
revoke execute on function public.threept_allow(uuid, uuid, date) from public, anon, authenticated;

-- The whole contest: every day's best round.
create or replace function public.threept_total(p_challenge uuid, p_user uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(m), 0)::int from (
    select max(r.score) as m from public.threept_rounds r
    where r.challenge_id = p_challenge and r.user_id = p_user and r.done
    group by r.day) z;
$$;
revoke execute on function public.threept_total(uuid, uuid) from public, anon, authenticated;

create or replace function public.threept_refresh(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  old_total int;
  new_total int;
begin
  select p.total into old_total from public.threept_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  new_total := public.threept_total(p_challenge, p_user);
  update public.threept_players p set
      total = new_total,
      rounds = z.rounds, best_round = z.best, made = z.made, swishes = z.swishes, money = z.money,
      last_score_at = case when new_total > coalesce(old_total, 0) then now() else p.last_score_at end
    from (select count(*) filter (where not r.closed)::int as rounds, coalesce(max(r.score), 0)::int as best,
                 coalesce(sum(r.made), 0)::int as made, coalesce(sum(r.swishes), 0)::int as swishes,
                 coalesce(sum(r.money), 0)::int as money
          from public.threept_rounds r where r.challenge_id = p_challenge and r.user_id = p_user and r.done) z
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.threept_refresh(uuid, uuid) from public, anon, authenticated;

-- Where everyone who's finished a round stands: the total, then the best
-- round, then whoever got there first. pos ties; idx is unique.
create or replace function public.threept_positions(p_challenge uuid)
returns table (user_id uuid, pos integer, idx integer, tied boolean, total integer, best_round integer)
language sql
stable
security definer set search_path = public
as $$
  select z.user_id, z.pos, z.idx, count(*) over (partition by z.pos) > 1, z.total, z.best_round
  from (
    select p.user_id, p.total, p.best_round,
      (rank() over (order by p.total desc, p.best_round desc))::int as pos,
      (row_number() over (order by p.total desc, p.best_round desc, p.last_score_at asc nulls last, p.user_id))::int as idx
    from public.threept_players p
    where p.challenge_id = p_challenge and p.rounds > 0
  ) z;
$$;
revoke execute on function public.threept_positions(uuid) from public, anon, authenticated;

create or replace function public.threept_reason(p_challenge uuid, p_user uuid)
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
  if not exists (select 1 from public.threept_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join the 3-Point Contest to shoot.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'The 3-Point Contest hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'The 3-Point Contest is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.threept_reason(uuid, uuid) from public, anon, authenticated;

-- A round left open 10 minutes is closed at 0.
create or replace function public.threept_close_stale(p_challenge uuid, p_user uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.threept_rounds r set done = true, closed = true, score = 0, finished_at = now()
  where r.challenge_id = p_challenge and r.user_id = p_user and not r.done and r.started_at < now() - interval '10 minutes';
$$;
revoke execute on function public.threept_close_stale(uuid, uuid) from public, anon, authenticated;

create or replace function public.threept_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('threept', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.threept_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Setting it up ──

-- Right after publishing, an admin sets the prizes
-- ({"places":[1st,2nd,3rd],"top10":n}). It also sets the game to count
-- Move points (every new game does).
create or replace function public.threept_setup_global(p_challenge uuid, p_prizes jsonb default null)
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
    raise exception 'Only an admin can set up the 3-Point Contest.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'threept' or not c.is_global then
    raise exception 'That isn''t a 3-Point Contest.';
  end if;
  if exists (select 1 from public.threept_games g where g.challenge_id = p_challenge) then
    raise exception 'This 3-Point Contest is already set up.';
  end if;
  if jsonb_typeof(pz -> 'places') is distinct from 'array' or jsonb_array_length(pz -> 'places') <> 3 then
    raise exception 'Prizes need Bones for 1st, 2nd and 3rd.';
  end if;
  for v in select x from jsonb_array_elements(pz -> 'places') x union all select pz -> 'top10' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 5000 then
      raise exception 'Each prize is 0 to 5,000 Bones.';
    end if;
  end loop;
  insert into public.threept_games (challenge_id, prizes)
    values (p_challenge, jsonb_build_object('places', pz -> 'places', 'top10', pz -> 'top10'));
  update public.challenges set counts = 'move' where id = p_challenge;
end;
$$;
revoke execute on function public.threept_setup_global(uuid, jsonb) from public, anon;
grant execute on function public.threept_setup_global(uuid, jsonb) to authenticated;

create or replace function public.threept_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'threept')
     and not exists (select 1 from public.threept_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This 3-Point Contest isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.threept_before_join() from public, anon, authenticated;

drop trigger if exists threept_before_join on public.challenge_participants;
create trigger threept_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.threept_before_join();

create or replace function public.threept_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'threept' then
    insert into public.threept_players (challenge_id, user_id, joined_day)
      values (new.challenge_id, new.user_id, greatest(public.soccer_first_day(c), public.soccer_today(new.user_id)))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.threept_after_join() from public, anon, authenticated;

drop trigger if exists threept_after_join on public.challenge_participants;
create trigger threept_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.threept_after_join();


-- ── The state of play for the caller ──

create or replace function public.threept_round_json(p_round bigint)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('id', r.id, 'started_at', r.started_at, 'money_rack', r.money_rack,
      'hot', r.hot, 'fresh', r.fresh, 'deep', r.deep, 'secs', r.secs, 'green', r.green,
      'done', r.done, 'score', r.score, 'made', r.made, 'swishes', r.swishes, 'money', r.money,
      'shots', (select coalesce(jsonb_agg(jsonb_build_object('rack', s -> 'rack', 'i', s -> 'i', 'how', s -> 'how', 'pts', s -> 'pts')
                  order by k), '[]'::jsonb)
                from jsonb_array_elements(r.shots) with ordinality z(s, k)))
  from public.threept_rounds r where r.id = p_round;
$$;
revoke execute on function public.threept_round_json(bigint) from public, anon, authenticated;

-- The live 'threept' campaign, as the game shows it, with today's deep ball.
create or replace function public.threept_sponsor_json(p_challenge uuid, p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  sp public.sponsor_campaigns := public.sponsor_live_campaign('threept');
  n int := (select sponsor_deep from public.threept_config where id = 1);
begin
  if sp.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'campaign', sp.id,
    'name', sp.name,
    'color', sp.color,
    'sign', coalesce(sp.sign_text, upper(left(sp.name, 28))),
    'link', sp.link_url,
    'link_label', sp.link_label,
    'message', sp.message,
    'logo_url', sp.logo_url,
    'placements', to_jsonb(sp.placements),
    'deep', jsonb_build_object(
      'offer', 'deep' = any (sp.placements) and n > 0,
      'claimed', exists (select 1 from public.sponsor_rewards r join public.sponsor_campaigns x on x.id = r.campaign_id and x.surface = 'threept'
                         where r.user_id = p_user and r.challenge_id = p_challenge and r.day = p_day and r.kind = 'ball'),
      'used', exists (select 1 from public.threept_rounds r
                      where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day and r.deep)));
end;
$$;
revoke execute on function public.threept_sponsor_json(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.threept_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.threept_games%rowtype;
  p public.threept_players%rowtype;
  cfg public.threept_config%rowtype;
  a record;
  today date;
  raw_day int;
  v_day int;
  started boolean;
  over boolean;
  open_round bigint;
  can_play boolean;
  v_rank int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'threept' then
    raise exception 'That isn''t a 3-Point Contest.';
  end if;
  select * into g from public.threept_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This 3-Point Contest isn''t set up yet.';
  end if;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  perform public.threept_close_stale(p_challenge, me);
  select * into cfg from public.threept_config where id = 1;
  select * into p from public.threept_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  v_day := greatest(1, least(c.duration_days, raw_day));
  started := now() >= c.starts_at and raw_day >= 1;
  over := c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days;
  select * into a from public.threept_allow(p_challenge, me, today);
  select r.id into open_round from public.threept_rounds r
    where r.challenge_id = p_challenge and r.user_id = me and not r.done order by r.started_at desc limit 1;
  can_play := p.user_id is not null and started and not over and a.rounds_started < a.rounds_total;
  select x.pos into v_rank from public.threept_positions(p_challenge) x where x.user_id = me;

  return jsonb_build_object(
    'day', today,
    'day_no', v_day,
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', started,
    'over', over,
    'counts', c.counts,
    'points', a.points,
    'rounds_total', a.rounds_total,
    'rounds_started', a.rounds_started,
    'rounds_done', a.rounds_done,
    'rounds_free', cfg.rounds_free,
    'rounds_max', cfg.rounds_max,
    'round_per', cfg.round_per,
    'next_round_at', a.next_round_at,
    'hot', a.hot,
    'fresh', a.fresh,
    'strength_pts', a.strength_pts,
    'cardio_pts', a.cardio_pts,
    'hot_need', cfg.hot_need,
    'fresh_need', cfg.fresh_need,
    'can_play', can_play,
    'open', case when open_round is not null then public.threept_round_json(open_round) end,
    'today', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'score', r.score, 'made', r.made, 'swishes', r.swishes,
                'money', r.money, 'done', r.done) order by r.round_no), '[]'::jsonb)
              from public.threept_rounds r where r.challenge_id = p_challenge and r.user_id = me and r.day = today),
    'today_best', (select max(r.score) from public.threept_rounds r where r.challenge_id = p_challenge and r.user_id = me and r.day = today and r.done),
    'days_played', (select coalesce(jsonb_agg(jsonb_build_object('day_no', z.day_no, 'best', z.best) order by z.day_no), '[]'::jsonb) from (
        select r.day_no, max(r.score) as best from public.threept_rounds r
        where r.challenge_id = p_challenge and r.user_id = me and r.done group by r.day_no) z),
    'total', coalesce(p.total, 0),
    'rank', v_rank,
    'players', (select count(*) from public.threept_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'rules', jsonb_build_object('secs', cfg.secs, 'fresh_secs', cfg.fresh_secs, 'green', cfg.green, 'hot_widen', cfg.hot_widen,
                                'money_pts', cfg.money_pts, 'deep_pts', cfg.deep_pts),
    'sponsor', public.threept_sponsor_json(p_challenge, me, today),
    'reason', public.threept_reason(p_challenge, me));
end;
$$;
revoke execute on function public.threept_state(uuid, int) from public, anon;
grant execute on function public.threept_state(uuid, int) to authenticated;


-- ── A round ──

-- Starts a round with its money rack (0..4). A round left open is closed at
-- 0 first; today's deep ball, if the sponsor was visited and no round has
-- carried it yet, goes with this one.
create or replace function public.threept_round_start(p_challenge uuid, p_money_rack int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  cfg public.threept_config%rowtype;
  a record;
  today date;
  v_day int;
  why text;
  v_camp uuid;
  v_deep boolean := false;
  r public.threept_rounds%rowtype;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'threept' or not exists (select 1 from public.threept_games g where g.challenge_id = p_challenge) then
    raise exception 'That isn''t a 3-Point Contest.';
  end if;
  perform 1 from public.threept_players p where p.challenge_id = p_challenge and p.user_id = me for update;
  why := public.threept_reason(p_challenge, me);
  if why is not null then
    raise exception '%', why;
  end if;
  if p_money_rack is null or p_money_rack not between 0 and 4 then
    raise exception 'Pick a money rack.';
  end if;
  update public.threept_rounds x set done = true, closed = true, score = 0, finished_at = now()
    where x.challenge_id = p_challenge and x.user_id = me and not x.done;
  today := public.soccer_today(me);
  select * into a from public.threept_allow(p_challenge, me, today);
  if a.rounds_started >= a.rounds_total then
    raise exception 'No rounds left today.';
  end if;
  select * into cfg from public.threept_config where id = 1;
  select rw.campaign_id into v_camp from public.sponsor_rewards rw
    join public.sponsor_campaigns sc on sc.id = rw.campaign_id and sc.surface = 'threept'
    where rw.user_id = me and rw.challenge_id = p_challenge and rw.day = today and rw.kind = 'ball'
    order by rw.at limit 1;
  v_deep := v_camp is not null and not exists (select 1 from public.threept_rounds x
    where x.challenge_id = p_challenge and x.user_id = me and x.day = today and x.deep);
  v_day := greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1));
  insert into public.threept_rounds (challenge_id, user_id, day, day_no, round_no, money_rack, hot, fresh, secs, green,
                                     money_pts, deep_pts, deep, sponsor_id)
    values (p_challenge, me, today, v_day, a.rounds_started + 1, p_money_rack, a.hot, a.fresh,
            cfg.secs + case when a.fresh then cfg.fresh_secs else 0 end,
            round(cfg.green * case when a.hot then 1 + cfg.hot_widen / 100.0 else 1 end, 4),
            cfg.money_pts, cfg.deep_pts, v_deep, case when v_deep then v_camp end)
    returning * into r;
  return public.threept_round_json(r.id);
end;
$$;
revoke execute on function public.threept_round_start(uuid, int) from public, anon;
grant execute on function public.threept_round_start(uuid, int) to authenticated;

-- The round's shots, [{rack: 0..5, i: 0..4, m: 0..1, t: ms}], judged again
-- here; the server's answer counts. Sent again for a round already in, it
-- answers the same.
create or replace function public.threept_round_finish(p_round bigint, p_shots jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  r public.threept_rounds%rowtype;
  c public.challenges%rowtype;
  bad constant text := 'That round doesn''t add up.';
  n int;
  k int;
  s jsonb;
  v_rack int;
  v_i int;
  v_m numeric;
  v_t int;
  ok boolean;
  prev_t int;
  how text;
  pts int;
  judged jsonb := '[]'::jsonb;
  v_score int := 0;
  v_made int := 0;
  v_swish int := 0;
  v_money int := 0;
  v_deep_shot boolean := false;
  v_deep_made boolean := false;
  prev_best int;
  v_rank int;
  is_new boolean := false;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into r from public.threept_rounds x where x.id = p_round for update;
  if r.id is null or r.user_id <> me then
    raise exception '%', bad;
  end if;
  select * into c from public.challenges where id = r.challenge_id;
  if r.done and r.closed then
    raise exception '%', bad;
  end if;
  if not r.done then
    if c.score_settled_at is not null then
      raise exception 'The 3-Point Contest is over.';
    end if;
    if now() - r.started_at > interval '10 minutes' or jsonb_typeof(p_shots) is distinct from 'array' then
      raise exception '%', bad;
    end if;
    n := jsonb_array_length(p_shots);
    if n > (case when r.deep then 26 else 25 end) then
      raise exception '%', bad;
    end if;
    for k in 0 .. n - 1 loop
      s := p_shots -> k;
      ok := true;
      begin
        v_rack := (s ->> 'rack')::int;
        v_i := (s ->> 'i')::int;
        v_m := (s ->> 'm')::numeric;
        v_t := (s ->> 't')::int;
      exception when others then
        ok := false;
      end;
      -- Racks 0..4 and their balls in order, then the deep ball.
      if not ok or v_rack is null or v_i is null or v_m is null or v_t is null
         or v_rack <> (case when k < 25 then k / 5 else 5 end)
         or v_i <> (case when k < 25 then k % 5 else 0 end)
         or v_m < 0 or v_m > 1 or v_t < 0
         or (prev_t is not null and v_t < prev_t + 200) then
        raise exception '%', bad;
      end if;
      prev_t := v_t;
      how := public.threept_judge(v_m, r.green);
      pts := case when how not in ('swish', 'roll') then 0
                  when v_rack = 5 then r.deep_pts
                  when v_rack = r.money_rack or v_i = 4 then r.money_pts
                  else 1 end;
      if how in ('swish', 'roll') then
        v_made := v_made + 1;
        v_swish := v_swish + case when how = 'swish' then 1 else 0 end;
        v_money := v_money + case when v_rack < 5 and (v_rack = r.money_rack or v_i = 4) then 1 else 0 end;
      end if;
      if v_rack = 5 then
        v_deep_shot := true;
        v_deep_made := how in ('swish', 'roll');
      end if;
      v_score := v_score + pts;
      judged := judged || jsonb_build_array(jsonb_build_object('rack', v_rack, 'i', v_i, 'm', v_m, 't', v_t, 'how', how, 'pts', pts));
    end loop;
    -- The last shot inside the clock, and no sooner than the round's own time.
    if prev_t is not null and (prev_t > r.secs * 1000 + 1500
                               or prev_t > extract(epoch from now() - r.started_at) * 1000 + 3000) then
      raise exception '%', bad;
    end if;
    select max(x.score) into prev_best from public.threept_rounds x
      where x.challenge_id = r.challenge_id and x.user_id = me and x.day = r.day and x.done and x.id <> r.id;
    is_new := v_score > coalesce(prev_best, 0);
    update public.threept_rounds set done = true, finished_at = now(), score = v_score, made = v_made, swishes = v_swish,
        money = v_money, deep_shot = v_deep_shot, deep_made = v_deep_made, shots = judged
      where id = r.id;
    perform public.threept_refresh(r.challenge_id, me);
  end if;
  select x.pos into v_rank from public.threept_positions(r.challenge_id) x where x.user_id = me;
  return jsonb_build_object(
    'round', public.threept_round_json(r.id),
    'today_best', (select max(x.score) from public.threept_rounds x where x.challenge_id = r.challenge_id and x.user_id = me and x.day = r.day and x.done),
    'total', (select p.total from public.threept_players p where p.challenge_id = r.challenge_id and p.user_id = me),
    'rank', v_rank,
    'players', (select count(*) from public.threept_players p where p.challenge_id = r.challenge_id),
    'new_best', is_new);
end;
$$;
revoke execute on function public.threept_round_finish(bigint, jsonb) from public, anon;
grant execute on function public.threept_round_finish(bigint, jsonb) to authenticated;


-- ── The sponsor's deep ball ──

-- Back from the sponsor's page: today's deep ball, once a day (0369's way:
-- sponsor_rewards kind 'ball' with its challenge). The next round carries it.
create or replace function public.threept_sponsor_visit(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  sp public.sponsor_campaigns := public.sponsor_live_campaign('threept');
  n int := (select sponsor_deep from public.threept_config where id = 1);
  ch public.challenges;
  d date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if sp.id is null or n <= 0 or not ('deep' = any (sp.placements)) then
    raise exception 'That offer has ended.';
  end if;
  select * into ch from public.challenges x where x.id = p_challenge;
  if ch.id is null or ch.kind::text <> 'threept' or now() < ch.starts_at or now() >= ch.ends_at or ch.score_settled_at is not null
     or not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join the 3-Point Contest to play.';
  end if;
  d := public.soccer_today(me);
  if exists (select 1 from public.sponsor_rewards r join public.sponsor_campaigns x on x.id = r.campaign_id and x.surface = 'threept'
             where r.user_id = me and r.challenge_id = p_challenge and r.day = d and r.kind = 'ball') then
    return jsonb_build_object('balls', 0);
  end if;
  insert into public.sponsor_rewards (campaign_id, user_id, day, kind, amount, challenge_id) values (sp.id, me, d, 'ball', n, p_challenge);
  return jsonb_build_object('balls', n);
end;
$$;
revoke execute on function public.threept_sponsor_visit(uuid) from public, anon;
grant execute on function public.threept_sponsor_visit(uuid) to authenticated;


-- ── The board ──

create or replace function public.threept_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.threept_games%rowtype;
  me_row public.threept_players%rowtype;
  mine record;
  today date;
  v_status text;
  v_field int;
  v_played int;
  v_club uuid;
  v_club_json jsonb;
  v_rows jsonb;
  v_more int;
  v_me jsonb;
  v_podium jsonb;
  v_mine_paid jsonb;
  v_over boolean;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.threept_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'threept' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_over := c.score_settled_at is not null or now() >= c.ends_at;
  v_status := case when v_over or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.threept_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.threept_positions(p_challenge);

  select * into me_row from public.threept_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.threept_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object(
      'pos', mine.pos, 'tied', coalesce(mine.tied, false), 'total', me_row.total,
      'best_round', me_row.best_round, 'rounds', me_row.rounds,
      'today', (select max(r.score) from public.threept_rounds r where r.challenge_id = p_challenge and r.user_id = caller and r.day = today and r.done));
  end if;

  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.threept_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.threept_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.threept_positions(p_challenge)),
  base as (
    select p.user_id, p.total, p.rounds, p.best_round, o.pos, o.idx, o.tied
    from public.threept_players p
    left join ord o on o.user_id = p.user_id
    where p.challenge_id = p_challenge
      and case p_tab
        when 'top' then o.idx <= 25 or p.user_id = caller
        when 'friends' then p.user_id = caller or public.golf_are_friends(p.user_id, caller)
        else p.user_id = caller or (v_club is not null and exists (
          select 1 from public.club_members m where m.club_id = v_club and m.user_id = p.user_id))
      end
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'pos', b.pos, 'tied', coalesce(b.tied, false), 'user_id', b.user_id, 'name', public.golf_name(b.user_id), 'initials', pr.initials,
      'icon_id', pr.equipped_icon_id, 'frame_id', pr.equipped_frame_id, 'background_id', pr.equipped_background_id,
      'country', public.country_of(pr.time_zone, pr.region),
      'total', b.total, 'best_round', b.best_round, 'rounds', b.rounds,
      'today', (select max(r.score) from public.threept_rounds r where r.challenge_id = p_challenge and r.user_id = b.user_id and r.day = today and r.done),
      'is_me', b.user_id = caller,
      'is_friend', b.user_id <> caller and public.golf_are_friends(b.user_id, caller),
      'in_club', v_club is not null and exists (select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
    order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b join public.profiles pr on pr.id = b.user_id;

  if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
    select count(*) into v_more from public.threept_positions(p_challenge) o
      where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
  end if;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'total', x.total, 'best_round', x.best_round,
        'bones', coalesce(p.place_bones, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.threept_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.threept_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3;
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place,
        'place_bones', me_row.place_bones, 'total', me_row.place_bones);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null,
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'podium', v_podium, 'my_bones', v_mine_paid);
end;
$$;
revoke execute on function public.threept_board(uuid, text) from public, anon;
grant execute on function public.threept_board(uuid, text) to authenticated;


-- ── Paying it ──

create or replace function public.threept_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.threept_games%rowtype;
  r record;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.threept_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  update public.threept_games set paid_at = now() where challenge_id = p_challenge;

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.threept_positions(p_challenge) x
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones
    from placed z
  )
  update public.threept_players p set place = z.pos, place_bones = z.bones
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;

  for r in
    select p.* from public.threept_players p where p.challenge_id = p_challenge and p.rounds > 0
  loop
    if r.place_bones > 0 then
      update public.profiles x set bones_balance = x.bones_balance + r.place_bones, bones_earned_total = x.bones_earned_total + r.place_bones
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, r.place_bones);
    end if;
    perform public.threept_notify(p_challenge, r.user_id, c.name,
      'The 3-Point Contest is over: ' || case when r.place is null then to_char(r.total, 'FM999,999') || ' points'
                                              else '#' || r.place || ' with ' || to_char(r.total, 'FM999,999') || ' points' end
      || case when r.place_bones > 0 then '. You won ' || r.place_bones || ' Bones.' else '.' end);
  end loop;
end;
$$;
revoke execute on function public.threept_pay(uuid) from public, anon, authenticated;


-- ── Admin → Overview → Games → 3-Point Contest ──

create or replace function public.threept_config_json()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select to_jsonb(x) - 'id' from public.threept_config x where x.id = 1;
$$;
revoke execute on function public.threept_config_json() from public, anon, authenticated;

-- Each game (live or ended, players, countries), the rounds and what
-- happened in them, the money racks picked, Hot hand / Fresh legs and
-- Move-point rounds, the sponsor's deep balls, and the numbers. Test
-- accounts left out.
create or replace function public.admin_threept_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.threept_config%rowtype;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into cfg from public.threept_config where id = 1;
  return (
    with rr as (
      select r.* from public.threept_rounds r where r.done and not r.closed and not public.is_test_account(r.user_id)
    ),
    r7 as (select * from rr where rr.started_at > now() - interval '7 days'),
    pl as (
      select p.* from public.threept_players p where not public.is_test_account(p.user_id)
    )
    select jsonb_build_object(
      'games', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
                  'countries', c.audience_countries, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
                  'players', (select count(*) from pl where pl.challenge_id = c.id),
                  'played', (select count(*) from pl where pl.challenge_id = c.id and pl.rounds > 0),
                  'live', now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null,
                  'ended', now() >= c.ends_at or c.score_settled_at is not null)
                order by c.starts_at desc), '[]'::jsonb)
                from public.threept_games g join public.challenges c on c.id = g.challenge_id),
      'players', (select count(distinct pl.user_id) from pl),
      'played_ever', (select count(distinct pl.user_id) from pl where pl.rounds > 0),
      'people_7d', (select count(distinct r7.user_id) from r7),
      'rounds_7d', (select count(*) from r7),
      'rounds_ever', (select count(*) from rr),
      'left_open_7d', (select count(*) from public.threept_rounds r
                       where r.closed and r.started_at > now() - interval '7 days' and not public.is_test_account(r.user_id)),
      'avg_score_7d', (select round(avg(r7.score), 1) from r7),
      'avg_score', (select round(avg(rr.score), 1) from rr),
      'best_score', (select max(rr.score) from rr),
      'shots_7d', (select coalesce(sum(jsonb_array_length(r7.shots)), 0) from r7),
      'made_7d', (select coalesce(sum(r7.made), 0) from r7),
      'made_pct_7d', (select case when sum(jsonb_array_length(r7.shots)) > 0
                                  then round(100.0 * sum(r7.made) / sum(jsonb_array_length(r7.shots)), 1) end from r7),
      'made_pct', (select case when sum(jsonb_array_length(rr.shots)) > 0
                               then round(100.0 * sum(rr.made) / sum(jsonb_array_length(rr.shots)), 1) end from rr),
      'swishes_7d', (select coalesce(sum(r7.swishes), 0) from r7),
      'swishes', (select coalesce(sum(rr.swishes), 0) from rr),
      'money_made_7d', (select coalesce(sum(r7.money), 0) from r7),
      'money_made', (select coalesce(sum(rr.money), 0) from rr),
      'money_racks', (select coalesce(jsonb_object_agg(z.rack, z.n), '{}'::jsonb) from (
          select rr.money_rack::text as rack, count(*) as n from rr group by 1) z),
      'hot_rounds_7d', (select count(*) from r7 where r7.hot),
      'fresh_rounds_7d', (select count(*) from r7 where r7.fresh),
      'move_rounds_7d', (select count(*) from r7 where r7.round_no > cfg.rounds_free),
      'hot_rounds', (select count(*) from rr where rr.hot),
      'fresh_rounds', (select count(*) from rr where rr.fresh),
      'move_rounds', (select count(*) from rr where rr.round_no > cfg.rounds_free),
      'deep', jsonb_build_object(
        'claimed', (select count(*) from public.sponsor_rewards w join public.sponsor_campaigns x on x.id = w.campaign_id and x.surface = 'threept'
                    where w.kind = 'ball' and not public.is_test_account(w.user_id)),
        'shot', (select count(*) from rr where rr.deep_shot),
        'made', (select count(*) from rr where rr.deep_made)),
      'by_country', (select coalesce(jsonb_object_agg(z.cc, z.n), '{}'::jsonb) from (
          select coalesce(public.country_of(pr.time_zone, pr.region), '??') as cc, count(distinct pl.user_id) as n
          from pl join public.profiles pr on pr.id = pl.user_id
          where pl.rounds > 0 group by 1) z),
      'prize_bones_all', (select coalesce(sum(pl.place_bones), 0) from pl),
      'config', public.threept_config_json())
  );
end;
$$;
revoke execute on function public.admin_threept_overview() from public, anon;
grant execute on function public.admin_threept_overview() to authenticated;

-- Admin sets the numbers: a key left out keeps its value.
create or replace function public.admin_set_threept_config(p_config jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.threept_config set
      rounds_free = coalesce((p_config ->> 'rounds_free')::int, rounds_free),
      round_per = coalesce((p_config ->> 'round_per')::int, round_per),
      rounds_max = coalesce((p_config ->> 'rounds_max')::int, rounds_max),
      secs = coalesce((p_config ->> 'secs')::int, secs),
      fresh_secs = coalesce((p_config ->> 'fresh_secs')::int, fresh_secs),
      green = coalesce((p_config ->> 'green')::numeric, green),
      hot_widen = coalesce((p_config ->> 'hot_widen')::int, hot_widen),
      money_pts = coalesce((p_config ->> 'money_pts')::int, money_pts),
      deep_pts = coalesce((p_config ->> 'deep_pts')::int, deep_pts),
      hot_need = coalesce((p_config ->> 'hot_need')::int, hot_need),
      fresh_need = coalesce((p_config ->> 'fresh_need')::int, fresh_need),
      sponsor_deep = coalesce((p_config ->> 'sponsor_deep')::int, sponsor_deep),
      updated_at = now()
    where id = 1;
  return public.threept_config_json();
end;
$$;
revoke execute on function public.admin_set_threept_config(jsonb) from public, anon;
grant execute on function public.admin_set_threept_config(jsonb) to authenticated;


-- ── The sponsor's report, now with the deep balls ──

-- 0365's, with the 3-Point Contest's placements.
CREATE OR REPLACE FUNCTION public.note_sponsor(p_campaign uuid, p_events jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
                                                           'target', 'golden', 'bay_screen', 'wall', 'prizes', 'finish',
                                                           'court', 'rafters', 'money', 'deep');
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
$function$;

revoke execute on function public.note_sponsor(uuid, jsonb) from public, anon;
grant execute on function public.note_sponsor(uuid, jsonb) to authenticated;

-- 0369's, with the 3-Point Contest's deep balls.
CREATE OR REPLACE FUNCTION public.admin_sponsor_campaigns()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
            'goldenBalls', (select count(*) from public.range_balls b where b.sponsor_id = c.id and b.golden and not public.is_test_account(b.user_id)),
            'bonusBalls', (select coalesce(sum(r.amount), 0) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'ball' and not public.is_test_account(r.user_id)),
            'visitors', (select count(distinct r.user_id) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'ball' and not public.is_test_account(r.user_id)),
            -- 0382: the 3-Point Contest's deep balls, given for a visit, shot and made.
            'deepBalls', case when c.surface = 'threept' then (select coalesce(sum(r.amount), 0) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'ball' and not public.is_test_account(r.user_id)) end,
            'deepShot', case when c.surface = 'threept' then (select count(*) from public.threept_rounds t where t.sponsor_id = c.id and t.deep_shot and not public.is_test_account(t.user_id)) end,
            'deepMade', case when c.surface = 'threept' then (select count(*) from public.threept_rounds t where t.sponsor_id = c.id and t.deep_made and not public.is_test_account(t.user_id)) end)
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
$function$;

revoke execute on function public.admin_sponsor_campaigns() from public, anon;
grant execute on function public.admin_sponsor_campaigns() to authenticated;

-- 0370's, with the 3-Point Contest's deep balls.
CREATE OR REPLACE FUNCTION public.admin_sponsor_full_report(p_sponsor uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.sponsors%rowtype;
  d1 date;
  d0 date;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  select * into s from public.sponsors x where x.id = p_sponsor;
  if s.id is null then
    raise exception 'No such sponsor.';
  end if;
  d1 := coalesce(p_to, (now() at time zone 'utc')::date);
  d0 := coalesce(p_from, least(
    (select min(c.starts_at)::date from public.sponsor_campaigns c where c.sponsor_id = s.id),
    (select min(c.starts_at)::date from public.challenges c where c.sponsor_id = s.id and c.is_global),
    d1));
  if d0 > d1 then
    d0 := d1;
  end if;
  return (
    with camp as (
      select c.* from public.sponsor_campaigns c
      where c.sponsor_id = s.id and c.starts_at::date <= d1 and coalesce(c.ended_at, c.ends_at)::date >= d0
    ),
    glob as (
      select c.* from public.challenges c
      where c.sponsor_id = s.id and c.is_global and c.starts_at::date <= d1 and c.ends_at::date >= d0
    ),
    st as (
      select x.* from public.sponsor_stats x join camp on camp.id = x.campaign_id
      where x.day between d0 and d1 and not public.is_test_account(x.user_id)
    ),
    gv as (
      select v.* from public.sponsor_views v join glob on glob.id = v.challenge_id
      where v.day between d0 and d1 and not public.is_test_account(v.user_id)
    ),
    gt as (
      select k.* from public.sponsor_link_clicks k join glob on glob.id = k.challenge_id
      where k.clicked_at::date between d0 and d1 and not public.is_test_account(k.user_id)
    ),
    rw as (
      select r.* from public.sponsor_rewards r join camp on camp.id = r.campaign_id
      where r.day between d0 and d1 and not public.is_test_account(r.user_id)
    ),
    rb as (
      select b.* from public.range_balls b join camp on camp.id = b.sponsor_id
      where b.day between d0 and d1 and not public.is_test_account(b.user_id)
    ),
    tr as (
      select t.* from public.threept_rounds t join camp on camp.id = t.sponsor_id
      where t.day between d0 and d1 and t.done and not public.is_test_account(t.user_id)
    )
    select jsonb_build_object(
      'sponsor', jsonb_build_object('id', s.id, 'name', s.name, 'logo', s.logo_url, 'color', s.color,
                                    'link', s.link_url, 'label', s.link_label, 'message', s.message),
      'from', d0,
      'to', d1,
      'generatedAt', now(),
      'totals', jsonb_build_object(
        'people', (select count(distinct u) from (select st.user_id u from st union select gv.user_id from gv union select gt.user_id from gt) x),
        'views', (select coalesce(sum(st.views), 0) from st) + (select coalesce(sum(gv.views), 0) from gv),
        'seconds', (select coalesce(sum(st.seconds), 0) from st),
        'taps', (select coalesce(sum(st.taps), 0) from st) + (select count(*) from gt),
        'games', (select count(*) from camp),
        'globals', (select count(*) from glob)),
      'days', (
        select coalesce(jsonb_agg(jsonb_build_object('day', z.dd, 'views', z.v, 'taps', z.t) order by z.dd), '[]'::jsonb)
        from (
          select g.dd::date as dd,
            (select coalesce(sum(st.views), 0) from st where st.day = g.dd::date)
              + (select coalesce(sum(gv.views), 0) from gv where gv.day = g.dd::date) as v,
            (select coalesce(sum(st.taps), 0) from st where st.day = g.dd::date)
              + (select count(*) from gt where gt.clicked_at::date = g.dd::date) as t
          from generate_series(d0, d1, interval '1 day') g(dd)
        ) z),
      'games', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', c.id, 'surface', c.surface,
          'startsAt', c.starts_at, 'endsAt', coalesce(c.ended_at, c.ends_at),
          'status', public.sponsor_campaign_status(c),
          'placements', to_jsonb(c.placements),
          'people', (select count(distinct st.user_id) from st where st.campaign_id = c.id),
          'views', (select coalesce(sum(st.views), 0) from st where st.campaign_id = c.id),
          'seconds', (select coalesce(sum(st.seconds), 0) from st where st.campaign_id = c.id),
          'taps', (select coalesce(sum(st.taps), 0) from st where st.campaign_id = c.id),
          'byPlacement', coalesce((
            select jsonb_object_agg(z.placement, jsonb_build_object('views', z.v, 'seconds', z.sec, 'taps', z.t, 'people', z.p))
            from (select st.placement, sum(st.views) v, sum(st.seconds) sec, sum(st.taps) t, count(distinct st.user_id) p
                  from st where st.campaign_id = c.id group by st.placement) z), '{}'::jsonb),
          'continues', (select count(*) from rw where rw.campaign_id = c.id and rw.kind = 'continue'),
          'treats', (select coalesce(sum(rw.amount), 0) from rw where rw.campaign_id = c.id and rw.kind = 'treats'),
          'lookers', (select count(distinct rw.user_id) from rw where rw.campaign_id = c.id and rw.kind = 'treats'),
          'bonusBalls', (select coalesce(sum(rw.amount), 0) from rw where rw.campaign_id = c.id and rw.kind = 'ball'),
          'visitors', (select count(distinct rw.user_id) from rw where rw.campaign_id = c.id and rw.kind = 'ball'),
          'targetHits', (select count(*) from rb where rb.sponsor_id = c.id and rb.sponsor_hit),
          'goldenBalls', (select count(*) from rb where rb.sponsor_id = c.id and rb.golden),
          'deepBalls', case when c.surface = 'threept' then (select coalesce(sum(rw.amount), 0) from rw where rw.campaign_id = c.id and rw.kind = 'ball') end,
          'deepShot', case when c.surface = 'threept' then (select count(*) from tr where tr.sponsor_id = c.id and tr.deep_shot) end,
          'deepMade', case when c.surface = 'threept' then (select count(*) from tr where tr.sponsor_id = c.id and tr.deep_made) end,
          'target', c.range_target,
          'prizeNote', c.prize_note
        ) order by c.starts_at), '[]'::jsonb)
        from camp c),
      'globals', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', g.id, 'name', g.name, 'kind', g.kind,
          'startsAt', g.starts_at, 'endsAt', g.ends_at,
          'status', case when now() >= g.ends_at then 'ended' when now() < g.starts_at then 'scheduled' else 'live' end,
          'players', (select count(*) from public.challenge_participants cp
                      where cp.challenge_id = g.id and not public.is_test_account(cp.user_id)),
          'people', (select count(distinct gv.user_id) from gv where gv.challenge_id = g.id),
          'views', (select coalesce(sum(gv.views), 0) from gv where gv.challenge_id = g.id),
          'taps', (select count(*) from gt where gt.challenge_id = g.id),
          'byPlacement', coalesce((
            select jsonb_object_agg(z.placement, jsonb_build_object('views', z.v, 'people', z.p, 'taps', z.t))
            from (select pl.placement,
                    (select coalesce(sum(gv.views), 0) from gv where gv.challenge_id = g.id and gv.placement = pl.placement) v,
                    (select count(distinct gv.user_id) from gv where gv.challenge_id = g.id and gv.placement = pl.placement) p,
                    (select count(*) from gt where gt.challenge_id = g.id and gt.placement = pl.placement) t
                  from unnest(array['presented', 'today', 'board', 'course', 'hole', 'finish', 'prizes']) pl(placement)) z
            where z.v > 0 or z.t > 0), '{}'::jsonb),
          'prizeNote', g.sponsor_prize_note,
          'hole', case when g.kind::text = 'golf' and g.sponsor_hole is not null then jsonb_build_object(
            'hole', g.sponsor_hole,
            'played', (select count(*) from public.golf_shots x where x.challenge_id = g.id
                       and public.golf_course_no(x.hole) = g.sponsor_hole and x.score is not null),
            'birdies', (select count(*) from public.golf_shots x where x.challenge_id = g.id
                        and public.golf_course_no(x.hole) = g.sponsor_hole and x.holed and x.score <= x.par - 1),
            'bones', (select coalesce(sum(p.sponsor_bones), 0) from public.golf_players p where p.challenge_id = g.id)) end
        ) order by g.starts_at), '[]'::jsonb)
        from glob g),
      'lastSent', (select max(l.at) from public.sponsor_report_log l where l.sponsor_id = s.id and l.kind = 'pdf')
    )
  );
end;
$function$;

revoke execute on function public.admin_sponsor_full_report(uuid, date, date) from public, anon;
grant execute on function public.admin_sponsor_full_report(uuid, date, date) to authenticated;

-- 0370's, naming the 3-Point Contest.
CREATE OR REPLACE FUNCTION public.admin_sponsor_index()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  wk date := (now() at time zone 'utc')::date - 6;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  return coalesce((
    select jsonb_agg(z.j order by z.archived, z.live desc, lower(z.name))
    from (
      select s.name, s.archived_at is not null as archived,
        (select count(*) from public.sponsor_campaigns c where c.sponsor_id = s.id and public.sponsor_is_live(c))
          + (select count(*) from public.challenges c where c.sponsor_id = s.id and c.is_global and now() >= c.starts_at and now() < c.ends_at) as live,
        jsonb_build_object(
          'id', s.id, 'name', s.name, 'logo', s.logo_url, 'color', s.color, 'archived', s.archived_at is not null,
          'live', (select count(*) from public.sponsor_campaigns c where c.sponsor_id = s.id and public.sponsor_is_live(c))
                  + (select count(*) from public.challenges c where c.sponsor_id = s.id and c.is_global and now() >= c.starts_at and now() < c.ends_at),
          'games', (select count(*) from public.sponsor_campaigns c where c.sponsor_id = s.id),
          'globals', (select count(*) from public.challenges c where c.sponsor_id = s.id and c.is_global),
          'views7d', (select coalesce(sum(x.views), 0) from public.sponsor_stats x join public.sponsor_campaigns c on c.id = x.campaign_id
                      where c.sponsor_id = s.id and x.day >= wk and not public.is_test_account(x.user_id))
                   + (select coalesce(sum(v.views), 0) from public.sponsor_views v join public.challenges c on c.id = v.challenge_id
                      where c.sponsor_id = s.id and v.day >= wk and not public.is_test_account(v.user_id)),
          'taps7d', (select coalesce(sum(x.taps), 0) from public.sponsor_stats x join public.sponsor_campaigns c on c.id = x.campaign_id
                     where c.sponsor_id = s.id and x.day >= wk and not public.is_test_account(x.user_id))
                  + (select count(*) from public.sponsor_link_clicks k join public.challenges c on c.id = k.challenge_id
                     where c.sponsor_id = s.id and k.clicked_at::date >= wk and not public.is_test_account(k.user_id)),
          'viewsAll', (select coalesce(sum(x.views), 0) from public.sponsor_stats x join public.sponsor_campaigns c on c.id = x.campaign_id
                       where c.sponsor_id = s.id and not public.is_test_account(x.user_id))
                    + (select coalesce(sum(v.views), 0) from public.sponsor_views v join public.challenges c on c.id = v.challenge_id
                       where c.sponsor_id = s.id and not public.is_test_account(v.user_id)),
          'lastSent', (select max(l.at) from public.sponsor_report_log l where l.sponsor_id = s.id and l.kind = 'pdf'),
          -- The newest thing of theirs that ended in the last 30 days, if no
          -- report has gone since it ended.
          'due', (
            select jsonb_build_object('name', e.name, 'endedAt', e.ended)
            from (
              select (case c.surface when 'range' then 'Hound Range' when 'threept' then '3-Point Contest' when 'fetch_trail' then 'Fetch Trail' else c.surface end) as name,
                     coalesce(c.ended_at, c.ends_at) as ended
              from public.sponsor_campaigns c where c.sponsor_id = s.id
              union all
              select c.name, c.ends_at from public.challenges c where c.sponsor_id = s.id and c.is_global
            ) e
            where e.ended <= now() and e.ended > now() - interval '30 days'
              and not exists (select 1 from public.sponsor_report_log l where l.sponsor_id = s.id and l.kind = 'pdf' and l.at >= e.ended)
            order by e.ended desc limit 1)
        ) as j
      from public.sponsors s
    ) z), '[]'::jsonb);
end;
$function$;

revoke execute on function public.admin_sponsor_index() from public, anon;
grant execute on function public.admin_sponsor_index() to authenticated;

-- 0371's, naming the 3-Point Contest.
CREATE OR REPLACE FUNCTION public.admin_sponsor_finance()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  return (
    with deals as (
      select d.*, s.name as sponsor_name, s.color, s.logo_url,
        coalesce(c.starts_at, g.starts_at, coalesce(d.invoiced_on::timestamptz, d.created_at)) as on_at,
        coalesce(case c.surface when 'range' then 'Hound Range' when 'threept' then '3-Point Contest' when 'fetch_trail' then 'Fetch Trail' end, g.name, d.label, 'Other') as item_name,
        r.people, r.views, r.taps
      from public.sponsor_deals d
      join public.sponsors s on s.id = d.sponsor_id
      left join public.sponsor_campaigns c on c.id = d.campaign_id
      left join public.challenges g on g.id = d.challenge_id
      cross join lateral public.sponsor_item_reach(d.campaign_id, d.challenge_id) r
    )
    select jsonb_build_object(
      'currency', coalesce((select max(currency) from deals), 'USD'),
      'totals', jsonb_build_object(
        'booked', (select coalesce(sum(amount_cents), 0) from deals),
        'paid', (select coalesce(sum(amount_cents), 0) from deals where status = 'paid'),
        'owed', (select coalesce(sum(amount_cents), 0) from deals where status <> 'paid'),
        'overdue', (select coalesce(sum(amount_cents), 0) from deals where status = 'invoiced' and invoiced_on < current_date - 30),
        'sponsors', (select count(distinct sponsor_id) from deals),
        'people', (select coalesce(sum(people), 0) from deals),
        'views', (select coalesce(sum(views), 0) from deals),
        'taps', (select coalesce(sum(taps), 0) from deals)),
      'sponsors', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', x.sponsor_id, 'name', x.name, 'color', x.color, 'logo', x.logo_url,
          'booked', x.booked, 'paid', x.paid, 'owed', x.owed, 'deals', x.n,
          'people', x.people, 'views', x.views, 'taps', x.taps) order by x.booked desc, lower(x.name))
        from (select d.sponsor_id, max(d.sponsor_name) as name, max(d.color) as color, max(d.logo_url) as logo_url,
                     sum(d.amount_cents) as booked,
                     coalesce(sum(d.amount_cents) filter (where d.status = 'paid'), 0) as paid,
                     coalesce(sum(d.amount_cents) filter (where d.status <> 'paid'), 0) as owed,
                     count(*) as n, sum(d.people) as people, sum(d.views) as views, sum(d.taps) as taps
              from deals d group by d.sponsor_id) x), '[]'::jsonb),
      'owedList', coalesce((
        select jsonb_agg(jsonb_build_object(
          'dealId', d.id, 'sponsorId', d.sponsor_id, 'sponsor', d.sponsor_name, 'item', d.item_name,
          'amount', d.amount_cents, 'status', d.status, 'invoicedOn', d.invoiced_on,
          'days', case when d.invoiced_on is not null then current_date - d.invoiced_on end)
          order by d.invoiced_on nulls last, d.created_at)
        from deals d where d.status <> 'paid'), '[]'::jsonb),
      'months', (
        select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m.m, 'YYYY-MM'),
          'booked', (select coalesce(sum(d.amount_cents), 0) from deals d where date_trunc('month', d.on_at) = m.m),
          'paid', (select coalesce(sum(d.amount_cents), 0) from deals d where d.status = 'paid' and date_trunc('month', coalesce(d.paid_on::timestamptz, d.on_at)) = m.m))
          order by m.m), '[]'::jsonb)
        from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m(m))
    )
  );
end;
$function$;

revoke execute on function public.admin_sponsor_finance() from public, anon;
grant execute on function public.admin_sponsor_finance() to authenticated;


-- ── The shared definitions again, now with the 3-Point Contest ──

CREATE OR REPLACE FUNCTION public.move_counts_kind_ok(c challenges)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball', 'range', 'nets', 'threept')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$function$;

revoke execute on function public.move_counts_kind_ok(public.challenges) from public, anon, authenticated;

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
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball', 'range', 'nets', 'threept') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye, Punt, Pass & Kick, Kennel Lanes, Ramp Roll, Putt-Putt, Breakaway, Hound Pinball, Hound Range, Cricket Nets or the 3-Point Contest.';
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
  -- 0375: Cricket Nets.
  if p_kind::text = 'nets' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Cricket Nets runs 3 to 30 days.';
  end if;
  -- 0382: the 3-Point Contest.
  if p_kind::text = 'threept' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'The 3-Point Contest runs 3 to 30 days.';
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

revoke execute on function public.publish_global_challenge(text, public.challenge_kind, int, timestamptz, timestamptz, int, text, numeric, int, text, text, text, int) from public, anon;
grant execute on function public.publish_global_challenge(text, public.challenge_kind, int, timestamptz, timestamptz, int, text, numeric, int, text, text, text, int) to authenticated;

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

  elsif c.kind::text = 'nets' then
    -- 0375: by the board (each day's best over, added up): 35 the winner,
    -- 25 second, 15 third, 5 everyone else who batted, 0 who never did. A
    -- Global's prizes come from pay_global_places (nets_pay).
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'nets_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.nets_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'threept' then
    -- 0382: by the board (each day's best round, added up): 35 the winner,
    -- 25 second, 15 third, 5 everyone else who shot, 0 who never did. A
    -- Global's prizes come from pay_global_places (threept_pay).
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'threept_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.threept_positions(p_challenge_id) x on x.user_id = cp.user_id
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
  -- 0375: and Cricket Nets (places and the sixes).
  if c.kind::text = 'nets' then
    perform public.nets_pay(p_challenge_id);
    return;
  end if;
  -- 0382: and the 3-Point Contest (places).
  if c.kind::text = 'threept' then
    perform public.threept_pay(p_challenge_id);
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

revoke execute on function public.pay_global_places(uuid) from public, anon, authenticated;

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
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.hit_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.nets_overs o
                 where o.challenge_id = j.challenge_id and o.user_id = j.user_id and o.started_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.threept_rounds t
                 where t.challenge_id = j.challenge_id and t.user_id = j.user_id and t.started_at <= j.joined_at + interval '3 days');
$function$;

revoke execute on function public.auto_join_played(public.global_auto_joins) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.auto_join_candidates(p_user uuid)
 RETURNS SETOF challenges
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    select x.* from public.challenges x
    where x.is_global and not coalesce(x.community, false)
      and x.kind::text not in ('seventyfive', 'checklist')
      and now() < x.ends_at
      and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = x.id and cp.user_id = p_user)
      -- The Derby and the Shootout take nobody until they're set up.
      and (x.kind::text <> 'derby' or exists (select 1 from public.derby_games g where g.challenge_id = x.id))
      and (x.kind::text <> 'shootout' or exists (select 1 from public.shootout_games g where g.challenge_id = x.id))
      -- 0298: nor does Punt, Pass & Kick.
      and (x.kind::text <> 'football' or exists (select 1 from public.football_games g where g.challenge_id = x.id))
      -- 0313: nor Kennel Lanes.
      and (x.kind::text <> 'bowling' or exists (select 1 from public.lanes_games g where g.challenge_id = x.id))
      -- 0314: nor Ramp Roll.
      and (x.kind::text <> 'ramproll' or exists (select 1 from public.ramp_games g where g.challenge_id = x.id))
      -- 0331: nor Putt-Putt.
      and (x.kind::text <> 'puttputt' or exists (select 1 from public.putt_games g where g.challenge_id = x.id))
      -- 0334: nor Breakaway.
      and (x.kind::text <> 'breakaway' or exists (select 1 from public.breakaway_games g where g.challenge_id = x.id))
      -- 0375: nor Cricket Nets.
      and (x.kind::text <> 'nets' or exists (select 1 from public.nets_games g where g.challenge_id = x.id))
      -- 0382: nor the 3-Point Contest.
      and (x.kind::text <> 'threept' or exists (select 1 from public.threept_games g where g.challenge_id = x.id))
      -- 0351: a Global for some countries offers itself only there.
      and (x.audience_countries is null or public.country_of_user(p_user) = any(x.audience_countries))
    order by
      case when x.starts_at <= now() and x.ends_at > now() + interval '2 days' then 0
           when x.starts_at > now() then 1 else 2 end,
      case when x.starts_at <= now() then x.ends_at else x.starts_at end
$function$;

revoke execute on function public.auto_join_candidates(uuid) from public, anon, authenticated;
