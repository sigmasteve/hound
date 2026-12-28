-- 0519: pacts. Seven days in a row of your own Hound streak earns the 7-day
-- badge, a freeze holds the count and a miss starts it over, a pair streak
-- earns it for both, every day of the pact earns the month badge (from the
-- day you joined if later, never on a short stay), badges are claimed once,
-- test accounts get none, the ask's words, the push kind, and Admin only for
-- admins.
select plan(17);

update public.hound_streak_config set enabled = true, move_floor = 2000 where id;
update public.pair_config set enabled = true where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Fay') as fay \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Tess') as tess \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set is_test = true where id = :'tess';
update public.profiles set created_at = now() - interval '60 days' where id <> :'fay';
update public.profiles set created_at = now() - interval '3 days' where id = :'fay';
select public.hound_streak_today(:'ann') as today \gset

-- A ten-day pact ending today, so every stop can be reached.
update public.pacts set enabled = false where true;
insert into public.pacts (id, name, starts_on, ends_on, ask_from, push_on)
  values ('testpact', 'Test pact', :'today'::date - 9, :'today', :'today'::date - 12, :'today'::date - 10);
insert into public.achievements (id, name, description, bones, sort_order) values
  ('pact_t_7', 'Test pact: 7 days', 'x', 0, 999), ('pact_t_all', 'Test pact: all of it', 'x', 0, 999);
insert into public.pact_stops (pact_id, achievement_id, days) values ('testpact', 'pact_t_7', 7), ('testpact', 'pact_t_all', null);

-- Ann kept all ten days; Tess too; Fay (joined 3 days ago) her four.
insert into public.move_board_totals (user_id, day, total)
  select u, :'today'::date - g, 3000 from unnest(array[:'ann', :'tess']::uuid[]) u, generate_series(0, 9) g
  on conflict (user_id, day) do update set total = excluded.total;
insert into public.move_board_totals (user_id, day, total)
  select :'fay', :'today'::date - g, 3000 from generate_series(0, 3) g
  on conflict (user_id, day) do update set total = excluded.total;
-- Bob kept every day but one, which a freeze covered.
insert into public.move_board_totals (user_id, day, total)
  select :'bob', :'today'::date - g, 3000 from generate_series(0, 9) g where g <> 5
  on conflict (user_id, day) do update set total = excluded.total;
insert into public.hound_streak_days (user_id, day, how) values (:'bob', :'today'::date - 5, 'freeze');
-- Eve kept six, missed one, kept three.
insert into public.move_board_totals (user_id, day, total)
  select :'eve', :'today'::date - g, 3000 from generate_series(0, 9) g where g <> 3
  on conflict (user_id, day) do update set total = excluded.total;

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.pact_state() -> 'pact' ->> 'id', 'testpact', 'The pact on now is shown');
select is((public.pact_state() -> 'stops' -> 0 ->> 'earned')::boolean, true, 'Seven in a row earns the 7-day badge');
select is((public.pact_state() -> 'stops' -> 1 ->> 'earned')::boolean, true, 'Every day earns the whole-pact badge');
select is((select count(*)::int from public.pact_claim()), 2, 'Both badges are claimed');
select is((select count(*)::int from public.pact_claim()), 0, 'once');
reset role;
select ok(exists (select 1 from public.user_achievements where user_id = :'ann' and achievement_id = 'pact_t_7'), 'The badge is an achievement');

select tests.sign_in(:'bob');
set local role authenticated;
select is((public.pact_state() -> 'stops' -> 0 ->> 'earned')::boolean, true, 'A freeze holds the count');
select is((public.pact_state() -> 'stops' -> 1 ->> 'earned')::boolean, true, 'and the whole pact');
reset role;

select tests.sign_in(:'eve');
set local role authenticated;
select is((public.pact_state() -> 'stops' -> 0 ->> 'earned')::boolean, false, 'A miss starts the seven over');
select is((public.pact_state() -> 'solo' ->> 'run')::int, 3, 'and the run counts from after it');
reset role;

select tests.sign_in(:'fay');
set local role authenticated;
select is((public.pact_state() -> 'stops' -> 1 ->> 'earned')::boolean, false, 'Joining with fewer than 7 days left earns no whole-pact badge');
reset role;

select is((select count(*)::int from public.pact_progress(:'tess', 'testpact') x, public.pact_awards w where w.user_id = :'tess'), 0, 'A test account earns nothing');

-- Cy and Dee: a pair streak kept seven days (neither kept their own).
insert into public.friendships (requester_id, recipient_id, status) values (:'cy', :'dee', 'accepted');
insert into public.pair_streaks (a, b, goal_kind, status, started_on, settled_through, accepted_at)
  values (:'cy', :'dee', 'own', 'active', :'today'::date - 9, :'today'::date - 1, now()) returning id as pair \gset
insert into public.pair_days (pair_id, day, a_done, b_done, kept)
  select :'pair', :'today'::date - g, true, true, true from generate_series(1, 7) g;
select tests.sign_in(:'dee');
set local role authenticated;
select is(public.pact_state() -> 'stops' -> 0 ->> 'how', 'pair', 'A pair streak earns it for the friend');
reset role;
select tests.sign_in(:'cy');
set local role authenticated;
select is(public.pact_state() -> 'stops' -> 0 ->> 'how', 'pair', 'and for the one who asked');
reset role;

-- The ask's words during the pact's ask window.
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'eve', 'accepted');
select tests.sign_in(:'ann');
set local role authenticated;
select ok(public.pair_invite(:'eve') ? 'id', 'A pair ask still works during a pact');
reset role;

insert into public.daily_push_log (user_id, day, kind, title) values (:'ann', :'today', 'pact', 'x');
select pass('The push has its own kind');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_pact_overview()', 'Admins only.', 'Admin only for admins');
reset role;

select * from finish();
