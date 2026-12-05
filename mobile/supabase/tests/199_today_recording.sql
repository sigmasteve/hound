-- 0322: Today's taps take the recording ring.
select plan(2);

select tests.new_user('Ann') as ann \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_today_tap('recording_seen');
select public.note_today_tap('recording');
select public.note_today_tap('recording');
reset role;
select is((select n from public.today_taps where user_id = :'ann' and what = 'recording'), 2, 'Taps on the recording ring count');
select is((select n from public.today_taps where user_id = :'ann' and what = 'recording_seen'), 1, 'And the days it showed');

select * from finish();
