-- 0454: a fast started offline keeps its start, however late it syncs.
select plan(6);

select tests.new_user('Ann') as ann \gset
insert into public.fasting_profiles (user_id, age) values (:'ann', 'ok');

select tests.sign_in(:'ann');
set local role authenticated;
-- Tapped at what was 13 hours ago (8 PM), sent now (9 AM): it syncs.
select ok((public.offline_apply('a1111111-1111-1111-1111-111111111111', 'fasting_start',
  jsonb_build_object('plan_hours', 16, 'started_at', now() - interval '13 hours'),
  now() - interval '13 hours')) ? 'fast_id', 'A start tapped last night and sent this morning syncs');
reset role;
select ok(abs(extract(epoch from (select started_at from public.fasts where user_id = :'ann' and ended_at is null))
  - extract(epoch from now() - interval '13 hours')) < 5, 'It keeps the time it was tapped');
delete from public.fasts where user_id = :'ann';
set local role authenticated;
-- Still no more than 12 hours before the tap.
select is((public.offline_apply('a2222222-2222-2222-2222-222222222222', 'fasting_start',
  jsonb_build_object('plan_hours', 16, 'started_at', now() - interval '26 hours'),
  now() - interval '13 hours')) ->> 'error', 'You can start a fast up to 12 hours back.', 'Still 12 hours back from the tap at most');
-- Never from more than 2 days ago.
select is((public.offline_apply('a3333333-3333-3333-3333-333333333333', 'fasting_start',
  jsonb_build_object('plan_hours', 16, 'started_at', now() - interval '3 days'),
  now() - interval '3 days')) ->> 'error', 'That fast''s start waited too long on the phone to sync.', 'Not from days ago');
-- A tap time from the future counts as now.
select is((public.offline_apply('a4444444-4444-4444-4444-444444444444', 'fasting_start',
  jsonb_build_object('plan_hours', 16, 'started_at', now() - interval '13 hours'),
  now() + interval '1 day')) ->> 'error', 'You can start a fast up to 12 hours back.', 'A tap time in the future is now');
select throws_ok($$select public.fasting_start_offline(16, now(), now())$$, '42501', null, 'Only through offline_apply');
reset role;

select * from finish();
