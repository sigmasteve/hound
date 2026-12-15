-- Rivalries, the second batch (Steve, Dec 2026: "Build the share card, live
-- scoreboard and pushes", after the marketing options: a rivalry gave people
-- a reason to join, not yet a reason to come back each day).
--
--   * Pushes (rivalry_push_due, every 30 minutes), through send-board-push
--     like the Move board's, at most one of each kind a person a day, in their
--     waking hours (daily_reasons_config's), never to test accounts, and each
--     person's Settings → Notifications → Rivalries
--     (profiles.alert_rivalry_push_enabled):
--       'rivalry_lead'   the lead changed: "UAB passed UGA" / "UGA took the
--                        lead", to everyone in the rivalry;
--       'rivalry_day'    the evening's standing at their 6 PM
--                        (rivalry_config.evening_hour): ahead and by how much,
--                        or how far behind and that every Move point counts;
--       'rivalry_final'  the result, once, in the two days after it ends.
--     A tap opens the rivalry ({type: 'rivalry', rivalryId}).
--   * The website's scoreboard: rivalry_public now carries each side's
--     average a member so far and the day, so houndchallenge.net/r/<code>
--     (and an invite's /j/ page) shows the live score. Averages only.
--   * The share card: rivalry_share hands a member their side's code (while
--     it's on), so the card's QR opens the team's page.

alter table public.rivalry_config
  add column if not exists push_lead boolean not null default true,
  add column if not exists push_evening boolean not null default true,
  add column if not exists push_final boolean not null default true,
  add column if not exists evening_hour int not null default 18 check (evening_hour between 9 and 20),
  -- A lead counts as changed once the new leader is this far ahead, so two
  -- sides level in the morning don't swap back and forth.
  add column if not exists lead_margin int not null default 150 check (lead_margin between 0 and 5000);

alter table public.profiles add column if not exists alert_rivalry_push_enabled boolean not null default true;

alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final'));

-- Who led at the last look, and when the lead last changed.
create table if not exists public.rivalry_push_state (
  rivalry_id uuid primary key references public.rivalries (id) on delete cascade,
  leader uuid references public.rivalry_sides (id) on delete set null,
  checked_at timestamptz not null default now(),
  changes int not null default 0
);
alter table public.rivalry_push_state enable row level security;

-- Who has been told the result (once a rivalry).
create table if not exists public.rivalry_final_sent (
  rivalry_id uuid not null references public.rivalries (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (rivalry_id, user_id)
);
alter table public.rivalry_final_sent enable row level security;

-- A rivalry push: the person's switch, their waking hours, one a kind a day.
create or replace function public.rivalry_push(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_reasons_config;
  local_now timestamp := public.board_local_now(p_user);
  hr int := extract(hour from local_now);
begin
  select * into c from public.daily_reasons_config;
  if public.is_test_account(p_user) then return false; end if;
  if not coalesce((select p.alert_rivalry_push_enabled from public.profiles p where p.id = p_user), false) then return false; end if;
  if hr < coalesce(c.push_from_hour, 9) or hr >= coalesce(c.push_to_hour, 20) then return false; end if;
  insert into public.daily_push_log (user_id, day, kind, title)
    values (p_user, local_now::date, p_kind, p_title)
    on conflict (user_id, day, kind) do nothing;
  if not found then return false; end if;
  begin
    perform net.http_post(
      url := public.edge_function_url('send-board-push'),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
        'Content-Type', 'application/json'),
      body := jsonb_build_object('recipient_id', p_user, 'title', p_title, 'body', p_body,
        'data', coalesce(p_data, '{}'::jsonb) || jsonb_build_object('type', 'rivalry', 'day', local_now::date, 'kind', p_kind)));
  exception when others then
    null;
  end;
  return true;
end;
$$;
revoke execute on function public.rivalry_push(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- "41,250" (for the pushes' words).
create or replace function public.rivalry_num(n numeric)
returns text
language sql
immutable
as $$ select to_char(round(coalesce(n, 0)), 'FM999,999,999'); $$;
revoke execute on function public.rivalry_num(numeric) from public, anon, authenticated;

-- The sides in order, best first, with their averages so far.
create or replace function public.rivalry_standing(p_rivalry uuid, p_day date)
returns table (side_id uuid, name text, total numeric, today numeric, members int, pos int)
language sql
stable
security definer set search_path = public
as $$
  select s.id, s.name, sc.total_avg, sc.today_avg, sc.members,
         (row_number() over (order by sc.total_avg desc, s.ord))::int
  from public.rivalry_sides s join public.rivalry_scores(p_rivalry, p_day) sc on sc.side_id = s.id
  where s.rivalry_id = p_rivalry;
$$;
revoke execute on function public.rivalry_standing(uuid, date) from public, anon, authenticated;

create or replace function public.rivalry_push_due()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  cfg public.rivalry_config;
  r record;
  st public.rivalry_push_state;
  top record;
  second record;
  m record;
  mine record;
  lead record;
  today date := (now() at time zone 'UTC')::date;
  last_day date;
  sent int := 0;
  v_title text;
  v_body text;
  v_scores text;
begin
  select * into cfg from public.rivalry_config;
  if not cfg.enabled then return 0; end if;

  for r in
    select * from public.rivalries x
    where x.cancelled_at is null and x.starts_on <= today and x.starts_on + x.days - 1 >= today - 2
  loop
    last_day := r.starts_on + r.days - 1;
    select * into top from public.rivalry_standing(r.id, least(today, last_day)) where pos = 1;
    select * into second from public.rivalry_standing(r.id, least(today, last_day)) where pos = 2;
    if top.side_id is null then continue; end if;
    select string_agg(x.name || ' ' || public.rivalry_num(x.total), ' · ' order by x.pos) into v_scores
      from public.rivalry_standing(r.id, least(today, last_day)) x;

    if today <= last_day then
      -- The lead changing hands.
      select * into st from public.rivalry_push_state where rivalry_id = r.id;
      if st.rivalry_id is null then
        insert into public.rivalry_push_state (rivalry_id, leader) values (r.id, case when top.total > 0 then top.side_id end);
      elsif top.total > 0 and top.total - coalesce(second.total, 0) >= cfg.lead_margin
            and st.leader is distinct from top.side_id then
        update public.rivalry_push_state set leader = top.side_id, checked_at = now(), changes = changes + 1 where rivalry_id = r.id;
        -- The first leader of the rivalry isn't news; a change is.
        if st.leader is not null and cfg.push_lead then
          for m in select rm.user_id, rm.side_id from public.rivalry_members rm where rm.rivalry_id = r.id loop
            if m.side_id = top.side_id then
              v_title := top.name || ' took the lead';
              v_body := r.name || ': ' || v_scores || ' a member. Keep it going.';
            else
              v_title := top.name || ' just took the lead';
              v_body := r.name || ': ' || v_scores || ' a member. A walk now helps '
                || (select s.name from public.rivalry_sides s where s.id = m.side_id) || '.';
            end if;
            if public.rivalry_push(m.user_id, 'rivalry_lead', v_title, v_body,
                                   jsonb_build_object('rivalryId', r.id)) then
              sent := sent + 1;
            end if;
          end loop;
        end if;
      end if;

      -- The evening's standing, at each member's evening hour.
      if cfg.push_evening and top.total > 0 then
        for m in
          select rm.user_id, rm.side_id from public.rivalry_members rm
          where rm.rivalry_id = r.id
            and extract(hour from public.board_local_now(rm.user_id)) = cfg.evening_hour
        loop
          select * into mine from public.rivalry_standing(r.id, today) x where x.side_id = m.side_id;
          select * into lead from public.rivalry_standing(r.id, today) x where x.pos = case when mine.pos = 1 then 2 else 1 end;
          if mine.pos = 1 then
            v_title := case when today = last_day then 'Last day! ' else '' end
              || mine.name || ' leads by ' || public.rivalry_num(mine.total - coalesce(lead.total, 0));
            v_body := 'Day ' || (today - r.starts_on + 1) || ' of ' || r.days || ' in ' || r.name
              || '. Your team averages ' || public.rivalry_num(mine.today) || ' today. Keep it.';
          else
            v_title := case when today = last_day then 'Last day! ' else '' end
              || mine.name || ' is ' || public.rivalry_num(lead.total - mine.total) || ' behind ' || lead.name;
            v_body := 'Day ' || (today - r.starts_on + 1) || ' of ' || r.days || ' in ' || r.name
              || '. Every Move point you add tonight counts for ' || mine.name || '.';
          end if;
          if public.rivalry_push(m.user_id, 'rivalry_day', v_title, v_body, jsonb_build_object('rivalryId', r.id)) then
            sent := sent + 1;
          end if;
        end loop;
      end if;
    elsif cfg.push_final then
      -- The result, once each, in the two days after the last.
      for m in
        select rm.user_id, rm.side_id from public.rivalry_members rm
        where rm.rivalry_id = r.id
          and not exists (select 1 from public.rivalry_final_sent f where f.rivalry_id = r.id and f.user_id = rm.user_id)
      loop
        v_title := case when top.total = coalesce(second.total, -1) then r.name || ' ended in a tie'
                        when m.side_id = top.side_id then top.name || ' won ' || r.name || '! 🏆'
                        else top.name || ' won ' || r.name end;
        v_body := 'Final, a member over ' || r.days || ' days: ' || v_scores || '.';
        if public.rivalry_push(m.user_id, 'rivalry_final', v_title, v_body, jsonb_build_object('rivalryId', r.id)) then
          insert into public.rivalry_final_sent (rivalry_id, user_id) values (r.id, m.user_id) on conflict do nothing;
          sent := sent + 1;
        end if;
      end loop;
    end if;
  end loop;
  return sent;
end;
$$;
revoke execute on function public.rivalry_push_due() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('hound-rivalry-push');
exception when others then null;
end $$;
select cron.schedule('hound-rivalry-push', '7,37 * * * *', $$ select public.rivalry_push_due(); $$);

-- ── The website's live scoreboard ──

create or replace function public.rivalry_public(p_code text, p_token text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  s public.rivalry_sides;
  i public.rivalry_invites;
  r public.rivalries;
  extra jsonb := '{}';
  today date := (now() at time zone 'UTC')::date;
begin
  if p_token is not null and p_token <> '' then
    select * into i from public.rivalry_invites where token = p_token;
    if i.id is null then return null; end if;
    update public.rivalry_invites set opened_at = coalesce(opened_at, now()) where id = i.id;
    select * into s from public.rivalry_sides where id = i.side_id;
    extra := jsonb_build_object('code', case when s.code_on then s.code end,
      'name', split_part(coalesce(i.name, ''), ' ', 1), 'joined', i.joined_at is not null);
  else
    select * into s from public.rivalry_sides where code = public.rivalry_norm_code(p_code) and code_on;
    if s.id is null then return null; end if;
    extra := jsonb_build_object('code', s.code);
  end if;
  select * into r from public.rivalries where id = s.rivalry_id;
  return public.rivalry_side_preview(s) || extra || jsonb_build_object(
    'side_id', s.id,
    'day', greatest(0, least(r.days, today - r.starts_on + 1)),
    'board', (select jsonb_agg(jsonb_build_object('id', x.side_id, 'name', x.name, 'total', x.total, 'today', x.today,
                                                  'members', x.members, 'color', (select color from public.rivalry_sides where id = x.side_id))
                               order by x.pos)
              from public.rivalry_standing(r.id, least(today, r.starts_on + r.days - 1)) x));
end;
$$;
revoke execute on function public.rivalry_public(text, text) from public;
grant execute on function public.rivalry_public(text, text) to anon, authenticated;

-- ── The share card ──

-- A member's side code to put on the card (while it's on).
create or replace function public.rivalry_share(p_rivalry uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('side_id', s.id, 'side', s.name, 'code', case when s.code_on then s.code end)
  from public.rivalry_members m join public.rivalry_sides s on s.id = m.side_id
  where m.rivalry_id = p_rivalry and m.user_id = auth.uid();
$$;
revoke execute on function public.rivalry_share(uuid) from public, anon;
grant execute on function public.rivalry_share(uuid) to authenticated;

create or replace function public.note_rivalry_share(p_rivalry uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.rivalry_events (rivalry_id, user_id, what) values (p_rivalry, auth.uid(), 'share');
end;
$$;
revoke execute on function public.note_rivalry_share(uuid) from public, anon;
grant execute on function public.note_rivalry_share(uuid) to authenticated;

alter table public.rivalry_events drop constraint if exists rivalry_events_what_check;
alter table public.rivalry_events add constraint rivalry_events_what_check check (what in (
  'page', 'fast_lane', 'fast_done', 'code_early', 'nudge', 'link_signin', 'leave', 'share'));

-- ── Admin ──

create or replace function public.admin_rivalry_engagement()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'config', (select jsonb_build_object('push_lead', c.push_lead, 'push_evening', c.push_evening, 'push_final', c.push_final,
                                         'evening_hour', c.evening_hour, 'lead_margin', c.lead_margin)
               from public.rivalry_config c),
    'pushes', coalesce((select jsonb_object_agg(kind, jsonb_build_object('sent', n, 'opened', o))
                        from (select l.kind, count(*) n, count(l.opened_at) o from public.daily_push_log l
                              where l.kind like 'rivalry_%' and l.day >= current_date - 30 group by l.kind) k), '{}'),
    'lead_changes', (select coalesce(sum(changes), 0) from public.rivalry_push_state),
    'shares', (select count(*) from public.rivalry_events where what = 'share'),
    'sharers', (select count(distinct user_id) from public.rivalry_events where what = 'share'),
    'push_off', (select count(*) from public.profiles p where not p.alert_rivalry_push_enabled and not coalesce(p.is_test, false)));
end;
$$;
revoke execute on function public.admin_rivalry_engagement() from public, anon;
grant execute on function public.admin_rivalry_engagement() to authenticated;

create or replace function public.admin_set_rivalry_pushes(p_lead boolean, p_evening boolean, p_final boolean, p_evening_hour int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'not authorized';
  end if;
  update public.rivalry_config
    set push_lead = coalesce(p_lead, push_lead), push_evening = coalesce(p_evening, push_evening),
        push_final = coalesce(p_final, push_final), evening_hour = coalesce(p_evening_hour, evening_hour), updated_at = now()
    where id;
  return public.admin_rivalry_engagement();
end;
$$;
revoke execute on function public.admin_set_rivalry_pushes(boolean, boolean, boolean, int) from public, anon;
grant execute on function public.admin_set_rivalry_pushes(boolean, boolean, boolean, int) to authenticated;
