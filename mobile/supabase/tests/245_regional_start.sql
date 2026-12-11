-- 0376: a Global for some countries opens at their midnight, ends at the
-- last midnight after its last day, and goes back to the creator's
-- midnight when the countries come off. Not once it has opened.
select plan(7);

select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'America/New_York' where id = :'ada';

-- Starts on a day a week out, at New York's midnight, as Create sets it.
select (current_date + 7) as d \gset
select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Nets for India', 'nets', 7,
  (:'d'::date)::timestamp at time zone 'America/New_York',
  ((:'d'::date) + 3)::timestamp at time zone 'America/New_York') as g \gset
select public.admin_set_challenge_audience(:'g', array['IN']);
reset role;

select is((select starts_at from public.challenges where id = :'g'), (:'d'::date)::timestamp at time zone 'Asia/Kolkata',
  'For India: it opens at midnight in India');
select is((select ends_at from public.challenges where id = :'g'), ((:'d'::date) + 7)::timestamp at time zone 'Asia/Kolkata',
  '... and ends at India''s midnight after the last day');
select is((select join_closes_at from public.challenges where id = :'g'), ((:'d'::date) + 3)::timestamp at time zone 'Asia/Kolkata',
  '... joining closes 3 days in, India''s time');
select is((select start_day from public.challenges where id = :'g'), :'d'::date, 'The first day is the same date');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_set_challenge_audience(:'g', array['IN', 'US']);
reset role;
select is((select array[starts_at, ends_at] from public.challenges where id = :'g'),
  array[(:'d'::date)::timestamp at time zone 'Asia/Kolkata', ((:'d'::date) + 7)::timestamp at time zone 'Pacific/Honolulu'],
  'India and the US: opens at the first midnight, ends at the last');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_set_challenge_audience(:'g', '{}');
reset role;
select is((select array[starts_at, ends_at] from public.challenges where id = :'g'),
  array[(:'d'::date)::timestamp at time zone 'America/New_York', ((:'d'::date) + 7)::timestamp at time zone 'America/New_York'],
  'Everyone again: back on the creator''s midnight');

-- Once it has opened, it stays.
update public.challenges set starts_at = now() - interval '1 hour', start_day = current_date where id = :'g';
select starts_at as opened from public.challenges where id = :'g' \gset
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_set_challenge_audience(:'g', array['IN']);
reset role;
select is((select starts_at from public.challenges where id = :'g'), :'opened'::timestamptz, 'Not once it has opened');

select * from finish();
