import type { HorseLiveShot } from '../challenges/horseApi';
import { BackRow } from '../components/HomeButton';
import { StepsWordProvider } from '../challenges/stepsWord';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { offlineOr } from '../offline/cache';
import { OfflineStrip } from '../offline/OfflineStrip';
import { MoveChallengeNote } from '../move/MoveChallengeNote';
import { PINNED_ACTION_SPACE, PinnedActionBar, PinnedActionProvider, type PinnedAction } from '../components/PinnedAction';
import { ActivityIndicator, Alert, AppState, Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { Toast, type ToastMessage } from '../components/Toast';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ArrowLeftIcon,
  ArrowsClockwiseIcon,
  CaretRightIcon,
  CheckCircleIcon,
  FlagCheckeredIcon,
  GlobeHemisphereWestIcon,
  InfoIcon,
  PushPinIcon,
  RobotIcon,
  ShareNetworkIcon,
  TrashIcon,
  TrophyIcon,
  XIcon,
} from 'phosphor-react-native';
import { AddFriendChip, type AddFriendChipState } from '../components/AddFriendChip';
import { PersonActions } from '../components/PersonActions';
import { TrashTalkCard } from '../components/TrashTalkCard';
import type { Standing, TauntUnit } from '../social/trashTalk';
import { Avatar } from '../components/Avatar';
import { FriendPickList } from '../components/FriendPickList';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { LoadingView } from '../components/LoadingView';
import { ProgressBar } from '../components/ProgressBar';
import { Tag } from '../components/Tag';
import { TagChaseSection } from '../tag/TagChaseSection';
import { raceSceneFor } from '../components/RaceCourse';
import { HuntReplayCard, HuntStatusCard, type HuntRunner } from '../hunt/HuntTrack';
import { getChallengeHounds } from '../hunt/huntApi';
import { blackoutActive, PoolTrailCard, StepStoryPanel } from '../components/StepStoryPanel';
import { WorldCard } from '../world/WorldCard';
import { MilesCard } from '../components/MilesCard';
import { WalksMissingCard } from '../walks/WalksMissingCard';
import { ExtendedDistanceCard } from '../components/ExtendedDistanceCard';
import { DEFAULT_STEP_OPTIONS, getStepOptions, type StepOptions } from '../challenges/stepStoryApi';
import { houndFromCode } from '../tag/tagChaseApi';
import { TagStatusCard } from '../components/TagStatusCard';
import { TicTacGoBoard, TicTacGoCard } from '../components/TicTacGoCard';
import { TextField } from '../components/TextField';
import { ToggleRow } from '../components/Selectable';
import { SegmentedControl } from '../components/SegmentedControl';
import type { ChallengeTab } from '../navigation/types';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { CHALLENGE_TYPES } from '../data/sampleData';
import { CHALLENGE_KIND_ICON, DEFAULT_CHALLENGE_ICON } from '../data/challengeIcons';
import { endChallengeEarly, supabaseChallengesProvider } from '../challenges/supabaseChallenges';
import {
  buildBoard,
  headStartDaysLeft as computeHeadStartDaysLeft,
  headStartBaselineDayKey,
  headStartEndsAt,
  huntEffectiveMetric,
  inviteWindowClosed,
  isChallengeFinished,
  isHuntConcluded,
  journeyCourseFinished,
  reachedOwnGoal,
  withHuntCatches,
} from '../challenges/board';
import type { MapPerson } from '../journeys/JourneyMap';
import { ZoomableJourneyMap } from '../journeys/ZoomableJourneyMap';
import { courseById, formatMiles, nextStop, type CourseStop } from '../journeys/courses';
import { StopReachedModal } from '../journeys/StopReachedModal';
import { markChallengeStopShown, pendingChallengeStop } from '../journeys/stopCelebrations';
import { journeyStanding, type JourneyStanding } from '../journeys/journeyApi';
import { daysElapsedFraction } from '../challenges/botSimulation';

// The others on a Journey's map, in board order (you are the accent).
const JOURNEY_COLORS = ['#f4a7b9', '#7fd39b', '#8fc1ff', '#e0a94f', '#c9a7f4', '#f49b7a'];
import {
  syncChallengeProgressFromDevice,
  syncBingoProgressFromDevice,
  syncSeventyFiveFromDevice,
  syncChecklistFromDevice,
} from '../challenges/deviceSync';
import { challengeDayNumber, getChallengeDays, workoutCounts, type ChallengeDays } from '../challenges/challengeDays';
import {
  BINGO_CARD_TYPE_NAME,
  BINGO_CATEGORY_LABEL,
  BINGO_SQUARE_COUNT,
  categoriesForCardType,
  computeBingoCards,
  DEFAULT_BINGO_CARD_TYPE,
  type BingoCard,
  type BingoCategory,
  type BingoProgressRow,
} from '../challenges/bingo';
import { listBingoCards, listBingoProgress, recordBingoProgress, unlinkBingoProgress } from '../challenges/bingoApi';
import {
  houndStandings,
  isHoundCard,
  squareLabel,
  type BingoCardRow,
  type HoundCardState,
  type HoundSquare,
} from '../challenges/houndBingo';
import { HoundBingoCard } from '../components/HoundBingoCard';
import { getTicTacGoGame, settleTicTacGo, type TicTacGoGame } from '../challenges/tictacgoApi';
import { checkRallyShot, getRallyGame, rallyTeamOf, settleRally, type RallyGame } from '../challenges/rallyApi';
import { RallyCard, RallyCourt, RallyScore } from '../components/RallyCard';
import {
  addSoccerPlayer,
  advanceSoccer,
  getSoccerGame,
  listSoccerDays,
  listSoccerShots,
  soccerTeamOf,
  type SoccerDay,
  type SoccerGame,
  type SoccerShot,
  type SoccerTeam,
} from '../challenges/soccerApi';
import { SOCCER_POSITION_NAME, SOCCER_POSITIONS, type SoccerPosition } from '../challenges/soccer';
import { SoccerCard } from '../components/SoccerCard';
import {
  addCricketPlayer,
  advanceCricket,
  cricketTeamOf,
  getCricketGame,
  getCricketOnStrike,
  getCricketHand,
  type CricketHand,
  listCricketBalls,
  type CricketBall,
  type CricketGame,
  type CricketOnStrike,
  type CricketTeam,
} from '../challenges/cricketApi';
import { CricketCard, CricketGround, CricketScore, cricketResultLine } from '../components/CricketCard';
import { HoopsCard } from '../components/HoopsCard';
import { HorseBoard, HorseCard, horseCourt } from '../components/HorseCard';
import { advanceHoops, getHoops, type HoopsGame } from '../challenges/hoopsApi';
import { advanceHorse, getHorse, type HorseGame } from '../challenges/horseApi';
import { GolfCard } from '../components/GolfCard';
import { ExtremeGolfStrip } from '../components/ExtremeGolfStrip';
import { OpenBoard } from '../components/OpenBoard';
import { DerbyBoard } from '../components/DerbyBoard';
import { ShootoutBoard, shootoutPrizeRows } from '../components/ShootoutBoard';
import { BoutCard } from '../components/BoutCard';
import { getBoutLive, type BoutLive } from '../challenges/boutApi';
import { TitleBoutCard } from '../components/TitleBoutCard';
import { getTitleBout, titlePrizeRows, type TitleBout } from '../challenges/titleBoutApi';
import { getShootoutLive, type ShootoutLive, type ShootoutPrizes } from '../challenges/shootoutApi';
import { getFootballState, type FootballPrizes, type FootballState } from '../challenges/footballApi';
import { FootballCard, footballPrizeRows } from '../components/FootballCard';
import { getLanesState, type LanesPrizes, type LanesState } from '../challenges/lanesApi';
import { LanesCard, lanesPrizeRows } from '../components/LanesCard';
import { getRampState, type RampPrizes, type RampState } from '../challenges/rampApi';
import { RampCard, rampPrizeRows } from '../components/RampCard';
import { getPuttState, puttHasPrizes, type PuttPrizes, type PuttState } from '../challenges/puttApi';
import { PuttCard, puttPrizeRows } from '../components/PuttCard';
import { getPinballState, pinballHasPrizes, type PinballPrizes, type PinballState } from '../challenges/pinballApi';
import { PinballCard, pinballPrizeRows } from '../components/PinballCard';
import { RangeCard, rangePrizeRows } from '../components/RangeCard';
import { getRangeState, type RangePrizes, type RangeState } from '../range/rangeApi';
import { getBkState, type BkPrizes, type BkState } from '../challenges/breakawayApi';
import { BreakawayCard, bkPrizeRows } from '../components/BreakawayCard';
import { getNetsState, type NetsPrizes, type NetsState } from '../challenges/netsApi';
import { NetsCard, netsPrizeRows } from '../components/NetsCard';
import { getThreePtState, type ThreePtPrizes, type ThreePtState } from '../challenges/threeptApi';
import { ThreePtCard, threePtPrizeRows } from '../components/ThreePtCard';
import { getDunkState, type DunkPrizes, type DunkState } from '../challenges/dunkApi';
import { DunkCard, dunkPrizeRows } from '../components/DunkCard';
import { getCrapsState, type CrapsPrizes, type CrapsState } from '../challenges/crapsApi';
import { CrapsCard, crapsPrizeRows } from '../components/CrapsCard';
import { ClubGameStrip } from '../clubs/ClubGameStrip';
import type { ChallengeKind } from '../challenges/types';
import { getDerbyLive, type DerbyLive, type DerbyBoard as DerbyBoardData } from '../challenges/derbyApi';
import { getGolfGame, type GolfGame } from '../challenges/golfApi';
import { toParText, golfCourseName } from '../challenges/golf';
import { useFocusEffect } from '@react-navigation/native';
import { onAppSynced } from '../challenges/appSync';
import { boardTag, getChallengeStepFreshness, noteStepFresh, type BoardFreshness } from '../health/stepFreshness';
import { BaseballCard, BaseballField, BaseballLineScore } from '../components/BaseballCard';
import { awayTeam as baseballAwayTeam } from '../challenges/baseballApi';
import { SoccerPitch, SoccerScore } from '../components/SoccerCard';
import { HoopsCourt } from '../components/HoopsCourt';
import {
  addBaseballPlayer,
  advanceBaseball,
  baseballTeamOf,
  getBaseballGame,
  getBaseballLive,
  type BaseballLive,
  getMyBaseballPicks,
  listBaseballInnings,
  listBaseballPlays,
  NO_PICKS,
  setBaseballPick,
  type BaseballGame,
  type BaseballInning,
  type BaseballPickField,
  type BaseballPicks,
  type BaseballPlay,
  type BaseballTeam,
} from '../challenges/baseballApi';
import { botToParticipant } from '../challenges/botSimulation';
import { settleChallengeScore } from '../challenges/scoreApi';
import { getChallengeSponsor, isGlobalChallenge, type ChallengeSponsor } from '../challenges/globalChallenges';
import { SponsorBanner } from '../components/SponsorLine';
import { AroundYou } from '../components/picture/PictureFirst';
import { ChallengePotCard } from '../components/ChallengePotCard';
import { SponsorPrizesCard } from '../components/SponsorPrizesCard';
import { useCurrencyName } from '../organizations/useCurrencyName';
import type { WorkoutSample } from '../health/types';
import { boardSortFor, distanceKindLabel, stepsWord, usesDeviceSteps, usesDistanceRanking, usesWorkoutDistance } from '../challenges/scoring';
import { formatStartsLabel, hasStarted, huntKindName, huntRoleLabel, HUNT_ROLE_TAG_VARIANT } from '../challenges/present';
import { flagOf, getCountryBoard } from '../regional/countries';
import type { Challenge, ChallengeBot, Participant, LeaderboardEntry, TagRound } from '../challenges/types';
import {
  checkTagCatch,
  computeTagStats,
  getTagRound,
  listTagEvents,
  listTagMembers,
  selectTagTarget,
  tagRoundGain,
  settleTagTimeout,
  formatTagTime,
  tagRoundMinutes,
  type TagEvent,
  type TagMember,
} from '../challenges/tagApi';
import { computeStreakStatus, streakConcluded, type StreakStatus } from '../challenges/streak';
import { listDailyProgress, listParticipantJoinDates } from '../challenges/streakApi';
import { computeSeventyFiveStatus, isSeventyFiveDayComplete, type SeventyFiveCheckin, type SeventyFiveStatus } from '../challenges/seventyFive';
import {
  autoHint,
  CHECKLIST_LABEL_MAX,
  computeChecklistStatus,
  doneItemIds,
  itemsForUser,
  type ChecklistCheckin,
  type ChecklistItem,
  type ChecklistStatus,
} from '../challenges/checklist';
import {
  listChecklistCheckins,
  listChecklistItems,
  listChecklistJoinDates,
  setChecklistTick,
  setPersonalLine,
} from '../challenges/checklistApi';
import { advanceHoundopoly, decideHoundopoly, getHoundopolyGame } from '../challenges/houndopolyApi';
import { netWorth as houndopolyNetWorth, type HoundopolyGame } from '../challenges/houndopoly';
import { HoundopolySection } from '../components/HoundopolySection';
import { DoorsCard } from '../components/DoorsCard';
import { RouletteCard } from '../components/RouletteCard';
import { SlotsCard } from '../components/SlotsCard';
import { LongShotCard } from '../components/LongShotCard';
import { BullseyeCard } from '../components/BullseyeCard';
import { getBullseye, type BullseyeGame } from '../challenges/bullseyeApi';
import { getLongShot, type LongShotGame } from '../challenges/longshotApi';
import { getSlots, type SlotsGame } from '../challenges/slotsApi';
import { ChessCard } from '../components/ChessCard';
import { ChessBoardPicture } from './ChessScreen';
import { getChess, type ChessGame } from '../challenges/chessApi';
import { getRoulette, type RouletteGame } from '../challenges/rouletteApi';
import { claimDoorSteps, getDoors, openDoor, todaysDoor, type DoorsGame } from '../challenges/doorsApi';
import { getKennel } from '../kennel/kennelApi';
import { PackWarsCard } from '../components/PackWarsCard';
import { claimPackSteps, getPackWars, packDayNo, votePackMarch, type PackWarsGame } from '../challenges/packWarsApi';
import {
  listSeventyFiveCheckins,
  listSeventyFiveJoinDates,
  setSelfReportCheckin,
  type SelfReportItem,
} from '../challenges/seventyFiveApi';
import { supabaseFriendsProvider } from '../friends/supabaseFriends';
import type { Friend } from '../friends/types';
import { buildRematchDraft, type RematchDraft } from '../challenges/rematch';
import { ordinal, resultLine, type ResultOutcome } from '../challenges/shareResult';
import { ShareSheet } from '../share/ShareSheet';
import type { ChallengeShare as BoardShare, SharePodiumSpot } from '../share/ShareCard';
import { CommunityCard } from '../components/CommunityCard';
import { getCommunityInfo, type CommunityInfo } from '../challenges/communityApi';
import { friendEligible } from '../friends/eligibility';
import { useAuth } from '../auth/AuthContext';
import { ShareWithClubs } from '../clubs/ShareWithClubs';
import {
  applyToggle,
  myRecentNudges,
  nudgeAgainLabel,
  reactionsForDay,
  sendNudge,
  summarize,
  toggleReaction,
  type Reaction,
  type ReactionEmoji,
} from '../social/social';
import { useHealthProvider } from '../health/HealthContext';
import { useLabels } from '../labels/LabelsContext';
import { getMyMove } from '../move/moveApi';
import { noteYardGlobal } from '../yard3d/yardGlobals';
import { fmtDist, unitLong, unitShort } from '../units/distance';

// The generic detail view for a real, Supabase-backed challenge of any
// kind — there's no per-kind template yet (the old Hunt demo was one specific
// hardcoded storyline, not reusable), so this renders the same for every
// kind: who's in it, who's logged what, and a way to log your own
// progress. A 'steps' challenge, a 'hunt' scored on device steps or
// workout distance, and a 'distance' pool (once its group target has a
// unit — see usesDeviceSteps/usesWorkoutDistance in scoring.ts) are the
// exceptions — they have a real, unambiguous device number to draw from,
// so they auto-sync from HealthKit/Health Connect instead of showing the
// manual form. Fetches by id itself rather than taking pre-loaded data as
// props, so it works from any entry point.
export function ChallengeDetailScreen({
  challengeId,
  onBack,
  onGoHome,
  onRematch,
  initialTab,
  onPlayGolf,
  onShootHoops,
  onBatBaseball,
  onPlayCricket,
  onSpinRoulette,
  onPlaySlots,
  onPlayLongShot,
  onPlayBullseye,
  onOpenPrizes,
  onOpenClub,
  onRunClubGame,
  onPlayChess,
  onShootHorse,
  onBatDerby,
  onKickShootout,
  onPlayFootball,
  onPlayLanes,
  onPlayRamp,
  onPlayPutt,
  onPlayPinball,
  onPlayRange,
  onPlayBreakaway,
  onPlayNets,
  onPlayThreePt,
  onPlayDunk,
  onPlayCraps,
  onBoutRing,
}: {
  challengeId: string;
  // Golf: opens the play screen for this challenge.
  onPlayGolf?: () => void;
  // Hoops (hands-on): opens the shooting screen.
  onShootHoops?: () => void;
  // Baseball (hands-on): opens the batting screen.
  onBatBaseball?: () => void;
  // Cricket (hands-on, 0234): opens the batting / bowling screen.
  onPlayCricket?: () => void;
  // Hound Roulette (0236): opens the wheel.
  onSpinRoulette?: () => void;
  // Paw Slots (0242): opens the machine.
  onPlaySlots?: () => void;
  // Long Shot (0247): opens the range.
  onPlayLongShot?: () => void;
  // Bullseye (0249): opens the field.
  onPlayBullseye?: () => void;
  // Paw Slots over: the Kennel's Prize Counter (0243).
  onOpenPrizes?: () => void;
  // Clubs for games (0386): a club game's club, and Run it again.
  onOpenClub?: (clubId: string) => void;
  onRunClubGame?: (clubId: string, kind: ChallengeKind, name: string, days: number) => void;
  // Hound Chess (0238): the board, or the puzzle of the day.
  onPlayChess?: (mode: 'game' | 'puzzle') => void;
  // H-O-R-S-E (hands-on, 0209): opens the shooting screen.
  // replay: a shot from the card to watch as the court opens.
  onShootHorse?: (replay?: HorseLiveShot) => void;
  // The Home Run Derby (0211): opens the batting screen.
  onBatDerby?: () => void;
  // The Hound Shootout (0221): opens the penalty spot.
  onKickShootout?: () => void;
  // Punt, Pass & Kick (0298): opens the field.
  onPlayFootball?: () => void;
  // Kennel Lanes (0313) and Ramp Roll (0314): to the lane.
  onPlayLanes?: () => void;
  onPlayRamp?: () => void;
  // Putt-Putt (0331): to the course (3D, 1.3.0).
  onPlayPutt?: () => void;
  // Hound Pinball (0353): the table in 3D.
  onPlayPinball?: () => void;
  // Hound Range (0365): to your bay.
  onPlayRange?: () => void;
  // Breakaway (0334): to the kickoff return (3D on 1.3.0, 2D before).
  onPlayBreakaway?: () => void;
  // Cricket Nets (0375): to the nets.
  onPlayNets?: () => void;
  onPlayThreePt?: () => void;
  onPlayDunk?: () => void;
  onPlayCraps?: () => void;
  // Hound Bout (0225): opens the ring, on Throw or on Incoming.
  // The Title Bout (0227) opens the same ring with kind 'titlebout'.
  onBoutRing?: (mode: 'throw' | 'slip', kind?: 'bout' | 'titlebout') => void;
  // Which tab to open on; a trash-talk notification opens Talk.
  initialTab?: ChallengeTab;
  onBack: () => void;
  onGoHome: () => void;
  // Opens Create prefilled from this (finished) challenge.
  onRematch: (draft: RematchDraft) => void;
}) {
  const { user } = useAuth();
  const currencyName = useCurrencyName();
  const health = useHealthProvider();
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { labelsForOrg } = useLabels();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  // The finished challenge's Share result sheet is open.
  const [sharingResult, setSharingResult] = useState(false);
  // Picture first: the Move points note opens from its chip in the header.
  const [moveNoteOpen, setMoveNoteOpen] = useState(false);
  const [boardShare, setBoardShare] = useState<BoardShare | null>(null);
  // A community challenge (K-04, 0152): its code and state. Null for any
  // other challenge.
  const [community, setCommunity] = useState<CommunityInfo | null>(null);
  const [sharingInvite, setSharingInvite] = useState(false);
  useEffect(() => {
    getCommunityInfo(challengeId)
      .then(setCommunity)
      .catch(() => setCommunity(null));
  }, [challengeId]);
  // Which calendar days count on this phone (challengeDays.ts) — for
  // Bingo's workout picker and the 75 Day checklist.
  const [challengeDays, setChallengeDays] = useState<ChallengeDays | null>(null);
  // This challenge's own words, not the viewer's — see LabelsContext's
  // own comment on why those can differ (a platform admin viewing
  // someone else's org's challenge, or a global challenge for someone
  // who happens to be in an org).
  const labels = labelsForOrg(challenge?.organizationId);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  // 0351: your country's tab on the board (from 5 players there).
  const [countryBoard, setCountryBoard] = useState<{ code: string; name: string; members: Set<string> } | null>(null);
  const [boardScope, setBoardScope] = useState<'all' | 'country'>('all');
  useEffect(() => {
    getCountryBoard(challengeId)
      .then(setCountryBoard)
      .catch(() => {});
  }, [challengeId]);
  // Journey only: your place, and how many are ahead and behind
  // (journey_standing) — the one read that scales to a global one.
  const [standing, setStanding] = useState<JourneyStanding | null>(null);
  const [journeyMapWidth, setJourneyMapWidth] = useState(0);
  const [bots, setBots] = useState<ChallengeBot[]>([]);
  // Everyone's total as of the day the Hunted's head start ended — only
  // ever populated for a hunt with one (see load()); stays [] otherwise,
  // which buildBoard already treats as "nothing to credit."
  const [headStartLeaderboard, setHeadStartLeaderboard] = useState<LeaderboardEntry[]>([]);
  // Everyone's total as of the end of yesterday — only fetched for the
  // ranked kinds (Step Race, Chase) once they've been running since
  // before today; drives the leaderboard's ▲/▼ movement. null otherwise.
  const [yesterdayLeaderboard, setYesterdayLeaderboard] = useState<LeaderboardEntry[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Only exists to make formatEndsLabel's countdown actually tick once a
  // challenge is in its last 24 hours — every 30s is plenty of
  // resolution for a minutes-level countdown, and doesn't need to be
  // running at all the rest of the time this screen is open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const [stepsInput, setStepsInput] = useState('');
  const [distanceInput, setDistanceInput] = useState('');
  const [logging, setLogging] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [logSuccess, setLogSuccess] = useState(false);

  // Game of Tag's own live state — both stay empty for any other kind.
  // tagRound is null until load() resolves for a 'tag' challenge, or if
  // this isn't one at all.
  const [tagRound, setTagRound] = useState<TagRound | null>(null);
  // The page, so a game card can bring part of itself into view (a
  // replay starting from a day further down).
  const pageRef = useRef<ScrollView>(null);
  const showOnPage = useCallback((view: View | null) => {
    const page = pageRef.current as any;
    const inner = page?.getInnerViewRef?.() ?? page?.getInnerViewNode?.();
    if (!view || !page || !inner) return;
    (view as any).measureLayout(
      inner,
      (_x: number, y: number) => page.scrollTo({ y: Math.max(0, y - 12), animated: true }),
      () => {},
    );
  }, []);
  const [tagMembers, setTagMembers] = useState<TagMember[]>([]);
  const [tagEvents, setTagEvents] = useState<TagEvent[]>([]);
  const [selectingTargetId, setSelectingTargetId] = useState<string | null>(null);
  const [tagActionError, setTagActionError] = useState<string | null>(null);

  // A first-time explainer for Game of Tag's own rules — shown once,
  // ever, the first time anyone opens any 'tag' challenge (not once
  // per challenge — the mechanic doesn't change between them). Starts
  // false so it never flashes on for a returning player while the
  // AsyncStorage check below is still in flight.
  const TAG_EXPLAINER_SEEN_KEY = 'tagExplainerSeen';
  // Chase (0182): each player's hound, to draw them on the scene.
  const [raceHounds, setRaceHounds] = useState<Map<string, string | null>>(new Map());
  // Walk Around the World (0402): a miles pool that's a world tour shows the
  // map and globe; any other pool (or before 0402) the trail.
  const [noWorld, setNoWorld] = useState<string | null>(null);
  // Extended distance (0423): its card answered for this challenge.
  const [extendedOn, setExtendedOn] = useState<string | null>(null);
  // Held while a finger is on the world's globe, so the page doesn't scroll.
  const [scrollLocked, setScrollLocked] = useState(false);
  // 0233: Most steps and the Distance pool draw everyone's hound too, and
  // Most steps reads its creator's options (rival, bounties, Blackout).
  const [stepOptions, setStepOptions] = useState<StepOptions | null>(null);
  useEffect(() => {
    if (challenge?.kind !== 'hunt' && challenge?.kind !== 'steps' && challenge?.kind !== 'distance') return;
    let cancelled = false;
    getChallengeHounds(challenge.id).then((m) => {
      if (!cancelled) setRaceHounds(m);
    });
    if (challenge.kind === 'steps')
      getStepOptions(challenge.id)
        .then((o) => !cancelled && setStepOptions(o))
        .catch(() => !cancelled && setStepOptions(DEFAULT_STEP_OPTIONS));
    return () => {
      cancelled = true;
    };
  }, [challenge?.kind, challenge?.id]);
  const [showTagExplainer, setShowTagExplainer] = useState(false);

  useEffect(() => {
    if (challenge?.kind !== 'tag') return;
    let cancelled = false;
    AsyncStorage.getItem(TAG_EXPLAINER_SEEN_KEY)
      .then((seen) => {
        if (!cancelled && seen !== 'true') setShowTagExplainer(true);
      })
      .catch(() => {
        // Best-effort — if this can't be read, just don't show the
        // explainer rather than risk showing it every single time.
      });
    return () => {
      cancelled = true;
    };
  }, [challenge?.kind]);

  const dismissTagExplainer = () => {
    setShowTagExplainer(false);
    AsyncStorage.setItem(TAG_EXPLAINER_SEEN_KEY, 'true').catch(() => {
      // Best-effort — worst case it shows again next time.
    });
  };

  // Same one-time explainer pattern as Tag's, for Chase (challenge.kind
  // === 'hunt' — 'hunt' is the internal identifier; see huntKindName).
  // A separate key from Tag's since they're unrelated mechanics a player
  // may not have encountered both of yet.
  const CHASE_EXPLAINER_SEEN_KEY = 'chaseExplainerSeen';
  const [showChaseExplainer, setShowChaseExplainer] = useState(false);

  useEffect(() => {
    if (challenge?.kind !== 'hunt') return;
    let cancelled = false;
    AsyncStorage.getItem(CHASE_EXPLAINER_SEEN_KEY)
      .then((seen) => {
        if (!cancelled && seen !== 'true') setShowChaseExplainer(true);
      })
      .catch(() => {
        // Best-effort — if this can't be read, just don't show the
        // explainer rather than risk showing it every single time.
      });
    return () => {
      cancelled = true;
    };
  }, [challenge?.kind]);

  const dismissChaseExplainer = () => {
    setShowChaseExplainer(false);
    AsyncStorage.setItem(CHASE_EXPLAINER_SEEN_KEY, 'true').catch(() => {
      // Best-effort — worst case it shows again next time.
    });
  };

  // Board (where everyone stands), Talk (trash talk) and Details (rules,
  // dates, pinning, inviting, deleting). Testers found one long scroll
  // mixing all of it hard to read.
  const [tab, setTab] = useState<ChallengeTab>(initialTab ?? 'board');
  // The game card's action when it's ready, pinned to the bottom.
  const [pinnedAction, setPinnedAction] = useState<PinnedAction>(null);
  // A notification tap can re-open this screen with a different tab while
  // it's already showing.
  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab, challengeId]);

  // Daily Streak's own elimination state — empty for any other kind.
  // Keyed by userId; see computeStreakStatus (src/challenges/streak.ts)
  // for how this is derived fresh on every load rather than stored.
  const [streakStatuses, setStreakStatuses] = useState<Map<string, StreakStatus>>(new Map());

  // Variety Bingo's own progress rows — empty for any other kind. Folded
  // into per-participant BingoCards below (see computeBingoCards), same
  // "fetch flat rows, compute fresh on every load" shape as Daily Streak.
  const [bingoRows, setBingoRows] = useState<BingoProgressRow[]>([]);
  // A hound Bingo's dealt cards (0117_hound_bingo.sql), everyone's.
  const [bingoCardRows, setBingoCardRows] = useState<BingoCardRow[]>([]);

  // 75 Day Challenge's own checklist rows and derived streak state —
  // empty/blank for any other kind. Same "fetch flat rows, compute fresh
  // on every load" shape as Daily Streak's streakStatuses above, just
  // with a reset-not-eliminate streak instead (see
  // computeSeventyFiveStatus's own comment).
  const [seventyFiveCheckins, setSeventyFiveCheckins] = useState<SeventyFiveCheckin[]>([]);
  const [seventyFiveStatuses, setSeventyFiveStatuses] = useState<Map<string, SeventyFiveStatus>>(new Map());
  const [seventyFiveSaving, setSeventyFiveSaving] = useState<SelfReportItem | null>(null);

  // An Accountability challenge's list, ticks and derived streaks —
  // empty for any other kind. Same shape as 75 Day above.
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>([]);
  const [checklistCheckins, setChecklistCheckins] = useState<ChecklistCheckin[]>([]);
  const [checklistStatuses, setChecklistStatuses] = useState<Map<string, ChecklistStatus>>(new Map());
  const [checklistSaving, setChecklistSaving] = useState<string | null>(null);
  // Hound'opoly (0136): the board, players, deeds and the overnight feed,
  // plus today's steps for "your move tonight".
  const [houndopoly, setHoundopoly] = useState<HoundopolyGame | null>(null);
  const [houndopolySteps, setHoundopolySteps] = useState<number | null>(null);
  // Hound'opoly, Doors and Pack Wars read the phone's steps; a challenge
  // that counts Move points adds today's (0291), as the server does.
  const countsMove = challenge?.counts === 'move';
  const withMove = useCallback(
    async (steps: number | null): Promise<number | null> =>
      steps == null || !countsMove ? steps : steps + ((await getMyMove().catch(() => null))?.pts ?? 0),
    [countsMove],
  );
  const [houndopolyDeciding, setHoundopolyDeciding] = useState(false);
  // Daily Doors (0172): the calendar, and the hound's name for its tasks.
  const [doors, setDoors] = useState<DoorsGame | null>(null);
  // Hound Roulette (0236): the standings, Raids and Duels.
  const [roulette, setRoulette] = useState<RouletteGame | null>(null);
  // Paw Slots (0242): the pool, the standings, the packs.
  const [slots, setSlots] = useState<SlotsGame | null>(null);
  // Long Shot (0247): the day's range, the standings, the prizes.
  const [longshot, setLongshot] = useState<LongShotGame | null>(null);
  // Bullseye (0249): the day's field, the standings, the prizes.
  const [bullseye, setBullseye] = useState<BullseyeGame | null>(null);
  // Hound Chess (0238): the board and whose move.
  const [chessGame, setChessGame] = useState<ChessGame | null>(null);
  const [houndName, setHoundName] = useState('your hound');
  // Pack Wars (0174): the map, and a vote on its way.
  const [packWars, setPackWars] = useState<PackWarsGame | null>(null);
  const [packVoting, setPackVoting] = useState(false);
  // Your own line, as being typed; null while not editing.
  const [personalDraft, setPersonalDraft] = useState<string | null>(null);
  const [savingPersonal, setSavingPersonal] = useState(false);

  // Tic-Tac-Go's board — null for any other kind, or a game whose board
  // was never set up.
  const [tttGame, setTttGame] = useState<TicTacGoGame | null>(null);
  const [rallyGame, setRallyGame] = useState<RallyGame | null>(null);
  const [soccerGame, setSoccerGame] = useState<SoccerGame | null>(null);
  const [soccerDays, setSoccerDays] = useState<SoccerDay[]>([]);
  const [soccerShots, setSoccerShots] = useState<SoccerShot[]>([]);
  const [soccerSteps, setSoccerSteps] = useState<number | null>(null);
  const [cricketGame, setCricketGame] = useState<CricketGame | null>(null);
  const [cricketBalls, setCricketBalls] = useState<CricketBall[]>([]);
  const [cricketOnStrike, setCricketOnStrike] = useState<CricketOnStrike | null>(null);
  // Baseball (0167): the game, the line score, every play, and your picks today.
  // Hoops and H-O-R-S-E (0195, 0196): one view each.
  const [hoopsGame, setHoopsGame] = useState<HoopsGame | null>(null);
  const [horseGame, setHorseGame] = useState<HorseGame | null>(null);
  // Golf (0200): the course, the field and my banks.
  const [golfGame, setGolfGame] = useState<GolfGame | null>(null);
  // The Home Run Derby (0211): your day at the plate.
  const [derbyLive, setDerbyLive] = useState<DerbyLive | null>(null);
  const [derbyPrizes, setDerbyPrizes] = useState<DerbyBoardData['prizes'] | null>(null);
  const [shootoutLive, setShootoutLive] = useState<ShootoutLive | null>(null);
  // Punt, Pass & Kick (0298): your day, and its prizes for the prizes card.
  const [footballState, setFootballState] = useState<FootballState | null>(null);
  const [footballPrizes, setFootballPrizes] = useState<FootballPrizes | null>(null);
  // Kennel Lanes (0313) and Ramp Roll (0314): your day, and the prizes.
  const [lanesState, setLanesState] = useState<LanesState | null>(null);
  const [lanesPrizes, setLanesPrizes] = useState<LanesPrizes | null>(null);
  const [rampState, setRampState] = useState<RampState | null>(null);
  const [rampPrizes, setRampPrizes] = useState<RampPrizes | null>(null);
  // Putt-Putt (0331): your card, and the prizes.
  const [puttState, setPuttState] = useState<PuttState | null>(null);
  const [puttPrizes, setPuttPrizes] = useState<PuttPrizes | null>(null);
  const [pinballState, setPinballState] = useState<PinballState | null>(null);
  const [rangeState, setRangeState] = useState<RangeState | null>(null);
  const [rangePrizes, setRangePrizes] = useState<RangePrizes | null>(null);
  const [pinballPrizes, setPinballPrizes] = useState<{ p: PinballPrizes; jackpot: number } | null>(null);
  const onPinballPrizes = useCallback((p: PinballPrizes, jackpot: number) => setPinballPrizes({ p, jackpot }), []);
  // Breakaway (0334): your runs and kit, and the prizes.
  const [bkState, setBkState] = useState<BkState | null>(null);
  const [bkPrizes, setBkPrizes] = useState<BkPrizes | null>(null);
  const [netsState, setNetsState] = useState<NetsState | null>(null);
  const [netsPrizes, setNetsPrizes] = useState<NetsPrizes | null>(null);
  const [threePtState, setThreePtState] = useState<ThreePtState | null>(null);
  const [threePtPrizes, setThreePtPrizes] = useState<ThreePtPrizes | null>(null);
  const [dunkState, setDunkState] = useState<DunkState | null>(null);
  const [dunkPrizes, setDunkPrizes] = useState<DunkPrizes | null>(null);
  const [crapsState, setCrapsState] = useState<CrapsState | null>(null);
  const [crapsPrizes, setCrapsPrizes] = useState<CrapsPrizes | null>(null);
  const [boutLive, setBoutLive] = useState<BoutLive | null>(null);
  const [titleBout, setTitleBout] = useState<TitleBout | null>(null);
  const [shootoutPrizes, setShootoutPrizes] = useState<ShootoutPrizes | null>(null);
  const [baseballLive, setBaseballLive] = useState<BaseballLive | null>(null);
  // Cricket (0234): today's balls by hand, for a hands-on match.
  const [cricketHand, setCricketHand] = useState<CricketHand | null>(null);
  const [baseball, setBaseball] = useState<{ game: BaseballGame | null; innings: BaseballInning[]; plays: BaseballPlay[]; picks: BaseballPicks }>({
    game: null,
    innings: [],
    plays: [],
    picks: NO_PICKS,
  });

  // A stop's postcard on a course challenge: the group (or you, on a
  // Journey challenge) just reached it, or a look at one by tapping its
  // dot. `along` is the miles that count against it.
  const [stopCard, setStopCard] = useState<{ stop: CourseStop; along: number; reached: boolean; celebrate: boolean; group: boolean } | null>(
    null,
  );

  // Which square (if any) is currently showing its "pick a workout to
  // link" panel — see the effect below and the "Your bingo card" render.
  // Null means the panel is closed.
  const [linkingCategory, setLinkingCategory] = useState<BingoCategory | null>(null);
  const [todaysWorkouts, setTodaysWorkouts] = useState<WorkoutSample[]>([]);
  const [loadingTodaysWorkouts, setLoadingTodaysWorkouts] = useState(false);
  const [linkingWorkoutId, setLinkingWorkoutId] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Fetched fresh every time a square is tapped, rather than kept around —
  // "today" only ever needs to be right at the moment someone opens the
  // picker, and a stale list from minutes ago risks missing a workout
  // they just finished logging.
  useEffect(() => {
    if (!linkingCategory || !challenge) return;
    let cancelled = false;
    setLoadingTodaysWorkouts(true);
    setLinkError(null);
    const todayKey = dateKey(new Date());
    // A hound card takes a workout from any day of the challenge.
    const anyDay = isHoundCard(challenge);
    Promise.all([getChallengeDays(challenge), health.getRecentWorkouts(anyDay ? 200 : 50)])
      .then(([days, workouts]) => {
        if (cancelled) return;
        setTodaysWorkouts(
          workouts.filter((w) => (anyDay || dateKey(w.when) === todayKey) && workoutCounts(days, w.when)),
        );
      })
      .catch(() => {
        if (!cancelled) setTodaysWorkouts([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTodaysWorkouts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [linkingCategory, challenge, health]);

  // Links one of today's real workouts to a square — a 'manual' fill, so
  // it overwrites whatever was there before (an earlier manual pick, or
  // an auto-classified guess) rather than being refused as a duplicate.
  // See recordBingoProgress's own comment for why 'manual' behaves this
  // way and 'auto' doesn't.
  const linkWorkout = async (category: BingoCategory, workout: WorkoutSample) => {
    if (!challenge) return;
    setLinkingWorkoutId(workout.id);
    setLinkError(null);
    try {
      await recordBingoProgress(challenge.id, category, 'manual', {
        id: workout.id,
        name: workout.name,
        when: workout.when,
        day: dateKey(workout.when),
      });
      setLinkingCategory(null);
      await load();
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : 'Could not link that workout — try again.');
    } finally {
      setLinkingWorkoutId(null);
    }
  };

  const [removingLink, setRemovingLink] = useState(false);

  // Undoes an accidental manual link — only ever offered for a 'manual'
  // row (see the render below); the RLS policy backing this refuses an
  // 'auto' one anyway (unlinkBingoProgress's own comment).
  const removeLink = async (category: BingoCategory) => {
    if (!challenge) return;
    setRemovingLink(true);
    setLinkError(null);
    try {
      await unlinkBingoProgress(challenge.id, category);
      setLinkingCategory(null);
      await load();
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : 'Could not remove that link — try again.');
    } finally {
      setRemovingLink(false);
    }
  };

  const [friends, setFriends] = useState<Friend[]>([]);
  // Which leaderboard row's add-friend chip is mid-request, if any.
  const [friendRequestBusyId, setFriendRequestBusyId] = useState<string | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  // Every friend with a pending invite to this challenge — hydrated from
  // listSentChallengeInvites() on every load() (see below), not just
  // flipped locally after tapping "Invite" in this session, so a friend
  // invited at creation time reads "Remind" from the very first render.
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());
  // A Global Hound Challenge (0075_global_challenges.sql) takes no
  // invites — anyone can join it from Today instead.
  const [isGlobal, setIsGlobal] = useState(false);
  // Its sponsor (0111_sponsored_challenges.sql), shown under the name.
  const [sponsor, setSponsor] = useState<ChallengeSponsor | null>(null);
  useEffect(() => {
    isGlobalChallenge(challengeId).then((global) => {
      setIsGlobal(global);
      if (global) getChallengeSponsor(challengeId).then(setSponsor).catch(() => {});
      // Seen now: the yard's "You're in!" goes (0448).
      if (global) noteYardGlobal(challengeId, 'open');
    });
  }, [challengeId]);

  // Where the viewer stands with someone on this challenge's board — null
  // means no chip at all: it's the viewer, a bot, or already a friend.
  const friendChipStateFor = (userId: string, isBot?: boolean): AddFriendChipState | null => {
    if (isBot || !user?.id || userId === user.id) return null;
    const f = friends.find((x) => x.userId === userId);
    if (!f) return 'add';
    if (f.status === 'accepted') return null;
    return f.requestedByMe ? 'requested' : 'accept';
  };

  // Just re-reads the friend list afterwards, not the whole challenge —
  // nothing else on this screen changes when a friendship does.
  const addFriendFromBoard = async (userId: string) => {
    setFriendRequestBusyId(userId);
    try {
      await supabaseFriendsProvider.sendFriendRequest(userId);
    } catch (e) {
      Alert.alert('Could not add friend', e instanceof Error ? e.message : 'Try again in a moment.');
    } finally {
      try {
        setFriends(await supabaseFriendsProvider.listFriends());
      } catch {
        // Keep the old list — the chip just stays as it was.
      }
      setFriendRequestBusyId(null);
    }
  };

  const renderFriendChip = (userId: string, isBot?: boolean) => {
    const state = friendChipStateFor(userId, isBot);
    if (!state) return null;
    return (
      <AddFriendChip
        state={state}
        busy={friendRequestBusyId === userId}
        onPress={() => addFriendFromBoard(userId)}
      />
    );
  };

  // Nudges and reactions (0082_nudges_reactions.sql): tap someone on the
  // board to react to their progress today, or nudge them. Loaded on its
  // own — a failure here never affects the rest of the screen.
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [recentNudges, setRecentNudges] = useState<Map<string, string>>(new Map());
  const [expandedPersonId, setExpandedPersonId] = useState<string | null>(null);
  const [nudgingId, setNudgingId] = useState<string | null>(null);
  const [nudgeNotes, setNudgeNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    reactionsForDay(challengeId).then(setReactions).catch(() => {});
    myRecentNudges().then(setRecentNudges).catch(() => {});
  }, [challengeId]);

  const canInteractWith = (userId: string, isBot?: boolean) => !isBot && !!user?.id && userId !== user.id;
  const togglePerson = (userId: string) => setExpandedPersonId((cur) => (cur === userId ? null : userId));

  const react = async (userId: string, emoji: ReactionEmoji) => {
    if (!user?.id) return;
    const me = { id: user.id, name: user.name };
    const wasOn = reactions.some((r) => r.fromUserId === user.id && r.toUserId === userId && r.emoji === emoji);
    setReactions((cur) => applyToggle(cur, me, userId, emoji, !wasOn));
    try {
      const on = await toggleReaction(challengeId, userId, emoji);
      if (on === wasOn) setReactions((cur) => applyToggle(cur, me, userId, emoji, on));
    } catch (e) {
      setReactions((cur) => applyToggle(cur, me, userId, emoji, wasOn));
      Alert.alert('Could not react', e instanceof Error ? e.message : 'Try again in a moment.');
    }
  };

  const nudge = async (userId: string, name: string) => {
    setNudgingId(userId);
    try {
      const { pushed } = await sendNudge(userId, challengeId);
      setRecentNudges((cur) => new Map(cur).set(userId, new Date().toISOString()));
      setNudgeNotes((cur) => ({
        ...cur,
        [userId]: pushed
          ? `Nudged ${name} 👋`
          : `Nudged ${name} — they can’t get notifications yet, so they’ll see it next time they open Hound.`,
      }));
    } catch (e) {
      Alert.alert('Could not nudge', e instanceof Error ? e.message : 'Try again in a moment.');
    } finally {
      setNudgingId(null);
    }
  };

  const renderPersonActions = (userId: string, name: string, isBot: boolean | undefined, indent: number) => {
    if (isBot) return null;
    const interactive = canInteractWith(userId);
    // Global challenges are full of strangers: nudges there are for
    // friends only (send_nudge enforces the same). Nobody nudges in a
    // challenge that's over.
    const isFriend = friends.some((f) => f.userId === userId && f.status === 'accepted');
    const offerNudge = interactive && !finished && (!isGlobal || isFriend);
    return (
      <PersonActions
        summary={summarize(reactions, userId, user?.id)}
        canReact={interactive}
        expanded={expandedPersonId === userId}
        nudge={
          offerNudge
            ? { waitLabel: nudgeAgainLabel(recentNudges.get(userId)), busy: nudgingId === userId }
            : undefined
        }
        note={nudgeNotes[userId]}
        onReact={(emoji) => react(userId, emoji)}
        onNudge={() => nudge(userId, name)}
        indent={indent}
      />
    );
  };

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      // The challenge itself has to resolve first — whether a
      // head-start-baseline fetch is even worth making depends on its
      // own kind/headStartDays, which isn't known until this returns.
      const c = await supabaseChallengesProvider.getChallenge(challengeId);
      // Best-effort, unawaited — see ChallengesScreen's own call site for
      // why this is safe to fire on every load regardless of whether this
      // challenge has actually concluded.
      // Only once it's over: before then the server has nothing to settle.
      if (Date.parse(c.endsAt) <= Date.now()) settleChallengeScore(challengeId).catch(() => {});
      const needsHeadStart = c.kind === 'hunt' && !!c.headStartDays;
      // The daily chase (0181) has no rounds to load.
      const needsTag = c.kind === 'tag' && c.tagMode !== 'chase';
      const needsStreak = c.kind === 'streak';
      const needsBingo = c.kind === 'bingo';
      const needsTicTacGo = c.kind === 'tictacgo';
      const needsSeventyFive = c.kind === 'seventyfive';
      const needsChecklist = c.kind === 'checklist';
      const needsJourney = c.kind === 'journey';
      const needsHoundopoly = c.kind === 'houndopoly';
      const needsRally = c.kind === 'rally';
      const needsSoccer = c.kind === 'soccer';
      const needsCricket = c.kind === 'cricket';
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const needsMovement =
        (c.kind === 'steps' || c.kind === 'hunt') && new Date(c.startsAt).getTime() < startOfToday.getTime();
      const yesterdayKey = dateKey(new Date(startOfToday.getTime() - 12 * 3_600_000));
      // Settled before the round itself is fetched, not after — so a
      // stalled turn (15 real minutes with no catch) has already moved
      // on by the time this same load() reads who's IT, rather than
      // showing a round that's about to change out from under it.
      if (needsTag) await offlineOr(settleTagTimeout(challengeId) as Promise<unknown>, undefined).catch(() => {});
      // Same idea for Tic-Tac-Go: pass a turn that's run past 24 hours
      // (or end a game whose time is up) before reading the board.
      if (needsTicTacGo) await offlineOr(settleTicTacGo(challengeId) as Promise<unknown>, undefined).catch(() => {});
      // Hound'opoly: roll any day that's over before reading the board.
      if (needsHoundopoly) await offlineOr(advanceHoundopoly(challengeId) as Promise<unknown>, undefined).catch(() => {});
      // Rally: score a missed return (or end a match on time) before reading the score.
      if (needsRally) await offlineOr(settleRally(challengeId) as Promise<unknown>, undefined).catch(() => {});
      // Soccer: play any day that's over everywhere before reading the score.
      if (needsSoccer) await offlineOr(advanceSoccer(challengeId) as Promise<unknown>, undefined).catch(() => {});
      // Cricket: play any over that's due before reading the scoreboard.
      if (needsCricket) await offlineOr(advanceCricket(challengeId) as Promise<unknown>, undefined).catch(() => {});
      const [
        p,
        l,
        b,
        f,
        hs,
        sentInvites,
        tagRoundResult,
        tagMembersResult,
        tagEventsResult,
        dailyRows,
        joinDates,
        bingoRowsResult,
        tttGameResult,
        seventyFiveCheckinsResult,
        seventyFiveJoinDates,
        checklistItemsResult,
        checklistCheckinsResult,
        checklistJoinDates,
        yesterdayBoard,
        standingResult,
        houndopolyResult,
        rallyResult,
        soccerResult,
        soccerDaysResult,
        soccerShotsResult,
        cricketResult,
        cricketBallsResult,
        cricketOnStrikeResult,
      ] = await Promise.all([
        supabaseChallengesProvider.listParticipants(challengeId),
        supabaseChallengesProvider.getLeaderboard(challengeId),
        supabaseChallengesProvider.listBots(challengeId),
        supabaseFriendsProvider.listFriends(),
        needsHeadStart
          ? supabaseChallengesProvider.getLeaderboard(challengeId, headStartBaselineDayKey(c))
          : Promise.resolve<LeaderboardEntry[]>([]),
        supabaseChallengesProvider.listSentChallengeInvites(challengeId),
        needsTag ? offlineOr(getTagRound(challengeId), null) : Promise.resolve(null),
        needsTag ? offlineOr(listTagMembers(challengeId), []) : Promise.resolve([]),
        needsTag ? offlineOr(listTagEvents(challengeId), []) : Promise.resolve([]),
        needsStreak ? offlineOr(listDailyProgress(challengeId), []) : Promise.resolve([]),
        needsStreak ? offlineOr(listParticipantJoinDates(challengeId), new Map<string, Date>()) : Promise.resolve(new Map<string, Date>()),
        needsBingo ? offlineOr(listBingoProgress(challengeId), []) : Promise.resolve<BingoProgressRow[]>([]),
        needsTicTacGo ? offlineOr(getTicTacGoGame(challengeId), null) : Promise.resolve(null),
        needsSeventyFive ? offlineOr(listSeventyFiveCheckins(challengeId), []) : Promise.resolve<SeventyFiveCheckin[]>([]),
        needsSeventyFive ? offlineOr(listSeventyFiveJoinDates(challengeId), new Map<string, Date>()) : Promise.resolve(new Map<string, Date>()),
        needsChecklist ? offlineOr(listChecklistItems(challengeId), []) : Promise.resolve<ChecklistItem[]>([]),
        needsChecklist ? offlineOr(listChecklistCheckins(challengeId), []) : Promise.resolve<ChecklistCheckin[]>([]),
        needsChecklist ? offlineOr(listChecklistJoinDates(challengeId), new Map<string, Date>()) : Promise.resolve(new Map<string, Date>()),
        // Best-effort: missing movement arrows never block the screen.
        needsMovement
          ? supabaseChallengesProvider.getLeaderboard(challengeId, yesterdayKey).catch(() => null)
          : Promise.resolve(null),
        // Best-effort too: the map still draws from the board without it.
        needsJourney ? journeyStanding(challengeId).catch(() => null) : Promise.resolve<JourneyStanding | null>(null),
        needsHoundopoly ? offlineOr(getHoundopolyGame(challengeId, user?.id ?? null), null) : Promise.resolve<HoundopolyGame | null>(null),
        needsRally ? offlineOr(getRallyGame(challengeId), null) : Promise.resolve<RallyGame | null>(null),
        needsSoccer ? offlineOr(getSoccerGame(challengeId), null) : Promise.resolve<SoccerGame | null>(null),
        needsSoccer ? listSoccerDays(challengeId).catch(() => []) : Promise.resolve<SoccerDay[]>([]),
        needsSoccer ? listSoccerShots(challengeId).catch(() => []) : Promise.resolve<SoccerShot[]>([]),
        needsCricket ? offlineOr(getCricketGame(challengeId), null) : Promise.resolve<CricketGame | null>(null),
        needsCricket ? listCricketBalls(challengeId).catch(() => []) : Promise.resolve<CricketBall[]>([]),
        needsCricket ? getCricketOnStrike(challengeId).catch(() => null) : Promise.resolve<CricketOnStrike | null>(null),
      ]);
      setChallenge(c);
      setStanding(standingResult);
      setHoundopoly(houndopolyResult);
      setRallyGame(rallyResult);
      setSoccerGame(soccerResult);
      setSoccerDays(soccerDaysResult);
      setSoccerShots(soccerShotsResult);
      setCricketGame(cricketResult);
      setCricketBalls(cricketBallsResult);
      setCricketOnStrike(cricketOnStrikeResult);
      setCricketHand(needsCricket && cricketResult?.status === 'active' ? await getCricketHand(challengeId).catch(() => null) : null);
      setParticipants(p);
      setLeaderboard(l);
      setBots(b);
      setFriends(f);
      setHeadStartLeaderboard(hs);
      setYesterdayLeaderboard(yesterdayBoard);
      setInvitedIds(new Set(sentInvites));
      setTagRound(tagRoundResult);
      setTagMembers(tagMembersResult);
      setTagEvents(tagEventsResult);
      // The challenge's own calendar days (never throws; falls back to
      // the old per-phone rule).
      const days = needsStreak || needsSeventyFive || needsChecklist ? await offlineOr(getChallengeDays(c), null) : null;
      setStreakStatuses(needsStreak && days ? computeStreakStatus(c, joinDates, dailyRows, days) : new Map());
      setBingoRows(bingoRowsResult);
      setBingoCardRows(isHoundCard(c) ? await listBingoCards(challengeId).catch(() => []) : []);
      setTttGame(tttGameResult);
      setSeventyFiveCheckins(seventyFiveCheckinsResult);
      setSeventyFiveStatuses(
        needsSeventyFive && days
          ? computeSeventyFiveStatus(c, seventyFiveJoinDates, seventyFiveCheckinsResult, days)
          : new Map(),
      );
      setChecklistItems(checklistItemsResult);
      setChecklistCheckins(checklistCheckinsResult);
      setChecklistStatuses(
        needsChecklist && days
          ? computeChecklistStatus(c, checklistJoinDates, checklistItemsResult, checklistCheckinsResult, days)
          : new Map(),
      );
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load this challenge.');
    } finally {
      setLoading(false);
    }
  }, [challengeId, user?.id]);

  useEffect(() => {
    load();
  }, [load]);

  // Baseball: play any inning that's due, then read the game, the line
  // score, the plays and today's picks.
  const loadBaseball = useCallback(async () => {
    if (challenge?.kind !== 'baseball') return;
    await offlineOr(advanceBaseball(challengeId) as Promise<unknown>, undefined).catch(() => {});
    const [game, innings, plays, picks] = await Promise.all([
      getBaseballGame(challengeId).catch(() => null),
      listBaseballInnings(challengeId).catch(() => []),
      listBaseballPlays(challengeId).catch(() => []),
      user?.id ? getMyBaseballPicks(challengeId, user.id, dateKey(new Date())).catch(() => NO_PICKS) : Promise.resolve(NO_PICKS),
    ]);
    setBaseball({ game, innings, plays, picks });
    // 0207: a hands-on game's at-bats to take, for the card's button.
    const mine = game?.players.some((p) => p.userId === user?.id && p.joined);
    setBaseballLive(game?.handsOn && game.status === 'active' && mine ? await getBaseballLive(challengeId).catch(() => null) : null);
  }, [challenge?.kind, challengeId, user?.id]);
  useEffect(() => {
    loadBaseball();
  }, [loadBaseball, challenge]);
  const onBaseballPick = async (field: BaseballPickField, value: string | null) => {
    try {
      await setBaseballPick(challengeId, field, value);
      const picks = user?.id ? await getMyBaseballPicks(challengeId, user.id, dateKey(new Date())).catch(() => null) : null;
      if (picks) setBaseball((cur) => ({ ...cur, picks }));
    } catch (e) {
      Alert.alert('Couldn’t save that pick', e instanceof Error ? e.message : 'Try again.');
    }
  };

  // Hoops / H-O-R-S-E: play any day that's due, then read the game.
  const loadHoops = useCallback(async () => {
    if (challenge?.kind === 'hoops') {
      await offlineOr(advanceHoops(challengeId) as Promise<unknown>, undefined).catch(() => {});
      setHoopsGame(await getHoops(challengeId).catch(() => null));
    } else if (challenge?.kind === 'horse') {
      await offlineOr(advanceHorse(challengeId) as Promise<unknown>, undefined).catch(() => {});
      setHorseGame(await getHorse(challengeId).catch(() => null));
    } else if (challenge?.kind === 'golf') {
      setGolfGame(await getGolfGame(challengeId).catch(() => null));
    } else if (challenge?.kind === 'derby') {
      setDerbyLive(await getDerbyLive(challengeId).catch(() => null));
    } else if (challenge?.kind === 'shootout') {
      setShootoutLive(await getShootoutLive(challengeId).catch(() => null));
    } else if (challenge?.kind === 'football') {
      setFootballState(await getFootballState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'bowling') {
      setLanesState(await getLanesState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'ramproll') {
      setRampState(await getRampState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'puttputt') {
      setPuttState(await getPuttState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'pinball') {
      setPinballState(await getPinballState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'range') {
      setRangeState(await getRangeState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'breakaway') {
      setBkState(await getBkState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'nets') {
      setNetsState(await getNetsState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'threept') {
      setThreePtState(await getThreePtState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'dunk') {
      setDunkState(await getDunkState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'craps') {
      setCrapsState(await getCrapsState(challengeId).catch(() => null));
    } else if (challenge?.kind === 'bout') {
      setBoutLive(await getBoutLive(challengeId).catch(() => null));
    } else if (challenge?.kind === 'titlebout') {
      const r = await getTitleBout(challengeId).catch(() => null);
      setBoutLive(r?.live ?? null);
      setTitleBout(r?.tb ?? null);
    }
  }, [challenge?.kind, challengeId]);
  useEffect(() => {
    loadHoops();
  }, [loadHoops, challenge]);
  // Back from the Golf play / Hoops shooting screen: the banks and the
  // card have moved.
  // Hound Roulette: on every visit (back from the wheel, the points moved).
  const loadRoulette = useCallback(async () => {
    try {
      setRoulette(await getRoulette(challengeId));
    } catch {
      // Not joined yet, or offline: the card waits.
    }
  }, [challengeId]);
  useFocusEffect(
    useCallback(() => {
      if (challenge?.kind === 'roulette') loadRoulette();
    }, [challenge?.kind, loadRoulette]),
  );
  // Paw Slots: on every visit (back from the machine, the coins moved).
  const loadSlots = useCallback(async () => {
    try {
      setSlots(await getSlots(challengeId));
    } catch {
      // Offline, or not open to us: the card waits.
    }
  }, [challengeId]);
  useFocusEffect(
    useCallback(() => {
      if (challenge?.kind === 'slots') loadSlots();
    }, [challenge?.kind, loadSlots]),
  );
  // Bullseye: on every visit (back from the field, the points moved).
  const loadBullseye = useCallback(async () => {
    try {
      setBullseye(await getBullseye(challengeId));
    } catch {
      // Offline, or not open to us: the card waits.
    }
  }, [challengeId]);
  useFocusEffect(
    useCallback(() => {
      if (challenge?.kind === 'bullseye') loadBullseye();
    }, [challenge?.kind, loadBullseye]),
  );
  // Long Shot: on every visit (back from the range, the points moved).
  const loadLongshot = useCallback(async () => {
    try {
      setLongshot(await getLongShot(challengeId));
    } catch {
      // Offline, or not open to us: the card waits.
    }
  }, [challengeId]);
  useFocusEffect(
    useCallback(() => {
      if (challenge?.kind === 'longshot') loadLongshot();
    }, [challenge?.kind, loadLongshot]),
  );
  // Hound Chess: on every visit (back from the board, a move was made).
  const loadChess = useCallback(async () => {
    try {
      setChessGame(await getChess(challengeId));
    } catch {
      // Not joined yet, or offline: the card waits.
    }
  }, [challengeId]);
  useFocusEffect(
    useCallback(() => {
      if (challenge?.kind === 'chess') loadChess();
    }, [challenge?.kind, loadChess]),
  );
  useFocusEffect(
    useCallback(() => {
      if (challenge?.kind === 'golf' || challenge?.kind === 'hoops' || challenge?.kind === 'horse' || challenge?.kind === 'derby' || challenge?.kind === 'shootout' || challenge?.kind === 'football' || challenge?.kind === 'bowling' || challenge?.kind === 'ramproll' || challenge?.kind === 'puttputt' || challenge?.kind === 'pinball' || challenge?.kind === 'range' || challenge?.kind === 'breakaway' || challenge?.kind === 'nets' || challenge?.kind === 'threept' || challenge?.kind === 'dunk' || challenge?.kind === 'craps' || challenge?.kind === 'bout' || challenge?.kind === 'titlebout') loadHoops();
      if (challenge?.kind === 'baseball') loadBaseball();
    }, [challenge?.kind, loadHoops, loadBaseball]),
  );

  // Soccer and Cricket: today's steps so far, for what they're worth.
  useEffect(() => {
    if (
      challenge?.kind !== 'soccer' &&
      challenge?.kind !== 'cricket' &&
      challenge?.kind !== 'baseball' &&
      challenge?.kind !== 'hoops' &&
      challenge?.kind !== 'horse'
    )
      return;
    let cancelled = false;
    health
      .getSnapshot()
      .then((s) => {
        if (!cancelled) setSoccerSteps(s.stepsToday);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [challenge?.kind, health]);

  // Hound'opoly: today's steps so far, for tonight's dice.
  useEffect(() => {
    if (challenge?.kind !== 'houndopoly') return;
    let cancelled = false;
    health
      .getSnapshot()
      .then((s) => withMove(s.stepsToday))
      .then((n) => {
        if (!cancelled) setHoundopolySteps(n);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [challenge?.kind, health, withMove]);

  // Daily Doors: the calendar, today's steps (the same count Hound'opoly
  // uses) and the hound's name.
  const loadDoors = useCallback(async () => {
    try {
      setDoors(await getDoors(challengeId));
    } catch {
      // Not joined yet, or offline: the card waits.
    }
  }, [challengeId]);
  useEffect(() => {
    if (challenge?.kind !== 'doors') return;
    loadDoors();
    getKennel()
      .then((k) => setHoundName(k.name))
      .catch(() => {});
    health
      .getSnapshot()
      .then((s) => withMove(s.stepsToday))
      .then(setHoundopolySteps)
      .catch(() => {});
  }, [challenge?.kind, challenge?.id, loadDoors, health, withMove]);
  // A steps door done on the phone's own count.
  useEffect(() => {
    if (!doors || houndopolySteps == null) return;
    const d = todaysDoor(doors);
    if (d?.state !== 'opened' || d.task?.kind !== 'steps' || !d.task.steps || houndopolySteps < d.task.steps) return;
    claimDoorSteps(challengeId, houndopolySteps)
      .then((marked) => (marked ? loadDoors() : undefined))
      .catch(() => {});
  }, [doors, houndopolySteps, challengeId, loadDoors]);
  // Pack Wars: the map, and today's steps on today's vote.
  const loadPackWars = useCallback(async () => {
    try {
      setPackWars(await getPackWars(challengeId));
    } catch {
      // Not joined yet, or offline: the card waits.
    }
  }, [challengeId]);
  useEffect(() => {
    if (challenge?.kind !== 'packs') return;
    loadPackWars();
    health
      .getSnapshot()
      .then((s) => withMove(s.stepsToday))
      .then(setHoundopolySteps)
      .catch(() => {});
  }, [challenge?.kind, challenge?.id, loadPackWars, health, withMove]);
  useEffect(() => {
    if (!packWars || packWars.myVote == null || houndopolySteps == null || packDayNo(packWars) == null) return;
    claimPackSteps(challengeId, houndopolySteps).catch(() => {});
  }, [packWars, houndopolySteps, challengeId]);
  const votePack = async (target: number) => {
    setPackVoting(true);
    try {
      setPackWars(await votePackMarch(challengeId, target));
    } catch (e) {
      Alert.alert('Couldn’t vote', e instanceof Error ? e.message : 'Try again in a moment.');
    } finally {
      setPackVoting(false);
    }
  };

  const knockDoor = async (): Promise<boolean> => {
    try {
      setDoors(await openDoor(challengeId));
      return true;
    } catch (e) {
      Alert.alert('The door won’t open', e instanceof Error ? e.message : 'Try again in a moment.');
      return false;
    }
  };

  const decideHoundopolySquare = async (buy: boolean) => {
    setHoundopolyDeciding(true);
    try {
      await decideHoundopoly(challengeId, buy);
      setHoundopoly(await getHoundopolyGame(challengeId, user?.id ?? null));
    } catch (e) {
      Alert.alert(buy ? 'Couldn’t buy that' : 'Couldn’t pass', e instanceof Error ? e.message : 'Try again in a moment.');
    } finally {
      setHoundopolyDeciding(false);
    }
  };

  // A miles pool on a course: the first open after the group's miles
  // pass a stop gets its postcard, once per stop on this phone.
  useEffect(() => {
    if (!challenge || challenge.kind !== 'distance' || challenge.distanceGoalUnit === 'steps' || !challenge.courseId) return;
    const course = courseById(challenge.courseId);
    if (!course || stopCard) return;
    const total = leaderboard.reduce((sum, e) => sum + e.totalDistanceMi, 0);
    const along = Math.min(total, course.miles);
    let cancelled = false;
    pendingChallengeStop(challenge.id, course, along, total >= course.miles).then(async (stop) => {
      if (!stop || cancelled) return;
      await markChallengeStopShown(challenge.id, stop);
      if (!cancelled) setStopCard({ stop, along, reached: true, celebrate: true, group: true });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge?.id, challenge?.courseId, leaderboard]);

  // Notices "I've just been caught" and persists it — see
  // ChallengesProvider.markCaught and withHuntCatches for why this is the
  // caught person's own client doing the writing (only their own
  // participant row is theirs to update) rather than the Hunter's. Runs
  // on every load, not just the first — harmless, since it only ever
  // acts while this user's own stored role is still 'hunted'; once
  // markCaught lands and load() re-fetches, `mine.role` is 'zombie' and
  // this becomes a no-op.
  useEffect(() => {
    if (!challenge || challenge.kind !== 'hunt' || !user?.id) return;
    const mine = participants.find((p) => p.userId === user.id);
    if (mine?.role !== 'hunted') return;
    const sortBy = boardSortFor(challenge);
    const rawBoard = buildBoard(
      participants,
      leaderboard,
      bots,
      daysElapsedFraction(challenge),
      sortBy,
      challenge,
      headStartLeaderboard,
    );
    const caught = withHuntCatches(rawBoard, sortBy, challenge).find((r) => r.userId === user.id);
    if (caught?.role === 'zombie') {
      supabaseChallengesProvider.markCaught(challenge.id).then(load).catch(() => {});
    }
  }, [challenge, participants, leaderboard, bots, headStartLeaderboard, user?.id, load]);

  // Notices "I've closed the gap" while IT — mirrors the hunt
  // catch-detection effect above, just server-verified instead of
  // computed client-side: tag_check_catch itself re-checks IT's own
  // current total against the target's snapshot from scratch (see
  // tagApi.ts), so this never trusts anything read here. Runs on every
  // load, harmless either way — once a catch actually lands, load()
  // re-fetches a round where this user is no longer IT, and this
  // effect's own guard below stops doing anything further.
  useEffect(() => {
    if (!challenge || challenge.kind !== 'tag' || challenge.tagMode === 'chase' || !user?.id) return;
    if (!tagRound || tagRound.itUserId !== user.id || !tagRound.targetUserId) return;
    checkTagCatch(challenge.id)
      .then((caught) => {
        if (caught) load();
      })
      .catch(() => {});
  }, [challenge, tagRound, user?.id, load]);

  // A Rally's return is verified server-side from the steps this screen
  // just synced (rally_check_shot re-reads progress_snapshots) — same
  // "the client notices, the server decides" shape as the Tag effect
  // above. Re-runs whenever the leaderboard changes, which is what a
  // device sync updates.
  useEffect(() => {
    if (!challenge || challenge.kind !== 'rally' || !user?.id) return;
    if (!rallyGame || rallyGame.status !== 'active' || rallyGame.sideUserId !== user.id) return;
    checkRallyShot(challenge.id)
      .then((result) => {
        if (result === 'returned' || result === 'smashed') load();
      })
      .catch(() => {});
  }, [challenge, rallyGame, user?.id, load, leaderboard]);

  const [deleting, setDeleting] = useState(false);
  const [togglingHighlight, setTogglingHighlight] = useState(false);
  const [pinToast, setPinToast] = useState<ToastMessage | null>(null);

  const toggleHighlight = async (next: boolean) => {
    setTogglingHighlight(true);
    try {
      await supabaseChallengesProvider.setHighlighted(challengeId, next);
      setPinToast({ id: `pin-${Date.now()}`, text: next ? 'Pinned to Today' : 'Unpinned from Today', Icon: PushPinIcon });
      await load();
    } catch (e) {
      Alert.alert('Could not update', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setTogglingHighlight(false);
    }
  };

  // A Soccer match seats a late player before the invite: which team,
  // then which position. Two short prompts, then the usual invite.
  const askSoccerSeat = (friend: Friend): Promise<{ team: SoccerTeam; position: SoccerPosition } | null> =>
    new Promise((resolve) => {
      Alert.alert(`Which team for ${friend.name}?`, 'Their steps count from the day they accept.', [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        { text: 'My team', onPress: () => askPosition('a') },
        { text: 'Other team', onPress: () => askPosition('b') },
      ]);
      function askPosition(team: SoccerTeam) {
        Alert.alert(
          `${friend.name} plays…`,
          undefined,
          SOCCER_POSITIONS.map((position) => ({ text: SOCCER_POSITION_NAME[position], onPress: () => resolve({ team, position }) })),
        );
      }
    });

  // A Cricket match seats a late player on a side before the invite; they
  // bat at the end of that side's order.
  const askCricketSide = (friend: Friend): Promise<CricketTeam | null> =>
    new Promise((resolve) => {
      const mine = cricketGame ? cricketTeamOf(cricketGame, user?.id) ?? 'a' : 'a';
      Alert.alert(`Which side for ${friend.name}?`, 'They bat at the end of that side’s order, from the day they accept.', [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        { text: 'My side', onPress: () => resolve(mine) },
        { text: 'Other side', onPress: () => resolve(mine === 'a' ? 'b' : 'a') },
      ]);
    });

  const inviteFriend = async (friend: Friend) => {
    if (challenge?.kind === 'baseball') {
      const mine = baseball.game ? baseballTeamOf(baseball.game, user?.id) ?? 'a' : 'a';
      const side = await new Promise<BaseballTeam | null>((resolve) =>
        Alert.alert(`Which side for ${friend.name}?`, 'They bat at the end of that side’s order, and the side’s positions are handed out again.', [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
          { text: 'My side', onPress: () => resolve(mine) },
          { text: 'Other side', onPress: () => resolve(mine === 'a' ? 'b' : 'a') },
        ]),
      );
      if (!side) return;
      setInvitingId(friend.userId);
      try {
        await addBaseballPlayer(challengeId, friend.userId, side);
      } catch (e) {
        Alert.alert('Could not seat them', e instanceof Error ? e.message : 'Try again.');
        setInvitingId(null);
        return;
      }
      setInvitingId(null);
    }
    if (challenge?.kind === 'cricket') {
      const side = await askCricketSide(friend);
      if (!side) return;
      setInvitingId(friend.userId);
      try {
        await addCricketPlayer(challengeId, friend.userId, side);
      } catch (e) {
        Alert.alert('Could not seat them', e instanceof Error ? e.message : 'Try again.');
        setInvitingId(null);
        return;
      }
      setInvitingId(null);
    }
    if (challenge?.kind === 'soccer') {
      const seat = await askSoccerSeat(friend);
      if (!seat) return;
      setInvitingId(friend.userId);
      try {
        await addSoccerPlayer(challengeId, friend.userId, seat.team, seat.position);
      } catch (e) {
        Alert.alert('Could not seat them', e instanceof Error ? e.message : 'Try again.');
        setInvitingId(null);
        return;
      }
      setInvitingId(null);
    }
    setInvitingId(friend.userId);
    try {
      // A hunt's Hunter is fixed at creation (CreateScreen's own
      // roleFor) and never changes later — anyone invited after that
      // joins as Hunted. Without this, a friend added post-creation got
      // role: null, which reads as no tag at all rather than "Runner",
      // and (via huntEffectiveMetric/withHuntCatches) never counts as
      // someone the Hunter can actually catch.
      const role = challenge?.kind === 'hunt' ? 'hunted' : undefined;
      await supabaseChallengesProvider.inviteFriendToChallenge(challengeId, friend.userId, role);
      setInvitedIds((cur) => new Set(cur).add(friend.userId));
      // The seat shows on the pitch or the ground as Invited straight away.
      if (challenge?.kind === 'soccer' || challenge?.kind === 'cricket') load();
      if (challenge?.kind === 'hoops' || challenge?.kind === 'golf') loadHoops();
      if (challenge?.kind === 'baseball') loadBaseball();
    } catch (e) {
      // "Already invited" isn't really a failure from here — still mark
      // it, so the button reads the same either way.
      if (e instanceof Error && e.message === 'Already invited.') {
        setInvitedIds((cur) => new Set(cur).add(friend.userId));
      } else {
        Alert.alert('Could not invite', e instanceof Error ? e.message : 'Try again.');
      }
    } finally {
      setInvitingId(null);
    }
  };

  const remindFriend = async (friend: Friend) => {
    setInvitingId(friend.userId);
    try {
      await supabaseChallengesProvider.remindChallengeInvite(challengeId, friend.userId);
    } catch (e) {
      Alert.alert('Could not send reminder', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setInvitingId(null);
    }
  };

  const pickTagTarget = async (targetUserId: string) => {
    setTagActionError(null);
    setSelectingTargetId(targetUserId);
    try {
      await selectTagTarget(challengeId, targetUserId);
    } catch (e) {
      setTagActionError(e instanceof Error ? e.message : 'Could not pick that person — try again.');
    } finally {
      // Reload even on failure: the round may have moved on (It passed
      // to someone else), and the list should show where it stands.
      await load();
      setSelectingTargetId(null);
    }
  };

  // Make today the last day (end_challenge_early, 0127) — the creator's
  // way to wrap up a challenge that's run its course early.
  const [ending, setEnding] = useState(false);
  const confirmEndEarly = () => {
    if (!challenge) return;
    Alert.alert(
      'End this challenge today?',
      `Today becomes the last day of "${challenge.name}" for everyone. Results are final after tomorrow's grace period. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'End today',
          style: 'destructive',
          onPress: async () => {
            setEnding(true);
            try {
              await endChallengeEarly(challengeId);
              await load();
            } catch (e) {
              Alert.alert('Could not end it', e instanceof Error ? e.message : 'Try again.');
            } finally {
              setEnding(false);
            }
          },
        },
      ],
    );
  };

  const confirmDelete = () => {
    if (!challenge) return;
    Alert.alert(
      'Delete this challenge?',
      `This removes "${challenge.name}" and everyone's progress in it for good. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await supabaseChallengesProvider.deleteChallenge(challengeId);
              onBack();
            } catch (e) {
              Alert.alert('Could not delete', e instanceof Error ? e.message : 'Try again.');
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  // Backfills this challenge's entire progress from real device history —
  // see deviceSync.ts's own comment for what/why. Re-running this on
  // every sync is deliberate and harmless (it's an upsert): it catches
  // up a challenge someone joined after it started, or picks back up
  // correctly after a few days of not opening the app, without a
  // separate "first ever sync" code path.
  const syncFromDevice = useCallback(async () => {
    if (!challenge) return;
    await syncChallengeProgressFromDevice(challenge, health);
    await load();
  }, [challenge, health, load]);

  // Coming back to Hound on this page: Main brings every challenge up to
  // date (appSync.ts), this one included, then the page reads it again.
  useEffect(() => onAppSynced(() => void load().catch(() => {})), [load]);

  // A running Most steps race is read again every minute while it's on
  // screen, so the 3D race moves as people's phones sync (Steve, Dec 2026:
  // "everything should be updated real time on this one visual").
  const [boardAt, setBoardAt] = useState(() => Date.now());
  useEffect(() => setBoardAt(Date.now()), [leaderboard]);
  const liveRace = challenge?.kind === 'steps' && !!challenge && Date.parse(challenge.startsAt) <= Date.now() && Date.parse(challenge.endsAt) > Date.now();
  useFocusEffect(
    useCallback(() => {
      if (!liveRace) return;
      const id = setInterval(() => {
        if (AppState.currentState === 'active') void load().catch(() => {});
      }, 60_000);
      return () => clearInterval(id);
    }, [liveRace, load]),
  );

  // How fresh each player's steps are (0475; Steve, Dec 2026, Sync5): a
  // number from a phone that hasn't sent steps in hours says so, so a 0 or a
  // low count reads as "not synced", not "not moving". Running step boards
  // only; re-read with the board.
  const freshBoard = !!challenge && usesDeviceSteps(challenge) && Date.parse(challenge.startsAt) <= Date.now() && Date.parse(challenge.endsAt) > Date.now();
  const [stepFresh, setStepFresh] = useState<BoardFreshness | null>(null);
  useEffect(() => {
    if (!freshBoard) return setStepFresh(null);
    let live = true;
    getChallengeStepFreshness(challengeId)
      .then((f) => live && setStepFresh(f))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [freshBoard, challengeId, leaderboard]);
  const tagNoted = useRef(false);
  const freshTagFor = (userId: string, isBot?: boolean): string | null => {
    if (!stepFresh || isBot || userId === user?.id) return null;
    const tag = boardTag(stepFresh.at.get(userId), stepFresh);
    if (tag && !tagNoted.current) {
      tagNoted.current = true;
      noteStepFresh('board_tag');
    }
    return tag;
  };

  // Auto-sync once whenever a challenge that draws from the device
  // finishes loading — keyed on id/kind/scoringMethod (not the whole
  // `challenge` object, which is a fresh reference every reload) so
  // syncFromDevice's own load() call doesn't re-trigger this.
  useEffect(() => {
    if (challenge && (usesDeviceSteps(challenge) || usesWorkoutDistance(challenge))) {
      syncFromDevice();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge?.id, challenge?.kind, challenge?.scoringMethod]);

  // Variety Bingo's own device sync — separate from syncFromDevice above
  // since it's neither steps- nor distance-scored (see
  // syncBingoProgressFromDevice's own comment in deviceSync.ts).
  const syncBingoFromDevice = useCallback(async () => {
    if (!challenge) return;
    await syncBingoProgressFromDevice(challenge, health);
    await load();
  }, [challenge, health, load]);

  useEffect(() => {
    if (challenge && challenge.kind === 'bingo') {
      syncBingoFromDevice();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge?.id, challenge?.kind]);

  // 75 Day Challenge's own device sync — separate from syncFromDevice
  // above for the same reason Bingo's is: it's a per-day presence check
  // (did a workout happen today, was a second one outdoor), not a single
  // steps-or-distance total (see syncSeventyFiveFromDevice's own comment
  // in deviceSync.ts).
  const syncSeventyFiveDevice = useCallback(async () => {
    if (!challenge) return;
    await syncSeventyFiveFromDevice(challenge, health);
    await load();
  }, [challenge, health, load]);

  useEffect(() => {
    if (challenge && challenge.kind === 'seventyfive') {
      syncSeventyFiveDevice();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge?.id, challenge?.kind]);

  // Same again for an Accountability list: steps, workouts and
  // mindfulness tick themselves (syncChecklistFromDevice).
  const syncChecklistDevice = useCallback(async () => {
    if (!challenge) return;
    await syncChecklistFromDevice(challenge, health);
    await load();
  }, [challenge, health, load]);

  useEffect(() => {
    if (challenge && challenge.kind === 'checklist') {
      syncChecklistDevice();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge?.id, challenge?.kind]);

  useEffect(() => {
    if (!challenge || (challenge.kind !== 'seventyfive' && challenge.kind !== 'checklist')) return;
    let cancelled = false;
    getChallengeDays(challenge).then((d) => {
      if (!cancelled) setChallengeDays(d);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challenge?.id, challenge?.kind]);

  // Today's own self-report toggle — diet/water/reading/photo only; the
  // two workout items are read-only here, filled by
  // syncSeventyFiveFromDevice above. A past day's checklist isn't
  // editable at all (this only ever writes today's row — see
  // setSelfReportCheckin's own default-to-today parameter).
  const toggleSeventyFiveItem = async (item: SelfReportItem, next: boolean) => {
    if (!challenge) return;
    setSeventyFiveSaving(item);
    try {
      await setSelfReportCheckin(challenge.id, item, next);
      await load();
    } catch (e) {
      Alert.alert('Could not save that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSeventyFiveSaving(null);
    }
  };

  // A tap on any item of today's list — the phone's own ticks included,
  // since a tap always wins (setChecklistTick's own comment).
  const toggleChecklistItem = async (itemId: string, next: boolean) => {
    if (!challenge) return;
    setChecklistSaving(itemId);
    try {
      await setChecklistTick(challenge.id, itemId, next);
      await load();
    } catch (e) {
      Alert.alert('Could not save that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setChecklistSaving(null);
    }
  };

  const savePersonalLine = async (label: string | null) => {
    if (!challenge) return;
    Keyboard.dismiss();
    setSavingPersonal(true);
    try {
      await setPersonalLine(challenge.id, label);
      setPersonalDraft(null);
      await load();
    } catch (e) {
      Alert.alert('Could not save that', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSavingPersonal(false);
    }
  };

  const logProgress = async () => {
    Keyboard.dismiss();
    const steps = Number(stepsInput);
    if (!Number.isFinite(steps) || steps < 0) {
      setLogError('Enter a whole number of steps.');
      return;
    }
    const distanceMi = distanceInput.trim() ? Number(distanceInput) : 0;
    if (!Number.isFinite(distanceMi) || distanceMi < 0) {
      setLogError('Enter a valid distance, or leave it blank.');
      return;
    }
    setLogError(null);
    setLogSuccess(false);
    setLogging(true);
    try {
      await supabaseChallengesProvider.recordProgress(challengeId, Math.round(steps), distanceMi);
      setLogSuccess(true);
      setStepsInput('');
      setDistanceInput('');
      await load();
    } catch (e) {
      setLogError(e instanceof Error ? e.message : 'Could not save that — try again.');
    } finally {
      setLogging(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView edges={['top']} style={[styles.container, styles.centered]}>
        <LoadingView />
      </SafeAreaView>
    );
  }

  if (loadError || !challenge) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.container}>
          <BackRow label="Back" onBack={onBack} />
          <Text style={styles.loadError}>{loadError ?? 'This challenge could not be found.'}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const typeDef = CHALLENGE_TYPES.find((t) => t.id === challenge.kind);
  // challenge.kind is real server data, not this build's own
  // CHALLENGE_TYPES list — see DEFAULT_CHALLENGE_ICON's own comment for
  // why a kind newer than this build falls back rather than crashing.
  const Icon = CHALLENGE_KIND_ICON[challenge.kind] ?? DEFAULT_CHALLENGE_ICON;
  const started = hasStarted(challenge, now);
  const daysElapsed = challengeDayNumber(challenge, new Date(now));
  const endsLabel = formatEndsLabel(challenge.endsAt, now);
  // Before the challenge actually begins (CreateScreen's 'tomorrow' start
  // option, or any other future starts_at), "Day 1 of N" would read as
  // if it had already started — see hasStarted's own comment.
  const dayLabel = started ? `Day ${daysElapsed} of ${challenge.durationDays}` : formatStartsLabel(challenge.startsAt, now);

  const myHighlighted = participants.find((p) => p.userId === user?.id)?.highlighted ?? false;

  const bingoCardType = challenge.bingoCardType ?? DEFAULT_BINGO_CARD_TYPE;
  const bingoCategories = categoriesForCardType(bingoCardType);

  const scoredByDistance = usesDistanceRanking(challenge);
  const sortBy = boardSortFor(challenge);
  const rawBoard = buildBoard(
    participants,
    leaderboard,
    bots,
    daysElapsedFraction(challenge),
    sortBy,
    challenge,
    headStartLeaderboard,
  );
  const board = (challenge.kind === 'hunt' ? withHuntCatches(rawBoard, sortBy, challenge) : rawBoard).map((row) => ({
    ...row,
    name: row.userId === user?.id ? 'You' : row.name,
  }));

  // Only for display — board itself (and board[0] elsewhere on this
  // screen) stays sorted by raw total, same as every other kind. A
  // Daily Streak ranked that way would put someone eliminated on day
  // one, who happened to binge-log a huge total that same day, above
  // someone still alive on a modest but unbroken streak — exactly the
  // consistency-over-volume point of the whole mechanic. Alive rows
  // first (longer current streak first), then eliminated rows (whoever
  // lasted longest first).
  const streakBoard =
    challenge.kind === 'streak'
      ? [...board].sort((a, b) => {
          const sa = streakStatuses.get(a.userId);
          const sb = streakStatuses.get(b.userId);
          const aAlive = !sa || sa.eliminatedOnDay === null;
          const bAlive = !sb || sb.eliminatedOnDay === null;
          if (aAlive !== bAlive) return aAlive ? -1 : 1;
          return (sb?.streakDays ?? 0) - (sa?.streakDays ?? 0);
        })
      : // 0233: a Blackout's last day shows only your own row.
        challenge.kind === 'steps' && blackoutActive(challenge, stepOptions, isChallengeFinished(challenge, board))
        ? board.filter((r) => r.userId === user?.id)
        : board;

  // How many places each row has moved since yesterday ended (positive =
  // up) — the same board rebuilt from yesterday's totals, bots included
  // (simulated as of the start of today). Only rows that actually had a
  // place yesterday get an entry, and only while the challenge is live.
  const rankMoves = new Map<string, number>();
  if (yesterdayLeaderboard && (challenge.kind === 'steps' || challenge.kind === 'hunt') && !isChallengeFinished(challenge, board)) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const prevRaw = buildBoard(
      participants,
      yesterdayLeaderboard,
      bots,
      daysElapsedFraction(challenge, startOfToday),
      sortBy,
      challenge,
      headStartLeaderboard,
    );
    const prev = challenge.kind === 'hunt' ? withHuntCatches(prevRaw, sortBy, challenge) : prevRaw;
    const hadPlace = new Set(yesterdayLeaderboard.map((l) => l.userId));
    const prevRank = new Map(prev.map((r, i) => [r.userId, i]));
    board.forEach((r, i) => {
      const before = prevRank.get(r.userId);
      if (before === undefined || before === i || (!r.isBot && !hadPlace.has(r.userId))) return;
      rankMoves.set(r.userId, before - i);
    });
  }

  // Variety Bingo isn't steps/distance-ranked at all (board above is
  // always all-zero for it — see bingoApi.ts) — this is its own
  // leaderboard, ranked by squares filled instead. Bots are naturally
  // excluded: computeBingoCards only ever looks at real participants.
  const bingoCards: Map<string, BingoCard> = challenge.kind === 'bingo' ? computeBingoCards(participants, bingoRows) : new Map();
  const bingoBoardRows = Array.from(bingoCards.values()).sort((a, b) => b.squaresFilled - a.squaresFilled);
  const myBingoCard = user?.id ? bingoCards.get(user.id) : undefined;
  // A hound card's standings instead: BINGOs first, in the order they
  // came in, then fewest squares away.
  const isHound = isHoundCard(challenge);
  const houndBoard: HoundCardState[] = isHound ? houndStandings(bingoCardRows, bingoRows) : [];
  const myHound = houndBoard.find((h) => h.userId === user?.id);
  const personFor = (userId: string) => participants.find((p) => p.userId === userId);
  const houndAwayLine = (h: HoundCardState) =>
    h.blackout
      ? `Blackout · ${h.squaresMarked} squares`
      : h.place
        ? `${h.squaresMarked} squares`
        : `${h.lines.away} away · ${h.squaresMarked} squares`;

  // 75 Day Challenge isn't steps/distance-ranked either (and isn't
  // ranked at all — personal accountability, not head-to-head) — its own
  // checklist and streaks live in their own dedicated cards below rather
  // than the shared Leaderboard.
  const seventyFiveTodayKey = dateKey(new Date());
  const mySeventyFiveToday = seventyFiveCheckins.find((c) => c.userId === user?.id && c.day === seventyFiveTodayKey);
  // Someone west of the creator can open the challenge before their own
  // first day has begun (an Oct 1 challenge created in Eastern time is
  // already running at 11 PM Sep 30 in Central) — nothing to check off
  // until it does.
  const seventyFiveBeforeFirstDay = !!challengeDays && seventyFiveTodayKey < challengeDays.firstDay;
  const seventyFiveAfterLastDay = !!challengeDays && seventyFiveTodayKey > challengeDays.lastDay;
  const seventyFiveTogglesOpen = !seventyFiveBeforeFirstDay && !seventyFiveAfterLastDay;
  const mySeventyFiveStatus = user?.id ? seventyFiveStatuses.get(user.id) : undefined;
  // Sorted by current streak, longest as a tiebreak — a ranking-looking
  // order for what's still meant to read as "how's everyone doing," not
  // a competition; there's no place/medal shown, just each person's own
  // two numbers.
  const seventyFiveBoard = participants
    .map((p) => ({ ...p, status: seventyFiveStatuses.get(p.userId) }))
    .sort((a, b) => {
      const streakDiff = (b.status?.currentStreak ?? 0) - (a.status?.currentStreak ?? 0);
      return streakDiff !== 0 ? streakDiff : (b.status?.longestStreak ?? 0) - (a.status?.longestStreak ?? 0);
    });

  // An Accountability list: your items for today, what's ticked, and
  // everyone's streaks (sorted like 75 Day's).
  const myChecklistItems = user?.id ? itemsForUser(checklistItems, user.id, seventyFiveTodayKey) : [];
  const myChecklistDone = user?.id ? doneItemIds(checklistCheckins, user.id, seventyFiveTodayKey) : new Set<string>();
  const myPersonalLine = user?.id ? checklistItems.find((i) => i.ownerId === user.id) ?? null : null;
  const myChecklistStatus = user?.id ? checklistStatuses.get(user.id) : undefined;
  const checklistBoard = participants
    .map((p) => {
      const items = itemsForUser(checklistItems, p.userId, seventyFiveTodayKey);
      const done = doneItemIds(checklistCheckins, p.userId, seventyFiveTodayKey);
      return {
        ...p,
        status: checklistStatuses.get(p.userId),
        todayDone: items.filter((i) => done.has(i.id)).length,
        todayTotal: items.length,
      };
    })
    .sort((a, b) => {
      const streakDiff = (b.status?.currentStreak ?? 0) - (a.status?.currentStreak ?? 0);
      if (streakDiff !== 0) return streakDiff;
      const completeDiff = (b.status?.completeDays ?? 0) - (a.status?.completeDays ?? 0);
      return completeDiff !== 0 ? completeDiff : b.todayDone - a.todayDone;
    });

  // Where everyone stands, for the trash-talk taunts with numbers in them
  // ("I'm 4,200 steps ahead of Casey"). Tic-Tac-Go has no single number.
  const trashTalkBoard: { standings: Standing[] | null; unit: TauntUnit | null } =
    challenge.kind === 'tictacgo' ||
    challenge.kind === 'rally' ||
    challenge.kind === 'soccer' ||
    challenge.kind === 'cricket' ||
    challenge.kind === 'baseball' ||
    challenge.kind === 'hoops' ||
    challenge.kind === 'horse' ||
    challenge.kind === 'golf' ||
    challenge.kind === 'derby' ||
    challenge.kind === 'shootout' ||
    challenge.kind === 'football' ||
    challenge.kind === 'bowling' ||
    challenge.kind === 'ramproll' ||
    challenge.kind === 'puttputt' ||
    challenge.kind === 'pinball' ||
    challenge.kind === 'range' ||
    challenge.kind === 'breakaway' ||
    challenge.kind === 'nets' ||
    challenge.kind === 'threept' ||
    challenge.kind === 'dunk' ||
    challenge.kind === 'craps' ||
    challenge.kind === 'bout' ||
    challenge.kind === 'titlebout' ||
    challenge.kind === 'roulette' ||
    challenge.kind === 'slots' ||
    challenge.kind === 'longshot' ||
    challenge.kind === 'bullseye' ||
    challenge.kind === 'chess'
      ? { standings: null, unit: null }
      : challenge.kind === 'bingo'
        ? isHound
          ? {
              standings: houndBoard.map((h) => ({ userId: h.userId, name: personFor(h.userId)?.name ?? 'Someone', value: h.squaresMarked })),
              unit: 'squares',
            }
          : { standings: bingoBoardRows.map((r) => ({ userId: r.userId, name: r.name, value: r.squaresFilled })), unit: 'squares' }
        : challenge.kind === 'seventyfive'
          ? {
              standings: seventyFiveBoard.map((r) => ({ userId: r.userId, name: r.name, value: r.status?.currentStreak ?? 0 })),
              unit: 'days',
            }
          : challenge.kind === 'checklist'
          ? {
              standings: checklistBoard.map((r) => ({ userId: r.userId, name: r.name, value: r.status?.currentStreak ?? 0 })),
              unit: 'days',
            }
          : {
              standings: board
                .filter((r) => !r.isBot)
                .map((r) => ({ userId: r.userId, name: r.name, value: scoredByDistance ? r.totalDistanceMi : r.totalSteps })),
              unit: scoredByDistance ? 'mi' : 'steps',
            };

  // Days left in the Hunted's head start, for the leaderboard note below
  // — 0 once it's run out or this hunt never had one.
  const headStartDaysLeft = computeHeadStartDaysLeft(challenge);

  // Once the head start has run out, whatever the Hunter logged during
  // it stops counting toward catching up (see huntEffectiveMetric) —
  // the Hunter's own leaderboard row already shows that credited number
  // now, not their raw total (see board.map below), so this doesn't
  // need to spell out a second, bigger number nobody on this screen can
  // actually see anymore — just why the Hunter's own number might read
  // lower than they'd expect from their real day.
  const hunterRow = board.find((r) => r.role === 'hunter');
  const formatMetric = (value: number) =>
    scoredByDistance ? fmtDist(value) : `${Math.round(value).toLocaleString()} ${stepsWord(challenge)}`;
  const hunterEffectiveNote =
    challenge.kind === 'hunt' && !!challenge.headStartDays && headStartDaysLeft === 0 && hunterRow
      ? `Head start credit applied — steps the ${labels.hunter} logged before it ended don't count toward catching up.`
      : null;
  // Chase on its scene (0182): the Chaser's effective total
  // (huntEffectiveMetric, the same number catches use) against each Fox's.
  // A Fox's progress in the head start isn't stored, so it's estimated
  // from their pace; pace is per day since the head start ended. Caught
  // is withHuntCatches' 'zombie', so the cards never disagree with it.
  const huntRace = (() => {
    if (challenge.kind !== 'hunt' || !hunterRow) return null;
    const elapsed = Math.max(0, daysElapsedFraction(challenge));
    const hs = challenge.headStartDays ?? 0;
    const since = Math.max(0.5, elapsed - hs);
    const metric = (r: (typeof board)[number]) => (scoredByDistance ? r.totalDistanceMi : r.totalSteps);
    const chaserTotal = huntEffectiveMetric(hunterRow, sortBy);
    // Where everyone was when today began: the board rebuilt from
    // yesterday's totals, like the movement arrows above.
    let prevById: Map<string, number> | null = null;
    if (yesterdayLeaderboard) {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const prev = buildBoard(
        participants,
        yesterdayLeaderboard,
        bots,
        daysElapsedFraction(challenge, startOfToday),
        sortBy,
        challenge,
        headStartLeaderboard,
      );
      prevById = new Map(prev.map((r) => [r.userId, r.role === 'hunter' ? huntEffectiveMetric(r, sortBy) : metric(r)]));
    }
    const chaser: HuntRunner = {
      id: hunterRow.userId,
      name: hunterRow.name,
      hound: houndFromCode(raceHounds.get(hunterRow.userId)),
      me: hunterRow.userId === user?.id,
      total: chaserTotal,
      headStart: 0,
      pace: chaserTotal / since,
      todayStart: prevById ? Math.min(chaserTotal, prevById.get(hunterRow.userId) ?? 0) : null,
    };
    const foxes: HuntRunner[] = board
      .filter((r) => r.role === 'hunted' || r.role === 'zombie')
      .map((r) => {
        const total = metric(r);
        const early = elapsed > 0 ? total * Math.min(1, hs / elapsed) : 0;
        return {
          id: r.userId,
          name: r.name,
          hound: houndFromCode(raceHounds.get(r.userId)),
          me: r.userId === user?.id,
          total,
          headStart: early,
          pace: (total - early) / since,
          todayStart: prevById ? Math.min(total, prevById.get(r.userId) ?? 0) : null,
          out: r.role === 'zombie',
        };
      });
    return {
      chaser,
      foxes,
      unit: (scoredByDistance ? 'mi' : 'steps') as 'mi' | 'steps',
      day: Math.min(challenge.durationDays, Math.floor(elapsed) + 1),
    };
  })();

  // Same org-vs-global partition CreateScreen's own friend picker
  // applies at creation time (see friends/eligibility.ts) — an org
  // challenge only ever gets more of that org's own members invited
  // into it later, and a global one only ever gets people outside
  // whichever org is relevant here. That "relevant org" is the
  // challenge's own for an org challenge (whoever's inviting, it stays
  // that org's challenge), or the inviter's own org for a global one
  // (matching CreateScreen's own "global excludes my org" rule) —
  // falling back to no restriction at all when neither exists, same as
  // someone with no org sees in the wizard.
  const challengeOrgId = challenge?.organizationId ?? null;
  const orgIdForEligibility = challengeOrgId ?? user?.organizationId ?? null;
  const invitableFriends = friends.filter(
    (f) =>
      f.status === 'accepted' &&
      !participants.some((p) => p.userId === f.userId) &&
      (!orgIdForEligibility || friendEligible(f, challengeOrgId ? 'org' : 'global', orgIdForEligibility)),
  );
  // Case-insensitive substring match, applied after the eligibility
  // filter above — this narrows an already-invitable list down further,
  // it never brings back someone who's already in the challenge.
  // Same window inviteFriendToChallenge/acceptChallengeInvite enforce
  // server-side (see supabaseChallenges.ts and inviteWindowClosed's own
  // comment) — this is just what keeps the inviter from sending a doomed
  // invite in the first place.
  const inviteLocked = inviteWindowClosed(challenge);

  // A distance pool isn't ranked at all — everyone's steps or miles
  // (whichever unit its creator picked — see CreateScreen.tsx's "Group
  // target" picker) add up toward one shared target, so this reads as
  // the group's combined progress rather than who's ahead of whom. A
  // 'tag' game reuses this exact same field for its own shared target
  // (see 0045_tag_game_state.sql) — unlike a distance pool, reaching it
  // actually ends the game (isChallengeFinished/tagGroupGoalMet in
  // board.ts), not just a cosmetic badge.
  // A goal for each person (0304) isn't the group's: MilesCard shows it.
  const distanceGoal =
    challenge.kind === 'distance' && challenge.distancePerPerson
      ? null
      : challenge.kind === 'distance' || challenge.kind === 'tag'
      ? challenge.distanceGoalUnit === 'steps'
        ? challenge.distanceGoalSteps
        : challenge.distanceGoalMi
      : null;
  const groupTotal = board.reduce(
    (sum, r) => sum + (challenge.distanceGoalUnit === 'steps' ? r.totalSteps : r.totalDistanceMi),
    0,
  );
  const goalMet = !!distanceGoal && groupTotal >= distanceGoal;
  // Hoops' overtime and H-O-R-S-E's last day play after ends_at, so those
  // two are over only once the server says final.
  const gameStillOn =
    (challenge.kind === 'hoops' && !!hoopsGame && hoopsGame.status !== 'final') ||
    (challenge.kind === 'horse' && !!horseGame && horseGame.status !== 'final') ||
    (challenge.kind === 'golf' && !!golfGame && golfGame.status !== 'final');
  const finished = isChallengeFinished(challenge, board) && !gameStillOn;
  // Tic-Tac-Go can end well before its clock does — three in a row, or a
  // full board — so "over" for the wrap-up card below also reads the
  // game's own status.
  const wrappedUp =
    finished ||
    (challenge.kind === 'tictacgo' && (tttGame?.status === 'won' || tttGame?.status === 'draw')) ||
    (challenge.kind === 'rally' && (rallyGame?.status === 'won' || rallyGame?.status === 'draw')) ||
    (challenge.kind === 'soccer' && soccerGame?.status === 'final') ||
    (challenge.kind === 'cricket' && cricketGame?.status === 'final') ||
    (challenge.kind === 'baseball' && baseball.game?.status === 'final') ||
    (challenge.kind === 'hoops' && hoopsGame?.status === 'final') ||
    (challenge.kind === 'horse' && horseGame?.status === 'final') ||
    (challenge.kind === 'golf' && golfGame?.status === 'final') ||
    (challenge.kind === 'bout' && boutLive?.status === 'final');

  // How this challenge went for the viewer, for the wrap-up card's line
  // and the Share message — each kind reads its own outcome (see
  // shareResult.ts). null when there's nothing honest to say (the viewer
  // isn't on the board at all).
  const myOutcome = ((): ResultOutcome | null => {
    const me = user?.id;
    if (!me) return null;
    switch (challenge.kind) {
      case 'steps':
      case 'hunt': {
        const idx = board.findIndex((r) => r.userId === me);
        if (idx < 0) return null;
        const mine = board[idx];
        if (challenge.kind === 'hunt') {
          const hunted = board.filter((r) => r.role === 'hunted' || r.role === 'zombie');
          if (mine.role === 'hunter') {
            return { type: 'hunter', caught: hunted.filter((r) => r.role === 'zombie').length, of: hunted.length };
          }
          return { type: 'hunted', caught: mine.role === 'zombie' };
        }
        const metric = scoredByDistance
          ? fmtDist(mine.totalDistanceMi)
          : `${mine.totalSteps.toLocaleString()} ${stepsWord(challenge)}`;
        return { type: 'ranked', rank: idx + 1, of: board.length, metric };
      }
      case 'streak': {
        const st = streakStatuses.get(me);
        if (!st) return null;
        return { type: 'streak', survived: st.eliminatedOnDay === null, days: st.streakDays };
      }
      case 'journey': {
        const idx = board.findIndex((r) => r.userId === me);
        if (idx < 0) return null;
        const mine = board[idx];
        return {
          type: 'journey',
          rank: idx + 1,
          of: board.length,
          miles: fmtDist(mine.totalDistanceMi),
          finished: !!challenge.distanceGoalMi && mine.totalDistanceMi >= challenge.distanceGoalMi,
          courseName: courseById(challenge.courseId ?? '')?.name ?? 'course',
        };
      }
      case 'bingo': {
        if (isHound) {
          const h = houndBoard.find((x) => x.userId === me);
          if (!h) return null;
          return {
            type: 'bingo',
            filled: h.squaresMarked,
            total: h.card.filter((c) => c !== 'free').length,
            blackout: h.blackout,
            place: h.place,
          };
        }
        const card = bingoCards.get(me);
        if (!card) return null;
        return { type: 'bingo', filled: card.squaresFilled, total: BINGO_SQUARE_COUNT, blackout: card.blackout };
      }
      case 'distance':
        return {
          type: 'pool',
          total: challenge.distanceGoalUnit === 'steps' ? `${groupTotal.toLocaleString()} steps` : fmtDist(groupTotal),
          goalMet,
        };
      case 'tag':
        return { type: 'tag', goalMet };
      case 'seventyfive':
        return {
          type: 'seventyfive',
          longestStreak: seventyFiveStatuses.get(me)?.longestStreak ?? 0,
          days: challenge.durationDays,
        };
      case 'checklist':
        return {
          type: 'checklist',
          completeDays: checklistStatuses.get(me)?.completeDays ?? 0,
          longestStreak: checklistStatuses.get(me)?.longestStreak ?? 0,
          days: challenge.durationDays,
        };
      case 'houndopoly': {
        if (!houndopoly) return null;
        const worths = houndopoly.players
          .map((p) => ({ userId: p.userId, worth: houndopolyNetWorth(p, houndopoly.deeds) }))
          .sort((a, b) => b.worth - a.worth);
        const at = worths.findIndex((w) => w.userId === me);
        if (at < 0) return null;
        return { type: 'houndopoly', rank: at + 1, of: worths.length, worth: worths[at].worth };
      }
      case 'rally': {
        if (!rallyGame || (rallyGame.status !== 'won' && rallyGame.status !== 'draw')) return null;
        const myTeam = rallyTeamOf(rallyGame, me);
        if (!myTeam) return null;
        const mine = myTeam === 'a' ? rallyGame.gamesA : rallyGame.gamesB;
        const theirs = myTeam === 'a' ? rallyGame.gamesB : rallyGame.gamesA;
        return {
          type: 'rally',
          result: rallyGame.status === 'draw' ? 'draw' : rallyGame.winnerTeam === myTeam ? 'won' : 'lost',
          games: `${mine}–${theirs}`,
        };
      }
      case 'cricket': {
        if (!cricketGame || cricketGame.status !== 'final') return null;
        const side = cricketTeamOf(cricketGame, me);
        if (!side) return null;
        const line = cricketResultLine(cricketGame, [], me);
        const won = cricketGame.winnerTeam === side;
        const how =
          cricketGame.result === 'defended' ? line.replace(/^.* won /, '').replace(/\.$/, '') : won ? 'chasing it down' : 'to their chase';
        return {
          type: 'cricket',
          result: cricketGame.result === 'tie' ? 'tie' : won ? 'won' : 'lost',
          how,
        };
      }
      case 'hoops': {
        const g = hoopsGame;
        if (!g || g.status !== 'final') return null;
        const mine = g.players.find((p) => p.id === g.me)?.team;
        if (!mine) return null;
        const theirs = mine === 'home' ? 'away' : 'home';
        return { type: 'hoops', result: g.winner == null ? 'tie' : g.winner === mine ? 'won' : 'lost', score: `${g.teams[mine].score}–${g.teams[theirs].score}` };
      }
      case 'horse': {
        const g = horseGame;
        if (!g || g.status !== 'final' || !g.me) return null;
        const mine = g.players.find((p) => p.userId === g.me);
        const theirs = g.players.find((p) => p.userId !== g.me);
        if (!mine || !theirs) return null;
        return { type: 'horse', result: g.winner == null ? 'tie' : g.winner === g.me ? 'won' : 'lost', word: g.word, mine: mine.letters, theirs: theirs.letters };
      }
      case 'golf': {
        const g = golfGame;
        if (!g || g.status !== 'final' || !g.me) return null;
        const mine = g.players.find((p) => p.userId === g.me);
        if (!mine) return null;
        const tied = !g.winner && g.players.length > 1;
        // Stroke play among three or more: where you finished (a tie
        // shares the place).
        const place = g.format === 'stroke' && g.players.length >= 3 ? 1 + g.players.filter((p) => p.total < mine.total).length : undefined;
        return {
          type: 'golf',
          result: g.winner === g.me || (g.players.length === 1 && !g.winner) ? 'won' : tied ? 'tie' : 'lost',
          score: `${toParText(mine.toPar)} (${mine.total})`,
          course: g.course.name || golfCourseName(g.course.id),
          place,
          of: place ? g.players.length : undefined,
        };
      }
      case 'chess': {
        const g = chessGame;
        if (!g || g.status !== 'final' || !g.me) return null;
        const won = g.result !== 'draw' && (g.result === 'white') === (g.me === 'w');
        const how =
          g.method === 'mate' ? 'by checkmate' : g.method === 'resign' ? 'by resignation' : g.method === 'timeout' ? 'on time' : undefined;
        return { type: 'chess', result: g.result === 'draw' ? 'draw' : won ? 'won' : 'lost', how };
      }
      case 'bullseye': {
        const g = bullseye;
        if (!g || !g.me.joined || g.me.arrows === 0) return null;
        return { type: 'ranked', rank: g.me.rank, of: g.players, metric: `${g.me.points} points` };
      }
      case 'longshot': {
        const g = longshot;
        if (!g || !g.me.joined || g.me.shots === 0) return null;
        return { type: 'ranked', rank: g.me.rank, of: g.players, metric: `${g.me.points} points` };
      }
      case 'slots': {
        const g = slots;
        if (!g || !g.me.joined || g.me.presses === 0) return null;
        return { type: 'ranked', rank: g.me.rank, of: g.players, metric: `${g.me.coins.toLocaleString('en-US')} Paw Coins` };
      }
      case 'roulette': {
        const g = roulette;
        const mine = g?.board.find((r) => r.userId === me);
        if (!g || !mine) return null;
        return { type: 'ranked', rank: 1 + g.board.filter((r) => r.banked > mine.banked).length, of: g.board.length, metric: `${mine.banked} points banked` };
      }
      case 'bout': {
        const b = boutLive;
        if (!b || b.status !== 'final') return null;
        const t = b.card.reduce((x, r) => ({ m: x.m + r.mine, o: x.o + r.theirs }), { m: 0, o: 0 });
        const opp = b.opponent?.name.split(' ')[0] ?? 'them';
        return {
          type: 'bout',
          result: b.method === 'draw' || !b.winner ? 'draw' : b.winner === b.me ? 'won' : 'lost',
          how: b.method === 'ko' ? `by KO in round ${b.koRound}` : `against ${opp} on the cards`,
          cards: `${t.m}–${t.o}`,
        };
      }
      case 'baseball': {
        const g = baseball.game;
        if (!g || g.status !== 'final') return null;
        const side = baseballTeamOf(g, me);
        if (!side) return null;
        const us = side === 'a' ? g.runsA : g.runsB;
        const them = side === 'a' ? g.runsB : g.runsA;
        return { type: 'baseball', result: g.winnerTeam == null ? 'tie' : g.winnerTeam === side ? 'won' : 'lost', score: `${us}–${them}` };
      }
      case 'soccer': {
        if (!soccerGame || soccerGame.status !== 'final') return null;
        const myTeam = soccerTeamOf(soccerGame, me);
        if (!myTeam) return null;
        const us = myTeam === 'a' ? soccerGame.goalsA : soccerGame.goalsB;
        const them = myTeam === 'a' ? soccerGame.goalsB : soccerGame.goalsA;
        return {
          type: 'soccer',
          result: soccerGame.winnerTeam == null ? 'draw' : soccerGame.winnerTeam === myTeam ? 'won' : 'lost',
          score: `${us}–${them}`,
        };
      }
      case 'tictacgo':
        if (!tttGame || (tttGame.status !== 'won' && tttGame.status !== 'draw')) return null;
        return {
          type: 'tictacgo',
          result: tttGame.status === 'draw' ? 'draw' : tttGame.winnerUserId === me ? 'won' : 'lost',
        };
      default:
        return null;
    }
  })();
  const myResultLine = myOutcome ? resultLine(challenge.name, myOutcome, labels) : null;
  // The game's own picture for the share card (the court, the pitch, the
  // board), for the games that have one; the rest share your hound alone.
  const sharePeople = [...participants, ...bots.map(botToParticipant)];
  const shareVisual: React.ReactNode =
    challenge.kind === 'hoops' && hoopsGame ? (
      <HoopsCourt game={hoopsGame} compact />
    ) : challenge.kind === 'horse' && horseGame ? (
      <>
        <HorseBoard game={horseGame} />
        <HoopsCourt game={horseCourt(horseGame)} compact />
      </>
    ) : challenge.kind === 'soccer' && soccerGame ? (
      <>
        <SoccerScore game={soccerGame} people={sharePeople} userId={user?.id} days={challenge.durationDays} compact />
        <SoccerPitch game={soccerGame} people={sharePeople} userId={user?.id} compact />
      </>
    ) : challenge.kind === 'rally' && rallyGame ? (
      <>
        <RallyScore game={rallyGame} people={sharePeople} userId={user?.id} compact />
        <RallyCourt game={rallyGame} people={sharePeople} userId={user?.id} compact />
      </>
    ) : challenge.kind === 'cricket' && cricketGame ? (
      <>
        <CricketScore game={cricketGame} people={sharePeople} userId={user?.id} compact />
        <CricketGround game={cricketGame} onStrike={null} people={sharePeople} userId={user?.id} compact />
      </>
    ) : challenge.kind === 'tictacgo' && tttGame ? (
      <TicTacGoBoard game={tttGame} compact />
    ) : challenge.kind === 'chess' && chessGame && chessGame.status === 'final' ? (
      // The final position, from the viewer's side (0244), sized to the
      // share card's frame (250 high).
      <View style={{ alignItems: 'center' }}>
        <ChessBoardPicture
          fen={chessGame.fen}
          me={chessGame.me === 'b' ? 'b' : 'w'}
          last={chessGame.history.slice(-1)[0] ?? null}
          inCheck={chessGame.method === 'mate'}
          width={256}
        />
      </View>
    ) : challenge.kind === 'baseball' && baseball.game ? (
      <>
        <BaseballLineScore game={baseball.game} innings={baseball.innings} people={sharePeople} userId={user?.id} />
        <BaseballField
          game={baseball.game}
          people={sharePeople}
          userId={user?.id}
          moment={{ battingTeam: baseballAwayTeam(baseball.game), onFirst: null, onSecond: null, onThird: null }}
          compact
        />
      </>
    ) : null;

  // Golf stroke play among three or more: the podium for the share card
  // (it shows only when you're on it).
  const sharePodium: SharePodiumSpot[] | null =
    challenge.kind === 'golf' && !isGlobal && golfGame && golfGame.status === 'final' && golfGame.format === 'stroke' && golfGame.players.length >= 3
      ? golfGame.players.map((p) => ({
          place: 1 + golfGame.players.filter((q) => q.total < p.total).length,
          name: p.name,
          initials: p.initials,
          iconId: p.iconId,
          score: toParText(p.toPar),
          me: p.userId === golfGame.me,
        }))
      : null;

  // Shares the result as a picture (ShareSheet), with the same line.
  const shareResult = () => {
    if (myResultLine) setSharingResult(true);
  };

  const startRematch = () => {
    if (!user?.id) return;
    const draft = buildRematchDraft({ challenge, participants, bots, friends, myUserId: user.id });
    onRematch(challenge.kind === 'chess' && chessGame?.bot ? { ...draft, chessBot: chessGame.bot } : draft);
  };

  // Game of Tag's own status. tagMinutesLeft floors at 0 rather than
  // going negative once a round's genuinely stalled past its limit —
  // load()'s own settleTagTimeout call already resolves that on the
  // very next load, so this only ever reads low-but-not-negative for
  // the brief window between the clock running out and this screen
  // next refreshing.
  const tagMinutesLeft = tagRound
    ? Math.max(0, Math.ceil(tagRoundMinutes(challenge) - (now - new Date(tagRound.roundStartedAt).getTime()) / 60_000))
    : 0;
  // A player's total in the challenge's unit, from the board already
  // loaded here.
  const tagMemberTotal = (userId: string) => {
    const row = board.find((r) => r.userId === userId);
    if (!row) return 0;
    return challenge.distanceGoalUnit === 'steps' ? row.totalSteps : row.totalDistanceMi;
  };
  // Each round counts from its start (0168): a player's steps in the
  // round are their total now minus their total at the reset.
  const tagGain = (userId: string) => (tagRound ? tagRoundGain(tagRound, userId, tagMemberTotal(userId)) : 0);

  // A finished tag game's recap — no ranking (see 0045_tag_game_state.sql's
  // own "deliberately anti-competitive" note), just each participant's own
  // three counts. Kept in tagMembers' own order rather than sorted by any
  // of these numbers, so this doesn't read as a leaderboard by another name.
  const tagStatsById = computeTagStats(tagEvents);
  const tagRecapRows = tagMembers.map((m) => ({
    userId: m.userId,
    name: m.name,
    initials: m.initials,
    frameId: m.frameId,
    backgroundId: m.backgroundId,
    iconId: m.iconId,
    stats: tagStatsById.get(m.userId) ?? { timesIt: 0, timesTagged: 0, tagsMade: 0 },
  }));

  return (
    <StepsWordProvider counts={challenge.counts === 'move' ? 'move' : 'steps'}>
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
    {sharingInvite && community?.code && (
      <ShareSheet
        content={{
          kind: 'invite',
          name: challenge.name,
          code: community.code,
          description: community.description,
          line: `${CHALLENGE_TYPES.find((t) => t.id === challenge.kind)?.name ?? 'Challenge'} · ${challenge.durationDays} days · starts ${new Date(
            challenge.startsAt,
          ).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
        }}
        onClose={() => setSharingInvite(false)}
      />
    )}
    {sharingResult && myOutcome && myResultLine && (
      <ShareSheet
        content={{ kind: 'challenge', name: challenge.name, outcome: myOutcome, line: myResultLine, visual: shareVisual, podium: sharePodium }}
        onClose={() => setSharingResult(false)}
      />
    )}
    {/* The Hound Open's and the Derby's own Share: your finish, on the
        podium when you're top 3. */}
    {boardShare && <ShareSheet content={boardShare} onClose={() => setBoardShare(null)} />}
    {/* Talk's message box sits at the bottom of the page: on iOS this
        makes room for the keyboard and scrolls whatever field you're
        typing in back above it, instead of leaving it underneath. */}
    {/* Offline (0271): this challenge as last loaded. */}
    <OfflineStrip cacheKeys={[`ch:${challengeId}`, `ch:${challengeId}:people`, `ch:${challengeId}:board:all`]} />
    <PinnedActionProvider value={setPinnedAction}>
    <ScrollView
      ref={pageRef}
      contentContainerStyle={[styles.container, pinnedAction && tab === 'board' ? { paddingBottom: PINNED_ACTION_SPACE + 48 } : null]}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      scrollEnabled={!scrollLocked}
    >
      <BackRow label="Back" onBack={onBack} />

      {onOpenClub && onRunClubGame && (
        <ClubGameStrip
          challengeId={challenge.id}
          kind={challenge.kind}
          name={challenge.name}
          days={challenge.durationDays}
          over={new Date(challenge.endsAt) <= new Date()}
          onOpenClub={onOpenClub}
          onRunAgain={onRunClubGame}
        />
      )}

      <View style={styles.headerRow}>
        {/* It was a hidden way home; the house in the Back row is the way now. */}
        <View style={[styles.headerIcon, { backgroundColor: typeDef?.tint ?? TINT_N }]}>
          <Icon size={22} color={typeDef?.iconColor ?? '#e9e9ed'} weight={challenge.kind === 'hunt' ? 'fill' : 'regular'} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[text.h2, { fontSize: 24 }]}>{challenge.name}</Text>
          {/* Picture first (Steve, Dec 2026): the day and a bar, no tag
              repeating the game's name (the icon says it); a Chase or a
              Distance keeps its kind, which the name may not. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {(challenge.kind === 'hunt' || challenge.kind === 'distance') && (
              <Tag label={challenge.kind === 'hunt' ? huntKindName() : distanceKindLabel(challenge, typeDef?.name ?? challenge.kind)} variant={challenge.kind === 'hunt' ? 'accent' : 'neutral'} />
            )}
            <Text style={styles.headerMeta}>{dayLabel}</Text>
            {challenge.counts === 'move' && (
              <Pressable
                onPress={() => setMoveNoteOpen((o) => !o)}
                hitSlop={8}
                style={styles.moveChip}
                accessibilityRole="button"
                accessibilityLabel="Counts Move points: what that means"
                accessibilityState={{ expanded: moveNoteOpen }}
              >
                <Text style={styles.moveChipText}>Move points</Text>
                <InfoIcon size={12} color="#1f9e6a" weight="bold" />
              </Pressable>
            )}
          </View>
          {started && challenge.durationDays > 1 && <DayBar day={Math.min(daysElapsed, challenge.durationDays)} days={challenge.durationDays} />}
        </View>
        {/* Pin to Today, from the header on every tab (Steve, Nov 2026: the
            switch at the bottom of Details was too hard to find). Filled
            when this is the one on Today. */}
        <Pressable
          onPress={() => (togglingHighlight ? undefined : toggleHighlight(!myHighlighted))}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={myHighlighted ? 'Unpin from Today' : 'Pin to Today'}
          accessibilityState={{ selected: myHighlighted }}
          style={[styles.pinButton, myHighlighted && { backgroundColor: withAlpha(colors.accent, 0.16) }]}
        >
          <PushPinIcon size={20} color={colors.accent} weight={myHighlighted ? 'fill' : 'regular'} />
        </Pressable>
        <Pressable
          onPress={() => {
            Keyboard.dismiss();
            setTab('details');
          }}
          hitSlop={10}
          accessibilityLabel="Details"
        >
          <InfoIcon size={22} color={colors.accent} />
        </Pressable>
      </View>

      {/* The Hound Open shows its sponsor in its own board ("presented by", the prizes). */}
      {sponsor && !((challenge.kind === 'golf' || challenge.kind === 'derby' || challenge.kind === 'shootout') && isGlobal && (sponsor.presented || sponsor.prizes)) && (
        <SponsorBanner challengeId={challengeId} sponsor={sponsor} />
      )}
      {moveNoteOpen && <MoveChallengeNote challenge={challenge} />}

      <SegmentedControl
        options={[
          { value: 'board', label: 'Board' },
          { value: 'talk', label: 'Talk' },
          { value: 'details', label: 'Details' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'board' && (
        <>
          {/* First visit to a Tag or Chase: a one-line pointer to the rules in
              Details, instead of a card above the board. */}
          {((showTagExplainer && challenge.kind === 'tag') || (showChaseExplainer && challenge.kind === 'hunt')) && (
            <Pressable
              style={styles.rulesHint}
              onPress={() => {
                if (challenge.kind === 'tag') dismissTagExplainer();
                else dismissChaseExplainer();
                Keyboard.dismiss();
                setTab('details');
              }}
            >
              <InfoIcon size={16} color={colors.accent} weight="fill" />
              <Text style={styles.rulesHintText}>
                New to {challenge.kind === 'tag' ? 'Game of Tag' : huntKindName()}? See how it works
              </Text>
              <CaretRightIcon size={14} color={withAlpha(colors.text, 0.5)} />
            </Pressable>
          )}

          {wrappedUp && (
            <Card style={styles.wrapCard} elevated={false}>
              <Text style={text.h4}>That&rsquo;s a wrap</Text>
              {myResultLine && <Text style={styles.wrapLine}>{myResultLine}</Text>}
              <View style={styles.wrapActions}>
                <Button
                  label="Rematch"
                  variant="primary"
                  small
                  icon={<ArrowsClockwiseIcon size={14} color={colors.accent} />}
                  onPress={startRematch}
                />
                {myResultLine && (
                  <Button
                    label="Share result"
                    small
                    icon={<ShareNetworkIcon size={14} color={colors.text} />}
                    onPress={shareResult}
                  />
                )}
              </View>
            </Card>
          )}

          {/* The sponsor's own prizes (0391): what's up for grabs, then your code once it ends. */}
          {isGlobal && (
            <SponsorPrizesCard challengeId={challengeId} sponsor={sponsor} challengeName={challenge.name} startsAt={challenge.startsAt} endsAt={challenge.endsAt} />
          )}

          <ChallengePotCard
            challengeId={challengeId}
            isGlobal={isGlobal}
            names={new Map(participants.map((p) => [p.userId, p.name]))}
            myUserId={user?.id ?? null}
            currencyName={currencyName}
            allPrizes={
              challenge.kind === 'derby' && derbyPrizes
                ? derbyPrizeRows(derbyPrizes, currencyName)
                : challenge.kind === 'shootout' && shootoutPrizes
                  ? shootoutPrizeRows(shootoutPrizes, currencyName)
                  : challenge.kind === 'football' && footballPrizes
                  ? footballPrizeRows(footballPrizes, currencyName)
                  : challenge.kind === 'bowling' && lanesPrizes
                  ? lanesPrizeRows(lanesPrizes, currencyName)
                  : challenge.kind === 'ramproll' && rampPrizes
                  ? rampPrizeRows(rampPrizes, currencyName)
                  : challenge.kind === 'puttputt' && puttHasPrizes(puttPrizes) && puttPrizes
                  ? puttPrizeRows(puttPrizes, currencyName)
                  : challenge.kind === 'pinball' && pinballPrizes && pinballHasPrizes(pinballPrizes.p)
                  ? pinballPrizeRows(pinballPrizes.p, currencyName, pinballPrizes.jackpot)
                  : challenge.kind === 'range' && rangePrizes && (rangePrizes.places.some((n) => n > 0) || rangePrizes.top10 > 0)
                  ? rangePrizeRows(rangePrizes, currencyName)
                  : challenge.kind === 'breakaway' && bkPrizes
                  ? bkPrizeRows(bkPrizes, currencyName)
                  : challenge.kind === 'nets' && netsPrizes
                  ? netsPrizeRows(netsPrizes, currencyName)
                  : challenge.kind === 'threept' && threePtPrizes
                  ? threePtPrizeRows(threePtPrizes, currencyName)
                  : challenge.kind === 'dunk' && dunkPrizes && (dunkPrizes.places.some((n) => n > 0) || dunkPrizes.top10 > 0)
                  ? dunkPrizeRows(dunkPrizes, currencyName)
                  : challenge.kind === 'craps' && crapsPrizes && (crapsPrizes.places.some((n) => n > 0) || crapsPrizes.top10 > 0)
                  ? crapsPrizeRows(crapsPrizes, currencyName)
                  : challenge.kind === 'titlebout' && titleBout
                    ? titlePrizeRows(titleBout.prizes, titleBout.pickBones, currencyName)
                    : null
            }
            allPrizesNote={
              challenge.kind === 'derby'
                ? 'Ties share the places they cover; ties at the top go to the longest home run. Paid by Hound when the Derby ends.'
                : challenge.kind === 'shootout'
                  ? 'Ties on goals go to the best conversion; ties after that share the places they cover. Paid by Hound when the Shootout ends.'
                  : challenge.kind === 'football'
                  ? 'Ties share the places they cover. The longest Breakaway run of the game wins its own prize. Paid by Hound when it ends.'
                  : challenge.kind === 'bowling' || challenge.kind === 'ramproll'
                  ? 'Ties share the places they cover. The high game of the week wins its own prize. Paid by Hound when it ends.'
                  : challenge.kind === 'pinball'
                  ? 'The days add up; ties go to the best ball, then share the places they cover. Every Jackpot pays its own prize. Paid by Hound when it ends.'
                  : challenge.kind === 'range'
                  ? 'The days add up; ties go to the best day, then share the places they cover. Paid by Hound when it ends.'
                  : challenge.kind === 'puttputt'
                  ? 'Lowest to par wins; at the end every hole you haven’t finished counts 6. Ties share the places they cover, and every hole in one pays its own prize. Paid by Hound when it ends.'
                  : challenge.kind === 'breakaway'
                  ? 'Each day counts your best run (its yards, +20 a touchdown) and the most over the days wins; ties go to touchdowns, then share the places they cover. Every touchdown pays its own prize. Paid by Hound when it ends.'
                  : challenge.kind === 'nets'
                  ? 'Each day counts your best over and the most over the days wins; ties go to sixes, then share the places they cover. Every six pays its own prize. Paid by Hound when it ends.'
                  : challenge.kind === 'threept'
                  ? 'Each day counts your best round and the most over the days wins; ties go to the best round, then share the places they cover. Paid by Hound when it ends.'
                  : challenge.kind === 'dunk'
                  ? 'Each day counts your best round (its best two dunks) and the most over the days wins; ties go to the best round, then share the places they cover. Paid by Hound when it ends.'
                  : challenge.kind === 'craps'
                  ? 'The most chips won over the game wins; ties share the places they cover. The top 10 also get Paw Coins for the Prize Counter. Paid by Hound when it ends.'
                  : challenge.kind === 'titlebout'
                    ? 'The title fight decides 1st and 2nd; then the ladder, for everyone who fought. Paid by Hound the day after the Title Bout ends.'
                    : undefined
            }
          />

          {challenge.kind === 'journey' &&
            (() => {
              const course = courseById(challenge.courseId ?? '');
              if (!course) return null;
              const courseMi = challenge.distanceGoalMi ?? course.miles;
              const mine = board.find((r) => r.userId === user?.id);
              const myMiles = Math.min(mine?.totalDistanceMi ?? 0, courseMi);
              // The leaders and you, so a crowded course stays readable.
              const shown = board.slice(0, 5);
              if (mine && !shown.includes(mine)) shown.push(mine);
              const people: MapPerson[] = shown.map((r, i) => ({
                id: r.userId,
                miles: Math.min(r.totalDistanceMi, courseMi),
                initials: r.userId === user?.id ? (user?.initials ?? 'Me') : r.initials,
                color: r.userId === user?.id ? colors.accent : JOURNEY_COLORS[i % JOURNEY_COLORS.length],
              }));
              const next = nextStop(course, myMiles);
              const leader = board[0];
              const courseDone = journeyCourseFinished(challenge, board);
              return (
                <Card style={{ gap: 10 }} elevated={false}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={text.h4}>{course.name}</Text>
                    <Text style={styles.footNote}>{course.place}</Text>
                  </View>
                  <View onLayout={(e) => setJourneyMapWidth(Math.round(e.nativeEvent.layout.width))}>
                    {journeyMapWidth > 0 && (
                      <ZoomableJourneyMap
                        course={course}
                        width={journeyMapWidth}
                        height={Math.round(journeyMapWidth * 0.7)}
                        miles={mine ? myMiles : null}
                        people={people}
                        labels="few"
                        onStopPress={(stop) =>
                          setStopCard({ stop, along: myMiles, reached: stop.mi > 0 && stop.mi <= myMiles, celebrate: false, group: false })
                        }
                      />
                    )}
                  </View>
                  {mine && (
                    <>
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                        <Text style={styles.groupTotal}>{formatMiles(myMiles)} {unitShort()}</Text>
                        <Text style={styles.footNote}>of {formatMiles(courseMi)} · you</Text>
                      </View>
                      <ProgressBar pct={Math.min(100, (myMiles / courseMi) * 100)} fillColor={colors.accent} height={6} />
                    </>
                  )}
                  {standing && (
                    <Text style={styles.footNote}>
                      {ordinal(standing.rank)} of {standing.total.toLocaleString()} · {standing.ahead.toLocaleString()} ahead ·{' '}
                      {standing.behind.toLocaleString()} behind
                      {standing.finished > 0 ? ` · ${standing.finished.toLocaleString()} finished` : ''}
                    </Text>
                  )}
                  <Text style={styles.footNote}>
                    {courseDone
                      ? `${leader?.name ?? 'Someone'} reached the end of the course.`
                      : next && mine
                        ? `Next stop: ${next.name}, ${formatMiles(next.mi - myMiles)} ${unitShort()} ahead.${
                            leader && leader.userId !== user?.id ? ` ${leader.name} leads at ${formatMiles(leader.totalDistanceMi)} ${unitShort()}.` : ''
                          }`
                        : leader
                          ? `${leader.name} leads at ${formatMiles(leader.totalDistanceMi)} ${unitShort()}.`
                          : 'Nobody has logged a mile yet.'}
                  </Text>
                </Card>
              );
            })()}

          {/* Walks not reaching Hound (NW1): a walks-only miles challenge you're
              in, with no workout with miles in two weeks. Shows nothing otherwise. */}
          {challenge.kind === 'distance' && challenge.distanceGoalUnit === 'miles' && (
            <WalksMissingCard
              challenge={challenge}
              joined={participants.some((p) => p.userId === user?.id)}
              userId={user?.id}
              onChanged={() => void load().catch(() => {})}
            />
          )}

          {/* Extended distance (0423): you against your goal and the pace, a bar a
              month, everyone against their own goal. It reads the server and
              shows nothing for any other challenge. */}
          {challenge.kind === 'distance' && challenge.distancePerPerson && (
            <ExtendedDistanceCard
              challengeId={challenge.id}
              refreshKey={board.length}
              onState={(on) => setExtendedOn(on ? challenge.id : null)}
              canJoin={isGlobal}
              onJoined={() => void load().catch(() => {})}
              onPerson={togglePerson}
              personActions={(id, name) => renderPersonActions(id, name, false, 0)}
              friendIds={new Set(friends.filter((f) => f.status === 'accepted').map((f) => f.userId))}
              country={countryBoard}
            />
          )}

          {/* A miles challenge (0304): a goal for each person, and miles by hand. */}
          {challenge.kind === 'distance' && challenge.distanceGoalUnit !== 'steps' && (
            <MilesCard challenge={challenge} board={board} userId={user?.id} onChanged={() => void load().catch(() => {})} hideGoals={extendedOn === challenge.id} />
          )}

          {/* A world tour (0402) says the miles on its own card. */}
          {distanceGoal && !(challenge.kind === 'distance' && challenge.distanceGoalUnit === 'miles' && !challenge.distancePerPerson && !challenge.courseId && noWorld !== challenge.id) && (
            <Card style={[{ gap: 10 }, goalMet ? styles.goalMetCard : {}]} elevated={false}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={text.h4}>Group progress</Text>
                {goalMet && (
                  <View style={styles.goalMetBadge}>
                    <CheckCircleIcon size={14} color={colors.green} weight="fill" />
                    <Text style={styles.goalMetLabel}>Goal reached</Text>
                  </View>
                )}
              </View>
              {challenge.kind === 'distance' &&
                challenge.distanceGoalUnit !== 'steps' &&
                (() => {
                  // A pool on a course map: the group's combined miles
                  // along it, from before the start so people can see
                  // where they're headed.
                  const course = courseById(challenge.courseId ?? '');
                  if (!course) return null;
                  const along = Math.min(groupTotal, course.miles);
                  const next = nextStop(course, along);
                  return (
                    <>
                      <View onLayout={(e) => setJourneyMapWidth(Math.round(e.nativeEvent.layout.width))}>
                        {journeyMapWidth > 0 && (
                          <ZoomableJourneyMap
                            course={course}
                            width={journeyMapWidth}
                            height={Math.round(journeyMapWidth * 0.9)}
                            miles={along}
                            labels="few"
                            onStopPress={(stop) =>
                              setStopCard({ stop, along, reached: stop.mi > 0 && stop.mi <= along, celebrate: false, group: true })
                            }
                          />
                        )}
                      </View>
                      <Text style={styles.footNote}>Tap a stop for its postcard.</Text>
                      <Text style={styles.footNote}>
                        {along >= course.miles
                          ? `The group has walked the whole ${course.name}.`
                          : next
                            ? `${course.name}, ${course.place}. Next stop: ${next.name}, ${formatMiles(next.mi - along)} ${unitShort()} ahead.`
                            : `${course.name}, ${course.place}.`}
                      </Text>
                    </>
                  );
                })()}
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <Text style={styles.groupTotal}>
                  {challenge.distanceGoalUnit === 'steps' ? groupTotal.toLocaleString() : fmtDist(groupTotal)}
                </Text>
                <Text style={styles.footNote}>
                  of {challenge.distanceGoalUnit === 'steps' ? distanceGoal.toLocaleString() : fmtDist(distanceGoal, { whole: true })} goal
                </Text>
              </View>
              <ProgressBar
                pct={Math.min(100, (groupTotal / distanceGoal) * 100)}
                fillColor={goalMet ? colors.green : colors.accent}
                height={6}
              />
              <Text style={styles.footNote}>
                {goalMet
                  ? challenge.kind === 'tag'
                    ? 'The group hit its target. This game is over.'
                    : 'The group hit its target.'
                  : 'Everyone’s total counts toward this goal.'}
              </Text>
            </Card>
          )}

          {challenge.kind === 'tag' && challenge.tagMode !== 'chase' && finished && (
            <Card style={{ gap: 12 }} elevated={false}>
              <Text style={text.h4}>Tag recap</Text>
              <Text style={styles.footNote}>
                Game of Tag isn&rsquo;t ranked. Here&rsquo;s how it went.
              </Text>
              {tagRecapRows.map((r) => (
                <View key={r.userId} style={[styles.inviteFriendRow, { alignItems: 'flex-start' }]}>
                  <Avatar
                    initials={r.initials}
                    tint={TINT_N}
                    size={30}
                    fontSize={11}
                    frameId={r.frameId}
                    backgroundId={r.backgroundId}
                    iconId={r.iconId}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.friendName}>{r.name}</Text>
                    <Text style={styles.footNote}>
                      <Text style={styles.tagRecapLabel}>IT</Text> {r.stats.timesIt}× ·{' '}
                      <Text style={styles.tagRecapLabel}>Tagged</Text> {r.stats.timesTagged}× ·{' '}
                      <Text style={styles.tagRecapLabel}>Caught</Text> {r.stats.tagsMade}×
                    </Text>
                  </View>
                </View>
              ))}
            </Card>
          )}

          {challenge.kind === 'tag' && challenge.tagMode === 'chase' && (
            <TagChaseSection
              challengeId={challenge.id}
              myUserId={user?.id}
              startsAt={new Date(challenge.startsAt)}
              scene={raceSceneFor(challenge)}
            />
          )}

          {challenge.kind === 'tag' && challenge.tagMode !== 'chase' && tagRound && !finished && (
            <TagStatusCard
              round={tagRound}
              members={tagMembers}
              myUserId={user?.id}
              gainOf={tagGain}
              formatMetric={formatMetric}
              minutesLeft={tagMinutesLeft}
              roundMinutes={tagRoundMinutes(challenge)}
              actionError={tagActionError}
              selectingTargetId={selectingTargetId}
              onPick={pickTagTarget}
            />
          )}

          {challenge.kind === 'tictacgo' && (
            <TicTacGoCard
              game={tttGame}
              participants={participants}
              userId={user?.id}
              health={health}
              now={now}
              onChanged={load}
            />
          )}

          {challenge.kind === 'baseball' && (
            <BaseballCard
              game={baseball.game}
              innings={baseball.innings}
              plays={baseball.plays}
              picks={baseball.picks}
              onPick={onBaseballPick}
              participants={[...participants, ...bots.map(botToParticipant)]}
              userId={user?.id}
              stepsToday={soccerSteps}
              onShowField={showOnPage}
              live={baseballLive}
              onBat={() => onBatBaseball?.()}
            />
          )}

          {challenge.kind === 'hoops' && <HoopsCard challengeId={challengeId} game={hoopsGame} stepsToday={soccerSteps} onChanged={loadHoops} onShoot={() => onShootHoops?.()} />}

          {/* Extreme Golf (0401): the tag and today's weather, over its card. */}
          {challenge.kind === 'golf' && golfGame?.extreme && <ExtremeGolfStrip game={golfGame} isGlobal={isGlobal} />}
          {challenge.kind === 'golf' && isGlobal && (
            <OpenBoard challengeId={challengeId} name={challenge.name} game={golfGame} sponsor={sponsor} onPlay={() => onPlayGolf?.()} onShare={setBoardShare} />
          )}
          {challenge.kind === 'derby' && (
            <DerbyBoard challengeId={challengeId} name={challenge.name} live={derbyLive} sponsor={sponsor} onBat={() => onBatDerby?.()} onPrizes={setDerbyPrizes} onShare={setBoardShare} />
          )}
          {challenge.kind === 'bout' && (
            <BoutCard
              challengeId={challengeId}
              live={boutLive}
              sponsorName={sponsor?.name ?? null}
              onRing={(mode) => onBoutRing?.(mode)}
              onChanged={loadHoops}
            />
          )}
          {challenge.kind === 'titlebout' && (
            <TitleBoutCard
              challengeId={challengeId}
              name={challenge.name}
              live={boutLive}
              tb={titleBout}
              currency={currencyName}
              onRing={(mode) => onBoutRing?.(mode, 'titlebout')}
              onChanged={loadHoops}
            />
          )}
          {challenge.kind === 'football' && (
            <FootballCard challengeId={challengeId} state={footballState} onPlay={() => onPlayFootball?.()} onPrizes={setFootballPrizes} />
          )}
          {challenge.kind === 'bowling' && (
            <LanesCard challengeId={challengeId} state={lanesState} onPlay={() => onPlayLanes?.()} onPrizes={setLanesPrizes} />
          )}
          {challenge.kind === 'ramproll' && (
            <RampCard
              challengeId={challengeId}
              state={rampState}
              onPlay={() => onPlayRamp?.()}
              onOpenPrizes={() => onOpenPrizes?.()}
              onPrizes={setRampPrizes}
            />
          )}
          {challenge.kind === 'puttputt' && (
            <PuttCard challengeId={challengeId} state={puttState} onPlay={() => onPlayPutt?.()} onPrizes={setPuttPrizes} />
          )}
          {challenge.kind === 'pinball' && (
            <PinballCard challengeId={challengeId} state={pinballState} onPlay={() => onPlayPinball?.()} onPrizes={onPinballPrizes} />
          )}
          {challenge.kind === 'range' && (
            <RangeCard
              challengeId={challengeId}
              state={rangeState}
              onPlay={() => onPlayRange?.()}
              onChanged={() => void getRangeState(challengeId).then(setRangeState).catch(() => {})}
              onPrizes={setRangePrizes}
            />
          )}
          {challenge.kind === 'nets' && (
            <NetsCard challengeId={challengeId} state={netsState} onPlay={() => onPlayNets?.()} onPrizes={setNetsPrizes} onChanged={loadHoops} />
          )}
          {challenge.kind === 'threept' && (
            <ThreePtCard challengeId={challengeId} state={threePtState} onPlay={() => onPlayThreePt?.()} onPrizes={setThreePtPrizes} />
          )}
          {challenge.kind === 'dunk' && <DunkCard challengeId={challengeId} state={dunkState} onPlay={() => onPlayDunk?.()} onPrizes={setDunkPrizes} />}
          {challenge.kind === 'craps' && <CrapsCard challengeId={challengeId} state={crapsState} onPlay={() => onPlayCraps?.()} onPrizes={setCrapsPrizes} />}
          {challenge.kind === 'breakaway' && (
            <BreakawayCard challengeId={challengeId} state={bkState} onPlay={() => onPlayBreakaway?.()} onPrizes={setBkPrizes} />
          )}
          {challenge.kind === 'shootout' && (
            <ShootoutBoard challengeId={challengeId} name={challenge.name} live={shootoutLive} sponsor={sponsor} onKick={() => onKickShootout?.()} onPrizes={setShootoutPrizes} onShare={setBoardShare} />
          )}
          {challenge.kind === 'golf' && !isGlobal && <GolfCard challengeId={challengeId} game={golfGame} onPlay={() => onPlayGolf?.()} />}

          {challenge.kind === 'horse' && <HorseCard challengeId={challengeId} game={horseGame} stepsToday={soccerSteps} onChanged={loadHoops} onShoot={(r) => onShootHorse?.(r)} />}

          {challenge.kind === 'cricket' && (
            <CricketCard
              game={cricketGame}
              onStrike={cricketOnStrike}
              balls={cricketBalls}
              participants={[...participants, ...bots.map(botToParticipant)]}
              userId={user?.id}
              stepsToday={soccerSteps}
              hand={cricketHand}
              onPlay={() => onPlayCricket?.()}
            />
          )}

          {challenge.kind === 'soccer' && (
            <SoccerCard
              game={soccerGame}
              days={challenge.durationDays}
              participants={[...participants, ...bots.map(botToParticipant)]}
              userId={user?.id}
              stepsToday={soccerSteps}
              dayNo={(() => {
                const start = challenge.startDay ?? dateKey(new Date(challenge.startsAt));
                const [sy, sm, sd] = start.split('-').map(Number);
                const n = Math.floor((Date.now() - new Date(sy, sm - 1, sd).getTime()) / 86_400_000) + 1;
                return n >= 1 && n <= challenge.durationDays ? n : null;
              })()}
              firstDay={challenge.startDay ?? dateKey(new Date(challenge.startsAt))}
              matchDays={soccerDays}
              shots={soccerShots}
              onShowPitch={showOnPage}
            />
          )}

          {challenge.kind === 'rally' && (
            <RallyCard
              game={rallyGame}
              participants={[...participants, ...bots.map(botToParticipant)]}
              userId={user?.id}
              myTotalSteps={board.find((r) => r.userId === user?.id)?.totalSteps ?? 0}
              now={now}
              onChanged={load}
            />
          )}

          {isHound && myHound && (
            <HoundBingoCard
              me={myHound}
              entries={new Map(bingoRows.filter((r) => r.userId === user?.id).map((r) => [r.category, r]))}
              selected={linkingCategory as HoundSquare | null}
              onSelect={setLinkingCategory}
              workouts={loadingTodaysWorkouts ? null : todaysWorkouts}
              usedBy={
                new Map(
                  bingoRows
                    .filter((r) => r.userId === user?.id && r.workoutKey)
                    .map((r) => [r.workoutKey as string, r.category]),
                )
              }
              linkingId={linkingWorkoutId}
              removing={removingLink}
              error={linkError}
              onLink={linkWorkout}
              onUnlink={removeLink}
              formatWhen={formatWorkoutDayTime}
            />
          )}

          {challenge.kind === 'bingo' && !isHound && (
            <Card style={{ gap: 12 }} elevated={false}>
              <Text style={text.h4}>Your {BINGO_CARD_TYPE_NAME[bingoCardType]} card</Text>
              <Text style={styles.footNote}>
                Fills itself from a matching workout, or tap a square to link one yourself — handy for a workout the
                app can&rsquo;t guess a category for on its own.
              </Text>
              <View style={styles.bingoGrid}>
                {bingoCategories.map((category) => {
                  const filled = myBingoCard?.filled.has(category) ?? false;
                  return (
                    <Pressable
                      key={category}
                      onPress={() => setLinkingCategory(category)}
                      style={[styles.bingoSquare, filled && styles.bingoSquareFilled]}
                    >
                      {filled && <CheckCircleIcon size={16} color={colors.green} weight="fill" />}
                      <Text style={[styles.bingoSquareLabel, filled && styles.bingoSquareLabelFilled]}>
                        {BINGO_CATEGORY_LABEL[category]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.footNote}>
                {myBingoCard?.blackout
                  ? 'Blackout! You’ve filled every square.'
                  : `${myBingoCard?.squaresFilled ?? 0} of ${BINGO_SQUARE_COUNT} squares filled.`}
              </Text>

              {linkingCategory && (
                <View style={styles.bingoLinkPanel}>
                  <View style={styles.bingoLinkHeader}>
                    <Text style={styles.bingoLinkTitle}>Link a workout to {squareLabel(linkingCategory)}</Text>
                    <Pressable onPress={() => setLinkingCategory(null)} hitSlop={8}>
                      <XIcon size={16} color={withAlpha(colors.text, 0.5)} />
                    </Pressable>
                  </View>
                  {myBingoCard?.entries.get(linkingCategory)?.workoutName && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={styles.footNote}>
                        Currently linked to {myBingoCard.entries.get(linkingCategory)?.workoutName}.
                      </Text>
                      {myBingoCard.entries.get(linkingCategory)?.source === 'manual' && (
                        <Pressable onPress={() => removeLink(linkingCategory)} disabled={removingLink} hitSlop={4}>
                          <Text style={[styles.footNote, { color: colors.amber, fontFamily: font.heading }]}>
                            {removingLink ? 'Removing…' : 'Remove link'}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  )}
                  {linkError && <Text style={styles.loadError}>{linkError}</Text>}
                  {loadingTodaysWorkouts ? (
                    <ActivityIndicator color={colors.accent} />
                  ) : todaysWorkouts.length === 0 ? (
                    <Text style={styles.footNote}>No workouts logged today yet — log one on your device, then come back.</Text>
                  ) : (
                    todaysWorkouts.map((w) => (
                      <Pressable
                        key={w.id}
                        onPress={() => linkWorkout(linkingCategory, w)}
                        disabled={linkingWorkoutId !== null}
                        style={styles.bingoWorkoutRow}
                      >
                        <View style={{ flex: 1, gap: 1 }}>
                          <Text style={styles.boardName}>{w.name}</Text>
                          <Text style={styles.footNote}>
                            {formatWorkoutTime(w.when)}
                            {w.distanceMi ? ` · ${fmtDist(w.distanceMi)}` : ''}
                          </Text>
                        </View>
                        {linkingWorkoutId === w.id ? (
                          <ActivityIndicator color={colors.accent} />
                        ) : (
                          <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />
                        )}
                      </Pressable>
                    ))
                  )}
                </View>
              )}
            </Card>
          )}

          {challenge.kind === 'seventyfive' && (
            <Card style={{ gap: 12 }} elevated={false}>
              <Text style={text.h4}>Today&rsquo;s checklist</Text>
              <View style={{ gap: 2 }}>
                <SeventyFiveRow
                  label="Workout 1"
                  done={mySeventyFiveToday?.workout1Done ?? false}
                  readOnly
                  styles={styles}
                  colors={colors}
                />
                <SeventyFiveRow
                  label="Workout 2 (outdoors)"
                  done={mySeventyFiveToday?.workout2OutdoorDone ?? false}
                  readOnly
                  styles={styles}
                  colors={colors}
                />
                <SeventyFiveRow
                  label="Followed your diet"
                  done={mySeventyFiveToday?.dietDone ?? false}
                  busy={seventyFiveSaving === 'diet'}
                  onToggle={seventyFiveTogglesOpen ? (next) => toggleSeventyFiveItem('diet', next) : undefined}
                  styles={styles}
                  colors={colors}
                />
                <SeventyFiveRow
                  label="Drank a gallon of water"
                  done={mySeventyFiveToday?.waterDone ?? false}
                  busy={seventyFiveSaving === 'water'}
                  onToggle={seventyFiveTogglesOpen ? (next) => toggleSeventyFiveItem('water', next) : undefined}
                  styles={styles}
                  colors={colors}
                />
                <SeventyFiveRow
                  label="Read 10 pages"
                  done={mySeventyFiveToday?.readingDone ?? false}
                  busy={seventyFiveSaving === 'reading'}
                  onToggle={seventyFiveTogglesOpen ? (next) => toggleSeventyFiveItem('reading', next) : undefined}
                  styles={styles}
                  colors={colors}
                />
                <SeventyFiveRow
                  label="Progress photo"
                  done={mySeventyFiveToday?.photoDone ?? false}
                  busy={seventyFiveSaving === 'photo'}
                  onToggle={seventyFiveTogglesOpen ? (next) => toggleSeventyFiveItem('photo', next) : undefined}
                  styles={styles}
                  colors={colors}
                />
              </View>
              <Text style={styles.footNote}>
                {seventyFiveBeforeFirstDay && challengeDays
                  ? `Your day 1 is ${formatDayKey(challengeDays.firstDay)} — the checklist opens at midnight your time.`
                  : seventyFiveAfterLastDay
                    ? 'The last day has ended.'
                    : mySeventyFiveToday && isSeventyFiveDayComplete(mySeventyFiveToday)
                      ? 'All done for today!'
                      : 'The two workouts fill in on their own once logged on your device.'}
              </Text>
              <View style={styles.leaderboardHeader}>
                <Text style={styles.footNote}>
                  Current streak: {mySeventyFiveStatus?.currentStreak ?? 0} day
                  {mySeventyFiveStatus?.currentStreak === 1 ? '' : 's'} · Longest:{' '}
                  {mySeventyFiveStatus?.longestStreak ?? 0} day{mySeventyFiveStatus?.longestStreak === 1 ? '' : 's'}
                </Text>
              </View>
            </Card>
          )}

          {challenge.kind === 'seventyfive' && (
            <Card style={{ gap: 10 }} elevated={false}>
              <View style={styles.leaderboardHeader}>
                <TrophyIcon size={16} color={colors.accent} />
                <Text style={text.h4}>Everyone&rsquo;s streak</Text>
              </View>
              {seventyFiveBoard.some((r) => canInteractWith(r.userId)) && (
                <Text style={styles.footNote}>Tap someone to cheer them on or nudge them.</Text>
              )}
              {seventyFiveBoard.map((row) => (
                <Pressable
                  key={row.userId}
                  style={styles.boardItem}
                  onPress={() => togglePerson(row.userId)}
                  disabled={!canInteractWith(row.userId)}
                >
                  <View style={styles.boardRowInner}>
                  <Avatar
                    initials={row.initials}
                    tint={row.userId === user?.id ? TINT_A : TINT_N}
                    size={30}
                    fontSize={11}
                    frameId={row.frameId}
                    backgroundId={row.backgroundId}
                    iconId={row.iconId}
                    level={row.level}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.boardName}>{row.userId === user?.id ? 'You' : row.name}</Text>
                  </View>
                  {renderFriendChip(row.userId)}
                  <Tag
                    label={`${row.status?.currentStreak ?? 0}-day streak`}
                    variant={(row.status?.currentStreak ?? 0) > 0 ? 'accent' : 'outline'}
                  />
                  </View>
                  {renderPersonActions(row.userId, row.name, false, 30 + 12)}
                </Pressable>
              ))}
            </Card>
          )}

          {challenge.kind === 'packs' && packWars && (
            <PackWarsCard name={challenge.name} game={packWars} voting={packVoting} onVote={votePack} />
          )}

          {challenge.kind === 'chess' && (
            <ChessCard game={chessGame} onPlay={() => onPlayChess?.('game')} onPuzzle={() => onPlayChess?.('puzzle')} onShare={myResultLine ? shareResult : undefined} onRematch={chessGame?.status === 'final' ? startRematch : undefined} />
          )}

          {challenge.kind === 'bullseye' && <BullseyeCard game={bullseye} onPlay={() => onPlayBullseye?.()} />}

          {challenge.kind === 'longshot' && <LongShotCard game={longshot} onPlay={() => onPlayLongShot?.()} />}

          {challenge.kind === 'slots' && <SlotsCard challengeId={challengeId} game={slots} isGlobal={isGlobal} onPlay={() => onPlaySlots?.()} onOpenPrizes={() => onOpenPrizes?.()} />}

          {challenge.kind === 'roulette' && (
            <RouletteCard
              challengeId={challengeId}
              game={roulette}
              userId={user?.id ?? null}
              onSpin={() => onSpinRoulette?.()}
              onChanged={setRoulette}
            />
          )}

          {challenge.kind === 'doors' && doors && (
            <DoorsCard
              name={challenge.name}
              game={doors}
              houndName={houndName}
              people={participants}
              userId={user?.id ?? null}
              stepsToday={houndopolySteps}
              onOpen={knockDoor}
              onCheer={async (to) => {
                await toggleReaction(challengeId, to, '👏');
                loadDoors();
              }}
            />
          )}

          {challenge.kind === 'houndopoly' && houndopoly && (
            <HoundopolySection
              challenge={challenge}
              game={houndopoly}
              participants={participants}
              myUserId={user?.id ?? null}
              stepsToday={houndopolySteps}
              deciding={houndopolyDeciding}
              onDecide={decideHoundopolySquare}
            />
          )}

          {challenge.kind === 'checklist' && (
            <Card style={{ gap: 12 }} elevated={false}>
              <Text style={text.h4}>Today&rsquo;s list</Text>
              <View style={{ gap: 2 }}>
                {myChecklistItems.map((item) => (
                  <SeventyFiveRow
                    key={item.id}
                    label={item.label}
                    hint={item.ownerId ? 'Yours' : autoHint(item.kind) ?? undefined}
                    done={myChecklistDone.has(item.id)}
                    busy={checklistSaving === item.id}
                    onToggle={seventyFiveTogglesOpen ? (next) => toggleChecklistItem(item.id, next) : undefined}
                    styles={styles}
                    colors={colors}
                  />
                ))}
                {myChecklistItems.length === 0 && <Text style={styles.footNote}>The list hasn&rsquo;t been written yet.</Text>}
              </View>
              {personalDraft === null ? (
                <Button
                  label={myPersonalLine ? 'Change your own line' : 'Add a line of your own'}
                  variant="ghost"
                  small
                  onPress={() => setPersonalDraft(myPersonalLine?.label ?? '')}
                />
              ) : (
                <View style={{ gap: 8 }}>
                  <TextField
                    label="Your own line"
                    value={personalDraft}
                    onChangeText={setPersonalDraft}
                    placeholder="e.g. Call Mum"
                    maxLength={CHECKLIST_LABEL_MAX}
                    returnKeyType="done"
                    onSubmitEditing={() => personalDraft.trim() && savePersonalLine(personalDraft)}
                    autoFocus
                  />
                  <Text style={styles.footNote}>
                    Only you see it, and it counts from today. Days before today aren&rsquo;t affected.
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button
                      label={savingPersonal ? 'Saving…' : 'Save'}
                      variant="primary"
                      small
                      disabled={savingPersonal || !personalDraft.trim()}
                      onPress={() => savePersonalLine(personalDraft)}
                    />
                    {myPersonalLine && (
                      <Button label="Remove" variant="ghost" small disabled={savingPersonal} onPress={() => savePersonalLine(null)} />
                    )}
                    <Button label="Cancel" variant="ghost" small disabled={savingPersonal} onPress={() => setPersonalDraft(null)} />
                  </View>
                </View>
              )}
              <Text style={styles.footNote}>
                {seventyFiveBeforeFirstDay && challengeDays
                  ? `Your day 1 is ${formatDayKey(challengeDays.firstDay)} — the list opens at midnight your time.`
                  : seventyFiveAfterLastDay
                    ? 'The last day has ended.'
                    : myChecklistItems.length > 0 && myChecklistItems.every((i) => myChecklistDone.has(i.id))
                      ? 'All done for today!'
                      : `${myChecklistItems.filter((i) => myChecklistDone.has(i.id)).length} of ${myChecklistItems.length} ticked. Steps, workouts and mindfulness tick themselves from your phone; tap anything to tick it yourself. The day counts only when everything is ticked.`}
              </Text>
              <View style={styles.leaderboardHeader}>
                <Text style={styles.footNote}>
                  Current streak: {myChecklistStatus?.currentStreak ?? 0} day
                  {myChecklistStatus?.currentStreak === 1 ? '' : 's'} · Longest: {myChecklistStatus?.longestStreak ?? 0} day
                  {myChecklistStatus?.longestStreak === 1 ? '' : 's'} · Complete days: {myChecklistStatus?.completeDays ?? 0} of{' '}
                  {challenge.durationDays}
                </Text>
              </View>
            </Card>
          )}

          {challenge.kind === 'checklist' && (
            <Card style={{ gap: 10 }} elevated={false}>
              <View style={styles.leaderboardHeader}>
                <TrophyIcon size={16} color={colors.accent} />
                <Text style={text.h4}>Everyone today</Text>
              </View>
              {checklistBoard.some((r) => canInteractWith(r.userId)) && (
                <Text style={styles.footNote}>Tap someone to cheer them on or nudge them.</Text>
              )}
              {checklistBoard.map((row) => (
                <Pressable
                  key={row.userId}
                  style={styles.boardItem}
                  onPress={() => togglePerson(row.userId)}
                  disabled={!canInteractWith(row.userId)}
                >
                  <View style={styles.boardRowInner}>
                    <Avatar
                      initials={row.initials}
                      tint={row.userId === user?.id ? TINT_A : TINT_N}
                      size={30}
                      fontSize={11}
                      frameId={row.frameId}
                      backgroundId={row.backgroundId}
                      iconId={row.iconId}
                      level={row.level}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.boardName} numberOfLines={1}>
                        {row.userId === user?.id ? 'You' : row.name}
                      </Text>
                      <Text style={styles.boardDistance} numberOfLines={1}>
                        {row.status?.currentStreak ?? 0}-day streak · {row.status?.completeDays ?? 0} complete day
                        {row.status?.completeDays === 1 ? '' : 's'}
                      </Text>
                    </View>
                    {renderFriendChip(row.userId)}
                    <Tag
                      label={row.todayTotal > 0 && row.todayDone >= row.todayTotal ? 'Done today' : `${row.todayDone}/${row.todayTotal} today`}
                      variant={row.todayTotal > 0 && row.todayDone >= row.todayTotal ? 'accent' : 'outline'}
                    />
                  </View>
                  {renderPersonActions(row.userId, row.name, false, 30 + 12)}
                </Pressable>
              ))}
            </Card>
          )}

          {/* Chase: the trail and where everyone stands go above the
              Leaderboard, so the race is the first thing you see. */}
          {huntRace && (
            <>
              <HuntReplayCard
                labels={labels}
                chaser={huntRace.chaser}
                foxes={huntRace.foxes}
                day={huntRace.day}
                scene={raceSceneFor(challenge)}
                startsAt={new Date(challenge.startsAt) > new Date() ? new Date(challenge.startsAt) : null}
                headStartDays={challenge.headStartDays}
              />
              {huntRace.foxes.length > 0 && new Date(challenge.startsAt) <= new Date() && (
              <HuntStatusCard
                labels={labels}
                day={huntRace.day}
                days={challenge.durationDays}
                chaser={huntRace.chaser}
                foxes={huntRace.foxes}
                unit={huntRace.unit}
                setsOffAt={headStartEndsAt(challenge)}
              />
              )}
            </>
          )}

          {/* 0270's Move points note opens from the header's chip now. */}
          {/* 0233: Most steps' race, rival, bounty, yesterday and the
              finish; the Distance pool's trail. Above the Leaderboard. */}
          {challenge.kind === 'steps' && stepOptions && new Date(challenge.startsAt) <= new Date() && board.length > 0 && (
            <StepStoryPanel
              challenge={challenge}
              board={board}
              bots={bots}
              userId={user?.id}
              hounds={raceHounds}
              options={stepOptions}
              finished={finished}
              boardAt={boardAt}
            />
          )}
          {challenge.kind === 'distance' && !!distanceGoal && !challenge.courseId && challenge.distanceGoalUnit === 'miles' && !challenge.distancePerPerson && noWorld !== challenge.id && (
            <WorldCard
              challengeId={challenge.id}
              hound={user?.id ? houndFromCode(raceHounds.get(user.id) ?? null) : null}
              onNone={() => setNoWorld(challenge.id)}
              onScrollLock={setScrollLocked}
              refreshKey={board.map((r) => `${r.userId}:${r.totalDistanceMi}`).join(',')}
            />
          )}
          {challenge.kind === 'distance' && !!distanceGoal && !challenge.courseId && board.length > 0 && (challenge.distanceGoalUnit !== 'miles' || !!challenge.distancePerPerson || noWorld === challenge.id) && (
            <PoolTrailCard
              challenge={challenge}
              board={board}
              userId={user?.id}
              hounds={raceHounds}
              goal={distanceGoal}
              unit={challenge.distanceGoalUnit === 'steps' ? 'steps' : 'mi'}
            />
          )}

          {challenge.kind !== 'tictacgo' && challenge.kind !== 'seventyfive' && challenge.kind !== 'checklist' && challenge.kind !== 'houndopoly' && challenge.kind !== 'doors' && challenge.kind !== 'packs' && challenge.kind !== 'derby' && challenge.kind !== 'shootout' && challenge.kind !== 'football' && challenge.kind !== 'bowling' && challenge.kind !== 'ramproll' && challenge.kind !== 'puttputt' && challenge.kind !== 'pinball' && challenge.kind !== 'range' && challenge.kind !== 'dunk' && challenge.kind !== 'craps' && challenge.kind !== 'breakaway' && challenge.kind !== 'bout' && challenge.kind !== 'titlebout' && challenge.kind !== 'roulette' && challenge.kind !== 'longshot' && challenge.kind !== 'bullseye' && challenge.kind !== 'chess' && challenge.kind !== 'slots' && extendedOn !== challenge.id && (
            // A goal each (Extended distance) has its one board on its own card.
            
            <Card style={{ gap: 12 }} elevated={false}>
              <View style={styles.leaderboardHeader}>
                <TrophyIcon size={16} color={colors.accent} />
                <Text style={[text.h4, { flex: 1 }]}>Leaderboard</Text>
                {/* The unit once, over the numbers (Steve, Dec 2026: "73,116
                    Move points" on every row squeezed the names). */}
                {!isHound && challenge.kind !== 'bingo' && !scoredByDistance && (
                  <Text style={styles.boardUnitHead}>{stepsWord(challenge) === 'steps' ? 'Steps' : stepsWord(challenge)}</Text>
                )}
              </View>
              {/* A finished-challenge acknowledgment — Tag gets its own recap
                  card above instead (never "won" — see that card's own
                  comment), and this Leaderboard already looks the same live
                  or finished otherwise, with nothing marking that it's over. */}
              {finished && challenge.kind !== 'tag' && (
                <Text style={styles.footNote}>
                  {challenge.kind === 'hunt'
                    ? isHuntConcluded(board)
                      ? 'The chase is over — nobody’s left to catch.'
                      : 'The chase’s clock ran out.'
                    : challenge.kind === 'distance' && challenge.distancePerPerson
                      ? `${reachedOwnGoal(challenge, board)} of ${board.filter((r) => !r.isBot).length} reached their goal.`
                    : challenge.kind === 'distance'
                      ? goalMet
                        ? 'The group hit its target — this pool is complete.'
                        : 'This pool has wrapped up without reaching its target.'
                      : challenge.kind === 'journey'
                        ? journeyCourseFinished(challenge, board)
                          ? `${board[0]?.name ?? 'Someone'} reached the end of the course first!`
                          : `Time ran out — ${board[0]?.name ?? 'Someone'} got furthest, ${formatMiles(board[0]?.totalDistanceMi ?? 0)} ${unitShort()} along.`
                      : challenge.kind === 'streak'
                        ? (() => {
                            const survivors = board.filter((r) => streakStatuses.get(r.userId)?.eliminatedOnDay == null);
                            if (survivors.length === 0) return 'Everyone’s streak ended before this one wrapped up.';
                            if (survivors.length === 1) {
                              const only = survivors[0];
                              return `${only.userId === user?.id ? 'You' : only.name} won — the last one still on their streak!`;
                            }
                            return `${survivors.length} people made it the whole way without missing a day.`;
                          })()
                        : isHound
                          ? (() => {
                              const top = houndBoard[0];
                              const label = top?.userId === user?.id ? 'You' : (personFor(top?.userId ?? '')?.name ?? 'Someone');
                              if (!top || top.squaresMarked === 0) return 'Nobody marked a square before time ran out.';
                              return top.place
                                ? `${label} got the first BINGO!`
                                : `No BINGO this time. ${label} got closest, ${top.lines.away} away.`;
                            })()
                        : challenge.kind === 'bingo'
                          ? (() => {
                              const top = bingoBoardRows[0];
                              if (!top || top.squaresFilled === 0) return 'Nobody filled a square before time ran out.';
                              const label = top.userId === user?.id ? 'You' : top.name;
                              return top.blackout
                                ? `${label} filled the whole card — blackout!`
                                : `${label} led with ${top.squaresFilled} of ${BINGO_SQUARE_COUNT} squares.`;
                            })()
                          : `${board[0]?.userId === user?.id ? 'You' : board[0]?.name ?? 'Someone'} won with ${formatMetric(
                              scoredByDistance ? board[0]?.totalDistanceMi ?? 0 : board[0]?.totalSteps ?? 0,
                            )}.`}
                </Text>
              )}
              {headStartDaysLeft > 0 && (
                <Text style={styles.footNote}>
                  Head start: the {labels.hunter}&rsquo;s total won&rsquo;t count toward a catch for{' '}
                  {headStartDaysLeft} more {headStartDaysLeft === 1 ? 'day' : 'days'}.
                </Text>
              )}
              {hunterEffectiveNote && <Text style={styles.footNote}>{hunterEffectiveNote}</Text>}
              {!isHound && countryBoard && (
                <View style={{ gap: 6 }}>
                  <View style={styles.scopeRow}>
                    {(['all', 'country'] as const).map((sc) => (
                      <Pressable
                        key={sc}
                        onPress={() => setBoardScope(sc)}
                        style={[styles.scopeChip, boardScope === sc && styles.scopeChipOn]}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: boardScope === sc }}
                      >
                        <Text style={[styles.scopeText, boardScope === sc && styles.scopeTextOn]}>
                          {sc === 'all' ? 'Everyone' : `${flagOf(countryBoard.code)} ${countryBoard.name}`}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  {boardScope === 'country' &&
                    (() => {
                      const at = streakBoard.findIndex((r) => r.userId === user?.id);
                      return at >= 0 ? (
                        <Text style={styles.footNote}>
                          Worldwide: {ordinal(at + 1)} of {streakBoard.length.toLocaleString()} · prizes stay worldwide
                        </Text>
                      ) : null;
                    })()}
                </View>
              )}
              {isHound
                ? houndBoard.map((h, i) => {
                    const person = personFor(h.userId);
                    return (
                      <Pressable
                        key={h.userId}
                        style={styles.boardItem}
                        onPress={() => togglePerson(h.userId)}
                        disabled={!canInteractWith(h.userId)}
                      >
                        <View style={styles.boardRowInner}>
                          <Text style={styles.boardRank}>{h.place ?? i + 1}</Text>
                          <Avatar
                            initials={person?.initials ?? '?'}
                            tint={h.userId === user?.id ? TINT_A : TINT_N}
                            size={30}
                            fontSize={11}
                            frameId={person?.frameId ?? null}
                            backgroundId={person?.backgroundId ?? null}
                            iconId={person?.iconId ?? null}
                          />
                          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <Text style={styles.boardName}>{h.userId === user?.id ? 'You' : (person?.name ?? 'Someone')}</Text>
                            {h.place !== null && <Tag label={h.place <= 3 ? `${ordinal(h.place)} BINGO` : 'BINGO'} variant="accent" />}
                            {renderFriendChip(h.userId)}
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={styles.footNote}>{houndAwayLine(h)}</Text>
                          </View>
                        </View>
                        {renderPersonActions(h.userId, person?.name ?? 'Someone', false, 16 + 12 + 30 + 12)}
                      </Pressable>
                    );
                  })
                : challenge.kind === 'bingo'
                ? bingoBoardRows.map((card, i) => (
                    <Pressable
                      key={card.userId}
                      style={styles.boardItem}
                      onPress={() => togglePerson(card.userId)}
                      disabled={!canInteractWith(card.userId)}
                    >
                      <View style={styles.boardRowInner}>
                      <Text style={styles.boardRank}>{i + 1}</Text>
                      <Avatar
                        initials={card.initials}
                        tint={card.userId === user?.id ? TINT_A : TINT_N}
                        size={30}
                        fontSize={11}
                        frameId={card.frameId}
                        backgroundId={card.backgroundId}
                        iconId={card.iconId}
                      />
                      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                        <Text style={styles.boardName}>{card.userId === user?.id ? 'You' : card.name}</Text>
                        {card.blackout && <Tag label="Blackout" variant="accent" />}
                        {renderFriendChip(card.userId)}
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.boardSteps}>
                          {card.squaresFilled} of {BINGO_SQUARE_COUNT}
                        </Text>
                      </View>
                      </View>
                      {renderPersonActions(card.userId, card.name, false, 16 + 12 + 30 + 12)}
                    </Pressable>
                  ))
                : (() => {
                    // Picture first: the top 3 and the people around you,
                    // "See all" for the rest.
                    const rowsShown = boardScope === 'country' && countryBoard ? streakBoard.filter((r) => countryBoard.members.has(r.userId)) : streakBoard;
                    return (
                      <AroundYou
                        rows={rowsShown}
                        isMe={(r) => r.userId === user?.id}
                        keyOf={(r) => r.userId}
                        render={(row) => {
                    const i = rowsShown.indexOf(row);
                    // The Hunter's row shows their credited progress
                    // (huntEffectiveMetric), not their raw total — showing
                    // 50,610 here while the Chase progress card below says
                    // only 34,895 of it counts is confusing on its own
                    // screen: two different numbers for the same person,
                    // only one of which means anything toward a catch.
                    // huntEffectiveMetric already no-ops for every
                    // non-Hunter role, so this is exactly the raw total for
                    // everyone else on the board.
                    const displaySteps = challenge.kind === 'hunt' ? huntEffectiveMetric(row, 'steps') : row.totalSteps;
                    const displayMi = challenge.kind === 'hunt' ? huntEffectiveMetric(row, 'distance') : row.totalDistanceMi;
                    const streakStatus = challenge.kind === 'streak' ? streakStatuses.get(row.userId) : undefined;
                    const move = rankMoves.get(row.userId);
                    return (
                      <Pressable
                        key={row.userId}
                        style={styles.boardItem}
                        onPress={() => togglePerson(row.userId)}
                        disabled={!canInteractWith(row.userId, row.isBot)}
                      >
                        <View style={styles.boardRowInner}>
                        <View style={styles.rankCol}>
                          <Text style={styles.boardRank} numberOfLines={1}>
                            {i + 1}
                          </Text>
                          {move !== undefined && (
                            <Text
                              numberOfLines={1}
                              style={[styles.rankMove, { color: move > 0 ? colors.green : colors.amber }]}
                              accessibilityLabel={`${move > 0 ? 'Up' : 'Down'} ${Math.abs(move)} since yesterday`}
                            >
                              {move > 0 ? '▲' : '▼'}
                              {Math.abs(move)}
                            </Text>
                          )}
                        </View>
                        <Avatar
                          initials={row.initials}
                          tint={row.userId === user?.id ? TINT_A : TINT_N}
                          size={30}
                          fontSize={11}
                          frameId={row.frameId}
                          backgroundId={row.backgroundId}
                          iconId={row.iconId}
                          level={row.level}
                        />
                        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <Text style={styles.boardName} numberOfLines={1}>
                            {row.name}
                          </Text>
                          {row.isBot && <RobotIcon size={13} color={withAlpha(colors.text, 0.55)} />}
                          {row.role && <Tag label={huntRoleLabel(row.role, labels)} variant={HUNT_ROLE_TAG_VARIANT[row.role]} />}
                          {streakStatus && (
                            <Tag
                              label={streakStatus.eliminatedOnDay == null ? `${streakStatus.streakDays}‑day streak` : 'Out'}
                              variant={streakStatus.eliminatedOnDay == null ? 'accent' : 'outline'}
                            />
                          )}
                          {renderFriendChip(row.userId, row.isBot)}
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          {scoredByDistance ? (
                            <Text style={styles.boardSteps}>{fmtDist(displayMi)}</Text>
                          ) : (
                            <>
                              <Text style={styles.boardSteps} accessibilityLabel={`${displaySteps.toLocaleString()} ${stepsWord(challenge)}`}>
                                {displaySteps.toLocaleString()}
                              </Text>
                              {displayMi > 0 && <Text style={styles.boardDistance}>{fmtDist(displayMi)}</Text>}
                            </>
                          )}
                          {(() => {
                            const tag = freshTagFor(row.userId, row.isBot);
                            return tag ? <Text style={styles.boardFresh}>{tag}</Text> : null;
                          })()}
                        </View>
                        </View>
                        {renderPersonActions(row.userId, row.name, row.isBot, 22 + 12 + 30 + 12)}
                      </Pressable>
                    );
                        }}
                      />
                    );
                  })()}
              {board.length === 0 && <Text style={styles.footNote}>No participants found.</Text>}
              {stepFresh && board.some((r) => !r.isBot && r.userId !== user?.id && !!boardTag(stepFresh.at.get(r.userId), stepFresh)) && (
                <Text style={styles.footNote}>
                  "synced 4h ago" is when that phone last sent steps. iPhones send them when Hound opens, so a low number may just be waiting.
                </Text>
              )}
            </Card>
          )}

          {/* A device-synced challenge (usesDeviceSteps/usesWorkoutDistance)
              gets no card here at all — syncFromDevice already runs
              automatically in the background (see the auto-sync effect
              above) once Health Connect/HealthKit is connected, so there's
              nothing for this screen to show or for the person to trigger
              manually. Neither does Bingo: it's scored purely by filled
              squares (bingo_progress, see src/challenges/bingoApi.ts), so
              steps logged here would never show up anywhere for it. */}
          {!usesDeviceSteps(challenge) &&
            !usesWorkoutDistance(challenge) &&
            challenge.kind !== 'tictacgo' &&
            challenge.kind !== 'bingo' &&
            challenge.kind !== 'seventyfive' &&
            challenge.kind !== 'checklist' &&
            challenge.kind !== 'houndopoly' &&
            challenge.kind !== 'doors' &&
            challenge.kind !== 'packs' && (
            <Card style={{ gap: 14 }} elevated={false}>
              <Text style={text.h4}>Log your progress</Text>
              <Text style={styles.footNote}>
                This challenge doesn&rsquo;t sync from your phone yet, so enter today&rsquo;s totals here.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextField
                  label="Steps today"
                  value={stepsInput}
                  onChangeText={setStepsInput}
                  placeholder="8,432"
                  keyboardType="number-pad"
                  style={{ flex: 1 }}
                />
                <TextField
                  label="Distance (mi)"
                  value={distanceInput}
                  onChangeText={setDistanceInput}
                  placeholder="optional"
                  keyboardType="decimal-pad"
                  style={{ flex: 1 }}
                />
              </View>
              {logError && <Text style={styles.loadError}>{logError}</Text>}
              {logSuccess && !logError && <Text style={styles.successNote}>Saved.</Text>}
              <Button
                label={logging ? 'Saving…' : 'Save'}
                variant="primary"
                block
                disabled={logging || !stepsInput.trim()}
                onPress={logProgress}
              />
            </Card>
          )}
        </>
      )}

      {tab === 'talk' && (
        <TrashTalkCard
          challengeId={challenge.id}
          myId={user?.id}
          standings={trashTalkBoard.standings}
          unit={trashTalkBoard.unit}
          participantIds={participants.map((p) => p.userId)}
        />
      )}

      {tab === 'details' && (
        <>
          <Card style={{ gap: 10 }} elevated={false}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <InfoIcon size={18} color={colors.accent} weight="fill" />
              <Text style={text.h4}>
                How {challenge.kind === 'hunt' ? huntKindName() : distanceKindLabel(challenge, typeDef?.name ?? 'this challenge')} works
              </Text>
            </View>
            {challenge.kind === 'tag' && challenge.tagMode === 'chase' ? (
              <>
                <Text style={styles.footNote}>
                  One hound is IT each day, a random one on day 1. Everyone else starts the day{' '}
                  {(challenge.tagHeadStart ?? 2000).toLocaleString()} steps ahead. Whoever IT out-walks by the end of the
                  day is tagged; the rest got away.
                </Text>
                <Text style={styles.footNote}>
                  The slowest hound tagged is IT the next day, and if nobody&rsquo;s tagged, IT stays IT. Nobody who walked
                  under 1,000 steps that day is made IT: an IT under 1,000 passes it to whoever got away by the least. Each day is
                  settled once it&rsquo;s over everywhere, and you can watch it back on the track. +3 for each tag (not on
                  someone under 1,000 steps that day), +1 for each day you get away. Most points when it ends wins.
                </Text>
              </>
            ) : challenge.kind === 'tag' ? (
              <>
                <Text style={styles.footNote}>
                  One player is "IT". Every round starts everyone at 0: IT picks anyone, and tags
                  them by logging more than them from the moment of the pick. Whoever gets tagged becomes the new IT,
                  and a new round starts — no tagging back the person who just tagged you, unless
                  it&rsquo;s just the two of you.
                </Text>
                <Text style={styles.footNote}>
                  IT has {formatTagTime(tagRoundMinutes(challenge))} to pick and catch a target, or IT passes to
                  someone else at random. There's no overall ranking or winner — the game ends once
                  the whole group's combined total hits the shared goal.
                </Text>
              </>
            ) : challenge.kind === 'hunt' ? (
              <>
                <Text style={styles.footNote}>
                  One {labels.hunter} chases one or more {labels.hunted}. If the {labels.hunted} got
                  a head start, the {labels.hunter}&rsquo;s own progress during it doesn&rsquo;t
                  count — it starts from zero once the head start ends.
                </Text>
                <Text style={styles.footNote}>
                  A {labels.hunted} is caught once the {labels.hunter}&rsquo;s progress reaches their
                  total, becoming &ldquo;{labels.zombie}&rdquo;. The chase ends once everyone&rsquo;s
                  been caught, or the clock runs out — whichever comes first.
                </Text>
              </>
            ) : (
              <Text style={styles.footNote}>
                {challenge.kind === 'distance' && challenge.distancePerPerson
                  ? challenge.distanceGoalUnit === 'steps'
                    ? 'Everyone picks their own Move points goal. Yours count only toward your own.'
                    : `Everyone has their own ${fmtDist(challenge.distanceGoalMi ?? 100, { whole: true, long: true })} to cover. Yours count only toward your own, and the board ranks the furthest.`
                  : typeDef?.desc}
              </Text>
            )}
          </Card>

          <Card style={{ gap: 8 }} elevated={false}>
            <Text style={text.h4}>Dates</Text>
            <Text style={styles.detailsLine}>
              {formatShortDate(challenge.startsAt)} – {formatShortDate(challenge.endsAt)} · {challenge.durationDays}{' '}
              {challenge.durationDays === 1 ? 'day' : 'days'}
            </Text>
            <Text style={styles.footNote}>{dayLabel} · {endsLabel}</Text>
            {/* Time-based challenges settle 24 hours after they end (0095), so
                late syncs still count. Game-event kinds settle when the game ends. */}
            {challenge.kind !== 'hunt' && challenge.kind !== 'tag' && challenge.kind !== 'tictacgo' && (
              <Text style={styles.footNote}>Results are final 24 hours after the end, so late syncs still count.</Text>
            )}
          </Card>

          <ToggleRow
            label="Pin to Today"
            note="Feature this challenge on Today"
            value={myHighlighted}
            onChange={togglingHighlight ? () => {} : toggleHighlight}
          />

          {/* Tic-Tac-Go is strictly 1v1 (CreateScreen's own toggleFriend already
              enforces this at creation) — participants.length >= 2 alone only
              closes this once someone has actually accepted, leaving a window
              where a second, then a third, invite could go out while the first
              is still pending and unanswered. invitedIds.size > 0 closes it the
              moment even one invite is outstanding, so at most one ever exists
              at a time; it reopens on its own once that invite is declined or
              expires (see load()'s own invitedIds refresh, sourced from
              listSentChallengeInvites — a no-longer-pending invite just drops
              out of that list). */}
          {!wrappedUp && community && (
            <CommunityCard
              challengeId={challengeId}
              name={challenge.name}
              info={community}
              isCreator={challenge.createdBy === user?.id}
              othersJoined={participants.some((p) => p.userId !== challenge.createdBy)}
              onChanged={setCommunity}
              onSharePicture={() => setSharingInvite(true)}
              onCancelled={onBack}
            />
          )}

          {!wrappedUp && isGlobal && (
            <Card style={{ gap: 6 }} elevated={false}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <GlobeHemisphereWestIcon size={17} color={colors.accent} />
                <Text style={text.h4}>Global Hound Challenge</Text>
              </View>
              <Text style={styles.footNote}>
                Open to everyone on Hound — friends can join it from Global Hound Challenges on their Today screen
                until joining closes.
              </Text>
            </Card>
          )}

          {/* A Rally's seats are named at setup (two or four), so there's nobody to invite later. */}
          {!wrappedUp && !isGlobal && !community && challenge.kind !== 'rally' && !((challenge.kind === 'tictacgo' || challenge.kind === 'horse' || (challenge.kind === 'golf' && golfGame?.format === 'match')) && (participants.length >= 2 || invitedIds.size > 0)) && (
            <Card style={{ gap: 10 }} elevated={false}>
              <Text style={text.h4}>{challenge.kind === 'tictacgo' || challenge.kind === 'horse' ? 'Invite your opponent' : 'Invite a friend'}</Text>
              {challenge.kind === 'hoops' && (
                <Text style={styles.footNote}>They go on the smaller side, taking a bot&rsquo;s place if there is one, from the day they accept.</Text>
              )}
              {challenge.kind === 'soccer' && (
                <Text style={styles.footNote}>You pick their team and position when you invite them. They count from the day they accept.</Text>
              )}
              {inviteLocked ? (
                <Text style={styles.footNote}>
                  {challenge.kind === 'hunt' && challenge.headStartDays
                    ? `This chase’s head start has already ended — a newly invited friend would join with no head start of their own, so new invites are closed for the rest of this chase.`
                    : `It’s been more than 24 hours since this challenge started, so new invites are closed — joining this late would give someone an unfair read on where everyone else already stands.`}
                </Text>
              ) : invitableFriends.length === 0 ? (
                <Text style={styles.footNote}>
                  {friends.length === 0
                    ? 'Add friends from Together → Friends, then invite them here.'
                    : 'Everyone you’re friends with is already in this challenge.'}
                </Text>
              ) : (
                <FriendPickList
                  items={invitableFriends}
                  searchAfter={8}
                  renderItem={(f) => {
                      const invited = invitedIds.has(f.userId);
                      const busy = invitingId === f.userId;
                      return (
                        <View key={f.userId} style={styles.inviteFriendRow}>
                          <Avatar
                            initials={f.initials}
                            tint={TINT_N}
                            size={30}
                            fontSize={11}
                            frameId={f.frameId}
                            backgroundId={f.backgroundId}
                            iconId={f.iconId}
                          />
                          <Text style={[styles.friendName, { flex: 1 }]}>{f.name}</Text>
                          <Button
                            label={busy ? (invited ? 'Reminding…' : 'Inviting…') : invited ? 'Remind' : 'Invite'}
                            variant={invited ? 'ghost' : 'secondary'}
                            small
                            disabled={busy}
                            onPress={() => (invited ? remindFriend(f) : inviteFriend(f))}
                          />
                        </View>
                      );
                  }}
                />
              )}
            </Card>
          )}

          {stopCard &&
            (() => {
              const course = courseById(challenge.courseId ?? '');
              if (!course) return null;
              const { stop, along, reached, celebrate, group } = stopCard;
              const isFinish = stop.mi >= course.miles;
              const ahead = formatMiles(Math.max(0, stop.mi - along));
              return (
                <StopReachedModal
                  course={course}
                  stop={stop}
                  celebrate={celebrate}
                  friendsHere={reached && !group ? board.filter((r) => r.userId !== user?.id && r.totalDistanceMi >= stop.mi).map((r) => r.name) : []}
                  cheerFor={group ? 'TEAM' : user?.initials}
                  eyebrow={stop.mi === 0 ? undefined : reached ? (group ? (isFinish ? 'WE FINISHED 🏅' : 'WE REACHED') : undefined) : 'UP AHEAD'}
                  line={
                    stop.mi === 0
                      ? null
                      : reached
                        ? group
                          ? `The group's ${formatMiles(along)} ${unitLong()} got here together.`
                          : undefined
                        : group
                          ? `${ahead} ${unitShort()} ahead of the group.`
                          : `${ahead} ${unitShort()} ahead of you.`
                  }
                  buttonLabel={reached ? undefined : 'Back to the map'}
                  onClose={() => setStopCard(null)}
                />
              );
            })()}

          {/* 0185: its creator posts it to their clubs. Since 0422 any time
              before it ends (club members can join until then), except a
              Chase whose head start is over. */}
          {challenge.createdBy === user?.id && !finished && !community && !(challenge.kind === 'hunt' && challenge.headStartDays && inviteLocked) && (
            <ShareWithClubs kind={challenge.kind} challengeId={challenge.id} />
          )}

          {challenge.createdBy === user?.id && !finished && started && challengeDayNumber(challenge) < challenge.durationDays && (
            <Pressable onPress={confirmEndEarly} disabled={ending} style={styles.deleteRow}>
              <FlagCheckeredIcon size={14} color={colors.amber} />
              <Text style={styles.deleteLabel}>{ending ? 'Ending…' : 'End early — today is the last day'}</Text>
            </Pressable>
          )}
          {/* A community challenge has strangers in it: its creator can
              only call it off before anyone joins (CommunityCard). */}
          {challenge.createdBy === user?.id && !community && (
            <Pressable onPress={confirmDelete} disabled={deleting} style={styles.deleteRow}>
              <TrashIcon size={14} color={colors.amber} />
              <Text style={styles.deleteLabel}>{deleting ? 'Deleting…' : 'Delete challenge'}</Text>
            </Pressable>
          )}
        </>
      )}
    </ScrollView>
    </PinnedActionProvider>
    {/* Your game's action (Take your shots, your at-bats, your turn, your
        hole), on screen from the moment the page opens. */}
    {tab === 'board' && <PinnedActionBar action={pinnedAction} />}
    {pinToast && <Toast key={pinToast.id} message={pinToast} onDone={() => setPinToast(null)} />}
    </SafeAreaView>
    </StepsWordProvider>
  );
}

// "ends Sep 19" reads fine when that's tomorrow, but is genuinely
// ambiguous the day a challenge ends *today* — nothing about a bare
// date says whether there are 30 minutes or 20 hours left. Once a
// challenge is inside its last 24 hours, this switches to a live
// countdown instead ("Ends in 3h 12m"), ticking down via the caller's
// own `now` (see the component's 30s-interval effect) rather than
// freezing at whatever value it had on the last full reload.
function formatEndsLabel(endsAt: string, now: number): string {
  const msLeft = new Date(endsAt).getTime() - now;
  if (msLeft > 24 * 3_600_000) {
    return `ends ${new Date(endsAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }
  if (msLeft <= 0) return 'ended';
  const hours = Math.floor(msLeft / 3_600_000);
  const minutes = Math.floor((msLeft % 3_600_000) / 60_000);
  return hours > 0 ? `ends in ${hours}h ${minutes}m` : `ends in ${Math.max(1, minutes)}m`;
}

// Local-calendar day key, same convention as deviceSync.ts's own —
// "today's workouts" for linking has to agree with what someone's phone
// itself calls today, not a UTC day that can be off by one near midnight.
// "Oct 1", for the Details tab's date range.
function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 'YYYY-MM-DD' → "Thu, Oct 1"
function formatDayKey(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatWorkoutTime(d: Date): string {
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

// "Mon 6:15 PM", for a workout from any day of the challenge.
function formatWorkoutDayTime(d: Date): string {
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${formatWorkoutTime(d)}`;
}

// One row of the "Today's checklist" card — a plain checkbox for the 4
// self-report items, or a read-only indicator (no onPress at all) for
// the 2 device-tracked ones, which only ever change via
// syncSeventyFiveFromDevice, never a tap.
function SeventyFiveRow({
  label,
  hint,
  done,
  readOnly,
  busy,
  onToggle,
  styles,
  colors,
}: {
  label: string;
  // A word or two on the right ("Auto", "From your steps", "Yours").
  hint?: string;
  done: boolean;
  readOnly?: boolean;
  busy?: boolean;
  onToggle?: (next: boolean) => void;
  styles: ReturnType<typeof makeStyles>;
  colors: Palette;
}) {
  const content = (
    <View style={styles.seventyFiveRow}>
      {busy ? (
        <ActivityIndicator color={colors.accent} />
      ) : (
        <View style={[styles.seventyFiveCheckbox, done && styles.seventyFiveCheckboxOn]}>
          {done && <CheckCircleIcon size={13} color="#fff" weight="fill" />}
        </View>
      )}
      <Text style={styles.seventyFiveLabel}>{label}</Text>
      {(hint || readOnly) && (
        <Text style={styles.footNote} numberOfLines={1}>
          {hint ?? 'Auto'}
        </Text>
      )}
    </View>
  );
  if (readOnly || !onToggle) return content;
  return (
    <Pressable disabled={busy} onPress={() => onToggle(!done)}>
      {content}
    </Pressable>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 16, paddingBottom: 48 },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    headerRow: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
    headerIcon: { width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    pinButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    headerMeta: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    moveChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: withAlpha('#2fa36b', 0.14) },
    moveChipText: { fontSize: 12, fontFamily: font.headingSemibold, color: '#1f9e6a' },
    detailsLine: { fontFamily: font.heading, fontSize: 14, color: colors.text },
    rulesHint: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: 12,
      backgroundColor: withAlpha(colors.accent, 0.12),
    },
    rulesHintText: { flex: 1, fontFamily: font.heading, fontSize: 13.5, color: colors.text },
    leaderboardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    boardUnitHead: { fontSize: 12, color: withAlpha(colors.text, 0.6), fontFamily: font.headingSemibold },
    // Same accent-wash spotlight as Home's hunt card — the first thing a
    // finished challenge shows is what to do next.
    wrapCard: {
      gap: 10,
      backgroundColor: withAlpha(colors.accent, 0.12),
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.4),
    },
    wrapLine: { fontSize: 14.5, lineHeight: 21, color: colors.text },
    wrapActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    groupTotal: { fontFamily: font.heading, fontSize: 24, color: colors.text },
    goalMetCard: {
      borderWidth: 1,
      borderColor: withAlpha(colors.green, 0.5),
      backgroundColor: withAlpha(colors.green, 0.1),
    },
    goalMetBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    goalMetLabel: { fontSize: 12, fontFamily: font.heading, color: colors.green },
    // A leaderboard entry: the row itself, plus reactions and the
    // react/nudge bar under it (PersonActions).
    scopeRow: { flexDirection: 'row', gap: 6 },
    scopeChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18) },
    scopeChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    scopeText: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    scopeTextOn: { color: '#fff' },
    boardItem: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.text, 0.07),
    },
    boardRowInner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
    boardRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.text, 0.07),
    },
    boardRank: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    // Rank on top, movement since yesterday (if any) just under it. A
    // minimum width keeps the avatars in line; it grows rather than wrap
    // "20" onto two lines at large text sizes (Steve, Nov 2026).
    rankCol: { minWidth: 24, alignItems: 'flex-start', gap: 1 },
    rankMove: { fontSize: 9.5, fontFamily: font.heading, letterSpacing: -0.2 },
    boardName: { flex: 1, fontSize: 14, color: colors.text, fontFamily: font.body },
    boardSteps: { fontSize: 14, color: colors.text, fontFamily: font.heading },
    boardDistance: { fontSize: 11, color: withAlpha(colors.text, 0.55) },
    boardFresh: { fontSize: 10.5, color: colors.amber },
    seventyFiveRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 7,
    },
    seventyFiveCheckbox: {
      width: 20,
      height: 20,
      borderRadius: 5,
      borderWidth: 1.5,
      borderColor: colors.divider,
      alignItems: 'center',
      justifyContent: 'center',
    },
    seventyFiveCheckboxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    seventyFiveLabel: { flex: 1, fontSize: 14, color: colors.text, fontFamily: font.body },
    bingoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    bingoSquare: {
      width: '31%',
      aspectRatio: 1,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: withAlpha(colors.text, 0.15),
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      padding: 6,
    },
    bingoSquareFilled: { backgroundColor: withAlpha(colors.green, 0.15), borderColor: colors.green },
    bingoSquareLabel: { fontSize: 11, color: withAlpha(colors.text, 0.7), textAlign: 'center' },
    bingoSquareLabelFilled: { color: colors.text, fontFamily: font.heading },
    bingoLinkPanel: {
      gap: 10,
      marginTop: 4,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: withAlpha(colors.text, 0.1),
    },
    bingoLinkHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    bingoLinkTitle: { fontSize: 15, fontFamily: font.heading, color: colors.text },
    bingoWorkoutRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.text, 0.07),
    },
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    tagRecapLabel: { fontFamily: font.heading, color: colors.accent },
    inviteFriendRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    friendName: { fontSize: 14, color: colors.text, fontFamily: font.body },
    loadError: { fontSize: 12.5, color: colors.amber, textAlign: 'center' },
    successNote: { fontSize: 12.5, color: colors.green, textAlign: 'center' },
    deleteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      marginTop: 4,
    },
    deleteLabel: { fontSize: 13, color: colors.amber, fontFamily: font.heading },
  });
}

// Every Home Run Derby prize, for the banner's "All prizes" sheet.
function derbyPrizeRows(p: DerbyBoardData['prizes'], currency: string): { label: string; value: string }[] {
  const ord = ['1st', '2nd', '3rd'];
  const rows: { label: string; value: string }[] = [];
  p.places.forEach((b, i) => {
    if (b > 0) rows.push({ label: `${ord[i] ?? `${i + 1}th`} place`, value: `${b.toLocaleString()} ${currency}` });
  });
  if (p.top10 > 0) rows.push({ label: '4th to 10th', value: `${p.top10.toLocaleString()} each` });
  if (p.longest > 0) rows.push({ label: 'Longest home run of the Derby', value: p.longest.toLocaleString() });
  if (p.tenPlus > 0) rows.push({ label: 'Everyone with 10+ home runs', value: p.tenPlus.toLocaleString() });
  return rows;
}

// The days as a thin bar under the header: a segment a day (a long one as one
// bar), filled to today.
function DayBar({ day, days }: { day: number; days: number }) {
  const { colors } = useTheme();
  if (days > 21) {
    return (
      <View style={{ height: 5, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.12), marginTop: 2 }} accessibilityLabel={`Day ${day} of ${days}`}>
        <View style={{ width: `${Math.round((100 * day) / days)}%`, height: 5, borderRadius: 3, backgroundColor: colors.accent }} />
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: 3, marginTop: 2 }} accessibilityLabel={`Day ${day} of ${days}`}>
      {Array.from({ length: days }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < day ? colors.accent : withAlpha(colors.text, 0.12) }} />
      ))}
    </View>
  );
}
