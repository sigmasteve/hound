-- 0366: who swings in 3D golf. A pick is kept (the latest) and logged, bad
-- values are ignored, and Admin sees the counts; nobody else does.
select plan(8);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_golfer('man', 2, 'range');
select public.note_golfer('woman', 4, 'golf');
select public.note_golfer('alien', 2, 'golf');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_golfer('hound', 3, 'puttputt');
select public.note_golfer('woman', 9, 'golf');
reset role;

select is((select kind from public.golfer_picks where user_id = :'ann'), 'woman', 'The latest pick is kept');
select is((select tone from public.golfer_picks where user_id = :'ann'), 4, '... with its tone');
select is((select count(*)::int from public.golfer_pick_log where user_id = :'ann'), 2, 'Every good pick is logged; a bad kind is ignored');
select is((select kind from public.golfer_picks where user_id = :'bob'), 'hound', 'A bad tone is ignored');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_golfer_overview() as o \gset
reset role;
select is((:'o'::jsonb ->> 'woman')::int, 1, 'Admin: one woman');
select is((:'o'::jsonb ->> 'hound')::int, 1, 'Admin: one hound');
select is((:'o'::jsonb -> 'by_game' ->> 'golf')::int, 1, 'Admin: picks by game');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_golfer_overview()', 'not authorized', 'Only admins');
reset role;

select * from finish();
