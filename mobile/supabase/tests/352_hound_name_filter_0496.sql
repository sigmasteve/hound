-- 0496: no slurs in a hound's name, from the Kennel or from naming after
-- sign-up; a name already saved doesn't block other Kennel settings.
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ben') as ben \gset

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.set_kennel(current_date, 'Big F4g', null)$$,
  'That name isn''t allowed on Hound. Try another.', 'A slur is refused in the Kennel');
select is((select name from public.my_kennel(current_date)), 'Scout', 'The old name stays');
select lives_ok($$select public.set_kennel(current_date, 'Spice Girl', null)$$, 'A name that only looks close is fine');
select is((select name from public.my_kennel(current_date)), 'Spice Girl', 'And it saves');
reset role;

select tests.sign_in(:'ben');
set local role authenticated;
select throws_ok($$select public.hound_intro_name(current_date, 'f4g')$$,
  'That name isn''t allowed on Hound. Try another.', 'Naming after sign-up uses the same check');
select is((public.my_hound_intro(current_date) ->> 'named')::boolean, false, 'Still not named');
select public.set_kennel(current_date, null, null);
reset role;

-- A name saved before 0496 is left alone, and doesn't block the care style
-- or saving the same name again.
update public.kennels set name = 'f4g' where user_id = :'ben';
select tests.sign_in(:'ben');
set local role authenticated;
select lives_ok($$select public.set_kennel(current_date, null, 'classic')$$, 'The care style still saves');
select lives_ok($$select public.set_kennel(current_date, 'f4g', 'gentle')$$, 'The same name sent again goes through');
select is((select care_mode from public.my_kennel(current_date)), 'gentle', 'And the care style changed');
reset role;
