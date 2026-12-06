-- Hound: Breakaway, a new challenge kind, 'breakaway' (Global first, like
-- Putt-Putt): Punt, Pass & Kick's kickoff return as a game of its own. See
-- 0334_breakaway.sql for the game; this migration only adds the enum value.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0334, the same
-- split as 0330/0331.
--
-- Run this once, after 0332, in the SQL Editor, as its own query, not
-- pasted together with 0334.

alter type public.challenge_kind add value if not exists 'breakaway';
