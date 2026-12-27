-- 0500: the hound game's battle gear worn on the hound in Hound.
select plan(30);

select is((select count(*)::int from public.kennel_items where id like 'game\_%' and cost_bones = 0 and available_until < current_date), 3,
  'Three pieces, never sold');

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select (now() at time zone 'utc')::date as d \gset

set local role anon;
select throws_ok($$select public.hg_gear('game_helmet', current_date)$$, '42501', null, 'Signed out: no gear');
select throws_ok($$select public.hg_wear('game_helmet', current_date)$$, '42501', null, 'Signed out: nothing to wear');
reset role;

-- Ann wears a Santa hat from the Kennel.
insert into public.kennel_items (id, slot, name, cost_bones) values ('t_hat', 'head', 'Test hat', 10) on conflict do nothing;
select tests.sign_in(:'ann');
set local role authenticated;
select public.my_kennel(:'d');
reset role;
insert into public.kennel_purchases (user_id, item_id, bones) values (:'ann', 't_hat', 10);
update public.kennels set head_id = 't_hat' where user_id = :'ann';

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_gear('game_helmet', :'d') ->> 'on', 'false', 'Off to start');
select is(public.hg_gear('game_helmet', :'d') -> 'owned', '[]'::jsonb, 'Off: making a piece adds nothing');
select is(public.hg_wear('game_helmet', :'d') #>> '{kennel,head_id}', 't_hat', 'Off: nothing goes on');
select throws_ok($$select public.admin_hg_set_gear(true)$$, 'Admins only.', 'Only an admin turns it on');
select throws_ok($$select public.admin_hg_gear_overview()$$, 'Admins only.', 'Only an admin sees the numbers');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_gear(true)$$, 'An admin turns it on');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.hg_gear('t_hat', (now() at time zone 'utc')::date)$$, 'That isn''t a piece of gear.', 'A Kennel item isn''t gear');
select throws_ok($$select public.hg_gear('game_sword', (now() at time zone 'utc')::date)$$, 'That isn''t a piece of gear.', 'An unknown id is refused');
select throws_ok($$select public.hg_wear('game_helmet', (now() at time zone 'utc')::date)$$, 'Make that piece first.', 'Only a piece you own goes on');
select is(public.hg_gear('game_helmet', :'d') -> 'owned', '["game_helmet"]'::jsonb, 'Made: it''s yours');
select is(public.hg_gear('Game_Helmet ', :'d') -> 'owned', '["game_helmet"]'::jsonb, 'Once');
reset role;
select is((select bones from public.kennel_purchases where user_id = :'ann' and item_id = 'game_helmet'), 0, 'at 0 Bones');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_wear('game_helmet', :'d') #>> '{kennel,head_id}', 'game_helmet', 'The helmet goes on in place of the hat');
select is(public.hg_gear_state(:'d') ->> 'worn', 'game_helmet', 'and the game knows it''s worn');
select is(public.hg_wear('game_helmet', :'d') #>> '{kennel,head_id}', 'game_helmet', 'On again: still on');
select is(public.hg_wear(null, :'d') #>> '{kennel,head_id}', 't_hat', 'Off: the hat goes back on');
select is(public.hg_gear_state(:'d') ->> 'worn', null, 'and nothing''s worn');

-- Switching pieces puts the first slot back.
select public.hg_gear('game_bell', :'d');
select public.hg_wear('game_helmet', :'d');
select is(public.hg_wear('game_bell', :'d') -> 'kennel' ->> 'head_id', 't_hat', 'Switching to the bell puts the hat back');
select is(public.hg_gear_state(:'d') #>> '{kennel,neck_id}', 'game_bell', 'and the bell is on');

-- Picked something else in the Kennel since: it stays.
select public.equip_kennel_item(:'d', 'neck', null);
select is(public.hg_wear(null, :'d') #>> '{kennel,neck_id}', null, 'Taking it off leaves the Kennel''s choice');
select public.hg_wear('game_helmet', :'d');
select public.equip_kennel_item(:'d', 'head', null);
select public.hg_wear(null, :'d');
select is(public.hg_gear_state(:'d') #>> '{kennel,head_id}', null, 'A bare head chosen in the Kennel stays bare');
reset role;

-- Turned off with the helmet on: it still comes off.
select tests.sign_in(:'ann');
set local role authenticated;
select public.hg_wear('game_helmet', :'d');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_hg_gear_overview() -> 'owners', '1'::jsonb, 'One owner');
select is((select x ->> 'wearing' from jsonb_array_elements(public.admin_hg_gear_overview() -> 'items') x where x ->> 'id' = 'game_helmet'), '1', 'One wearing the helmet');
select is((select x ->> 'owners' from jsonb_array_elements(public.admin_hg_gear_overview() -> 'items') x where x ->> 'id' = 'game_boots'), '0', 'Nobody has boots');
select public.admin_hg_set_gear(false);
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_wear(null, :'d') #>> '{kennel,head_id}', null, 'Off: gear still comes off');
select is(public.hg_wear('game_helmet', :'d') #>> '{kennel,head_id}', null, 'but doesn''t go on');
select is(public.hg_gear_state(:'d') -> 'owned', '["game_bell", "game_helmet"]'::jsonb, 'Owned pieces stay owned');
reset role;
