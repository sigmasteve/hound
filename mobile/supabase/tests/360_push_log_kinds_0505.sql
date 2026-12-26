-- 0505: the level-up and race chase pushes reach daily_push_log. Everyone here
-- is at midday whatever time CI runs, so the pushes always get past their
-- waking hours check to the insert that used to fail.
select plan(7);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
-- The fixed zone where it's now between 12:00 and 13:00.
select 'Etc/GMT' || case when h > 12 then '+' || (h - 12) when h < 12 then '-' || (12 - h) else '' end as noon
  from (select extract(hour from now() at time zone 'UTC')::int as h) x \gset
update public.profiles set time_zone = :'noon', alert_board_push_enabled = true, alert_daily_standings_push_enabled = true
  where id in (:'ann', :'bob');
select is(extract(hour from public.board_local_now(:'ann'))::int, 12, 'It is midday for them');

-- The level-up push.
update public.game_level_config set enabled = true, push = true where id;
insert into public.game_level_reached (user_id, level, opened) values (:'ann', 1, array['steps']);
select lives_ok($$select public.game_level_push_due()$$, 'The level-up run finishes');
select is((select count(*)::int from public.daily_push_log where user_id = :'ann' and kind = 'level_games'), 1, 'and logs its push');

-- The chase's three.
select ok(public.race_chase_push(:'bob', 'race_chased', 't', 'b', null), 'Someone is chasing you');
select ok(public.race_chase_push(:'bob', 'race_chase_result', 't', 'b', null), 'How your chase ended');
select ok(public.race_chase_push(:'bob', 'race_chase_held', 't', 'b', null), 'You held them off');

select throws_ok(format($$insert into public.daily_push_log (user_id, day, kind, title) values (%L, current_date, 'nope', 't')$$, :'ann'),
  '23514', null, 'An unknown kind is still refused');

select * from finish();
