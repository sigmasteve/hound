-- Hound: Hound Pinball, a new challenge kind, 'pinball' (Global first,
-- then anyone can make one, like Ramp Roll). See 0353_pinball.sql for the
-- game; this migration only adds the enum value.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0353, the same
-- split as 0312/0313.
--
-- Run this once, after 0351, in the SQL Editor, as its own query, not
-- pasted together with 0353.

alter type public.challenge_kind add value if not exists 'pinball';
