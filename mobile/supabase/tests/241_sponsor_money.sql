-- 0371: a price for each thing a sponsor bought, what it brought, and the
-- finances across sponsors.
select plan(15);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor('{"name":"W Consulting","link":"https://example.com"}') as sp \gset
select public.admin_save_sponsor('{"name":"Other Co","link":"https://other.example"}') as sp2 \gset
select public.admin_save_sponsor_campaign(jsonb_build_object('sponsorId', :'sp', 'surface', 'range',
  'startsAt', now() - interval '10 days', 'endsAt', now() + interval '5 days', 'placements', '["chip"]'::jsonb)) as rg \gset
reset role;

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global, join_closes_at)
values ('00000000-0000-0000-0000-0000000371a1', 'December Steps', 'steps', :'ada', 7, now() - interval '3 days', now() + interval '4 days', true, now() + interval '1 day');
update public.challenges set sponsor_id = :'sp' where id = '00000000-0000-0000-0000-0000000371a1';

insert into public.sponsor_stats (campaign_id, user_id, day, placement, views, seconds, taps) values
  (:'rg', :'ann', current_date - 2, 'chip', 300, 60, 4),
  (:'rg', :'bob', current_date - 2, 'chip', 100, 20, 1);
insert into public.sponsor_views (challenge_id, user_id, placement, day, views) values
  ('00000000-0000-0000-0000-0000000371a1', :'ann', 'presented', current_date - 1, 100);

select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok(format($q$select public.admin_save_sponsor_deal(jsonb_build_object('sponsorId', %L, 'campaignId', %L, 'amount', 500, 'status', 'invoiced', 'invoicedOn', current_date - 40))$q$, :'sp', :'rg'),
  'A price for their Hound Range');
select lives_ok(format($q$select public.admin_save_sponsor_deal(jsonb_build_object('sponsorId', %L, 'challengeId', '00000000-0000-0000-0000-0000000371a1', 'amount', 250.50, 'status', 'paid'))$q$, :'sp'),
  'A price for their Global, paid');
select lives_ok(format($q$select public.admin_save_sponsor_deal(jsonb_build_object('sponsorId', %L, 'campaignId', %L, 'amount', 600, 'status', 'invoiced', 'invoicedOn', current_date - 40))$q$, :'sp', :'rg'),
  'Setting it again changes it');
select throws_ok(format($q$select public.admin_save_sponsor_deal(jsonb_build_object('sponsorId', %L, 'campaignId', %L, 'amount', 100))$q$, :'sp2', :'rg'),
  'That game isn''t this sponsor''s.', 'A price only for their own things');
select public.admin_save_sponsor_deal(jsonb_build_object('sponsorId', :'sp', 'label', 'Holiday package', 'amount', 100)) as pkg \gset
select public.admin_sponsor_value(:'sp') as v \gset
select public.admin_sponsor_finance() as f \gset
reset role;

select is((select count(*)::int from public.sponsor_deals where sponsor_id = :'sp'), 3, 'One price per game, plus the package');
select is((:'v'::jsonb ->> 'booked')::bigint, 95050::bigint, 'Booked: $600 + $250.50 + $100, in cents');
select is((:'v'::jsonb ->> 'paid')::bigint, 25050::bigint, 'Paid: the Global');
select is((:'v'::jsonb ->> 'owed')::bigint, 70000::bigint, 'Owed: the range and the package');
select is((:'v'::jsonb ->> 'people')::int, 2, 'What the priced things brought: two people');
select is((:'v'::jsonb ->> 'views')::int, 500, '... 500 views');
select is((select (i ->> 'views')::int from jsonb_array_elements(:'v'::jsonb -> 'items') i where i ->> 'refId' = :'rg'), 400, 'Each thing with its own reach');
select is((:'f'::jsonb -> 'totals' ->> 'overdue')::bigint, 60000::bigint, 'An invoice 40 days old is overdue');
select is((:'f'::jsonb -> 'owedList' -> 0 ->> 'item'), 'Hound Range', 'What''s owed, oldest invoice first');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_delete_sponsor_deal(:'pkg');
reset role;
select is((select count(*)::int from public.sponsor_deals where sponsor_id = :'sp'), 2, 'A price can be taken off');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_sponsor_finance()', 'Only admins can do that.', 'Only admins see the money');
reset role;

select * from finish();
