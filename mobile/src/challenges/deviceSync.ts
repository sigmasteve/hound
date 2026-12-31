import { WEB } from '../web/webReadOnly';
import { supabaseChallengesProvider } from './supabaseChallenges';
import { usesDeviceSteps, usesWorkoutDistance } from './scoring';
import { checkRallyShot } from './rallyApi';
import { classifyWorkout, DEFAULT_BINGO_CARD_TYPE, type BingoCategory } from './bingo';
import { getMyBingoCard, listBingoProgress, moveStepMark, recordBingoProgress } from './bingoApi';
import { isHoundCard, planBingoMarks, type BingoDay } from './houndBingo';
import { goalProgress } from '../goals/goals';
import { listGoals } from '../goals/goalsApi';
import { signedInUserId } from '../lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { recordSeventyFiveWorkouts, setSelfReportCheckin } from './seventyFiveApi';
import { getWaterSnapshot } from '../water/waterSnapshot';
import { GALLON_ML } from '../water/water';
import { isMindfulnessWorkout } from './checklist';
import { listChecklistItems, recordDeviceTicks } from './checklistApi';
import { getChallengeDays, localDayKey as dateKey, workoutCounts } from './challengeDays';
import { hasMilesChoices, isRide, milesCount } from './milesCount';
import { getWorkoutSkips, setMyMilesDays } from './handMilesApi';
import type { Challenge } from './types';
import type { DailyStepsWithDate, HealthProvider, WorkoutSample } from '../health/types';

const DAY_MS = 86_400_000;
// Late steps still count until a challenge settles, a day after it ends
// (0095_settlement_rules.sql); one more day covers time zones.
const SYNC_AFTER_END_MS = 2 * DAY_MS;

// Whether a sync can still change anything: the challenge is running or
// ended in the last two days. Today used to re-sync every challenge you'd
// ever been in on every open.
export function isWorthSyncing(challenge: Challenge, now: number = Date.now()): boolean {
  return new Date(challenge.endsAt).getTime() > now - SYNC_AFTER_END_MS;
}

// A health provider for syncing several challenges at once: the phone's
// daily steps (back to the earliest start among them) and recent
// workouts are read once and shared, instead of once per challenge. Each
// sync below already keeps only the days and workouts inside its own
// challenge, so the extra earlier days are harmless.
export function sharedHealthReads(health: HealthProvider, challenges: Challenge[]): HealthProvider {
  const earliest = challenges.reduce(
    (min, c) => Math.min(min, new Date(c.startsAt).getTime()),
    Number.POSITIVE_INFINITY,
  );
  // Two days early: a challenge's first day can be the day before it
  // starts in this phone's time zone (challengeDays.ts).
  const since = new Date(Number.isFinite(earliest) ? earliest - 2 * DAY_MS : Date.now());
  since.setHours(0, 0, 0, 0);
  let days: Promise<DailyStepsWithDate[]> | null = null;
  let workouts: Promise<WorkoutSample[]> | null = null;
  const shared = Object.create(health) as HealthProvider;
  shared.getDailyStepsSince = (from: Date) =>
    from.getTime() >= since.getTime()
      ? (days ??= health.getDailyStepsSince(since))
      : health.getDailyStepsSince(from);
  shared.getRecentWorkouts = (limit: number) =>
    limit <= 200 ? (workouts ??= health.getRecentWorkouts(200)).then((w) => w.slice(0, limit)) : health.getRecentWorkouts(limit);
  return shared;
}

// Backfills one challenge's entire progress from real device history —
// every calendar day from when it started through today, not just
// today — using the same upsert-by-day recordProgress() the manual form
// uses, just filled in from the device instead of typed in. Re-running
// this on every sync is deliberate and harmless (it's an upsert): it
// catches up a challenge someone joined after it started, or picks back
// up correctly after a few days of not opening the app, without a
// separate "first ever sync" code path. Which number depends on what
// this challenge is scored on: a plain step count, or distance summed
// from logged workouts. 'gps_distance' trusts WorkoutSample.isOutdoor
// when a platform provides it (iOS, from HealthKit's own workout
// metadata) and only falls back to guessing from the workout's name
// when it doesn't (Android, or an iOS workout with no indoor/outdoor
// metadata at all) — that fallback still means a treadmill session or a
// phone-in-a-drawer walk can slip through if its name happens to match,
// a real limitation on the platforms/workouts that don't carry the real
// signal, not a hidden bug.
//
// Shared by ChallengeDetailScreen (syncs the one challenge currently
// open) and HomeScreen (syncs every active device-scored challenge on
// every load) — see HomeScreen's own comment on why the latter exists:
// progress used to only ever reach the server as a side effect of
// opening that exact challenge's own detail screen, so a participant
// who joined but never opened it individually stayed at 0 forever
// despite their device logging real steps the whole time.
export async function syncChallengeProgressFromDevice(challenge: Challenge, health: HealthProvider): Promise<void> {
  if (WEB || health.platform === 'mock') return; // never sample data
  if (!usesDeviceSteps(challenge) && !usesWorkoutDistance(challenge)) return;
  try {
    // The challenge's calendar days, the same for everyone in their own
    // time zone (challengeDays.ts). Local day keys throughout, compared
    // the same way todayKey is.
    const days = await getChallengeDays(challenge);
    const startDayKey = days.firstDay;
    const endCap = days.lastDay;
    const todayKey = dateKey(new Date());
    if (todayKey < startDayKey) return;

    // A miles pool that counts every mile (distanceSource 'all') takes
    // the phone's daily distance below, with the steps kinds.
    if (usesWorkoutDistance(challenge) && challenge.distanceSource !== 'all') {
      // Enough of a lookback to plausibly cover the whole challenge —
      // getRecentWorkouts() takes a count, not a date range, so this
      // over-fetches slightly and filters client-side instead.
      const workouts = await health.getRecentWorkouts(200);
      // By calendar day, plus — for a challenge started "Now" — the exact
      // moment on the first day, since a workout carries its own start
      // time (see workoutCounts).
      const inRange = workouts.filter((w) => workoutCounts(days, w.when));
      // A miles challenge (0307): your own left-out workouts, and rides
      // only when the creator lets them count. A failed read of what's
      // left out stops the sync rather than counting them.
      const choices = hasMilesChoices(challenge);
      const skips = choices ? await getWorkoutSkips(challenge.id) : new Set<string>();
      // isOutdoor is a real per-workout signal where the platform can give
      // one (currently iOS only, from HealthKit's own indoor/outdoor
      // metadata — see health/types.ts) — trust it definitively, true or
      // false, over the name guess. `??` is exactly right here: it only
      // falls through to the name check when isOutdoor is undefined
      // ("platform doesn't know"), not when it's false ("platform knows
      // this was indoor").
      const relevant =
        challenge.scoringMethod === 'gps_distance'
          ? inRange.filter((w) => w.isOutdoor ?? /run|walk|jog|hik/i.test(w.name))
          : challenge.kind === 'journey'
            // Miles along a course come from walks, runs and hikes —
            // the same rule as a solo Journey (journeySync.ts). A bike
            // ride would cover a marathon course in an afternoon.
            ? inRange.filter((w) => {
                const type = classifyWorkout(w.name, 'variety');
                return type === 'run' || type === 'walk_hike';
              })
            : choices
              ? inRange.filter((w) => milesCount(challenge, w, skips) === 'counts')
              : inRange;

      const byDay = new Map<string, number>();
      for (const w of relevant) {
        const key = dateKey(w.when);
        byDay.set(key, (byDay.get(key) ?? 0) + (w.distanceMi ?? 0));
      }
      // Today always gets an explicit (possibly zero) row, same as
      // before this backfilled past days too — otherwise a day with no
      // matching workout yet would just never get synced at all.
      if (!byDay.has(todayKey) && todayKey <= endCap) byDay.set(todayKey, 0);

      await supabaseChallengesProvider.recordProgressDays(
        challenge.id,
        Array.from(byDay.entries()).map(([day, distanceMi]) => ({ day, steps: 0, distanceMi })),
      );
      // Days the phone read workouts on but none counted (left out, or a
      // ride on an on-foot challenge): 0 is real there, and a plain write
      // of 0 keeps the old number (0115), so it goes through the server.
      if (choices) {
        const zero = [...new Set(inRange.filter((w) => (w.distanceMi ?? 0) > 0).map((w) => dateKey(w.when)))]
          .filter((day) => day <= endCap && !((byDay.get(day) ?? 0) > 0))
          .map((day) => ({ day, mi: 0 }));
        await setMyMilesDays(challenge.id, zero);
      }
    } else {
      // getDailyStepsSince is asked for history back to the
      // challenge's start, but still gets clamped to
      // [startDayKey, endCap] here rather than trusted as-is — a
      // provider can hand back a bucket just outside that range (a
      // day before the challenge existed, one past its end) and
      // that's never real progress for it. A past day with no actual
      // device data (0 steps and 0 distance) is dropped rather than
      // written as an explicit zero — that's "nothing recorded", not
      // "recorded a zero" — except today, which always gets a row so
      // the screen doesn't look unsynced before you've taken a step.
      const [sy, sm, sd] = startDayKey.split('-').map(Number);
      const daily = (await health.getDailyStepsSince(new Date(sy, sm - 1, sd))).filter(
        (d) =>
          d.date >= startDayKey &&
          d.date <= endCap &&
          (d.date === todayKey || d.steps > 0 || d.distanceMi > 0),
      );
      // Every mile on Android (0525): Health Connect's Distance is every
      // app's, so a Peloton or Strava ride's miles would count as step
      // miles. Its rides come off their days, down to the steps' own miles
      // at the usual stride. iPhone's walking + running distance never has
      // a ride's miles.
      const rideMi = await androidRideMiles(challenge, health, startDayKey);
      await supabaseChallengesProvider.recordProgressDays(
        challenge.id,
        daily.map((d) => {
          const ride = rideMi.get(d.date) ?? 0;
          const distanceMi = ride > 0 ? Math.max(d.distanceMi - ride, d.steps / STEPS_PER_MILE, 0) : d.distanceMi;
          return { day: d.date, steps: d.steps, distanceMi: Math.round(distanceMi * 100) / 100 };
        }),
      );
      // A Rally's return is checked server-side from the rows just
      // written — right away, so a return lands from a background sync
      // too, not only when the challenge is open on screen.
      if (challenge.kind === 'rally') await checkRallyShot(challenge.id).catch(() => {});
    }
  } catch {
    // Best-effort — every caller of this already treats a sync failure
    // as silent (ChallengeDetailScreen's own screen has no "Your
    // progress" card left to surface an error on; HomeScreen's own load
    // already swallows failures the same way for its other fetches).
  }
}

// A day's ride miles, for an every-mile miles challenge on Android (above).
const STEPS_PER_MILE = 2112;
async function androidRideMiles(challenge: Challenge, health: HealthProvider, startDayKey: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (health.platform !== 'android' || challenge.kind !== 'distance' || challenge.distanceGoalUnit !== 'miles' || challenge.distanceSource !== 'all') {
    return out;
  }
  try {
    for (const w of await health.getRecentWorkouts(200)) {
      const day = dateKey(w.when);
      if (day < startDayKey || !((w.distanceMi ?? 0) > 0) || !isRide(w)) continue;
      out.set(day, (out.get(day) ?? 0) + (w.distanceMi ?? 0));
    }
  } catch {
    // Workouts unread: the day's distance as Health Connect has it.
  }
  return out;
}

// Bingo's own sync path — deliberately separate from
// syncChallengeProgressFromDevice above rather than folded into
// usesWorkoutDistance: a bingo challenge isn't steps- or
// distance-ranked at all (see scoring.ts), it just needs to know which
// of its 9 categories (bingo.ts's BINGO_CARD_CATEGORIES, keyed by the
// challenge's own bingoCardType) each recent workout classifies into.
// Shared by the same two call sites as the function above
// (ChallengeDetailScreen's syncFromDevice, HomeScreen's per-active-
// challenge sync loop).
export async function syncBingoProgressFromDevice(challenge: Challenge, health: HealthProvider): Promise<void> {
  if (WEB || health.platform === 'mock') return; // never sample data
  if (challenge.kind !== 'bingo') return;
  if (isHoundCard(challenge)) return syncHoundBingo(challenge, health);
  try {
    const cardType = challenge.bingoCardType ?? DEFAULT_BINGO_CARD_TYPE;
    const days = await getChallengeDays(challenge);
    const workouts = await health.getRecentWorkouts(200);
    const inRange = workouts.filter((w) => workoutCounts(days, w.when));
    // First match per category wins — which specific workout gets
    // credited only matters for the "linked to <name>" caption a filled
    // square shows (see BingoProgressRow), not for whether the square is
    // filled at all.
    const byCategory = new Map<BingoCategory, WorkoutSample>();
    for (const w of inRange) {
      const category = classifyWorkout(w.name, cardType);
      if (!byCategory.has(category)) byCategory.set(category, w);
    }
    // Re-attempts every category found in this window on every sync, even
    // ones already filled — recordBingoProgress's own upsert makes an
    // already-filled square a cheap no-op (and, critically, never
    // overwrites a manual link — see that function's own comment), same
    // "re-running this is deliberate and harmless" reasoning the
    // steps/distance sync above already relies on, rather than tracking
    // which categories this device has already reported.
    //
    // allSettled, not all — one category's workout already belonging to a
    // different square (0054_bingo_workout_key.sql's own unique index)
    // rejects that one write, and Promise.all would otherwise cancel every
    // other category's write in this same pass over one already-known,
    // recoverable conflict. There's nothing to surface for an individual
    // rejection here (this whole function is best-effort, see the catch
    // below) — the next sync tries again regardless.
    await Promise.allSettled(
      Array.from(byCategory.entries()).map(([category, w]) =>
        recordBingoProgress(challenge.id, category, 'auto', { id: w.id, name: w.name, when: w.when, day: dateKey(w.when) }),
      ),
    );
  } catch {
    // Best-effort, same reasoning as syncChallengeProgressFromDevice's own
    // catch above.
  }
}

// A hound Bingo card (houndBingo.ts): works out what the challenge's
// days and workouts have earned (planBingoMarks) and writes the new
// marks. Re-running it is harmless: what's already marked stays put.
async function syncHoundBingo(challenge: Challenge, health: HealthProvider): Promise<void> {
  try {
    const days = await getChallengeDays(challenge);
    const todayKey = dateKey(new Date());
    if (todayKey < days.firstDay) return;
    const userId = await signedInUserId();
    const [y, m, d] = days.firstDay.split('-').map(Number);
    const [card, rows, daily, workouts, goals] = await Promise.all([
      getMyBingoCard(challenge.id),
      listBingoProgress(challenge.id),
      health.getDailyStepsSince(new Date(y, m - 1, d)),
      health.getRecentWorkouts(200),
      listGoals(userId).catch(() => []),
    ]);
    const inRange = workouts.filter((w) => workoutCounts(days, w.when));
    const dailyGoals = goals.filter((g) => g.period === 'day');
    const bingoDays: BingoDay[] = daily
      .filter((s) => s.date >= days.firstDay && s.date <= days.lastDay && s.date <= todayKey)
      .map((s) => {
        const [sy, sm, sd] = s.date.split('-').map(Number);
        // The end of that day, or now for today.
        const now = s.date === todayKey ? new Date() : new Date(sy, sm - 1, sd, 23, 59, 59);
        const inputs = { stepsToday: s.steps, distanceTodayMi: s.distanceMi, weekDays: [], workouts: inRange, now };
        return {
          day: s.date,
          steps: s.steps,
          distanceMi: s.distanceMi,
          allGoalsDone: dailyGoals.length ? dailyGoals.every((g) => goalProgress(g, inputs).done) : null,
        };
      });
    const existing = rows
      .filter((r) => r.userId === userId)
      .map((r) => ({ square: r.category, key: r.workoutKey, source: r.source }));
    const { marks, moves } = planBingoMarks(card, existing, bingoDays, inRange);
    // One at a time, in order: each mark can change what the next one
    // should be, and the server notes the first BINGO as it sees it.
    for (const mv of moves) {
      await moveStepMark(challenge.id, mv.key, mv.to, mv.name).catch(() => {});
    }
    for (const mk of marks) {
      await recordBingoProgress(challenge.id, mk.square, 'auto', { id: mk.key, name: mk.name, when: mk.when, day: mk.day }).catch(
        () => {},
      );
    }
  } catch {
    // Best-effort, same as the syncs above.
  }
}

// A 75 Day Challenge's own two device-tracked checklist items —
// deliberately separate from syncChallengeProgressFromDevice above, same
// reasoning syncBingoProgressFromDevice's own comment gives: this isn't a
// single steps-or-distance total for the whole challenge, it's "did at
// least one/two workouts happen on this specific day," a per-day
// presence check rather than an aggregate. workout1Done just needs any
// workout that day; workout2Outdoor additionally needs a second workout
// AND at least one of the day's workouts flagged (or guessed) outdoor —
// same isOutdoor-or-name-heuristic signal a 'gps_distance' challenge
// already relies on (see syncChallengeProgressFromDevice's own comment).
// The four self-report items (diet/water/reading/photo) have no device
// signal at all and are never touched here — only
// setSelfReportCheckin (seventyFiveApi.ts) ever writes those columns, so
// this function's upserts can never clobber them.
export async function syncSeventyFiveFromDevice(challenge: Challenge, health: HealthProvider): Promise<void> {
  if (WEB || health.platform === 'mock') return; // never sample data
  if (challenge.kind !== 'seventyfive') return;
  try {
    const days = await getChallengeDays(challenge);
    const todayKey = dateKey(new Date());
    // Before your own first day (you're west of whoever created it):
    // nothing to record yet.
    if (todayKey < days.firstDay) return;

    const workouts = await health.getRecentWorkouts(200);
    const inRange = workouts.filter((w) => workoutCounts(days, w.when));

    const byDay = new Map<string, WorkoutSample[]>();
    for (const w of inRange) {
      const key = dateKey(w.when);
      const existing = byDay.get(key);
      if (existing) existing.push(w);
      else byDay.set(key, [w]);
    }
    // Today always gets an explicit (possibly all-false) row, same as
    // syncChallengeProgressFromDevice's own todayKey handling — otherwise
    // a day with no workout logged yet would just never sync at all.
    if (!byDay.has(todayKey) && todayKey <= days.lastDay) byDay.set(todayKey, []);

    await Promise.all(
      Array.from(byDay.entries()).map(([day, dayWorkouts]) => {
        const workout1Done = dayWorkouts.length >= 1;
        const workout2OutdoorDone =
          dayWorkouts.length >= 2 && dayWorkouts.some((w) => w.isOutdoor ?? /run|walk|jog|hik/i.test(w.name));
        return recordSeventyFiveWorkouts(challenge.id, day, workout1Done, workout2OutdoorDone);
      }),
    );
    await tickSeventyFiveWater(challenge.id, days.firstDay, days.lastDay, todayKey);
  } catch {
    // Best-effort, same reasoning as syncChallengeProgressFromDevice's own
    // catch above.
  }
}

// 75 Day's water item ticks itself on a day you log a gallon (0153), once
// per day: this phone remembers it ticked it, so a tick someone undoes by
// hand stays undone.
async function tickSeventyFiveWater(challengeId: string, firstDay: string, lastDay: string, todayKey: string): Promise<void> {
  const water = getWaterSnapshot();
  for (const [day, ml] of water.byDay) {
    if (ml < GALLON_ML || day < firstDay || day > lastDay || day > todayKey) continue;
    const key = `75water:${challengeId}:${day}`;
    try {
      if (await AsyncStorage.getItem(key)) continue;
      await setSelfReportCheckin(challengeId, 'water', true, day);
      await AsyncStorage.setItem(key, '1');
    } catch {
      // Next sync tries again.
    }
  }
}

// An Accountability challenge's items that tick themselves: steps (the
// day's count reaches the item's target), workout (any workout logged
// that day) and mindfulness (a yoga, pilates or meditation workout).
// Per day, like 75 Day above. Insert-only on the server
// (recordDeviceTicks): a tick someone undid by hand stays undone, and a
// tap is never overwritten. Only the shared list has these kinds; a
// personal line is always a plain tap.
export async function syncChecklistFromDevice(challenge: Challenge, health: HealthProvider): Promise<void> {
  if (WEB || health.platform === 'mock') return; // never sample data
  if (challenge.kind !== 'checklist') return;
  try {
    const items = (await listChecklistItems(challenge.id)).filter((i) => i.ownerId === null && i.kind !== 'manual');
    if (items.length === 0) return;
    const days = await getChallengeDays(challenge);
    const todayKey = dateKey(new Date());
    if (todayKey < days.firstDay) return;
    const [y, m, d] = days.firstDay.split('-').map(Number);
    const needSteps = items.some((i) => i.kind === 'steps');
    const needWorkouts = items.some((i) => i.kind === 'workout' || i.kind === 'mindfulness');
    const [daily, workouts] = await Promise.all([
      needSteps ? health.getDailyStepsSince(new Date(y, m - 1, d)) : Promise.resolve([] as DailyStepsWithDate[]),
      needWorkouts ? health.getRecentWorkouts(200) : Promise.resolve([] as WorkoutSample[]),
    ]);
    const earned = new Map<string, Set<string>>();
    const add = (day: string, itemId: string) => {
      if (day < days.firstDay || day > days.lastDay || day > todayKey) return;
      const set = earned.get(day) ?? new Set<string>();
      set.add(itemId);
      earned.set(day, set);
    };
    for (const s of daily) {
      for (const i of items) if (i.kind === 'steps' && i.stepsTarget !== null && s.steps >= i.stepsTarget) add(s.date, i.id);
    }
    for (const w of workouts) {
      if (!workoutCounts(days, w.when)) continue;
      const day = dateKey(w.when);
      for (const i of items) {
        if (i.kind === 'workout') add(day, i.id);
        else if (i.kind === 'mindfulness' && isMindfulnessWorkout(w.name)) add(day, i.id);
      }
    }
    // Water days: your own water goal, met (0153).
    const water = getWaterSnapshot();
    if (water.goal) {
      for (const [day, ml] of water.byDay) {
        if (ml < water.goal.targetMl) continue;
        for (const i of items) if (i.kind === 'water') add(day, i.id);
      }
    }
    await Promise.all(Array.from(earned.entries()).map(([day, ids]) => recordDeviceTicks(challenge.id, day, Array.from(ids))));
  } catch {
    // Best-effort, same as the syncs above.
  }
}
