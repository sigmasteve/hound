-- 0431: Hound Craps' Top board lists everyone at the table: past 25, and
-- those who've joined but not rolled yet (no place, after the ranked).
select plan(5);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select public.soccer_today(:'ann') as today \gset

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Craps Week', 'craps', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
select public.craps_setup_global(:'g');
reset role;
update public.challenges set start_day = :'today' where id = :'g';

-- 30 who've rolled (Ann last, with the least), and 2 who haven't.
create temp table people as
  select i, tests.new_user('P' || i) as id from generate_series(1, 31) i;
insert into public.craps_players (challenge_id, user_id, joined_day, chips, rolls)
  select :'g', id, :'today', 1000 - i, case when i <= 29 then 3 else 0 end from people;
insert into public.craps_players (challenge_id, user_id, joined_day, chips, rolls) values (:'g', :'ann', :'today', 10, 4);

select tests.sign_in(:'ann');
set local role authenticated;
select public.craps_board(:'g', 'top') as bd \gset
select is((:'bd'::jsonb) ->> 'played', '30', 'Thirty have rolled');
select is(jsonb_array_length((:'bd'::jsonb) -> 'rows'), 32, 'The Top board has all 32 at the table, not 25 and you');
select is((:'bd'::jsonb) -> 'me' ->> 'pos', '30', 'Ann is 30th');
select is((select count(*)::int from jsonb_array_elements((:'bd'::jsonb) -> 'rows') r where r -> 'pos' = 'null'::jsonb), 2,
  'The two who haven''t rolled have no place ...');
select is((select array_agg(r -> 'pos' = 'null'::jsonb order by o) from jsonb_array_elements((:'bd'::jsonb) -> 'rows') with ordinality x(r, o) where o >= 30),
  array[false, true, true], '... and come after everyone ranked');
reset role;

select * from finish();
