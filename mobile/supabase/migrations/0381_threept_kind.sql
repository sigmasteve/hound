-- Hound: the 3-Point Contest, a new challenge kind, 'threept' (Global only,
-- for everyone or for some countries): five racks round the arc against a
-- 60-second clock, a round at a time. See 0382_threept_contest.sql for the
-- game; this migration only adds the enum value.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0382, the same
-- split as 0374/0375.
--
-- Run this once, after 0380, in the SQL Editor, as its own query, not
-- pasted together with 0382.

alter type public.challenge_kind add value if not exists 'threept';
