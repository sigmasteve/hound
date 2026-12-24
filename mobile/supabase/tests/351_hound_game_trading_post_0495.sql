-- 0495: the hound game's trading post: the shop, the trade-in and 100 a day.
select plan(38);

select is((select day_cap from game.coin_config), 100, 'The day''s limit is 100');
select is((select count(*)::int from game.shop_items where enabled), 4, 'Four items to start');

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset
select (now() at time zone 'utc')::date as d \gset

-- Signed out: nothing.
set local role anon;
select throws_ok($$select public.hg_shop(current_date)$$, '42501', null, 'Signed out: no shop');
select throws_ok($$select public.hg_trade(gen_random_uuid(), '{"stick": 10}', current_date)$$, '42501', null, 'Signed out: no trade');
select throws_ok($$select public.hg_shop_buy('pinwheel', 40, current_date)$$, '42501', null, 'Signed out: no buying');
reset role;

-- Ann has played today.
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'ann', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true);

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_shop(:'d') ->> 'on', 'false', 'Off to start');
select is(public.hg_trade('00000000-0000-0000-0000-0000000000a0', '{"stick": 10}', :'d') ->> 'why', 'off', 'Off: a basket pays nothing');
select throws_ok($$select public.hg_shop_buy('pinwheel', 40, (now() at time zone 'utc')::date)$$, 'The trading post is closed.', 'Off: nothing to buy');
select throws_ok($$select public.admin_hg_set_shop(true, null, null, null)$$, 'Admins only.', 'Only an admin opens it');
reset role;

-- The shop on, the game's coins still off: still closed.
select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_shop(true, null, null, null)$$, 'An admin opens the trading post');
select throws_ok($$select public.admin_hg_set_shop(null, 0, null, null)$$, 'Those numbers are out of range.', 'Numbers are checked');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_trade('00000000-0000-0000-0000-0000000000a1', '{"stick": 10}', :'d') ->> 'why', 'off', 'With the game''s coins off it''s still off');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_hg_set_coins(true, null, null, null, null, null, null);
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_shop(:'d') -> 'trade', '{"finds": 10, "pays": 5, "left": 5, "played": true}'::jsonb, 'The basket''s numbers');
select is(public.hg_trade('00000000-0000-0000-0000-000000000001', '{"stick": 4, "stone": 3, "shell": 3}', :'d'),
  '{"on": true, "paid": 5, "first": 0, "today": 5, "limit": 100, "balance": 5, "left": 4, "why": null}'::jsonb, 'A basket pays 5');
select is(public.hg_trade('00000000-0000-0000-0000-000000000001', '{"stick": 4, "stone": 3, "shell": 3}', :'d') ->> 'paid', '5', 'The same basket again answers what it paid');
select is(public.hg_wallet(:'d') ->> 'balance', '5', 'and pays nothing more');
select throws_ok($$select public.hg_trade(gen_random_uuid(), '{"stick": 9}', current_date)$$, 'That basket doesn''t add up.', 'Nine finds isn''t a basket');
select throws_ok($$select public.hg_trade(gen_random_uuid(), '{"stick": 5, "acorn": 5}', current_date)$$, 'That basket doesn''t add up.', 'Only sticks, stones and shells');
select throws_ok($$select public.hg_trade(gen_random_uuid(), '{"stick": 12, "stone": -2}', current_date)$$, 'That basket doesn''t add up.', 'No minus finds');
select throws_ok($$select public.hg_trade(gen_random_uuid(), '{"stick": 9.5, "stone": 0.5}', current_date)$$, 'That basket doesn''t add up.', 'Whole finds only');
select throws_ok($$select public.hg_trade(gen_random_uuid(), '[10]', current_date)$$, 'That basket doesn''t add up.', 'A basket is an object');
select public.hg_trade(('00000000-0000-0000-0000-00000000000' || n)::uuid, '{"shell": 10}', :'d') from generate_series(2, 5) n;
select is(public.hg_shop(:'d') #>> '{trade,left}', '0', 'Five baskets a day');
select is(public.hg_trade('00000000-0000-0000-0000-000000000006', '{"shell": 10}', :'d') - 'today' - 'balance' - 'limit' - 'on' - 'first',
  '{"paid": 0, "left": 0, "why": "baskets"}'::jsonb, 'A sixth pays nothing: no baskets left');
reset role;
select is((select count(*)::int from game.trades where user_id = :'ann'), 5, 'Only the baskets that paid are kept');
select tests.sign_in(:'ann');
set local role authenticated;

-- Buying.
select throws_ok($$select public.hg_shop_buy('pinwheel', 40, (now() at time zone 'utc')::date)$$, 'That''s 40 Paw Coins and you have 25.', 'Not enough coins');
reset role;
update public.paw_wallets set balance = 100 where user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.hg_shop_buy('pinwheel', 35, (now() at time zone 'utc')::date)$$, 'The price has changed.', 'A changed price is refused');
select throws_ok($$select public.hg_shop_buy('moon-rock', 1, (now() at time zone 'utc')::date)$$, 'That isn''t in the shop.', 'Only what''s in the shop');
select is(public.hg_shop_buy('pinwheel', 40, :'d') ->> 'balance', '60', 'Buying takes 40');
select is(public.hg_shop_buy('pinwheel', 40, :'d') ->> 'balance', '60', 'Again takes nothing');
select is((public.hg_shop(:'d') -> 'items' -> 0), '{"id": "pinwheel", "price": 40, "owned": true}'::jsonb, 'and it''s Ann''s');
reset role;
select is((select count(*)::int from public.paw_wallet_log where user_id = :'ann' and source = 'hound_game' and amount = -40), 1, 'One minus in the wallet''s log');
select is((select spent from public.paw_wallets where user_id = :'ann'), 40, 'and in what''s spent');

-- An item switched off stays owned.
select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_hg_set_shop_item('pinwheel', null, false, null);
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_shop(:'d') -> 'items' -> 0 ->> 'id'), 'pinwheel', 'Switched off, Ann still has it');
reset role;

-- Bob: no round, then near the day's limit.
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_trade('00000000-0000-0000-0000-0000000000b1', '{"stone": 10}', :'d') ->> 'why', 'play', 'No round today: no basket');
select is(jsonb_array_length(public.hg_shop(:'d') -> 'items'), 3, 'Bob doesn''t see the item switched off');
reset role;
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'bob', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true);
insert into game.coins (user_id, day, kind, ref, amount) values (:'bob', :'d', 'daily', 'bridge', 97);
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_trade('00000000-0000-0000-0000-0000000000b2', '{"stone": 10}', :'d') ->> 'why', 'limit', 'Under 5 left in the day: nothing');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_hg_shop_overview() - 'items' - 'gave',
  '{"enabled": true, "coins_on": true, "trade_finds": 10, "trade_pts": 5, "trades_day": 5, "trades": 5, "trades_7d": 5,
    "trade_paid": 25, "trade_paid_7d": 25, "traders": 1, "traders_7d": 1, "basket_capped_7d": 1, "sold": 1, "sold_7d": 1,
    "spent": 40, "spent_7d": 40, "buyers": 1}'::jsonb, 'Admin: the trading post''s numbers');
select is((public.admin_hg_coins_overview() ->> 'spent_by_players')::int, 40, 'Admin: the shop counts in what players spent');
reset role;

select * from finish();
