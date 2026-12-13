-- 0397: Bone Pile, kinder when stuck (Steve, Dec 2026: his mom and daughter
-- "couldnt get through half of the Hard without using 3-4 golden bones";
-- "build the free reshuffle and Golden Bone counts").
--
--   free shuffle    when no pair is left on the pile, a free shuffle
--                   (bone_shuffle 'free'), up to bone_config.free_shuffles a
--                   pile (1; Admin's, 0 to 5). Golden Bones are for time.
--   Golden counts   each Golden Bone notes why: stuck with no pair, or for
--                   the time (bone_runs.golden_stuck / golden_time); Admin's
--                   card shows them with the free shuffles used.
--   the clocks      Hard is 8 minutes (bone_config.time_s 480) and a Golden
--                   Bone (and a friend's Dig) +45 s (golden_s), where Admin
--                   hadn't changed them from 6 minutes and 30 s.
--
-- Run this once, after 0396, in the SQL Editor.

alter table public.bone_runs add column if not exists free_used int not null default 0;
alter table public.bone_runs add column if not exists golden_stuck int not null default 0;
alter table public.bone_runs add column if not exists golden_time int not null default 0;
alter table public.bone_config add column if not exists free_shuffles int not null default 1 check (free_shuffles between 0 and 5);
alter table public.bone_config alter column time_s set default 480;
alter table public.bone_config alter column golden_s set default 45;
update public.bone_config set time_s = 480 where id and time_s = 360;
update public.bone_config set golden_s = 45 where id and golden_s = 30;

-- A free shuffle when stuck, and each Golden Bone notes why (a friend's Dig
-- still counts on the clock as it's used, 0396).
create or replace function public.bone_shuffle(p_run bigint, p_moves jsonb, p_kind text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.bone_runs := public.bone_open_run(p_run);
  prices int[] := (select c.golden_prices from public.bone_config c where c.id);
  rp record;
  bag jsonb;
  dig int := coalesce((r.used ->> 'dig')::int, 0);
  v_gift_used int := r.gift_used;
  v_golden int := r.golden;
  v_golden_bones int := r.golden_bones;
  price int;
  balance int;
  v_faces int[];
  v_time int;
  v_free int := r.free_used;
  v_gstuck int := r.golden_stuck;
  v_gtime int := r.golden_time;
  v_stuck boolean;
  v_free_max int := (select c.free_shuffles from public.bone_config c where c.id);
begin
  if p_kind is null or p_kind not in ('dig', 'golden', 'free') then
    raise exception 'A Dig, a Golden Bone or a free shuffle.';
  end if;
  select * into rp from public.bone_replay(r, p_moves);
  perform public.bone_check_times(r, rp.last_t, public.bone_limit_s(r, rp.n_zoomies));
  perform public.bone_check_bag(r, rp.n_sniff, rp.n_fetch, rp.n_rewind, rp.n_zoomies);
  -- Stuck: no free pair on the pile as it stands.
  v_stuck := public.bone_free_pair(public.bone_keys(r.shape), r.faces, rp.removed) is null;
  if p_kind = 'free' then
    -- A free shuffle when no pair is left (0396), up to free_shuffles a pile.
    if not v_stuck then
      raise exception 'There''s still a pair to match.';
    end if;
    if v_free >= coalesce(v_free_max, 0) then
      raise exception 'No free shuffles left on this pile.';
    end if;
    v_free := v_free + 1;
  elsif p_kind = 'dig' then
    if r.gift_digs > r.gift_used then
      v_gift_used := v_gift_used + 1;
    else
      bag := public.bone_bag(r.user_id, r.day, r.id);
      if dig >= (bag ->> 'dig')::int then
        raise exception 'No Digs left today.';
      end if;
      dig := dig + 1;
    end if;
  else
    if r.golden >= coalesce(array_length(prices, 1), 0) then
      raise exception 'No more Golden Bones this pile.';
    end if;
    price := prices[r.golden + 1];
    select p.bones_balance into balance from public.profiles p where p.id = r.user_id for update;
    if coalesce(balance, 0) < price then
      raise exception 'Not enough Bones.';
    end if;
    update public.profiles set bones_balance = bones_balance - price where id = r.user_id;
    balance := balance - price;
    v_golden := v_golden + 1;
    v_golden_bones := v_golden_bones + price;
    -- Why it was bought: stuck with no pair, or for the time.
    if v_stuck then v_gstuck := v_gstuck + 1; else v_gtime := v_gtime + 1; end if;
  end if;
  v_faces := public.bone_reshuffle(r.shape, r.faces, rp.removed, r.seed * 1000 + r.shuffles + 1);
  r.golden := v_golden;
  r.gift_used := v_gift_used;
  v_time := public.bone_limit_s(r, rp.n_zoomies);
  update public.bone_runs set faces = v_faces, removed = rp.removed, moves = p_moves, checkpoint = jsonb_array_length(p_moves),
    shuffles = shuffles + 1, gift_used = v_gift_used, golden = v_golden, golden_bones = v_golden_bones,
    free_used = v_free, golden_stuck = v_gstuck, golden_time = v_gtime,
    time_s = v_time,
    used = jsonb_build_object('sniff', rp.n_sniff, 'dig', dig, 'rewind', rp.n_rewind, 'fetch', rp.n_fetch, 'zoomies', rp.n_zoomies)
  where id = r.id;
  return jsonb_build_object('faces', to_jsonb(v_faces), 'removed', to_jsonb(rp.removed), 'time_s', v_time,
    'bag', public.bone_bag(r.user_id, r.day), 'bones', balance, 'golden', v_golden, 'price_next', prices[v_golden + 1],
    'free_left', greatest(0, coalesce(v_free_max, 0) - v_free));
end;
$$;
revoke execute on function public.bone_shuffle(bigint, jsonb, text) from public, anon;
grant execute on function public.bone_shuffle(bigint, jsonb, text) to authenticated;

-- The phone learns how many free shuffles a pile has.
create or replace function public.bone_state(p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  c public.bone_config;
  ws date := date_trunc('week', p_day)::date;
  pts jsonb;
  x record;
begin
  select * into c from public.bone_config where id;
  for x in select r.id from public.bone_runs r
           where r.user_id = me and r.finished_at is null and r.started_at < now() - interval '30 minutes' loop
    perform public.bone_close_run(x.id);
  end loop;
  pts := public.bone_points(me, p_day);
  return jsonb_build_object(
    'enabled', c.enabled,
    'can_play', c.enabled,
    'today', jsonb_build_object(
      'shape', (select p ->> 'shape' from jsonb_array_elements(public.bone_day_piles(p_day)) p where (p ->> 'level')::int = 3),
      'piles', public.bone_my_piles(me, p_day),
      'next_level', public.bone_next_level(me, p_day),
      'my_best', (select jsonb_build_object('score', b.score, 'pairs', b.pairs, 'cleared', b.cleared, 'golden', b.golden)
                  from public.bone_user_best(me, p_day) b),
      'my_place', (select b.place from public.bone_day_bests(p_day) b where b.user_id = me),
      'players', (select count(*)::int from public.bone_day_bests(p_day)),
      'top', coalesce((select jsonb_agg(public.bone_who(b.user_id, me) || jsonb_build_object('score', b.score, 'pairs', b.pairs,
                         'cleared', b.cleared, 'golden', b.golden) order by b.place)
                       from public.bone_day_bests(p_day) b where b.place <= 10), '[]'::jsonb)),
    -- You and your friends on today's pile, best first.
    'friends', coalesce((
      select jsonb_agg(f.j order by f.score desc nulls last, f.playing desc, f.name)
      from (
        select public.bone_who(u.id, me) || jsonb_build_object('score', b.score, 'pairs', b.pairs,
                 'cleared', coalesce(b.cleared, false), 'playing', pl.playing, 'trace', coalesce(to_jsonb(b.trace), '[]'::jsonb),
                 -- Each pile's best, so a race is on the same pile.
                 'levels', (select jsonb_object_agg(lv::text, jsonb_build_object('score', lb.score, 'trace', to_jsonb(lb.trace)))
                            from generate_series(1, 3) lv cross join lateral public.bone_level_best(u.id, p_day, lv) lb)) as j,
               b.score, pl.playing, public.bone_name(u.id) as name
        from (select me as id union select fid from public.bone_friend_ids(me) fid) u
        left join lateral public.bone_user_best(u.id, p_day) b on true
        cross join lateral (select exists (select 1 from public.bone_runs o where o.user_id = u.id and o.mode = 'today'
                              and o.finished_at is null and o.started_at > now() - interval '10 minutes') as playing) pl
        where u.id = me or not public.is_test_account(u.id)
      ) f), '[]'::jsonb),
    'packs', coalesce((
      select jsonb_agg(jsonb_build_object('club_id', cl.id, 'name', cl.name, 'color', cl.color,
               'pairs', public.bone_pack_pairs(cl.id, ws), 'goal', c.pack_goal, 'mine', public.bone_pack_pairs(cl.id, ws, me))
             order by cl.name)
      from public.club_members m join public.clubs cl on cl.id = m.club_id
      where m.user_id = me and cl.removed_at is null), '[]'::jsonb),
    'bag', public.bone_bag(me, p_day),
    'next', public.bone_next_up(pts),
    'points', pts,
    'config', jsonb_build_object('time_s', c.time_s, 'time_1_s', c.time_1_s, 'time_2_s', c.time_2_s, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts, 'combo_cap', c.combo_cap,
      'sec_pts', c.sec_pts, 'zoomies_s', c.zoomies_s, 'golden_s', c.golden_s, 'golden_prices', to_jsonb(c.golden_prices),
      'pack_goal', c.pack_goal, 'max_each', c.max_each, 'free_shuffles', c.free_shuffles),
    'ask_today', exists (select 1 from public.bone_asks a where a.user_id = me and a.day = p_day),
    'gift_today', exists (select 1 from public.bone_asks a where a.given_by = me and a.given_day = p_day),
    -- Friends stuck right now, for "give a Dig".
    'asks', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'name', public.bone_name(a.user_id), 'created_at', a.created_at)
             order by a.created_at desc)
      from public.bone_asks a join public.bone_runs r on r.id = a.run_id
      where a.given_by is null and a.created_at > now() - interval '24 hours' and r.finished_at is null
        and a.user_id <> me and public.board_are_friends(me, a.user_id)), '[]'::jsonb),
    'open_run', (select r.id from public.bone_runs r where r.user_id = me and r.finished_at is null order by r.started_at desc limit 1));
end;
$$;
revoke execute on function public.bone_state(date) from public, anon;
grant execute on function public.bone_state(date) to authenticated;

create or replace function public.admin_bone_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.bone_config;
  today date := current_date;
  ws date := date_trunc('week', current_date)::date;
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.bone_config where id;
  return (
    with runs as (
      select r.* from public.bone_runs r where not public.is_test_account(r.user_id)
    )
    select jsonb_build_object(
      'config', jsonb_build_object('enabled', c.enabled, 'time_s', c.time_s, 'time_1_s', c.time_1_s, 'time_2_s', c.time_2_s, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts,
        'combo_cap', c.combo_cap, 'sec_pts', c.sec_pts, 'sniff_per', c.sniff_per, 'dig_per', c.dig_per, 'rewind_per', c.rewind_per,
        'fetch_per', c.fetch_per, 'zoomies_at', c.zoomies_at, 'max_each', c.max_each, 'zoomies_s', c.zoomies_s,
        'golden_prices', to_jsonb(c.golden_prices), 'golden_s', c.golden_s, 'pack_goal', c.pack_goal, 'pushes', c.pushes,
        'types_1', c.types_1, 'types_2', c.types_2, 'types_3', c.types_3, 'free_shuffles', c.free_shuffles),
      'shape_today', (select p ->> 'shape' from jsonb_array_elements(public.bone_day_piles(today)) p where (p ->> 'level')::int = 3),
      -- Each of today's piles: who played it, cleared it, and the average best.
      'piles_today', (select jsonb_agg(p || jsonb_build_object(
          'players', (select count(distinct x.user_id) from runs x where x.day = today and x.mode = 'today' and x.level = (p ->> 'level')::int and x.finished_at is not null),
          'cleared', (select count(distinct x.user_id) from runs x where x.day = today and x.mode = 'today' and x.level = (p ->> 'level')::int and x.cleared),
          'avg', (select coalesce(round(avg(q.s)), 0) from (select max(x.score) as s from runs x where x.day = today and x.mode = 'today'
                    and x.level = (p ->> 'level')::int and x.finished_at is not null group by x.user_id) q))
        order by (p ->> 'level')::int) from jsonb_array_elements(public.bone_day_piles(today)) p),
      -- The last 7 days: of those who played pile 1, how many went on to 2 and 3.
      'went_on_7d', (select jsonb_build_object(
          'p1', count(*) filter (where q.l1), 'p2', count(*) filter (where q.l2), 'p3', count(*) filter (where q.l3))
        from (select x.user_id, x.day, bool_or(x.level = 1) as l1, bool_or(x.level = 2) as l2, bool_or(x.level = 3) as l3
              from runs x where x.mode = 'today' and x.finished_at is not null and x.day > today - 7 group by x.user_id, x.day) q),
      -- Today's runs on the 34-tile set (0394) and on the nine pictures before it.
      'runs_new_set_today', (select count(*) from runs x where x.day = today and x.tile_set >= 2),
      'players_today', (select count(distinct x.user_id) from runs x where x.day = today),
      'players_week', (select count(distinct x.user_id) from runs x where x.day >= ws),
      'players_ever', (select count(distinct x.user_id) from runs x),
      'runs_today', (select count(*) from runs x where x.day = today and x.finished_at is not null),
      'cleared_today', (select count(*) from runs x where x.day = today and x.cleared),
      'free_runs_7d', (select count(*) from runs x where x.started_at >= since and x.mode = 'free'),
      'avg_score_today', (select coalesce(round(avg(x.score)), 0) from runs x where x.day = today and x.mode = 'today' and x.finished_at is not null),
      'best_score_today', (select coalesce(max(x.score), 0) from runs x where x.day = today and x.mode = 'today'),
      'pairs_week', (select coalesce(sum(x.pairs), 0) from runs x where x.day >= ws and x.finished_at is not null),
      'specials_7d', (select jsonb_build_object(
                        'sniff', coalesce(sum((x.used ->> 'sniff')::int), 0), 'dig', coalesce(sum((x.used ->> 'dig')::int), 0),
                        'rewind', coalesce(sum((x.used ->> 'rewind')::int), 0), 'fetch', coalesce(sum((x.used ->> 'fetch')::int), 0),
                        'zoomies', coalesce(sum((x.used ->> 'zoomies')::int), 0), 'gift_digs', coalesce(sum(x.gift_used), 0),
                        'people', count(distinct x.user_id) filter (where x.used <> '{}'::jsonb and x.used::text ~ '[1-9]'))
                      from runs x where x.started_at >= since),
      'golden_7d', (select coalesce(sum(x.golden), 0) from runs x where x.started_at >= since),
      -- 0396: why Golden Bones were bought (stuck with no pair, or for the
      -- time), and the free shuffles used when stuck.
      'golden_when_stuck_7d', (select coalesce(sum(x.golden_stuck), 0) from runs x where x.started_at >= since),
      'golden_for_time_7d', (select coalesce(sum(x.golden_time), 0) from runs x where x.started_at >= since),
      'free_shuffles_7d', (select coalesce(sum(x.free_used), 0) from runs x where x.started_at >= since),
      'golden_people_7d', (select count(distinct x.user_id) from runs x where x.started_at >= since and x.golden > 0),
      'golden_bones_7d', (select coalesce(sum(x.golden_bones), 0) from runs x where x.started_at >= since),
      'asks_7d', (select count(*) from public.bone_asks a where a.created_at >= since and not public.is_test_account(a.user_id)),
      'gifts_7d', (select count(*) from public.bone_asks a where a.given_at >= since and not public.is_test_account(a.user_id)),
      'waves_7d', (select count(*) from public.bone_waves w where w.created_at >= since and not public.is_test_account(w.from_id)),
      'dares_7d', (select count(*) from public.bone_dares d where d.created_at >= since and not public.is_test_account(d.from_id)),
      'pass_pushes_7d', (select count(*) from public.daily_push_log l where l.kind = 'bone_pass' and l.sent_at >= since),
      'push_opens_7d', (select count(*) from public.daily_push_log l where l.kind like 'bone_%' and l.sent_at >= since and l.opened_at is not null),
      'packs_week', coalesce((
        select jsonb_agg(jsonb_build_object('club_id', p.club_id, 'name', p.name, 'pairs', p.pairs, 'cleared', p.pairs >= c.pack_goal)
               order by p.pairs desc)
        from (select m.club_id, cl.name, sum(x.pairs)::int as pairs
              from runs x join public.club_members m on m.user_id = x.user_id join public.clubs cl on cl.id = m.club_id
              where x.day between ws and ws + 6 and x.finished_at is not null and cl.removed_at is null
              group by m.club_id, cl.name having sum(x.pairs) > 0
              order by sum(x.pairs) desc limit 10) p), '[]'::jsonb),
      'packs_cleared_week', (select count(*) from (
        select m.club_id from runs x join public.club_members m on m.user_id = x.user_id
        where x.day between ws and ws + 6 and x.finished_at is not null
        group by m.club_id having sum(x.pairs) >= c.pack_goal) q))
  );
end;
$$;
revoke execute on function public.admin_bone_overview() from public, anon;

create or replace function public.admin_set_bone_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
  v numeric;
  cur public.bone_config;
  nw public.bone_config;
begin
  if not coalesce((select pr.is_admin from public.profiles pr where pr.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Nothing to change.';
  end if;
  for k in select jsonb_object_keys(p) loop
    if k in ('enabled', 'pushes') then
      if jsonb_typeof(p -> k) <> 'boolean' then raise exception 'On or off.'; end if;
    elsif k = 'golden_prices' then
      if jsonb_typeof(p -> k) <> 'array' or jsonb_array_length(p -> k) > 10
         or exists (select 1 from jsonb_array_elements(p -> k) e
                    where jsonb_typeof(e) <> 'number' or e::text::numeric < 0 or e::text::numeric > 100000
                       or e::text::numeric <> floor(e::text::numeric)) then
        raise exception 'Golden Bone prices are up to 10 whole numbers of Bones.';
      end if;
    elsif k = 'free_shuffles' then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric <> floor((p ->> k)::numeric) or (p ->> k)::numeric not between 0 and 5 then
        raise exception 'Free shuffles are a whole number from 0 to 5.';
      end if;
    elsif k in ('types_1', 'types_2', 'types_3') then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric <> floor((p ->> k)::numeric) or (p ->> k)::numeric not between 9 and 36 then
        raise exception 'Tile types are a whole number from 9 to 36.';
      end if;
    elsif k in ('time_s', 'time_1_s', 'time_2_s', 'combo_s', 'pair_pts', 'combo_cap', 'sec_pts', 'sniff_per', 'dig_per', 'rewind_per', 'fetch_per',
                'zoomies_at', 'max_each', 'zoomies_s', 'golden_s', 'pack_goal') then
      if jsonb_typeof(p -> k) <> 'number' then raise exception 'Enter a whole number for %.', k; end if;
      v := (p ->> k)::numeric;
      if v <> floor(v) or v < 0 or v > 1000000 then raise exception 'Enter a whole number for %.', k; end if;
    else
      raise exception 'Unknown setting %.', k;
    end if;
  end loop;
  select * into cur from public.bone_config where id;
  nw := jsonb_populate_record(cur, p);
  update public.bone_config set
    enabled = nw.enabled, time_s = nw.time_s, time_1_s = nw.time_1_s, time_2_s = nw.time_2_s, combo_s = nw.combo_s, pair_pts = nw.pair_pts, combo_cap = nw.combo_cap,
    sec_pts = nw.sec_pts, sniff_per = nw.sniff_per, dig_per = nw.dig_per, rewind_per = nw.rewind_per, fetch_per = nw.fetch_per,
    zoomies_at = nw.zoomies_at, max_each = nw.max_each, zoomies_s = nw.zoomies_s, golden_prices = nw.golden_prices,
    golden_s = nw.golden_s, pack_goal = nw.pack_goal, pushes = nw.pushes,
    types_1 = nw.types_1, types_2 = nw.types_2, types_3 = nw.types_3, free_shuffles = nw.free_shuffles, updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_set_bone_config(jsonb) from public, anon;
