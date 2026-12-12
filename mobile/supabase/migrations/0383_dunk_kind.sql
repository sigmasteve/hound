-- Hound: Hound Dunk, a new challenge kind, 'dunk' (a Global for everyone or
-- for some countries, and anyone's game: friends' and community challenges
-- too): run in, swipe up to jump on the beat, then swipe each move of the
-- dunk on its beat in the air, and five judges score it. See
-- 0384_dunk_contest.sql for the game; this migration only adds the enum
-- value.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0384, the same
-- split as 0381/0382.
--
-- Run this once, after 0382, in the SQL Editor, as its own query, not
-- pasted together with 0384.

alter type public.challenge_kind add value if not exists 'dunk';
