-- 0351: Globals for some countries, your country on the boards, holidays
-- by country, kilometres.
select plan(20);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Raj') as raj \gset
select tests.new_user('Lea') as lea \gset
select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'boss', :'ann');
update public.profiles set time_zone = 'Asia/Kolkata' where id = :'raj';
update public.profiles set time_zone = 'America/Toronto' where id = :'lea';

select tests.sign_in(:'boss');
set local role authenticated;
select public.publish_global_challenge('Monsoon Move', 'steps', 7, now() - interval '1 hour', now() + interval '6 days') as m \gset
select public.publish_global_challenge('World Walk', 'steps', 7, now() - interval '1 hour', now() + interval '6 days') as w \gset
select public.admin_set_challenge_audience(:'m', array['in', 'IN', 'xx1']);
select is(public.admin_audience_count(array['IN']), 1, 'Admin sees who it reaches');
reset role;
select is((select audience_countries from public.challenges where id = :'m'), array['IN'], 'Countries cleaned up');

-- Who sees it, who can join.
select tests.sign_in(:'raj');
set local role authenticated;
select ok(exists (select 1 from public.list_global_challenges() where id = :'m'), 'India sees the India one');
select is((select audience_countries from public.list_global_challenges() where id = :'m'), array['IN'], '... knowing who it''s for');
select lives_ok(format($q$select public.join_global_challenge(%L)$q$, :'m'), 'and joins it');
select is((select local_count from public.list_global_challenges() where id = :'m'), 1, 'One playing in India');
select tests.sign_in(:'ann');
set local role authenticated;
select ok(not exists (select 1 from public.list_global_challenges() where id = :'m'), 'The US doesn''t see it');
select ok(exists (select 1 from public.list_global_challenges() where id = :'w'), '... but sees one for everyone');
reset role;
select throws_ok(format($q$insert into public.challenge_participants (challenge_id, user_id) values (%L, %L)$q$, :'m', :'ann'),
  'This challenge is for people in India.', 'and can''t join it');
select ok(not exists (select 1 from public.auto_join_candidates(:'ann') where id = :'m'), 'Not in a new user''s first games elsewhere');
select ok(exists (select 1 from public.auto_join_candidates(:'lea') where id = :'w'), 'The one for everyone still is');

-- Your country on the boards: from 5 players.
create temp table canada_people as select tests.new_user('C' || g) as id from generate_series(1, 4) g;
update public.profiles set time_zone = 'America/Toronto' where name in ('C1', 'C2', 'C3', 'C4');
insert into public.challenge_participants (challenge_id, user_id) select :'w', id from public.profiles where name in ('C1', 'C2', 'C3');
insert into public.challenge_participants (challenge_id, user_id) values (:'w', :'lea');
select tests.sign_in(:'lea');
set local role authenticated;
select is(public.challenge_country_board(:'w'), null, 'Four in Canada: no country tab');
reset role;
insert into public.challenge_participants (challenge_id, user_id) select :'w', id from public.profiles where name = 'C4';
select tests.sign_in(:'lea');
set local role authenticated;
select is((select jsonb_array_length(public.challenge_country_board(:'w') -> 'members')), 5, 'Five: the Canada tab');
select is(public.challenge_country_board(:'w') ->> 'name', 'Canada', '... by name');

-- Holidays by country.
select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_save_holiday_run(null, 'diwali', current_date - 1, current_date + 3) as dv \gset
select public.admin_set_holiday_audience(:'dv', array['IN'], true);
select tests.sign_in(:'raj');
set local role authenticated;
select is(public.get_holiday_theme() ->> 'theme', 'diwali', 'Diwali in India');
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.get_holiday_theme(), null, 'Not in the US');
select is(jsonb_array_length(public.holiday_opt_in_offers()), 1, '... where it''s offered');
select public.set_holiday_opt_in(:'dv', true);
select is(public.get_holiday_theme() ->> 'theme', 'diwali', 'and shows once turned on');

-- Kilometres.
select public.set_distance_unit('km');
select public.set_distance_unit('furlongs');
reset role;
select is((select distance_unit from public.profiles where id = :'ann'), 'km', 'The unit is kept');
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_regional_overview() ->> 'km')::int, 1, 'Admin: one on km');
reset role;
