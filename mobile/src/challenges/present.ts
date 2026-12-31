import { botToLeaderboardEntry, botToParticipant, daysElapsedFraction } from './botSimulation';
import { buildBoard, headStartDaysLeft, isChallengeFinished, withHuntCatches } from './board';
import { BINGO_SQUARE_COUNT } from './bingo';
import { cardSizeForDays, isHoundCard } from './houndBingo';
import { boardSortFor, distanceKindLabel, stepsWord } from './scoring';
import { challengeDayNumber } from './challengeDays';
import { CHALLENGE_TYPES, type ChallengeCard } from '../data/sampleData';
import { TINT_A, TINT_N } from '../theme/tokens';
import { DEFAULT_HUNT_LABELS, type HuntLabels } from '../labels/types';
import type { Challenge, ChallengeBot, HuntRole, LeaderboardEntry, Participant } from './types';
import { fmtDist, toUnit, unitShort } from '../units/distance';

// What a role's <Tag> actually reads — HuntRole's own values ('hunter',
// 'hunted', 'zombie') are internal identifiers that never change; this is
// the customizable word for it (see SettingsScreen's "Chase labels" card
// and src/labels/). `labels` defaults to the app's original wording so a
// caller that hasn't loaded useLabels() yet (or Supabase isn't
// configured) still renders something correct.
export function huntRoleLabel(role: HuntRole, labels: HuntLabels = DEFAULT_HUNT_LABELS): string {
  return labels[role];
}

export const HUNT_ROLE_TAG_VARIANT: Record<HuntRole, 'accent' | 'neutral' | 'outline'> = {
  hunter: 'accent',
  hunted: 'neutral',
  zombie: 'outline',
};

// The hunt challenge kind's own display name. Used to be built from the
// two customizable role words (the app's original "Hunter & Hunted"), but
// "Chase" reads as its own name rather than a composite of whatever the
// two roles are currently called, so it's a fixed word now, independent
// of src/labels/.
export function huntKindName(): string {
  return 'Chase';
}

// CreateScreen's 'tomorrow' start option (and a future starts_at set any
// other way) means a challenge can exist before it's actually begun —
// both toChallengeCard's "Day X of Y" and ChallengeDetailScreen's own
// header used to read Date.now() - startsAt and clamp the negative
// result up to "Day 1", which looked identical to a challenge that had
// genuinely just started. hasStarted() is the one check both places use
// to tell those two apart.
export function hasStarted(challenge: Pick<Challenge, 'startsAt'>, now: number = Date.now()): boolean {
  return new Date(challenge.startsAt).getTime() <= now;
}

// What to show in place of "Day X of Y" before a challenge has started —
// mirrors ChallengeDetailScreen's own formatEndsLabel (name a countdown
// under a day, otherwise a calendar date), with one addition: "tomorrow"
// specifically, since that's a real CreateScreen option people pick by
// name and deserve to see echoed back, not just "starts Sep 21".
export function formatStartsLabel(startsAt: string, now: number = Date.now()): string {
  const start = new Date(startsAt);
  const msUntil = start.getTime() - now;
  if (msUntil <= 0) return 'starts now';
  if (msUntil < 24 * 3_600_000) {
    const hours = Math.floor(msUntil / 3_600_000);
    const minutes = Math.floor((msUntil % 3_600_000) / 60_000);
    return hours > 0 ? `starts in ${hours}h ${minutes}m` : `starts in ${Math.max(1, minutes)}m`;
  }
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const today = new Date(now);
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const daysUntil = Math.round((startDay.getTime() - todayStart.getTime()) / 86_400_000);
  if (daysUntil === 1) return 'starts tomorrow';
  return `starts ${start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

// Turns a raw challenge + who's in it + what they've logged into the same
// display shape src/data/sampleData.ts hand-authors for the sample
// content — ChallengesScreen.tsx's <ChallengeRow> renders either without
// caring which one it got. Keeping this formatting out of
// supabaseChallenges.ts means the provider only ever returns plain rows.
export function toChallengeCard(
  challenge: Challenge,
  participants: Participant[],
  leaderboard: LeaderboardEntry[],
  bots: ChallengeBot[],
  currentUserId: string | null,
  // Only needed for a hunt with a head start — see buildBoard's own
  // param of the same name. Defaults to none, which is correct for
  // every other case (nothing to credit).
  headStartLeaderboard: LeaderboardEntry[] = [],
  // The caller's current useLabels().labels — defaults to the app's
  // original wording so a caller that never passes this (or hasn't
  // loaded it yet) still gets a correct, if not-yet-customized, name.
  labels: HuntLabels = DEFAULT_HUNT_LABELS,
): ChallengeCard {
  const typeDef = CHALLENGE_TYPES.find((t) => t.id === challenge.kind);
  const kindLabel = challenge.kind === 'hunt' ? huntKindName() : distanceKindLabel(challenge, typeDef?.name ?? challenge.kind);
  const tint = typeDef?.tint ?? TINT_N;
  const iconColor = typeDef?.iconColor ?? '#e9e9ed';

  // The challenge's own calendar days, counted on this phone.
  const daysElapsed = challengeDayNumber(challenge);

  // Bots count as people for the summary card too — a bot always has
  // "logged" something (its steps are simulated, not recorded), so it
  // belongs in both the head-count and the leaderboard used for rank.
  const allParticipants = [...participants, ...bots.map(botToParticipant)];
  const allLeaderboard = [...leaderboard, ...bots.map((b) => botToLeaderboardEntry(b, daysElapsedFraction(challenge)))];

  const peopleCount = allParticipants.length;
  const peopleLabel = `${peopleCount} ${peopleCount === 1 ? 'person' : 'people'}`;
  const sub = hasStarted(challenge)
    ? `Day ${daysElapsed} of ${challenge.durationDays} · ${peopleLabel}`
    : `${formatStartsLabel(challenge.startsAt)} · ${peopleLabel}`;

  // See isChallengeFinished (src/challenges/board.ts) — a hunt finishes
  // the moment there's nobody left to chase, however many scheduled days
  // remain; anything else just runs out its clock.
  const sortBy = boardSortFor(challenge);
  const board = withHuntCatches(
    buildBoard(participants, leaderboard, bots, daysElapsedFraction(challenge), sortBy, challenge, headStartLeaderboard),
    sortBy,
    challenge,
  );
  const finished = isChallengeFinished(challenge, board);

  // Nothing calls recordProgress() yet (see README "What's not
  // implemented"), so a freshly created challenge always has an empty
  // leaderboard even though it has participants — this is the honest
  // "no one's logged anything yet" state, not a bug to paper over.
  let stat = '—';
  let statLabel = 'no data yet';
  const distanceGoal =
    challenge.kind === 'distance' || challenge.kind === 'tag'
      ? challenge.distanceGoalUnit === 'steps'
        ? challenge.distanceGoalSteps
        : challenge.distanceGoalMi
      : null;
  if (challenge.kind === 'bingo') {
    // Never scored via progress_snapshots at all (see
    // src/challenges/bingoApi.ts) — allLeaderboard is always empty for
    // this kind, so the generic branches below would otherwise show a
    // permanent, misleading "no data yet." A live "X of 9 squares" here
    // would need this list's own caller to fetch bingo_progress per
    // bingo challenge shown, which isn't worth it just for this compact
    // card — the real per-square state lives on the detail screen.
    if (isHoundCard(challenge)) {
      const size = challenge.bingoSize ?? cardSizeForDays(challenge.durationDays);
      stat = `${size}×${size}`;
      statLabel = 'bingo card';
    } else {
      stat = String(BINGO_SQUARE_COUNT);
      statLabel = 'categories to fill';
    }
  } else if (challenge.kind === 'tictacgo') {
    // Board state lives in tictacgo_games, not progress_snapshots — the
    // live board is on the detail screen.
    stat = '1v1';
    statLabel = '3 in a row wins';
  } else if (challenge.kind === 'seventyfive') {
    // Same reasoning as bingo above — the real per-day checklist and
    // streak state live on the detail screen; this compact card just
    // states the format rather than fetching seventyfive_checkins per
    // card shown.
    stat = '6';
    statLabel = 'checklist items a day';
  } else if (challenge.kind === 'checklist') {
    // Same again: the list and today's ticks live on the detail screen.
    stat = 'Daily';
    statLabel = 'list · tick it all';
  } else if (challenge.kind === 'rally') {
    // The score and the shuttle live in rally_games, on the detail screen.
    stat = '21';
    statLabel = 'points a game · best of 3';
  } else if (challenge.kind === 'soccer') {
    // The score and line-ups live in soccer_games, on the detail screen.
    stat = '90′';
    statLabel = `over ${challenge.durationDays} days · most goals wins`;
  } else if (challenge.kind === 'cricket') {
    // The scoreboard and overs live in cricket_games, on the detail screen.
    stat = String(Math.floor(challenge.durationDays / 2));
    statLabel = 'overs a side · one a day';
  } else if (challenge.kind === 'baseball') {
    // The line score and the plays live in baseball_games, on the detail screen.
    stat = String(challenge.durationDays);
    statLabel = 'innings · one a day';
  } else if (challenge.kind === 'hoops') {
    // The score and the plays live in hoops_games, on the detail screen.
    stat = '4';
    statLabel = challenge.durationDays >= 8 ? 'quarters · two days each' : 'quarters · one a day';
  } else if (challenge.kind === 'horse') {
    // The letters live in horse_games, on the detail screen.
    stat = '1v1';
    statLabel = 'match the shot or take a letter';
  } else if (challenge.kind === 'golf') {
    // The course and the cards live in golf_games, on the detail screen.
    stat = challenge.durationDays >= 7 ? '18' : '9';
    statLabel = 'holes · a shot at a time';
  } else if (challenge.kind === 'derby') {
    // The home runs live in derby_players, on the detail screen.
    stat = '20';
    statLabel = 'swings a day · most home runs wins';
  } else if (challenge.kind === 'bout') {
    // The rounds live in bout_rounds, on the detail screen.
    stat = String(challenge.durationDays);
    statLabel = 'rounds · one a day';
  } else if (challenge.kind === 'titlebout') {
    // The ladder and the title fight live in tb_players / tb_fights, on the detail screen.
    stat = '7';
    statLabel = 'days · then the top 2 fight for the belt';
  } else if (challenge.kind === 'football') {
    // The scores live in football_players, on the detail screen.
    stat = '4';
    statLabel = 'events a day · most points wins';
  } else if (challenge.kind === 'bowling') {
    // The games live in lanes_players and lanes_balls, on the detail screen.
    stat = '10';
    statLabel = 'frames a day · most pins wins';
  } else if (challenge.kind === 'ramproll') {
    // The games live in ramp_players and ramp_balls, on the detail screen.
    stat = '9';
    statLabel = 'balls a game · best game a day counts';
  } else if (challenge.kind === 'pinball') {
    // The balls live in pinball_balls, on the detail screen.
    stat = '3';
    statLabel = 'free balls a day · Move points add more';
  } else if (challenge.kind === 'range') {
    // The bucket lives in range_players and range_balls, on the detail screen.
    stat = '6';
    statLabel = 'free balls a day · Move points add more';
  } else if (challenge.kind === 'puttputt') {
    // The card lives in putt_players and putt_holes, on the detail screen.
    stat = '18';
    statLabel = 'holes · par 51 · lowest to par wins';
  } else if (challenge.kind === 'breakaway') {
    // The runs live in breakaway_runs, on the detail screen.
    stat = '12';
    statLabel = 'tacklers · best run a day counts';
  } else if (challenge.kind === 'nets') {
    // The overs live in nets_overs, on the detail screen.
    stat = '6';
    statLabel = 'balls an over · best over a day counts';
  } else if (challenge.kind === 'threept') {
    // The rounds live in threept_rounds, on the detail screen.
    stat = '25';
    statLabel = 'balls in 60 s · best round a day counts';
  } else if (challenge.kind === 'craps') {
    // The table lives in craps_players, on the detail screen.
    stat = '500';
    statLabel = 'chips to start · Move points add more';
  } else if (challenge.kind === 'dunk') {
    // The rounds live in dunk_rounds, on the detail screen.
    stat = '3';
    statLabel = 'dunks a round · best two count';
  } else if (challenge.kind === 'shootout') {
    // The goals live in shootout_players, on the detail screen.
    stat = '20';
    statLabel = 'kicks a day · most goals wins';
  } else if (challenge.kind === 'packs') {
    // The map and the packs live in pack_territories, on the detail screen.
    stat = '4';
    statLabel = 'packs · most ground wins';
  } else if (challenge.kind === 'chess') {
    // The board lives in chess_games, on the detail screen.
    stat = '1';
    statLabel = 'on 1 · your steps free your pieces';
  } else if (challenge.kind === 'bullseye') {
    // The points live in bullseye_players, on the detail screen.
    stat = String(challenge.durationDays);
    statLabel = 'days · most points wins';
  } else if (challenge.kind === 'longshot') {
    // The points live in longshot_players, on the detail screen.
    stat = String(challenge.durationDays);
    statLabel = 'days · most points wins';
  } else if (challenge.kind === 'slots') {
    // The Paw Coins live in slots_players, on the detail screen.
    stat = String(challenge.durationDays);
    statLabel = 'days · most Paw Coins wins';
  } else if (challenge.kind === 'roulette') {
    // The points live in roulette_players, on the detail screen.
    stat = String(challenge.durationDays);
    statLabel = 'spins · most banked wins';
  } else if (challenge.kind === 'doors') {
    // The calendar and points live in door_opens, on the detail screen.
    stat = String(challenge.durationDays);
    statLabel = 'doors · one a day';
  } else if (challenge.kind === 'houndopoly') {
    // The board, cash and deeds live on the detail screen.
    stat = '24';
    statLabel = 'squares · richest wins';
  } else if (challenge.kind === 'distance' && challenge.distancePerPerson && distanceGoal) {
    // A goal for each person (0304): your own miles against it, not the
    // group's added up.
    // Your own goal (picked, or the challenge's), never the default for
    // someone who picked another; a Move points one in points, not miles.
    const pts = challenge.distanceGoalUnit === 'steps';
    const me = currentUserId ? participants.find((p) => p.userId === currentUserId) : undefined;
    const mine = currentUserId ? allLeaderboard.find((p) => p.userId === currentUserId) : undefined;
    const myGoal = me?.goalMi ?? distanceGoal;
    const goalText = pts ? compactNumber(Math.round(myGoal)) : `${compactNumber(Math.round(toUnit(myGoal)))} ${unitShort()}`;
    if (me && mine && hasStarted(challenge)) {
      const done = pts ? mine.totalSteps : mine.totalDistanceMi;
      stat = `${Math.floor((done / myGoal) * 100)}%`;
      statLabel = pts
        ? `of ${goalText} · ${Math.round(done).toLocaleString()} so far`
        : `of ${goalText} · ${toUnit(done).toFixed(1)} so far`;
    } else if (me) {
      stat = goalText;
      statLabel = 'your goal';
    } else if (pts && challenge.extended) {
      stat = '1M–4M';
      statLabel = 'pick a goal';
    } else {
      stat = goalText;
      statLabel = `each · ${peopleLabel}`;
    }
  } else if (distanceGoal) {
    // A distance pool isn't a ranked leaderboard at all — everyone's
    // steps or miles (whichever unit its creator picked — see
    // CreateScreen.tsx) add up toward the one shared goal, so the
    // card's stat is the group's combined progress, not this user's own
    // rank.
    // Shown as a percentage, with the goal in short form first ("of 2M
    // steps"), so it fits beside the challenge's name in the list.
    if (challenge.distanceGoalUnit === 'steps') {
      const groupTotalSteps = allLeaderboard.reduce((sum, p) => sum + p.totalSteps, 0);
      stat = `${Math.floor((groupTotalSteps / distanceGoal) * 100)}%`;
      statLabel = `of ${compactNumber(distanceGoal)} steps · ${groupTotalSteps.toLocaleString()} so far`;
    } else {
      const groupTotalMi = allLeaderboard.reduce((sum, p) => sum + p.totalDistanceMi, 0);
      stat = `${Math.floor((groupTotalMi / distanceGoal) * 100)}%`;
      statLabel = `of ${compactNumber(Math.round(toUnit(distanceGoal)))} ${unitShort()} · ${toUnit(groupTotalMi).toFixed(1)} so far`;
    }
  } else if (challenge.kind === 'journey') {
    // Your place by miles, and how far along the course you are. The
    // course's length is distanceGoalMi (0122_journey_challenges.sql).
    const myRank = currentUserId ? board.findIndex((r) => r.userId === currentUserId) : -1;
    const courseMi = challenge.distanceGoalMi ?? 0;
    if (myRank >= 0) {
      const mine = board[myRank];
      stat = ordinal(myRank + 1);
      statLabel = `of ${board.length} · ${toUnit(mine.totalDistanceMi).toFixed(1)} of ${Math.round(toUnit(courseMi))} ${unitShort()}`;
    } else {
      stat = `${Math.round(toUnit(courseMi))} ${unitShort()}`;
      statLabel = board.length === 1 ? '1 person on the course' : `${board.length} people on the course`;
    }
  } else if (challenge.kind === 'streak') {
    // Ranking a Daily Streak by total steps says nothing about who's
    // still in. The caller fills in "Still in" / "Out" from the streak's
    // own daily progress when it has it (see ChallengesScreen); until
    // then, the goal.
    stat = 'Streak';
    statLabel = challenge.dailyGoalSteps ? `${challenge.dailyGoalSteps.toLocaleString()} steps a day` : 'every day';
  } else if (allLeaderboard.length > 0) {
    // Ranked the same way the challenge itself is scored (miles for a
    // Chase, steps for a Step Race) and in the same order Today and the
    // challenge's own leaderboard use, so the three never disagree.
    // This used to sort everyone by steps, which put a Chase leader 2nd
    // "with 0 steps".
    const myRank = currentUserId ? board.findIndex((r) => r.userId === currentUserId) : -1;
    if (myRank >= 0) {
      const mine = board[myRank];
      stat = ordinal(myRank + 1);
      statLabel = `of ${board.length} · ${
        sortBy === 'distance' ? fmtDist(mine.totalDistanceMi) : `${mine.totalSteps.toLocaleString()} ${stepsWord(challenge)}`
      }`;
    } else {
      stat = String(board.length);
      statLabel = board.length === 1 ? 'person logging' : 'people logging';
    }
  }


  return {
    id: challenge.id,
    name: challenge.name,
    kind: challenge.kind,
    kindLabel,
    countsMove: challenge.counts === 'move',
    sub,
    stat,
    statLabel,
    tint,
    iconColor,
    people: allParticipants.slice(0, 4).map((p) => ({
      initials: p.initials,
      tint: p.userId === currentUserId ? TINT_A : TINT_N,
    })),
    finished,
    headStartDaysLeft: headStartDaysLeft(challenge),
    // Opens the generic ChallengeDetailScreen. (The old static Hunt demo
    // screen is gone; nothing ever pointed there.)
    target: 'detail',
  };
}

// 2000000 → "2M", 306969 → "307K", 950 → "950".
export function compactNumber(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  return n.toLocaleString();
}

export function ordinal(n: number): string {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffixes[(v - 20) % 10] ?? suffixes[v] ?? suffixes[0]}`;
}
