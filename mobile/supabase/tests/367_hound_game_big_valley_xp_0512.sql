-- 0512: bigger Valley XP (the switch, the copy and undo, one cap, hg_earn,
-- What gets played).
select plan(50);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Eve') as eve \gset
select (now() at time zone 'utc')::date as d \gset
insert into game.levels (id, name, sort, moves, max_score, min_seconds, battle)
select x.id, x.name, x.sort, b.moves, b.max_score, 8, x.battle
from game.levels b, (values ('raft', 'The raft', 2, false), ('orchard', 'The orchard', 3, false),
                            ('raid-lake', 'Lake raid', 4, false), ('digs', 'The digs', 5, true)) x(id, name, sort, battle)
where b.id = 'bridge'
on conflict (id) do nothing;

-- Off: as before, and every go kept.
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'ann', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true);
select is(public.hg_valley_points(:'ann'), 70, 'Off: a first win pays 60 and the day''s 10, as before');
select is((select count(*)::int from game.valley_goes where user_id = :'ann' and thing = 'bridge' and won), 1, 'and the go is kept');
select is((select thing from game.valley_points where user_id = :'ann' and kind = 'puzzle'), 'bridge', 'with its thing');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_earn(gen_random_uuid(), 'raid-lake-1', null, true, false, 60, :'d') ->> 'got')::int, 0, 'Off: hg_earn keeps the go, pays 0');
select is((public.hg_earn(gen_random_uuid(), 'tale', 'tale-1', true, false, 30, :'d') ->> 'later')::boolean, true, 'and a story part waits');
select is((public.hg_valley(:'d') ->> 'earn')::boolean, true, 'hg_valley says hg_earn is there');
select is((public.hg_valley(:'d', 3) ->> 'curve')::int, 2, 'Asking for curve 3 while off answers curve 2');
select throws_ok($$select public.admin_hg_set_big_xp(true)$$, 'Admins only.', 'Only an admin turns it on');
reset role;

-- On: the copy, x3, no level change, no XP.
update game.valley_config set xp_enabled = true where id;
select xp_total as ann_xp from public.profiles where id = :'ann' \gset
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_big_preview() ->> 'players')::int, 1, 'The preview counts the players with points');
select is((public.admin_hg_set_big_xp(true) ->> 'on')::boolean, true, 'An admin turns it on');
reset role;
select is(public.hg_valley_points(:'ann'), 210, 'Everyone''s points x3');
select is((select count(*)::int from game.valley_points_c2 where user_id = :'ann'), 2, 'with a copy kept');
select is(public.hg_valley_level_of(:'ann'), 1, 'the same level');
select is((select xp_total from public.profiles where id = :'ann'), :ann_xp, 'and no XP sent');
select is((select puzzle_pts from game.valley_config), 180, 'A first win is 180 now');

-- Fading, losses, first wins.
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'ann', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true);
select is(public.hg_valley_points(:'ann'), 230, 'The day''s second win pays half (20)');
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
select :'ann', gen_random_uuid(), 'bridge', :'d', 1, 10, 1, 60, false from generate_series(1, 3);
select is(public.hg_valley_points(:'ann'), 250, 'The first two losses pay a quarter (10 each), the third nothing');
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'ann', gen_random_uuid(), 'raft', :'d', 1, 100, 1, 60, true);
select is(public.hg_valley_points(:'ann'), 430, 'A first-ever win pays 180 only');
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'ann', gen_random_uuid(), 'raft', :'d', 1, 100, 1, 60, true);
select is(public.hg_valley_points(:'ann'), 450, 'and counts as the day''s first: the next pays half');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_valley(:'d', 3) -> 'today' ->> 'xp')::int, 60, 'Curve 3: today''s XP inside the cap');
select is((public.hg_valley(:'d', 3) ->> 'next_at')::int, 720, 'and the next level x3');
select is(public.hg_valley(:'d') -> 'today' ->> 'daily', '4', 'Older phones: today''s XP as a share of 40');
select is((public.hg_valley(:'d') ->> 'points')::int, 150, 'and points + lift / 3');
select is((public.hg_valley(:'d') -> 'battle' ->> 'pts')::int, 10, 'battle fixed at 10');
reset role;

-- The lake raid: nights by themselves, then the round pays 0.
select tests.sign_in(:'bob');
set local role authenticated;
select gen_random_uuid() as n1 \gset
select is((public.hg_earn(:'n1', 'raid-lake-1', null, true, false, 60, :'d') ->> 'got')::int, 40, 'A night pays 40');
select is((public.hg_earn(:'n1', 'raid-lake-1', null, true, false, 60, :'d') ->> 'got')::int, 40, 'Sent again: the same answer');
select is((public.hg_earn(gen_random_uuid(), 'raid-lake-2', null, true, false, 60, :'d') ->> 'got')::int, 40, 'Each night is its own thing');
select throws_like(format($$select public.hg_earn(gen_random_uuid(), 'raid-lake-3', null, true, false, 10, %L)$$, :'d'),
  '%add up%', 'Too quick: refused');
select throws_like(format($$select public.hg_earn(gen_random_uuid(), 'enemy', 'crow', true, false, 10, %L)$$, :'d'),
  '%on the list%', 'Enemies are off');
select throws_like(format($$select public.hg_earn(gen_random_uuid(), 'bridge', null, true, false, 60, %L)$$, :'d'),
  '%on the list%', 'A scored round doesn''t come through hg_earn');
reset role;
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won, nights)
select :'bob', gen_random_uuid(), 'raid-lake', :'d', 1, 100, 1, 60, true, true from generate_series(1, 2);
select is(public.hg_valley_points(:'bob'), 260, 'The rounds: 180 the first time ever, then 0 with the nights sent');

-- An older phone: no nights, so the round pays as one night after the first.
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
select :'cat', gen_random_uuid(), 'raid-lake', :'d', 1, 100, 1, 60, true from generate_series(1, 2);
select is(public.hg_valley_points(:'cat'), 200, 'An older phone''s raid: 180, then one night (half, the second win)');

-- An easier first-ever win pays the 180 too.
select tests.sign_in(:'dan');
set local role authenticated;
select is((public.hg_earn(gen_random_uuid(), 'orchard', null, true, true, 30, :'d') ->> 'first')::int, 180, 'An easier first win of the orchard: 180');
select is((public.hg_earn(gen_random_uuid(), 'orchard', null, true, true, 30, :'d') ->> 'got')::int, 15, 'Then easier (half) and second (half): 15');
reset role;
select is((select count(*)::int from game.scores where user_id = :'dan'), 0, 'Easier rounds never touch the scores');

-- The cap.
update game.valley_config set day_xp_cap = 100 where id;
select tests.sign_in(:'eve');
set local role authenticated;
select is((public.hg_earn(gen_random_uuid(), 'friend-flag', null, true, false, 60, :'d') ->> 'got')::int, 40, 'A friend game pays 40');
select is((public.hg_earn(gen_random_uuid(), 'friend-crates', null, true, false, 60, :'d') ->> 'got')::int, 40, 'and another');
select is((public.hg_earn(gen_random_uuid(), 'raid-lake-1', null, true, false, 60, :'d') ->> 'got')::int, 20, 'Then what''s left under the cap');
select is((public.hg_earn(gen_random_uuid(), 'tale', 'tale-1', true, false, 30, :'d') ->> 'later')::boolean, true, 'A story part with the day full waits');
reset role;
insert into game.valley_ids (id, kind) values ('t-keepsake', 'keepsake') on conflict do nothing;
set local role authenticated;
select is((public.hg_valley_mark('keepsake', 't-keepsake', :'d') ->> 'later')::boolean, true, 'A keepsake with the day full waits');
reset role;
select is((select count(*)::int from game.valley_goes where user_id = :'eve' and thing = 'keepsake'), 0, 'and isn''t used up');
select is((select count(*)::int from game.valley_goes where user_id = :'eve' and capped), 1, 'The capped go is kept for Admin');
update game.valley_config set day_xp_cap = 500 where id;

-- What gets played.
select tests.sign_in(:'boss');
set local role authenticated;
select is((select (t ->> 'plays')::int from jsonb_array_elements(public.admin_hg_usage(7) -> 'things') t where t ->> 'id' = 'bridge'),
  5, 'What gets played: the bridge''s plays');
select is((select (t ->> 'plays')::int from jsonb_array_elements(public.admin_hg_usage(7) -> 'things') t where t ->> 'id' = 'raid-lake'),
  4, 'a raid counts its rounds, not its nights');

-- The undo.
select lives_ok($$select public.admin_hg_set_big_xp(false)$$, 'An admin can undo it');
reset role;
select is(public.hg_valley_points(:'ann'), 148, 'The copy back, and points since / 3');
select is(public.hg_valley_level_of(:'ann'), 3, 'Levels reached stay');

select public.hg_seed('bridge', :'d') as bseed \gset
select public.hg_seed('raid-lake', :'d') as rseed \gset
-- An older game calls hg_submit_score without p_nights; a newer one with it.
select tests.sign_in(:'cat');
set local role authenticated;
select lives_ok(format($$select public.hg_submit_score(p_run => gen_random_uuid(), p_level => 'bridge', p_day => %L,
  p_seed => %s, p_score => 100, p_moves_left => 1, p_seconds => 60, p_won => true)$$, :'d', :'bseed'),
  'An older game''s call still works');
select lives_ok(format($$select public.hg_submit_score(p_run => gen_random_uuid(), p_level => 'raid-lake', p_day => %L,
  p_seed => %s, p_score => 100, p_moves_left => 1, p_seconds => 60, p_won => true, p_nights => true)$$, :'d', :'rseed'),
  'and a newer one with p_nights');
reset role;
select is((select nights from game.scores where user_id = :'cat' and level_id = 'raid-lake' order by at desc, id desc limit 1), true, 'p_nights is kept');

select * from finish();
