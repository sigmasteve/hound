-- 0377: the 3D ballpark (the Derby and Baseball's at-bat) uses the golf
-- games' batter pick, so a pick made there is noted as theirs; any other
-- game is still ignored.
select plan(3);

select tests.new_user('Ann') as ann \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_golfer('woman', 2, 'derby');
select public.note_golfer('man', 4, 'baseball');
select public.note_golfer('hound', 3, 'bowling');
reset role;

select is((select array[kind, game] from public.golfer_picks where user_id = :'ann'), array['man', 'baseball'], 'A pick from Baseball is kept');
select is((select count(*)::int from public.golfer_pick_log where user_id = :'ann' and game in ('derby', 'baseball')), 2, 'The Derby''s and Baseball''s picks are logged');
select is((select count(*)::int from public.golfer_pick_log where user_id = :'ann' and game = 'bowling'), 0, 'Another game is still ignored');

select * from finish();
