import type { Kennel } from '../kennel/kennelApi';
import type { Recording } from '../record/recordApi';
import type { MyMove, MySnacks } from './moveApi';
import { localDayKey } from '../goals/goals';

// What Move last showed, kept in memory for this account (page cleanup, Jan
// 2027). Main draws only the tab that's showing, so every return to Move
// started from a spinner and made about ten reads. Now it paints the last
// copy at once and reads again only what changes through the day: today's
// Move and recordings every time; snacks every 10 minutes; the kennel, the
// heart-rate levels and "any recording ever" (once true) once a session.
export type MoveMemo = {
  user: string;
  // The phone's day it was kept on: a new day starts empty, so last night's
  // numbers never show as today's.
  day: string;
  me?: MyMove;
  steps?: number | null;
  recordings?: Recording[];
  hasPast?: boolean;
  snacks?: MySnacks | null;
  snacksAt?: number;
  kennel?: Kennel | null;
  shortCap?: { min: number; cap: number } | null;
};

export const SNACKS_FRESH_MS = 10 * 60 * 1000;

let memo: MoveMemo | null = null;

export function moveMemo(user: string | null | undefined): MoveMemo {
  // Before the account is known, a throwaway that's never kept.
  const day = localDayKey(new Date());
  if (!user) return { user: '', day };
  if (!memo || memo.user !== user || memo.day !== day) memo = { user, day };
  return memo;
}

// The Fasting side's age check (an under-16 has no Fasting side): asked once
// a session per account, not on every visit to the Move tab.
let ageFor: { user: string; under16: boolean } | null = null;
export function knownUnder16(user: string | null | undefined): boolean | null {
  return user && ageFor && ageFor.user === user ? ageFor.under16 : null;
}
export function rememberUnder16(user: string | null | undefined, under16: boolean) {
  if (user) ageFor = { user, under16 };
}
