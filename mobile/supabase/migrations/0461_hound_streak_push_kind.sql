-- 0461: the Hound streak's 7 PM push could never be logged.
--
-- 0458's hound_streak_tick writes daily_push_log kind 'hound_streak', but the
-- kind check (last set by 0455) doesn't list it, so the first person due a push
-- made the whole tick fail and no streak push went out. Test 317 only reaches
-- that insert at the push hour in its time zone, which is why CI passed earlier
-- in the day. Same list as 0455, plus 'hound_streak'.

alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish',
  'pair_turn', 'pair_risk', 'league_line', 'league_result', 'pup_pass', 'pup_wave', 'pup_dare',
  'year_recap', 'sniff_pass', 'sniff_wave', 'sniff_dare', 'sniff_morning', 'hound_streak'));
