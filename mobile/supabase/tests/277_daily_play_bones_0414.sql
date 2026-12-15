-- 0414: 25 Bones for the first Fetch Trail run and the first Bone Pile pile
-- started each day.
select plan(12);

update public.fetch_config set enabled = true where id;
update public.daily_play_config set enabled = true, fetch_bones = 25, bone_bones = 25 where id;

select tests.new_user('Ann') as ann \gset
select current_date as today \gset

select tests.sign_in(:'ann');
select is((public.my_daily_play_bones(current_date) -> 'fetch' ->> 'paid')::boolean, false, 'Before a run, Fetch Trail''s Bones are waiting');
select is((public.my_daily_play_bones(current_date) -> 'fetch' ->> 'bones')::int, 25, 'and they''re 25');
reset role;
select bones_balance as before from public.profiles where id = :'ann' \gset

select tests.sign_in(:'ann');
select ok(public.fetch_run_start(current_date) is not null, 'A run starts');
reset role;
select is((select bones_balance from public.profiles where id = :'ann'), :before + 25, 'The first run of the day pays 25 Bones');

select tests.sign_in(:'ann');
select ok(public.fetch_run_start(current_date) is not null, 'A second run starts');
reset role;
select is((select bones_balance from public.profiles where id = :'ann'), :before + 25, 'The second run pays nothing');

select tests.sign_in(:'ann');
select ok(public.fetch_run_start(current_date + 1) is not null, 'A run with the phone''s date a day on');
reset role;
select is((select bones_balance from public.profiles where id = :'ann'), :before + 25, 'Moving the date doesn''t pay again within 18 hours');

select tests.sign_in(:'ann');
select is((public.my_daily_play_bones(current_date) -> 'fetch' ->> 'paid')::boolean, true, 'After, Fetch Trail''s are collected');
reset role;

-- Bone Pile pays on its own.
insert into public.bone_runs (user_id, day, mode, shape, seed, faces, removed, base_s, time_s)
  values (:'ann', current_date, 'free', 'bone', 1, array[1, 1], array[false, false], 180, 180);
select is((select bones_balance from public.profiles where id = :'ann'), :before + 50, 'The first Bone Pile pile pays 25 more');

-- Admin.
select tests.new_user('Boss', true) as boss \gset
select tests.sign_in(:'boss');
select is(jsonb_array_length(public.admin_daily_play_overview() -> 'games'), 2, 'Admin sees both games');
reset role;
select tests.sign_in(:'ann');
select throws_ok($$ select public.admin_daily_play_overview() $$, 'not authorized', 'Not for anyone else');

select * from finish();
