-- 0348: the hound coach on counted reps.
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset

select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_session_start('strength', 'reps') ->> 'id') as s \gset
select lives_ok(format($q$select public.note_rep_counts(%L, '[
  {"exercise":"Push-ups","method":"camera","reps":15,"adjusted":0,"coach":"roast","shallow":2,"across":false,"sounds":true},
  {"exercise":"Jumping jacks","method":"camera","reps":20,"adjusted":1,"coach":"hype","shallow":0,"across":true,"sounds":false},
  {"exercise":"Curls","method":"motion","reps":12,"adjusted":0}
]')$q$, :'s'), 'Sets with their coach');
reset role;
select is((select coach from public.rep_counts where user_id = :'ann' and exercise = 'Push-ups'), 'roast', 'The coach is kept');
select is((select shallow from public.rep_counts where user_id = :'ann' and exercise = 'Push-ups'), 2, '... and the shallow reps');
select is((select across from public.rep_counts where user_id = :'ann' and exercise = 'Jumping jacks'), true, '... and across the room');
select is((select coach from public.rep_counts where user_id = :'ann' and exercise = 'Curls'), null, 'An older app sends no coach');

-- A coach Hound doesn't have is left out, not refused.
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_rep_counts(null, '[{"exercise":"Squats","method":"camera","reps":10,"adjusted":0,"coach":"yeller","shallow":900}]');
reset role;
select is((select coach from public.rep_counts where user_id = :'bob'), null, 'An unknown coach is left out');
select is((select shallow from public.rep_counts where user_id = :'bob'), 500, 'Shallow reps are capped');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_record_reps_overview() as o \gset
select is((:'o'::jsonb #>> '{reps,coach_7d,roast,sets}')::int, 1, 'Admin: sets by coach');
select is(((:'o'::jsonb #>> '{reps,shallow_7d}')::int, (:'o'::jsonb #>> '{reps,across_sets_7d}')::int, (:'o'::jsonb #>> '{reps,coach_changed_people}')::int, (:'o'::jsonb #>> '{reps,quiet_sets_7d}')::int)::text,
  '(502,1,1,1)', 'Admin: shallow reps, across the room, who changed coach, sets without barks');
reset role;
