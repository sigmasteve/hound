import type { Challenge } from './types';

// A 'steps' or 'streak' challenge always auto-syncs from the device
// (a 'streak' challenge's own dailyGoalSteps, like Step Race's ranking,
// is a steps number — there's no equivalent "miles" streak, so this is
// never ambiguous the way a hunt/pool/tag's own scoring choice is); a
// 'hunt' only does when its creator picked 'device_steps' as what
// counts (see CreateScreen's "What counts" picker); a 'distance' pool,
// or a 'tag' game (which reuses that exact same distanceGoalUnit field
// for its own catch-snapshot metric — see 0045_tag_game_state.sql),
// does when its target is steps (CreateScreen.tsx's unit picker) — the
// miles case is usesWorkoutDistance below instead. Every other
// kind/scoring combination still needs the manual form
// (ChallengeDetailScreen) or falls back to ranking by steps regardless
// (HomeScreen's leaderboard card, which never writes progress itself).
export function usesDeviceSteps(challenge: Challenge): boolean {
  return (
    challenge.kind === 'steps' ||
    challenge.kind === 'streak' ||
    // A Rally's returns are measured on the same synced daily steps
    // (0139_rally.sql's rally_check_shot).
    challenge.kind === 'rally' ||
    // Soccer plays every day on everyone's synced steps (0142_soccer.sql).
    challenge.kind === 'soccer' ||
    // Cricket plays an over a day on the batter's and bowler's synced steps (0147).
    challenge.kind === 'cricket' ||
    // Baseball plays an inning a day on everyone's synced steps (0167).
    challenge.kind === 'baseball' ||
    // Hoops and H-O-R-S-E play every day on everyone's synced steps (0195, 0196).
    challenge.kind === 'hoops' ||
    challenge.kind === 'horse' ||
    // Golf banks yards from everyone's synced steps (0200).
    challenge.kind === 'golf' ||
    // The Home Run Derby's swings come from synced steps today (0211).
    challenge.kind === 'derby' ||
    // So do the Hound Shootout's kicks (0221).
    challenge.kind === 'shootout' ||
    // And Punt, Pass & Kick's extra tries and Breakaway's juice (0298).
    challenge.kind === 'football' ||
    // Kennel Lanes' frames and Ramp Roll's games open with Move points (0313, 0314).
    challenge.kind === 'bowling' ||
    challenge.kind === 'ramproll' ||
    // And Hound Pinball's balls (0353).
    challenge.kind === 'pinball' ||
    // And Hound Range's bucket (0365).
    challenge.kind === 'range' ||
    // And Putt-Putt's holes (0331).
    challenge.kind === 'puttputt' ||
    // And Breakaway's runs (0334).
    challenge.kind === 'breakaway' ||
    // And Cricket Nets' overs (0375).
    challenge.kind === 'nets' ||
    // And the 3-Point Contest's rounds (0382).
    challenge.kind === 'threept' ||
    // And Hound Dunk's rounds (0384).
    challenge.kind === 'dunk' ||
    // And Hound Craps' rolls (0417).
    challenge.kind === 'craps' ||
    // So do a Hound Bout's actions (0225).
    challenge.kind === 'bout' ||
    // And the Title Bout's (0227).
    challenge.kind === 'titlebout' ||
    // Hound Roulette's step tasks and Duels (0236).
    challenge.kind === 'roulette' ||
    // Hound Chess's pieces are freed by today's synced steps (0238).
    challenge.kind === 'chess' ||
    // Paw Slots' spins come from today's steps (0242).
    challenge.kind === 'slots' ||
    // Long Shot's rounds come from today's steps (0247).
    challenge.kind === 'longshot' ||
    // Bullseye's arrows come from today's steps (0249).
    challenge.kind === 'bullseye' ||
    (challenge.kind === 'hunt' && challenge.scoringMethod === 'device_steps') ||
    ((challenge.kind === 'distance' || challenge.kind === 'tag') && challenge.distanceGoalUnit === 'steps')
  );
}

// A hunt scored on 'gps_distance' or 'any_workout', or a 'distance' pool
// (or 'tag' game) whose target is miles, auto-syncs from today's logged
// workouts instead of steps — see ChallengeDetailScreen.tsx's
// syncFromDevice for exactly how the two hunt scoring methods differ (a
// pool or tag game has no such distinction, so each is treated like
// 'any_workout': every logged workout counts, not just ones named like
// a run or walk). Everyone's totalSteps is 0 for a challenge scored
// this way, so anything ranking its board needs to sort by distance
// instead. Deliberately excludes a pool with distanceGoalUnit === null
// (every pool created before the unit picker existed) — that legacy
// case keeps its existing manual-entry, ranked-by-steps behavior rather
// than silently changing under it. Every 'tag' game sets this
// explicitly at creation (see 0045's own comment), so it has no
// equivalent legacy-null case to worry about.
export function usesWorkoutDistance(challenge: Challenge): boolean {
  return (
    (challenge.kind === 'hunt' && (challenge.scoringMethod === 'gps_distance' || challenge.scoringMethod === 'any_workout')) ||
    ((challenge.kind === 'distance' || challenge.kind === 'tag') && challenge.distanceGoalUnit === 'miles') ||
    // A Journey is always miles along its course, from walks, runs and
    // hikes (deviceSync.ts leaves bike rides and swims out).
    challenge.kind === 'journey'
  );
}

// Whether a challenge's own "what matters" number is miles rather than
// steps — a workout-distance hunt (above), or a Distance Pool/Tag game
// whose creator picked "Miles" for its target (CreateScreen.tsx). A
// pool or game with a "Steps" target, or a pool created before
// 0013_distance_pool_unit.sql existed, still ranks by steps like every
// other kind — see distanceGoalUnit on Challenge.
export function usesDistanceRanking(challenge: Challenge): boolean {
  return (
    usesWorkoutDistance(challenge) ||
    ((challenge.kind === 'distance' || challenge.kind === 'tag') && challenge.distanceGoalUnit === 'miles' && challenge.distanceGoalMi != null)
  );
}

// What a step count is called on this challenge: "Move points" when a
// Most steps challenge counts them (0270; Steve, Nov 2026: the board said
// "steps"), else "steps".
export function stepsWord(challenge: Pick<Challenge, 'counts'> | null | undefined): string {
  return challenge?.counts === 'move' ? 'Move points' : 'steps';
}

// The kinds that can count Move points (0289; the same list as the
// server's move_counts_kind_ok): every game whose day is its own steps.
// Off unless the creator turns it on.
const MOVE_KINDS = new Set(['steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf', 'derby', 'shootout', 'football', 'bout', 'titlebout', 'bowling', 'ramproll', 'puttputt', 'pinball', 'range', 'breakaway', 'nets', 'threept', 'dunk', 'craps',
  // The second batch (0291).
  'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette']);
export function canCountMove(c: { kind: string; distanceGoalUnit?: string | null; scoringMethod?: string | null }): boolean {
  return (
    MOVE_KINDS.has(c.kind) ||
    (c.kind === 'distance' && c.distanceGoalUnit === 'steps') ||
    (c.kind === 'hunt' && c.scoringMethod === 'device_steps')
  );
}

// In a Move points challenge a workout already counts, so its separate
// bonuses are off, except a workout of the game's own sport (0289).
export function moveBonusSport(kind: string): string | null {
  switch (kind) {
    case 'soccer':
    case 'shootout':
      return 'soccer';
    case 'football':
      return 'american football';
    case 'hoops':
    case 'horse':
      return 'basketball';
    case 'baseball':
    case 'derby':
      return 'baseball or softball';
    case 'cricket':
      return 'cricket';
    case 'rally':
      return 'racquet sports';
    case 'golf':
      return 'golf';
    case 'bout':
    case 'titlebout':
      return 'boxing';
    case 'bullseye':
      return 'archery';
    default:
      return null;
  }
}

export function boardSortFor(challenge: Challenge): 'steps' | 'distance' {
  return usesDistanceRanking(challenge) ? 'distance' : 'steps';
}

// What a Distance challenge is called (Steve, Dec 2026: a "100 miles
// each" challenge was labelled "Group Distance Target" and the list
// added everyone's miles against the 100). A goal for each person
// (0304) is "Miles each"; otherwise the type's own name.
// A goal each in steps or Move points (0534's Move points year) is "A goal
// each": the "Move points" chip beside it says which.
export function distanceKindLabel(
  challenge: { kind: string; distancePerPerson?: boolean | null; distanceGoalUnit?: string | null },
  fallback: string,
): string {
  if (challenge.kind !== 'distance' || !challenge.distancePerPerson) return fallback;
  return challenge.distanceGoalUnit === 'steps' ? 'A goal each' : 'Miles each';
}
