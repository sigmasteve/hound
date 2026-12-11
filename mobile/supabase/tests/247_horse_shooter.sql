-- 0378: H-O-R-S-E in 3D uses the golf games' pick, so a pick made there is
-- noted as H-O-R-S-E's.
select plan(2);

select tests.new_user('Ann') as ann \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_golfer('woman', 5, 'horse');
reset role;

select is((select array[kind, game] from public.golfer_picks where user_id = :'ann'), array['woman', 'horse'], 'A pick from H-O-R-S-E is kept');
select is((select count(*)::int from public.golfer_pick_log where user_id = :'ann' and game = 'horse'), 1, '... and logged');

select * from finish();
