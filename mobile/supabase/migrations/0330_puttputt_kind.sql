-- Hound: Putt-Putt, a new challenge kind, 'puttputt' (Global first, like
-- Kennel Lanes and Ramp Roll). See 0331_putt_putt.sql for the game; this
-- migration only adds the enum value.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0331, the same
-- split as 0312/0313.
--
-- Run this once, after 0329, in the SQL Editor, as its own query, not
-- pasted together with 0331.

alter type public.challenge_kind add value if not exists 'puttputt';
