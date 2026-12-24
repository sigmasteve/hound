-- 0488: the hound game pays Paw Coins into the Prize Counter's wallet.
select plan(31);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset
select (now() at time zone 'utc')::date as d \gset
select public.hg_seed('bridge', :'d') as seed \gset
insert into game.levels (id, name, sort, seed, moves, max_score, min_seconds) values
  ('logjam', 'The log jam', 2, 42, 30, 9000, 5),
  ('pond', 'The pond', 3, 43, 30, 9000, 5),
  ('den', 'The den', 4, 44, 30, 9000, 5),
  ('barn', 'The barn', 5, 45, 30, 9000, 5),
  ('hill', 'The hill', 6, 46, 30, 9000, 5);

select tests.sign_in(:'ann');
set local role authenticated;
-- Off to start: nothing pays.
select is(public.hg_submit_score('00000000-0000-0000-0000-00000000000a', 'bridge', :'d', :seed, 3000, 4, 90, true) #>> '{coins,paid}', '0', 'Off: nothing pays');
select is(public.hg_submit_score('00000000-0000-0000-0000-00000000000a', 'bridge', :'d', :seed, 3000, 4, 90, true) #>> '{coins,on}', 'false', 'and says it''s off');
select is(public.hg_find('acorn', :'d') #>> '{paid}', '0', 'Off: a find pays nothing');
select throws_ok($$select public.admin_hg_set_coins(true, null, null, null, null, null, null)$$, 'Admins only.', 'Only an admin turns it on');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_coins(true, null, null, null, null, 60, null)$$, 'An admin turns it on (at 0488''s 60 a day; 0495 made it 100)');
select throws_ok($$select public.admin_hg_set_coins(null, -1, null, null, null, null, null)$$, 'Those numbers are out of range.', 'Numbers are checked');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_find('acorn', :'d') #>> '{paid}', '5', 'A find on a day you''ve played pays 5');
select is(public.hg_find('acorn', :'d') #>> '{paid}', '0', 'The same find twice in a day pays once');
-- A daily win: 15, and the level's first win ever: 50 more.
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000001', 'logjam', :'d', 42, 3000, 4, 90, true) -> 'coins',
  '{"on": true, "paid": 65, "first": 50, "today": 20, "limit": 60, "balance": 70}'::jsonb, 'Daily win 15 plus first win 50');
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000001', 'logjam', :'d', 42, 3000, 4, 90, true) #>> '{coins,paid}', '65', 'A retry answers what it paid');
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000001', 'logjam', :'d', 42, 3000, 4, 90, true) #>> '{coins,balance}', '70', 'and pays nothing more');
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000002', 'logjam', :'d', 42, 3500, 4, 90, true) #>> '{coins,paid}', '0', 'A second win of the day''s deal pays nothing');
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000003', 'pond', :'d', 43, 100, 4, 90, false) #>> '{coins,paid}', '0', 'A lost round pays nothing');
select is(public.hg_submit_free('00000000-0000-0000-0000-000000000004', 'pond', :'d', 7, 2000, 4, 90, true) #>> '{coins,paid}', '55', 'A Free play win pays 5, and the pond''s first win 50');
select is(public.hg_submit_free('00000000-0000-0000-0000-000000000005', 'pond', :'d', 8, 2000, 4, 90, true) #>> '{coins,paid}', '5', 'Another Free play win pays 5');
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000006', 'den', :'d', 44, 2000, 4, 90, true) #>> '{coins,paid}', '65', 'The den: 15 and 50');
-- 20 + 5 + 5 + 15 = 45 so far under the limit.
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000007', 'barn', :'d', 45, 2000, 4, 90, true) #>> '{coins,today}', '60', 'The barn reaches the 60');
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000008', 'hill', :'d', 46, 2000, 4, 90, true) #>> '{coins,paid}', '50', 'Past the 60, only the first win''s 50');
select is(public.hg_find('pinecone', :'d') #>> '{paid}', '0', 'Past the 60 a find pays nothing');
select is(public.hg_wallet(:'d') #>> '{today}', '60', 'Wallet: today''s 60');
select is((public.hg_wallet(:'d') ->> 'balance')::int, 60 + 50 * 5, 'Wallet: the balance, with five first wins');
select is((public.hg_wallet(:'d') ->> 'finds_left')::int, 2, 'Wallet: finds left');
select is(jsonb_array_length(public.hg_wallet(:'d') -> 'paid'), 11, 'Wallet: what paid today');
select is(public.hg_wallet(:'d') -> 'pays', '{"daily": 15, "free": 5, "find": 5, "first": 50}'::jsonb, 'Wallet: what each pays now');
select throws_ok($$select public.hg_find('NOT A FIND!', current_date)$$, 'That isn''t a find.', 'A find needs an id');
select throws_ok($$select public.hg_pay_run(auth.uid(), gen_random_uuid(), 'bridge', current_date, false, true, true)$$, '42501', null, 'The paying part isn''t callable');
reset role;
select is((select earned from public.paw_wallets where user_id = :'ann'), 310, 'The Prize Counter''s wallet has it all');
select is((select count(*)::int from public.paw_wallet_log where user_id = :'ann' and source = 'hound_game'), 11, 'Each payment is in the wallet''s log');

select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_find('acorn', :'d') #>> '{paid}', '0', 'No finds on a day you haven''t played');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_coins_overview() ->> 'paid')::int, 310, 'Admin: coins paid');
select is((public.admin_hg_coins_overview() ->> 'capped_7d')::int, 1, 'Admin: who reached the limit');
reset role;

select * from finish();
