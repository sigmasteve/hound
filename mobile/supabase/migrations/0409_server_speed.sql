-- 0409: Admin → Overview → Status → Server speed (Steve, Dec 2026: "build the
-- Server speed fold on Admin", after 0408 and the question "how would I know
-- it's working"). The app's busiest calls, grouped (opening, step sync,
-- workout sync, settling scores, the Clubs tab's badge, a few screens), from
-- pg_stat_statements since its last reset, each set against a saved "before":
-- the export Steve sent on Dec 14 is the first one, and "Reset and save as
-- before" saves the numbers as they stand and starts counting again. And a
-- check that a step sync keeping the day's Move points (0408) never leaves a
-- day wrong: recent Move points challenge days, saved against worked out now.
--
-- Run this once, after 0408, in the SQL Editor.

create table if not exists public.server_speed_snaps (
  id bigserial primary key,
  taken_at timestamptz not null default now(),
  label text not null,
  -- When the counts in it began (pg_stat_statements' last reset).
  since timestamptz,
  groups jsonb not null
);
alter table public.server_speed_snaps enable row level security;

-- The groups: a key, its label and what its statements look like. The
-- opening update is today's app's one profile write (the launch report sends
-- app_build and last_active_at together; older apps wrote them separately).
create or replace function public.server_speed_defs()
returns table (key text, label text, pat text[], ord int)
language sql
immutable
as $$
  values
    ('open', 'Opening Hound (profile update)', array['%UPDATE "public"."profiles"%"app_build"%', '%"last_active_at"%'], 1),
    ('steps', 'Step sync', array['%INTO "public"."progress_snapshots"%'], 2),
    ('workouts', 'Workout sync', array['%INTO "public"."workout_history"%'], 3),
    ('settle', 'Settling scores', array['%"settle_challenge_score"(%'], 4),
    ('badge', 'Clubs tab badge', array['%"clubs_badge"(%'], 5),
    ('bonus', 'Daily bonus', array['%"claim_daily_bonus"(%'], 6),
    ('board', 'Move board check-in', array['%"move_checkin_state"(%'], 7),
    ('move', 'Move screen', array['%"my_move"(%'], 8),
    ('golf', 'Golf''s view', array['%"golf_view"(%'], 9),
    ('checklist', 'Checklist check-ins', array['%INTO "public"."checklist_checkins"%'], 10)
$$;
revoke execute on function public.server_speed_defs() from public, anon, authenticated;

-- The groups as they stand: calls, the average and longest call (ms) and the
-- total (s), for the app's own calls (the authenticated role). Null when
-- pg_stat_statements can't be read.
create or replace function public.server_speed_now()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  out jsonb;
begin
  begin
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object(
          'key', d.key, 'label', d.label,
          'calls', coalesce(g.calls, 0),
          'avg_ms', case when coalesce(g.calls, 0) > 0 then round((g.total / g.calls)::numeric, 1) else null end,
          'max_ms', round(coalesce(g.mx, 0)::numeric),
          'total_s', round((coalesce(g.total, 0) / 1000)::numeric, 1))
        order by d.ord), '[]'::jsonb)
      from public.server_speed_defs() d
      left join lateral (
        select sum(s.calls)::bigint as calls, sum(s.total_exec_time) as total, max(s.max_exec_time) as mx
        from extensions.pg_stat_statements s
        where s.userid = 'authenticated'::regrole
          and s.query like all (d.pat)
      ) g on true
    $q$ into out;
  exception when others then
    return null;
  end;
  return out;
end;
$$;
revoke execute on function public.server_speed_now() from public, anon, authenticated;

create or replace function public.server_speed_since()
returns timestamptz
language plpgsql
security definer set search_path = public
as $$
declare
  t timestamptz;
begin
  begin
    execute 'select stats_reset from extensions.pg_stat_statements_info' into t;
  exception when others then
    return null;
  end;
  return t;
end;
$$;
revoke execute on function public.server_speed_since() from public, anon, authenticated;

-- The first "before": Steve's export (Dec 14, counted from mid-September).
insert into public.server_speed_snaps (taken_at, label, since, groups)
select '2026-12-14 19:00:00+00', 'Your export, Dec 14', '2026-09-15 13:25:00+00', '[
  {"key":"open","label":"Opening Hound (profile update)","calls":4144,"avg_ms":10.7,"max_ms":593,"total_s":44.2},
  {"key":"steps","label":"Step sync","calls":343494,"avg_ms":21.3,"max_ms":2420,"total_s":7304.5},
  {"key":"workouts","label":"Workout sync","calls":21433,"avg_ms":76.5,"max_ms":4058,"total_s":1639.6},
  {"key":"settle","label":"Settling scores","calls":74012,"avg_ms":9.5,"max_ms":2665,"total_s":701.0},
  {"key":"badge","label":"Clubs tab badge","calls":28693,"avg_ms":22.2,"max_ms":1691,"total_s":636.2},
  {"key":"bonus","label":"Daily bonus","calls":22028,"avg_ms":77.9,"max_ms":7711,"total_s":1716.8},
  {"key":"board","label":"Move board check-in","calls":2592,"avg_ms":180.0,"max_ms":696,"total_s":466.6},
  {"key":"move","label":"Move screen","calls":5874,"avg_ms":92.7,"max_ms":774,"total_s":544.7},
  {"key":"golf","label":"Golf''s view","calls":8714,"avg_ms":86.4,"max_ms":895,"total_s":752.8},
  {"key":"checklist","label":"Checklist check-ins","calls":29360,"avg_ms":30.4,"max_ms":3027,"total_s":891.9}
]'::jsonb
where not exists (select 1 from public.server_speed_snaps);

-- Recent Move points days (the last two, up to 200, test accounts left out):
-- the Move points saved against worked out now.
create or replace function public.server_speed_move_check()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with recent as (
    select ps.user_id, ps.day, ps.move_pts, c.name as challenge,
      public.move_points_day(ps.user_id, ps.day) as now_pts
    from public.progress_snapshots ps
    join public.challenges c on c.id = ps.challenge_id and c.counts = 'move'
    join public.profiles p on p.id = ps.user_id and not coalesce(p.is_test, false)
    where ps.day >= current_date - 1 and ps.move_pts is not null
    order by ps.day desc, ps.user_id
    limit 200
  )
  select jsonb_build_object(
    'checked', (select count(*) from recent),
    'differ', (select count(*) from recent where move_pts <> now_pts),
    'examples', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(p.name, p.username), 'challenge', r.challenge, 'day', r.day,
               'saved', r.move_pts, 'now', r.now_pts))
      from (select * from recent where move_pts <> now_pts limit 5) r
      join public.profiles p on p.id = r.user_id
    ), '[]'::jsonb));
$$;
revoke execute on function public.server_speed_move_check() from public, anon, authenticated;

create or replace function public.admin_server_speed()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  now_groups jsonb;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  now_groups := public.server_speed_now();
  return jsonb_build_object(
    'available', now_groups is not null,
    'since', public.server_speed_since(),
    'groups', coalesce(now_groups, '[]'::jsonb),
    'before', (select jsonb_build_object('label', s.label, 'taken_at', s.taken_at, 'since', s.since, 'groups', s.groups)
               from public.server_speed_snaps s order by s.taken_at desc, s.id desc limit 1),
    'move_check', public.server_speed_move_check()
  );
end;
$$;
revoke execute on function public.admin_server_speed() from public, anon;
grant execute on function public.admin_server_speed() to authenticated;

-- Save the numbers as they stand as the "before", then start counting again.
create or replace function public.admin_server_speed_reset()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  now_groups jsonb;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  now_groups := public.server_speed_now();
  if now_groups is null then
    raise exception 'The server''s query counts can''t be read here.';
  end if;
  insert into public.server_speed_snaps (label, since, groups)
    values ('Before ' || to_char(now() at time zone 'utc', 'Mon FMDD'), public.server_speed_since(), now_groups);
  begin
    execute 'select extensions.pg_stat_statements_reset()';
  exception when others then
    raise exception 'The counts couldn''t be reset here (%). Use Reset report in Supabase''s Query Performance.', sqlerrm;
  end;
  return public.admin_server_speed();
end;
$$;
revoke execute on function public.admin_server_speed_reset() from public, anon;
grant execute on function public.admin_server_speed_reset() to authenticated;
