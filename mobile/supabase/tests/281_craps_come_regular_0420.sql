-- 0420: Come opens at Regular (level 2); the Don'ts stay at Pro (level 3).
select plan(2);

select is((select array_agg(l.id order by l.ord) from public.craps_bet_list() l where l.lvl <= 2),
  array['pass', 'pass_odds', 'field', 'place_6', 'place_8', 'come'], 'Regular: Pass Line, Odds, Place 6 & 8, the Field and Come');
select is((select array_agg(l.id order by l.ord) from public.craps_bet_list() l where l.lvl = 3),
  array['dontpass', 'dont_odds', 'dontcome'], 'Pro: the Don''ts');

select * from finish();
