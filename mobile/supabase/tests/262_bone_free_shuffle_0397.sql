-- 0397: Bone Pile's free shuffle when no pair is left, why each Golden Bone
-- was bought, Hard at 8 minutes and a Golden Bone at +45 s.
select plan(11);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'UTC', bones_balance = 1000 where id = :'ann';
update public.bone_config set enabled = true where id;
select (now() at time zone 'utc')::date as today \gset

select is(array[(select time_s from public.bone_config where id), (select golden_s from public.bone_config where id), (select free_shuffles from public.bone_config where id)],
  array[480, 45, 1], 'Hard is 8 minutes, a Golden Bone +45 s, one free shuffle a pile');

-- Ann's pile, made stuck: every free tile a different kind.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.bone_start(:'today', 'free', 'bone', p_set => 2) ->> 'run')::bigint as run \gset
reset role;
create or replace function tests.bp_stick(p_run bigint) returns void language plpgsql security definer set search_path = public as $$
declare
  r public.bone_runs := (select x from public.bone_runs x where x.id = p_run);
  keys int[] := public.bone_keys(r.shape);
  occ int[] := public.bone_occ(keys, r.removed);
  f int[] := r.faces;
  k int := 0;
begin
  for i in 1 .. array_length(keys, 1) loop
    if not r.removed[i] and public.bone_free(occ, keys[i]) then
      -- Past the 34 kinds, a face outside the set (it never pairs).
      f[i] := case when k < 34 then k else 100 + k end; k := k + 1;
    end if;
  end loop;
  update public.bone_runs set faces = f where id = p_run;
end $$;
select tests.bp_stick(:'run');
select is(public.bone_free_pair(public.bone_keys('bone+'), (select faces from public.bone_runs where id = :'run'), (select removed from public.bone_runs where id = :'run')),
  null::int[], 'The pile is stuck: no free pair');

select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_shuffle(:'run', '[]', 'free') as f1 \gset
reset role;
select is((:'f1'::jsonb ->> 'free_left')::int, 0, 'A free shuffle, and none left');
select is((:'f1'::jsonb ->> 'time_s')::int, (select base_s from public.bone_runs where id = :'run'), '... no time added');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.bone_shuffle(%s, %L, %L)', :'run', '[]', 'free'), 'There''s still a pair to match.', 'Not while a pair is there');
reset role;
select tests.bp_stick(:'run');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.bone_shuffle(%s, %L, %L)', :'run', '[]', 'free'), 'No free shuffles left on this pile.', 'One a pile');
-- Stuck again: a Golden Bone bought now is for being stuck.
select public.bone_shuffle(:'run', '[]', 'golden') as g1 \gset
-- With a pair showing, one bought now is for the time.
select public.bone_shuffle(:'run', '[]', 'golden') as g2 \gset
reset role;
select is(array[(select golden_stuck from public.bone_runs where id = :'run'), (select golden_time from public.bone_runs where id = :'run')], array[1, 1],
  'Each Golden Bone notes why: one stuck, one for the time');
select is((:'g2'::jsonb ->> 'time_s')::int, (select base_s from public.bone_runs where id = :'run') + 2 * 45, 'Two Golden Bones: +45 s each');

-- Admin.
select tests.sign_in(:'boss');
set local role authenticated;
select is(array[(public.admin_bone_overview() ->> 'golden_when_stuck_7d')::int, (public.admin_bone_overview() ->> 'golden_for_time_7d')::int,
                (public.admin_bone_overview() ->> 'free_shuffles_7d')::int], array[1, 1, 1], 'Admin sees why they were bought, and the free shuffles');
select lives_ok($$select public.admin_set_bone_config('{"free_shuffles": 2}')$$, 'Admin sets the free shuffles');
select throws_ok($$select public.admin_set_bone_config('{"free_shuffles": 9}')$$, 'Free shuffles are a whole number from 0 to 5.', '... 0 to 5');
reset role;

select * from finish();
