-- 0481: a new Global you could join flags Games (my_global_new) until Join's
-- Games chip is opened (mark_globals_seen) or you join; one published ahead
-- of its start flags until a week after it starts.
select plan(9);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Raj') as raj \gset
update public.profiles set time_zone = 'America/New_York' where id = :'bob';
update public.profiles set time_zone = 'Asia/Kolkata' where id = :'raj';

-- Published 10 days ago, starting in 2 days (a Jan 1 Global made early).
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global, join_closes_at, created_at)
  values ('00000000-0000-0000-0000-0000000048a1', '2,027 in 2027', 'distance', :'boss', 365,
          now() + interval '2 days', now() + interval '367 days', true, null, now() - interval '10 days');

select tests.sign_in(:'bob');
set local role authenticated;
select is(public.my_global_new(), 1, 'A Global starting later still flags Games before it starts');
select public.mark_globals_seen();
select is(public.my_global_new(), 0, 'Opening Join''s Games chip clears it');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is(public.my_global_new(), 0, 'Not your own');
reset role;

-- A newer one, for India only: Raj sees it, Bob doesn't.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global, join_closes_at, created_at, audience_countries)
  values ('00000000-0000-0000-0000-0000000048a2', 'Nets', 'steps', :'boss', 7,
          now(), now() + interval '7 days', true, now() + interval '3 days', now() + interval '1 second', array['IN']);
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.my_global_new(), 0, 'Not for your country: no flag');
reset role;
select tests.sign_in(:'raj');
set local role authenticated;
select is(public.my_global_new(), 2, 'Raj never opened the chip: both flag');
reset role;
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000048a2', :'raj');
select tests.sign_in(:'raj');
set local role authenticated;
select is(public.my_global_new(), 1, 'Joined: that one stops flagging');
reset role;

-- Old news: published and started over a week ago.
update public.challenges set created_at = now() - interval '20 days', starts_at = now() - interval '8 days'
  where id = '00000000-0000-0000-0000-0000000048a1';
select tests.sign_in(:'raj');
set local role authenticated;
select is(public.my_global_new(), 0, 'A week after it starts, no flag');
reset role;

-- A test account never.
update public.challenges set created_at = now(), starts_at = now() where id = '00000000-0000-0000-0000-0000000048a1';
update public.profiles set is_test = true where id = :'raj';
select tests.sign_in(:'raj');
set local role authenticated;
select is(public.my_global_new(), 0, 'Test accounts are never flagged');
reset role;

-- Signed out: nothing to call.
set local role anon;
select throws_ok($$select public.my_global_new()$$, '42501', null, 'Signed out can''t call it');
reset role;

