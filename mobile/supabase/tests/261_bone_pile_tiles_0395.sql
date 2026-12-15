-- 0395: Bone Pile's 34-tile set: the faces and their groups, each pile's
-- tile types, matching a season with a season, the app asked to update,
-- Admin's numbers, and today's old runs started over.
select plan(31);

-- The day's first-run Bones (0414) would change the balances counted here.
update public.daily_play_config set enabled = false where id;

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';
update public.bone_config set enabled = true where id;
select (now() at time zone 'utc')::date as today \gset

-- ── The groups ──
select is(array[public.bone_group(0), public.bone_group(33), public.bone_group(34), public.bone_group(37), public.bone_group(38), public.bone_group(41)],
  array[0, 33, 34, 34, 35, 35], 'The 34 are each their own; the seasons one group, the treats another');

-- ── The deals ──
select public.bone_day_piles(:'today') as piles \gset
select is((select array_agg((p ->> 'types')::int order by (p ->> 'level')::int) from jsonb_array_elements(:'piles'::jsonb) p),
  array[9, 18, 36], 'Pile 1 deals 9 types, pile 2 18, pile 3 all 36 groups');
select (p ->> 'shape') as s1, (p ->> 'seed')::bigint as d1 from jsonb_array_elements(:'piles'::jsonb) p where (p ->> 'level')::int = 1 \gset
select (p ->> 'shape') as s2, (p ->> 'seed')::bigint as d2 from jsonb_array_elements(:'piles'::jsonb) p where (p ->> 'level')::int = 2 \gset
select (p ->> 'shape') as s3, (p ->> 'seed')::bigint as d3 from jsonb_array_elements(:'piles'::jsonb) p where (p ->> 'level')::int = 3 \gset
select split_part(:'s3', ':', 1) as full3 \gset
select is((select max(f) from unnest(public.bone_deal(:'s1', :'d1', 9)) f), 8, 'Pile 1: Bones 1-9 only');
select is((select max(f) from unnest(public.bone_deal(:'s2', :'d2', 18)) f), 17, 'Pile 2: Bones and Paws');
select is((select array_agg(distinct n) from (select count(*)::int as n from unnest(public.bone_deal(:'full3', :'d3', 36)) f where f < 34 group by f) x),
  array[4], 'Pile 3: each of the 34 types four times');
select is((select array_agg(f order by f) from unnest(public.bone_deal(:'full3', :'d3', 36)) f where f >= 34),
  array[34, 35, 36, 37, 38, 39, 40, 41], '... and each season and treat once');
select is(public.bone_deal('paw', 4242, 9), public.bone_deal('paw', 4242), 'Nine groups is the deal 0390 made');
-- The deal's own order clears it: each pair is one group.
select ok((select bool_and(public.bone_group(f[s[2 * k + 1] + 1]) = public.bone_group(f[s[2 * k + 2] + 1]))
           from (select public.bone_deal(:'full3', :'d3', 36) as f, public.bone_solution(:'full3', :'d3', 36) as s) x, generate_series(0, 71) k),
  'Every pair in the solution is one group (a season with a season)');

-- Pile 3 is tall: 144 tiles, up to 5 layers, on the same footprint as piles 1 and 2.
select ok(position('+' in :'s3') > 0, 'Pile 3 is a tall shape');
select is((select array_agg(jsonb_array_length(public.bone_layout(s)) order by s) from unnest(array['bone+', 'doghouse+', 'paw+']) s),
  array[144, 144, 144], 'Each tall shape is 144 tiles');
select is((select array_agg(distinct m) from (select s, max((e ->> 0)::int) + 1 as m from unnest(array['bone+', 'doghouse+', 'paw+']) s,
             jsonb_array_elements(public.bone_layout(s)) e group by s) x), array[5], '... stacked 5 high');
select is((select count(*)::int from unnest(array['bone', 'doghouse', 'paw']) s
           where (select array_agg(distinct (e ->> 1) || ',' || (e ->> 2) order by (e ->> 1) || ',' || (e ->> 2)) from jsonb_array_elements(public.bone_layout(s || '+')) e)
               = (select array_agg(distinct (e ->> 1) || ',' || (e ->> 2) order by (e ->> 1) || ',' || (e ->> 2)) from jsonb_array_elements(public.bone_layout(s || ':1')) e)),
  3, '... on the same footprint as pile 1');

-- Each day's layout is new: Easy 1-2 layers, Medium 2-3, Hard 4-5, over a month.
select is((select jsonb_object_agg(lv, jsonb_build_array(lo, hi)) from (
             select (p ->> 'level')::int as lv, min(l) as lo, max(l) as hi from generate_series(0, 29) d,
               jsonb_array_elements(public.bone_day_piles(:'today'::date + d)) p,
               lateral (select max((e ->> 0)::int) + 1 as l from jsonb_array_elements(public.bone_layout(p ->> 'shape')) e) x
             group by 1) q),
  (select jsonb_object_agg(lv, jsonb_build_array(lo, hi)) from (
             select (p ->> 'level')::int as lv, greatest(lo, min(l)) as lo, least(hi, max(l)) as hi from generate_series(0, 29) d,
               jsonb_array_elements(public.bone_day_piles(:'today'::date + d)) p,
               lateral (select max((e ->> 0)::int) + 1 as l from jsonb_array_elements(public.bone_layout(p ->> 'shape')) e) x,
               lateral (select case (p ->> 'level')::int when 1 then 1 when 2 then 2 else 4 end as lo,
                               case (p ->> 'level')::int when 1 then 2 when 2 then 3 else 5 end as hi) r
             group by 1, r.lo, r.hi) q),
  'Easy is 1-2 layers, Medium 2-3, Hard 4-5');
select isnt((select array_agg(distinct p ->> 'tiles') from generate_series(0, 29) d, jsonb_array_elements(public.bone_day_piles(:'today'::date + d)) p
             where (p ->> 'level')::int = 1), null, 'Easy''s size changes from day to day');
select ok((select count(distinct p ->> 'tiles') from generate_series(0, 29) d, jsonb_array_elements(public.bone_day_piles(:'today'::date + d)) p
           where (p ->> 'level')::int = 1) > 3, '... a different pile most days');

-- A free pair of one group: two different seasons are one; a season and a treat aren't.
select is(public.bone_free_pair(array[0, 5], array[34, 36], array[false, false]), array[1, 2], 'Two seasons are a free pair');
select is(public.bone_free_pair(array[0, 5], array[34, 38], array[false, false]), null::int[], 'A season and a treat aren''t');

-- ── Starting ──
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.bone_start(%L, %L)', :'today', 'today'), 'Update Hound to play Bone Pile''s new tiles.',
  'An app from before the new tiles is asked to update');
select public.bone_start(:'today', 'today', p_set => 2) as a1 \gset
select is(array[(:'a1'::jsonb ->> 'set')::int, (:'a1'::jsonb ->> 'types')::int], array[2, 9], 'Pile 1 on the new set, 9 types');
reset role;
select is((select array_agg(e::int order by o) from jsonb_array_elements_text(:'a1'::jsonb -> 'faces') with ordinality t(e, o)),
  public.bone_deal(:'a1'::jsonb ->> 'shape', (:'a1'::jsonb ->> 'seed')::bigint, 9), '... a fresh deal, from its own seed');
select is((select tile_set from public.bone_runs where id = (:'a1'::jsonb ->> 'run')::bigint), 2, 'The run keeps its set');

-- Every start deals fresh: pile 1 again is the same layout, new tiles.
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_start(:'today', 'today', null, 1, 2) as a1b \gset
reset role;
select is(:'a1b'::jsonb ->> 'shape', :'a1'::jsonb ->> 'shape', 'Pile 1 again: the same layout');
select isnt(:'a1b'::jsonb -> 'faces', :'a1'::jsonb -> 'faces', '... a fresh deal');

-- Pile 3, cleared with the deal's own order: the seasons and treats match by group.
insert into public.bone_runs (user_id, day, mode, level, shape, seed, faces, removed, base_s, time_s, finished_at, cleared, pairs, score, ended, tile_set)
  values (:'ann', :'today', 'today', 2, 'paw:2', 0, '{}', '{}', 300, 300, now() - interval '1 hour', false, 0, 0, 'quit', 2);
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_start(:'today', 'today', null, 3, 2) as a3 \gset
reset role;
update public.bone_runs set started_at = now() - interval '100 seconds' where id = (:'a3'::jsonb ->> 'run')::bigint;
select (select jsonb_agg(jsonb_build_array(1000 + k * 1000, 'm', s[2 * k + 1], s[2 * k + 2]) order by k)
        from (select public.bone_solution(r.shape, r.seed, 36) as s from public.bone_runs r where r.id = (:'a3'::jsonb ->> 'run')::bigint) x,
             generate_series(0, array_length(x.s, 1) / 2 - 1) k) as m3 \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_finish((:'a3'::jsonb ->> 'run')::bigint, :'m3'::jsonb, 'cleared') as f3 \gset
reset role;
select is(array[(:'f3'::jsonb ->> 'cleared')::boolean::int, (:'f3'::jsonb ->> 'pairs')::int], array[1, jsonb_array_length(:'a3'::jsonb -> 'cells') / 2],
  'Pile 3 clears, bonus pairs and all');

-- ── Admin ──
select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_set_bone_config('{"types_1": 12}')$$, 'Admin sets a pile''s types');
select throws_ok($$select public.admin_set_bone_config('{"types_2": 8}')$$, 'Tile types are a whole number from 9 to 36.', '... from 9 to 36');
select is((public.admin_bone_overview() -> 'config' ->> 'types_1')::int, 12, 'The overview shows them');
select ok((public.admin_bone_overview() ->> 'runs_new_set_today')::int >= 2, '... and today''s runs on the new set');
reset role;
select is((select (p ->> 'types')::int from jsonb_array_elements(public.bone_day_piles(:'today')) p where (p ->> 'level')::int = 1), 12,
  'Pile 1 now deals 12');

-- ── Today started over ──
select tests.new_user('Cat') as cat \gset
update public.profiles set bones_balance = 50 where id = :'cat';
insert into public.bone_runs (user_id, day, mode, level, shape, seed, faces, removed, base_s, time_s, finished_at, cleared, pairs, score, ended, golden, golden_bones, tile_set)
  values (:'cat', :'today', 'today', 1, 'paw:1', 0, '{}', '{}', 180, 180, now(), false, 10, 900, 'quit', 1, 100, 1),
         (:'cat', date '2026-12-12', 'today', 1, 'paw:1', 0, '{}', '{}', 180, 180, now(), false, 10, 900, 'quit', 1, 100, 1);
select public.bone_redo_old_set_today();
select is((select count(*)::int from public.bone_runs where user_id = :'cat' and day = :'today'), 0, 'Today''s run on the old tiles is gone');
select is((select bones_balance from public.profiles where id = :'cat'), 150, '... and its Golden Bone''s 100 Bones are back');

select * from finish();
