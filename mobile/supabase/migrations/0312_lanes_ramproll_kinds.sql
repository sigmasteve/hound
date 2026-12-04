-- Hound: Kennel Lanes and Ramp Roll, two new challenge kinds, 'bowling'
-- and 'ramproll' (Global first, like Punt, Pass & Kick). See
-- 0313_kennel_lanes.sql and 0314_ramp_roll.sql for the games; this
-- migration only adds the enum values.
--
-- Postgres won't let a new enum value be used in the same transaction it
-- was added in, so this runs and commits on its own before 0313 and 0314,
-- the same split as 0297/0298.
--
-- Run this once, after 0311, in the SQL Editor, as its own query, not
-- pasted together with 0313.

alter type public.challenge_kind add value if not exists 'bowling';
alter type public.challenge_kind add value if not exists 'ramproll';
