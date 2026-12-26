-- 0505: the level-up and race chase pushes could never be logged.
--
-- 0421's game_level_push_due writes daily_push_log kind 'level_games', and
-- 0471's chase writes 'race_chased', 'race_chase_result' and
-- 'race_chase_held', but the kind check (last set by 0461) lists none of them.
-- The first person due a push made the whole run fail: on production, 217
-- failed runs in the week to 26 Dec 2026 (hound-game-levels-push 155,
-- hound-race-chase 62), all with daily_push_log_kind_check. Picking someone to
-- chase in their daytime (race_chase_pick) failed the same way. CI missed it
-- because the pushes stop before that insert outside the person's waking hours.
-- Same list as 0461, plus the four.
--
-- After this runs, pushes still waiting go out in the next daytime runs: level
-- ups and chase results from the last two days.
--
-- Run this once in the SQL Editor.

alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish',
  'pair_turn', 'pair_risk', 'league_line', 'league_result', 'pup_pass', 'pup_wave', 'pup_dare',
  'year_recap', 'sniff_pass', 'sniff_wave', 'sniff_dare', 'sniff_morning', 'hound_streak',
  'level_games', 'race_chased', 'race_chase_result', 'race_chase_held'));
