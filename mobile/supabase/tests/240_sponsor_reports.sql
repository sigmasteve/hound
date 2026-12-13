-- 0370: one report per sponsor, its games and its Globals together, for
-- any dates; the index for Admin's list, and a report due until it's sent.
select plan(16);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Tess') as tess \gset
update public.profiles set is_test = true where id = :'tess';

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor('{"name":"W Consulting","link":"https://example.com","color":"#1f9e8f"}') as sp \gset
select public.admin_save_sponsor_campaign(jsonb_build_object('sponsorId', :'sp', 'surface', 'range',
  'startsAt', now() - interval '10 days', 'endsAt', now() - interval '2 days', 'placements', '["chip","bay_screen"]'::jsonb)) as rg \gset
reset role;

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global, join_closes_at)
values ('00000000-0000-0000-0000-0000000370a1', 'December Steps', 'steps', :'ada', 7, now() - interval '3 days', now() + interval '4 days', true, now() + interval '1 day');
update public.challenges set sponsor_id = :'sp' where id = '00000000-0000-0000-0000-0000000370a1';
insert into public.challenge_participants (challenge_id, user_id) values
  ('00000000-0000-0000-0000-0000000370a1', :'ann'), ('00000000-0000-0000-0000-0000000370a1', :'bob');

-- The game: Ann and Bob saw it, Tess (a test account) too.
insert into public.sponsor_stats (campaign_id, user_id, day, placement, views, seconds, taps) values
  (:'rg', :'ann', current_date - 5, 'chip', 3, 30, 1),
  (:'rg', :'bob', current_date - 5, 'bay_screen', 2, 12, 0),
  (:'rg', :'tess', current_date - 5, 'chip', 50, 500, 9);
-- The Global: Ann saw it twice and tapped once.
insert into public.sponsor_views (challenge_id, user_id, placement, day, views) values
  ('00000000-0000-0000-0000-0000000370a1', :'ann', 'presented', current_date - 1, 2);
insert into public.sponsor_link_clicks (challenge_id, user_id, placement) values ('00000000-0000-0000-0000-0000000370a1', :'ann', 'presented');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_sponsor_full_report(:'sp') as r \gset
select public.admin_sponsor_full_report(:'sp', current_date - 2, current_date) as r2 \gset
select public.admin_sponsor_index() as ix \gset
reset role;

select is((:'r'::jsonb) -> 'sponsor' ->> 'name', 'W Consulting', 'The report is the sponsor''s');
select is(((:'r'::jsonb) -> 'totals' ->> 'people')::int, 2, 'Two people reached, the test account left out');
select is(((:'r'::jsonb) -> 'totals' ->> 'views')::int, 7, 'Views from the game and the Global together');
select is(((:'r'::jsonb) -> 'totals' ->> 'taps')::int, 2, '... and taps');
select is(jsonb_array_length((:'r'::jsonb) -> 'games'), 1, 'Its game');
select is((:'r'::jsonb) -> 'games' -> 0 -> 'byPlacement' -> 'chip' ->> 'views', '3', '... by placement');
select is((:'r'::jsonb) -> 'globals' -> 0 ->> 'players', '2', 'Its Global, with its players');
select is(((:'r'::jsonb) -> 'days' -> -1 ->> 'day')::date, current_date, 'Day by day, to today');
select is(jsonb_array_length((:'r2'::jsonb) -> 'games'), 1, 'The last 3 days still take in a game that ended 2 days ago');
select is(((:'r2'::jsonb) -> 'totals' ->> 'views')::int, 2, '... but count only those days');

select ok((select x -> 'due' ->> 'name' = 'Hound Range' from jsonb_array_elements(:'ix'::jsonb) x where x ->> 'id' = :'sp'),
  'Its Hound Range ended: a report is due');

select tests.sign_in(:'ada');
set local role authenticated;
select public.note_sponsor_report(:'sp', 'pdf');
select public.admin_sponsor_index() as ix2 \gset
reset role;
select ok((select x -> 'due' = 'null'::jsonb or x -> 'due' is null from jsonb_array_elements(:'ix2'::jsonb) x where x ->> 'id' = :'sp'),
  'Once its PDF is shared, nothing is due');
select ok((select x ->> 'lastSent' is not null from jsonb_array_elements(:'ix2'::jsonb) x where x ->> 'id' = :'sp'), '... and it says when it was sent');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.admin_sponsor_full_report(%L)$q$, :'sp'), 'Only admins can do that.', 'Only admins see a report');
reset role;

-- 0392: a player a day ahead of UTC (India in the evening) dates their
-- view tomorrow; the report counts it, and the day by day reaches it.
insert into public.sponsor_views (challenge_id, user_id, placement, day, views) values
  ('00000000-0000-0000-0000-0000000370a1', :'bob', 'presented', (now() at time zone 'utc')::date + 1, 1);
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_sponsor_full_report(:'sp') as r3 \gset
reset role;
select is(((:'r3'::jsonb) -> 'totals' ->> 'views')::int, 8, 'A view dated a day ahead of UTC counts');
select is(((:'r3'::jsonb) -> 'days' -> -1 ->> 'day')::date, (now() at time zone 'utc')::date + 1, '... and the day by day reaches it');

select * from finish();
