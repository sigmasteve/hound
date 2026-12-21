-- 0452: fair match in Pair streaks. Friends ranked by how many of the last 7
-- days they hit their goal next to you, Move points the tie-break; never a
-- test account, someone already paired or someone who hasn't moved; "the same
-- number" both passed on most days; an ask from a match says so; the taps
-- counted once a day for 'shown'; Admin only for admins.
select plan(15);

update public.pair_config set enabled = true, max_pairs = 5 where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Fay') as fay \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set is_test = true where id = :'eve';
insert into public.friendships (requester_id, recipient_id, status)
  select :'ann'::uuid, u, 'accepted' from unnest(array[:'bob', :'cy', :'dee', :'eve', :'fay']::uuid[]) u;
insert into public.pair_streaks (a, b, status, accepted_at, started_on) values (:'ann', :'fay', 'active', now(), current_date);

select public.pair_today(:'ann') as today \gset
-- Ann and Bob: 5 of 7 days over their 10,000 (the same days), the rest low.
-- Cy every day, far more. Dee nothing. Eve (a test account) like Ann.
insert into public.move_board_totals (user_id, day, total)
select u, :'today'::date - k, case
    when u = :'ann'::uuid then case when k in (2, 5) then 2000 else 12000 end
    when u = :'bob'::uuid then case when k in (2, 5) then 3000 else 11000 end
    when u = :'cy'::uuid then 30000
    else 12000 end
from unnest(array[:'ann', :'bob', :'cy', :'eve']::uuid[]) u, generate_series(1, 7) k
on conflict (user_id, day) do update set total = excluded.total;

select tests.sign_in(:'ann');
set local role authenticated;
select public.pair_matches() as m \gset
reset role;

select is((:'m'::jsonb -> 'me' ->> 'hits')::int, 5, 'Ann hit her goal on 5 of the last 7 days');
select is((:'m'::jsonb -> 'friends' -> 0 ->> 'id'), :'bob', 'Bob, on the same days and close in Move points, comes first');
select is((:'m'::jsonb -> 'friends' -> 0 ->> 'match')::boolean, true, 'and is a match');
select is((:'m'::jsonb -> 'friends' -> 0 ->> 'close')::boolean, true, 'within 30% of her Move points');
select is((:'m'::jsonb -> 'friends' -> 0 -> 'number' ->> 'number')::int, 11000, 'The same number: the highest both passed on most days');
select is((:'m'::jsonb -> 'friends' -> 1 ->> 'id'), :'cy', 'Cy (7 of 7, far more) is a match behind Bob');
select ok(not exists (select 1 from jsonb_array_elements(:'m'::jsonb -> 'friends') e where e ->> 'id' = :'eve'), 'Never a test account');
select is((select (e ->> 'match')::boolean from jsonb_array_elements(:'m'::jsonb -> 'friends') e where e ->> 'id' = :'dee'), false, 'Not someone who hasn''t moved');
select is((select (e ->> 'paired')::boolean and not (e ->> 'match')::boolean from jsonb_array_elements(:'m'::jsonb -> 'friends') e where e ->> 'id' = :'fay'), true, 'Not someone already paired');

select tests.sign_in(:'ann');
set local role authenticated;
select public.pair_invite(:'bob', 'number', 11000, true);
select public.pair_invite(p_friend => :'cy', p_kind => 'own');
select public.note_pair_match('shown');
select public.note_pair_match('shown');
select public.note_pair_match('hack');
reset role;
select is((select matched from public.pair_streaks where a = :'ann' and b = :'bob'), true, 'An ask from a match is marked');
select is((select matched from public.pair_streaks where a = :'ann' and b = :'cy'), false, 'An older app''s ask still works, unmarked');
select is((select count(*)::int from public.pair_match_log where user_id = :'ann'), 1, 'Shown counts once a day; unknown taps are ignored');

select tests.sign_in(:'bob');
set local role authenticated;
select is((public.pair_state() -> 'invites' -> 0 -> 'match' ->> 'them_hits')::int, 5, 'Bob''s ask says why it''s a match');
select throws_ok($$select public.admin_pair_matches_overview()$$, 'Admins only.', 'Admin is for admins');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_pair_matches_overview() ->> 'asked_matched_30')::int, 1, 'Admin counts asks from a match');
reset role;

select * from finish();
