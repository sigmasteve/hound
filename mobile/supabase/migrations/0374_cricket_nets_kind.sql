-- Hound: Cricket Nets, a new challenge kind, 'nets' (Global only, for
-- everyone or for some countries): a week of batting in the nets that
-- teaches cricket, an over a day. See 0375_cricket_nets.sql for the game;
-- this migration only adds the enum value.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0375, the same
-- split as 0333/0334.
--
-- Run this once, after 0373, in the SQL Editor, as its own query, not
-- pasted together with 0375.

alter type public.challenge_kind add value if not exists 'nets';
