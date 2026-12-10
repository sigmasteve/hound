-- 0367: sponsors once, put on each game. A sponsor's details reach its
-- campaigns on every game; a campaign keeps its own dates, spots and extras;
-- an older Admin's save (the details, no sponsor) finds or makes the sponsor.
select plan(10);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor('{"name":"W Consulting","link":"https://example.com","color":"#1f9e8f","label":"See the offer","message":"Hi","sign":"w consulting"}') as sp \gset
select public.admin_save_sponsor_campaign(jsonb_build_object('sponsorId', :'sp', 'surface', 'fetch_trail',
  'startsAt', now() - interval '1 hour', 'endsAt', now() + interval '10 days', 'placements', '["chip","arch"]'::jsonb, 'continuesDay', 2)) as ft \gset
select public.admin_save_sponsor_campaign(jsonb_build_object('sponsorId', :'sp', 'surface', 'range',
  'startsAt', now() - interval '1 hour', 'endsAt', now() + interval '10 days', 'placements', '["target"]'::jsonb, 'target', 150, 'prizeNote', '20% off')) as rg \gset
reset role;

select is((select name from public.sponsor_campaigns where id = :'rg'), 'W Consulting', 'A campaign takes its sponsor''s details');
select is((select sign_text from public.sponsor_campaigns where id = :'ft'), 'W CONSULTING', '... the sign too');
select is((select range_target from public.sponsor_campaigns where id = :'rg'), 150, 'A game''s extras are its own');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor(jsonb_build_object('id', :'sp', 'name', 'W Consulting Co', 'link', 'https://example.org', 'color', '#e5484d'));
reset role;
select is((select count(*)::int from public.sponsor_campaigns where sponsor_id = :'sp' and name = 'W Consulting Co' and link_url = 'https://example.org' and color = '#e5484d'), 2,
  'Changing the sponsor changes it on both games');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.sponsor_live('range') ->> 'name', 'W Consulting Co', 'The game reads the sponsor as it is now');
reset role;

-- An older Admin's save: the details, no sponsor id.
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor_campaign(jsonb_build_object('surface', 'fetch_trail', 'name', 'Trailmix', 'link', 'https://trailmix.example',
  'startsAt', now() + interval '20 days', 'endsAt', now() + interval '30 days', 'placements', '["chip"]'::jsonb)) as old \gset
select public.admin_save_sponsor_campaign(jsonb_build_object('surface', 'range', 'name', 'trailmix', 'link', 'https://trailmix.example',
  'startsAt', now() + interval '20 days', 'endsAt', now() + interval '30 days', 'placements', '["chip"]'::jsonb)) as old2 \gset
select public.admin_sponsor_campaigns() as o \gset
reset role;
select ok((select sponsor_id from public.sponsor_campaigns where id = :'old') is not null, 'An older save makes the sponsor');
select is((select sponsor_id from public.sponsor_campaigns where id = :'old2'), (select sponsor_id from public.sponsor_campaigns where id = :'old'),
  '... and the same name finds it again');
select is(jsonb_array_length(:'o'::jsonb -> 'sponsors'), 2, 'Admin lists the sponsors once each');
select is((select count(*)::int from jsonb_array_elements(:'o'::jsonb -> 'campaigns') c where c ->> 'sponsorId' = :'sp'), 2, '... and each campaign''s sponsor');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_save_sponsor('{"name":"X","link":"https://x.example"}')$q$, 'Only admins can do that.', 'Only admins make sponsors');
reset role;

select * from finish();
