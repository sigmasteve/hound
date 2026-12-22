-- 0462: the creator (or an admin) opens a running Craps game's whole table,
-- after the dice have rolled; nobody else can, and it only opens.
select plan(10);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');

create or replace function tests.cr(p_ch uuid, p_user uuid, p_d1 int, p_d2 int, p_bets jsonb default '[]')
returns jsonb
language plpgsql
security definer
as $$
begin
  update public.craps_players set last_roll_at = null where challenge_id = p_ch and user_id = p_user;
  return public.craps_roll_dice(p_d1, p_d2, p_ch, p_user, p_bets, '[]', '{"power":0.7,"angle":-0.2}');
end;
$$;

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('79797979-0000-0000-0000-000000000462', 'Open me', 'craps', :'ann', 3, now() - interval '1 hour', now() + interval '3 days' - interval '1 hour');
insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000462', :'ann');
select '79797979-0000-0000-0000-000000000462' as g \gset
select is(public.craps_state(:'g') ->> 'level', '1', 'A first game: level 1');
reset role;
select tests.cr(:'g', :'ann', 3, 3, '[{"bet":"pass","amount":10}]');
select throws_ok(format($q$select tests.cr(%L, %L, 2, 3, '[{"bet":"place_4","amount":10}]')$q$, :'g', :'ann'),
  'Place 4 opens at level 4 (High roller).', 'Place 4 is locked');

select tests.sign_in(:'bob');
set local role authenticated;
select is(public.craps_can_open(:'g'), false, 'Someone else can''t open it');
select throws_ok(format($q$select public.craps_open_table(%L)$q$, :'g'), 'Only the game''s creator can open the table.', '... and is told so');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.craps_can_open(:'g'), true, 'Its maker can, after the dice have rolled');
select is(public.craps_open_table(:'g') ->> 'bets', 'any', 'Opened: Any bet');
select is(jsonb_array_length(public.craps_state(:'g') -> 'unlocked'), 22, '... every bet');
select is(public.craps_can_open(:'g'), false, 'Nothing left to open');
reset role;
select lives_ok(format($q$select tests.cr(%L, %L, 2, 3, '[{"bet":"place_4","amount":10}]')$q$, :'g', :'ann'), 'Place 4 now plays');

select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok(format($q$select public.craps_open_table(%L)$q$, :'g'), 'An admin can too (already open: no change)');
reset role;

select * from finish();
