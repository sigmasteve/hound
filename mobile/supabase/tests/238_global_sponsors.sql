-- 0368: a Global picks its sponsor from the shared list. Picking copies the
-- sponsor on; the sponsor's changes reach the Global; a name typed by an
-- older Admin links (or makes) the sponsor; a blank name unlinks it.
select plan(14);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global, join_closes_at)
values
  ('00000000-0000-0000-0000-0000000368a1', 'Sponsored Steps', 'steps', :'ada', 7, now() - interval '1 day', now() + interval '6 days', true, now() + interval '2 days'),
  ('00000000-0000-0000-0000-0000000368a2', 'Second Steps', 'steps', :'ada', 7, now() - interval '1 day', now() + interval '6 days', true, now() + interval '2 days');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor(jsonb_build_object('name', 'W Consulting', 'link', 'https://example.com', 'color', '#1f9e8f',
  'message', repeat('m', 115), 'logo', 'https://cdn.example/w.png')) as sp \gset
select public.admin_save_sponsor('{"name":"Gone Co","link":"https://gone.example"}') as gone \gset
select public.admin_set_sponsor_archived(:'gone', true);
select lives_ok(format($q$select public.set_challenge_sponsor_v2(%L, jsonb_build_object('sponsor_id', %L, 'presented', true, 'prizes', true, 'prize_note', 'A cap for the winner'))$q$,
  '00000000-0000-0000-0000-0000000368a1', :'sp'), 'An admin picks a sponsor for a Global');
reset role;

select is((select sponsor_name from public.challenges where id = '00000000-0000-0000-0000-0000000368a1'), 'W Consulting', 'Its name is copied on');
select is((select sponsor_url || ' ' || sponsor_logo_url || ' ' || sponsor_color from public.challenges where id = '00000000-0000-0000-0000-0000000368a1'),
  'https://example.com https://cdn.example/w.png #1f9e8f', '... its link, logo and colour');
select is((select char_length(sponsor_message) from public.challenges where id = '00000000-0000-0000-0000-0000000368a1'), 115, '... and its message, longer than 0111''s');
select is((select sponsor_prize_note from public.challenges where id = '00000000-0000-0000-0000-0000000368a1'), 'A cap for the winner', 'The Global keeps its own prize line');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor(jsonb_build_object('id', :'sp', 'name', 'W Consulting Co', 'link', 'https://example.org', 'color', '#e5484d', 'message', 'Hi'));
reset role;
select is((select sponsor_name || ' ' || sponsor_url || ' ' || sponsor_color || ' ' || sponsor_message from public.challenges where id = '00000000-0000-0000-0000-0000000368a1'),
  'W Consulting Co https://example.org #e5484d Hi', 'Changing the sponsor changes it on the Global');
select is((select sponsor_id from public.challenges where id = '00000000-0000-0000-0000-0000000368a1'), :'sp'::uuid, '... and it stays linked');

-- An older Admin types the name (0111's call).
select tests.sign_in(:'ada');
set local role authenticated;
select public.set_challenge_sponsor('00000000-0000-0000-0000-0000000368a2', 'w consulting co', 'Typed', null);
select public.set_challenge_sponsor('00000000-0000-0000-0000-0000000368a1', 'Brand New', 'Hello', null);
reset role;
select is((select sponsor_id from public.challenges where id = '00000000-0000-0000-0000-0000000368a2'), :'sp'::uuid, 'A typed name finds the sponsor');
select ok((select s.link_url is null and s.message = 'Hello' from public.challenges c join public.sponsors s on s.id = c.sponsor_id
           where c.id = '00000000-0000-0000-0000-0000000368a1'), 'A new name makes a sponsor, with no link needed');

select tests.sign_in(:'ada');
set local role authenticated;
select public.set_challenge_sponsor('00000000-0000-0000-0000-0000000368a1', '', null, null);
select public.admin_sponsor_list() as list \gset
select public.admin_sponsor_globals() as globals \gset
reset role;
select ok((select sponsor_id is null and sponsor_name is null from public.challenges where id = '00000000-0000-0000-0000-0000000368a1'), 'A blank name takes the sponsor off');
select ok(not exists (select 1 from jsonb_array_elements(:'list'::jsonb) x where x ->> 'id' = :'gone'), 'An archived sponsor isn''t offered');
select ok(exists (select 1 from jsonb_array_elements(:'list'::jsonb) x where x ->> 'name' = 'Brand New'), '... a new one is');
select is((select x ->> 'sponsorId' from jsonb_array_elements(:'globals'::jsonb) x where x ->> 'id' = '00000000-0000-0000-0000-0000000368a2'), :'sp'::text,
  'Admin sees which Global each sponsor is on');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_sponsor_globals()', 'Only admins can do that.', 'Only admins see them');
reset role;

select * from finish();
