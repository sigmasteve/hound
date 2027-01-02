import type { SettingsPage } from '../settings/pages';
import type { HorseLiveShot } from '../challenges/horseApi';
import type { RematchDraft } from '../challenges/rematch';
import type { GlobalAgain } from '../challenges/globalChallenges';
import type { ChallengeKind } from '../data/sampleData';

// The five tabs (Steve, Dec 2026: "Build the recommended tab bar with layout
// E"; Nav1-Nav5 on the design canvas): Today, Move (with Fast on its other
// side), Games (Challenges before), Together (Friends and Clubs) and Hound
// (You before). mainTabs.ts turns the old names into these.
export type MainTab = 'home' | 'move' | 'games' | 'together' | 'hound';
// Move's two sides, and Together's four.
export type MoveSide = 'move' | 'fast';
// Together is people (0434): Friends, Clubs and Meet ups (Pack Activities).
export type TogetherPart = 'friends' | 'clubs' | 'meetups';
// What Main takes: a tab, a side of one, or a name from before (a push or a
// link made by an older build says 'challenges', 'clubs', 'friends', 'you').
// 'community' opens Games → Join on its Community chip, 'pack' Together's Meet
// ups: the names an older build or push still sends.
export type MainTabParam = MainTab | MoveSide | TogetherPart | 'community' | 'pack' | 'challenges' | 'you' | 'fasting';

// The challenge screen's three tabs.
export type ChallengeTab = 'board' | 'talk' | 'details';

export type RootStackParamList = {
  Welcome: undefined;
  Login: undefined;
  SignUp: undefined;
  Main: { tab?: MainTabParam } | undefined;
  // rematch: set by a finished challenge's Rematch button (see
  // src/challenges/rematch.ts) to prefill the wizard.
  // global: an admin publishing a Global Hound Challenge from Admin.
  // again: Admin's Run it again, a past Global's setup to start from.
  // kind: picks that kind to start with; fromSetup: opened from the
  // setup wizard, so it returns there.
  // inviteUserIds: friends already picked on step 3 (a friend's page's
  // "Start a challenge").
  Create:
    | { rematch?: RematchDraft; global?: boolean; again?: GlobalAgain; kind?: ChallengeKind; fromSetup?: boolean; inviteUserIds?: string[]; clubId?: string; community?: boolean; startAtRules?: boolean; pinballDuel?: boolean }
    | undefined;
  // tab: which part of the challenge to open on (Board by default).
  ChallengeDetail: { challengeId: string; tab?: ChallengeTab };
  FriendDetail: {
    friendshipId: string;
    friendUserId: string;
    friendName: string;
    friendInitials: string;
    friendFrameId: string | null;
    friendBackgroundId: string | null;
    friendIconId: string | null;
  };
  Admin: undefined;
  AdminUserDetail: {
    userId: string;
    name: string;
    initials: string;
    frameId: string | null;
    backgroundId: string | null;
    iconId: string | null;
    email: string;
    lastActiveAt: string | null;
    createdAt: string;
    // Open on one of the page's pills (0529): Miles checks opens Flags.
    pill?: 'summary' | 'moving' | 'games' | 'friends' | 'bones' | 'flags';
  };
  OrgManagement: undefined;
  OrgDetail: { organizationId: string };
  Locker: undefined;
  // tab: open on one of its tabs (the Prize Counter, from Paw Slots).
  Kennel: { tab?: 'prizes' } | undefined;
  // Fetch Trail (0325) and its Trail shop.
  // A ghost to race (0372: the push when someone beat yours).
  FetchTrail: { ghost?: string } | undefined;
  // Bone Pile (0390): a friend's ask for a Dig opens it with the ask to give.
  BonePile: { ask?: number } | undefined;
  PupUp: undefined;
  // The Daily Sniff (0455): today's paper; `from` says where it was opened.
  DailySniff: { from?: 'yard' | 'classic' | 'games' | 'hound' | 'push' } | undefined;
  YearRecap: { from?: 'popup' | 'box' | 'card' | 'push' } | undefined;
  TrailShop: undefined;
  // Journeys: yours (from the You tab), and the course picker.
  Journey: undefined;
  JourneyPicker: undefined;
  Help: undefined;
  Achievements: undefined;
  // K-01: search and filter challenges to join or start.
  Discover: undefined;
  // A push from Hound inviting you to a Global challenge (0228).
  GlobalInvite: { challengeId: string };
  // K-04: a community challenge's Join card, from its link (or a club's,
  // 0185, for a 6-character code).
  JoinCode: { code: string };
  // 0185: a club's page, and starting (or editing) one.
  Club: { clubId: string };
  // Pack Activity (0192): your list, starting one, and one Pack Activity live.
  PackFunHub: undefined;
  PackFunStart: { clubId?: string } | undefined;
  PackFun: { packId: string };
  // Fasting (0261): your fasts, and a pack fast.
  // ladder: open the whole streak ladder (Today's streak pill, 0415).
  Fasting: { ladder?: boolean } | undefined;
  FastingPack: { packId: string };
  // Phase games (0269).
  FastingGame: { fastId: string; slot: 'settling' | 'fatburn' | 'ketosis' | 'goal' };
  FastingBoard: undefined;
  // Breathless minutes (0315): today, the week, and turning it on.
  Breathless: undefined;
  // Admin's 3D check (1.3.0): a spinning cube through expo-gl.
  GLCheck: undefined;
  // Admin's camera check (1.3.0): frames through VisionCamera's frame processor.
  CameraCheck: undefined;
  // 0317: record a walk, run, hike or ride; count reps.
  Record: undefined;
  // 0321: every walk, run, hike and ride recorded in Hound.
  Recordings: undefined;
  // Together, more social (0433).
  FriendsList: undefined;
  SocialRecording: { sessionId: string; comment?: boolean };
  Chats: { newChat?: boolean } | undefined;
  Chat: { chatId: string };
  // 0404: training for a race: the plan, and picking the race (a club's
  // race group passes its club and distance).
  Train: undefined;
  // 0411: rivalries: a rivalry's page, starting one (from a club, or Admin),
  // and joining a team with its code (also signed out, from the sign-in
  // screen or a /r/ link).
  Rivalry: { rivalryId: string };
  // 0438: Ideas for Hound: the board (Suggest open, a topic or game picked,
  // or one idea shown, from a push).
  Ideas: { suggest?: boolean; topic?: 'game' | 'move' | 'fasting' | 'friends' | 'hound' | 'broken'; game?: string; ideaId?: string } | undefined;
  // 0439: pair streaks (a friend already picked, from their row).
  PairStreaks: { friendId?: string } | undefined;
  // 0440: your weekly league (from Today, Move rank or a push).
  League: { from?: 'today' | 'rank' | 'push' } | undefined;
  RivalryCreate: { clubId?: string } | undefined;
  TeamCode: { code?: string } | undefined;
  TrainSetup: { clubId?: string; clubName?: string; distance?: '5k' | '10k' | 'half' | 'marathon' | 'custom' } | undefined;
  // 0355: Move rank, from Today's Move rank tile.
  MoveRank: undefined;
  Reps: undefined;
  // Move points (0270): the hub, a guided routine, a strength log.
  // log: open Log an activity straight away (a widget's link, 1.3.0).
  Move: { log?: boolean; stretch?: boolean; still?: boolean } | undefined;
  // packId: part of a Move together pack (0275).
  MoveRoutine: { routineId: string; packId?: string };
  // Breathe (0469): the levels, and a session.
  Breathe: { track?: 'calm' | 'cardio'; place?: string } | undefined;
  BreatheSession: { track: 'calm' | 'cardio'; level: number; place?: string };
  // Be still (0472): a wind-down or sleep session.
  BeStillSession: { sessionId: string; sport?: 'run' | 'ride' | 'lift' | null; place?: string };
  // Movement snacks and Move together (0275).
  MoveSnack: { source?: 'nudge' | 'self' } | undefined;
  MoveTogether: { packId: string };
  MoveStrength: { templateId: string };
  // Golf (0200): playing your ball on a golf challenge.
  GolfPlay: { challengeId: string };
  // Hoops, taking your own shots (0206).
  HoopsShoot: { challengeId: string };
  // Baseball, taking your own at-bats (0207).
  BaseballBat: { challengeId: string };
  // Cricket, bat and bowl yourself (0234).
  CricketPlay: { challengeId: string };
  // Hound Roulette's wheel (0236).
  Roulette: { challengeId: string };
  // Paw Slots' machine (0242).
  Slots: { challengeId: string };
  // Long Shot's range (0247).
  LongShot: { challengeId: string };
  // Bullseye's field (0249).
  Bullseye: { challengeId: string };
  // Hound Chess's board (0238), or the puzzle of the day.
  Chess: { challengeId?: string; mode?: 'game' | 'puzzle' };
  // H-O-R-S-E, calling your own shots (0209).
  // replay: a shot to play as the court opens (the card's Watch).
  HorseShoot: { challengeId: string; replay?: HorseLiveShot };
  // The Home Run Derby, at the plate (0211).
  DerbyBat: { challengeId: string };
  // The Hound Shootout, at the penalty spot (0221).
  ShootoutKick: { challengeId: string };
  // Punt, Pass & Kick with Breakaway (0298).
  Football: { challengeId: string };
  // Kennel Lanes at the line (0313) and Ramp Roll at the lane (0314).
  Lanes: { challengeId: string };
  RampRoll: { challengeId: string };
  // Putt-Putt on the course, in 3D (0331).
  PuttPutt: { challengeId: string };
  // Breakaway's kickoff return (0334): 3D on 1.3.0, 2D before.
  Breakaway: { challengeId: string };
  // Cricket Nets (0375): an over a day, with its lesson.
  Nets: { challengeId: string };
  // The 3-Point Contest (0382): a round round the arc.
  ThreePt: { challengeId: string };
  Dunk: { challengeId: string };
  // Hound Craps' table (0417).
  Craps: { challengeId: string };
  // Hound Pinball's table, in 3D (0353).
  Pinball: { challengeId: string };
  // Hound Range's bay (0365).
  HoundRange: { challengeId: string };
  // A sponsor's report and its PDF (0370), from Admin.
  SponsorReport: { sponsorId: string };
  // Every sponsor prize you've won (0532), from the Hound tab.
  YourPrizes: undefined;
  // Every sponsor's money (0371), from Admin.
  SponsorFinance: undefined;
  // Hound Bout, in the ring (0225): throwing, or slipping what's incoming.
  // kind 'titlebout': the Title Bout (0227), in the same ring.
  BoutRing: { challengeId: string; mode?: 'throw' | 'slip'; kind?: 'bout' | 'titlebout' };
  StartClub: { clubId?: string } | undefined;
  // Your clubs, all of them (0407): the Clubs tab's "All N clubs".
  YourClubs: undefined;
  // Clubs for games (0386): start a game for the club (Run it again fills it in).
  ClubGameStart: { clubId: string; kind?: ChallengeKind; name?: string; days?: number };
  // Opened from the You tab (they used to be tabs or the top bar).
  Stats: undefined;
  // page: one of Settings' pages (src/settings/pages.ts); without it, the list.
  // fromList: pushed from the list, so Back says Settings.
  Settings: { page?: SettingsPage; fromList?: boolean } | undefined;
  Goals: undefined;
  HealthData: undefined;
  // The setup wizard (src/onboarding/SetupWizardScreen.tsx). resume: from
  // Today's "Finish setting up", only the steps still left.
  // invite (0484): an invite pasted or tapped before signing in, already
  // used: the fast lane, then its challenge or club (a friend: Today).
  Setup:
    | {
        resume?: boolean;
        rivalryId?: string;
        invite?: { kind: 'friend' | 'challenge' | 'club' | 'global'; id: string | null; name: string | null };
      }
    | undefined;
};
