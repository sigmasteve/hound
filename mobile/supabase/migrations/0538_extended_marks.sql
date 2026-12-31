-- 0538: badges on the way to your goal in Extended distance (YM4-YM6 on the
-- design canvas; Steve, Dec 2026: "a build up to the 250K ... 10 miles, 25
-- miles, 50, 100, 250, 500, 750, 1000", "since I hit 10K already, I should see
-- something a badge", "I'm good with the bones amounts").
--
-- The ladder is fixed for everyone, the same as the app's ladderMarks
-- (extendedApi.ts): points 10K, 25K, 50K, 100K, then every 250K; miles 10, 25,
-- 50, 100, then every 250 (change them together). Marks short of your own goal
-- count; the goal itself is still 0423's finish (Distance Finisher, 500).
-- Each mark reached is a badge (achievements ext_pts_<n> / ext_mi_<n>, made as
-- they're first earned, shown on Badges only once earned), paid once
-- (extended_marks, one row a person a challenge a mark): nothing for the early
-- four, extended_config.mark_bones (100) from 250K / 250 miles, and
-- million_bones (250) more on every million points / 1,000 miles. A goal
-- changed later never pays a mark twice. Marks passed before this ran are
-- awarded as it runs, without a push; after that, one push a check for all the
-- marks it found, and the card shows the new ones once as one moment
-- (extended_state's marks_new, extended_seen_marks).

alter table public.extended_config add column if not exists marks_on boolean not null default true;
alter table public.extended_config add column if not exists mark_bones int not null default 100
  check (mark_bones between 0 and 10000);
alter table public.extended_config add column if not exists million_bones int not null default 250
  check (million_bones between 0 and 10000);

alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish', 'extended_mark',
  'pair_turn', 'pair_risk', 'league_line', 'league_result', 'pup_pass', 'pup_wave', 'pup_dare',
  'year_recap', 'sniff_pass', 'sniff_wave', 'sniff_dare', 'sniff_morning', 'hound_streak',
  'level_games', 'race_chased', 'race_chase_result', 'race_chase_held', 'pact'));

create table if not exists public.extended_marks (
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  mark numeric not null,
  earned_on date not null,
  bones int not null default 0,
  pushed boolean not null default false,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id, mark)
);
alter table public.extended_marks enable row level security;
-- Read through extended_state only.

-- The ladder's marks short of a goal.
create or replace function public.extended_ladder(p_points boolean, p_goal numeric)
returns setof numeric
language sql
immutable
as $$
  select m from (
    select unnest(case when p_points then array[10000, 25000, 50000, 100000]::numeric[] else array[10, 25, 50, 100]::numeric[] end) as m
    union all
    select g * case when p_points then 250000 else 250 end
    from generate_series(1, greatest(0, floor(coalesce(p_goal, 0) / case when p_points then 250000 else 250 end)::int)) g
  ) x
  where m < coalesce(p_goal, 0)
  order by m;
$$;
revoke execute on function public.extended_ladder(boolean, numeric) from public, anon, authenticated;

-- What a mark pays.
create or replace function public.extended_mark_bones(p_points boolean, p_mark numeric)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when p_mark < case when p_points then 250000 else 250 end then 0
    else cfg.mark_bones + case when p_mark % case when p_points then 1000000 else 1000 end = 0 then cfg.million_bones else 0 end
  end
  from public.extended_config cfg;
$$;
revoke execute on function public.extended_mark_bones(boolean, numeric) from public, anon, authenticated;

-- "10K", "1.5M", "250 miles"
create or replace function public.extended_mark_words(p_points boolean, p_mark numeric)
returns text
language sql
immutable
as $$
  select case
    when not p_points then to_char(p_mark, 'FM999,999') || ' miles'
    when p_mark >= 1000000 then trim(trailing '.' from trim(trailing '0' from to_char(p_mark / 1000000.0, 'FM9990.0'))) || 'M'
    else to_char(round(p_mark / 1000), 'FM999,999') || 'K'
  end;
$$;
revoke execute on function public.extended_mark_words(boolean, numeric) from public, anon, authenticated;

-- Everyone in a challenge: every mark reached and not yet noted is noted,
-- badged and paid; one push a person for what this found (p_push).
create or replace function public.extended_marks_check(p_challenge uuid, p_push boolean default true)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges;
  pts boolean;
  r record;
  m numeric;
  b int;
  aid text;
  got numeric[];
  paid int;
  n int := 0;
begin
  if not coalesce((select marks_on from public.extended_config), false) then return 0; end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or not c.extended then return 0; end if;
  pts := public.extended_points(c);
  for r in
    select p.user_id, coalesce(p.goal_mi, public.extended_goal(c)) as goal,
           public.extended_total(c, p.user_id) as total
    from public.challenge_participants p
    where p.challenge_id = c.id
  loop
    got := '{}';
    paid := 0;
    for m in select x from public.extended_ladder(pts, r.goal) x where x <= r.total loop
      b := case when public.is_test_account(r.user_id) then 0 else public.extended_mark_bones(pts, m) end;
      insert into public.extended_marks (challenge_id, user_id, mark, earned_on, bones, pushed)
        values (c.id, r.user_id, m, public.soccer_today(r.user_id), b, not p_push)
        on conflict do nothing;
      continue when not found;
      n := n + 1;
      got := got || m;
      aid := case when pts then 'ext_pts_' else 'ext_mi_' end || m::bigint;
      insert into public.achievements (id, name, description, bones, sort_order)
        values (aid,
                public.extended_mark_words(pts, m) || case when pts then ' Move points' else '' end,
                'Reach ' || public.extended_mark_words(pts, m) || case when pts then ' Move points' else '' end || ' in a year challenge.',
                0, case when pts then 400 else 500 end + least(99, (select count(*)::int from public.extended_ladder(pts, m))))
        on conflict (id) do nothing;
      insert into public.user_achievements (user_id, achievement_id) values (r.user_id, aid) on conflict do nothing;
      if b > 0 then
        update public.profiles set bones_balance = bones_balance + b where id = r.user_id;
        insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
          values (r.user_id, 'extended_mark', 0, 0, b);
        paid := paid + b;
      end if;
    end loop;
    if p_push and cardinality(got) > 0 then
      perform public.extended_push(r.user_id, 'extended_mark',
        case when cardinality(got) = 1 then public.extended_mark_words(pts, got[1]) || ' badge!'
             else cardinality(got) || ' new badges!' end,
        case when cardinality(got) = 1 then 'You passed ' || public.extended_mark_words(pts, got[1])
             else 'You passed ' || (select string_agg(public.extended_mark_words(pts, g), ', ' order by g) from unnest(got) g) end
          || ' in ' || c.name || case when paid > 0 then '. +' || paid || ' Bones.' else '.' end,
        jsonb_build_object('challengeId', c.id));
      update public.extended_marks set pushed = true
        where challenge_id = c.id and user_id = r.user_id and mark = any(got);
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.extended_marks_check(uuid, boolean) from public, anon, authenticated;

-- Finishing (0534's) and the marks, everywhere extended_check runs (the card,
-- the hourly tick).
alter function public.extended_check(uuid) rename to extended_finish_check;
create or replace function public.extended_check(p_challenge uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
begin
  return public.extended_finish_check(p_challenge) + public.extended_marks_check(p_challenge, true);
end;
$$;
revoke execute on function public.extended_finish_check(uuid) from public, anon, authenticated;
revoke execute on function public.extended_check(uuid) from public, anon, authenticated;

-- The card: 0534's, plus the marks you have, the new ones, and what marks pay.
alter function public.extended_state(uuid) rename to extended_state_base;
create or replace function public.extended_state(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  out jsonb := public.extended_state_base(p_challenge);
  cfg public.extended_config;
begin
  if out is null then return null; end if;
  select * into cfg from public.extended_config;
  return out || jsonb_build_object(
    'marks_earned', (select coalesce(jsonb_agg(x.mark order by x.mark), '[]'::jsonb)
                     from public.extended_marks x where x.challenge_id = p_challenge and x.user_id = me),
    'marks_new', (select coalesce(jsonb_agg(jsonb_build_object('mark', x.mark, 'bones', x.bones) order by x.mark), '[]'::jsonb)
                  from public.extended_marks x where x.challenge_id = p_challenge and x.user_id = me and x.seen_at is null),
    'mark_bones', case when cfg.marks_on then cfg.mark_bones else 0 end,
    'million_bones', case when cfg.marks_on then cfg.million_bones else 0 end);
end;
$$;
revoke execute on function public.extended_state_base(uuid) from public, anon, authenticated;
revoke execute on function public.extended_state(uuid) from public, anon;
grant execute on function public.extended_state(uuid) to authenticated;

create or replace function public.extended_seen_marks(p_challenge uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.extended_marks set seen_at = now()
  where challenge_id = p_challenge and user_id = auth.uid() and seen_at is null;
$$;
revoke execute on function public.extended_seen_marks(uuid) from public, anon;
grant execute on function public.extended_seen_marks(uuid) to authenticated;

-- Admin → Fitness → Extended distance: the badges and their Bones.
create or replace function public.admin_extended_marks_overview()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'on', (select marks_on from public.extended_config),
    'mark_bones', (select mark_bones from public.extended_config),
    'million_bones', (select million_bones from public.extended_config),
    'badges', (select count(*) from public.extended_marks x where not public.is_test_account(x.user_id)),
    'people', (select count(distinct x.user_id) from public.extended_marks x where not public.is_test_account(x.user_id)),
    'bones', (select coalesce(sum(x.bones), 0) from public.extended_marks x),
    'week', (select count(*) from public.extended_marks x where x.created_at > now() - interval '7 days' and not public.is_test_account(x.user_id)),
    'seen', (select count(*) from public.extended_marks x where x.seen_at is not null and not public.is_test_account(x.user_id)));
end;
$$;
revoke execute on function public.admin_extended_marks_overview() from public, anon;
grant execute on function public.admin_extended_marks_overview() to authenticated;

create or replace function public.admin_set_extended_marks(p_on boolean, p_mark_bones int, p_million_bones int)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.extended_config set
    marks_on = coalesce(p_on, marks_on),
    mark_bones = coalesce(p_mark_bones, mark_bones),
    million_bones = coalesce(p_million_bones, million_bones)
  where id;
end;
$$;
revoke execute on function public.admin_set_extended_marks(boolean, int, int) from public, anon;
grant execute on function public.admin_set_extended_marks(boolean, int, int) to authenticated;

-- Marks already passed: awarded now, quietly (the card shows them once).
do $$
declare ch uuid;
begin
  for ch in select id from public.challenges where extended and now() < ends_at + interval '2 days' loop
    perform public.extended_marks_check(ch, false);
  end loop;
end $$;
