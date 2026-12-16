-- Hound: Hound Craps, a new challenge kind, 'craps' (a Global for everyone
-- or for some countries, and "Just me": Create → Play it yourself): a craps
-- table in 3D, betting the game's own chips, which come from a free stack
-- and Move points. See 0417_hound_craps.sql for the game; this migration
-- only adds the enum value.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0417, the same
-- split as 0383/0384.
--
-- Run this once, after 0415, in the SQL Editor, as its own query, not
-- pasted together with 0417.

alter type public.challenge_kind add value if not exists 'craps';
