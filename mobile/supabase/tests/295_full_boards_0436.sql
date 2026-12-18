-- 0436: Paw Slots, Long Shot and Bullseye send the whole board (up to 200),
-- not the top 10: everyone who's played first by score, then whoever's
-- joined but not played yet, marked 'played' false.
select plan(9);

select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'America/New_York' where id = :'ann';
select public.soccer_today(:'ann') as today \gset
create temp table ppl as select tests.new_user('P' || i) as id, i from generate_series(1, 13) i;
update public.profiles set time_zone = 'America/New_York' where id in (select id from ppl);

-- ── Paw Slots: 14 players, 12 have spun ──
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day) values
  ('00000000-0000-0000-0000-0000000436a1', 'Big Slots', 'slots', :'ann', 7,
   ((:'today'::date - 1)::timestamp at time zone 'America/New_York'), ((:'today'::date + 6)::timestamp at time zone 'America/New_York'), :'today'::date - 1);
insert into public.challenge_participants (challenge_id, user_id)
  select '00000000-0000-0000-0000-0000000436a1'::uuid, id from ppl union all select '00000000-0000-0000-0000-0000000436a1'::uuid, :'ann'::uuid;
update public.slots_players p set coins = 100 - x.i
  from ppl x where p.user_id = x.id and p.challenge_id = '00000000-0000-0000-0000-0000000436a1' and x.i <= 12;
insert into public.slots_spins (challenge_id, user_id, day, lines, bet, cost, stops, coins)
  select '00000000-0000-0000-0000-0000000436a1'::uuid, id, :'today'::date, 1, 1, 1, array[0, 0, 0], 100 - i from ppl where i <= 12;

select tests.sign_in(:'ann');
set local role authenticated;
select is(jsonb_array_length(public.slots_state('00000000-0000-0000-0000-0000000436a1') -> 'board'), 14, 'Paw Slots: all 14 on the board, not 10');
select is((public.slots_state('00000000-0000-0000-0000-0000000436a1') -> 'board' -> 11 ->> 'played')::boolean, true, 'the 12 who spun come first');
select is((public.slots_state('00000000-0000-0000-0000-0000000436a1') -> 'board' -> 12 ->> 'played')::boolean, false, 'then those who haven''t, played false');
select is((public.slots_state('00000000-0000-0000-0000-0000000436a1') -> 'board' -> 0 ->> 'coins')::int, 99, 'the leader first');
reset role;

-- ── Long Shot and Bullseye: 14 players, 11 have fired ──
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day) values
  ('00000000-0000-0000-0000-0000000436b1', 'Big Range', 'longshot', :'ann', 7,
   ((:'today'::date - 1)::timestamp at time zone 'America/New_York'), ((:'today'::date + 6)::timestamp at time zone 'America/New_York'), :'today'::date - 1),
  ('00000000-0000-0000-0000-0000000436c1', 'Big Meadow', 'bullseye', :'ann', 7,
   ((:'today'::date - 1)::timestamp at time zone 'America/New_York'), ((:'today'::date + 6)::timestamp at time zone 'America/New_York'), :'today'::date - 1);
insert into public.challenge_participants (challenge_id, user_id)
  select c, id from ppl, unnest(array['00000000-0000-0000-0000-0000000436b1', '00000000-0000-0000-0000-0000000436c1']::uuid[]) c
  union all select c, :'ann'::uuid from unnest(array['00000000-0000-0000-0000-0000000436b1', '00000000-0000-0000-0000-0000000436c1']::uuid[]) c;
update public.longshot_players p set points = 50 - x.i, shots = 3
  from ppl x where p.user_id = x.id and p.challenge_id = '00000000-0000-0000-0000-0000000436b1' and x.i <= 11;
update public.bullseye_players p set points = 50 - x.i, arrows = 3
  from ppl x where p.user_id = x.id and p.challenge_id = '00000000-0000-0000-0000-0000000436c1' and x.i <= 11;

select tests.sign_in(:'ann');
set local role authenticated;
select is(jsonb_array_length(public.longshot_state('00000000-0000-0000-0000-0000000436b1') -> 'board'), 14, 'Long Shot: all 14 on the board');
select is((public.longshot_state('00000000-0000-0000-0000-0000000436b1') -> 'board' -> 11 ->> 'played')::boolean, false, 'those who haven''t fired after the 11 who have');
select is(jsonb_array_length(public.bullseye_state('00000000-0000-0000-0000-0000000436c1') -> 'board'), 14, 'Bullseye: all 14 on the board');
select is((public.bullseye_state('00000000-0000-0000-0000-0000000436c1') -> 'board' -> 10 ->> 'played')::boolean, true, 'the 11 who shot first');
select is((public.bullseye_state('00000000-0000-0000-0000-0000000436c1') -> 'board' -> 13 ->> 'played')::boolean, false, 'and the rest last');
reset role;

select * from finish();
