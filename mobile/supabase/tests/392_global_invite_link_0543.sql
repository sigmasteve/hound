-- 0543: a Global's link page reads it signed out; nothing else.
select plan(3);

select tests.new_user('Ann') as ann \gset

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global) values
  ('00000000-0000-0000-0000-000000054301', 'Year', 'steps', :'ann', 7, now(), now() + interval '7 days', true),
  ('00000000-0000-0000-0000-000000054302', 'Friends', 'steps', :'ann', 7, now(), now() + interval '7 days', false);
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-000000054301', :'ann');

set local role anon;
select is((select name from public.global_challenge_public('00000000-0000-0000-0000-000000054301')), 'Year', 'signed out, the Global''s name');
select is((select participant_count from public.global_challenge_public('00000000-0000-0000-0000-000000054301')), 1, 'and how many are in');
select is((select count(*)::int from public.global_challenge_public('00000000-0000-0000-0000-000000054302')), 0, 'a friends'' challenge shows nothing');
reset role;

select * from finish();
