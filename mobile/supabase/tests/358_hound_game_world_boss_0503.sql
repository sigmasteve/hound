-- 0503: the New Year's world boss (Old Thunder): one shared count.
select plan(48);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Tess') as tess \gset
update public.profiles set is_test = true where id = :'tess';
insert into public.friendships (requester_id, recipient_id, status, auto) values
  (:'ann', :'cat', 'accepted', false), (:'ann', :'dan', 'accepted', true);
select (now() at time zone 'utc')::date as d \gset
-- Start in the future, as it is before New Year's.
update game.boss_events set starts_at = now() + interval '3 days', ends_at = now() + interval '7 days' where id = 'thunder-20261231';

select is((select enabled from game.boss_events where id = 'thunder-20261231'), false, 'The event starts switched off');
select is((select testers_only from game.boss_events where id = 'thunder-20261231'), true, 'and testers only');

select tests.sign_in(:'boss');
set local role authenticated;
select is(public.hg_boss(:'d'), null, 'Off: no boss, even for an admin');
select is((public.admin_hg_set_boss('thunder-20261231', p_enabled => true) -> 'events' -> 0 ->> 'enabled')::boolean, true, 'Admin switches it on');
reset role;

-- Testers only: testers play before the start; nobody else sees him.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_boss(:'d'), null, 'Testers only: Ann sees no boss');
select throws_like(format($$select public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 5, 20, %L)$$, :'d'),
  '%No such event%', 'and can''t send rings');
reset role;

select gen_random_uuid() as t1 \gset
select tests.sign_in(:'tess');
set local role authenticated;
select is(public.hg_boss(:'d') ->> 'id', 'thunder-20261231', 'A test account sees him before the start');
select is((public.hg_boss_rings('thunder-20261231', :'t1', 10, 30, :'d') ->> 'counted')::int, 10, 'Ten rings count');
select is((public.hg_boss_rings('thunder-20261231', :'t1', 10, 30, :'d') ->> 'counted')::int, 10, 'Sent twice: the same answer');
select is((public.hg_boss(:'d') -> 'mine' ->> 'rings')::int, 10, 'and counted once');
select throws_like(format($$select public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 30, 10, %L)$$, :'d'),
  '%Too many rings%', 'More rings than the seconds allow: refused');
select throws_like(format($$select public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 61, 200, %L)$$, :'d'),
  '%1 to 60%', 'Over 60 in a batch: refused');
select is((public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 60, 120, :'d') ->> 'counted')::int, 50, 'The day stops at 60: 50 more count');
select is((public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 5, 20, :'d') ->> 'counted')::int, 0, 'Past the day: counted 0, not an error');
select is((public.hg_boss(:'d') ->> 'left')::numeric, 0.8, '60 of 300 gone');
reset role;

-- Testers only off: the test rings go.
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_set_boss('thunder-20261231', p_testers_only => false) -> 'events' -> 0 ->> 'total')::int, 0, 'Testers only off: the test rings are gone');
reset role;
select is((select count(*)::int from game.boss_runs), 0, 'and their batches');
select is((select players from game.boss_events where id = 'thunder-20261231'), 0, 'and the players');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_boss(:'d'), null, 'Before the start, Ann sees nothing yet');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_boss('thunder-20261231', p_starts_at => now() - interval '1 hour')$$, 'Admin moves the start');
reset role;

select gen_random_uuid() as a1 \gset
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_boss_rings('thunder-20261231', :'a1', 20, 60, :'d') ->> 'counted')::int, 20, 'Ann''s rings count');
reset role;
select tests.sign_in(:'tess');
set local role authenticated;
select is((public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 20, 60, :'d') ->> 'counted')::int, 0, 'A test account''s rings don''t count for real');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select is((public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 30, 60, :'d') ->> 'players')::int, 2, 'Two players');
reset role;
select tests.sign_in(:'dan');
set local role authenticated;
select is((public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 5, 60, :'d') ->> 'counted')::int, 5, 'Dan''s count');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_boss(:'d') -> 'friends', format('[{"id": "%s", "rings": 30}]', :'cat')::jsonb, 'Friends: Cat, not Dan (automatic)');
reset role;

-- Testers only on and off again mid-event: real rings stay.
select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_boss('thunder-20261231', p_testers_only => true)$$, 'Testers only back on');
reset role;
select tests.sign_in(:'tess');
set local role authenticated;
select is((public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 10, 60, :'d') ->> 'counted')::int, 10, 'A tester plays');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_set_boss('thunder-20261231', p_testers_only => false) -> 'events' -> 0 ->> 'total')::int, 55, 'Off again: only the test rings go');
-- Lowering the strength to the total beats him.
select isnt(public.admin_hg_set_boss('thunder-20261231', p_floor => 50, p_per_player => 10) -> 'events' -> 0 ->> 'beaten_at', null, 'Strength lowered below the total: beaten');
select isnt(public.admin_hg_set_boss('thunder-20261231', p_floor => 1000) -> 'events' -> 0 ->> 'beaten_at', null, 'Raised again: still beaten');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 5, 60, :'d') ->> 'counted')::int, 0, 'Beaten: nothing more counts');
select is((public.hg_boss(:'d') ->> 'left')::numeric, 0::numeric, 'and none of him is left');
reset role;

-- He's gone home: the event still answers for 14 days, and late batches are 0.
update game.boss_events set starts_at = now() - interval '3 days', ends_at = now() - interval '1 hour', beaten_at = null where id = 'thunder-20261231';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_boss(:'d') ->> 'id', 'thunder-20261231', 'Ended in the last 14 days: still answered');
select is(public.hg_boss_rings('thunder-20261231', gen_random_uuid(), 5, 60, :'d') ->> 'over', 'true', 'A late new batch: counted 0, over');
select is((public.hg_boss_rings('thunder-20261231', :'a1', 20, 60, :'d') ->> 'counted')::int, 20, 'A late retry of a counted batch answers as before');
reset role;

-- Repeatable: a new visit has its own id and count.
select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_hg_new_boss_visit('thunder', '2027-02-14 05:00+00', '2027-02-16 05:00+00') ->> 'made',
  'thunder-20270214', 'A new visit''s id is the boss and its start');
select is(public.admin_hg_new_boss_visit('thunder', '2027-02-14 05:00+00', '2027-02-16 05:00+00') ->> 'made',
  'thunder-20270214-2', 'Taken: -2');
select throws_like($$select public.admin_hg_new_boss_visit('bigfoot', now(), now() + interval '1 day')$$,
  '%No such boss%', 'Only a boss on the list');
reset role;
select is((select (enabled, testers_only, total, players)::text from game.boss_events where id = 'thunder-20270214'),
  '(f,t,0,0)', 'A new visit starts off, testers only, from nothing');
select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_boss('thunder-20270214', p_enabled => true)$$, 'One visit on');
reset role;
update game.boss_events set seconds_per_ring = 4 where id = 'thunder-20270214';
select tests.sign_in(:'boss');
set local role authenticated;
select throws_like(format($$select public.hg_boss_rings('thunder-20270214', gen_random_uuid(), 5, 10, %L)$$, :'d'),
  '%Too many rings%', 'The pace is the visit''s own: 4 s a ring allows 4 in 10 s');
select throws_like($$select public.admin_hg_set_boss('thunder-20270214-2', p_enabled => true)$$,
  '%overlaps thunder-20270214%', 'Two visits on at once can''t overlap');
select lives_ok($$select public.admin_hg_set_boss('thunder-20270214-2', p_starts_at => '2027-02-20 05:00+00', p_ends_at => '2027-02-22 05:00+00', p_enabled => true)$$,
  'Moved past it, it can be on');
select is((select e ->> 'warning' from jsonb_array_elements(public.admin_hg_boss_overview() -> 'events') e
           where e ->> 'id' = 'thunder-20270214-2') like 'Starts 4 days after thunder-20270214%', true,
  'Within 14 days of the last one: a warning');
select throws_like($$select public.admin_hg_set_boss('thunder-20270214', p_end_now => true)$$,
  '%hasn''t started%', 'End now only once it''s started');
reset role;

-- An ended visit's rings stay, whatever testers only does.
select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_boss('thunder-20261231', p_testers_only => true)$$, 'Testers only on an ended visit');
select is((public.admin_hg_set_boss('thunder-20261231', p_testers_only => false) -> 'events') @> '[{"id": "thunder-20261231", "total": 55}]', true,
  'and off again: its rings are kept');
reset role;

set local role anon;
select throws_ok(format($$select public.hg_boss(%L)$$, :'d'), '42501', null, 'Signed out can''t call it');
reset role;

select * from finish();
