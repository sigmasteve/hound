-- 0497: the hound game's progress saved to the account.
select plan(24);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset

-- Signed out: nothing.
set local role anon;
select throws_ok($$select public.hg_save_get()$$, '42501', null, 'Signed out: no save to read');
select throws_ok($$select public.hg_save_put(0, '{}')$$, '42501', null, 'Signed out: no saving');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select * from game.saves$$, '42501', null, 'The table isn''t readable from the app');
select is(public.hg_save_get(), null, 'No save yet');
select is(public.hg_save_put(5, '{"lvl": 1}') - 'updated_at',
  '{"saved": false, "why": "conflict", "rev": 0, "data": null}'::jsonb, 'With no save, only rev 0 saves');
select is(public.hg_save_put(0, '{"lvl": 1}') - 'updated_at', '{"saved": true, "rev": 1}'::jsonb, 'The first save is rev 1');
select is(public.hg_save_get() - 'updated_at', '{"rev": 1, "data": {"lvl": 1}}'::jsonb, 'and reads back');
select is(public.hg_save_put(1, '{"lvl": 2}') ->> 'rev', '2', 'The next save is rev 2');
select is(public.hg_save_put(1, '{"lvl": 9}') - 'updated_at',
  '{"saved": false, "why": "conflict", "rev": 2, "data": {"lvl": 2}}'::jsonb, 'An old rev gets the stored copy back');
select is(public.hg_save_put(0, '{"lvl": 0}') ->> 'why', 'conflict', 'A reinstall''s 0 doesn''t overwrite');
select is(public.hg_save_get() -> 'data', '{"lvl": 2}'::jsonb, 'and nothing changed');
select throws_ok($$select public.hg_save_put(2, '[1, 2]')$$, 'A save is a JSON object.', 'A save is an object');
select throws_ok($$select public.hg_save_put(2, null)$$, 'A save is a JSON object.', 'and not null');
select is(public.hg_save_put(2, jsonb_build_object('blob', repeat('x', 70000))) ->> 'why', 'too_big', 'Over 64 KB is refused');
select is(public.hg_save_get() ->> 'rev', '2', 'and stores nothing');
select is(public.hg_save_put(2, jsonb_build_object('blob', repeat('x', 60000))) ->> 'rev', '3', 'Under 64 KB saves');
select throws_ok($$select public.admin_hg_saves_overview()$$, 'Admins only.', 'Only an admin sees the counts');
reset role;

select is((select prev from game.saves where user_id = :'ann'), '{"lvl": 2}'::jsonb, 'The copy before the last save is kept');

-- Bob is on his own save.
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_save_get(), null, 'Someone else''s save isn''t yours');
reset role;

-- 600 saves a day.
update game.save_days set saves = 600 where user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_save_put(3, '{"lvl": 4}') ->> 'why', 'limit', '600 saves a day');
reset role;

select is((select row(saves, conflicts, too_big, limited)::text from game.save_days where user_id = :'ann'),
  '(600,3,1,1)', 'Refusals are counted');

select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_hg_saves_overview() -> 'accounts', '1'::jsonb, 'Admin: one account with a save');
select is((public.admin_hg_saves_overview() ->> 'conflicts_7d')::int, 3, 'Admin: the conflicts');
reset role;

delete from auth.users where id = :'ann';
select is((select count(*)::int from game.saves), 0, 'A deleted account takes its save with it');

select * from finish();
