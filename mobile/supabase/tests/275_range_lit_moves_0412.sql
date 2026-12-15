-- 0412: Hound Range's lit target moves every ball, never the same twice in a
-- row, the same order for everyone.
select plan(4);

select ok(
  (select bool_and(public.range_lit_at(c, current_date, n) <> public.range_lit_at(c, current_date, n + 1))
     from (select gen_random_uuid() c from generate_series(1, 20)) cs, generate_series(1, 17) n),
  'Never the same target two balls in a row');
select ok(
  (select bool_and(public.range_lit_at(c, current_date, n) = any (array[75, 100, 125, 150, 200]))
     from (select gen_random_uuid() c from generate_series(1, 20)) cs, generate_series(1, 18) n),
  'Always one of the 75 to the 200');
select ok(
  (select count(distinct public.range_lit_at('00000000-0000-0000-0000-00000000a412', current_date, n)) >= 3 from generate_series(1, 6) n),
  'Six balls light at least three different targets');

-- range_lit is the caller's next ball.
select tests.new_user('Ann') as ann \gset
select tests.sign_in(:'ann');
select is(public.range_lit('00000000-0000-0000-0000-00000000a412', current_date),
  public.range_lit_at('00000000-0000-0000-0000-00000000a412', current_date, 1), 'Before any ball, the first ball''s target');
