-- 0363: sponsor campaigns (Fetch Trail first): one live at a time, counts,
-- the free continue and the after-run treats, Admin's save and report.
select plan(16);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Robot') as robot \gset
update public.profiles set is_test = true where id = :'robot';

select tests.sign_in(:'ann');
set local role authenticated;
select ok(public.sponsor_live('fetch_trail') is null, 'No sponsor yet');
select throws_ok($$ select public.admin_save_sponsor_campaign('{"name": "X", "link": "https://x.test", "startsAt": "2026-01-01", "endsAt": "2027-01-01"}'::jsonb) $$,
  'Only admins can do that.', 'Admins only');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor_campaign(jsonb_build_object(
  'name', 'Trailmix Pet Co.', 'link', 'https://trailmix.test/offer', 'label', 'See the offer', 'color', '#1f9e8f',
  'message', '15% off trail treats', 'sign', 'trailmix · fuel the run',
  'startsAt', now() - interval '1 day', 'endsAt', now() + interval '30 days',
  'placements', jsonb_build_array('chip', 'billboards', 'crash_visit', 'after_run'), 'continuesDay', 1, 'lookTreats', 25)) as cid \gset
-- An older one, ended: never live.
select public.admin_save_sponsor_campaign(jsonb_build_object(
  'name', 'Old Co.', 'link', 'https://old.test', 'startsAt', now() - interval '60 days', 'endsAt', now() - interval '30 days')) as old \gset
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select public.sponsor_live('fetch_trail') as s \gset
reset role;
select is((:'s')::jsonb ->> 'id', :'cid', 'The live campaign');
select is((:'s')::jsonb ->> 'sign', 'TRAILMIX · FUEL THE RUN', 'Its LED sign, in capitals');
select is((:'s')::jsonb ->> 'continuesLeft', '1', 'One free continue today');

-- Counts, in a batch; a made-up placement is dropped.
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_sponsor(:'cid', '[{"placement": "billboards", "views": 3, "seconds": 12}, {"placement": "chip", "taps": 1}, {"placement": "nope", "views": 9}]'::jsonb);
select public.note_sponsor(:'cid', '[{"placement": "billboards", "views": 2, "seconds": 8}]'::jsonb);
reset role;
select is((select views from public.sponsor_stats where campaign_id = :'cid' and user_id = :'ann' and placement = 'billboards'), 5, 'Views add up');
select is((select count(*)::int from public.sponsor_stats where campaign_id = :'cid' and user_id = :'ann'), 2, 'Only known placements');

-- Visit & keep going: a free Golden Bone, once a run.
insert into public.fetch_runs (id, user_id, day, started_at) values ('00000000-0000-0000-0000-00000000c001', :'ann', public.soccer_today(:'ann'), now() - interval '1 minute');
select tests.sign_in(:'ann');
set local role authenticated;
select public.sponsor_visit_continue(:'cid', '00000000-0000-0000-0000-00000000c001') ->> 'golden' as g \gset
select throws_ok($$ select public.sponsor_visit_continue((select id from public.sponsor_campaigns where name = 'Trailmix Pet Co.'), '00000000-0000-0000-0000-00000000c001') $$,
  'Once a run.', 'Once a run');
reset role;
select is(:'g'::text, '1', 'The run has a Golden Bone');
select is((select golden_bones from public.fetch_runs where id = '00000000-0000-0000-0000-00000000c001'), 0, 'And it cost no Bones');

-- The after-run look: treats into the jar, once a day.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.sponsor_look_reward(:'cid') ->> 'treats')::int as t1 \gset
select (public.sponsor_look_reward(:'cid') ->> 'treats')::int as t2 \gset
reset role;
select is(:t1, 25, '25 treats for a look');
select is(:t2, 0, 'Once a day');
select is(public.fetch_jar_balance(:'ann'), 25::bigint, 'In the Treat jar');

-- Paused: not live.
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_set_sponsor_campaign(:'cid', 'pause');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select ok(public.sponsor_live('fetch_trail') is null, 'Paused: nothing shows');
reset role;

-- The robot's counts are left out of the report.
select tests.sign_in(:'robot');
set local role authenticated;
select public.note_sponsor(:'cid', '[{"placement": "chip", "views": 50}]'::jsonb);
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_sponsor_campaigns() as o \gset
reset role;
select is((select c -> 'report' ->> 'views' from jsonb_array_elements((:'o')::jsonb -> 'campaigns') c where c ->> 'id' = :'cid'), '5',
  'Report: 5 views, the test account left out');
select is((select c ->> 'status' from jsonb_array_elements((:'o')::jsonb -> 'campaigns') c where c ->> 'id' = :'cid'), 'paused', 'Status: paused');

select * from finish();
