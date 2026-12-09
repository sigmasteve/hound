-- 0357: holding a Your day ring counts for Admin, by ring and shortcut.
select plan(5);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_today_tap('ring_hold_move');
select public.note_today_tap('ring_hold_move');
select public.note_today_tap('ring_hold_fasting');
select public.note_today_tap('ring_record');
select public.note_today_tap('ring_fast_end');
select public.note_today_tap('ring_made_up');
reset role;
select is((select count(*)::int from public.today_taps where user_id = :'ann' and what = 'ring_made_up'), 0, 'A tap it doesn''t know is dropped');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_today_games_overview() as o \gset
reset role;
select is((:'o')::jsonb -> 'ring_holds_7d' ->> 'move', '2', 'Two holds on Move');
select is((:'o')::jsonb -> 'ring_holds_7d' ->> 'fasting', '1', 'One on Fasting');
select is((:'o')::jsonb ->> 'ring_hold_people_7d', '1', 'One person held a ring');
select ok((:'o')::jsonb -> 'ring_actions_7d' @> '[{"action": "record", "n": 1}, {"action": "fast_end", "n": 1}]'::jsonb, 'The shortcuts picked');

select * from finish();
