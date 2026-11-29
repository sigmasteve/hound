-- 0288: add power users to a Global challenge. The filter (at least /
-- at most / active lately, not banned, not already in), the preview, the
-- add (a game's own rule skips someone), the saved filter, and Admin.
select plan(15);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Pro') as pro \gset
select tests.new_user('Mid') as mid \gset
select tests.new_user('New') as newbie \gset
select tests.new_user('Gone') as gone \gset
select tests.new_user('Banned') as banned \gset

select tests.sign_in(:'boss');
set local role authenticated;
select public.publish_global_challenge('Race One', 'steps', 7, now() + interval '1 day', now() + interval '8 days') as g1 \gset
select public.publish_global_challenge('Race Two', 'steps', 7, now() + interval '1 day', now() + interval '8 days') as g2 \gset
select public.publish_global_challenge('Race Three', 'steps', 7, now() + interval '1 day', now() + interval '8 days') as g3 \gset
select public.publish_global_challenge('Target', 'steps', 7, now() + interval '1 day', now() + interval '8 days') as target \gset
select public.publish_global_challenge('Derby', 'derby', 7, now() + interval '1 day', now() + interval '8 days') as derby \gset
reset role;
-- G1 to G3 are over.
update public.challenges set starts_at = now() - interval '30 days', join_closes_at = now() - interval '29 days', ends_at = now() - interval '23 days'
  where id in (:'g1', :'g2', :'g3');

-- Pro, Gone and Banned were in all three; Mid in two; New in one.
insert into public.challenge_participants (challenge_id, user_id)
  select g, u from unnest(array[:'g1', :'g2', :'g3']::uuid[]) g, unnest(array[:'pro', :'gone', :'banned']::uuid[]) u;
insert into public.challenge_participants (challenge_id, user_id) values (:'g1', :'mid'), (:'g2', :'mid'), (:'g1', :'newbie');
update public.profiles set last_active_at = now() where id in (:'pro', :'mid', :'newbie', :'banned');
update public.profiles set last_active_at = now() - interval '60 days' where id = :'gone';
update auth.users set banned_until = 'infinity' where id = :'banned';

select tests.sign_in(:'pro');
set local role authenticated;
select throws_ok(format($$select public.admin_global_power_preview(%L, 3)$$, :'target'), 'Admins only.', 'Admins only');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_global_power_preview(:'target', 3, null, 30) ->> 'count')::int, 1, 'In 3+, active in 30 days, not banned: just Pro');
select is(public.admin_global_power_preview(:'target', 3, null, 30) -> 'people' -> 0 ->> 'globals', '3', 'With how many Globals');
select is((public.admin_global_power_preview(:'target', 3, null, null) ->> 'count')::int, 2, 'Any time: Gone too');
select is((public.admin_global_power_preview(:'target', 2, 2, 30) ->> 'count')::int, 1, 'At most 2: just Mid');
select is((public.admin_global_power_preview(:'target', 1, null, 30) ->> 'count')::int, 3, 'At least 1: Pro, Mid and New');
select throws_ok(format($$select public.admin_global_power_preview(%L, 3, 2)$$, :'target'), 'The most has to be at least the fewest.', 'The range must make sense');
select throws_ok(format($$select public.admin_global_power_preview(%L, 3)$$, :'g1'), 'That challenge has ended.', 'Not an ended one');

select is(public.admin_global_power_add(:'target', 2, null, 30, false), '{"added": 2, "skipped": 0}'::jsonb, 'Pro and Mid are added');
reset role;
select is((select count(*)::int from public.challenge_participants where challenge_id = :'target' and user_id in (:'pro', :'mid')), 2, 'They''re in it');
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_global_power_preview(:'target', 2, null, 30) ->> 'count')::int, 0, 'Already in: not matched again');
select is(public.admin_global_power_config(), '{"push": false, "active_days": 30, "max_globals": null, "min_globals": 2}'::jsonb, 'The filter is saved');
-- A Derby that isn't set up takes nobody: skipped, not an error.
select is(public.admin_global_power_add(:'derby', 2, null, 30, false), '{"added": 0, "skipped": 2}'::jsonb, 'A game that won''t take them skips them');
reset role;

delete from public.challenge_participants where challenge_id = :'target' and user_id = :'mid';
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_global_power_overview() ->> 'still_in')::int, 1, 'Admin: one still in');
select is((public.admin_global_power_overview() ->> 'left')::int, 1, 'and one left');
reset role;

select * from finish();
