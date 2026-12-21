-- 0454: a fast started while Hound couldn't reach its server keeps the
-- start the person tapped, however late the phone syncs it.
--
-- Dec 2026, an Android user, twice: "the app forgetting I started the fast
-- the night before". With offline mode on, a start tapped while the phone
-- counted itself offline waits in the outbox (0271) and the screen shows it
-- running. The phone sends it the next time Hound is in front, often the
-- morning after. offline_apply ran it through fasting_start, whose rule is
-- "up to 12 hours back" from now, so a start tapped at 8 PM and sent at
-- 8:30 AM was turned down and the fast disappeared from the phone.
--
-- Now the 12 hours are counted back from when it was tapped (p_done_at, the
-- phone's own time, never later than now), and a start tapped up to 2 days
-- ago still syncs. The other rules are fasting_begin's: one open fast, never
-- over a fast already ended.

create or replace function public.fasting_start_offline(p_plan_hours int, p_started_at timestamptz, p_done_at timestamptz)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  tapped timestamptz := least(coalesce(p_done_at, now()), now());
  st timestamptz;
  fid uuid;
begin
  perform public.fasting_require_ok(me);
  st := coalesce(p_started_at, tapped);
  -- Within 12 hours of now: exactly as a start sent straight away.
  if st >= now() - interval '12 hours' then
    fid := public.fasting_begin(me, p_plan_hours, st, null);
    return jsonb_build_object('fast_id', fid, 'pack_id', null);
  end if;
  if p_plan_hours is null or p_plan_hours < 12 or p_plan_hours > 24 then
    raise exception 'A plan is 12 to 24 hours.';
  end if;
  if tapped < now() - interval '2 days' then
    raise exception 'That fast''s start waited too long on the phone to sync.';
  end if;
  if st > tapped + interval '1 minute' or st < tapped - interval '12 hours' then
    raise exception 'You can start a fast up to 12 hours back.';
  end if;
  if exists (select 1 from public.fasts f where f.user_id = me and f.ended_at is null) then
    raise exception 'You''re already fasting.';
  end if;
  if exists (select 1 from public.fasts f where f.user_id = me and f.ended_at > st) then
    raise exception 'That''s before your last fast ended.';
  end if;
  insert into public.fasts (user_id, goal_hours, started_at, pack_id)
    values (me, p_plan_hours, st, null) returning fasts.id into fid;
  update public.fasting_profiles set plan_hours = p_plan_hours, updated_at = now() where user_id = me;
  return jsonb_build_object('fast_id', fid, 'pack_id', null);
end;
$$;
revoke execute on function public.fasting_start_offline(int, timestamptz, timestamptz) from public, anon, authenticated;

-- 0271's, with fasting_start going through fasting_start_offline.
create or replace function public.offline_apply(p_client_id uuid, p_op text, p_args jsonb, p_done_at timestamptz default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  prior jsonb;
  res jsonb;
  a jsonb := coalesce(p_args, '{}'::jsonb);
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_client_id is null then
    raise exception 'Missing id.';
  end if;
  -- One at a time per id, so two sends at once can't both apply it.
  perform pg_advisory_xact_lock(hashtext('client_op:' || me::text || ':' || p_client_id::text));
  select c.result into prior from public.client_ops c where c.user_id = me and c.client_id = p_client_id;
  if found then
    return coalesce(prior, '{}'::jsonb) || jsonb_build_object('repeat', true);
  end if;

  begin
    res := case p_op
      when 'move_offline_session' then public.move_offline_session(
        a ->> 'kind', a ->> 'ref', (a ->> 'started_at')::timestamptz, (a ->> 'ended_at')::timestamptz,
        (a ->> 'minutes')::int, coalesce((a ->> 'hard')::boolean, false), a -> 'sets', (a ->> 'local_date')::date)
      when 'log_workout' then public.log_workout(
        a ->> 'type', (a ->> 'minutes')::int, (a ->> 'ended_at')::timestamptz, (a ->> 'phone_steps')::int)
      when 'fasting_start' then public.fasting_start_offline(
        (a ->> 'plan_hours')::int, (a ->> 'started_at')::timestamptz, p_done_at)
      when 'fasting_end' then public.fasting_end((a ->> 'local_date')::date, (a ->> 'ended_at')::timestamptz)
      when 'log_water' then jsonb_build_object('id', public.log_water((a ->> 'day')::date, (a ->> 'ml')::int))
    end;
    if res is null and p_op not in ('move_offline_session', 'log_workout', 'fasting_start', 'fasting_end', 'log_water') then
      raise exception 'Unknown op %.', p_op;
    end if;
  exception when others then
    insert into public.client_op_failures (user_id, client_id, op, message, done_at)
      values (me, p_client_id, coalesce(p_op, '?'), left(sqlerrm, 300), p_done_at);
    return jsonb_build_object('error', sqlerrm);
  end;

  insert into public.client_ops (user_id, client_id, op, done_at, result)
    values (me, p_client_id, p_op, p_done_at, coalesce(res, '{}'::jsonb));
  return coalesce(res, '{}'::jsonb);
end;
$$;
revoke execute on function public.offline_apply(uuid, text, jsonb, timestamptz) from public, anon;
grant execute on function public.offline_apply(uuid, text, jsonb, timestamptz) to authenticated;
