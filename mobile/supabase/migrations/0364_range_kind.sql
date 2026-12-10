-- Hound: Hound Range, a new challenge kind, 'range'. See 0365_hound_range.sql
-- for the game; this migration only adds the enum value.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0365, the same
-- split as 0312/0313.
--
-- Run this once, after 0363, in the SQL Editor, as its own query, not
-- pasted together with 0365.

alter type public.challenge_kind add value if not exists 'range';
