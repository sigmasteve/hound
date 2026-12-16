-- 0420: Come at level 2 (Regular).
--
-- Steve, Dec 2026, after 0419 moved Place 6 & 8 to Rookie and left Regular
-- with only the Field: "move Come down to Regular too". Rookie: Pass Line,
-- Odds, Place 6 & 8; Regular: the Field and Come; Pro: Don't Pass, its odds
-- and Don't Come. The phone's list is mobile/src/craps/rules.ts (change them
-- together).

create or replace function public.craps_bet_list()
returns table (ord int, id text, lvl int, name text, timing text, one_roll boolean, can_down boolean)
language sql
immutable
as $$
  values
    (0, 'pass', 1, 'Pass Line', 'comeout', false, false),
    (1, 'pass_odds', 1, 'Pass odds', 'odds', false, true),
    (2, 'field', 2, 'Field', 'any', true, false),
    (3, 'place_6', 1, 'Place 6', 'point', false, true),
    (4, 'place_8', 1, 'Place 8', 'point', false, true),
    (5, 'dontpass', 3, 'Don''t Pass', 'comeout', false, false),
    (6, 'dont_odds', 3, 'Don''t Pass odds', 'odds', false, true),
    (7, 'come', 2, 'Come', 'point', false, false),
    (8, 'dontcome', 3, 'Don''t Come', 'point', false, false),
    (9, 'place_4', 4, 'Place 4', 'point', false, true),
    (10, 'place_5', 4, 'Place 5', 'point', false, true),
    (11, 'place_9', 4, 'Place 9', 'point', false, true),
    (12, 'place_10', 4, 'Place 10', 'point', false, true),
    (13, 'hard_4', 4, 'Hard 4', 'point', false, true),
    (14, 'hard_6', 4, 'Hard 6', 'point', false, true),
    (15, 'hard_8', 4, 'Hard 8', 'point', false, true),
    (16, 'hard_10', 4, 'Hard 10', 'point', false, true),
    (17, 'any7', 5, 'Any 7', 'any', true, false),
    (18, 'anycraps', 5, 'Any Craps', 'any', true, false),
    (19, 'yo', 5, 'Yo (11)', 'any', true, false),
    (20, 'aces', 5, 'Aces (2)', 'any', true, false),
    (21, 'boxcars', 5, 'Boxcars (12)', 'any', true, false);
$$;
revoke execute on function public.craps_bet_list() from public, anon;
grant execute on function public.craps_bet_list() to authenticated;
