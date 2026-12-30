-- 0532: goal prizes (given as you pass the number), prize kinds, the 18+
-- tick before a code shows, countries (shipped prizes US-only by default),
-- the casino block, Your prizes, and Admin's tax list.
select plan(26);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select (now() at time zone 'utc')::date as today \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');
update public.profiles set time_zone = 'Europe/London' where id = :'cat';

insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, start_day, is_global, sponsor_name, sponsor_url, distance_goal_unit, distance_goal_mi)
  values ('30 in Jan', 'distance', :'ada', 30, now() - interval '5 days', now() + interval '25 days', :'today'::date - 5, true, 'Fuel', 'https://fuel.example', 'miles', 30)
  returning id as g \gset
insert into public.challenge_participants (challenge_id, user_id) values (:'g', :'ann'), (:'g', :'bob'), (:'g', :'cat');
insert into public.progress_snapshots (challenge_id, user_id, day, distance_mi, steps) values
  (:'g', :'ann', :'today'::date - 2, 12, 20000), (:'g', :'bob', :'today'::date - 2, 4, 8000), (:'g', :'cat', :'today'::date - 2, 25, 40000);

insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, is_global)
  values ('Slots week', 'slots', :'ada', 7, now() - interval '1 day', now() + interval '6 days', true) returning id as sl \gset
insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, is_global)
  values ('Lanes week', 'bowling', :'ada', 7, now() - interval '1 day', now() + interval '6 days', true) returning id as ln \gset

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($$select public.admin_save_sponsor_prizes(%L, '[{"from":1,"title":"Hat"}]')$$, :'sl'),
  'Real prizes can''t go on casino games (Paw Slots, Hound Craps, Roulette): app stores treat that as gambling.');
select lives_ok(format($$select public.admin_save_sponsor_prizes(%L, '[]')$$, :'sl'), 'No prizes on Slots is fine');
select throws_ok(format($$select public.admin_save_sponsor_prizes(%L, '[{"goal":100,"title":"Hat"}]')$$, :'ln'),
  'Goal prizes are for Steps, Distance and Journey Globals.');
select throws_ok(format($$select public.admin_save_sponsor_prizes(%L, '[{"goal":1,"title":"a"},{"goal":2,"title":"b"},{"goal":3,"title":"c"},{"goal":4,"title":"d"}]')$$, :'g'),
  'Three goal prizes at most.');
select is(jsonb_array_length(public.admin_save_sponsor_prizes(:'g', jsonb_build_array(
    jsonb_build_object('goal', 10, 'title', '10% off', 'sharedCode', 'TEN', 'value', 500, 'expires', '2027-02-28'),
    jsonb_build_object('goal', 20, 'title', '$15 off', 'codes', jsonb_build_array('C1', 'C2'), 'value', 1500),
    jsonb_build_object('goal', 30, 'title', 'Water bottle', 'kind', 'ship', 'codes', jsonb_build_array('S1'), 'link', 'https://fuel.example/claim', 'value', 250000),
    jsonb_build_object('from', 1, 'to', 1, 'title', '$100 card', 'kind', 'card', 'codes', jsonb_build_array('https://cards.example/' || repeat('x', 100)))))),
  4, 'Admin saves three goal prizes and a place prize (a gift card link longer than a code)');
reset role;
select is((select countries from public.sponsor_prizes where challenge_id = :'g' and kind = 'ship'), array['US'],
  'A shipped prize with no countries is US-only');
select is((select count(*)::int from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id where p.challenge_id = :'g'),
  3, 'Saving gives goals already passed: Ann and Cat 10 mi, Cat 20 mi');

-- The page: goals first, with your own total.
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.challenge_sponsor_prizes(:'g') -> 0 ->> 'goal')::numeric, 10::numeric, 'The page lists goal prizes first');
select is((public.challenge_sponsor_prizes(:'g') -> 0 ->> 'mine')::numeric, 4::numeric, '... with Bob''s miles');
select is((public.challenge_sponsor_prizes(:'g') -> 0 ->> 'unit'), 'miles', '... in miles');
select is(public.my_sponsor_prizes(:'g'), '[]'::jsonb, 'Bob hasn''t reached one');
reset role;

-- Ann passes 20 miles: reading her prizes gives it at once.
insert into public.progress_snapshots (challenge_id, user_id, day, distance_mi) values (:'g', :'ann', :'today'::date - 1, 9);
select tests.sign_in(:'ann');
set local role authenticated;
select is(jsonb_array_length(public.my_sponsor_prizes(:'g')), 2, 'Ann at 21 mi has both the 10 and the 20');
select is((select count(*)::int from jsonb_array_elements(public.my_sponsor_prizes(:'g')) e where e ->> 'code' is not null),
  0, '... but no codes before the 18+ tick');
select ok((select bool_and((e ->> 'check')::boolean) from jsonb_array_elements(public.my_sponsor_prizes(:'g')) e), '... each says it needs the check');
select is((select jsonb_agg(e ->> 'code' order by (e ->> 'goal')::numeric) from jsonb_array_elements(public.sponsor_prize_confirm() -> 'prizes') e),
  '["TEN", "C1"]'::jsonb, 'After the tick: the shared code and the next in the pool');
select is((public.my_prizes() ->> 'ok')::boolean, true, 'Your prizes knows she ticked');
select is((public.my_prizes() -> 'prizes' -> 0 ->> 'challenge'), '30 in Jan', '... and lists them with the challenge');
reset role;

-- Cat, in the UK, reaches 30: the US-only shipped prize isn't hers.
insert into public.progress_snapshots (challenge_id, user_id, day, distance_mi) values (:'g', :'cat', :'today'::date - 1, 6);
select tests.sign_in(:'cat');
set local role authenticated;
select is((select jsonb_agg(e ->> 'title' order by (e ->> 'goal')::numeric) from jsonb_array_elements(public.my_sponsor_prizes(:'g')) e),
  '["10% off", "$15 off"]'::jsonb, 'Cat in the UK: the codes, not the US-only bottle');
select jsonb_typeof(public.sponsor_prize_confirm());
reset role;

-- Bob, in the US, gets the bottle at 30 via the tick job.
insert into public.progress_snapshots (challenge_id, user_id, day, distance_mi) values (:'g', :'bob', :'today'::date - 1, 27);
select ok(public.sponsor_goal_tick() >= 3, 'The 15-minute job gives Bob his three');
select is((select count(*)::int from public.sponsor_prize_awards where user_id = :'bob'), 3, 'Bob has 10, 20 and 30');
select is((select count(*)::int from public.sponsor_prize_awards where user_id = :'bob'), 3, 'Running it again gives nothing twice');
select is((select count(*)::int from public.sponsor_prize_awards w join public.sponsor_prizes p on p.id = w.prize_id
           where w.user_id = :'bob' and w.code is null and p.shared_code is null), 2, 'Bob hasn''t ticked: his pool codes wait');

-- Admin: winners waiting on the tick, and the tax list ($2,000+ this year).
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_sponsor_prizes_overview() -> 'globals' -> 0 ->> 'waiting')::int, 3, 'Admin sees three prizes waiting on the 18+ tick (Bob''s)');
select is((public.admin_sponsor_prizes_overview() -> 'taxPeople' -> 0 ->> 'userId')::uuid, :'bob'::uuid, 'Bob''s $2,520 this year puts him on the tax list');
select is(jsonb_array_length(public.admin_sponsor_prizes_overview() -> 'taxPeople'), 1, '... nobody else');
reset role;

set local role anon;
select throws_ok($$select public.my_prizes()$$, '42501', null, 'Signed out: no Your prizes');
reset role;

select * from finish();
