-- 0519: pacts, the New Year pact first.
--
-- Steve, Dec 2026, from the Dec 28 competitor brief (Apple's 7 days in a row
-- in January): "I like the pact streak. I think it should be 7 days, entire
-- month, etc. Make it for new Year's but open enough to be used for any pact";
-- he picked "Any 7 in a row in January" on NY1-NY6 of the design canvas.
--
-- A pact is a row, not code: a name, its first and last day, when Pair
-- streaks starts offering "Make a pact", the day before it starts for one push,
-- and its stops, each a badge (achievements). New Year 2027 is the first row;
-- another pact (Valentine's, a summer one) is a new row and its badges.
--
-- No new streak. A pact is counted from the streaks Hound already keeps, each
-- on the person's own calendar day:
--   - your own Hound streak (0458: hound_streak_kept, a freeze row in
--     hound_streak_days), or
--   - any pair streak you're in (0439: pair_days, both of you; a day counts
--     once it's over for both, and today once both have done it).
-- A stop with `days` is that many days in a row inside the pact: a freeze
-- holds the count (it neither adds nor breaks), a miss starts it again. A stop
-- with no `days` is every day of the pact, from its first day or from the day
-- you joined Hound if that's later, so long as that's at least as many days as
-- the pact's shortest stop: a miss ends it, a freeze holds it.
--
--   pacts         the pact
--   pact_stops    its stops: how many days (null: every day) and the badge
--   pact_awards   who earned which stop, how (solo or pair), shown or not
--
-- Badges are awarded as the pact is read (pact_state, from the streak sheet and
-- Pair streaks) and by pact_claim, which the app calls with check_achievements
-- so a new badge is a toast like any other. One push the day before a pact
-- starts (pact_push_due, pg_cron hound-pacts), News and challenge invites'
-- switch, to people who opened Hound in the last 14 days. Pair streak asks
-- during a pact's ask window say "wants to make a <pact> with you".
-- Admin → Overview → Status → Hound streak shows the numbers
-- (admin_pact_overview) and the switches (admin_set_pact).
--
-- Run this once in the SQL Editor, after 0518.

create table if not exists public.pacts (
  id text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  name text not null check (length(btrim(name)) between 2 and 40),
  line text not null default '',
  theme text not null default 'newyear',
  starts_on date not null,
  ends_on date not null,
  ask_from date not null,
  push_on date,
  push_hour int not null default 11 check (push_hour between 9 and 19),
  enabled boolean not null default true,
  push_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366),
  check (ask_from <= starts_on)
);
alter table public.pacts enable row level security;
revoke all on public.pacts from anon, authenticated;

create table if not exists public.pact_stops (
  pact_id text not null references public.pacts (id) on delete cascade,
  achievement_id text not null references public.achievements (id),
  days int check (days is null or days between 2 and 366),
  primary key (pact_id, achievement_id)
);
alter table public.pact_stops enable row level security;
revoke all on public.pact_stops from anon, authenticated;

create table if not exists public.pact_awards (
  user_id uuid not null references public.profiles (id) on delete cascade,
  pact_id text not null references public.pacts (id) on delete cascade,
  achievement_id text not null references public.achievements (id),
  how text not null check (how in ('solo', 'pair')),
  pair_id uuid references public.pair_streaks (id) on delete set null,
  day date not null,
  at timestamptz not null default now(),
  shown_at timestamptz,
  primary key (user_id, achievement_id)
);
create index if not exists pact_awards_pact on public.pact_awards (pact_id);
alter table public.pact_awards enable row level security;
revoke all on public.pact_awards from anon, authenticated;

insert into public.achievements (id, name, description, bones, sort_order) values
  ('pact_ny27_7', 'New Year pact: 7 days', 'Keep your Hound streak, or a pair streak, 7 days in a row in January 2027.', 0, 160),
  ('pact_ny27_all', 'New Year pact: all of January', 'Keep it every day of January 2027, or every day since you joined.', 0, 161)
on conflict (id) do nothing;

insert into public.pacts (id, name, line, theme, starts_on, ends_on, ask_from, push_on, push_hour) values
  ('newyear2027', 'New Year pact', 'Start 2027 together', 'newyear', '2027-01-01', '2027-01-31', '2026-12-28', '2026-12-31', 11)
on conflict (id) do nothing;
insert into public.pact_stops (pact_id, achievement_id, days) values
  ('newyear2027', 'pact_ny27_7', 7),
  ('newyear2027', 'pact_ny27_all', null)
on conflict do nothing;

alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish',
  'pair_turn', 'pair_risk', 'league_line', 'league_result', 'pup_pass', 'pup_wave', 'pup_dare',
  'year_recap', 'sniff_pass', 'sniff_wave', 'sniff_dare', 'sniff_morning', 'hound_streak',
  'level_games', 'race_chased', 'race_chase_result', 'race_chase_held', 'pact'));

-- ── Counting ──

-- The day someone joined Hound, on their own calendar.
create or replace function public.pact_joined(p_user uuid)
returns date
language sql
stable
security definer set search_path = public
as $$
  select (p.created_at at time zone coalesce(nullif(p.time_zone, ''), 'America/New_York'))::date
  from public.profiles p where p.id = p_user;
$$;
revoke execute on function public.pact_joined(uuid) from public, anon, authenticated;

-- One day of someone's own Hound streak: 'kept', 'held' (a freeze), 'miss', or
-- 'open' (today, not kept yet).
create or replace function public.pact_solo_day(p_user uuid, p_day date, p_today date)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case
    when public.hound_streak_kept(p_user, p_day) is not null then 'kept'
    when p_day >= p_today then 'open'
    when exists (select 1 from public.hound_streak_days d where d.user_id = p_user and d.day = p_day and d.how = 'freeze') then 'held'
    else 'miss' end;
$$;
revoke execute on function public.pact_solo_day(uuid, date, date) from public, anon, authenticated;

-- One day of a pair: from pair_days once it's settled, else today live (both
-- done is kept; anything else is still open).
create or replace function public.pact_pair_day(p_pair uuid, p_day date)
returns text
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select case when d.a_done and d.b_done then 'kept' when d.kept then 'held' else 'miss' end
       from public.pair_days d where d.pair_id = p_pair and d.day = p_day),
    (select case
       when p.started_on is null or p_day < p.started_on then 'miss'
       when p.settled_through is not null and p_day <= p.settled_through then 'miss'
       when public.pair_done(p.a, p_day, p.goal_kind, p.goal_number) and public.pair_done(p.b, p_day, p.goal_kind, p.goal_number) then 'kept'
       when p.status = 'active' and p_day >= least(public.pair_today(p.a), public.pair_today(p.b)) - 1 then 'open'
       else 'miss' end
       from public.pair_streaks p where p.id = p_pair),
    'miss');
$$;
revoke execute on function public.pact_pair_day(uuid, date) from public, anon, authenticated;

-- Walks a run of days, oldest first: the run now, the best run, whether every
-- day from p_first on is kept or held, and how many days were kept.
create or replace function public.pact_walk(p_days text[], p_offset int)
returns jsonb
language plpgsql
immutable
as $$
declare
  run int := 0;
  best int := 0;
  kept int := 0;
  whole boolean := true;
  i int;
  st text;
begin
  for i in 1 .. coalesce(array_length(p_days, 1), 0) loop
    st := p_days[i];
    if st = 'kept' then
      run := run + 1;
      best := greatest(best, run);
      if i > p_offset then kept := kept + 1; end if;
    elsif st = 'miss' then
      run := 0;
      if i > p_offset then whole := false; end if;
    end if;
    -- 'held' and 'open' leave the run as it is.
  end loop;
  return jsonb_build_object('run', run, 'best', best, 'whole', whole, 'kept', kept);
end;
$$;
revoke execute on function public.pact_walk(text[], int) from public, anon, authenticated;

-- Someone's progress on a pact, and the stops it earns them (awarded here).
create or replace function public.pact_progress(p_user uuid, p_pact text, p_award boolean default true)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  k public.pacts;
  today date := public.hound_streak_today(p_user);
  last date;
  first_me date;
  min_days int;
  solo text[] := '{}';
  pd text[];
  d date;
  sw jsonb;
  pw jsonb;
  pairs jsonb := '[]'::jsonb;
  pr record;
  st record;
  first_pair date;
  can_all boolean;
  earned boolean;
  how text;
  via uuid;
begin
  select * into k from public.pacts where id = p_pact;
  if not found then return null; end if;
  select min(s.days) into min_days from public.pact_stops s where s.pact_id = p_pact and s.days is not null;
  min_days := coalesce(min_days, 1);
  last := least(k.ends_on, today);
  first_me := greatest(k.starts_on, coalesce(public.pact_joined(p_user), k.starts_on));

  if today >= k.starts_on then
    d := k.starts_on;
    while d <= last loop
      solo := solo || public.pact_solo_day(p_user, d, today);
      d := d + 1;
    end loop;
  end if;
  sw := public.pact_walk(solo, first_me - k.starts_on);
  sw := sw || jsonb_build_object('days', to_jsonb(solo),
    'all_ok', (sw->>'whole')::boolean and k.ends_on - first_me + 1 >= min_days,
    'first', first_me);

  for pr in
    select p.id, case when p.a = p_user then p.b else p.a end as friend
    from public.pair_streaks p
    where (p.a = p_user or p.b = p_user) and p.started_on is not null and p.started_on <= k.ends_on
      and (p.status = 'active' or (p.status = 'ended' and p.ended_at::date >= k.starts_on))
    order by p.status = 'active' desc, p.started_on
  loop
    pd := '{}';
    if today >= k.starts_on then
      d := k.starts_on;
      while d <= last loop
        pd := pd || public.pact_pair_day(pr.id, d);
        d := d + 1;
      end loop;
    end if;
    first_pair := greatest(first_me, k.starts_on, coalesce(public.pact_joined(pr.friend), k.starts_on));
    pw := public.pact_walk(pd, first_pair - k.starts_on);
    pairs := pairs || jsonb_build_object(
      'id', pr.id,
      'friend', pr.friend,
      'name', (select coalesce(nullif(btrim(f.name), ''), f.username, 'Friend') from public.profiles f where f.id = pr.friend),
      'days', to_jsonb(pd),
      'run', pw->'run', 'best', pw->'best', 'kept', pw->'kept',
      'first', first_pair,
      'all_ok', (pw->>'whole')::boolean and k.ends_on - first_pair + 1 >= min_days);
  end loop;

  -- The stops.
  if p_award and k.enabled and today >= k.starts_on and not public.is_test_account(p_user) then
    for st in select s.achievement_id, s.days from public.pact_stops s where s.pact_id = p_pact loop
      continue when exists (select 1 from public.pact_awards a where a.user_id = p_user and a.achievement_id = st.achievement_id);
      earned := false; how := null; via := null;
      if st.days is not null then
        if (sw->>'best')::int >= st.days then earned := true; how := 'solo'; end if;
        if not earned then
          select (x->>'id')::uuid into via from jsonb_array_elements(pairs) x where (x->>'best')::int >= st.days limit 1;
          if via is not null then earned := true; how := 'pair'; end if;
        end if;
      else
        -- Every day: only once the last day is in (kept, or held by a freeze).
        if today >= k.ends_on then
          can_all := (sw->>'all_ok')::boolean and solo[k.ends_on - k.starts_on + 1] in ('kept', 'held');
          if can_all then earned := true; how := 'solo'; end if;
          if not earned then
            select (x->>'id')::uuid into via from jsonb_array_elements(pairs) x
              where (x->>'all_ok')::boolean and x->'days'->>(k.ends_on - k.starts_on) in ('kept', 'held') limit 1;
            if via is not null then earned := true; how := 'pair'; end if;
          end if;
        end if;
      end if;
      if earned then
        insert into public.pact_awards (user_id, pact_id, achievement_id, how, pair_id, day)
          values (p_user, p_pact, st.achievement_id, how, via, today)
          on conflict do nothing;
        insert into public.user_achievements (user_id, achievement_id) values (p_user, st.achievement_id)
          on conflict do nothing;
      end if;
    end loop;
  end if;

  return jsonb_build_object('solo', sw, 'pairs', pairs);
end;
$$;
revoke execute on function public.pact_progress(uuid, text, boolean) from public, anon, authenticated;

-- The pact showing now for someone: from its ask day to a week after it ends.
create or replace function public.pact_current(p_user uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select k.id from public.pacts k
  where k.enabled and public.hound_streak_today(p_user) between k.ask_from and k.ends_on + 7
  order by k.starts_on limit 1;
$$;
revoke execute on function public.pact_current(uuid) from public, anon, authenticated;

-- For the streak sheet and Pair streaks: the pact, its stops (earned or not),
-- and your progress on your own and with each pair.
create or replace function public.pact_state()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_id text;
  k public.pacts;
  today date;
  prog jsonb;
  pid uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  v_id := public.pact_current(me);
  if v_id is null then return jsonb_build_object('pact', null); end if;
  select * into k from public.pacts where id = v_id;
  today := public.hound_streak_today(me);
  if today >= k.starts_on then
    if exists (select 1 from public.hound_streaks where user_id = me) then
      perform public.hound_streak_settle(me);
    end if;
    for pid in select p.id from public.pair_streaks p where (p.a = me or p.b = me) and p.status = 'active' loop
      perform public.pair_settle(pid);
    end loop;
  end if;
  prog := public.pact_progress(me, v_id, true);
  return jsonb_build_object(
    'pact', jsonb_build_object(
      'id', k.id, 'name', k.name, 'line', k.line, 'theme', k.theme,
      'starts_on', k.starts_on, 'ends_on', k.ends_on, 'ask_from', k.ask_from),
    'today', today,
    -- Asking a friend still makes sense while 7 days can fit before the end.
    'asking', today between k.ask_from and k.ends_on - coalesce((select min(s.days) from public.pact_stops s where s.pact_id = k.id and s.days is not null), 1) + 1,
    'stops', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', s.achievement_id,
          'days', s.days,
          'name', a.name,
          'earned', w.achievement_id is not null,
          'how', w.how,
          'earned_on', w.day)
        order by s.days nulls last)
      from public.pact_stops s
      join public.achievements a on a.id = s.achievement_id
      left join public.pact_awards w on w.user_id = me and w.achievement_id = s.achievement_id
      where s.pact_id = k.id), '[]'::jsonb),
    'solo', prog->'solo',
    'pairs', prog->'pairs');
end;
$$;
revoke execute on function public.pact_state() from public, anon;
grant execute on function public.pact_state() to authenticated;

-- Badges earned and not yet shown, for the app's achievement toasts; marks
-- them shown. Counts first, so a stop reached since the last read is in.
create or replace function public.pact_claim()
returns table (achievement_id text, name text, bones int)
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_id text;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  v_id := public.pact_current(me);
  if v_id is not null then
    perform public.pact_progress(me, v_id, true);
  end if;
  return query
    with s as (
      update public.pact_awards w set shown_at = now()
      where w.user_id = me and w.shown_at is null
      returning w.achievement_id
    )
    select a.id, a.name, a.bones from s join public.achievements a on a.id = s.achievement_id
    order by a.sort_order;
end;
$$;
revoke execute on function public.pact_claim() from public, anon;
grant execute on function public.pact_claim() to authenticated;

-- ── The ask ──

-- 0452's pair_invite, the same but for the push's words while a pact is
-- asking: "Sam wants to make a New Year pact with you".
create or replace function public.pair_invite(p_friend uuid, p_kind text default 'own', p_number int default null, p_matched boolean default false)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.pair_config;
  v_id uuid;
  my_name text;
  pact text;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.pair_config;
  if not c.enabled then raise exception 'Pair streaks are off right now.'; end if;
  if p_friend is null or p_friend = me then raise exception 'Pick a friend.'; end if;
  if p_kind not in ('own', 'number', 'fast') then raise exception 'Pick a goal.'; end if;
  if p_kind = 'number' and (p_number is null or p_number not between 1000 and 100000) then
    raise exception 'Pick a number of Move points.';
  end if;
  if not exists (select 1 from public.friendships f where f.status = 'accepted'
                   and ((f.requester_id = me and f.recipient_id = p_friend) or (f.recipient_id = me and f.requester_id = p_friend))) then
    raise exception 'You can pair up with friends only.';
  end if;
  if exists (select 1 from public.pair_streaks p where p.status in ('invited', 'active')
               and least(p.a, p.b) = least(me, p_friend) and greatest(p.a, p.b) = greatest(me, p_friend)) then
    raise exception 'You two already have a pair streak.';
  end if;
  if (select count(*) from public.pair_streaks p where p.status in ('invited', 'active') and (p.a = me or p.b = me)) >= c.max_pairs then
    raise exception 'That''s the most pairs at once (%). End one to start another.', c.max_pairs;
  end if;
  insert into public.pair_streaks (a, b, goal_kind, goal_number, matched)
    values (me, p_friend, p_kind, case when p_kind = 'number' then p_number end, coalesce(p_matched, false))
    returning id into v_id;
  select coalesce(nullif(btrim(name), ''), username, 'A friend') into my_name from public.profiles where id = me;
  select k.name into pact from public.pacts k
    where k.enabled and public.hound_streak_today(me) between k.ask_from and k.ends_on - 6
    order by k.starts_on limit 1;
  perform public.pair_push(p_friend, null,
    case when pact is not null then my_name || ' wants to make a ' || pact || ' with you 🔥'
         else my_name || ' wants a pair streak with you 🔥' end,
    case p_kind when 'fast' then 'Finish your fast each day, both of you, and the streak grows.'
                when 'number' then 'Both reach ' || to_char(p_number, 'FM999,999') || ' Move points a day, and the streak grows.'
                else 'Both hit your own Move goal each day, and the streak grows.' end
    || case when pact is not null then ' 7 days in a row earns you both the badge.' else '' end
    || case when p_matched then ' Hound matched you: you keep going on the same days.' else '' end);
  return jsonb_build_object('id', v_id);
end;
$$;
revoke execute on function public.pair_invite(uuid, text, int, boolean) from public, anon;
grant execute on function public.pair_invite(uuid, text, int, boolean) to authenticated;

-- ── The push the day before ──

create or replace function public.pact_push_due()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  k public.pacts;
  r record;
  n int := 0;
  local_now timestamp;
  friend_name text;
  v_title text;
  v_body text;
  v_data jsonb;
begin
  for k in select * from public.pacts where enabled and push_enabled and push_on is not null
             and push_on between current_date - 1 and current_date + 1 loop
    for r in
      select p.id from public.profiles p
      where not coalesce(p.is_test, false)
        and coalesce(p.alert_news_push_enabled, true)
        and p.last_active_at > now() - interval '14 days'
        and exists (select 1 from public.device_push_tokens t where t.user_id = p.id)
        and not exists (select 1 from public.daily_push_log l where l.user_id = p.id and l.kind = 'pact' and l.day = k.push_on)
    loop
      local_now := public.board_local_now(r.id);
      continue when local_now::date <> k.push_on;
      continue when extract(hour from local_now) < k.push_hour or extract(hour from local_now) >= 20;
      select coalesce(nullif(btrim(f.name), ''), f.username, 'your friend') into friend_name
        from public.pair_streaks ps
        join public.profiles f on f.id = case when ps.a = r.id then ps.b else ps.a end
        where ps.status = 'active' and (ps.a = r.id or ps.b = r.id)
        order by ps.streak desc limit 1;
      v_title := k.name || ' starts tomorrow';
      if friend_name is not null then
        v_body := 'Your pact with ' || friend_name || ' starts tomorrow. 7 days in a row, both of you, and you both get the badge.';
        v_data := jsonb_build_object('type', 'pair', 'kind', 'pact', 'day', k.push_on, 'pact', k.id);
      else
        v_body := 'Keep your streak 7 days in a row from tomorrow for the badge. Make it a pact with a friend?';
        v_data := jsonb_build_object('type', 'hound_streak', 'kind', 'pact', 'day', k.push_on, 'pact', k.id);
      end if;
      insert into public.daily_push_log (user_id, day, kind, title) values (r.id, k.push_on, 'pact', v_title)
        on conflict (user_id, day, kind) do nothing;
      continue when not found;
      begin
        perform net.http_post(
          url := public.edge_function_url('send-board-push'),
          headers := jsonb_build_object(
            'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
            'Content-Type', 'application/json'),
          body := jsonb_build_object('recipient_id', r.id, 'title', v_title, 'body', v_body, 'data', v_data));
      exception when others then
        null;
      end;
      n := n + 1;
    end loop;
  end loop;
  return n;
end;
$$;
revoke execute on function public.pact_push_due() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'hound-pacts';
    perform cron.schedule('hound-pacts', '9,39 * * * *', 'select public.pact_push_due();');
  end if;
end $$;

-- ── Admin ──

create or replace function public.admin_pact_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', k.id, 'name', k.name, 'starts_on', k.starts_on, 'ends_on', k.ends_on, 'ask_from', k.ask_from,
        'push_on', k.push_on, 'enabled', k.enabled, 'push_enabled', k.push_enabled,
        'stops', (select coalesce(jsonb_agg(jsonb_build_object(
              'id', s.achievement_id, 'days', s.days, 'name', a.name,
              'solo', (select count(*) from public.pact_awards w where w.achievement_id = s.achievement_id and w.how = 'solo'),
              'pair', (select count(*) from public.pact_awards w where w.achievement_id = s.achievement_id and w.how = 'pair'))
            order by s.days nulls last), '[]'::jsonb)
          from public.pact_stops s join public.achievements a on a.id = s.achievement_id where s.pact_id = k.id),
        'asked', (select count(*) from public.pair_streaks p
                  where p.created_at >= k.ask_from::timestamp and p.created_at < (k.ends_on + 1)::timestamp
                    and not public.is_test_account(p.a)),
        'accepted', (select count(*) from public.pair_streaks p
                     where p.created_at >= k.ask_from::timestamp and p.created_at < (k.ends_on + 1)::timestamp
                       and p.accepted_at is not null and not public.is_test_account(p.a)),
        'pushed', (select count(*) from public.daily_push_log l where l.kind = 'pact' and l.day = k.push_on),
        'opened', (select count(*) from public.daily_push_log l where l.kind = 'pact' and l.day = k.push_on and l.opened_at is not null))
      order by k.starts_on desc)
    from public.pacts k), '[]'::jsonb);
end;
$$;
revoke execute on function public.admin_pact_overview() from public, anon;
grant execute on function public.admin_pact_overview() to authenticated;

create or replace function public.admin_set_pact(p_id text, p_enabled boolean default null, p_push boolean default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.pacts set enabled = coalesce(p_enabled, enabled), push_enabled = coalesce(p_push, push_enabled)
    where id = p_id;
end;
$$;
revoke execute on function public.admin_set_pact(text, boolean, boolean) from public, anon;
grant execute on function public.admin_set_pact(text, boolean, boolean) to authenticated;
