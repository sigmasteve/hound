-- 0493: hg_hello's Hound level and rank.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_hello('0.2.0') ->> 'hound_level')::int, 0, 'A new player is level 0');
select is(public.hg_hello('0.2.0') ->> 'rank', 'pup', 'and a Pup');
reset role;
update public.profiles set xp_total = 350 where id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_hello('0.2.0') ->> 'hound_level')::int, 5, '350 XP is level 5');
select is(public.hg_hello('0.2.0') ->> 'rank', 'tracker', 'a Tracker');
reset role;
update public.profiles set xp_total = 4400 where id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_hello('0.2.0') ->> 'rank', 'legend', '4,400 XP is a Legend');
select is(public.hg_hello('0.2.0') ->> 'hound', 'Scout', 'and the rest is as before');
reset role;

select * from finish();
