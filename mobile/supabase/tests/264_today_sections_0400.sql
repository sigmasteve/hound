-- 0400: Today's three sections in your own order (kept when a save doesn't
-- send it), a section opened or closed counted, and Admin's numbers.
select plan(12);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.set_today_prefs('{"week": true, "order": ["games", "hound", "move"]}') -> 'order'),
  '["games", "hound", "move"]'::jsonb, 'The order is saved');
select is((public.set_today_prefs('{"week": false}') -> 'order'),
  '["games", "hound", "move"]'::jsonb, 'A save without it keeps the order');
select is((public.my_today_prefs() -> 'week'), 'false'::jsonb, 'The switches still save');
select is((public.set_today_prefs('{"order": ["games", "games", "move"]}') -> 'order'),
  '["games", "hound", "move"]'::jsonb, 'A wrong order is left out and the saved one kept');
select is((public.set_today_prefs('{"order": ["move", "games", "hound", "day"]}') -> 'order'),
  '["games", "hound", "move"]'::jsonb, 'Four sections is wrong too');
select is((public.set_today_prefs('{"week": false, "close_daily": true}') -> 'close_daily'), 'true'::jsonb, 'Close them each morning saves');
select is((public.set_today_prefs('{"week": false, "keep_open": true}') -> 'keep_open'), 'true'::jsonb, 'Keep them open saves (0424)');
select is((public.my_today_prefs() -> 'order'), '["games", "hound", "move"]'::jsonb, 'and the order stays');
select public.note_today_tap('section_open_games');
select public.note_today_tap('section_close_games');
select public.note_today_tap('section_open_nope');
reset role;
select is((select count(*)::int from public.today_taps where user_id = :'ann' and what like 'section_%'), 2,
  'Opening and closing a section counts; anything else doesn''t');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_today_overview() ->> 'ordered')::int, 1, 'Admin: one person moved the sections');
select is((public.admin_today_overview() -> 'first' ->> 'games')::int, 1, 'Admin: Your games first');
select is((public.admin_today_overview() -> 'taps_7d' -> 'section_open_games' ->> 'people')::int, 1, 'Admin: opens counted by section');
reset role;
