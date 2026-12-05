-- 0323: End early on Pack Wars and a Chase, whose lengths are checked.
select plan(8);

select tests.new_user('Ann') as ann \gset
\set TODAY '(now() at time zone ''utc'')::date'

-- Ann's 14-day Pack Wars, on its sixth day.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day)
values ('bbbbbbbb-0000-0000-0000-000000000001', 'Packs', 'packs', :'ann', 14,
  (:TODAY - 5)::timestamptz, (:TODAY - 5)::timestamptz + interval '14 days', :TODAY - 5);
-- And her 10-day Chase, on its second day.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day, tag_mode)
values ('bbbbbbbb-0000-0000-0000-000000000002', 'Chase', 'tag', :'ann', 10,
  (:TODAY - 1)::timestamptz, (:TODAY - 1)::timestamptz + interval '10 days', :TODAY - 1, 'chase');

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format($q$select public.end_challenge_early('bbbbbbbb-0000-0000-0000-000000000001', %L)$q$, :TODAY),
  'Pack Wars ends early on day 6');
select is((select duration_days from public.challenges where id = 'bbbbbbbb-0000-0000-0000-000000000001'), 6, 'Six days long now');
select lives_ok(format($q$select public.end_challenge_early('bbbbbbbb-0000-0000-0000-000000000002', %L)$q$, :TODAY),
  'A Chase ends early on day 2');
select is((select duration_days from public.challenges where id = 'bbbbbbbb-0000-0000-0000-000000000002'), 2, 'Two days long now');
reset role;

-- New ones still keep to their lengths, and none grows past the most.
select throws_ok($q$insert into public.challenges (name, kind, duration_days, starts_at, ends_at)
  values ('Short packs', 'packs', 5, now(), now() + interval '5 days')$q$,
  'P0001', 'Pack Wars runs 7 to 30 days.', 'A new Pack Wars is still 7 days at least');
select throws_ok($q$update public.challenges set duration_days = 31 where id = 'bbbbbbbb-0000-0000-0000-000000000001'$q$,
  'P0001', 'Pack Wars runs 7 to 30 days.', 'and can''t grow past 30');
select throws_ok($q$insert into public.challenges (name, kind, duration_days, starts_at, ends_at, tag_mode)
  values ('Long chase', 'tag', 20, now(), now() + interval '20 days', 'chase')$q$,
  '23514', 'A chase runs 3 to 14 days.', 'A new Chase is still 14 days at most');
select throws_ok($q$update public.challenges set duration_days = 15 where id = 'bbbbbbbb-0000-0000-0000-000000000002'$q$,
  '23514', 'A chase runs 3 to 14 days.', 'and can''t grow past 14');

select * from finish();
