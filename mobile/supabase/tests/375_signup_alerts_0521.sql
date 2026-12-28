-- 0521: the new-user admin push waits until it knows which app someone joined.
select plan(31);

select count(*)::int as before from public.admin_signup_alerts \gset
-- One at a time first; the launch-week rush is at the end.
update public.admin_signup_config set group_at = 100 where id;

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Hana') as hana \gset
select tests.new_user('Leo') as leo \gset
select tests.new_user('Nobody') as nobody \gset
-- A game email sign-up: tagged as it's made.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-00000000a521', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'mail-player@test.hound', '{"from": "hound-game"}'::jsonb, now(), now());
\set mail '00000000-0000-0000-0000-00000000a521'

select is((select count(*)::int from public.admin_signup_alerts) - :before, 5, 'Each new profile waits for its alert');
select ok((select sent_at is null and tries = 0 from public.admin_signup_alerts where user_id = :'hana'), 'nothing sent yet');
select ok((select admin_signup_hound and admin_signup_legends from public.profiles where id = :'boss'), 'An admin gets both apps to start');

-- Nobody's opened anything: not ready, no app.
select is(public.admin_signup_app(:'hana'), null, 'Before either app opens, the app is not known');
select is(public.admin_signup_ready(), '[]'::jsonb, 'and nothing is ready');

-- Hana opens Hound on an iPhone.
update public.profiles set last_active_at = now(), app_platform = 'ios' where id = :'hana';
select is(public.admin_signup_app(:'hana'), 'hound', 'Hound''s first open makes it Hound');
select is(public.admin_signup_phone(:'hana', 'hound'), 'iPhone', 'on an iPhone');
update public.profiles set app_device = 'ipad' where id = :'hana';
select is(public.admin_signup_phone(:'hana', 'hound'), 'iPad', 'or an iPad');

-- Leo signs up in Legends on Android: the game's hello.
select tests.sign_in(:'leo');
set local role authenticated;
select public.hg_hello('1.2.0 android 2026-12-26T21:04Z') is not null as hello \gset
reset role;
select is(public.admin_signup_app(:'leo'), 'legends', 'The game''s hello on a new account makes it Legends');
select is(public.admin_signup_phone(:'leo', 'legends'), 'Android', 'with the game''s phone');
select is(public.admin_signup_app(:'mail'), 'legends', 'A game email sign-up is Legends from the start');

-- Leo has no username yet and only just arrived: waits for it.
select ok(not (public.admin_signup_ready() @> jsonb_build_array(jsonb_build_object('id', :'leo'))), 'Legends waits a little for the username');
-- Hana went then: one alert, and claimed.
select ok((select tries = 1 and claimed_at is not null from public.admin_signup_alerts where user_id = :'hana'), 'Hana was handed over');
select ok(not (public.admin_signup_ready() @> jsonb_build_array(jsonb_build_object('id', :'hana'))), 'and not again straight away');

-- The function confirms Hana's.
select is(public.admin_signup_sent(jsonb_build_array(jsonb_build_object('id', :'hana', 'app', 'hound', 'how', 'one'))), 1, 'Marked sent');
select is((select app || '/' || how from public.admin_signup_alerts where user_id = :'hana'), 'hound/one', 'as a Hound alert');
select is(public.admin_signup_sent(jsonb_build_array(jsonb_build_object('id', :'hana', 'app', 'hound', 'how', 'one'))), 0, 'once');

-- Leo picks a username: ready now.
update public.profiles set username = 'luckyrunner' where id = :'leo';
select ok(public.admin_signup_ready() @> jsonb_build_array(jsonb_build_object('id', :'leo', 'app', 'legends', 'how', 'one')), 'With a username, Legends goes');

-- A send that never came back: handed over again after retry_min, not before.
select ok(not (public.admin_signup_ready() @> jsonb_build_array(jsonb_build_object('id', :'leo'))), 'Not handed over twice in a row');
update public.admin_signup_alerts set claimed_at = now() - interval '6 minutes' where user_id = :'leo';
select ok(public.admin_signup_ready() @> jsonb_build_array(jsonb_build_object('id', :'leo')), 'A send not confirmed goes again after 5 minutes');
update public.admin_signup_alerts set claimed_at = now() - interval '6 minutes', tries = 12 where user_id = :'leo';
select ok(not (public.admin_signup_ready() @> jsonb_build_array(jsonb_build_object('id', :'leo'))), 'up to 12 tries (the daily summary still lists them)');

-- Nobody never opens either: after 10 minutes, unknown.
update public.admin_signup_alerts set created_at = now() - interval '11 minutes' where user_id = :'nobody';
select ok(public.admin_signup_ready() @> jsonb_build_array(jsonb_build_object('id', :'nobody', 'how', 'unknown')), 'After 10 minutes with neither app: an alert anyway');

-- What the function words it with.
select is((public.admin_signup_batch_json(array[:'leo']::uuid[]) -> 'people' -> 0 ->> 'username'), 'luckyrunner', 'The batch has the username');
select ok(not (public.admin_signup_batch_json(array[:'leo']::uuid[]) -> 'people' -> 0 ->> 'name_default')::boolean, 'and Leo''s own name is not a default');
select ok((public.admin_signup_batch_json(array[:'leo']::uuid[]) ->> 'legends')::int >= 1, 'and how many joined in Legends');
select ok(jsonb_array_length(public.admin_signup_digest_json() -> 'people') >= 5, 'The daily summary lists the last day''s sign-ups');

-- Launch week: 3 or more in 10 minutes go together.
update public.admin_signup_config set group_at = 3 where id;
select tests.new_user('G1') as g1 \gset
select tests.new_user('G2') as g2 \gset
select tests.new_user('G3') as g3 \gset
update public.profiles set last_active_at = now() where id in (:'g1', :'g2', :'g3');
select ok(public.admin_signup_ready() @> jsonb_build_array(
  jsonb_build_object('id', :'g1', 'how', 'group'), jsonb_build_object('id', :'g2', 'how', 'group'), jsonb_build_object('id', :'g3', 'how', 'group')),
  'A rush goes as one grouped alert');
select public.admin_signup_sent(jsonb_build_array(jsonb_build_object('id', :'g1', 'app', 'hound', 'how', 'group'))) as s \gset
select tests.new_user('G4') as g4 \gset
update public.profiles set last_active_at = now() where id = :'g4';
select ok(not (public.admin_signup_ready() @> jsonb_build_array(jsonb_build_object('id', :'g4'))), 'and the next waits for the next group, 10 minutes on');

-- The Admin page tag.
select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_signup_app_of(:'leo') ->> 'app', 'legends', 'An admin sees which app they joined');
reset role;
select tests.sign_in(:'hana');
set local role authenticated;
select throws_ok(format('select public.admin_signup_app_of(%L)', :'leo'), 'Admins only.', 'Only an admin');
select throws_ok('select public.admin_signup_ready()', '42501', null, 'The queue is the server''s own');
reset role;
