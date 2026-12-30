-- 0391: a Global's prizes from its sponsor. Admin sets them (codes or one
-- code for everyone), the page shows them without codes, they go out when
-- the Global pays its places (ties win the places they're in), a winner
-- waiting for a code gets the next one added, the counts, and Admin's
-- numbers.
select plan(35);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select (now() at time zone 'utc')::date as today \gset
-- 0532: codes show once a winner has ticked 18+.
insert into public.prize_ok (user_id) values (:'ann'), (:'bob'), (:'cat');

insert into public.sponsors (name, link_url) values ('Acme Shoes', 'https://acme.example/shop') returning id as sp \gset
insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, start_day, is_global, sponsor_id, sponsor_name, sponsor_url)
  values ('Acme Step Off', 'steps', :'ada', 3, now() - interval '4 days', now() - interval '1 day', :'today'::date - 4, true, :'sp', 'Acme Shoes', 'https://acme.example/shop')
  returning id as g \gset
insert into public.challenge_participants (challenge_id, user_id) values (:'g', :'ann'), (:'g', :'bob'), (:'g', :'cat'), (:'g', :'dan');
insert into public.progress_snapshots (challenge_id, user_id, day, steps) values
  (:'g', :'ann', :'today'::date - 3, 9000), (:'g', :'bob', :'today'::date - 3, 7000), (:'g', :'cat', :'today'::date - 3, 7000);

-- The places, as pay_global_places ranks them.
select is((select jsonb_object_agg(user_id, place) from public.global_final_places(:'g')),
  jsonb_build_object(:'ann', 1, :'bob', 2, :'cat', 2), 'Places: Ann 1st, Bob and Cat tied 2nd, Dan never moved');

-- Only an admin sets them.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($$select public.admin_save_sponsor_prizes(%L, '[]')$$, :'g'), 'Only an admin can do that.');
select throws_ok(format($$select public.admin_sponsor_prizes_overview()$$), 'Only an admin can do that.');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($$select public.admin_save_sponsor_prizes(%L, '[{"from":1,"to":1,"title":""}]')$$, :'g'),
  'Each prize needs what it is, like "$50 gift card".');
select throws_ok(format($$select public.admin_save_sponsor_prizes(%L, '[{"title":"Hat"}]')$$, :'g'),
  'Pick the places for "Hat".');
select is(jsonb_array_length(public.admin_save_sponsor_prizes(:'g', jsonb_build_array(
    jsonb_build_object('from', 1, 'to', 1, 'title', '$100 gift card', 'detail', 'Use it at checkout', 'codes', jsonb_build_array('A1', ' A1 ', '')),
    jsonb_build_object('from', 2, 'to', 2, 'title', '$50 gift card', 'codes', jsonb_build_array('B1')),
    jsonb_build_object('everyone', true, 'title', '15% off', 'sharedCode', 'HOUND15', 'link', 'https://acme.example/15')))),
  3, 'Admin saves three prizes');
select is((public.admin_sponsor_prizes_overview(:'sp') -> 'globals' -> 0 ->> 'short')::int, 0,
  'Not ended: a code for each place a prize covers, so none short');
reset role;
select is((select count(*)::int from public.sponsor_prize_codes k join public.sponsor_prizes p on p.id = k.prize_id where p.challenge_id = :'g'),
  2, 'Codes are trimmed, blanks and repeats dropped, none kept for a shared code');

-- Anyone signed in sees them, without codes.
select tests.sign_in(:'dan');
set local role authenticated;
select is(jsonb_array_length(public.challenge_sponsor_prizes(:'g')), 3, 'The page reads the prizes');
select is((select count(*)::int from jsonb_array_elements(public.challenge_sponsor_prizes(:'g')) e where e ? 'code' or e ? 'sharedCode' or e ? 'codes'),
  0, '... with no codes in them');
select is((public.challenge_sponsor_prizes(:'g') -> 2 ->> 'everyone')::boolean, true, '... everyone''s prize last');
select is(public.my_sponsor_prizes(:'g'), '[]'::jsonb, 'Nothing won before it pays');
reset role;
set local role anon;
select throws_ok(format($$select public.challenge_sponsor_prizes(%L)$$, :'g'), '42501', null, 'Signed out: not allowed');
reset role;

-- It ends and pays its places; the prizes go out at commit.
update public.challenges set score_settled_at = now() where id = :'g';
select public.pay_global_places(:'g');
select is((select count(*)::int from public.sponsor_prize_awards), 0, 'Nothing given before the commit (the places may not be written yet)');
set constraints public.sponsor_prize_on_paid immediate;
select is((select count(*)::int from public.sponsor_prize_awards), 6, 'At commit: 1st, both tied 2nds, and everyone who moved');

select tests.sign_in(:'ann');
set local role authenticated;
select is((select jsonb_agg(e ->> 'code' order by e ->> 'title') from jsonb_array_elements(public.my_sponsor_prizes(:'g')) e),
  '["A1", "HOUND15"]'::jsonb, 'Ann: the 1st place code and the shared one');
select is((public.my_sponsor_prizes(:'g') -> 0 ->> 'place')::int, 1, '... with her place');
select is((public.my_sponsor_prizes(:'g') -> 0 ->> 'link'), 'https://acme.example/shop', '... the sponsor''s link when the prize has none');
select is((public.my_sponsor_prizes(:'g') -> 1 ->> 'link'), 'https://acme.example/15', '... and the prize''s own when it has one');
select (public.my_sponsor_prizes(:'g') -> 0 ->> 'id')::bigint as ann_award \gset
select public.note_sponsor_prize(:'ann_award', 'copy');
reset role;
select ok((select seen_at is not null and copied_at is not null and visited_at is null from public.sponsor_prize_awards where id = :'ann_award'),
  'Copying counts as seen and copied');

select tests.sign_in(:'bob');
set local role authenticated;
select public.note_sponsor_prize(:'ann_award', 'visit');
select throws_ok(format($$select public.note_sponsor_prize(%s, 'share')$$, :'ann_award'), 'Unknown: share');
reset role;
select is((select visited_at from public.sponsor_prize_awards where id = :'ann_award'), null, 'Bob can''t count Ann''s');

select is((select count(*)::int from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id
           where p.title = '$50 gift card' and w.place = 2), 2, 'Both tied 2nds win 2nd place');
select is((select count(*)::int from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id
           where p.title = '$50 gift card' and w.code is null), 1, '... one code for two: one waits');
select is((select count(*)::int from public.sponsor_prize_awards where user_id = :'dan'), 0, 'Dan never moved: no prize');

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_sponsor_prizes_overview() -> 'globals' -> 0 ->> 'short')::int, 1, 'Admin sees one code short');
select is((public.admin_sponsor_prizes_overview() ->> 'won')::int, 6, '... six given');
select is((public.admin_sponsor_prizes_overview() ->> 'copied')::int, 1, '... one copied');
-- Adding a code: the one waiting gets it; nobody wins twice.
select ok(jsonb_array_length(public.admin_save_sponsor_prizes(:'g', (
  select jsonb_agg(case when e ->> 'title' = '$50 gift card' then e || jsonb_build_object('codes', jsonb_build_array('B2')) else e end)
  from jsonb_array_elements(public.admin_sponsor_prizes(:'g')) e))) = 3, 'Admin adds a code');
reset role;
select is((select count(*)::int from public.sponsor_prize_awards), 6, 'Saving again gives nothing twice');
select is((select array_agg(code order by code) from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id
           where p.title = '$50 gift card'), array['B1', 'B2'], 'The one waiting gets the new code, the given one stays');

-- A prize given can't be dropped; one never given can.
select tests.sign_in(:'ada');
set local role authenticated;
select ok(jsonb_array_length(public.admin_save_sponsor_prizes(:'g', '[]'::jsonb)) = 3, 'Saving none keeps the given ones');
reset role;
select is((select count(*)::int from public.sponsor_prizes where challenge_id = :'g'), 3, 'Prizes already given stay');

-- A Global that paid before its prizes were set: the first winner to look
-- gets theirs.
insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, start_day, is_global, score_settled_at, places_paid_at)
  values ('Old race', 'steps', :'ada', 3, now() - interval '9 days', now() - interval '6 days', :'today'::date - 9, true, now() - interval '5 days', now() - interval '5 days')
  returning id as old \gset
insert into public.challenge_participants (challenge_id, user_id) values (:'old', :'bob');
insert into public.progress_snapshots (challenge_id, user_id, day, steps) values (:'old', :'bob', :'today'::date - 8, 5000);
insert into public.sponsor_prizes (challenge_id, place_from, place_to, title, shared_code) values (:'old', 1, 3, 'Water bottle', 'BOTTLE');
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.my_sponsor_prizes(:'old') -> 0 ->> 'code'), 'BOTTLE', 'An old Global''s prize goes out when its winner looks');
reset role;

-- A game that keeps its own places (here the 3-Point Contest).
insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, is_global)
  values ('Threes', 'threept', :'ada', 3, now() - interval '4 days', now() - interval '1 day', true) returning id as tp \gset
insert into public.threept_players (challenge_id, user_id, joined_day, place) values (:'tp', :'cat', :'today', 1), (:'tp', :'dan', :'today', null)
  on conflict (challenge_id, user_id) do update set place = excluded.place;
select is((select jsonb_object_agg(user_id, place) from public.global_final_places(:'tp')),
  jsonb_build_object(:'cat', 1), 'A game''s own places are read from its players');

select * from finish();
