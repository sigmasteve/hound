-- Hound: Punt, Pass & Kick (with Breakaway) — a new challenge kind,
-- 'football' (global first). See 0298_football.sql for the game; this
-- migration only adds the enum value.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0298 — same
-- split as 0220/0221 (the Shootout).
--
-- Run this once, after 0296, in the SQL Editor — as its own query, not
-- pasted together with 0298.

alter type public.challenge_kind add value if not exists 'football';
