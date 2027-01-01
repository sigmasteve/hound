-- 0545: the Stats picture and the number sticker are counted.
select plan(4);

select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_workout_share(null, 'stats', 'story', 'auto', 'day', null, array['time', 'pace'], 'share');
select public.note_workout_share(null, 'numbers', 'story', 'auto', null, null, array['time'], 'copy');
select public.note_workout_share(null, 'track', 'story', 'auto', 'day', null, array['time'], 'share');
select public.note_year_recap('pic_stats');
reset role;

select is((select count(*)::int from public.workout_shares where user_id = :'ann'), 3, 'Stats, the number sticker and the track all count');
select is((select count(*)::int from public.workout_shares where user_id = :'ann' and picture in ('stats', 'numbers')), 2, 'with their own picture names');
select is(
  (select (pictures ->> 'stats')::int from public.year_recap_views where user_id = :'ann'),
  1,
  'The year card counts a Stats share'
);
set local role authenticated;
select throws_ok(
  $$select public.note_year_recap('pic_bogus')$$,
  'Unknown action.'
);
reset role;

select * from finish();
