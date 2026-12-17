-- 0425: the reps coach out loud (1.4.0).
select plan(5);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok($q$select public.note_rep_counts(null, '[
  {"exercise":"Squats","method":"camera","reps":20,"adjusted":0,"coach":"hype","sounds":true,"voice":true},
  {"exercise":"Lunges","method":"camera","reps":12,"adjusted":0,"coach":"drill","sounds":true,"voice":false},
  {"exercise":"Curls","method":"motion","reps":10,"adjusted":0,"coach":"hype"}
]')$q$, 'Sets with the voice on, off, and from a build that can''t speak');
reset role;
select is((select voice from public.rep_counts where user_id = :'ann' and exercise = 'Squats'), true, 'Spoken is kept');
select is((select voice from public.rep_counts where user_id = :'ann' and exercise = 'Lunges'), false, '... and the switch off');
select is((select voice from public.rep_counts where user_id = :'ann' and exercise = 'Curls'), null, 'An older build sends nothing');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_record_reps_overview() as o \gset
reset role;
select is(((:'o'::jsonb #>> '{reps,voice_sets_7d}')::int, (:'o'::jsonb #>> '{reps,voice_off_sets_7d}')::int, (:'o'::jsonb #>> '{reps,voice_people_7d}')::int)::text,
  '(1,1,1)', 'Admin: sets spoken, sets with it off, people who heard it');
