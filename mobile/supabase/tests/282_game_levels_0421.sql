-- 0421: starting a game opens by Hound level; joining never does.
select plan(22);

update public.game_level_config set enabled = true, push = false where id;

create temp table t_ids as select
  tests.new_user('Lena') as u,
  tests.new_user('Vic') as v,
  tests.new_user('Ada', true) as a,
  tests.new_user('Robo') as r;
update public.profiles set is_test = true where id = (select r from t_ids);
grant select on t_ids to authenticated;

create or replace function pg_temp.make(p_kind text, p_global boolean default false)
returns void language sql as $$
  insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, is_global)
  values ('Test ' || p_kind, p_kind::public.challenge_kind, auth.uid(), 7, now(), now() + interval '7 days', p_global);
$$;

-- A new player (Level 0).
select tests.sign_in((select u from t_ids));
select throws_ok($$ select pg_temp.make('golf') $$, 'P0001',
  'You can start this game at Level 4. You can still join one.', 'Level 0 can''t start Golf');
select lives_ok($$ select pg_temp.make('steps') $$, 'Level 0 starts a Most steps race');
select lives_ok($$ select pg_temp.make('craps', true) $$, 'a Global is never checked');
select is((public.my_game_levels() -> 'games' -> 'golf' ->> 'open')::boolean, false, 'my_game_levels: Golf locked');
select is((public.my_game_levels() -> 'games' -> 'golf' ->> 'level')::int, 4, 'Golf is Level 4');
select is((public.my_game_levels() ->> 'level')::int, 0, 'level 0');

-- Up to Level 4 (240 XP): the sports open, and the level is noted.
reset role;
update public.profiles set xp_total = 240 where id = (select u from t_ids);
select ok((select 'golf' = any(g.opened) and not ('craps' = any(g.opened)) from public.game_level_reached g
           where g.user_id = (select u from t_ids) and g.level = 4), 'reaching Level 4 notes the games it opened');
select tests.sign_in((select u from t_ids));
select lives_ok($$ select pg_temp.make('golf') $$, 'Level 4 starts Golf');
select throws_ok($$ select pg_temp.make('craps') $$, 'P0001',
  'You can start this game at Level 5. You can still join one.', 'Level 4 can''t start Craps');

-- A Bones unlock already earned is kept.
reset role;
insert into public.game_unlocks_kept (user_id, kind) values ((select u from t_ids), 'roulette');
select tests.sign_in((select u from t_ids));
select lives_ok($$ select pg_temp.make('roulette') $$, 'a kept Bones unlock starts at any level');
select is((public.my_game_levels() -> 'games' -> 'roulette' ->> 'open')::boolean, true, 'my_game_levels: kept is open');

-- Admins and test accounts start anything.
select tests.sign_in((select a from t_ids));
select lives_ok($$ select pg_temp.make('craps') $$, 'an admin starts anything');
select tests.sign_in((select r from t_ids));
select lives_ok($$ select pg_temp.make('craps') $$, 'a test account starts anything');

-- Admin's levels.
select tests.sign_in((select u from t_ids));
select throws_ok($$ select public.admin_set_game_level(array['craps'], 4) $$, 'P0001', 'not authorized', 'only an admin sets levels');
select tests.sign_in((select a from t_ids));
select lives_ok($$ select public.admin_set_game_level(array['craps', 'slots'], 4) $$, 'admin moves Craps and Slots to Level 4');
select tests.sign_in((select u from t_ids));
select lives_ok($$ select pg_temp.make('craps') $$, 'now Level 4 starts Craps');

select tests.sign_in((select a from t_ids));
select ok((select jsonb_array_length(public.admin_game_levels_overview() -> 'games') > 30), 'the overview lists every game');
select is((select (g ->> 'level')::int from jsonb_array_elements(public.admin_game_levels_overview() -> 'games') g where g ->> 'kind' = 'craps'),
  4, 'the overview shows Craps at 4');

-- Counts.
select tests.sign_in((select u from t_ids));
select public.note_game_level('locked_tap', 'golf');
select is((select count(*)::int from public.game_level_events where user_id = (select u from t_ids) and what = 'locked_tap'), 1, 'a locked tap is counted');

-- Levels off: the Bones gates again.
reset role;
update public.game_level_config set enabled = false where id;
select tests.sign_in((select v from t_ids));
select lives_ok($$ select pg_temp.make('golf') $$, 'levels off: Golf has no Bones gate');
select throws_ok($$ select pg_temp.make('seventyfive') $$, 'P0001',
  'This game opens at 500 Bones earned by playing.', 'levels off: 75 Day keeps its Bones gate');

reset role;
select is(public.game_level_names(array['craps', 'golf', 'puttputt']), 'Golf, Putt-Putt and 1 more', 'push names');

select * from finish();
