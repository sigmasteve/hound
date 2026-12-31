import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, type AppStateStatus, type LayoutChangeEvent, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  BoneIcon,
  CaretRightIcon,
  PushPinIcon,
  PushPinSlashIcon,
  EyeIcon,
  EyeSlashIcon,
  CrosshairIcon,
  EnvelopeOpenIcon,
  FireIcon,
  FlagCheckeredIcon,
  GlobeHemisphereWestIcon,
  MedalIcon,
  PawPrintIcon,
  PlusCircleIcon,
  SneakerMoveIcon,
  TargetIcon,
  TrophyIcon,
  UserPlusIcon,
  XIcon,
  DropIcon,
  GiftIcon,
  HourglassMediumIcon,
  UsersThreeIcon,
} from 'phosphor-react-native';
import { Avatar } from '../components/Avatar';
import { LoadingView } from '../components/LoadingView';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ProgressBar } from '../components/ProgressBar';
import { Tag } from '../components/Tag';
import { useTheme } from '../theme/ThemeContext';
import { color, font, TINT_A, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { syncYearRecapHealth } from '../yearRecap/healthSync';
import { useHealthProvider } from '../health/HealthContext';
import { syncJourney } from '../journeys/journeySync';
import { friendsOnCourse, getMyJourney, type MyJourney } from '../journeys/journeyApi';
import { JourneyTile } from '../journeys/JourneyTile';
import { HolidayProvider } from '../holiday/HolidayContext';
import { TodayTour, type TourRect, type TourStep } from '../home/TodayTour';
import { TabsTour } from '../tabs/TabsTour';
import { useTabRects } from '../tabs/tabRects';
import { getTodayTour, noteTodayTour } from '../onboarding/welcomeApi';
import { isFreshStart, markFreshStart, useFreshStart } from '../onboarding/freshStart';
import { HolidayHeader, HolidayParticles } from '../holiday/HolidayDecor';
import { StopReachedModal } from '../journeys/StopReachedModal';
import { courseById, type Course, type CourseStop } from '../journeys/courses';
import { markStopMomentShown, pendingStopMoment } from '../journeys/stopCelebrations';
import type { HealthSnapshot, WorkoutSample } from '../health/types';
import { CHALLENGE_TYPES } from '../data/sampleData';
import { CHALLENGE_KIND_ICON, DEFAULT_CHALLENGE_ICON } from '../data/challengeIcons';
import type { MainTabParam } from '../navigation/types';
import { useAuth } from '../auth/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { APP_VERSION } from '../lib/appVersion';
import { resolveBannerMessage as resolveBanner } from '../lib/bannerTemplate';
import { supabaseChallengesProvider, hasLoggedProgressToday, loadBoardInputs } from '../challenges/supabaseChallenges';
import { supabaseFriendsProvider } from '../friends/supabaseFriends';
import type { Friend } from '../friends/types';
import { UpdateReadyBanner } from '../components/UpdateReadyBanner';
import { OfflineStrip } from '../offline/OfflineStrip';
import { MaintenanceHeadsUp } from '../maintenance/MaintenanceHeadsUp';
import { HealthZeroBanner } from '../health/HealthZeroBanner';
import { HealthConnectCard } from '../health/HealthConnectCard';
import { ShareSheet } from '../share/ShareSheet';
import { WidgetHound } from '../widgets/WidgetHound';
import { Confetti } from '../celebrate/Confetti';
import { CelebrationModal } from '../celebrate/CelebrationModal';
import { useCelebrations } from '../celebrate/useCelebrations';
import { UsernamePrompt } from '../profiles/UsernamePrompt';
import { COMMUNITY_USERNAME_WHY, useUsernameAsk } from '../profiles/UsernameAsk';
import { wasAskedForUsername } from '../profiles/UsernameForm';
import { updateWidgets } from '../widgets/widgetData';
import { houndFields, numbersFromProgress } from '../widgets/widgetModel';
import type { ShareContent } from '../share/ShareCard';
import { getAppBanner, isBannerActive, type AppBanner } from '../banner/supabaseBanner';
import { flagOf, getMyMoveRankCountry, ordinal as ordinalOf } from '../regional/countries';
import { getMyDailyMoveRankChange, getMyMoveNeighbors, recordDailyStepTotal, type StepNeighborRow, type StepRankChange } from '../leaderboard/supabaseStepsRank';
import { StepNeighbors, type ChallengeIconItem } from '../home/TodayPictures';
import { YourGamesCard, type GamesPart, type YourGame } from '../home/YourGamesCard';
import { useTodaySections, type CollapsibleSection } from '../home/sectionOpen';
import { useSectionOrder } from '../home/todayExtras';
import { WHATS_NEW, getMyTodayGames, getWhatsNew, markWhatsNewShown, tourFor, noteWhatsNew, useWhatsNewOpen, whatsNewTurn, orderGames, setTodayGameHidden, setTodayGameOrder, type TodayGamePref } from '../home/todayGames';
import { GameHoldMenu } from '../home/GameHoldMenu';
import { ReorderRows } from '../home/ReorderRows';
import {
  buildBoard,
  hasHeadStartElapsed,
  huntEffectiveMetric,
  isChallengeFinished,
  pickPrimaryChallenge,
  reachedOwnGoal,
  withHuntCatches,
  type BoardEntry,
} from '../challenges/board';
import { getFeatureNewest } from '../challenges/todayFeature';
import { getMyEquippedCosmetics, type EquippedCosmetics } from '../cosmetics/cosmeticsApi';
import { readTodayCache, writeTodayCache } from '../home/todayCache';
import { daysElapsedFraction } from '../challenges/botSimulation';
import { onAppSynced, syncAllChallenges } from '../challenges/appSync';
import { boardSortFor, distanceKindLabel, stepsWord } from '../challenges/scoring';
import { huntKindName, ordinal } from '../challenges/present';
import { getTagRound } from '../challenges/tagApi';
import { computePendingActions, needsManualEntry, type PendingAction } from '../challenges/pendingActions';
import { PlayTurnsBar } from '../home/PlayTurnsBar';
import { startPlayTurns } from '../home/playTurns';
import { setChallengeQuiet, useQuietChallenges } from '../home/quietChallenges';
import { dismissClubWaiting, getClubWaiting, joinClubChallenge, type ClubWaiting } from '../clubs/clubsApi';
import { ClubBadge } from '../clubs/clubLook';
import { MUTE_CHOICES, getMutedUntil, muteNeedsYou, unmuteNeedsYou, untilLabel } from '../home/needsYouMute';
import { ACTION_VERB, actionLine, actionRoute, groupByChallenge, rankActions, type ActionRoute } from '../home/needsYouActions';
import { isMySeventyFiveTodayComplete } from '../challenges/seventyFiveApi';
import { isMyChecklistTodayComplete } from '../challenges/checklistApi';
import { advanceHoundopoly, getHoundopolyGame, listMyHoundopolyPending } from '../challenges/houndopolyApi';
import { doorsHeadline, getDoors, todaysDoor, type DoorsGame } from '../challenges/doorsApi';
import { getRoulette, rouletteHeadline, rouletteWaiting, type RouletteGame } from '../challenges/rouletteApi';
import { getSlots, slotsHeadline, slotsWaiting, type SlotsGame } from '../challenges/slotsApi';
import { getLongShot, longshotHeadline, longshotWaiting, type LongShotGame } from '../challenges/longshotApi';
import { bullseyeHeadline, bullseyeWaiting, getBullseye, type BullseyeGame } from '../challenges/bullseyeApi';
import { chessHeadline, getChess, type ChessGame } from '../challenges/chessApi';
import { getPackWars, packDayNo, packWarsHeadline, type PackWarsGame } from '../challenges/packWarsApi';
import { diceFor, netWorth as houndopolyNetWorth, nextTurn as houndopolyNextTurn, squareAt, type HoundopolyGame } from '../challenges/houndopoly';
import { challengeDayNumber, getChallengeDays, localDayKey } from '../challenges/challengeDays';
import { computeStreakStatus, type StreakStatus } from '../challenges/streak';
import { listDailyProgress, listParticipantJoinDates } from '../challenges/streakApi';
import {
  BINGO_CATEGORY_LABEL,
  BINGO_SQUARE_COUNT,
  categoriesForCardType,
  computeBingoCards,
  DEFAULT_BINGO_CARD_TYPE,
  type BingoCategory,
} from '../challenges/bingo';
import { listBingoCards, listBingoProgress } from '../challenges/bingoApi';
import { houndStandings, isHoundCard, lineStatus, SQUARES, type BingoCardRow } from '../challenges/houndBingo';
import { formatTimeLeft, turnDeadline } from '../challenges/tictacgo';
import { getTicTacGoGame, settleTicTacGo, type TicTacGoGame } from '../challenges/tictacgoApi';
import { getRallyGame, listMyRallyShots, rallyTeamMembers, rallyTeamOf, settleRally, type MyRallyShot, type RallyGame } from '../challenges/rallyApi';
import { formatRallyDue, formatRallyTimeLeft, formatSteps } from '../challenges/rally';
import { RallyCourt, RallyScore } from '../components/RallyCard';
import { advanceSoccer, getSoccerGame, soccerTeamOf, type SoccerGame } from '../challenges/soccerApi';
import { SoccerPitch, SoccerScore } from '../components/SoccerCard';
import { advanceCricket, battingNow, cricketTeamOf, getCricketGame, getCricketOnStrike, otherSide, type CricketGame, type CricketOnStrike } from '../challenges/cricketApi';
import { CricketGround, CricketScore, cricketResultLine } from '../components/CricketCard';
import { oversLabel } from '../challenges/cricket';
import { getCricketHand, type CricketHand } from '../challenges/cricketApi';
import { advanceBaseball, awayTeam, getBaseballGame, getBaseballLive, listBaseballInnings, type BaseballGame, type BaseballInning, type BaseballLive } from '../challenges/baseballApi';
import { derbyPos, getDerbyBoard, getDerbyLive, type DerbyBoard, type DerbyLive } from '../challenges/derbyApi';
import { DerbyLongBalls } from '../components/DerbyLongBalls';
import { ShootoutGoal } from '../components/ShootoutGoal';
import { Boxer, RingArt, ringView } from '../components/BoutRing';
import { getBoutLive, type BoutLive } from '../challenges/boutApi';
import { getTitleBout, type TitleBout } from '../challenges/titleBoutApi';
import { TitleBeltBadge } from '../components/TitleBoutCard';
import { conversion, getShootoutBoard, getShootoutLive, shootoutPos, type ShootoutBoard, type ShootoutLive } from '../challenges/shootoutApi';
import { EVENT_NAMES, getFootballBoard, getFootballState, playsLeft, type FootballBoard, type FootballState } from '../challenges/footballApi';
import Svg from 'react-native-svg';
import { perspective } from '../components/perspective';
import { FieldArt, Football, Hound as FootballHound, type FieldView } from '../components/football/FootballArt';
import { framesReady, getLanesBoard, getLanesState } from '../challenges/lanesApi';
import { ballsReady, getRampBoard, getRampState } from '../challenges/rampApi';
import { getPinballBoard, getPinballState, pinballReady } from '../challenges/pinballApi';
import { getThreePtBoard, getThreePtState, roundsReady as threePtRoundsReady } from '../challenges/threeptApi';
import { ballsLeft as rangeBallsLeft, getRangeBoard, getRangeState } from '../range/rangeApi';
import { PinballPreview, pinballPrimaryHeadline, type PrimaryPinball } from '../home/PinballPreview';
import { RangePreview, rangePrimaryHeadline, type PrimaryRange } from '../home/RangePreview';
import { LanesPreview, RampPreview, lanesHeadline, rampHeadline, type PrimaryLanes, type PrimaryRamp } from '../home/LanesRampPreviews';
import { getPuttBoard, getPuttState, holesReady } from '../challenges/puttApi';
import { PuttPreview, puttHeadline, type PrimaryPutt } from '../home/PuttPreview';
import { getBkBoard, getBkState, runsReady as bkRunsReady } from '../challenges/breakawayApi';
import { getNetsBoard, getNetsState, oversReady as netsOversReady } from '../challenges/netsApi';
import { NetsPreview, netsHeadline, type PrimaryNets } from '../home/NetsPreview';
import { ThreePtPreview, threePtHeadline, type PrimaryThreePt } from '../home/ThreePtPreview';
import { getDunkBoard, getDunkState, roundsReady as dunkRoundsReady } from '../challenges/dunkApi';
import { getCrapsState } from '../challenges/crapsApi';
import { DunkPreview, dunkHeadline, type PrimaryDunk } from '../home/DunkPreview';
import { BreakawayPreview, breakawayHeadline, type PrimaryBreakaway } from '../home/BreakawayPreview';
import { HAS_3D } from '../health/nativeBuild';
import { HorseBoard, horseCourt } from '../components/HorseCard';
import {
  ChecklistPinned,
  DistancePinned,
  DoorsPinned,
  JourneyPinned,
  PacksPinned,
  RoulettePinned,
  SlotsPinned,
  LongShotPinned,
  BullseyePinned,
  ChessPinned,
  SeventyFivePinned,
  StepRacePinned,
  StreakPinned,
  TagPinned,
} from '../home/PinnedViews';
import { BaseballField, BaseballLineScore, baseballHeadline } from '../components/BaseballCard';
import { soccerClock } from '../challenges/soccer';
import { settleChallengeScore } from '../challenges/scoreApi';
import { claimDailyBonus, type DailyBonusResult } from '../bones/dailyBonusApi';
import { notifyBonesChanged } from '../bones/bonesChanged';
import { DailyBonusModal } from '../components/DailyBonusModal';
import { MoveBoardMorning, MoveBoardToday } from '../home/MoveBoardCard';
import { getLeague, useLeague, type LeagueMoment } from '../leagues/leaguesApi';
import { LeagueMomentModal } from '../leagues/LeagueMoment';
import { getYearRecapState, noteYearRecap, type YearRecapState } from '../yearRecap/yearRecapApi';
import { YearRecapPopup } from '../yearRecap/YearRecapPopup';
import { currentHoundStreak, openStreakSheet, patchHoundStreak, refreshHoundStreak, useHoundStreak } from '../houndStreak/useHoundStreak';
import { noteHoundStreak } from '../houndStreak/houndStreakApi';
import { HoundStreakMoment } from '../houndStreak/HoundStreakMoment';
import { PawFlame } from '../houndStreak/PawFlame';
import { YearRecapCard } from '../yearRecap/YearRecapCard';
import { NeedsYouCard, useNeedsHidden, useNeedsNotNow, type NeedsRow } from '../home/NeedsYouCard';
import { GameIconBox, clubRowText, inviteRowText } from '../games/JoinRows';
import { loadJoinable, noteJoin, shareJoinable } from '../games/joinable';
import { collectMoveCheckin, getMoveCheckin, type MoveCheckin } from '../rank/moveBoardApi';
import { BOARD_COUNT_FROM } from '../rank/boardPlace';
import { AchievementUnlockedModal } from '../components/AchievementUnlockedModal';
import { LevelUpModal } from '../components/LevelUpModal';
import { MoonSequence, lookFromKennel } from '../kennel/MoonScene';
import { MOON_FORMS, type MoonForm } from '../kennel/moonForms';
import { getMoonState, moonCatchupSeen } from '../kennel/moonApi';
import { MoonCatchupModal } from '../kennel/MoonCatchupModal';
import { getMyHoundScore } from '../challenges/scoreApi';
import { levelProgressForXp } from '../challenges/leveling';
import { rankForLevel } from '../challenges/ranks';
import { BACKGROUNDS, FRAMES, ICONS } from '../cosmetics/catalog';
import { GetStartedCard } from '../components/GetStartedCard';
import { PushAskCard } from '../components/PushAskCard';
import { NudgesCard } from '../components/NudgesCard';
import { NewRecordModal } from '../components/NewRecordModal';
import { RECORD_TITLE, syncPersonalRecords, takePendingNewRecords, type NewRecord } from '../records/personalRecords';
import { nudgesReceived, type ReceivedNudge } from '../social/social';
import { shouldOfferPush } from '../notifications/pushPermission';
import { claimOnboardingReward, getOnboardingStatus, markHealthConnected, type OnboardingStatus } from '../onboarding/onboardingApi';
import { checkAchievements, listAchievements, type NewlyEarnedAchievement } from '../achievements/achievementsApi';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { WeeklyRecapCard } from '../components/WeeklyRecapCard';
import { TryThisCard } from '../home/TryThisCard';
import { MoreGlobalsFlag } from '../home/MoreGlobalsFlag';
import { StarterCard } from '../home/StarterCard';
import { TrainingToday } from '../train/TrainingToday';
import { RivalryToday } from '../rivalries/RivalryToday';
import { IdeasToday } from '../ideas/IdeasToday';
import { PairToday } from '../pairs/PairToday';
import { cachedPairs, getPairs, goalLine, matchLine, onPairs, respondPair, type Pair } from '../pairs/pairsApi';
import { TodayLine } from '../home/TodayLine';
import { useHoundSaysIt, type LineInput, type LineLink } from '../home/todayLine';
import { claimStarter, skipStarterStep, STARTER_TEXT, starterLeft, type StarterPath, type StarterStepId } from '../home/starterPath';
import { getTryThis, isNewGlobal, tryThisNotNow, tryThisOrder, type TryThisState } from '../home/tryThis';
import { HoundStrip, houndStripOnTop } from '../home/HoundStrip';
import { FetchTrailToday } from '../fetchTrail/FetchTrailToday';
import { useFetchTrailState } from '../fetchTrail/useFetchTrailOpen';
import { KennelTrailPair } from '../home/KennelTrailPair';
import { useBonePileToday } from '../bonePile/useBonePileOpen';
import { usePupUpToday } from '../pupUp/usePupUpOpen';
import { noteLegendsSeen, useHoundLegends } from '../legends/useHoundLegends';
import { useDailySniff } from '../dailySniff/useDailySniff';
import { useDailyPlayBones, waitingBones } from '../home/dailyPlayBones';
import { fastingPillar, movePillar } from '../home/pillars';
import { useHoundProfile } from '../growth/useHoundProfile';
import { SlotsJoinSheet } from '../components/SlotsJoinSheet';
import { YoureInCard } from '../home/YoureInCard';
import { autoJoinOpenGlobals, dismissAutoJoinCard, leaveAutoJoined, rejoinAutoJoined, type AutoJoinCard } from '../challenges/autoJoinApi';
import {
  canJoin,
  joinGlobalChallenge,
  listGlobalChallenges,
  picksGoalFirst,
  type GlobalChallenge,
  globalTimingLine,
} from '../challenges/globalChallenges';
import { changePct, fetchWeeklyRecap, isRecapWindow, recapEndsAt, recapHasMove, recapTotal, recapWeekKey, stepsChangePct, type WeeklyRecap } from '../home/weeklyRecap';
import {
  scheduleDailyBonusReminder,
  schedulePendingActionsNudge,
} from '../notifications/localReminders';
import { Toast, type ToastMessage } from '../components/Toast';
import { TicTacGoBoard } from '../components/TicTacGoCard';
import type { Challenge, ChallengeInvite, TagRound } from '../challenges/types';
import { useLabels } from '../labels/LabelsContext';
import { useGoalProgress, useYesterdayGoalsEarned } from '../goals/useGoalProgress';
import { useGoalStreak } from '../goals/useGoalStreak';
import { updateHound } from '../goals/hound';
import { GoalsSheet } from '../home/GoalsSheet';
import { WaterRow, WaterSheet } from '../water/WaterCards';
import { BreathlessRow } from '../home/BreathlessRow';
import { useBreathless } from '../breathless/useBreathless';
import { useWater } from '../water/WaterContext';
import { amountNumber, amountText, glassName, type WaterEntry } from '../water/water';
import { getKennel, getNewGifts, type Kennel } from '../kennel/kennelApi';
import { introHungry, introNeedsName, nameHound, noteHoundIntro, useHoundIntro } from '../kennel/houndIntro';
import { NameHoundCard, NameHoundSheet } from '../home/NameHoundCard';
import { BoneDigCard } from '../components/BoneDigCard';
import { BoneDigModal } from '../components/BoneDigModal';
import { digBone, getBoneDig, type BoneDigResult, type BoneDigState } from '../goals/boneDigApi';
import { BountiesCard } from '../components/BountiesCard';
import { PostBountyModal } from '../components/PostBountyModal';
import { useBounties } from '../bounties/useBounties';
import { cancelBounty, canPostToday, postBounty, type Bounty, type BountyCounts } from '../bounties/bountiesApi';
import { GoalSetupCard } from '../components/GoalSetupCard';
import { GoalsTile, SheetLink, Tile, TileSheet, TileValue, tileGrid, tileRow } from '../home/TodayTiles';
import { useGoalsTileStyle, useTodayTopCard, type TodayTopCard } from '../home/todayPrefs';
import { noteTodayTap, setTodayExtra, useTodayExtras, type TodayTap } from '../home/todayExtras';
import { StepsArrivedPill } from '../home/StepsArrivedPill';
import { YourDayCard } from '../home/YourDayCard';
import { TodayYard, type YardRing } from '../yard3d/TodayYard';
import { cachedYardGlobals, getYardGlobals, onYardGlobals, type YardGlobal } from '../yard3d/yardGlobals';
import { YardTour } from '../yard3d/YardTour';
import { requestPopup, slotLate, takeSlot, useDailySlot } from '../home/dailySlot';
import { setTodayView, setYardLook, useTodayView } from '../yard3d/todayView';
import type { YardKey } from '../yard3d/yardWorld';
import { houndLookOf } from '../fetchTrail/houndLook';
import { outfitOf } from '../yard3d/outfit';
import { tierOf } from '../leagues/leaguesApi';
import { hoursSince } from '../fasting/fastingApi';
import { leftText } from '../fasting/fasting';
import { CustomizeTodaySheet } from '../home/CustomizeTodaySheet';
import { NoticeSlot, NoticeTurn } from '../components/NoticeSlot';
import { TodayFastingCard, TodayTopPager } from '../home/TodayFastingCard';
import { useGoals } from '../goals/GoalsContext';
import { advanceHoops, getHoops, type HoopsGame } from '../challenges/hoopsApi';
import { advanceHorse, getHorse, type HorseGame } from '../challenges/horseApi';
import { timeLeft } from '../challenges/horseLive';
import { getGolfGame, type GolfGame } from '../challenges/golfApi';
import { distanceText, toParText } from '../challenges/golf';
import { GolfHole } from '../components/GolfHole';
import { HoopsCourt } from '../components/HoopsCourt';
import { PackActivitiesCard } from '../packFun/PackActivitiesCard';
import { currentPackFuns, isLive, myPackFuns, type MyPackFun } from '../packFun/packFunApi';
import { declineMovePack, getMovePackWaiting, getMyMove, type MovePackInvite } from '../move/moveApi';
import { refreshSnackNudges } from '../move/snackNudges';
import { useMyUses } from '../onboarding/myUses';
import { declineFastPack, endFast, getFastingWaiting, getMyFasting, noteStreak, startFast, type FastPackInvite, type MyFasting } from '../fasting/fastingApi';
import { RingHoldMenu, type RingAction } from '../home/RingHoldMenu';
import { noteStretch } from '../move/stretchApi';
import type { RingKind } from '../home/YourDayCard';
import { useActiveRecording } from '../record/useActiveRecording';
import { useLiveSession } from '../home/liveSession';
import { PLANS, planLabel as fastPlanLabel } from '../fasting/fasting';
import { scheduleFastingReminders } from '../fasting/fastingReminders';
import { DEFAULT_HUNT_LABELS, type HuntLabels } from '../labels/types';
import { fmtDist, unitShort } from '../units/distance';

interface PrimaryChallenge {
  challenge: Challenge;
  board: BoardEntry[];
}

interface OtherActiveChallenge {
  id: string;
  name: string;
  kind: Challenge['kind'];
  endsAt: string;
  rank: number | null;
  total: number;
  // "A goal each" / "Miles each" rather than the Distance type's group name.
  distancePerPerson?: boolean;
  distanceGoalUnit?: Challenge['distanceGoalUnit'];
}

// What Today saves of its challenge section for the next open: only
// what doesn't change with anyone's steps (names, counts, invites).
// Standings, ranks and the featured challenge's card always wait for
// fresh data, so a step count on Today is never an old one.
interface TodayChallengesCache {
  challengeCounts: { active: number; finished: number } | null;
  otherActive: OtherActiveChallenge[];
  liveInvites: ChallengeInvite[] | null;
  featured: { id: string; name: string } | null;
}

// The banner's message is a single free-text field an admin types
// (see supabaseBanner.ts) — no separate "link" field. Rather than add
// backend/admin-console surface for that, this just auto-linkifies any
// http(s) URL already inside the text (an admin who wants a tappable
// link just needs to type the full https://... form, same as they'd
// paste into a chat app that does the same thing). Deliberately no
// bare-domain matching (e.g. "houndchallenge.net" with no scheme) —
// that's a much easier way to false-positive on ordinary sentences.
const URL_PATTERN = /(https?:\/\/[^\s]+)/gi;
const URL_TRAILING_PUNCTUATION = /[.,!?)'"]+$/;

// The banner's {if platform=ios version!=1.3.0}...{/if} blocks and
// {version}: lib/bannerTemplate.ts, resolved for this phone.
const resolveBannerMessage = (raw: string) => resolveBanner(raw, { version: APP_VERSION, platform: Platform.OS });

function linkifyBannerText(resolved: string, linkColor: string): React.ReactNode[] {
  return resolved
    .split(URL_PATTERN)
    .map((part, i) => {
      if (!/^https?:\/\//i.test(part)) return <Text key={i}>{part}</Text>;
      // A URL followed directly by sentence punctuation (no space) would
      // otherwise swallow that punctuation into the link itself.
      const trailingMatch = part.match(URL_TRAILING_PUNCTUATION);
      const trailing = trailingMatch?.[0] ?? '';
      const url = trailing ? part.slice(0, -trailing.length) : part;
      return (
        <Text key={i}>
          <Text
            style={{ color: linkColor, textDecorationLine: 'underline' }}
            onPress={() => Linking.openURL(url).catch(() => {})}
          >
            {url}
          </Text>
          {trailing}
        </Text>
      );
    });
}

// Whether a two-way hunt's lead should read in miles or steps depends on
// what it's actually scored on (see src/challenges/scoring.ts) — a
// device_steps hunt has totalDistanceMi stuck at 0 (recordProgress only
// gets real distance from HealthKit's own snapshot, which a steps-scored
// sync still writes, but a hunt's *lead* should track whatever it's
// actually racing on, not just whichever field happens to be nonzero).
//
// Uses huntEffectiveMetric, not the raw totals — once a head start has
// ended, the Hunter's side of this needs to read as "what they've closed
// since then," or this headline would flatly contradict withHuntCatches'
// own catch condition (e.g. showing "2,000 steps behind" for a Hunter
// who, credit included, still has 20,000 to go).
function huntLeadMetric(
  me: BoardEntry,
  rival: BoardEntry,
  challenge: Challenge,
): { lead: number; unit: 'mi' | 'steps'; meTotal: number; rivalTotal: number } {
  const sortBy = boardSortFor(challenge);
  const meMetric = huntEffectiveMetric(me, sortBy);
  const rivalMetric = huntEffectiveMetric(rival, sortBy);
  const unit = sortBy === 'distance' ? 'mi' : 'steps';
  return { lead: meMetric - rivalMetric, unit, meTotal: meMetric, rivalTotal: rivalMetric };
}

function formatLead(value: number, unit: 'mi' | 'steps'): string {
  return unit === 'mi' ? fmtDist(value) : `${Math.round(value).toLocaleString()} steps`;
}

function ticTacGoHeadline(name: string, game: TicTacGoGame | null, userId: string | null, board: BoardEntry[]): string {
  const nameOf = (id: string | null) => board.find((r) => r.userId === id)?.name ?? 'Your opponent';
  if (!game) return `Getting ${name} ready.`;
  if (game.status === 'waiting') return `Waiting for your opponent to join ${name}.`;
  if (game.status === 'won') {
    return game.winnerUserId === userId ? `You won ${name} with three in a row!` : `${nameOf(game.winnerUserId)} won ${name}.`;
  }
  if (game.status === 'draw') return `${name} ended in a draw.`;
  if (!game.turnStartedAt || new Date(game.turnStartedAt).getTime() > Date.now()) return `${name} starts soon.`;
  const timeLeft = formatTimeLeft(turnDeadline(game.turnStartedAt));
  return game.turnUserId === userId
    ? `Your move in ${name} — ${timeLeft}.`
    : `${nameOf(game.turnUserId)}’s move in ${name} — ${timeLeft}.`;
}

function rallyHeadline(name: string, game: RallyGame | null, userId: string | null, board: BoardEntry[]): string {
  const nameOf = (id: string | null) => board.find((r) => r.userId === id)?.name ?? 'Your opponent';
  if (!game) return `Getting ${name} ready.`;
  const waiting = game.players.filter((p) => !p.joined).length;
  if (game.status === 'waiting') return `Waiting for ${waiting === 1 ? 'your opponent' : `${waiting} players`} to join ${name}.`;
  const myTeam = rallyTeamOf(game, userId) ?? 'a';
  const otherTeam = myTeam === 'a' ? 'b' : 'a';
  const others = rallyTeamMembers(game, otherTeam).map((m) => nameOf(m.playerId)).join(' and ');
  const mine = myTeam === 'a' ? game.gamesA : game.gamesB;
  const theirs = myTeam === 'a' ? game.gamesB : game.gamesA;
  if (game.status === 'won') {
    return game.winnerTeam === myTeam ? `You won ${name} ${mine}–${theirs} in games!` : `${others} won ${name} ${theirs}–${mine}.`;
  }
  if (game.status === 'draw') return `${name} ran out of time level — a draw.`;
  if (!game.sideSince || new Date(game.sideSince).getTime() > Date.now()) return `${name} starts soon.`;
  const need = (game.targetSteps ?? 0) * (game.smashArmed ? 2 : 1);
  const left = formatRallyTimeLeft(game.dueAt);
  if (game.sideUserId === userId) return `Shuttle’s on your side in ${name}: ${formatSteps(need)} ${formatRallyDue(game.dueAt)}, ${left} left.`;
  if (game.sideTeam === myTeam) return `${nameOf(game.sideUserId)} has your side’s return in ${name}: ${formatSteps(need)}, ${left} left.`;
  return `${nameOf(game.sideUserId)} has the shuttle in ${name}: ${formatSteps(need)}, ${left} left.`;
}

// A pinned game of Hoops: the score from your side, or the result.
function hoopsHeadline(name: string, game: HoopsGame | null): string {
  if (!game) return `Getting ${name} ready.`;
  const me = game.players.find((p) => p.id === game.me);
  const mine = me?.team ?? 'home';
  const theirs = mine === 'home' ? 'away' : 'home';
  const us = game.teams[mine].score;
  const them = game.teams[theirs].score;
  if (game.status === 'final') {
    return game.winner == null ? `${name} ended ${us}–${them}, a tie.` : game.winner === mine ? `You won ${name} ${us}–${them}!` : `You lost ${name} ${us}–${them}.`;
  }
  if (game.status === 'upcoming' || !game.line.some((l) => l.played)) return `Tip-off in ${name}: every step today takes a shot.`;
  const next = game.line.find((l) => !l.played)?.label ?? '';
  const standing = us > them ? `you lead ${us}–${them}` : us < them ? `you trail ${us}–${them}` : `tied at ${us}`;
  return `${name}: ${standing}${next ? `, ${next} today` : ''}.`;
}

// A pinned round of Golf: where your ball is and how you stand.
function golfHeadline(name: string, game: GolfGame | null): string {
  if (!game) return `Getting ${name} ready.`;
  const me = game.players.find((p) => p.userId === game.me);
  if (!me) return `${name} at ${game.course.name}.`;
  const field = [...game.players].sort((a, b) => a.toPar - b.toPar);
  const pos = field.findIndex((p) => p.userId === me.userId) + 1;
  const standing = me.thru > 0 ? ` ${toParText(me.toPar)}${game.players.length > 1 ? `, ${ordinal(pos)}` : ''}.` : '';
  if (game.status === 'final') return game.winner === game.me ? `You won ${name}!` : `${name} is over: you shot ${toParText(me.toPar)}.`;
  if (me.done) return `You’ve finished ${name}:${standing}`;
  if (game.status === 'upcoming') return `${name} tees off soon at ${game.course.name}.`;
  const hole = game.course.holes[(me.hole - 1) % Math.max(1, game.course.holes.length)];
  const left = hole ? Math.hypot(hole.pin.d - me.ball.d, hole.pin.lat - me.ball.lat) : 0;
  const where = me.strokesOnHole === 0 ? `On the ${ordinal(me.hole)} tee` : `${distanceText(left)} out on the ${ordinal(me.hole)}`;
  return `${where} with ${game.banks.yards.toLocaleString()} yards banked.${standing}`;
}

// A pinned H-O-R-S-E: who's setting what, and the letters.
function horseHeadline(name: string, game: HorseGame | null, sw = 'steps'): string {
  if (!game) return `Getting ${name} ready.`;
  const me = game.players.find((p) => p.userId === game.me);
  const them = game.players.find((p) => p.userId !== game.me);
  if (game.status === 'final') return game.winner === game.me ? `You won ${name}!` : game.winner ? `${them?.name.split(' ')[0] ?? 'They'} won ${name}.` : `${name} ended in a tie.`;
  const themName = them?.name.split(' ')[0] ?? 'them';
  if (game.handsOn && game.live) {
    const t = game.live.turn;
    if (t?.mine) return t.kind === 'match' ? `Your turn in ${name}: match ${themName}'s shot.` : `Your turn in ${name}: set a shot.`;
    if (t) return t.kind === 'match' ? `${themName} is matching your shot in ${name}.` : `${themName} is setting a shot in ${name}.`;
    return `${name}: first to spell ${game.word} loses.`;
  }
  const letters = `You ${me?.letters || 'none yet'}, ${themName} ${them?.letters || 'none yet'}`;
  return game.setter === game.me
    ? `You’re setting in ${name}: ${game.shot.name}, ${game.shot.target.toLocaleString()} ${sw}. ${letters}.`
    : `Match the ${game.shot.name.toLowerCase()} in ${name}: ${game.shot.target.toLocaleString()} ${sw}. ${letters}.`;
}

function soccerHeadline(name: string, days: number, game: SoccerGame | null, userId: string | null): string {
  if (!game) return `Getting ${name} ready.`;
  const myTeam = soccerTeamOf(game, userId) ?? 'a';
  const us = myTeam === 'a' ? game.goalsA : game.goalsB;
  const them = myTeam === 'a' ? game.goalsB : game.goalsA;
  if (game.status === 'final') {
    return game.winnerTeam == null ? `${name} ended ${us}–${them}, a draw.` : game.winnerTeam === myTeam ? `You won ${name} ${us}–${them}!` : `You lost ${name} ${us}–${them}.`;
  }
  if (game.daysPlayed === 0) return `${name} kicks off — every step today counts.`;
  const standing = us > them ? `you lead ${us}–${them}` : us < them ? `you trail ${us}–${them}` : `level at ${us}–${them}`;
  return `${soccerClock(game.daysPlayed, days)} in ${name}: ${standing}.`;
}

// A pinned Cricket match: where the innings stands from your side, the
// chase once there is one, and the result at the end.
function cricketHeadline(name: string, game: CricketGame | null, onStrike: CricketOnStrike | null, userId: string | null): string {
  if (!game) return `Getting ${name} ready.`;
  if (game.status === 'final') return `${name}: ${cricketResultLine(game, [], userId)}`;
  const mine = cricketTeamOf(game, userId) ?? 'a';
  const bt = battingNow(game);
  const runs = bt === 'a' ? game.runsA : game.runsB;
  const wk = bt === 'a' ? game.wicketsA : game.wicketsB;
  const balls = bt === 'a' ? game.ballsA : game.ballsB;
  const who = bt === mine ? 'you’re' : 'they’re';
  const duty =
    onStrike?.batterId === userId ? ' You’re on strike today.' : onStrike?.bowlerId === userId ? ' You’re bowling today.' : '';
  if (game.innings === 2 && game.target != null) {
    const need = game.target - runs;
    const left = game.overs * 6 - balls;
    return `${name}: ${who} ${runs}/${wk}, ${need} needed from ${left} balls.${duty}`;
  }
  if (balls === 0) return `${name}: ${bt === mine ? 'you bat' : 'you bowl'} first.${duty}`;
  return `${name}: ${who} ${runs}/${wk} after ${oversLabel(balls)} overs.${duty}`;
}

// A pinned Hound'opoly: your place by net worth, your cash and deeds, or
// the board's own state once it's over — never the steps leaderboard,
// which is all zeros for this kind.
function houndopolyHeadline(name: string, game: HoundopolyGame | null, userId: string | null, finished: boolean): string {
  if (!game) return `Getting ${name} ready.`;
  const ranked = game.players.map((p) => ({ p, worth: houndopolyNetWorth(p, game.deeds) })).sort((a, b) => b.worth - a.worth);
  const at = ranked.findIndex((r) => r.p.userId === userId);
  if (at < 0) return `${name}: ${ranked.length} ${ranked.length === 1 ? 'player' : 'players'} on the board.`;
  const me = ranked[at];
  const deeds = game.deeds.filter((d) => d.ownerId === userId).length;
  if (finished) {
    return at === 0 ? `You won ${name}, worth ${me.worth.toLocaleString()} at the end!` : `You finished ${ordinal(at + 1)} of ${ranked.length} in ${name}, worth ${me.worth.toLocaleString()}.`;
  }
  if (me.p.bankrupt) return `You're bankrupt in ${name} — ${ordinal(at + 1)} of ${ranked.length}.`;
  const lead = at === 0 && ranked.length > 1 ? ` · ${(me.worth - ranked[1].worth).toLocaleString()} ahead` : '';
  return `${ordinal(at + 1)} of ${ranked.length} in ${name}: ${me.p.cash.toLocaleString()} cash · ${deeds} ${deeds === 1 ? 'square' : 'squares'} · worth ${me.worth.toLocaleString()}${lead}.`;
}

// The headline sentence + eyebrow for whichever real challenge Home
// decided to lead with — "Marcus is 7.4 mi behind you" was hand-authored
// for one specific hardcoded matchup, so a real version has to cover
// however many kinds of standing a real challenge can actually be in: a
// two-way gap (hunt, in whatever unit it's scored on), a rank in a bigger
// field, or nobody having logged anything yet.
// The Derby's line on Today: where you stand, your longest, and the swings
// waiting (0211).
function derbyHeadline(name: string, derby: { board: DerbyBoard | null; live: DerbyLive | null } | null, sw = 'steps'): string {
  const b = derby?.board;
  const ready = derby?.live?.swingsLeft ?? 0;
  const swings = ready > 0 ? ` ${ready} ${ready === 1 ? 'swing' : 'swings'} ready.` : '';
  if (b?.status === 'final') {
    const top = b.podium[0];
    const mine = b.me?.pos != null ? ` You finished ${derbyPos(b.me.pos, b.me.tied)}.` : '';
    return top ? `${top.name} won ${name} with ${top.hrs} home runs.${mine}` : `${name} is over.${mine}`;
  }
  if (b?.me && b.me.hrs > 0 && b.me.pos != null) {
    return `You're ${derbyPos(b.me.pos, b.me.tied)} of ${b.field.toLocaleString()} with ${b.me.hrs} home ${b.me.hrs === 1 ? 'run' : 'runs'}, longest ${b.me.longestFt} ft.${swings}`;
  }
  return `Step up to the plate in ${name}: your ${sw} buy the swings.${swings}`;
}

// The Shootout's line on Today: where you stand, how far behind the
// leader, and the kicks waiting (0221).
function shootoutHeadline(name: string, so: { board: ShootoutBoard | null; live: ShootoutLive | null } | null, sw = 'steps'): string {
  const b = so?.board;
  const ready = so?.live && so.live.canKick ? so.live.kicksLeft : 0;
  const kicks = ready > 0 ? ` ${ready} ${ready === 1 ? 'kick' : 'kicks'} ready.` : '';
  if (b?.status === 'final') {
    const top = b.podium[0];
    const mine = b.me?.pos != null ? ` You finished ${shootoutPos(b.me.pos, b.me.tied)}.` : '';
    return top ? `${top.name} won ${name} with ${top.points} goals.${mine}` : `${name} is over.${mine}`;
  }
  if (b?.me && b.me.pos != null && b.me.points > 0) {
    const leader = b.rows.find((r) => r.pos === 1 && !r.isMe);
    const behind = leader && b.me.pos > 1 ? `, ${leader.points - b.me.points} behind ${leader.name.split(' ')[0]}` : '';
    return `You're ${shootoutPos(b.me.pos, b.me.tied)} with ${b.me.points} ${b.me.points === 1 ? 'goal' : 'goals'}${behind}.${kicks}`;
  }
  return `Step up to the spot in ${name}: your ${sw} buy the kicks.${kicks}`;
}

// Punt, Pass & Kick's line on Today (0298): where you stand in points,
// how far behind the leader, and what's left to play today.
type PrimaryFootball = { state: FootballState | null; board: FootballBoard | null };
function footballHeadline(name: string, f: PrimaryFootball | null, sw = 'steps'): string {
  const st = f?.state;
  const b = f?.board;
  const left = st ? playsLeft(st) : 0;
  const plays = left > 0 ? ` ${left} ${left === 1 ? 'try' : 'tries'} left today.` : '';
  const me = b?.me ?? null;
  if (st?.over) {
    const top = b?.rows.find((r) => r.pos === 1);
    const mine = me && me.total > 0 ? ` You finished ${ordinal(me.pos)}.` : '';
    return top ? `${top.isMe ? 'You' : top.name} won ${name} with ${top.total.toLocaleString()} points.${top.isMe ? '' : mine}` : `${name} is over.${mine}`;
  }
  if (me && me.total > 0) {
    const leader = b?.rows.find((r) => r.pos === 1 && !r.isMe);
    const behind = leader && me.pos > 1 ? `, ${(leader.total - me.total).toLocaleString()} behind ${leader.name.split(' ')[0]}` : '';
    return `You're ${me.tied ? 'tied ' : ''}${ordinal(me.pos)} with ${me.total.toLocaleString()} points${behind}.${plays}`;
  }
  return `Take your tries in ${name}: a punt, a pass, a field goal and Breakaway. Your ${sw} buy extra tries.${plays}`;
}

// A Hound Bout's line on Today: the score, the last round, what's waiting (0225).
function boutHeadline(name: string, b: BoutLive | null, sw = 'steps'): string {
  if (!b) return `${name}: the first bell rings soon.`;
  const opp = b.opponent?.name.split(' ')[0] ?? 'your opponent';
  const t = b.card.reduce((x, r) => ({ m: x.m + r.mine, o: x.o + r.theirs }), { m: 0, o: 0 });
  if (b.status === 'final') {
    if (b.method === 'draw') return `${name} ended in a draw, ${t.m}–${t.o}.`;
    const won = b.winner === b.me;
    return b.method === 'ko'
      ? won ? `You knocked ${opp} out in round ${b.koRound}!` : `${opp} knocked you out in round ${b.koRound}. Rematch?`
      : won ? `You beat ${opp} on the cards, ${t.m}–${t.o}.` : `${opp} beat you on the cards, ${t.o}–${t.m}.`;
  }
  const waiting = b.combos > 0 ? ` ${b.combos} combinations to face.` : b.day.left > 0 && b.canAct ? ` ${b.day.left} exchanges ready.` : '';
  if (!b.opponent) return `Waiting for your opponent to accept ${name}.`;
  if (b.card.length === 0) return `Round 1 against ${opp}: every 1,500 ${sw} is an exchange.${waiting}`;
  const lead = t.m > t.o ? `You lead ${opp} ${t.m}–${t.o}` : t.m < t.o ? `${opp} leads you ${t.o}–${t.m}` : `Level with ${opp}, ${t.m}–${t.o}`;
  return `${lead} after ${b.card.length} ${b.card.length === 1 ? 'round' : 'rounds'}.${waiting}`;
}

// The Title Bout's line on Today (0227): the belt, the title fight, or
// your place and today's opponent.
function titleBoutHeadline(name: string, t: { live: BoutLive; tb: TitleBout } | null): string {
  if (!t) return `${name}: the first bell rings soon.`;
  const { live, tb } = t;
  const first = (n: string) => n.split(' ')[0];
  const ti = tb.title;
  if (ti?.winner) {
    return ti.winner === live.me ? `You won the ${name} belt!` : `${first(ti.winner === ti.a.id ? ti.a.name : ti.b.name)} took the ${name} belt.`;
  }
  const waiting = live.combos > 0 && live.canAct ? ` ${live.combos} combinations to face.` : live.canAct && live.day.left > 0 ? ` ${live.day.left} exchanges ready.` : '';
  if (ti?.mine) return `You’re fighting for the belt against ${first(live.me === ti.a.id ? ti.b.name : ti.a.name)}.${waiting}`;
  if (ti && tb.picks?.open && !tb.picks.mine) return `Title fight: ${first(ti.a.name)} vs ${first(ti.b.name)}. Pick your champion.`;
  if (tb.phase === 'upcoming') return `${name} starts soon: a new opponent every day, the top 2 fight for the belt.`;
  const place = tb.me && tb.me.daysFought > 0 ? `#${tb.me.pos} on the ladder with ${tb.me.pts} pts. ` : '';
  const opp = live.opponent ? (live.opponent.id ? first(live.opponent.name) : 'a sparring hound') : null;
  return `${place}${opp ? `Today: ${opp}.` : 'Your first fight is tomorrow.'}${waiting}`;
}

function heroCopy(
  primary: PrimaryChallenge,
  userId: string | null,
  labels: HuntLabels = DEFAULT_HUNT_LABELS,
  streakStatuses: Map<string, StreakStatus> = new Map(),
  bingoFilled: Set<BingoCategory> = new Set(),
  tttGame: TicTacGoGame | null = null,
  bingoCard: BingoCardRow | null = null,
  rallyGame: RallyGame | null = null,
  soccerGame: SoccerGame | null = null,
  houndopolyGame: HoundopolyGame | null = null,
  cricket: { game: CricketGame | null; onStrike: CricketOnStrike | null } = { game: null, onStrike: null },
  baseball: BaseballGame | null = null,
  doorsGame: DoorsGame | null = null,
  packGame: PackWarsGame | null = null,
  hoopsGame: HoopsGame | null = null,
  horseGame: HorseGame | null = null,
  golfGame: GolfGame | null = null,
  derby: { board: DerbyBoard | null; live: DerbyLive | null } | null = null,
  shootout: { board: ShootoutBoard | null; live: ShootoutLive | null } | null = null,
  bout: BoutLive | null = null,
  titleBout: { live: BoutLive; tb: TitleBout } | null = null,
  roulette: RouletteGame | null = null,
  chess: ChessGame | null = null,
  slots: SlotsGame | null = null,
  longshot: LongShotGame | null = null,
  bullseye: BullseyeGame | null = null,
  football: PrimaryFootball | null = null,
  lanes: PrimaryLanes | null = null,
  ramp: PrimaryRamp | null = null,
  putt: PrimaryPutt | null = null,
  breakaway: PrimaryBreakaway | null = null,
  pinball: PrimaryPinball | null = null,
  range: PrimaryRange | null = null,
  nets: PrimaryNets | null = null,
  threept: PrimaryThreePt | null = null,
  dunk: PrimaryDunk | null = null,
): { eyebrow: string; headline: string } {
  const { challenge, board } = primary;
  const daysElapsed = challengeDayNumber(challenge);
  const kindLabel = challenge.kind === 'hunt' ? huntKindName() : distanceKindLabel(challenge, CHALLENGE_TYPES.find((t) => t.id === challenge.kind)?.name ?? challenge.kind);
  const eyebrow = `DAY ${daysElapsed} OF ${challenge.durationDays} · ${kindLabel.toUpperCase()}`;

  // Bingo's own progress isn't steps/distance at all (board is always
  // all-zero for it — see bingoApi.ts), so it needs its own headline
  // rather than falling through to the generic rank/"no one's logged
  // anything" framing below, which would otherwise never change no
  // matter how many squares get filled.
  if (challenge.kind === 'bingo' && bingoCard) {
    const marked = new Set([...bingoFilled].filter((s) => bingoCard.squares.includes(s as never)));
    const { away } = lineStatus(bingoCard.squares, marked);
    return {
      eyebrow,
      headline: bingoCard.blackoutAt
        ? `Blackout! Every square on your card in ${challenge.name}.`
        : bingoCard.bingoAt
          ? `BINGO in ${challenge.name}! Keep going for the full card.`
          : away === 1
            ? `One square from BINGO in ${challenge.name}.`
            : `You’re ${away} squares from BINGO in ${challenge.name}.`,
    };
  }
  if (challenge.kind === 'bingo') {
    return {
      eyebrow,
      headline:
        bingoFilled.size === BINGO_SQUARE_COUNT
          ? `Blackout! You’ve filled every square in ${challenge.name}.`
          : `You’ve filled ${bingoFilled.size} of ${BINGO_SQUARE_COUNT} squares in ${challenge.name}.`,
    };
  }

  if (challenge.kind === 'tictacgo') {
    return { eyebrow, headline: ticTacGoHeadline(challenge.name, tttGame, userId, board) };
  }
  if (challenge.kind === 'rally') {
    return { eyebrow, headline: rallyHeadline(challenge.name, rallyGame, userId, board) };
  }
  if (challenge.kind === 'soccer') {
    return { eyebrow, headline: soccerHeadline(challenge.name, challenge.durationDays, soccerGame, userId) };
  }
  if (challenge.kind === 'cricket') {
    return { eyebrow, headline: cricketHeadline(challenge.name, cricket.game, cricket.onStrike, userId) };
  }
  if (challenge.kind === 'baseball') {
    return { eyebrow, headline: baseballHeadline(challenge.name, baseball, userId) };
  }
  if (challenge.kind === 'hoops') {
    return { eyebrow, headline: hoopsHeadline(challenge.name, hoopsGame) };
  }
  if (challenge.kind === 'horse') {
    return { eyebrow, headline: horseHeadline(challenge.name, horseGame, stepsWord(challenge)) };
  }
  if (challenge.kind === 'golf') {
    return { eyebrow, headline: golfHeadline(challenge.name, golfGame) };
  }
  if (challenge.kind === 'derby') {
    return { eyebrow, headline: derbyHeadline(challenge.name, derby, stepsWord(challenge)) };
  }
  if (challenge.kind === 'football') {
    return { eyebrow, headline: footballHeadline(challenge.name, football, stepsWord(challenge)) };
  }
  if (challenge.kind === 'bowling') {
    return { eyebrow, headline: lanesHeadline(challenge.name, lanes, stepsWord(challenge)) };
  }
  if (challenge.kind === 'ramproll') {
    return { eyebrow, headline: rampHeadline(challenge.name, ramp, stepsWord(challenge)) };
  }
  if (challenge.kind === 'puttputt') {
    return { eyebrow, headline: puttHeadline(challenge.name, putt, stepsWord(challenge)) };
  }
  if (challenge.kind === 'breakaway') {
    return { eyebrow, headline: breakawayHeadline(challenge.name, breakaway, stepsWord(challenge)) };
  }
  if (challenge.kind === 'nets') {
    return { eyebrow, headline: netsHeadline(challenge.name, nets) };
  }
  if (challenge.kind === 'threept') {
    return { eyebrow, headline: threePtHeadline(challenge.name, threept) };
  }
  if (challenge.kind === 'dunk') {
    return { eyebrow, headline: dunkHeadline(challenge.name, dunk) };
  }
  if (challenge.kind === 'pinball') {
    return { eyebrow, headline: pinballPrimaryHeadline(challenge.name, pinball, stepsWord(challenge)) };
  }
  if (challenge.kind === 'range') {
    return { eyebrow, headline: rangePrimaryHeadline(challenge.name, range, stepsWord(challenge)) };
  }
  if (challenge.kind === 'shootout') {
    return { eyebrow, headline: shootoutHeadline(challenge.name, shootout, stepsWord(challenge)) };
  }
  if (challenge.kind === 'bout') {
    return { eyebrow, headline: boutHeadline(challenge.name, bout, stepsWord(challenge)) };
  }
  if (challenge.kind === 'titlebout') {
    return { eyebrow, headline: titleBoutHeadline(challenge.name, titleBout) };
  }
  if (challenge.kind === 'doors') {
    return { eyebrow, headline: doorsHeadline(challenge.name, doorsGame) };
  }
  if (challenge.kind === 'roulette') {
    return { eyebrow, headline: rouletteHeadline(challenge.name, roulette) };
  }
  if (challenge.kind === 'slots') {
    return { eyebrow, headline: slotsHeadline(challenge.name, slots) };
  }
  if (challenge.kind === 'longshot') {
    return { eyebrow, headline: longshotHeadline(challenge.name, longshot) };
  }
  if (challenge.kind === 'bullseye') {
    return { eyebrow, headline: bullseyeHeadline(challenge.name, bullseye) };
  }
  if (challenge.kind === 'chess') {
    return { eyebrow, headline: chessHeadline(challenge.name, chess) };
  }
  if (challenge.kind === 'packs') {
    return { eyebrow, headline: packWarsHeadline(challenge.name, packGame) };
  }
  if (challenge.kind === 'houndopoly') {
    return { eyebrow, headline: houndopolyHeadline(challenge.name, houndopolyGame, userId, isChallengeFinished(challenge, board)) };
  }

  const me = userId ? board.find((r) => r.userId === userId) : undefined;
  const rival = board.find((r) => r.userId !== userId);
  const finished = isChallengeFinished(challenge, board);

  // A two-person hunt concluded by an actual catch gets its own, more
  // personal wording ("X caught you") — everything else that's finished
  // (a multi-Hunted hunt with nobody left to chase, or any challenge
  // whose clock simply ran out) falls through to the generic "who won"
  // announcement below instead of this screen's usual "your standing"
  // framing.
  if (challenge.kind === 'hunt' && board.length === 2 && me && rival) {
    if (me.role === 'zombie') {
      return { eyebrow, headline: `${rival.name} caught you. The chase is over.` };
    }
    if (rival.role === 'zombie') {
      return { eyebrow, headline: `You caught ${rival.name}! The chase is over.` };
    }
    if (!finished && !hasHeadStartElapsed(challenge)) {
      // The Hunter's real, already-logged total still exists during head
      // start — it just doesn't count toward a catch yet (see
      // withHuntCatches) — so this replaces the lead/behind framing below
      // rather than showing a number that would otherwise read as an
      // ongoing race nobody's actually allowed to close yet.
      const daysLeft = Math.max(1, Math.ceil((challenge.headStartDays ?? 0) - daysElapsedFraction(challenge)));
      const dayWord = daysLeft === 1 ? 'day' : 'days';
      if (me.role === 'hunter') {
        return { eyebrow, headline: `${rival.name} has a ${daysLeft}-${dayWord} head start left.` };
      }
      return { eyebrow, headline: `Your head start ends in ${daysLeft} ${dayWord} — log while you can.` };
    }
    if (!finished) {
      const { lead, unit, meTotal, rivalTotal } = huntLeadMetric(me, rival, challenge);
      if (meTotal === 0 && rivalTotal === 0) {
        return { eyebrow, headline: `${challenge.name} just started — no ${unit === 'mi' ? (unitShort() === 'km' ? 'distance' : 'miles') : 'steps'} logged yet.` };
      }
      const relation = lead >= 0 ? 'behind you' : 'ahead of you';
      return { eyebrow, headline: `${rival.name} is ${formatLead(Math.abs(lead), unit)} ${relation}.` };
    }
    // A 2-person hunt whose scheduled end passed without either side
    // ever being caught — falls through to "who won" below rather than
    // repeating the lead/behind framing on something that's already over.
  }

  // The viewer's own catch, for a hunt with more than one Hunted — the
  // 2-person branch above already covers that case (there, being caught
  // and the hunt ending are the same event). Here they aren't: Blaze or
  // Micah might still be out there even though you're a Zombie, so this
  // doesn't say "the chase is over" — just what happened to *you*. Checked
  // before the generic rank/"who won" framing below, which would
  // otherwise still report a stale rank for someone who's already out of
  // the running.
  if (challenge.kind === 'hunt' && me?.role === 'zombie' && !finished) {
    return {
      eyebrow,
      headline: `You've been caught — you're ${labels.zombie} now. ${challenge.name} continues without you.`,
    };
  }

  // Game of Tag is deliberately anti-competitive (see
  // 0045_tag_game_state.sql's own "no Hunter/Hunted-style ranking" note)
  // — a finished game never gets "who won" framing, even by proxy via
  // board rank. The recap of who was It, who got tagged, and who tagged
  // someone lives on the challenge's own detail screen instead (see
  // ChallengeDetailScreen's "Tag recap" card).
  // The daily chase (0181) has a winner, on points the board here
  // doesn't have: point to the challenge, where the standings are.
  if (challenge.kind === 'tag' && finished && challenge.tagMode === 'chase') {
    return { eyebrow, headline: `The chase is over in ${challenge.name}. See who won.` };
  }
  if (challenge.kind === 'tag' && finished) {
    return { eyebrow, headline: `${challenge.name} wrapped up — no winner, just a recap of how the chase went.` };
  }

  // A Distance Pool is the group against a shared target, not against
  // each other (see ChallengeDetailScreen's own "it's the whole group
  // against the goal" footnote) — the same "no winner" concern Tag
  // already had, just for a cooperative goal instead of a no-ranking
  // game. A finished pool never gets "X won" framing here either,
  // whether or not the group actually reached its target.
  // A goal for each person (0304): how many reached it, not the group's total.
  if (challenge.kind === 'distance' && finished && challenge.distancePerPerson) {
    const reached = reachedOwnGoal(challenge, board);
    return {
      eyebrow,
      headline:
        reached > 0
          ? `${challenge.name} wrapped up: ${reached} of ${board.length} reached their goal.`
          : `${challenge.name} wrapped up. Nobody reached their goal this time.`,
    };
  }
  if (challenge.kind === 'distance' && finished) {
    const goal = challenge.distanceGoalUnit === 'steps' ? challenge.distanceGoalSteps : challenge.distanceGoalMi;
    const total = board.reduce(
      (sum, r) => sum + (challenge.distanceGoalUnit === 'steps' ? r.totalSteps : r.totalDistanceMi),
      0,
    );
    const totalDisplay =
      challenge.distanceGoalUnit === 'steps' ? `${Math.round(total).toLocaleString()} steps` : fmtDist(total);
    const met = !!goal && total >= goal;
    return {
      eyebrow,
      headline: met
        ? `${challenge.name} wrapped up — the group hit its target!`
        : `${challenge.name} wrapped up — the group logged ${totalDisplay} together.`,
    };
  }

  // Daily Streak: "X won" by raw total is just as wrong here as it was
  // for the other two — someone eliminated early could still have
  // logged the single biggest total from one binge day, and if nobody
  // ever missed, there's no single winner at all, just co-survivors.
  // Guarded on streakStatuses actually having data (not just an empty
  // default) — same "nothing to say yet" treatment primaryTagRound
  // gets before its own fetch resolves.
  if (challenge.kind === 'streak' && finished && streakStatuses.size > 0) {
    const survivors = board.filter((r) => streakStatuses.get(r.userId)?.eliminatedOnDay == null);
    if (survivors.length === 0) {
      return { eyebrow, headline: `${challenge.name} wrapped up — everyone’s streak ended.` };
    }
    if (survivors.length === 1) {
      const only = survivors[0];
      return {
        eyebrow,
        headline: only.userId === userId ? `You won ${challenge.name} — the last one still on your streak!` : `${only.name} won ${challenge.name} — the last one still on their streak!`,
      };
    }
    return { eyebrow, headline: `${challenge.name} wrapped up — ${survivors.length} people made it the whole way.` };
  }

  // board is already sorted descending by whichever metric this
  // challenge is scored on (see buildBoard) — for a concluded hunt
  // specifically, the Hunter's total is guaranteed to be at least every
  // caught Hunted's, so board[0] is always the Hunter there too, with no
  // separate hunter-lookup needed.
  if (finished && board.some((r) => r.totalSteps > 0 || r.totalDistanceMi > 0)) {
    const winner = board[0];
    return {
      eyebrow,
      headline: winner.userId === userId ? `You won ${challenge.name}!` : `${winner.name} won ${challenge.name}.`,
    };
  }

  if (!me || board.every((r) => r.totalSteps === 0)) {
    return { eyebrow, headline: `${challenge.name} — no one's logged anything yet.` };
  }
  const rank = board.findIndex((r) => r.userId === userId) + 1;
  return { eyebrow, headline: `You're ${ordinal(rank)} of ${board.length} in ${challenge.name}.` };
}

// Today's pop-ups share one slot a day with What's new and the notifications
// ask (home/dailySlot.ts; Steve, Dec 2026: "limit things by days, not open or
// bringing to the foreground"). Small earned moments (achievements, records,
// goals done, the daily bonus) are toasts.
// Kinds where "3rd of 12" means something, for Today's one-line rows.
// A Daily Streak isn't ranked by total steps (who's still in is what
// counts), so it shows its type instead. Bingo is ranked, but by squares
// filled from its own rows, not by the step board (see the load below).
const RANKED_KINDS = new Set<Challenge['kind']>(['steps', 'distance', 'bingo', 'hunt']);
// "6 days left", "Ends today".
function timeLeftLabel(endsAt: string, now: number = Date.now()): string {
  const days = Math.ceil((new Date(endsAt).getTime() - now) / 86_400_000);
  return days <= 1 ? 'Ends today' : `${days} days left`;
}
// Finish setting up (and its Bones) is retired with Your first week (Dec 2026).
const GET_STARTED_ON = false as boolean;
const NEEDS_YOU_LIMIT = 3;
const TRY_NOT_NOW_KEY = 'today:try-not-now';
// Globals left off Today that this phone's person has seen on the flag.
const GLOBALS_SEEN_KEY = 'today:globals-seen:';

// A club game's second line in Needs you (0252): the game, how long,
// who's in, and when joining closes.
function clubGameSub(w: ClubWaiting): string {
  const kind = w.kind === 'hunt' ? huntKindName() : (CHALLENGE_TYPES.find((t) => t.id === w.kind)?.name ?? w.kind);
  const days = Math.max(1, Math.round((new Date(w.endsAt).getTime() - new Date(w.startsAt).getTime()) / 86_400_000));
  const closes = new Date(w.closesAt);
  const time = closes.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const sameDay = closes.toDateString() === new Date().toDateString();
  const by = sameDay ? time : `${closes.toLocaleDateString(undefined, { weekday: 'short' })} ${time}`;
  return `${kind} · ${days} ${days === 1 ? 'day' : 'days'} · ${w.players} in · join by ${by}`;
}

// Where Today's links go: a tab, or a screen that used to be a tab and
// now opens from You.
export type HomeDestination = MainTabParam | 'stats' | 'healthData' | 'goals' | 'kennel' | 'setup' | 'journey' | 'settings' | 'fetchTrail' | 'bonePile' | 'pupUp' | 'gamesJoin';

// The last day the Goals card was counted as showing (0287).
let goalsCardSeenDay: string | null = null;

export function HomeScreen({
  onOpenChallenge,
  onGoTab,
  onOpenAchievements,
  onOpenPackFun,
  onOpenAction,
}: {
  onOpenChallenge: (challengeId: string) => void;
  onGoTab: (dest: HomeDestination) => void;
  onOpenAchievements: () => void;
  onOpenPackFun: (packId: string) => void;
  // A Needs you button: the game's own screen (the ring, the court...).
  onOpenAction: (route: ActionRoute) => void;
}) {
  const { user } = useAuth();
  const quietDay = useFreshStart(user?.id);
  // The day's one slot (home/dailySlot.ts): re-renders as it's taken.
  useDailySlot(user?.id);
  const health = useHealthProvider();
  // Breathless minutes (0315): the row under Your day's rings once it's on.
  const breathless = useBreathless(health);
  const { colors, text } = useTheme();
  const { labelsForOrg } = useLabels();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [snap, setSnap] = useState<HealthSnapshot | null>(null);
  const [workouts, setWorkouts] = useState<WorkoutSample[]>([]);
  // Progress on every goal, for the card at the top and for the Hound's
  // reminders, which are rescheduled whenever it changes.
  const goalProgress = useGoalProgress(snap, workouts);
  // Whether yesterday's goals were met, for the catch-up claim below.
  const yesterdayGoalsEarned = useYesterdayGoalsEarned(snap, workouts);
  useEffect(() => {
    if (goalProgress) updateHound({ progress: goalProgress });
  }, [goalProgress]);
  // Goal setup on Today, opened from the goals card. New accounts set
  // theirs in the setup wizard (src/onboarding/SetupWizardScreen.tsx).
  const { goalsSet, onServer: goalsOnServer } = useGoals();
  const [setupOpen, setSetupOpen] = useState(false);
  // null = either no real active challenge to headline, or the fetch
  // below hasn't resolved yet — same "never break the screen, just fall
  // back" pattern ChallengesScreen uses for its own list. Distinct from
  // loadingPrimary below: this screen used to show the sample "Marcus"
  // content immediately and swap it out once the real fetch resolved,
  // which on a slow connection reads as "the app briefly shows someone
  // else's fake data" rather than "loading" — loadingPrimary lets the
  // render below tell those two states apart.
  const [primary, setPrimary] = useState<PrimaryChallenge | null>(null);
  // Only true when there's actually something async to wait for —
  // starts false when Supabase isn't configured, since the sample
  // fallback is the real, permanent content in that case, not a
  // placeholder for a fetch that's about to happen.
  const [loadingPrimary, setLoadingPrimary] = useState(isSupabaseConfigured);
  // Null until the fetch below resolves (or forever, unconfigured) —
  // the "N active · N finished" row stays hidden rather than showing a
  // misleading 0/0 while this is still loading.
  const [challengeCounts, setChallengeCounts] = useState<{ active: number; finished: number } | null>(null);
  // Every other active challenge, one line each under the main one: name,
  // where you stand, time left.
  const [otherActive, setOtherActive] = useState<OtherActiveChallenge[]>([]);

  // Same convention, independently, for challenge invites — the single
  // source of truth for both the "· N invited" badge below and the
  // actual invite cards, same shape ChallengesScreen's own liveInvites
  // already uses (down to the same provider call), so the two screens
  // can't quietly disagree about what's pending.
  const [liveInvites, setLiveInvites] = useState<ChallengeInvite[] | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  // Incoming friend requests — surfaced here too (not just buried at the
  // bottom of the Friends tab, under the invite-by-email/QR/code cards)
  // since responding to one doesn't need any of that other UI. Loaded
  // independently of the primary-challenge effect below: this list has
  // nothing to do with challenges, so it shouldn't wait on (or force a
  // re-run of) that heavier fetch.
  const [friendRequests, setFriendRequests] = useState<Friend[] | null>(null);
  const [respondingFriendId, setRespondingFriendId] = useState<string | null>(null);

  const loadFriendRequests = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const friends = await supabaseFriendsProvider.listFriends();
    setFriendRequests(friends.filter((f) => f.status === 'pending' && !f.requestedByMe));
  }, []);

  useEffect(() => {
    loadFriendRequests();
  }, [loadFriendRequests]);

  // Pack Activities on now or coming up (0192/0193), for Needs you.
  const [packActivities, setPackActivities] = useState<MyPackFun[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured) return;
      myPackFuns()
        .then((l) => setPackActivities(currentPackFuns(l)))
        .catch(() => {});
    }, []),
  );

  // Fasting (0261): the Today tile once you've started a fast, and pack
  // fast invites for Needs you.
  const [fasting, setFasting] = useState<MyFasting | null>(null);
  // Ticked Intermittent fasting in the wizard (0272): the tile shows
  // before a first fast too.
  const myUses = useMyUses();
  const fastingPicked = !!myUses?.includes('fasting');
  // Customize Today's extras (0278): all off until turned on.
  const extras = useTodayExtras();
  const [fastInvites, setFastInvites] = useState<FastPackInvite[]>([]);
  const [fastNow, setFastNow] = useState(Date.now());
  const loadFasting = useCallback(() => {
    if (!isSupabaseConfigured) return;
    getMyFasting()
      .then((f) => {
        setFasting(f);
        scheduleFastingReminders(f);
        if (f.age === 'ok') {
          getFastingWaiting()
            .then(setFastInvites)
            .catch(() => {});
        } else {
          setFastInvites([]);
        }
      })
      .catch(() => {});
  }, []);
  // Hold a Your day ring for its shortcuts (0357).
  const [ringHold, setRingHold] = useState<RingKind | null>(null);
  const recordingNow = useActiveRecording();
  // A recording or Just stretch going: the yard's Move ring shows it.
  const liveNow = useLiveSession();
  const ringAct = (a: RingAction) => {
    noteTodayTap(`ring_${a}` as TodayTap);
    switch (a) {
      case 'record':
      case 'recording':
        return onOpenAction(['Record', undefined]);
      case 'reps':
        return onOpenAction(['Reps', undefined]);
      case 'breathe':
        return onOpenAction(['Breathe', { place: 'ring' }]);
      case 'still':
        return onOpenAction(['Move', { still: true }]);
      case 'stretch':
        noteStretch('ring_tap');
        return onOpenAction(['Move', { stretch: true }]);
      case 'log':
        return onOpenAction(['Move', { log: true }]);
      case 'move':
        return onOpenAction(['Move', undefined]);
      case 'fasting':
        return onOpenAction(['Fasting', undefined]);
      case 'goals':
        return setOpenTile('goals');
      case 'rank':
        return onOpenAction(['MoveRank', undefined]);
      case 'stats':
        return navRef.current.onGoTab('stats');
      case 'fast_start': {
        // Fasting asks the age question on its first open: until then, start there.
        if (!fasting || fasting.age !== 'ok') return onOpenAction(['Fasting', undefined]);
        const plan = fasting.planHours;
        startFast(plan, null)
          .then(() => {
            loadFasting();
            setToasts((cur) => [...cur.slice(0, 3), { id: `fast-start-${Date.now()}`, text: `Your ${fastPlanLabel(plan)} fast has started`, Icon: HourglassMediumIcon }]);
          })
          .catch((e) => Alert.alert('Couldn’t start your fast', e instanceof Error ? e.message : 'Try again.'));
        return;
      }
      case 'fast_end': {
        const o = fasting?.open;
        if (!o) return;
        const hours = Math.max(0, (Date.now() - new Date(o.startedAt).getTime()) / 3600000);
        Alert.alert(
          'End your fast?',
          hours >= o.goalHours
            ? `${hours.toFixed(1)} hours: your ${fastPlanLabel(o.goalHours)} goal is done.`
            : `${hours.toFixed(1)} of ${o.goalHours} hours. ${hours >= PLANS[0].hours ? 'It still counts toward your streak.' : `A fast under ${PLANS[0].hours} hours doesn’t count toward your streak.`}`,
          [
            { text: 'Keep going', style: 'cancel' },
            {
              text: 'End fast',
              style: 'destructive',
              onPress: () =>
                endFast(null, new Date(), fasting)
                  .then((res) => {
                    loadFasting();
                    const text = res.pending
                      ? 'Your fast is ended. It syncs when you’re back online'
                      : `Fast ended: ${res.hours.toFixed(1)} h${res.onPlan ? ', on plan' : ''}${res.bones + res.milestoneBones > 0 ? ` · +${res.bones + res.milestoneBones} Bones` : ''}`;
                    setToasts((cur) => [...cur.slice(0, 3), { id: `fast-end-${Date.now()}`, text, Icon: HourglassMediumIcon, onPress: () => onOpenAction(['Fasting', undefined]) }]);
                  })
                  .catch((e) => Alert.alert('Couldn’t end your fast', e instanceof Error ? e.message : 'Try again.')),
            },
          ],
        );
        return;
      }
    }
  };
  useFocusEffect(
    useCallback(() => {
      loadFasting();
      setFastNow(Date.now());
    }, [loadFasting]),
  );
  useFocusEffect(
    useCallback(() => {
      if (!isSupabaseConfigured) return;
      // Your first week (0282) is retired (Steve, Dec 2026, for the launch:
      // "do not need to have the first 3-5 things that pop up that give you
      // bones, that's excessive now"). Not asking the server also means no
      // path is started and no step is paid. The card's code stays for now.
      setStarter(null);
      setStarterChecked(true);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  useEffect(() => {
    if (!fasting?.open) return;
    const t = setInterval(() => setFastNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, [fasting?.open]);
  const [respondingFastId, setRespondingFastId] = useState<string | null>(null);
  // Move together invites (0275), and keeping Movement snacks' nudges
  // filled in for the next days.
  const [moveInvites, setMoveInvites] = useState<MovePackInvite[]>([]);
  // Asked to pair up (0439): a row in Needs you.
  const [pairInvites, setPairInvites] = useState<Pair[]>(cachedPairs()?.invites ?? []);
  useEffect(() => {
    getPairs().catch(() => {});
    return onPairs((p) => setPairInvites(p.invites));
  }, []);
  // Today's Move points, for Your day.
  const [movePts, setMovePts] = useState<number | null>(null);
  const loadMoveInvites = useCallback(() => {
    if (!isSupabaseConfigured) return;
    getMovePackWaiting().then(setMoveInvites).catch(() => {});
    getMyMove()
      .then((m) => setMovePts(m ? m.pts : null))
      .catch(() => {});
  }, []);
  useFocusEffect(
    useCallback(() => {
      loadMoveInvites();
      refreshSnackNudges().catch(() => {});
    }, [loadMoveInvites]),
  );

  // Club games you can still join (0252), for Needs you: posted to one of
  // your clubs, until you join, say Not now, or joining closes.
  const [clubWaiting, setClubWaiting] = useState<ClubWaiting[]>([]);
  const [respondingClubId, setRespondingClubId] = useState<string | null>(null);
  const loadClubWaiting = useCallback(() => {
    if (!isSupabaseConfigured) return;
    getClubWaiting()
      .then(setClubWaiting)
      .catch(() => {
        // Nothing waiting rather than a broken tile (also before 0252 is run).
      });
  }, []);
  useFocusEffect(loadClubWaiting);

  const respondToFriendRequest = async (friendshipId: string, accept: boolean) => {
    setRespondingFriendId(friendshipId);
    try {
      if (accept) await supabaseFriendsProvider.acceptFriendRequest(friendshipId);
      else await supabaseFriendsProvider.removeFriendship(friendshipId);
      await loadFriendRequests();
    } catch {
      // Same "no error UI yet" convention as respondToInvite below — a
      // stale request silently stops responding rather than crashing.
    } finally {
      setRespondingFriendId(null);
    }
  };

  // The admin-controlled Home announcement — see 0050_app_banner.sql and
  // src/banner/supabaseBanner.ts for the backend half. Dismissal is
  // purely local (AsyncStorage), keyed on the banner's own updatedAt: an
  // admin editing the message/timeframe bumps that, so a banner someone
  // already dismissed comes back if it's meaningfully changed, rather
  // than staying hidden forever once dismissed once.
  const BANNER_DISMISSED_KEY = 'homeBannerDismissedUpdatedAt';
  const [banner, setBanner] = useState<AppBanner | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    getAppBanner()
      .then(async (b) => {
        setBanner(b);
        const dismissedAt = await AsyncStorage.getItem(BANNER_DISMISSED_KEY).catch(() => null);
        setBannerDismissed(dismissedAt === b.updatedAt);
      })
      .catch(() => {
        // Same "never break the screen" convention as the rest of
        // Home's own fetches — the banner just never appears.
      });
  }, []);

  const dismissBanner = () => {
    setBannerDismissed(true);
    if (banner) {
      AsyncStorage.setItem(BANNER_DISMISSED_KEY, banner.updatedAt).catch(() => {
        // Best-effort — the banner still hides for the rest of this
        // session even if the dismissal doesn't survive a restart.
      });
    }
  };

  // Resolved once here rather than inline in JSX, so both showBanner and
  // the render below agree on the same text — a conditional banner with
  // no branch matching this device's version (and no {else}) resolves to
  // '', which should hide the banner entirely rather than show an empty bar.
  const resolvedBannerMessage = banner ? resolveBannerMessage(banner.message) : '';
  const showBanner = !!banner && isBannerActive(banner) && !bannerDismissed && resolvedBannerMessage.trim().length > 0;

  const currencyName = useCurrencyName();
  // Read from inside reload() without making it a dependency — a
  // currency name arriving late shouldn't re-run every fetch.
  const currencyNameRef = useRef(currencyName);
  currencyNameRef.current = currencyName;
  // Same for the navigation props a toast's tap uses: they're new
  // functions on every render of MainScreen.
  const navRef = useRef({ onGoTab, onOpenAchievements });
  navRef.current = { onGoTab, onOpenAchievements };

  // Small news that arrives after this app open has had its one pop-up
  // (see takePopup) — shown one at a time at the bottom of the screen.
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  // Toasts here are nearly all Bones news (an award, a purchase, a
  // bounty), so each one also has the top bar re-read the balance.
  // At most four queued: a first day could line up the bonus, three
  // achievements and a record, half a minute of toasts. What's dropped is
  // still on its own screen (Achievements, Stats & records).
  const pushToast = useCallback((t: ToastMessage) => {
    setToasts((cur) => (cur.length >= 4 ? cur : [...cur, t]));
    notifyBonesChanged();
  }, []);
  // The ✕ on the holiday pill: decorations off at once, Undo first in line.
  const hideHoliday = useCallback(() => {
    setTodayExtra('holiday', false)
      .then(() =>
        setToasts((cur) => [
          {
            id: `holiday-hidden-${Date.now()}`,
            text: 'Decorations hidden',
            action: 'Undo',
            onPress: () => {
              setTodayExtra('holiday', true).catch(() => {});
            },
          },
          ...cur.slice(0, 3),
        ]),
      )
      .catch((e: Error) => Alert.alert('Couldn’t hide them', e.message));
  }, []);
  // A challenge from the Your challenges sheet becomes the one pinned on
  // Today (the old one is unpinned), and the sheet shows it at once.
  const pinning = useRef(false);
  // Your games on Today, your way (0356): the pinned one, each game's
  // hidden / place / who you play, the hold menu, and a drag in the sheet.
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [gamePrefs, setGamePrefs] = useState<Map<string, TodayGamePref>>(new Map());
  const [holdGame, setHoldGame] = useState<YourGame | null>(null);
  const [sheetDragging, setSheetDragging] = useState(false);
  const setPref = (id: string, patch: Partial<TodayGamePref>) =>
    setGamePrefs((prev) => {
      const m = new Map(prev);
      const p = m.get(id);
      m.set(id, { id, hidden: p?.hidden ?? false, pos: p?.pos ?? null, vs: p?.vs ?? null, ...patch });
      return m;
    });
  const unpinFromToday = async (id: string, name: string) => {
    if (pinning.current) return;
    pinning.current = true;
    try {
      await supabaseChallengesProvider.setHighlighted(id, false);
      noteTodayTap('games_unpin');
      setPinnedId(null);
      setRefreshKey((k) => k + 1);
      setToasts((cur) => [...cur.slice(0, 3), { id: `unpin-${id}-${Date.now()}`, text: `${name} is unpinned`, Icon: PushPinSlashIcon }]);
    } catch (e) {
      Alert.alert('Could not unpin it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      pinning.current = false;
    }
  };
  const hideFromToday = async (id: string, name: string, hidden: boolean): Promise<void> => {
    const was = gamePrefs.get(id)?.hidden ?? false;
    setPref(id, { hidden });
    try {
      // A hidden game can't stay pinned.
      if (hidden && pinnedId === id) {
        await supabaseChallengesProvider.setHighlighted(id, false);
        setPinnedId(null);
        setRefreshKey((k) => k + 1);
      }
      await setTodayGameHidden(id, hidden);
      if (hidden) {
        setToasts((cur) => [
          ...cur.slice(0, 3),
          { id: `hide-${id}-${Date.now()}`, text: `${name} is hidden from Today`, Icon: EyeSlashIcon, action: 'Undo', onPress: () => hideFromToday(id, name, false) },
        ]);
      }
    } catch (e) {
      setPref(id, { hidden: was });
      Alert.alert('Your games', e instanceof Error ? e.message : 'Couldn’t save that.');
    }
  };
  const reorderOnToday = (ids: string[]) => {
    setGamePrefs((prev) => {
      const m = new Map(prev);
      ids.forEach((id, i) => {
        const p = m.get(id);
        m.set(id, { id, hidden: p?.hidden ?? false, vs: p?.vs ?? null, pos: i + 1 });
      });
      return m;
    });
    noteTodayTap('games_order');
    setTodayGameOrder(ids).catch((e) => Alert.alert('Your games', e instanceof Error ? e.message : 'Couldn’t save your order.'));
  };
  const pinFromToday = async (id: string, name: string) => {
    if (pinning.current) return;
    pinning.current = true;
    try {
      await supabaseChallengesProvider.setHighlighted(id, true);
      setRefreshKey((k) => k + 1);
      setToasts((cur) => [...cur.slice(0, 3), { id: `pin-${id}-${Date.now()}`, text: `${name} is pinned to Today`, Icon: PushPinIcon }]);
    } catch (e) {
      Alert.alert('Could not pin it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      pinning.current = false;
    }
  };

  // Goal days in a row, and the Bones for hitting every daily (or
  // weekly) goal, claimed as soon as the card shows them done.

  const { streak: goalStreak, refresh: refreshGoalStreak } = useGoalStreak(user?.id, goalProgress, (award) => {
    const bones = `+${award.bones} ${currencyNameRef.current}`;
    pushToast({
      id: `goal-${award.kind}-${Date.now()}`,
      text:
        award.kind === 'week'
          ? `${bones}: every weekly goal done`
          : `${bones}: every daily goal done${award.streak > 1 ? ` · ${award.streak} days in a row` : ''}`,
      Icon: FireIcon,
    });
  }, yesterdayGoalsEarned);

  // "Needs you" shows three things until expanded.
  const [needsYouExpanded, setNeedsYouExpanded] = useState(false);
  // Needs you muted for a while (Steve, Nov 2026): this phone only, until
  // then; read again when the app comes back, and cleared when it runs out.
  const [needsMutedUntil, setNeedsMutedUntil] = useState<Date | null>(null);
  useEffect(() => {
    getMutedUntil().then(setNeedsMutedUntil);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') getMutedUntil().then(setNeedsMutedUntil);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!needsMutedUntil) return;
    const ms = needsMutedUntil.getTime() - Date.now();
    const timer = setTimeout(() => setNeedsMutedUntil(null), Math.max(0, Math.min(ms, 2_147_000_000)));
    return () => clearTimeout(timer);
  }, [needsMutedUntil]);

  // Set only when claim_daily_bonus actually awards today's bonus (see
  // 0070_daily_bonus.sql) — drives the one-per-day popup; every later
  // claim the same day comes back awarded: false and leaves this alone.
  const [dailyBonus, setDailyBonus] = useState<DailyBonusResult | null>(null);
  // Newly unlocked achievements waiting to be shown — appended to, since
  // two quick reloads can each unlock something. Shown only once the daily
  // bonus popup (if any) has closed, never stacked on top of it.
  const [unlocked, setUnlocked] = useState<NewlyEarnedAchievement[]>([]);
  // Set when this open finds you a level up since last time (LevelUpModal).
  const [levelUp, setLevelUp] = useState<{ from: number; to: number; unlockedNames: string[] } | null>(null);
  // Moon forms (0264): a new rank's cut scene before the level-up card,
  // and the one-time catch-up for ranks reached before they shipped.
  const [moonPlay, setMoonPlay] = useState<{ forms: MoonForm[]; how: 'rankup' | 'catchup' } | null>(null);
  const [moonCatchup, setMoonCatchup] = useState<MoonForm[] | null>(null);
  // New-user "Get started" checklist (0074_onboarding_checklist.sql).
  // null = not loaded (or failed) — the card just doesn't render. Hidden
  // for good once the reward's claimed, or locally if dismissed.
  const GET_STARTED_DISMISSED_KEY = 'homeGetStartedDismissed';
  const [onboarding, setOnboarding] = useState<OnboardingStatus | null>(null);
  // Your first week (0282): new accounts' starter path, in place of Finish
  // setting up. Each step ticks (and pays) when Today next asks.
  const [starter, setStarter] = useState<StarterPath | null>(null);
  // Whether we've asked yet: until then Today doesn't know if this is a
  // new account, so the one line waits rather than flash in and out.
  const [starterChecked, setStarterChecked] = useState(!isSupabaseConfigured);
  const [claimingStarter, setClaimingStarter] = useState(false);
  const [getStartedDismissed, setGetStartedDismissed] = useState(true);
  const [claimingOnboarding, setClaimingOnboarding] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(GET_STARTED_DISMISSED_KEY)
      .then((v) => setGetStartedDismissed(v === '1'))
      .catch(() => setGetStartedDismissed(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dismissGetStarted = () => {
    setGetStartedDismissed(true);
    AsyncStorage.setItem(GET_STARTED_DISMISSED_KEY, '1').catch(() => {});
  };
  // "Turn on notifications" (src/notifications/pushPermission.ts) — once
  // someone has a friend or a challenge, so there's something worth
  // being notified about. Only while the phone has never been asked.
  const [offerPush, setOfferPush] = useState(false);
  useEffect(() => {
    let cancelled = false;
    shouldOfferPush().then((offer) => {
      if (!cancelled) setOfferPush(offer);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  // Personal records (0084_personal_records.sql): sync on focus (at most
  // every six hours), then celebrate anything beaten — here or on Your
  // data — once the other popups are done.
  const [newRecords, setNewRecords] = useState<NewRecord[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (!user?.id) return;
      let cancelled = false;
      const userId = user.id;
      (async () => {
        await syncPersonalRecords(health, userId);
        const pending = await takePendingNewRecords(userId);
        if (cancelled || pending.length === 0) return;
        {
          for (const rec of pending) {
            pushToast({
              id: `record-${rec.kind}-${rec.achievedOn}`,
              text: `New personal record: ${RECORD_TITLE[rec.kind]}`,
              Icon: MedalIcon,
              onPress: () => navRef.current.onGoTab('stats'),
            });
          }
        }
      })();
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, health]),
  );

  // "You got a nudge" (0082_nudges_reactions.sql) — nudges from the last
  // day, until dismissed. Dismissing remembers the newest one, so a new
  // nudge brings the card back.
  const NUDGES_DISMISSED_KEY = 'homeNudgesDismissedAt';
  const [nudges, setNudges] = useState<ReceivedNudge[]>([]);
  const [nudgesDismissedAt, setNudgesDismissedAt] = useState<string | null>(null);
  // Which tile's sheet is open (TodayTiles.tsx).
  const [openTile, setOpenTile] = useState<'goals' | 'water' | 'needs' | 'challenges' | 'week' | 'customize' | 'yard' | null>(null);
  // Today as your hound's yard (0441): what's open from the yard.
  const [yardFocus, setYardFocus] = useState<YardKey | null>(null);
  const todayView = useTodayView(user?.id);
  const yardOn = HAS_3D && todayView.view === 'yard';
  // Goals or Fasting across the top, for people who fast (remembered on
  // this phone; swipe between them).
  const [topCard, setTopCard] = useTodayTopCard();
  // The Goals card's look (0287), rings or hound trails.
  const goalsTileStyle = useGoalsTileStyle();
  // The days the Goals card (0287) was the one showing, once a day.
  useEffect(() => {
    if (!extras.goals_card || topCard !== 'classic') return;
    const day = new Date().toDateString();
    if (goalsCardSeenDay === day) return;
    goalsCardSeenDay = day;
    noteTodayTap('goals_card_seen');
  }, [extras.goals_card, topCard]);
  const topFasting = fasting?.age === 'ok' && !!fasting.startedAny;
  // Your rank among everyone on Hound today (0027_daily_step_totals.sql),
  // in Week in review's spot Thursday to Sunday.
  const [stepRank, setStepRank] = useState<StepRankChange | null>(null);
  // Today's Move rank among your country (0351), from 5 people there.
  const [countryRank, setCountryRank] = useState<{ code: string; name: string; rank: number; total: number } | null>(null);
  // The friends just above and below you today (0343), for the Step rank tile.
  const [stepNeighbors, setStepNeighbors] = useState<StepNeighborRow[]>([]);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      Promise.all([nudgesReceived(), AsyncStorage.getItem(NUDGES_DISMISSED_KEY).catch(() => null)])
        .then(([n, dismissedAt]) => {
          if (cancelled) return;
          setNudges(n);
          setNudgesDismissedAt(dismissedAt);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const visibleNudges = nudges.filter((n) => !nudgesDismissedAt || n.createdAt > nudgesDismissedAt);
  const dismissNudges = () => {
    const newest = nudges[0]?.createdAt ?? new Date().toISOString();
    setNudgesDismissedAt(newest);
    AsyncStorage.setItem(NUDGES_DISMISSED_KEY, newest).catch(() => {});
  };
  const claimGetStarted = async () => {
    if (!user?.id) return;
    setClaimingOnboarding(true);
    try {
      const bones = await claimOnboardingReward();
      setOnboarding((cur) => (cur ? { ...cur, rewardClaimed: true } : cur));
      Alert.alert('Nice start!', `+${bones} ${currencyName} added to your balance.`);
    } catch (e) {
      Alert.alert('Could not claim that', e instanceof Error ? e.message : 'Try again in a moment.');
    } finally {
      setClaimingOnboarding(false);
    }
  };
  // The latest claim, awarded or not — its streak and nextBones are what
  // tomorrow's local "your bonus is waiting" reminder is scheduled
  // against. Keyed on the two numbers, not the object, so a repeat
  // same-day claim doesn't needlessly reschedule an identical reminder.
  const [lastClaim, setLastClaim] = useState<DailyBonusResult | null>(null);
  // The Move board check-in (0359): null while Admin has it off.
  const [checkin, setCheckin] = useState<MoveCheckin | null>(null);
  // Weekly leagues (0440): your league on the Move board's line, and last
  // week's result once, as this open's pop-up.
  const league = useLeague();
  const [leagueMoment, setLeagueMoment] = useState<LeagueMoment | null>(null);
  const leagueMomentShown = useRef<string | null>(null);
  // 2026 in Hound (0453): the recap's window, its one pop-up, the yard's gift
  // and Classic's card.
  const [yearRecap, setYearRecap] = useState<YearRecapState | null>(null);
  const [yearPopup, setYearPopup] = useState(false);
  const yearPopupShown = useRef(false);
  // The Hound streak (0458): the top bar has its number; Today has its
  // moments (a stop, the launch), its evening action and Needs you's row.
  const { streak: houndStreak } = useHoundStreak(user?.id);
  const [streakMoment, setStreakMoment] = useState<'stop' | 'launch' | null>(null);
  const [collecting, setCollecting] = useState(false);
  const collectCheckin = async () => {
    if (collecting) return;
    setCollecting(true);
    try {
      const s = await collectMoveCheckin();
      setCheckin(s.on ? s : null);
      notifyBonesChanged();
      const got = (s.collected?.placeBones ?? 0) + (s.collected?.dailyBones ?? 0);
      if (got > 0) {
        pushToast({
          id: `checkin-${Date.now()}`,
          text: `+${got} ${currencyNameRef.current}`,
          Icon: BoneIcon,
        });
      }
    } catch (e) {
      Alert.alert('Couldn’t collect that', e instanceof Error ? e.message : 'Try again in a moment.');
    } finally {
      setCollecting(false);
    }
  };
  const lastClaimStreak = lastClaim?.streak ?? null;
  const lastClaimNextBones = lastClaim?.nextBones ?? null;
  useEffect(() => {
    if (lastClaimStreak === null || lastClaimNextBones === null) return;
    scheduleDailyBonusReminder(lastClaimStreak + 1, lastClaimNextBones, currencyName);
  }, [lastClaimStreak, lastClaimNextBones, currencyName]);

  // Only ever populated when `primary` itself turns out to be a 'tag'
  // challenge — see the effect below. Null otherwise, including while
  // that fetch is still in flight, which taggedBannerActive already
  // treats the same as "nothing to say" rather than showing a stale
  // banner from a previous primary challenge.
  const [primaryTagRound, setPrimaryTagRound] = useState<TagRound | null>(null);

  // Only ever populated when `primary` is a finished 'streak' challenge
  // — see the effect below. Empty otherwise (including while the fetch
  // is in flight), which heroCopy's own streak branch already treats
  // as "nothing to say yet."
  const [primaryStreakStatuses, setPrimaryStreakStatuses] = useState<Map<string, StreakStatus>>(new Map());

  // Only ever populated when `primary` is a 'bingo' challenge — see the
  // effect below. The viewer's own filled categories, not the whole
  // group's (that full leaderboard lives on the detail screen) — Home
  // only ever needs "your own card" for its hero copy and mini preview.
  const [primaryBingoFilled, setPrimaryBingoFilled] = useState<Set<BingoCategory>>(new Set());
  // The viewer's dealt card, when `primary` is a hound Bingo.
  const [primaryBingoCard, setPrimaryBingoCard] = useState<BingoCardRow | null>(null);
  // Only populated when `primary` is a Tic-Tac-Go game.
  const [primaryTttGame, setPrimaryTttGame] = useState<TicTacGoGame | null>(null);
  // Only populated when `primary` is a Rally.
  const [primaryRallyGame, setPrimaryRallyGame] = useState<RallyGame | null>(null);
  // Only populated when `primary` is a Soccer match.
  const [primarySoccerGame, setPrimarySoccerGame] = useState<SoccerGame | null>(null);
  // Only populated when `primary` is a Hound'opoly game.
  const [primaryHoundopoly, setPrimaryHoundopoly] = useState<HoundopolyGame | null>(null);
  // Every active Daily Doors, for Needs you and the pinned challenge's line.
  const [doorsGames, setDoorsGames] = useState<Map<string, DoorsGame>>(new Map());
  // Every active Hound Roulette (0236), for Needs you and the headline.
  const [rouletteGames, setRouletteGames] = useState<Map<string, RouletteGame>>(new Map());
  // Every active Paw Slots (0242), for Needs you and the headline.
  const [slotsGames, setSlotsGames] = useState<Map<string, SlotsGame>>(new Map());
  // Every active Long Shot (0247), for Needs you and the headline.
  const [longshotGames, setLongshotGames] = useState<Map<string, LongShotGame>>(new Map());
  // Every active Bullseye (0249), for Needs you and the headline.
  const [bullseyeGames, setBullseyeGames] = useState<Map<string, BullseyeGame>>(new Map());
  // Every active Hound Chess game (0238), for Needs you and the headline.
  const [chessGames, setChessGames] = useState<Map<string, ChessGame>>(new Map());
  const [packGames, setPackGames] = useState<Map<string, PackWarsGame>>(new Map());
  // Only populated when `primary` is a Cricket match.
  // Only populated when `primary` is a Baseball game.
  const [primaryBaseball, setPrimaryBaseball] = useState<{ game: BaseballGame | null; innings: BaseballInning[] }>({ game: null, innings: [] });
  const [primaryHoops, setPrimaryHoops] = useState<HoopsGame | null>(null);
  const [primaryHorse, setPrimaryHorse] = useState<HorseGame | null>(null);
  const [primaryGolf, setPrimaryGolf] = useState<GolfGame | null>(null);
  const [primaryDerby, setPrimaryDerby] = useState<{ board: DerbyBoard | null; live: DerbyLive | null } | null>(null);
  const [primaryShootout, setPrimaryShootout] = useState<{ board: ShootoutBoard | null; live: ShootoutLive | null } | null>(null);
  const [primaryFootball, setPrimaryFootball] = useState<PrimaryFootball | null>(null);
  const [primaryLanes, setPrimaryLanes] = useState<PrimaryLanes | null>(null);
  const [primaryRamp, setPrimaryRamp] = useState<PrimaryRamp | null>(null);
  const [primaryPutt, setPrimaryPutt] = useState<PrimaryPutt | null>(null);
  const [primaryBreakaway, setPrimaryBreakaway] = useState<PrimaryBreakaway | null>(null);
  const [primaryNets, setPrimaryNets] = useState<PrimaryNets | null>(null);
  const [primaryThreePt, setPrimaryThreePt] = useState<PrimaryThreePt | null>(null);
  const [primaryDunk, setPrimaryDunk] = useState<PrimaryDunk | null>(null);
  const [primaryPinball, setPrimaryPinball] = useState<PrimaryPinball | null>(null);
  const [primaryRange, setPrimaryRange] = useState<PrimaryRange | null>(null);
  const [primaryBout, setPrimaryBout] = useState<BoutLive | null>(null);
  const [primaryTitleBout, setPrimaryTitleBout] = useState<{ live: BoutLive; tb: TitleBout } | null>(null);
  const [primaryCricket, setPrimaryCricket] = useState<{ game: CricketGame | null; onStrike: CricketOnStrike | null }>({
    game: null,
    onStrike: null,
  });

  // The step-free parts of the challenge section from last time
  // (todayCache.ts), shown on open until this open's own data is in.
  // Never applied once fresh data has arrived, and saved again whenever
  // fresh data changes.
  const freshChallenges = useRef(false);
  const [cachedFeatured, setCachedFeatured] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    freshChallenges.current = false;
    if (!isSupabaseConfigured || !user?.id) return;
    let cancelled = false;
    readTodayCache<TodayChallengesCache>(user.id).then((saved) => {
      if (cancelled || !saved || freshChallenges.current) return;
      setChallengeCounts(saved.challengeCounts);
      setOtherActive(saved.otherActive);
      setLiveInvites(saved.liveInvites);
      setCachedFeatured(saved.featured);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  useEffect(() => {
    if (!freshChallenges.current || !user?.id) return;
    writeTodayCache<TodayChallengesCache>(user.id, {
      challengeCounts,
      // A place in the standings is step-based, so it isn't kept.
      otherActive: otherActive.map((c) => ({ ...c, rank: null })),
      liveInvites,
      featured: primary ? { id: primary.challenge.id, name: primary.challenge.name } : null,
    });
  }, [user?.id, primary, challengeCounts, otherActive, liveInvites]);

  // "What do I need to do right now" across every active challenge, not
  // just the primary one — Tag's "you're It," Tic-Tac-Go's "your move,"
  // an unfinished 75 Day checklist, or a manual-entry challenge nobody's
  // logged today. See pendingActions.ts's own comment on why this is a
  // pure reduction over already-fetched per-kind state, computed fresh
  // in the load effect below rather than stored.
  const [pendingActions, setPendingActions] = useState<PendingAction[]>([]);

  // Global Hound Challenges (0075_global_challenges.sql): only the ones
  // the viewer can still join or has already joined — one they missed
  // is just noise.
  const [globalChallenges, setGlobalChallenges] = useState<GlobalChallenge[]>([]);
  const [joiningGlobalId, setJoiningGlobalId] = useState<string | null>(null);
  // Paw Slots: what you're about to do, before Join (0242).
  const [slotsPreview, setSlotsPreview] = useState<GlobalChallenge | null>(null);
  // Try this (0281): when it's stepped aside until, and the kinds you've
  // played (null before 0281 or when it can't tell: shown, in plain order).
  const [tryThis, setTryThis] = useState<TryThisState | null>(null);
  // Not now hides it for the rest of the day on this phone (and counts
  // toward stepping aside for a week).
  const [tryNotNowDay, setTryNotNowDay] = useState<string | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(TRY_NOT_NOW_KEY).then(setTryNotNowDay).catch(() => {});
  }, []);
  const trySeen = useRef<string | null>(null);
  // The Globals Admin features in the yard (0448): first in Try this too.
  const [yardGlobals, setYardGlobals] = useState<YardGlobal[]>(cachedYardGlobals() ?? []);
  // Whether this server answered which Globals are On Today (0448's
  // yard_globals): until it has, Try this works as before and there's no flag.
  const [yardKnown, setYardKnown] = useState(cachedYardGlobals() !== null);
  useEffect(
    () =>
      onYardGlobals((s) => {
        setYardGlobals(s);
        setYardKnown(true);
      }),
    [],
  );
  const [globalsSeen, setGlobalsSeen] = useState<string[] | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    AsyncStorage.getItem(GLOBALS_SEEN_KEY + user.id)
      .then((v) => setGlobalsSeen(v ? (JSON.parse(v) as string[]) : []))
      .catch(() => setGlobalsSeen([]));
  }, [user?.id]);
  const loadGlobalChallenges = useCallback(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    getTryThis()
      .then(setTryThis)
      .catch(() => {});
    getYardGlobals().catch(() => {});
    listGlobalChallenges()
      .then((list) => setGlobalChallenges(list.filter((c) => c.joined || canJoin(c))))
      .catch(() => {
        // Same "never break the screen" convention as the rest of
        // Home's fetches — the card just stays hidden.
      });
  }, [user?.id]);

  const reload = useCallback(() => {
    loadGlobalChallenges();
    refreshGoalStreak();
    if (isSupabaseConfigured && user?.id) {
      // Every open/focus/resume lands here, and a repeat claim the same
      // day is a server-side no-op.
      // While Admin has the Move board check-in on (0359), the daily bonus
      // waits for its Collect instead of paying on open. Off, or before
      // 0359 has run, it's claimed on open as before.
      getLeague()
        .then((l) => {
          if (!l.on || !l.moment || leagueMomentShown.current === l.moment.week) return;
          return requestPopup('league').then((ok) => {
            if (!ok || !l.moment) return;
            leagueMomentShown.current = l.moment.week;
            setLeagueMoment(l.moment);
          });
        })
        .catch(() => {});
      refreshHoundStreak(true)
        .then(() => {
          const hs = currentHoundStreak();
          if (!hs?.enabled) return;
          const kind = hs.launch ? 'launch' : hs.moment ? 'stop' : null;
          if (!kind) return;
          return requestPopup('hound_streak').then((ok) => {
            if (ok) setStreakMoment(kind);
          });
        })
        .catch(() => {});
      getYearRecapState()
        .then((y) => {
          setYearRecap(y.on ? y : null);
          // The recap's numbers from Health, once a day while it's on (0476).
          if (y.on) syncYearRecapHealth(health).catch(() => {});
          if (!y.on || !y.popup || yearPopupShown.current) return;
          return requestPopup('year_recap').then((ok) => {
            if (!ok || yearPopupShown.current) return;
            yearPopupShown.current = true;
            setYearPopup(true);
          });
        })
        .catch(() => {});
      getMoveCheckin()
        .catch(() => null)
        .then((board) => {
          setCheckin(board?.on ? board : null);
          return board?.on ? null : claimDailyBonus();
        })
        .then(async (result) => {
          if (!result) return;
          setLastClaim(result);
          if (!result.awarded) return;
          // A toast (one a day, home/dailySlot.ts): the notifications ask
          // has its own turn.
          {
            pushToast({
              id: `bonus-${result.streak}-${Date.now()}`,
              text: `+${result.bonesAwarded} ${currencyNameRef.current} daily bonus${
                result.streak > 1 ? ` · ${result.streak}-day streak` : ''
              }`,
              Icon: BoneIcon,
            });
          }
        })
        .catch(() => {})
        // After the claim, so a login-streak achievement sees today's
        // streak (0072_achievements.sql).
        .then(() => checkAchievements())
        .then((earned) => {
          if (earned.length === 0) return;
          {
            for (const a of earned) {
              pushToast({
                id: `achievement-${a.id}`,
                text: `Achievement unlocked: ${a.name}`,
                Icon: TrophyIcon,
                onPress: () => navRef.current.onOpenAchievements(),
              });
            }
          }
        })
        .catch(() => {})
        // Your XP against what this phone saw last time: a new level gets
        // the level-up pop-up (or a toast, if this open already had one).
        // The first check on a phone just records where you are.
        .then(async () => {
          const myId = user.id;
          const { xpTotal } = await getMyHoundScore(myId);
          const key = `hound:seen-xp:${myId}`;
          const seenRaw = await AsyncStorage.getItem(key).catch(() => null);
          await AsyncStorage.setItem(key, String(xpTotal)).catch(() => {});
          if (seenRaw === null) return;
          const seenXp = Number(seenRaw);
          const from = levelProgressForXp(seenXp).level;
          const to = levelProgressForXp(xpTotal).level;
          if (to <= from) return;
          const unlockedNames = [...FRAMES, ...BACKGROUNDS, ...ICONS]
            .filter((i) => i.unlockXp != null && i.unlockXp > seenXp && i.unlockXp <= xpTotal)
            .map((i) => i.name);
          if (await requestPopup('level_up')) {
            const newForms = MOON_FORMS.filter((f) => f.level > from && f.level <= to);
            if (newForms.length > 0) setMoonPlay({ forms: newForms, how: 'rankup' });
            setLevelUp({ from, to, unlockedNames });
          } else {
            pushToast({
              id: `level-${to}`,
              text: `Level up! You're level ${to}, ${rankForLevel(to).name}`,
              Icon: TrophyIcon,
            });
          }
        })
        .catch(() => {})
        // Moon forms (0264): ranks reached before the scenes shipped get a
        // one-time "watch your hound's moon forms", if this open has room.
        .then(async () => {
          const ms = await getMoonState();
          if (!ms.catchupDue) return;
          const forms = MOON_FORMS.filter((f) => (ms.reached as string[]).includes(f.rank));
          if (forms.length > 0 && (await requestPopup('moon_catchup'))) setMoonCatchup(forms);
        })
        .catch(() => {})
        .then(() => getOnboardingStatus())
        .then(async (st) => {
          // Health connected but no steps synced yet (first thing in the
          // morning, or an iPad): tell the server, so the tick shows.
          if (st && !st.healthConnected && (await health.getAuthorizationStatus().catch(() => null)) === 'authorized') {
            await markHealthConnected();
            return (await getOnboardingStatus()) ?? st;
          }
          return st;
        })
        .then(setOnboarding)
        .catch(() => {});
    }
    health.getSnapshot().then((s) => {
      setSnap(s);
      if (!isSupabaseConfigured || !user?.id) return;
      // Today's total feeds everyone's Hound-users rank, which the Data
      // tab shows (0027_daily_step_totals.sql).
      // Then your rank among everyone today, for the step rank tile.
      // A refused read isn't 0 steps (0474): show it, don't save it. Nor
      // are sample numbers: the provider before the real one resolves, and
      // a phone with no usable Health (an Android 12 without Health
      // Connect) stays on it, whose 8,432 was saved as their steps every
      // day (Dec 2026).
      (s.stepsReadFailed || health.platform === 'mock' ? Promise.resolve() : recordDailyStepTotal(user.id, s.stepsToday))
        .catch(() => {
          // Same "never break the screen" convention as the rest of
          // Home's own fetches.
        })
        // Move rank (0346): by steps + Move points.
        .then(() => getMyDailyMoveRankChange())
        .then(setStepRank)
        // Among your own country too (0351), from 5 people there.
        .then(() => getMyMoveRankCountry())
        .then(setCountryRank)
        .then(() => getMyMoveNeighbors())
        .then((n) => setStepNeighbors(n.rows))
        .catch(() => {});
    }).catch(() => {
      // Same convention: a health read that fails leaves the last numbers.
    });
    // Today's workout count. 50 most recent is the same window the Data
    // tab's readiness card uses. The app-wide sync (syncAllChallenges, run
    // above and on every return to Hound) sends them to the server.
    health.getRecentWorkouts(50).then((w) => {
      setWorkouts(w);
    });
    // Your Journey's miles, and a notification when you pass a stop
    // (never throws); then the journey itself, for its tile.
    if (isSupabaseConfigured && user?.id) {
      syncJourney(user.id, health)
        .then(getMyJourney)
        .then(async (j) => {
          setJourney(j);
          // A stop you've reached since last time gets its moment
          // (StopReachedModal), one of Today's pop-ups. Not marked shown
          // until it actually gets the pop-up, so it keeps until then.
          const course = j ? courseById(j.courseId) : undefined;
          if (!j || !course) return;
          const stop = await pendingStopMoment(j, course);
          if (!stop || !(await requestPopup('journey'))) return;
          await markStopMomentShown(j.id, stop);
          const friendsHere = await friendsOnCourse(course.id)
            .then((fs) => fs.filter((f) => f.finishedAt || f.miles >= stop.mi).map((f) => f.name))
            .catch(() => [] as string[]);
          setStopMoment({ course, stop, friendsHere });
        })
        .catch(() => {});
    }
  }, [health, user?.id, loadGlobalChallenges, pushToast, refreshGoalStreak]);

  useEffect(reload, [reload]);

  // Reusable on its own, from respondToInvite below — declining an
  // invite only ever needs this one list refreshed, not the whole
  // heavier effect below.
  const loadInvites = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLiveInvites(await supabaseChallengesProvider.listMyChallengeInvites());
  }, []);

  // Bumped after accepting an invite (see respondToInvite), regaining
  // navigation focus, or the app returning to the foreground (both
  // below) to force the effect below to re-run — a newly-accepted
  // challenge needs its own board fetched and the active/finished
  // counts and primary card recomputed to include it, not just the
  // invite itself removed from the list.
  const [refreshKey, setRefreshKey] = useState(0);
  // Club games waiting (0252) follow the same refreshes.
  useEffect(() => {
    if (refreshKey > 0) loadClubWaiting();
  }, [refreshKey, loadClubWaiting]);

  // Start-of-week recap (Monday until Tuesday noon) — see src/home/weeklyRecap.ts. Dismissal
  // is local and per week, same shape as the banner's own dismissal above:
  // hiding this week's recap never hides next week's.
  const RECAP_DISMISSED_KEY = 'homeWeeklyRecapDismissedWeek';
  // What the share sheet is showing (Week in review or today's goals).
  const [sharing, setSharing] = useState<ShareContent | null>(null);
  const [weeklyRecap, setWeeklyRecap] = useState<WeeklyRecap | null>(null);
  // Re-checked whenever Today refreshes (refreshKey, e.g. coming back to
  // it), not only when the app starts: the app can stay open from Sunday
  // into Monday, or past Tuesday noon (then a timer takes it down).
  useEffect(() => {
    if (!isRecapWindow()) {
      setWeeklyRecap(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const dismissedWeek = await AsyncStorage.getItem(RECAP_DISMISSED_KEY).catch(() => null);
      if (dismissedWeek === recapWeekKey()) {
        if (!cancelled) setWeeklyRecap(null);
        return;
      }
      const recap = await fetchWeeklyRecap(health, isSupabaseConfigured ? user?.id ?? null : null).catch(() => null);
      if (!cancelled) setWeeklyRecap(recap);
    })();
    // Down at Tuesday noon even if Today stays open.
    const end = recapEndsAt();
    const timer = end ? setTimeout(() => setWeeklyRecap(null), Math.max(0, end.getTime() - Date.now())) : null;
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, refreshKey]);
  const dismissWeeklyRecap = () => {
    if (weeklyRecap) {
      AsyncStorage.setItem(RECAP_DISMISSED_KEY, weeklyRecap.weekKey).catch(() => {
        // Best-effort — still hidden for the rest of this session.
      });
    }
    setWeeklyRecap(null);
  };

  // Your bounty and your friends' (0102_bounties.sql). Reaching a
  // friend's target claims it.
  const { bounties, refresh: refreshBounties } = useBounties(user?.id, snap?.stepsToday ?? null, movePts, refreshKey, (b) => {
    pushToast({
      id: `bounty-${b.id}`,
      text: `+${b.bones} ${currencyNameRef.current}: you got ${b.posterName}'s bounty`,
      Icon: TargetIcon,
    });
  });
  const [bountyModal, setBountyModal] = useState<'closed' | 'open' | 'posting'>('closed');
  const submitBounty = (targetSteps: number, bones: number, counts: BountyCounts) => {
    setBountyModal('posting');
    postBounty(targetSteps, bones, counts)
      .then(() => {
        setBountyModal('closed');
        refreshBounties();
        pushToast({ id: `bounty-posted-${Date.now()}`, text: 'Bounty posted: your friends have till midnight', Icon: TargetIcon });
      })
      .catch((e: Error) => {
        setBountyModal('open');
        Alert.alert("Couldn't post the bounty", e.message);
      });
  };
  const takeBackBounty = (b: Bounty) => {
    Alert.alert('Take back your bounty?', `Your ${b.bones} ${currencyName} come back to you.`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Take it back',
        style: 'destructive',
        onPress: () =>
          cancelBounty(b.id)
            .then(refreshBounties)
            .catch((e: Error) => Alert.alert("Couldn't take it back", e.message)),
      },
    ]);
  };

  // Your Locker look, for your avatar on the goal trails. Re-read on every
  // refresh, so a change in the Locker shows when you come back.
  // Bone Dig (0103_bone_dig.sql): one free dig a day once every daily
  // goal is done. Re-read when the goal day lands, so the Dig button
  // shows right away.
  const [boneDig, setBoneDig] = useState<BoneDigState | null>(null);
  const [digging, setDigging] = useState<{ result: BoneDigResult | null } | null>(null);
  const goalDayHit = goalStreak?.hitToday ?? false;
  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    getBoneDig()
      .then(setBoneDig)
      .catch(() => {});
  }, [user?.id, refreshKey, goalDayHit]);
  // Your hound (0104_kennel.sql), re-read when the goal day lands so its
  // mood updates straight away.
  const [kennelRaw, setKennel] = useState<Kennel | null>(null);
  // Meeting your hound after sign-up (0483, On7-On8): the first Today asks
  // its name, and on its first days it's hungry until its first meal, which
  // is in the Kennel (a gentle hound is never hungry otherwise).
  const { intro: houndIntro, reload: reloadHoundIntro } = useHoundIntro();
  const firstMeal = introHungry(houndIntro);
  const kennel = useMemo(() => (kennelRaw && firstMeal ? { ...kennelRaw, mood: 'hungry' as const } : kennelRaw), [kennelRaw, firstMeal]);
  const [namingHound, setNamingHound] = useState(false);
  // A hound already called something other than Scout was named (the
  // wizard's Meet your hound page set the name without telling 0483, so
  // the card kept asking; Dec 2026). Today doesn't ask, and quietly marks
  // it named with the name it has.
  const askName = introNeedsName(houndIntro) && !!kennelRaw && kennelRaw.name === 'Scout';
  const namedElsewhere = introNeedsName(houndIntro) && !!kennelRaw && kennelRaw.name !== 'Scout';
  useEffect(() => {
    if (namedElsewhere && kennelRaw) nameHound(kennelRaw.name).catch(() => undefined);
  }, [namedElsewhere, kennelRaw]);
  useEffect(() => {
    if (firstMeal) noteHoundIntro('feed_seen');
  }, [firstMeal]);
  // Its age and birthday, for the strip (0281: "Meet <name>" the first
  // three days, up top on its birthday).
  const houndProfile = useHoundProfile().profile;
  // Today's one line: once a day, at a random moment, the hound says it.
  const houndLead = useHoundSaysIt(kennel?.name ?? null);
  useEffect(() => {
    if (houndLead) noteTodayTap('line_spoken');
  }, [houndLead]);

  // Water: each glass logged gets a toast with Undo, replacing the last
  // one rather than queueing behind it. Built once the new total shows.
  const water = useWater();
  const [waterToast, setWaterToast] = useState<WaterEntry | null>(null);
  const waterAdded = useCallback((entry: WaterEntry) => setWaterToast(entry), []);
  useEffect(() => {
    if (!waterToast || !water.goal) return;
    const entry = waterToast;
    const goal = water.goal;
    setWaterToast(null);
    const met = water.todayMl >= goal.targetMl;
    const text = met
      ? `Water goal met. ${kennel?.name ? `${kennel.name}’s` : 'Your hound’s'} bowl is full.`
      : `Added a ${glassName(entry.ml, goal.units)}. ${amountNumber(water.todayMl, goal.units)} of ${amountText(goal.targetMl, goal.units)}.`;
    setToasts((cur) => [
      ...cur.filter((t) => !t.id.startsWith('water-')),
      { id: `water-${entry.id}`, text, Icon: DropIcon, action: 'Undo', onPress: () => water.remove(entry.id) },
    ]);
  }, [waterToast, water, kennel?.name]);

  // Gifts from friends (0157), once each, with their note.
  useEffect(() => {
    if (!user?.id) return;
    getNewGifts()
      .then((gifts) => {
        for (const g of gifts) {
          pushToast({
            id: `gift-${g.id}`,
            text: `${g.fromName} sent ${kennel?.name ?? 'your hound'} a ${g.itemName}${g.note ? `: “${g.note}”` : '!'}`,
            Icon: GiftIcon,
            onPress: () => navRef.current.onGoTab('kennel'),
          });
        }
        if (gifts.length > 0) reloadKennelRef.current?.();
      })
      .catch(() => {});
    // Once per sign-in on this screen; the next open picks up new ones.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // A new water day can earn a water badge.
  useEffect(() => {
    if (!water.claimedDay) return;
    checkAchievements()
      .then((earned) => {
        for (const a of earned) {
          pushToast({
            id: `achievement-${a.id}`,
            text: `Achievement unlocked: ${a.name}`,
            Icon: TrophyIcon,
            onPress: () => navRef.current.onOpenAchievements(),
          });
        }
      })
      .catch(() => {});
  }, [water.claimedDay, pushToast]);
  // Your Journey, for its tile under the two-by-two; null for none.
  const [journey, setJourney] = useState<MyJourney | null>(null);
  // A stop you've just reached on it, for its pop-up.
  const [stopMoment, setStopMoment] = useState<{ course: Course; stop: CourseStop; friendsHere: string[] } | null>(null);
  const reloadKennelRef = useRef<(() => void) | null>(null);
  const reloadKennel = useCallback(() => {
    getKennel()
      .then(setKennel)
      .catch(() => {});
    reloadHoundIntro();
  }, [reloadHoundIntro]);
  reloadKennelRef.current = reloadKennel;
  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    reloadKennel();
  }, [user?.id, refreshKey, goalDayHit, reloadKennel]);

  // The home screen widgets (src/widgets) get Today's numbers whenever they
  // change: steps, each goal, the streak and how your hound is doing.
  useEffect(() => {
    if (!goalProgress || !snap) return;
    // Not sample numbers (the provider before the real one resolves, or
    // the web preview), and not this phone's copy of the goals when a
    // signed-in member's live on the server: background sync pushes the
    // server's, and the two would take turns on the widget.
    if (health.platform === 'mock') return;
    if (isSupabaseConfigured && user?.id && !goalsOnServer) return;
    updateWidgets({
      ...numbersFromProgress(goalProgress, snap.stepsToday),
      streak: goalStreak,
      ...(kennel ? houndFields(kennel) : {}),
    });
  }, [goalProgress, snap, goalStreak, kennel, health.platform, user?.id, goalsOnServer]);

  // Members who set up before the wizard asked for a username get asked
  // once here (profiles/UsernamePrompt.tsx), as this open's pop-up.
  const [askUsername, setAskUsername] = useState(false);
  const hasUsername = !!user?.username;
  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id || hasUsername) return;
    let cancelled = false;
    wasAskedForUsername(user.id).then((asked) => {
      if (cancelled || asked) return;
      void requestPopup('username').then((ok) => {
        if (ok && !cancelled) setAskUsername(true);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, hasUsername]);

  // Confetti and a sound for goals done, "Oh snap…" after a missed day
  // (src/celebrate).
  const celebrations = useCelebrations({
    userId: isSupabaseConfigured ? user?.id : null,
    progress: goalsSet ? goalProgress : null,
    streak: goalStreak,
    houndName: kennel?.name ?? 'Your hound',
    // Its cards are toasts now: goals done every day would take the day's slot.
    takePopup: () => false,
    pushToast,
    yesterdayEarned: yesterdayGoalsEarned,
  });

  const dig = () => {
    setDigging({ result: null });
    digBone()
      .then((result) => {
        setDigging({ result });
        setBoneDig({ dugToday: true, prize: result.prize, bones: result.bones, pieces: result.pieces });
      })
      .catch((e: Error) => {
        setDigging(null);
        Alert.alert("Couldn't dig", e.message);
      });
  };

  const [myLook, setMyLook] = useState<EquippedCosmetics | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id) return;
    getMyEquippedCosmetics(user.id)
      .then(setMyLook)
      .catch(() => {});
  }, [user?.id, refreshKey]);

  const refreshAll = useCallback(() => {
    reload();
    setRefreshKey((k) => k + 1);
  }, [reload]);

  // New users join the open Global challenges (0222): the server does it
  // once per account, on this first open after the welcome wizard, and
  // after that this only reads the "You're in" card until Got it.
  const [youreIn, setYoureIn] = useState<AutoJoinCard | null>(null);
  // Today's tour (0349): once, for a new account after the welcome wizard.
  // The parts it points at report where they are in the scroll.
  const scrollRef = useRef<ScrollView>(null);
  const [tourOn, setTourOn] = useState(false);
  const [tourAt, setTourAt] = useState(0);
  const [tourBox, setTourBox] = useState<Record<string, TourRect>>({});
  const [scrollSize, setScrollSize] = useState({ w: 0, h: 0 });
  const tourGrid = useRef<{ x: number; y: number } | null>(null);
  const tourRaw = useRef<Record<string, { r: TourRect; grid: boolean }>>({});
  const tourShown = useRef(false);
  useEffect(() => {
    getTodayTour()
      .then((on) => {
        if (on) markFreshStart(user?.id);
        setTourOn(on);
      })
      .catch(() => {})
      .finally(() => setTourChecked(true));
  }, []);
  const placeTour = useCallback(() => {
    const g = tourGrid.current;
    const out: Record<string, TourRect> = {};
    for (const [k, v] of Object.entries(tourRaw.current)) {
      if (v.grid && !g) continue;
      out[k] = v.grid && g ? { ...v.r, x: v.r.x + g.x, y: v.r.y + g.y } : v.r;
    }
    setTourBox(out);
  }, []);
  const tourMark = useCallback(
    (key: string, grid: boolean) => (e: LayoutChangeEvent) => {
      const { x, y, width, height } = e.nativeEvent.layout;
      tourRaw.current[key] = { r: { x, y, w: width, h: height }, grid };
      placeTour();
    },
    [placeTour],
  );
  useEffect(() => {
    if (!user?.id) return;
    getMyTodayGames()
      .then(setGamePrefs)
      .catch(() => {});
  }, [user?.id, refreshKey]);
  // What's new on Today (0356): the tours not seen yet; a new account's
  // first tour waits for its own answer first, so it never flashes.
  const [whatsNew, setWhatsNew] = useState<string[]>([]);
  const [tourChecked, setTourChecked] = useState(false);
  useEffect(() => {
    if (!user?.id) return;
    getWhatsNew()
      .then(setWhatsNew)
      .catch(() => {});
  }, [user?.id]);
  const autoJoinTried = useRef<string | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured || !user?.id || autoJoinTried.current === user.id) return;
    autoJoinTried.current = user.id;
    autoJoinOpenGlobals()
      .then((card) => {
        setYoureIn(card);
        // Just put in: the tiles and Needs you pick them up.
        if (card.show && card.challenges.length > 0) refreshAll();
      })
      .catch(() => {});
  }, [user?.id, refreshAll]);
  const leaveYoureIn = (id: string) =>
    leaveAutoJoined(id)
      .then((card) => {
        setYoureIn(card);
        refreshAll();
      })
      .catch((e) => Alert.alert('Couldn’t leave', e instanceof Error ? e.message : 'Try again in a moment.'));
  const undoYoureIn = (id: string) =>
    rejoinAutoJoined(id)
      .then((card) => {
        setYoureIn(card);
        refreshAll();
      })
      .catch((e) => Alert.alert('Couldn’t rejoin', e instanceof Error ? e.message : 'Try again in a moment.'));
  const dismissYoureIn = () => {
    setYoureIn((c) => (c ? { ...c, show: false } : c));
    dismissAutoJoinCard().catch(() => {});
  };

  // Joining opens the challenge straight away; coming back to Today
  // refreshes everything (see the focus effect below), so the row flips
  // to Joined and the challenge counts include it.
  const askUsernameHere = useUsernameAsk();
  const joinGlobal = (c: GlobalChallenge) => {
    if (picksGoalFirst(c)) return onOpenChallenge(c.id);
    setJoiningGlobalId(c.id);
    joinGlobalChallenge(c.id)
      .then(() => onOpenChallenge(c.id))
      .catch((e) => {
        const msg = e instanceof Error ? e.message : 'Try again in a moment.';
        // A featured community challenge needs a username: pick one
        // here, then join, rather than a trip to Settings.
        if (/username/i.test(msg)) askUsernameHere(COMMUNITY_USERNAME_WHY, () => joinGlobal(c));
        else Alert.alert('Couldn’t join', msg);
        loadGlobalChallenges();
      })
      .finally(() => setJoiningGlobalId(null));
  };

  // Home is the one tab that also gets navigated *away from* onto a
  // pushed stack screen (ChallengeDetail, Hunt) rather than only
  // switched away from — unlike every other tab in MainScreen.tsx's own
  // conditional rendering, which unmounts and remounts on every tab
  // switch (a fresh mount already re-runs every effect below with no
  // help needed), returning from one of those pushed screens comes back
  // to this exact same, still-mounted instance. Skips its own first
  // call — that first focus is just this screen's initial mount, which
  // the effects below already handle on their own; refreshing again
  // right then would just be a redundant, instant second fetch.
  const isFirstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (isFirstFocus.current) {
        isFirstFocus.current = false;
        return;
      }
      refreshAll();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  // The other gap neither a tab switch nor useFocusEffect covers: the
  // whole app backgrounded (the OS switcher, the phone locked, another
  // app opened) and returning to it — nothing above fires just because
  // time passed while this screen sat mounted but not actually visible,
  // so without this, stale data from before backgrounding just sits
  // there until something else happens to trigger a refresh.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        refreshAll();
      }
    });
    return () => subscription.remove();
  }, [refreshAll]);

  // A sync Today wasn't waiting for (Main's every 10 minutes, or the
  // phone's health data coming in just after launch): read again.
  const waitingOnSync = useRef(false);
  useEffect(
    () =>
      onAppSynced(() => {
        if (!waitingOnSync.current) refreshAll();
      }),
    [refreshAll],
  );

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    waitingOnSync.current = true;
    (async () => {
      // pickPrimaryChallenge is the single source of truth for "which
      // challenge does Today show" — ChallengesScreen calls the exact
      // same function to mark that one in its own list, so the two
      // screens can't quietly disagree about it.
      const [highlighted, challenges, invites, featureNewest] = await Promise.all([
        supabaseChallengesProvider.getHighlightedChallenge(),
        supabaseChallengesProvider.listMyChallenges(),
        // Same list ChallengesScreen's own invite cards come from — a
        // pending invite isn't in `challenges` at all yet (see
        // supabaseChallenges.ts's listMyChallenges, fixed to no longer
        // include one just because it's visible under RLS), so this is
        // a separate count, not part of the active/finished split below.
        supabaseChallengesProvider.listMyChallengeInvites(),
        getFeatureNewest(),
      ]);
      const primaryId = pickPrimaryChallenge(challenges, highlighted, featureNewest)?.id ?? null;
      setPinnedId(highlighted?.id ?? null);

      // Every running challenge's steps (appSync.ts, which Main also runs
      // on every open and comeback, whatever tab is showing): one at a
      // time, so if Main's is already going this waits for that one.
      // Wait for the steps to land before reading the boards below (a few
      // seconds at most): read at the same time, the boards came back
      // from before the sync, so Today showed 0 steps until a challenge
      // was opened (that screen already waits for its own sync).
      await Promise.race([syncAllChallenges(health, { challenges }), new Promise((r) => setTimeout(r, 4000))]);
      waitingOnSync.current = false;
      if (cancelled) return;

      // One board per challenge, not just the primary one — needed for
      // the "N active · N finished" summary below the hero. Built from
      // the same isChallengeFinished ChallengesScreen's own active/
      // Finished split already uses, so this can't quietly disagree with
      // what tapping through to Challenges actually shows (a hunt
      // concluded early by a catch counts as finished here too, not just
      // one whose scheduled end passed). Every challenge's own
      // participants/leaderboard/bots is fetched exactly once here and
      // reused below for whichever one turns out to be primary, rather
      // than fetching that one a second time.
      //
      // Only a challenge that's still running needs its board: one whose
      // end has passed is finished whatever the board says (see
      // isChallengeFinished), and a featured challenge is always a
      // running one (pickPrimaryChallenge). Fetching every finished
      // challenge's board too made Today take 7-11 seconds for someone
      // with a long history.
      //
      // All the running ones' boards come in one request
      // (loadBoardInputs, 0110_challenge_boards.sql).
      const nowMs = Date.now();
      const boardInputs = await loadBoardInputs(challenges.filter((c) => new Date(c.endsAt).getTime() > nowMs));
      const results = await Promise.all(
        challenges.map(async (c) => {
          const inputs = boardInputs.get(c.id);
          if (!inputs) {
            return { challenge: c, board: [] as BoardEntry[], bingoRank: null as number | null, bingoTotal: null as number | null, finished: true };
          }
          const { participants, leaderboard, bots, headStartLeaderboard } = inputs;
          const sortBy = boardSortFor(c);
          const rawBoard = buildBoard(participants, leaderboard, bots, daysElapsedFraction(c), sortBy, c, headStartLeaderboard);
          const board = c.kind === 'hunt' ? withHuntCatches(rawBoard, sortBy, c) : rawBoard;
          // Bingo isn't scored by steps (its board above is everyone on
          // zero, in no order): its place is your row on the Bingo
          // screen's own leaderboard, built the same way from the same
          // rows. A hound card ranks BINGOs first, then fewest squares
          // away, then most squares (houndStandings); a Variety card
          // ranks by squares filled. Bots aren't on either. Null if the
          // rows can't be read, and the row shows the type instead.
          let bingoRank: number | null = null;
          let bingoTotal: number | null = null;
          if (c.kind === 'bingo' && user?.id) {
            const myId = user.id;
            try {
              const rows = await listBingoProgress(c.id);
              const order: string[] = isHoundCard(c)
                ? houndStandings(await listBingoCards(c.id), rows).map((h) => h.userId)
                : Array.from(computeBingoCards(participants, rows).values())
                    .sort((a, b) => b.squaresFilled - a.squaresFilled)
                    .map((card) => card.userId);
              const i = order.indexOf(myId);
              if (i >= 0) {
                bingoRank = i + 1;
                bingoTotal = order.length;
              }
            } catch {
              // The row shows the type instead of a place.
            }
          }
          return { challenge: c, board, bingoRank, bingoTotal, finished: isChallengeFinished(c, board) };
        }),
      );
      if (cancelled) return;
      freshChallenges.current = true;
      setChallengeCounts({
        active: results.filter((r) => !r.finished).length,
        finished: results.filter((r) => r.finished).length,
      });
      setLiveInvites(invites);
      setOtherActive(
        results
          .filter((r) => !r.finished && r.challenge.id !== primaryId)
          .map((r) => {
            const mine = user?.id ? r.board.findIndex((b) => b.userId === user.id) : -1;
            return {
              id: r.challenge.id,
              name: r.challenge.name,
              kind: r.challenge.kind,
              endsAt: r.challenge.endsAt,
              distancePerPerson: r.challenge.distancePerPerson,
              distanceGoalUnit: r.challenge.distanceGoalUnit,
              // Only where a place means something: Tag isn't ranked,
              // Tic-Tac-Go is one-on-one, 75 Day is everyone on their own.
              rank:
                r.challenge.kind === 'bingo'
                  ? r.bingoRank
                  : mine >= 0 && RANKED_KINDS.has(r.challenge.kind)
                    ? mine + 1
                    : null,
              total: r.bingoTotal ?? r.board.length,
            };
          }),
      );

      const primaryResult = results.find((r) => r.challenge.id === primaryId);
      setPrimary(primaryResult ? { challenge: primaryResult.challenge, board: primaryResult.board } : null);
      // Best-effort, unawaited — same "safe to call on every load" shape
      // as ChallengesScreen/ChallengeDetailScreen's own call sites.
      // Only once it's over: before then the server has nothing to settle
      // (0408's sweep of the busiest calls).
      if (primaryResult && Date.parse(primaryResult.challenge.endsAt) <= Date.now()) settleChallengeScore(primaryResult.challenge.id).catch(() => {});
      // Whether Home's own hero card needs "you've been tagged" — only
      // ever relevant when the primary challenge itself is a Tag game,
      // so this stays null (and skips the extra fetch) for every other
      // kind, same as ChallengeDetailScreen's own needsTag guard.
      if (primaryResult?.challenge.kind === 'tag' && primaryResult.challenge.tagMode !== 'chase') {
        getTagRound(primaryResult.challenge.id)
          .then((round) => {
            if (!cancelled) setPrimaryTagRound(round);
          })
          .catch(() => {
            if (!cancelled) setPrimaryTagRound(null);
          });
      } else {
        setPrimaryTagRound(null);
      }

      // Same shape as the tag round fetch above, for Daily Streak's own
      // finished-headline framing — only worth fetching once the
      // challenge is actually over (heroCopy's streak branch is itself
      // gated on `finished`), so a still-running streak never pays for
      // this extra round trip.
      if (primaryResult?.challenge.kind === 'streak' && isChallengeFinished(primaryResult.challenge, primaryResult.board)) {
        Promise.all([
          listDailyProgress(primaryResult.challenge.id),
          listParticipantJoinDates(primaryResult.challenge.id),
          getChallengeDays(primaryResult.challenge),
        ])
          .then(([dailyRows, joinDates, days]) => {
            if (!cancelled) setPrimaryStreakStatuses(computeStreakStatus(primaryResult.challenge, joinDates, dailyRows, days));
          })
          .catch(() => {
            if (!cancelled) setPrimaryStreakStatuses(new Map());
          });
      } else {
        setPrimaryStreakStatuses(new Map());
      }

      // Same shape as the tag/streak fetches above, for Bingo's own hero
      // copy and mini card preview — listBingoProgress returns every
      // participant's rows, filtered down to just the viewer's own (see
      // primaryBingoFilled's own comment).
      if (primaryResult?.challenge.kind === 'bingo' && user?.id) {
        const myId = user.id;
        listBingoProgress(primaryResult.challenge.id)
          .then((rows) => {
            if (!cancelled) setPrimaryBingoFilled(new Set(rows.filter((r) => r.userId === myId).map((r) => r.category)));
          })
          .catch(() => {
            if (!cancelled) setPrimaryBingoFilled(new Set());
          });
        if (isHoundCard(primaryResult.challenge)) {
          listBingoCards(primaryResult.challenge.id)
            .then((cards) => {
              if (!cancelled) setPrimaryBingoCard(cards.find((c) => c.userId === myId) ?? null);
            })
            .catch(() => {
              if (!cancelled) setPrimaryBingoCard(null);
            });
        } else {
          setPrimaryBingoCard(null);
        }
      } else {
        setPrimaryBingoFilled(new Set());
        setPrimaryBingoCard(null);
      }
      if (primaryResult?.challenge.kind === 'tictacgo') {
        const tttId = primaryResult.challenge.id;
        settleTicTacGo(tttId)
          .catch(() => {})
          .then(() => getTicTacGoGame(tttId))
          .then((game) => {
            if (!cancelled) setPrimaryTttGame(game);
          })
          .catch(() => {
            if (!cancelled) setPrimaryTttGame(null);
          });
      } else {
        setPrimaryTttGame(null);
      }
      if (primaryResult?.challenge.kind === 'rally') {
        const rallyId = primaryResult.challenge.id;
        settleRally(rallyId)
          .catch(() => {})
          .then(() => getRallyGame(rallyId))
          .then((game) => {
            if (!cancelled) setPrimaryRallyGame(game);
          })
          .catch(() => {
            if (!cancelled) setPrimaryRallyGame(null);
          });
      } else {
        setPrimaryRallyGame(null);
      }
      if (primaryResult?.challenge.kind === 'soccer') {
        const soccerId = primaryResult.challenge.id;
        advanceSoccer(soccerId)
          .catch(() => {})
          .then(() => getSoccerGame(soccerId))
          .then((game) => {
            if (!cancelled) setPrimarySoccerGame(game);
          })
          .catch(() => {
            if (!cancelled) setPrimarySoccerGame(null);
          });
      } else {
        setPrimarySoccerGame(null);
      }
      if (primaryResult?.challenge.kind === 'houndopoly' && user?.id) {
        const hId = primaryResult.challenge.id;
        const me = user.id;
        advanceHoundopoly(hId)
          .catch(() => {})
          .then(() => getHoundopolyGame(hId, me))
          .then((game) => {
            if (!cancelled) setPrimaryHoundopoly(game);
          })
          .catch(() => {
            if (!cancelled) setPrimaryHoundopoly(null);
          });
      } else {
        setPrimaryHoundopoly(null);
      }
      if (primaryResult?.challenge.kind === 'cricket') {
        const cId = primaryResult.challenge.id;
        advanceCricket(cId)
          .catch(() => {})
          .then(() => Promise.all([getCricketGame(cId), getCricketOnStrike(cId).catch(() => null)]))
          .then(([game, onStrike]) => {
            if (!cancelled) setPrimaryCricket({ game, onStrike });
          })
          .catch(() => {
            if (!cancelled) setPrimaryCricket({ game: null, onStrike: null });
          });
      } else {
        setPrimaryCricket({ game: null, onStrike: null });
      }
      if (primaryResult?.challenge.kind === 'hoops') {
        const hId = primaryResult.challenge.id;
        advanceHoops(hId)
          .catch(() => {})
          .then(() => getHoops(hId))
          .then((g) => {
            if (!cancelled) setPrimaryHoops(g);
          })
          .catch(() => {
            if (!cancelled) setPrimaryHoops(null);
          });
      } else {
        setPrimaryHoops(null);
      }
      if (primaryResult?.challenge.kind === 'horse') {
        const hId = primaryResult.challenge.id;
        advanceHorse(hId)
          .catch(() => {})
          .then(() => getHorse(hId))
          .then((g) => {
            if (!cancelled) setPrimaryHorse(g);
          })
          .catch(() => {
            if (!cancelled) setPrimaryHorse(null);
          });
      } else {
        setPrimaryHorse(null);
      }
      if (primaryResult?.challenge.kind === 'derby') {
        const dId = primaryResult.challenge.id;
        Promise.all([getDerbyBoard(dId, 'top').catch(() => null), getDerbyLive(dId).catch(() => null)]).then(([board, live]) => {
          if (!cancelled) setPrimaryDerby({ board, live });
        });
      } else {
        setPrimaryDerby(null);
      }
      if (primaryResult?.challenge.kind === 'shootout') {
        const sId = primaryResult.challenge.id;
        Promise.all([getShootoutBoard(sId, 'top').catch(() => null), getShootoutLive(sId).catch(() => null)]).then(([board, live]) => {
          if (!cancelled) setPrimaryShootout({ board, live });
        });
      } else {
        setPrimaryShootout(null);
      }
      if (primaryResult?.challenge.kind === 'football') {
        const fId = primaryResult.challenge.id;
        Promise.all([getFootballState(fId).catch(() => null), getFootballBoard(fId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryFootball({ state, board });
        });
      } else {
        setPrimaryFootball(null);
      }
      if (primaryResult?.challenge.kind === 'bowling') {
        const lId = primaryResult.challenge.id;
        Promise.all([getLanesState(lId).catch(() => null), getLanesBoard(lId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryLanes({ state, board });
        });
      } else {
        setPrimaryLanes(null);
      }
      if (primaryResult?.challenge.kind === 'ramproll') {
        const rId = primaryResult.challenge.id;
        Promise.all([getRampState(rId).catch(() => null), getRampBoard(rId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryRamp({ state, board });
        });
      } else {
        setPrimaryRamp(null);
      }
      if (primaryResult?.challenge.kind === 'puttputt') {
        const pId = primaryResult.challenge.id;
        Promise.all([getPuttState(pId).catch(() => null), getPuttBoard(pId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryPutt({ state, board });
        });
      } else {
        setPrimaryPutt(null);
      }
      if (primaryResult?.challenge.kind === 'breakaway') {
        const bId = primaryResult.challenge.id;
        Promise.all([getBkState(bId).catch(() => null), getBkBoard(bId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryBreakaway({ state, board });
        });
      } else {
        setPrimaryBreakaway(null);
      }
      if (primaryResult?.challenge.kind === 'nets') {
        const cId = primaryResult.challenge.id;
        Promise.all([getNetsState(cId).catch(() => null), getNetsBoard(cId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryNets({ state, board });
        });
      } else {
        setPrimaryNets(null);
      }
      if (primaryResult?.challenge.kind === 'threept') {
        const tId = primaryResult.challenge.id;
        Promise.all([getThreePtState(tId).catch(() => null), getThreePtBoard(tId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryThreePt({ state, board });
        });
      } else {
        setPrimaryThreePt(null);
      }
      if (primaryResult?.challenge.kind === 'dunk') {
        const dId = primaryResult.challenge.id;
        Promise.all([getDunkState(dId).catch(() => null), getDunkBoard(dId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryDunk({ state, board });
        });
      } else {
        setPrimaryDunk(null);
      }
      if (primaryResult?.challenge.kind === 'pinball') {
        const nId = primaryResult.challenge.id;
        Promise.all([getPinballState(nId).catch(() => null), getPinballBoard(nId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryPinball({ state, board });
        });
      } else {
        setPrimaryPinball(null);
      }
      if (primaryResult?.challenge.kind === 'range') {
        const gId = primaryResult.challenge.id;
        Promise.all([getRangeState(gId).catch(() => null), getRangeBoard(gId, 'top').catch(() => null)]).then(([state, board]) => {
          if (!cancelled) setPrimaryRange({ state, board });
        });
      } else {
        setPrimaryRange(null);
      }
      if (primaryResult?.challenge.kind === 'bout') {
        getBoutLive(primaryResult.challenge.id)
          .then((b) => {
            if (!cancelled) setPrimaryBout(b);
          })
          .catch(() => {
            if (!cancelled) setPrimaryBout(null);
          });
      } else {
        setPrimaryBout(null);
      }
      if (primaryResult?.challenge.kind === 'titlebout') {
        getTitleBout(primaryResult.challenge.id)
          .then((t) => {
            if (!cancelled) setPrimaryTitleBout(t);
          })
          .catch(() => {
            if (!cancelled) setPrimaryTitleBout(null);
          });
      } else {
        setPrimaryTitleBout(null);
      }
      if (primaryResult?.challenge.kind === 'golf') {
        getGolfGame(primaryResult.challenge.id)
          .then((g) => {
            if (!cancelled) setPrimaryGolf(g);
          })
          .catch(() => {
            if (!cancelled) setPrimaryGolf(null);
          });
      } else {
        setPrimaryGolf(null);
      }
      if (primaryResult?.challenge.kind === 'baseball') {
        const bId = primaryResult.challenge.id;
        advanceBaseball(bId)
          .catch(() => {})
          .then(() => Promise.all([getBaseballGame(bId), listBaseballInnings(bId).catch(() => [])]))
          .then(([game, innings]) => {
            if (!cancelled) setPrimaryBaseball({ game, innings });
          })
          .catch(() => {
            if (!cancelled) setPrimaryBaseball({ game: null, innings: [] });
          });
      } else {
        setPrimaryBaseball({ game: null, innings: [] });
      }

      // The challenge section can show now. Needs you fills in below,
      // once the per-kind checks for every active challenge are back.
      setLoadingPrimary(false);

      // Every active challenge, not just primary — pendingActions.ts's
      // whole point is answering "what do I need to do" across
      // everything at once, which the primary-only fetches below can't.
      // Each per-kind fetch below only runs for the challenges of that
      // kind, same as the primary-only versions further down, just
      // fanned out over every active one instead of one.
      const activeResults = results.filter((r) => !r.finished);
      if (user?.id) {
        const myId = user.id;
        // Cricket (0234): balls ready to bat or bowl by hand (fails
        // toward nothing waiting).
        const cricketEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'cricket')
            .map(async (r): Promise<readonly [string, CricketHand | null]> => [r.challenge.id, await getCricketHand(r.challenge.id).catch(() => null)]),
        );
        // Hound Roulette (0236): today's spin, and Duel calls to answer.
        const rouletteEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'roulette')
            .map(async (r): Promise<readonly [string, RouletteGame | null]> => [r.challenge.id, await getRoulette(r.challenge.id).catch(() => null)]),
        );
        // Paw Slots (0242): spins ready to play.
        const slotsEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'slots')
            .map(async (r): Promise<readonly [string, SlotsGame | null]> => [r.challenge.id, await getSlots(r.challenge.id).catch(() => null)]),
        );
        // Punt, Pass & Kick (0298): tries and runs left today.
        const footballEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'football')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getFootballState(r.challenge.id)
                .then(playsLeft)
                .catch(() => 0),
            ]),
        );
        // Kennel Lanes (0313): frames open to bowl; Ramp Roll (0314): balls to roll.
        const lanesEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'bowling')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getLanesState(r.challenge.id)
                .then(framesReady)
                .catch(() => 0),
            ]),
        );
        const rampEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'ramproll')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getRampState(r.challenge.id)
                .then(ballsReady)
                .catch(() => 0),
            ]),
        );
        // Putt-Putt (0331): holes to play today, only on a build with 3D.
        const puttEntriesP = Promise.all(
          activeResults
            .filter((r) => HAS_3D && r.challenge.kind === 'puttputt')
            .map(async (r): Promise<readonly [string, { hole: number; holes: number }]> => [
              r.challenge.id,
              await getPuttState(r.challenge.id)
                .then((s) => ({ hole: s.current ?? 0, holes: s.current != null ? holesReady(s) : 0 }))
                .catch(() => ({ hole: 0, holes: 0 })),
            ]),
        );
        // Hound Pinball (0353): balls left today, only on a build with 3D.
        const pinballEntriesP = Promise.all(
          activeResults
            .filter((r) => HAS_3D && r.challenge.kind === 'pinball')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getPinballState(r.challenge.id)
                .then(pinballReady)
                .catch(() => 0),
            ]),
        );
        // Hound Range (0365): balls left in today's bucket, on every build.
        const rangeEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'range')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getRangeState(r.challenge.id)
                .then(rangeBallsLeft)
                .catch(() => 0),
            ]),
        );
        // Breakaway (0334): runs left today, on every build (2D before 1.3.0).
        const breakawayEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'breakaway')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getBkState(r.challenge.id)
                .then(bkRunsReady)
                .catch(() => 0),
            ]),
        );
        // Cricket Nets (0375): overs left today.
        const netsEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'nets')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getNetsState(r.challenge.id)
                .then(netsOversReady)
                .catch(() => 0),
            ]),
        );
        // The 3-Point Contest (0382): rounds left today, only on a build with 3D.
        const threeptEntriesP = Promise.all(
          activeResults
            .filter((r) => HAS_3D && r.challenge.kind === 'threept')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getThreePtState(r.challenge.id)
                .then(threePtRoundsReady)
                .catch(() => 0),
            ]),
        );
        // Hound Dunk (0384): rounds left today, only on a build with 3D.
        const dunkEntriesP = Promise.all(
          activeResults
            .filter((r) => HAS_3D && r.challenge.kind === 'dunk')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getDunkState(r.challenge.id)
                .then(dunkRoundsReady)
                .catch(() => 0),
            ]),
        );
        // Hound Craps (0417): chips in hand and no roll yet today (3D only);
        // at a friends' table (0418) only the shooter's roll waits (-1).
        const crapsEntriesP = Promise.all(
          activeResults
            .filter((r) => HAS_3D && r.challenge.kind === 'craps')
            .map(async (r): Promise<readonly [string, number]> => [
              r.challenge.id,
              await getCrapsState(r.challenge.id)
                .then((s) => {
                  if (!s.canPlay) return 0;
                  const ft = s.friendsTable;
                  if (ft && ft.seats.length > 1) return ft.isShooter ? -1 : 0;
                  return s.rollsToday === 0 ? s.chips : 0;
                })
                .catch(() => 0),
            ]),
        );
        // Bullseye (0249): arrows ready to shoot.
        const bullseyeEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'bullseye')
            .map(async (r): Promise<readonly [string, BullseyeGame | null]> => [r.challenge.id, await getBullseye(r.challenge.id).catch(() => null)]),
        );
        // Long Shot (0247): rounds ready to fire.
        const longshotEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'longshot')
            .map(async (r): Promise<readonly [string, LongShotGame | null]> => [r.challenge.id, await getLongShot(r.challenge.id).catch(() => null)]),
        );
        const chessEntriesP = Promise.all(
          activeResults
            .filter((r) => r.challenge.kind === 'chess')
            .map(async (r): Promise<readonly [string, ChessGame | null]> => [r.challenge.id, await getChess(r.challenge.id).catch(() => null)]),
        );
        const [tagEntries, tictacgoEntries, seventyfiveEntries, checklistEntries, manualEntries, houndopolyPending, rallyShots, doorsEntries, packEntries, hoopsEntries, horseEntries, golfEntries, baseballEntries, derbyEntries, shootoutEntries, boutEntries] = await Promise.all([
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'tag' && r.challenge.tagMode !== 'chase')
              .map(async (r): Promise<readonly [string, TagRound | null]> => [
                r.challenge.id,
                await getTagRound(r.challenge.id).catch(() => null),
              ]),
          ),
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'tictacgo')
              .map(async (r): Promise<readonly [string, TicTacGoGame | null]> => {
                await settleTicTacGo(r.challenge.id).catch(() => {});
                return [r.challenge.id, await getTicTacGoGame(r.challenge.id).catch(() => null)];
              }),
          ),
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'seventyfive')
              .map(async (r): Promise<readonly [string, boolean]> => [
                r.challenge.id,
                // Fails toward "complete" (no action shown) rather than
                // a false "you're behind" on a network hiccup — same
                // "fail toward showing nothing" reasoning
                // pendingActions.ts documents for its own maps.
                // Before your own day 1 (west of the creator), there's
                // nothing to do yet either.
                (await getChallengeDays(r.challenge)
                  .then((d) => localDayKey(new Date()) < d.firstDay)
                  .catch(() => false)) ||
                  (await isMySeventyFiveTodayComplete(r.challenge.id, myId).catch(() => true)),
              ]),
          ),
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'checklist')
              .map(async (r): Promise<readonly [string, boolean]> => [
                r.challenge.id,
                // Same fail-toward-complete and before-day-1 rules as 75 Day.
                (await getChallengeDays(r.challenge)
                  .then((d) => localDayKey(new Date()) < d.firstDay)
                  .catch(() => false)) || (await isMyChecklistTodayComplete(r.challenge.id, myId).catch(() => true)),
              ]),
          ),
          Promise.all(
            activeResults
              .filter((r) => needsManualEntry(r.challenge))
              .map(async (r): Promise<readonly [string, boolean]> => [
                r.challenge.id,
                await hasLoggedProgressToday(r.challenge.id, myId).catch(() => true),
              ]),
          ),
          // Fails toward nothing waiting, like the others.
          activeResults.some((r) => r.challenge.kind === 'houndopoly')
            ? listMyHoundopolyPending(myId).catch(() => new Set<string>())
            : Promise.resolve(new Set<string>()),
          // Rallies: settle each first (a missed return scores), then one
          // call for every shuttle on my side. Fails toward nothing waiting.
          activeResults.some((r) => r.challenge.kind === 'rally')
            ? Promise.all(
                activeResults.filter((r) => r.challenge.kind === 'rally').map((r) => settleRally(r.challenge.id).catch(() => {})),
              )
                .then(() => listMyRallyShots())
                .catch(() => new Map<string, MyRallyShot>())
            : Promise.resolve(new Map<string, MyRallyShot>()),
          // Daily Doors: each calendar (fails toward nothing waiting).
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'doors')
              .map(async (r): Promise<readonly [string, DoorsGame | null]> => [r.challenge.id, await getDoors(r.challenge.id).catch(() => null)]),
          ),
          // Pack Wars: each game (fails toward nothing waiting).
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'packs')
              .map(async (r): Promise<readonly [string, PackWarsGame | null]> => [r.challenge.id, await getPackWars(r.challenge.id).catch(() => null)]),
          ),
          // Hoops and H-O-R-S-E: each game (fails toward nothing waiting).
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'hoops')
              .map(async (r): Promise<readonly [string, HoopsGame | null]> => [r.challenge.id, await getHoops(r.challenge.id).catch(() => null)]),
          ),
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'horse')
              .map(async (r): Promise<readonly [string, HorseGame | null]> => [r.challenge.id, await getHorse(r.challenge.id).catch(() => null)]),
          ),
          // Golf: each round (fails toward nothing waiting).
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'golf')
              .map(async (r): Promise<readonly [string, GolfGame | null]> => [r.challenge.id, await getGolfGame(r.challenge.id).catch(() => null)]),
          ),
          // Baseball (0207): at-bats ready in a hands-on game (fails toward
          // nothing waiting; a hands-off game says so and has none ready).
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'baseball')
              .map(async (r): Promise<readonly [string, BaseballLive | null]> => [r.challenge.id, await getBaseballLive(r.challenge.id).catch(() => null)]),
          ),
          // The Home Run Derby (0211): swings ready once you've joined
          // (fails toward nothing waiting).
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'derby')
              .map(async (r): Promise<readonly [string, DerbyLive | null]> => [r.challenge.id, await getDerbyLive(r.challenge.id).catch(() => null)]),
          ),
          // The Hound Shootout (0221): kicks ready once you've joined.
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'shootout')
              .map(async (r): Promise<readonly [string, ShootoutLive | null]> => [r.challenge.id, await getShootoutLive(r.challenge.id).catch(() => null)]),
          ),
          // Hound Bout (0225): incoming to slip, exchanges ready.
          Promise.all(
            activeResults
              .filter((r) => r.challenge.kind === 'bout' || r.challenge.kind === 'titlebout')
              .map(async (r): Promise<readonly [string, BoutLive | null]> => [
                r.challenge.id,
                r.challenge.kind === 'titlebout'
                  ? await getTitleBout(r.challenge.id).then((t) => t.live).catch(() => null)
                  : await getBoutLive(r.challenge.id).catch(() => null),
              ]),
          ),
        ]);
        const cricketEntries = await cricketEntriesP;
        const chessMap = new Map((await chessEntriesP).filter((e): e is readonly [string, ChessGame] => e[1] !== null));
        const rouletteMap = new Map((await rouletteEntriesP).filter((e): e is readonly [string, RouletteGame] => e[1] !== null));
        const slotsMap = new Map((await slotsEntriesP).filter((e): e is readonly [string, SlotsGame] => e[1] !== null));
        const footballMap = new Map((await footballEntriesP).filter(([, n]) => n > 0));
        const lanesMap = new Map((await lanesEntriesP).filter(([, n]) => n > 0));
        const rampMap = new Map((await rampEntriesP).filter(([, n]) => n > 0));
        const puttMap = new Map((await puttEntriesP).filter(([, p]) => p.holes > 0));
        const breakawayMap = new Map((await breakawayEntriesP).filter(([, n]) => n > 0));
        const netsMap = new Map((await netsEntriesP).filter(([, n]) => n > 0));
        const threeptMap = new Map((await threeptEntriesP).filter(([, n]) => n > 0));
        const dunkMap = new Map((await dunkEntriesP).filter(([, n]) => n > 0));
        const crapsAll = await crapsEntriesP;
        const crapsMap = new Map(crapsAll.filter(([, n]) => n > 0));
        const crapsShooting = new Set(crapsAll.filter(([, n]) => n < 0).map(([id]) => id));
        const pinballMap = new Map((await pinballEntriesP).filter(([, n]) => n > 0));
        const rangeMap = new Map((await rangeEntriesP).filter(([, n]) => n > 0));
        const longshotMap = new Map((await longshotEntriesP).filter((e): e is readonly [string, LongShotGame] => e[1] !== null));
        const bullseyeMap = new Map((await bullseyeEntriesP).filter((e): e is readonly [string, BullseyeGame] => e[1] !== null));
        const packMap = new Map(packEntries.filter((e): e is readonly [string, PackWarsGame] => e[1] !== null));
        const doorsMap = new Map(doorsEntries.filter((e): e is readonly [string, DoorsGame] => e[1] !== null));
        if (!cancelled) {
          const actions = computePendingActions({
            myUserId: myId,
            now: new Date(),
            challenges: activeResults.map((r) => r.challenge),
            tagRounds: new Map(tagEntries.filter((e): e is readonly [string, TagRound] => e[1] !== null)),
            tictacgoGames: new Map(tictacgoEntries.filter((e): e is readonly [string, TicTacGoGame] => e[1] !== null)),
            rallyShots,
            seventyfiveTodayComplete: new Map(seventyfiveEntries),
            checklistTodayComplete: new Map(checklistEntries),
            houndopolyPending,
            doorsShut: new Set([...doorsMap].filter(([, g]) => todaysDoor(g)?.state === 'ready').map(([id]) => id)),
            packsUnvoted: new Set([...packMap].filter(([, g]) => !g.settled && packDayNo(g) != null && g.myVote == null).map(([id]) => id)),
            hoopsUnpicked: new Set(hoopsEntries.filter(([, g]) => g && g.status === 'live' && g.me && g.myVote == null).map(([id]) => id)),
            hoopsShotsReady: new Map(
              hoopsEntries.flatMap(([id, g]) =>
                g && g.handsOn && g.live && g.live.canShoot && g.live.ready > 0 ? [[id, g.live.ready] as const] : [],
              ),
            ),
            chessYourMove: new Map(
              [...chessMap].flatMap(([id, g]) => {
                if (!g.myTurn) return [];
                const them = (g.me === 'w' ? g.black?.name : g.white.name) ?? 'your opponent';
                return [[id, { them: g.bot ? 'the Hound bot' : them.split(' ')[0], check: g.inCheck }] as const];
              }),
            ),
            rouletteWaiting: new Map(
              [...rouletteMap].map(([id, g]) => {
                const w = rouletteWaiting(g);
                return [id, { spin: w.spin, duel: w.duel ? { from: w.duel.other.split(' ')[0], stake: w.duel.stake } : null, ride: g.ride }] as const;
              }),
            ),
            slotsReady: new Map([...slotsMap].map(([id, g]) => [id, slotsWaiting(g)] as const)),
            footballReady: footballMap,
            lanesReady: lanesMap,
            rampReady: rampMap,
            puttReady: puttMap,
            breakawayReady: breakawayMap,
            netsReady: netsMap,
            threeptReady: threeptMap,
            dunkReady: dunkMap,
            crapsReady: crapsMap,
            crapsShooting,
            pinballReady: pinballMap,
            rangeReady: rangeMap,
            longshotReady: new Map([...longshotMap].map(([id, g]) => [id, longshotWaiting(g)] as const)),
            bullseyeReady: new Map([...bullseyeMap].map(([id, g]) => [id, bullseyeWaiting(g)] as const)),
            cricketBallsReady: new Map(
              cricketEntries.flatMap(([id, h]) =>
                h && h.handsOn && h.role && h.canPlay && (h.ready > 0 || h.pending) ? [[id, { n: Math.max(1, h.ready), role: h.role }] as const] : [],
              ),
            ),
            baseballAtBatsReady: new Map(
              baseballEntries.flatMap(([id, l]) => (l && l.handsOn && l.canBat && l.ready > 0 ? [[id, l.ready] as const] : [])),
            ),
            derbySwingsReady: new Map(
              derbyEntries.flatMap(([id, l]) => (l && l.joined && l.canSwing && l.swingsLeft > 0 ? [[id, l.swingsLeft] as const] : [])),
            ),
            boutReady: new Map(
              boutEntries.flatMap(([id, b]) =>
                b && b.status === 'active' && b.canAct ? [[id, { incoming: b.combos, actions: b.day.left }] as const] : [],
              ),
            ),
            shootoutKicksReady: new Map(
              shootoutEntries.flatMap(([id, l]) => (l && l.joined && l.canKick && l.kicksLeft > 0 ? [[id, l.kicksLeft] as const] : [])),
            ),
            horseToSet: new Set(horseEntries.filter(([, g]) => g && !g.handsOn && g.status === 'live' && g.me && g.setter === g.me).map(([id]) => id)),
            // H-O-R-S-E, call your shot (0209): it's your turn to set or match.
            horseTurns: new Map(
              horseEntries.flatMap(([id, g]) => {
                const l = g?.live;
                if (!g || !g.handsOn || !l || l.status === 'final' || !l.turn?.mine) return [];
                const them = l.them?.name.split(' ')[0] ?? 'them';
                return [[id, { kind: l.turn.kind, them, left: timeLeft(l.turn.endsAt) }] as const];
              }),
            ),
            // 30 yards is a short pitch; less than that and there's nothing to play yet.
            golfToPlay: new Map(
              golfEntries.flatMap(([id, g]) => {
                const me = g?.players.find((p) => p.userId === g.me);
                if (!g || !me || me.done || g.status !== 'live' || !g.handsOn || g.banks.yards < 30) return [];
                if (me.strokesOnHole === 0 && !g.today.canStart) return [];
                return [[id, { yards: g.banks.yards, hole: me.hole }] as const];
              }),
            ),
            loggedProgressToday: new Map(manualEntries),
          });
          setDoorsGames(doorsMap);
          setRouletteGames(rouletteMap);
          setSlotsGames(slotsMap);
          setLongshotGames(longshotMap);
          setBullseyeGames(bullseyeMap);
          setChessGames(chessMap);
          setPackGames(packMap);
          setPendingActions(actions);
          // Tonight's local "still on your list" reminder tracks this same
          // list — rescheduled (or cancelled once it's empty) on every
          // load, so it never nags about something already done.
          schedulePendingActionsNudge(actions);
        }
      } else if (!cancelled) {
        setPendingActions([]);
        schedulePendingActionsNudge([]);
      }

    })()
      .catch(() => {
        // Stay on the sample fallback on any failure.
      })
      .finally(() => {
        waitingOnSync.current = false;
        if (!cancelled) setLoadingPrimary(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, refreshKey]);

  // Same shape as ChallengesScreen's own respondToInvite — Join re-runs
  // the whole primary-challenge effect above (a newly-accepted challenge
  // needs its board fetched and the counts/primary card recomputed),
  // Decline only needs the invite list itself refreshed.
  // A club game in Needs you (0252): Join (then straight to it) or Not now.
  const respondToClubGame = async (w: ClubWaiting, join: boolean, fromCard = false) => {
    setRespondingClubId(w.challengeId);
    if (fromCard) noteJoin('today', join ? 'join' : 'decline');
    try {
      if (join) {
        await joinClubChallenge(w.clubId, w.challengeId, 'needs_you');
        setRefreshKey((k) => k + 1);
        setClubWaiting((l) => l.filter((x) => x.challengeId !== w.challengeId));
        sheetOpenChallenge(w.challengeId);
      } else {
        setClubWaiting((l) => l.filter((x) => x.challengeId !== w.challengeId));
        await dismissClubWaiting(w.challengeId);
      }
      loadJoinable({ fresh: true }).catch(() => {});
    } catch (e) {
      Alert.alert(join ? 'Couldn’t join' : 'Couldn’t hide it', e instanceof Error ? e.message : 'Try again.');
      loadClubWaiting();
    } finally {
      setRespondingClubId(null);
    }
  };

  const respondToInvite = async (invite: ChallengeInvite, accept: boolean, fromCard = false) => {
    setRespondingId(invite.id);
    try {
      if (accept) {
        await supabaseChallengesProvider.acceptChallengeInvite(invite.id);
        setRefreshKey((k) => k + 1);
        if (fromCard) {
          noteJoin('today', 'join');
          onOpenChallenge(invite.challengeId);
        }
      } else {
        if (fromCard) noteJoin('today', 'decline');
        await supabaseChallengesProvider.declineChallengeInvite(invite.id);
        // Declined here, so it doesn't come back as a club game in Needs you.
        dismissClubWaiting(invite.challengeId).catch(() => {});
      }
      await loadInvites();
      loadClubWaiting();
      loadJoinable({ fresh: true }).catch(() => {});
    } catch {
      // No error UI for this yet — same as ChallengesScreen's own
      // respondToInvite: a stale invite silently stops responding
      // rather than crashing, and refocusing this tab re-fetches.
    } finally {
      setRespondingId(null);
    }
  };


  // This challenge's own words, not the viewer's — see LabelsContext's
  // own comment on why those can differ.
  const hero = primary
    ? heroCopy(
        primary,
        user?.id ?? null,
        labelsForOrg(primary.challenge.organizationId),
        primaryStreakStatuses,
        primaryBingoFilled,
        primaryTttGame,
        primaryBingoCard,
        primaryRallyGame,
        primarySoccerGame,
        primaryHoundopoly,
        primaryCricket,
        primaryBaseball.game,
        doorsGames.get(primary.challenge.id) ?? null,
        packGames.get(primary.challenge.id) ?? null,
        primaryHoops,
        primaryHorse,
        primaryGolf,
        primaryDerby,
        primaryShootout,
        primaryBout,
        primaryTitleBout,
        rouletteGames.get(primary.challenge.id) ?? null,
        chessGames.get(primary.challenge.id) ?? null,
        slotsGames.get(primary.challenge.id) ?? null,
        longshotGames.get(primary.challenge.id) ?? null,
        bullseyeGames.get(primary.challenge.id) ?? null,
        primaryFootball,
        primaryLanes,
        primaryRamp,
        primaryPutt,
        primaryBreakaway,
        primaryPinball,
        primaryRange,
        primaryNets,
        primaryThreePt,
        primaryDunk,
      )
    : null;
  // The one Tag-specific override of heroCopy's own headline — everyone
  // else's status (chasing someone, hasn't picked yet) already reads
  // fine as "your standing," but this specific moment (just became It,
  // with nobody picked yet) is the "you've been tagged, pick your next
  // target" home-screen message the game's own spec called for. Only
  // ever true for whichever challenge is actually primary right now —
  // same one-hero-card-at-a-time constraint every other kind already
  // has here.
  const taggedBannerActive = !!(
    primary &&
    primary.challenge.kind === 'tag' &&
    primaryTagRound &&
    user?.id &&
    primaryTagRound.itUserId === user.id &&
    !primaryTagRound.targetUserId
  );
  const heroHeadline = taggedBannerActive
    ? 'You’ve been tagged — pick your next target!'
    : (hero?.headline ?? 'Start a challenge to see your progress here.');
  // No real challenge to open yet — sends a brand-new user (or the
  // unconfigured sandbox) to where "New challenge" actually lives,
  // instead of the old fallback of opening the hardcoded Hunt demo as if
  // it were this user's own chase.
  // Everything waiting on you, for the Needs you card.
  type NeedsYouItem =
    | { key: string; type: 'invite'; invite: ChallengeInvite }
    | { key: string; type: 'friend'; friend: Friend }
    | { key: string; type: 'club'; club: ClubWaiting }
    | { key: string; type: 'fast'; fast: FastPackInvite }
    | { key: string; type: 'move'; move: MovePackInvite }
    | { key: string; type: 'pair'; pair: Pair };
  const needsYou: NeedsYouItem[] = [
    ...(liveInvites ?? []).map((invite) => ({ key: `invite-${invite.id}`, type: 'invite' as const, invite })),
    ...(friendRequests ?? []).map((friend) => ({ key: `friend-${friend.friendshipId}`, type: 'friend' as const, friend })),
    // Invited directly wins: the invite row covers it.
    ...clubWaiting
      .filter((w) => !(liveInvites ?? []).some((i) => i.challengeId === w.challengeId))
      .map((club) => ({ key: `club-${club.challengeId}`, type: 'club' as const, club })),
    ...fastInvites.map((fast) => ({ key: `fast-${fast.packId}`, type: 'fast' as const, fast })),
    ...moveInvites.map((move) => ({ key: `move-${move.packId}`, type: 'move' as const, move })),
    // Asked to pair up (0439).
    ...pairInvites.map((pair) => ({ key: `pair-${pair.id}`, type: 'pair' as const, pair })),
  ];
  const shownNeedsYou = needsYouExpanded ? needsYou : needsYou.slice(0, NEEDS_YOU_LIMIT);
  // The Games tab's count reads the same lists (games/joinable.ts).
  useEffect(() => {
    shareJoinable(liveInvites, clubWaiting);
  }, [liveInvites, clubWaiting]);
  // Needs you as its own card on Today (Dec 2026, Inv1): one row each, its
  // one button; hold for the other answer. Not now hides it till tomorrow.
  const needsNotNow = useNeedsNotNow(user?.id);
  // A row's ✕ hides it from Today only (Steve, Dec 2026); Join's ✕ declines.
  const needsHidden = useNeedsHidden(user?.id);
  const needsShown = needsYou.filter((n) => needsHidden.hidden !== null && !needsHidden.hidden.has(n.key));
  const needsCardOn = needsNotNow.hidden === false && needsShown.length > 0;
  const holdAsk = (title: string, no: string, onNo: () => void) =>
    Alert.alert(title, undefined, [
      { text: 'Keep it', style: 'cancel' },
      { text: no, style: 'destructive', onPress: onNo },
    ]);
  const needsRows: NeedsRow[] = needsShown.map((item): NeedsRow => {
    if (item.type === 'invite') {
      const t = inviteRowText(item.invite);
      return {
        key: item.key,
        icon: <GameIconBox kind={item.invite.challengeKind} />,
        ...t,
        label: 'Join',
        busy: respondingId === item.invite.id,
        onPress: () => void respondToInvite(item.invite, true, true),
        onHold: () => holdAsk(item.invite.challengeName, 'Decline', () => void respondToInvite(item.invite, false, true)),
      };
    }
    if (item.type === 'club') {
      const t = clubRowText(item.club);
      return {
        key: item.key,
        icon: <ClubBadge sport={item.club.clubSport} color={item.club.clubColor} size={40} games={[item.club.kind]} />,
        ...t,
        label: 'Join',
        busy: respondingClubId === item.club.challengeId,
        onPress: () => void respondToClubGame(item.club, true, true),
        onHold: () => holdAsk(item.club.challengeName, 'Not for me', () => void respondToClubGame(item.club, false, true)),
      };
    }
    if (item.type === 'fast') {
      const noFast = () => {
        setRespondingFastId(item.fast.packId);
        declineFastPack(item.fast.packId)
          .then(loadFasting)
          .catch(() => {})
          .finally(() => setRespondingFastId(null));
      };
      return {
        key: item.key,
        icon: <NeedsIcon Icon={HourglassMediumIcon} />,
        title: item.fast.club ? `${item.fast.from.name} started a club fast in ${item.fast.club}` : `${item.fast.from.name} asked you to fast together`,
        sub: `${item.fast.joined} in · join until ${new Date(item.fast.joinUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
        label: 'See it',
        busy: respondingFastId === item.fast.packId,
        onPress: () => onOpenAction(['FastingPack', { packId: item.fast.packId }]),
        onHold: () => holdAsk('Fast together', 'Not now', noFast),
      };
    }
    if (item.type === 'pair') {
      const noPair = () => {
        respondPair(item.pair.id, false).catch(() => {});
      };
      return {
        key: item.key,
        icon: <NeedsIcon Icon={FireIcon} />,
        title: `${item.pair.friend.name} wants a pair streak with you`,
        sub: item.pair.match ? `${goalLine(item.pair)} · ${matchLine(item.pair)?.replace('Hound matched you: ', '')}` : goalLine(item.pair),
        label: 'Pair up',
        onPress: () => {
          respondPair(item.pair.id, true)
            .then(() => onOpenAction(['PairStreaks', undefined]))
            .catch((e) => Alert.alert('Couldn’t pair up', e instanceof Error ? e.message : 'Try again.'));
        },
        onHold: () => holdAsk('Pair streak', 'Not now', noPair),
      };
    }
    if (item.type === 'move') {
      const noMove = () => {
        setRespondingFastId(item.move.packId);
        declineMovePack(item.move.packId)
          .then(loadMoveInvites)
          .catch(() => {})
          .finally(() => setRespondingFastId(null));
      };
      return {
        key: item.key,
        icon: <NeedsIcon Icon={UsersThreeIcon} />,
        title: `${item.move.from.name}: the ${item.move.routineName}, together?`,
        sub: `${item.move.joined} in · join until ${new Date(item.move.joinUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`,
        label: 'See it',
        busy: respondingFastId === item.move.packId,
        onPress: () => onOpenAction(['MoveTogether', { packId: item.move.packId }]),
        onHold: () => holdAsk('Move together', 'Not now', noMove),
      };
    }
    return {
      key: item.key,
      icon: <NeedsIcon Icon={UserPlusIcon} />,
      title: `${item.friend.name} wants to be friends`,
      label: 'Accept',
      quiet: true,
      busy: respondingFriendId === item.friend.friendshipId,
      onPress: () => void respondToFriendRequest(item.friend.friendshipId, true),
      onHold: () => holdAsk(item.friend.name, 'Decline', () => void respondToFriendRequest(item.friend.friendshipId, false)),
    };
  });
  // Global challenges, split for the Your challenges card: ones you've
  // joined are already among your challenges (marked with the globe);
  // running ones you could still join get a Join row; ones that haven't
  // started (and you haven't joined) keep their own card.
  const nowMs = Date.now();
  const globalIds = new Set(globalChallenges.map((c) => c.id));
  const joinableGlobals = globalChallenges.filter((c) => !c.joined && nowMs >= new Date(c.startsAt).getTime());
  const upcomingGlobals = globalChallenges.filter((c) => !c.joined && nowMs < new Date(c.startsAt).getTime());
  const openPrimary = primary ? () => onOpenChallenge(primary.challenge.id) : () => onGoTab('games');
  const inGlobals = globalChallenges.filter((c) => c.joined && nowMs < new Date(c.endsAt).getTime()).length;
  // In two running Globals, Try this steps aside, except for a Global
  // published in the last 3 days (Steve, Nov 2026: "how would folks know
  // to join it"): those still show, once, to people already playing.
  const tryCandidates = [...upcomingGlobals, ...joinableGlobals];
  // A Global Admin features in the yard comes first and never steps aside
  // (0448): Classic's way to the same Globals.
  const featuredIds = new Set(yardGlobals.map((g) => g.id));
  // On Today (Steve, Dec 31 2026: "If I do 3 or 4 challenges, it tends to
  // inundate people"; T1-T3): Admin's yard switch is the On Today switch.
  // Only those are offered here; the rest you could join are one flag with a
  // count of the new ones. Globals you're in aren't touched (Your games).
  const tryPool = yardKnown
    ? tryCandidates.filter((c) => featuredIds.has(c.id))
    : inGlobals < 2
      ? tryCandidates
      : tryCandidates.filter((c) => isNewGlobal(c, nowMs) || featuredIds.has(c.id));
  const offToday = yardKnown ? tryCandidates.filter((c) => !featuredIds.has(c.id)) : [];
  const newOffToday = globalsSeen ? offToday.filter((c) => !globalsSeen.includes(c.id)) : [];
  const openMoreGlobals = () => {
    const ids = [...new Set([...(globalsSeen ?? []), ...offToday.map((c) => c.id)])].slice(-200);
    setGlobalsSeen(ids);
    if (user?.id) AsyncStorage.setItem(GLOBALS_SEEN_KEY + user.id, JSON.stringify(ids)).catch(() => {});
    onGoTab('gamesJoin');
  };
  const tryOrdered = tryThisOrder(tryPool, tryThis?.playedKinds ?? []);
  const tryList = [
    ...yardGlobals.map((g) => tryOrdered.find((c) => c.id === g.id)).filter((c): c is GlobalChallenge => !!c),
    ...tryOrdered.filter((c) => !featuredIds.has(c.id)),
  ];
  // A new account's first day (freshStart.ts): the wizard just picked their
  // Globals, and nothing new comes in yet.
  const freshStart = quietDay;
  const showTryThis =
    !freshStart &&
    tryList.length > 0 &&
    !(youreIn?.show && youreIn.challenges.length > 0) &&
    !(tryThis?.hiddenUntil && new Date(tryThis.hiddenUntil).getTime() > nowMs) &&
    tryNotNowDay !== localDayKey(new Date());
  const tryNotNow = () => {
    const day = localDayKey(new Date());
    setTryNotNowDay(day);
    AsyncStorage.setItem(TRY_NOT_NOW_KEY, day).catch(() => {});
    noteTodayTap('try_dismiss');
    tryThisNotNow()
      .then((t) => setTryThis((x) => ({ playedKinds: x?.playedKinds ?? [], hiddenUntil: t.hiddenUntil })))
      .catch(() => {});
  };
  // Your first week (0282): each step's button opens where it's done.
  const openStarterStep = (id: StarterStepId) => {
    if (id === 'goal') setOpenTile('goals');
    else if (id === 'fast') onOpenAction(['Fasting', undefined]);
    else if (id === 'move') onOpenAction(['Move', { log: true }]);
    else onOpenAction(['Discover', undefined]);
  };
  const skipStarter = (id: StarterStepId) => {
    const step = starter?.steps.find((x) => x.id === id);
    Alert.alert('Not for you?', `“${STARTER_TEXT[id].title}” leaves your first week, and its ${step?.bones ?? 0} Bones with it.`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Not for me',
        style: 'destructive',
        onPress: () => {
          skipStarterStep(id)
            .then(setStarter)
            .catch((e) => Alert.alert('Your first week', e instanceof Error ? e.message : 'Couldn’t save that.'));
        },
      },
    ]);
  };
  const claimStarterPath = () => {
    setClaimingStarter(true);
    claimStarter()
      .then(({ path, bones }) => {
        setStarter(path);
        pushToast({
          id: 'starter-done',
          text: `Your first week, done! +${bones} Bones, and the Starter Bandana is in your Kennel`,
          Icon: BoneIcon,
          onPress: () => navRef.current.onGoTab('kennel'),
        });
      })
      .catch((e) => Alert.alert('Your first week', e instanceof Error ? e.message : 'Try again in a moment.'))
      .finally(() => setClaimingStarter(false));
  };
  // A new account's first week (0282), done or not: until its end.
  const inFirstWeek = !!starter?.show || (!!starter?.endsAt && Date.now() < new Date(starter.endsAt).getTime());
  const starterGlobalNext = !!starter?.show && starterLeft(starter)[0]?.id === 'global';

  // Your hound's strip (0281).
  const houndOnTop = houndStripOnTop(extras.hound_top, houndProfile);
  const houndStrip = kennel ? (
    <HoundStrip
      kennel={kennel}
      profile={houndProfile}
      onPress={() => {
        noteTodayTap('hound_strip');
        onGoTab('kennel');
      }}
      // Fetch Trail and today's runs, on the same card (0328).
      extra={<FetchTrailToday houndName={kennel.name} onOpen={() => onGoTab('fetchTrail')} />}
    />
  ) : null;
  // Where Fetch Trail is open, the Kennel and Fetch Trail are two tiles right
  // under Your day instead (Steve, Dec 2026: "it's pretty popular, so I want
  // to make it more prominent"; KennelTrailPair), and the strip goes.
  const trailState = useFetchTrailState();
  // Bone Pile (0390) joins them, three across, while it's open.
  const boneToday = useBonePileToday();
  const pupToday = usePupUpToday();
  // Hound Legends' signpost in the yard (0511): only for people who play it on
  // this kind of phone.
  const legends = useHoundLegends();
  const legendsSign = yardOn && legends.playsHere;
  useEffect(() => {
    if (legendsSign) noteLegendsSeen('yard');
  }, [legendsSign]);
  // The Daily Sniff (0455): today's paper, in the yard and first in Classic's
  // Your games until it's read.
  const sniff = useDailySniff();
  const openSniff = (from: 'yard' | 'classic') => {
    noteTodayTap('daily_sniff');
    onOpenAction(['DailySniff', { from }]);
  };
  // The yard's stick and bone pile glow while each game's day's Bones wait.
  const [dailyPlay] = useDailyPlayBones();
  // Today's sections open and close by their label, closed to start (Steve,
  // Dec 2026: "always show Your Day and make the other cards collapsible";
  // home/sectionOpen.ts). A tour that points inside one opens it while it
  // shows: the new account's tour opens all three, a What's new tour the ones
  // its steps are in (Your games' row and icons, the Move board).
  // Closed each morning unless Keep them open (0424).
  const sections = useTodaySections(!extras.keep_open);
  const sectionOrder = useSectionOrder();
  const wnCandidate = tourChecked && !tourOn ? WHATS_NEW.find((t) => whatsNew.includes(t.id) && whatsNewTurn(t.id)) ?? null : null;
  const forcedOpen = new Set<CollapsibleSection>(
    tourOn ? ['hound', 'move', 'games'] : (wnCandidate?.steps ?? []).flatMap((st) => (st.key.startsWith('games') ? ['games' as const] : st.key === 'board' ? ['move' as const] : [])),
  );
  // In the yard, the section a tap opened shows open in its sheet.
  if (yardFocus === 'hound') forcedOpen.add('hound');
  if (yardFocus === 'board') forcedOpen.add('move');
  if (yardFocus === 'games') forcedOpen.add('games');
  const isOpen = (k: CollapsibleSection) => forcedOpen.has(k) || sections.open(k);
  const kennelTrail =
    kennel && trailState.open && trailState.st ? (
      <KennelTrailPair
        open={isOpen('hound')}
        onToggle={() => sections.toggle('hound')}
        kennel={kennel}
        profile={houndProfile}
        st={trailState.st}
        onKennel={() => {
          noteTodayTap('hound_strip');
          onGoTab('kennel');
        }}
        onTrail={() => {
          noteTodayTap('fetch_trail');
          onGoTab('fetchTrail');
        }}
        bone={
          boneToday
            ? {
                line: boneToday.line,
                onOpen: () => {
                  noteTodayTap('bone_pile');
                  onGoTab('bonePile');
                },
              }
            : null
        }
        pup={
          pupToday
            ? {
                line: pupToday.line,
                onOpen: () => {
                  noteTodayTap('pup_up');
                  onGoTab('pupUp');
                },
              }
            : null
        }
      />
    ) : null;

  // Your games' own parts (0356), in Today's scroll: the card's place plus
  // the part's place in the card.
  const [gamesParts, setGamesParts] = useState<Partial<Record<GamesPart, TourRect>>>({});
  const markGamesPart = useCallback((part: GamesPart, r: TourRect) => {
    setGamesParts((prev) => {
      const o = prev[part];
      return o && o.x === r.x && o.y === r.y && o.w === r.w && o.h === r.h ? prev : { ...prev, [part]: r };
    });
  }, []);
  const tourRects: Record<string, TourRect> = { ...tourBox };
  if (tourBox.games) {
    for (const [k, r] of Object.entries(gamesParts)) {
      if (r) tourRects[k] = { x: tourBox.games.x + r.x, y: tourBox.games.y + r.y, w: r.w, h: r.h };
    }
  }
  // The tour's stops (0349), the ones on screen; What's new steps a new
  // account would otherwise see later ride along after Your games (0356).
  const tourSteps: TourStep[] = [
    { key: 'day', text: 'This is your day. Steps and anything you do fill these rings.' },
    { key: 'games', text: 'Your games live here. The orange dot means it’s your turn.' },
    {
      key: 'hound',
      text: `${kennel?.name ? `I’m ${kennel.name}!` : 'That’s me!'} ${kennelTrail ? 'Visit me, and take me on Fetch Trail.' : 'Tap here to visit me.'}`,
    },
  ].filter((st) => tourRects[st.key]);
  const tourShowing = tourOn && !youreIn?.show && !setupOpen && !!tourBox.day && !!tourBox.games && tourAt < tourSteps.length && scrollSize.h > 0;
  const tourRect = tourShowing ? tourRects[tourSteps[tourAt].key] : null;
  // What's new is for people who knew Today before: a new account's tour
  // covers every one there is now (Steve, Dec 2026: the first open "showed
  // all the guided flows at the same time ... Had to keep clicking next").
  const coverWhatsNew = () => {
    const covered = WHATS_NEW.map((t) => t.id);
    for (const id of covered) noteWhatsNew(id, 'covered');
    setWhatsNew((w) => w.filter((id) => !covered.includes(id)));
  };
  useEffect(() => {
    if (!tourShowing || !tourRect) return;
    if (!tourShown.current) {
      tourShown.current = true;
      noteTodayTour('shown');
    }
    scrollRef.current?.scrollTo({ y: Math.max(0, tourRect.y - 90), animated: true });
    // Again whenever the part moves: Try this or the Move board's check-in
    // can load after the tour shows and push Your day down, and the tip went
    // with it, under the tabs, where Next and Skip couldn't be reached (an
    // Android setup, Dec 2026).
  }, [tourShowing, tourAt, tourRect?.y]); // eslint-disable-line react-hooks/exhaustive-deps
  const tourNext = () => {
    if (tourAt >= tourSteps.length - 1) {
      noteTodayTour('done');
      coverWhatsNew();
      setTourOn(false);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    } else setTourAt((i) => i + 1);
  };
  const tourSkip = () => {
    noteTodayTour('skip', tourAt + 1);
    coverWhatsNew();
    setTourOn(false);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  // What's new on Today (0356; Steve, Dec 2026: "a guided flow that can
  // show new and existing users how to use this section ... for any major
  // changes to the Today screen"): the first tour not yet seen, once its
  // parts are on screen, never over a new account's own tour, a sheet or
  // the hold menu.
  const [wnAt, setWnAt] = useState(0);
  const wnShown = useRef<string | null>(null);
  // One tour per open: the next waits for Hound to come back to the front.
  useWhatsNewOpen();
  const wnTour = wnCandidate;
  // A tour of the tab bar (the five tabs) points at the tabs, measured in the
  // window by the bar (tabs/tabRects.ts), not at Today's parts.
  const tabRects = useTabRects();
  const wnRects: Record<string, TourRect> = wnTour?.onTabs ? tabRects : tourRects;
  const wnPlan = wnTour ? tourFor(wnTour, whatsNew) : null;
  const wnSteps: TourStep[] = wnPlan ? wnPlan.steps.filter((st) => wnRects[st.key]) : [];
  const wnShowing =
    !!wnTour &&
    !yardOn &&
    !freshStart &&
    !tourShowing &&
    !youreIn?.show &&
    !setupOpen &&
    openTile === null &&
    !holdGame &&
    wnSteps.length === (wnPlan?.steps.length ?? 0) &&
    (!wnTour.needsGames || (challengeCounts?.active ?? 0) >= 2) &&
    scrollSize.h > 0 &&
    wnAt < wnSteps.length;
  const wnRect = wnShowing ? wnRects[wnSteps[wnAt].key] : null;
  useEffect(() => {
    if (!wnShowing || !wnRect || !wnTour) return;
    if (wnShown.current !== wnTour.id) {
      wnShown.current = wnTour.id;
      markWhatsNewShown(wnTour.id);
      for (const id of wnPlan?.ids ?? [wnTour.id]) noteWhatsNew(id, 'shown');
    }
    if (!wnTour.onTabs) scrollRef.current?.scrollTo({ y: Math.max(0, wnRect.y - 90), animated: true });
  }, [wnShowing, wnAt, wnRect?.y]); // eslint-disable-line react-hooks/exhaustive-deps
  const wnFinish = (what: 'done' | 'skip') => {
    if (!wnTour) return;
    const ids = wnPlan?.ids ?? [wnTour.id];
    for (const id of ids) noteWhatsNew(id, what, what === 'skip' ? wnAt + 1 : undefined);
    setWhatsNew((w) => w.filter((id) => !ids.includes(id)));
    setWnAt(0);
    if (!wnTour.onTabs) scrollRef.current?.scrollTo({ y: 0, animated: true });
  };
  const wnNext = () => (wnAt >= wnSteps.length - 1 ? wnFinish('done') : setWnAt((i) => i + 1));

  // Leaving Today from inside a sheet closes the sheet first, so it isn't
  // still open on the way back.
  const closeTile = useCallback(() => {
    setOpenTile(null);
    setYardFocus(null);
  }, []);
  const sheetGoTab: typeof onGoTab = (tab) => {
    setOpenTile(null);
    onGoTab(tab);
  };
  const sheetOpenChallenge = (challengeId: string) => {
    setOpenTile(null);
    onOpenChallenge(challengeId);
  };
  const sheetOpenPrimary = () => {
    setOpenTile(null);
    openPrimary();
  };

  // The Needs you tile: everything waiting on you, newest kinds last.
  const digReady =
    !!boneDig && goalDayHit && !boneDig.dugToday && !!goalProgress?.some((p) => p.goal.period === 'day');
  const packLines = packActivities
    .filter((p) => !p.joined || isLive(p))
    .map((p) =>
      p.invited
        ? `${p.creatorName} invited you to ${p.name}`
        : !p.joined
          ? `${p.clubName ?? p.creatorName}: ${p.name}${isLive(p) ? ' is live' : ''}`
          : `${p.name} is live`,
    );
  const needsLines = [
    ...packLines,
    // On their own card while it shows (Inv1), so not counted twice.
    ...(needsCardOn ? [] : needsShown).map((item) =>
      item.type === 'invite'
        ? `${item.invite.inviterName} invited you`
        : item.type === 'club'
          ? `${item.club.clubName}: join ${item.club.challengeName}`
          : item.type === 'fast'
            ? item.fast.club ? `${item.fast.from.name}: club fast` : `${item.fast.from.name}: fast together`
            : item.type === 'move'
              ? `${item.move.from.name}: move together`
              : item.type === 'pair'
                ? `${item.pair.friend.name}: a pair streak`
                : `${item.friend.name} wants to be friends`,
    ),
    ...(digReady ? ['Bone Dig is ready'] : []),
    ...visibleNudges.map((n) => `${n.name} nudged you`),
    ...(bounties ?? []).filter((b) => !b.mine && b.status === 'open').map((b) => `${b.posterName}'s bounty`),
  ];
  // Up next (the streamlining, Steve Nov 2026; it was Needs you): the one
  // most urgent turn, live-clock games first, then Play your turns for the
  // rest; "Quiet this one" leaves a challenge out (0279). Everything that
  // isn't a game folds into "+N more".
  const quietIds = useQuietChallenges();
  // Hidden from Today (0356): off Today altogether, turns too.
  const hiddenIds = new Set([...gamePrefs.values()].filter((p) => p.hidden).map((p) => p.id));
  const rankedActions = rankActions(pendingActions, primary?.challenge.id ?? null).filter((a) => !hiddenIds.has(a.challengeId));
  const upActions = rankedActions.filter((a) => !quietIds.includes(a.challengeId));
  const turnGroups = groupByChallenge(upActions);
  const quietGroups = groupByChallenge(rankedActions.filter((a) => quietIds.includes(a.challengeId)));
  const upNext = upActions[0] ?? null;
  // Everything waiting that isn't a game's turn (those are in Your turns).
  const otherLines = needsLines;
  const upCount = upActions.length + otherLines.length;
  const tileLines = upNext ? [] : otherLines.slice(0, 2);
  const restCount = otherLines.length - tileLines.length;
  const restParts = (() => {
    if (restCount <= 0) return [];
    const parts: string[] = [];
    let skip = tileLines.length;
    const take = (n: number) => {
      const used = Math.min(skip, n);
      skip -= used;
      return n - used;
    };
    const packsLeft = take(packLines.length);
    if (packsLeft > 0) parts.push(packsLeft === 1 ? 'a Pack Activity' : `${packsLeft} Pack Activities`);
    const invitesLeft = take(needsYou.filter((x) => x.type === 'invite').length);
    if (invitesLeft > 0) parts.push(invitesLeft === 1 ? 'an invite' : `${invitesLeft} invites`);
    const friendsLeft = take(needsYou.filter((x) => x.type === 'friend').length);
    if (friendsLeft > 0) parts.push(friendsLeft === 1 ? 'a friend request' : `${friendsLeft} friend requests`);
    const clubsLeft = take(needsYou.filter((x) => x.type === 'club').length);
    if (clubsLeft > 0) parts.push(clubsLeft === 1 ? 'a club game' : `${clubsLeft} club games`);
    const fastsLeft = take(needsYou.filter((x) => x.type === 'fast').length);
    if (fastsLeft > 0) parts.push(fastsLeft === 1 ? 'a pack fast' : `${fastsLeft} pack fasts`);
    const movesLeft = take(needsYou.filter((x) => x.type === 'move').length);
    if (movesLeft > 0) parts.push(movesLeft === 1 ? 'a Move together' : `${movesLeft} Move togethers`);
    const pairsLeft = take(needsYou.filter((x) => x.type === 'pair').length);
    if (pairsLeft > 0) parts.push(pairsLeft === 1 ? 'a pair streak' : `${pairsLeft} pair streaks`);
    if (take(digReady ? 1 : 0) > 0) parts.push('Bone Dig');
    const nudgesLeft = take(visibleNudges.length);
    if (nudgesLeft > 0) parts.push(nudgesLeft === 1 ? 'a nudge' : `${nudgesLeft} nudges`);
    const bountiesLeft = take((bounties ?? []).filter((b) => !b.mine && b.status === 'open').length);
    if (bountiesLeft > 0) parts.push(bountiesLeft === 1 ? 'a bounty' : `${bountiesLeft} bounties`);
    return parts;
  })();
  const tileMore = restCount > 0 ? `+${restCount} more${restParts.length > 0 ? `: ${restParts.join(', ')}` : ''}` : null;
  const needsMuted = !!needsMutedUntil && upCount > 0;
  const needsWide = upCount > 0 && !needsMuted;
  const playTurns = () => {
    noteTodayTap('upnext');
    const first = startPlayTurns(turnGroups.map((g) => g.actions[0]));
    // Nothing to open (the turns changed under it): the list instead.
    if (first) onOpenAction(actionRoute(first));
    else setOpenTile('needs');
  };  // The Hound streak not kept yet, from Admin's hour (HS2): the yard's action
  // after a request, and first in Classic's Needs you. A turn waiting is the
  // quickest way to keep it, else a walk.
  const streakRisk: { title: string; sub: string; label: string; onPress: () => void } | null =
    houndStreak?.enabled && houndStreak.atRisk && houndStreak.streak > 0 && new Date().getHours() >= houndStreak.riskHour
      ? {
          title: `Keep your ${houndStreak.streak}-day streak`,
          sub:
            turnGroups.length > 0
              ? `Play a turn, or ${houndStreak.moveLeft.toLocaleString()} Move points`
              : `${houndStreak.moveLeft.toLocaleString()} Move points. ${houndStreak.walk}`,
          label: turnGroups.length > 0 ? 'Play' : 'Walk',
          onPress: () => {
            noteHoundStreak('action');
            if (turnGroups.length > 0) playTurns();
            else onOpenAction(['Record', undefined]);
          },
        }
      : null;
  const streakRow: NeedsRow | null =
    streakRisk && !(needsHidden.hidden?.has('streak') ?? false)
      ? { key: 'streak', icon: <PawFlame size={30} solid={false} />, title: streakRisk.title, sub: streakRisk.sub, label: streakRisk.label, onPress: streakRisk.onPress, onHold: openStreakSheet }
      : null;

  const quietOne = (challengeId: string, quiet: boolean) => {
    setChallengeQuiet(challengeId, quiet).catch((e) => Alert.alert('Up next', e instanceof Error ? e.message : 'Couldn’t save that.'));
  };
  // Today's one line (version A, Steve Nov 2026): the day in a sentence,
  // each fact a link to where it's done.
  const todayKey = localDayKey(new Date());
  const lineInput: LineInput = {
    now: new Date(),
    stepGoal: goalProgress?.find((g) => g.goal.metric === 'steps' && g.goal.period === 'day')?.goal.target ?? null,
    steps: snap ? snap.stepsToday : null,
    fastOn: fastingPillar(fasting, myUses),
    fastOpen: fasting?.open ?? null,
    fastDoneToday: !fasting?.open && !!fasting?.days.some((d) => d.day === todayKey && d.hours > 0),
    games: turnGroups.length,
    topGame: upNext ? `your turn in ${upNext.challengeName}` : null,
    streak: houndStreak?.streak ?? 0,
    houndName: kennel?.name ?? null,
    houndMood: kennel ? { happy: 'happy', okay: 'doing okay', hungry: 'hungry', sleepy: 'sleepy' }[kennel.mood] : null,
  };
  const onLineLink = (l: LineLink) => {
    noteTodayTap(`line_${l}`);
    if (l === 'steps' || l === 'streak') setOpenTile('goals');
    else if (l === 'fast') onOpenAction(['Fasting', undefined]);
    else if (l === 'games') {
      if (turnGroups.length === 1 && upNext) onOpenAction(actionRoute(upNext));
      else setOpenTile('needs');
    } else onGoTab('kennel');
  };

  const muteNeeds = () =>
    Alert.alert('Mute Needs you?', 'It shrinks to a small tile until then. Everything’s still there when you open it, and notifications still come.', [
      ...MUTE_CHOICES.map((c) => ({
        text: c.label,
        onPress: () => {
          muteNeedsYou(c.length, upCount).then(setNeedsMutedUntil);
        },
      })),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  const unmuteNeeds = () => {
    setNeedsMutedUntil(null);
    unmuteNeedsYou();
  };

  const recapPct = weeklyRecap ? stepsChangePct(weeklyRecap) : null;
  const recapTotalPct = weeklyRecap ? changePct(recapTotal(weeklyRecap).last, recapTotal(weeklyRecap).before) : null;
  // Up or down from yesterday's rank: a smaller number is better.
  const rankDelta = stepRank?.yesterdayRank != null ? stepRank.yesterdayRank - stepRank.rank : null;
  const rankMove =
    rankDelta === null
      ? null
      : rankDelta === 0
        ? { text: 'Same as yesterday' }
        : rankDelta > 0
          ? { text: `▲ ${rankDelta} from yesterday`, color: colors.green }
          : { text: `▼ ${-rankDelta} from yesterday`, color: colors.amber };
  const activeCount = challengeCounts?.active ?? (primary ? 1 : 0);
  // Your challenges as icons (Steve, Dec 2026, option 3): the pinned one
  // first, its place from its board or its headline ("2nd in ..."), then the
  // rest with their places where Today has one.
  const ord = (n: number) => {
    const v = n % 100;
    return `${n}${['th', 'st', 'nd', 'rd'][(v - 20) % 10] ?? ['th', 'st', 'nd', 'rd'][v] ?? 'th'}`;
  };
  const challengeIcons: ChallengeIconItem[] = [
    ...(primary
      ? [
          {
            key: primary.challenge.id,
            kind: primary.challenge.kind,
            name: primary.challenge.name,
            place: (() => {
              const i = user?.id ? primary.board.findIndex((b) => b.userId === user.id) : -1;
              if (i >= 0 && RANKED_KINDS.has(primary.challenge.kind)) return ord(i + 1);
              return /^(\d+(?:st|nd|rd|th))\b/.exec(heroHeadline)?.[1] ?? null;
            })(),
          },
        ]
      : []),
    ...otherActive.map((c) => ({ key: c.id, kind: c.kind, name: c.name, place: c.rank != null ? ord(c.rank) : null })),
  ];

  // Your games: the games with a turn waiting first (in Up next's order),
  // then every other running challenge, each once.
  const waitingIds = new Set(turnGroups.map((g) => g.challengeId));
  const iconById = new Map(challengeIcons.map((c) => [c.key, c]));
  const yourGamesAll: YourGame[] = [
    ...turnGroups.map((g) => ({
      id: g.challengeId,
      kind: (g.challengeKind ?? iconById.get(g.challengeId)?.kind ?? null) as YourGame['kind'],
      name: g.challengeName,
      place: iconById.get(g.challengeId)?.place ?? null,
      waiting: !needsMuted,
    })),
    ...challengeIcons.filter((c) => !waitingIds.has(c.key)).map((c) => ({ id: c.key, kind: c.kind, name: c.name, place: c.place, waiting: false })),
  ];
  // Who you play in a game of two, the pinned one first, then your own
  // order; hidden ones left out (0356).
  const yourGames: YourGame[] = orderGames(
    yourGamesAll.map((g) => ({ ...g, vs: gamePrefs.get(g.id)?.vs ?? null, pinned: g.id === pinnedId })),
    gamePrefs,
    pinnedId,
  );

  // The Move board (0359). Today's board, once the check-in is collected,
  // sits under the Kennel and Fetch Trail (Steve, Dec 2026: "the Kennel /
  // Fetch Trail should still be above it"), or right under Your day with
  // Customize Today's "Move board higher" (board_high). The morning
  // check-in is at the very top of Today instead (Steve: "that's the whole
  // engagement and it allows them hit collect and see a streak").
  const moveBoard = !checkin?.collected ? null : checkin.today ? (
    <View onLayout={tourMark('board', true)}>
      <MoveBoardToday
        state={checkin}
        open={isOpen('move')}
        onToggle={() => sections.toggle('move')}
        onOpen={() => onOpenAction(['MoveRank', undefined])}
        league={league?.on ? league : null}
        onLeague={() => onOpenAction(['League', { from: 'today' }])}
      />
    </View>
  ) : null;

  // Your games (Steve, Dec 2026, version i): Up next and Challenges in one card.
  const gamesSection = (
    <View onLayout={tourMark('games', true)}>
    <YourGamesCard
      open={isOpen('games')}
      onToggle={() => sections.toggle('games')}
      games={yourGames}
      running={Math.max(0, activeCount - hiddenIds.size)}
      turns={needsMuted ? 0 : turnGroups.length}
      next={needsMuted ? null : upNext}
      muted={needsMuted}
      mutedLabel={needsMutedUntil ? untilLabel(needsMutedUntil) : null}
      otherCount={otherLines.length}
      onPlay={playTurns}
      onAct={(a) => {
        noteTodayTap('upnext');
        onOpenAction(actionRoute(a));
      }}
      onGame={(g) => {
        noteTodayTap('upnext');
        const waiting = turnGroups.find((t) => t.challengeId === g.id);
        if (waiting && !needsMuted) onOpenAction(actionRoute(waiting.actions[0]));
        else onOpenChallenge(g.id);
      }}
      onAll={() => setOpenTile(activeCount > 0 ? 'challenges' : 'needs')}
      onMore={() => setOpenTile('needs')}
      onMute={muteNeeds}
      onStart={() => onGoTab('games')}
      onHold={(g) => {
        noteTodayTap('games_hold');
        setHoldGame(g);
      }}
      onMark={markGamesPart}
      paper={sniff?.unread || sniff?.bonus ? { onOpen: () => openSniff('classic'), bonus: !sniff.unread } : null}
    />
    </View>
  );

  // The small tiles, two to a row; an odd last one spans the row.
  const smallTiles: { key: string; render: (wide: boolean) => React.ReactNode }[] = [
    // (Up next and Challenges are one card now, Your games, above these.)
    // Extras, only when turned on in Customize Today (0278): Monday until
    // Tuesday noon last week's recap, else today's step rank. Not while the
    // Move board card (0359) is on Today: it's the same board, so the tile
    // only repeated it (Steve, Dec 2026: "why 2 move cards").
    ...(extras.rank && !(weeklyRecap && extras.week) && !checkin
      ? [
          {
            key: 'rank',
            render: (wide: boolean) => (
              <Tile
                label={
                  stepRank && stepNeighbors.length > 1
                    ? countryRank
                      ? `Move rank · #${countryRank.rank.toLocaleString()} in ${flagOf(countryRank.code)} ${countryRank.name}`
                      : `Move rank · #${stepRank.rank.toLocaleString()}${stepRank.totalUsers >= BOARD_COUNT_FROM ? ` of ${stepRank.totalUsers.toLocaleString()}` : ''}`
                    : 'Move rank'
                }
                wide={wide}
                // The Move rank screen (0355): everyone, the countries, your friends.
                onPress={() => onOpenAction(['MoveRank', undefined])}
                accessibilityLabel={
                  stepRank
                    ? `Move rank today, steps and Move points, ${ordinalOf(stepRank.rank)}${stepRank.totalUsers >= BOARD_COUNT_FROM ? ` of ${stepRank.totalUsers}` : ''}. Open Move rank`
                    : 'Move rank. Open Move rank'
                }
              >
                {stepRank && stepNeighbors.length > 1 ? (
                  // The friends just above and below you (0343).
                  <StepNeighbors rows={stepNeighbors} />
                ) : (
                <TileValue
                  inline={wide}
                  value={countryRank ? `#${countryRank.rank.toLocaleString()}` : stepRank ? `#${stepRank.rank.toLocaleString()}` : '—'}
                  lines={
                    // In a line (Dec 2026): today's steps are on Your day.
                    // In your country first (0351), then worldwide.
                    countryRank && stepRank
                      ? [`in ${flagOf(countryRank.code)} ${countryRank.name}`, `${ordinalOf(stepRank.rank)} worldwide`, ...(rankMove ? [rankMove] : [])]
                      : stepRank
                        ? [
                            // Under 50 people, the place alone (Steve, Dec 2026: "hide the count there as well").
                            stepRank.totalUsers >= BOARD_COUNT_FROM ? `of ${stepRank.totalUsers.toLocaleString()} on Hound today` : 'on Hound today',
                            ...(rankMove ? [rankMove] : []),
                          ]
                        : ['Shows once your day syncs']
                  }
                />
                )}
              </Tile>
            ),
          },
        ]
      : []),
    ...(weeklyRecap && extras.week
      ? [
          {
            key: 'week',
            render: (wide: boolean) => (
              <Tile label="Week in review" wide={wide} onPress={() => setOpenTile('week')} accessibilityLabel="Week in review. Open">
                <TileValue
                  inline={wide}
                  value={
                    recapHasMove(weeklyRecap)
                      ? (recapTotal(weeklyRecap).last ?? 0).toLocaleString()
                      : weeklyRecap.stepsLastWeek !== null
                        ? weeklyRecap.stepsLastWeek.toLocaleString()
                        : '—'
                  }
                  lines={[
                    // With Move points: the week's steps + Move points.
                    recapHasMove(weeklyRecap)
                      ? `steps + Move points${recapTotalPct !== null ? ` · ${recapTotalPct >= 0 ? '▲' : '▼'} ${Math.abs(recapTotalPct)}%` : ''}`
                      : `steps${recapPct !== null ? ` · ${recapPct >= 0 ? '▲' : '▼'} ${Math.abs(recapPct)}%` : ''}`,
                    `${weeklyRecap.challengesFinished} ${weeklyRecap.challengesFinished === 1 ? 'challenge' : 'challenges'} finished`,
                  ]}
                />
              </Tile>
            ),
          },
        ]
      : []),
  ];

  // While the real fetch above is still in flight, show a spinner instead
  // of the sample "Marcus" content — that content used to render first and
  // get swapped out once real data arrived, which on a slow connection
  // reads as a flash of someone else's fake progress rather than a loading
  // state.
  const announcementBar = showBanner && (
    <View style={styles.announcementBar}>
      <Text style={styles.announcementText}>{linkifyBannerText(resolvedBannerMessage, colors.accent)}</Text>
      <Pressable onPress={dismissBanner} hitSlop={8}>
        <XIcon size={16} color={colors.text} />
      </Pressable>
    </View>
  );

  // Your day, in Classic's grid or the yard's sheet.
  // Breathless minutes and water: in Your day, or under the yard (0441).
  const breathlessEl = breathless.prefs?.enabled ? (
                    <BreathlessRow
                      minutes={breathless.today ? breathless.today.minutes : null}
                      goal={breathless.prefs.goal}
                      noHeartRate={!!breathless.today && !breathless.today.hasHeartRate}
                      onOpen={() => {
                        noteTodayTap('breathless');
                        onOpenAction(['Breathless', undefined]);
                      }}
                    />
                  ) : null;
  const waterEl = (
    // The slim row, or the big panel (Customize Today, 0318).
                  <WaterRow
                    compact={extras.water_big}
                    slim={!extras.water_big}
                    noOffer={inFirstWeek}
                    onOpen={() => {
                      noteTodayTap('water');
                      setOpenTile('water');
                    }}
                    onAdded={waterAdded}
                    onOfferDismissed={() =>
                      pushToast({
                        id: 'water-offer',
                        text: 'You can add water any time under Move → Goals.',
                        Icon: DropIcon,
                        onPress: () => navRef.current.onGoTab('goals'),
                      })
                    }
                  />
  );
  const yourDayBlock = !setupOpen && goalProgress ? (() => {
            // Your day (the streamlining): Steps & workouts, Fasting and
            // Move side by side, in place of the Goals tile and the Fasting
            // tile. Fasting shows for people who fast or ticked it; Move for
            // people who said they log activities, strength or workouts, who
            // already have Move points, or who answered before those
            // checkboxes existed.
            const fastingOn = fastingPillar(fasting, myUses);
            const moveOn = movePillar(myUses, movePts);
            const dayKey = new Date().toDateString();
            const workoutsToday = workouts.filter((w) => w.when.toDateString() === dayKey).length;
            const yourDay = (
              <YourDayCard
                progress={goalProgress}
                // The goal streak is retired (0458): the Hound streak is in the top bar.
                streak={null}
                // No Health Connect (IHC1): "—", never a 0 that looks real.
                steps={snap && !health.missing ? snap.stepsToday : null}
                workouts={workoutsToday}
                fasting={fasting}
                now={fastNow}
                // What activities earned on top of steps; the card shows the
                // total (steps + this, the Move screen's number; Steve, Dec 2026).
                movePts={movePts}
                pillars={{ fasting: fastingOn, move: moveOn }}
                needsSetup={!goalsSet}
                onOpenSteps={() => {
                  noteTodayTap('steps');
                  setOpenTile('goals');
                }}
                onOpenFasting={() => {
                  noteTodayTap('fasting');
                  onOpenAction(['Fasting', undefined]);
                }}
                onOpenStreak={() => {
                  noteStreak('pill_tap');
                  onOpenAction(['Fasting', { ladder: true }]);
                }}
                onOpenMove={() => {
                  noteTodayTap('move');
                  onOpenAction(['Move', undefined]);
                }}
                onOpenRecording={() => {
                  noteTodayTap('recording');
                  onOpenAction(['Record', undefined]);
                }}
                onRecordingSeen={() => noteTodayTap('recording_seen')}
                onOpenStretch={() => {
                  noteTodayTap('recording');
                  onOpenAction(['MoveRoutine', { routineId: 'stretch_open' }]);
                }}
                onSetGoals={() => setSetupOpen(true)}
                onHold={(ring) => {
                  noteTodayTap(`ring_hold_${ring}` as TodayTap);
                  setRingHold(ring);
                }}
                breathless={
                  <>
                    {/* What Today's sync just brought in (0475). */}
                    {!yardOn && <StepsArrivedPill />}
                    {breathlessEl}
                  </>
                }
                water={waterEl}
              />
            );
            // The cards to swipe to, extras (Customize Today): the Goals
            // card (0287, the Goals tile from before Your day) and the
            // Fasting card.
            const pages: { id: TodayTopCard; node: React.ReactNode }[] = [{ id: 'goals', node: yourDay }];
            if (extras.goals_card && goalsTileStyle && goalProgress) {
              pages.push({
                id: 'classic',
                node: (
                  <GoalsTile
                    key="classic"
                    progress={goalProgress}
                    streak={null}
                    tileStyle={goalsTileStyle}
                    avatar={{ initials: user?.initials ?? '', frameId: myLook?.frameId, backgroundId: myLook?.backgroundId, iconId: myLook?.iconId }}
                    needsSetup={!goalsSet}
                    onOpen={() => {
                      noteTodayTap('goals_card');
                      setOpenTile('goals');
                    }}
                    onSetGoals={() => setSetupOpen(true)}
                    water={<WaterRow onOpen={() => setOpenTile('water')} onAdded={waterAdded} />}
                  />
                ),
              });
            }
            if (extras.fasting_card && topFasting && fasting) {
              pages.push({
                id: 'fasting',
                node: <TodayFastingCard key="fasting" fasting={fasting} now={fastNow} onOpen={() => onOpenAction(['Fasting', undefined])} />,
              });
            }
            if (pages.length === 1 || topCard === null) return yourDay;
            const at = Math.max(0, pages.findIndex((p) => p.id === topCard));
            return (
              <TodayTopPager
                // A new set of cards starts over in the right place.
                key={pages.map((p) => p.id).join(',')}
                page={at}
                onPage={(i) => setTopCard(pages[i].id)}
                pages={pages.map((p) => p.node)}
              />
            );
          })() : null;

  // Today as your hound's yard (0441): the four parts as things in the yard,
  // Your day over the sky and one action under it. 3D builds only, picked in
  // Customize Today or from the tour.
  const yardBlock = (() => {
    if (!yardOn) return null;
    const stepG = goalProgress?.find((g) => g.goal.metric === 'steps' && g.goal.period === 'day') ?? null;
    const steps0 = snap?.stepsToday ?? 0;
    const target = stepG?.goal.target ?? 10000;
    // Each ring opens where it's done in one tap, as Classic's do (Steve, Dec
    // 2026: "there's 2 clicks when it can be 1 to get to the details"), and
    // holds for its shortcuts.
    const ringTap = {
      steps: () => {
        noteTodayTap('steps');
        setOpenTile('goals');
      },
      fasting: () => {
        noteTodayTap('fasting');
        onOpenAction(['Fasting', undefined]);
      },
      move: () => {
        noteTodayTap('move');
        onOpenAction(['Move', undefined]);
      },
    };
    const ringHoldOf = (ring: RingKind) => () => {
      noteTodayTap(`ring_hold_${ring}` as TodayTap);
      setRingHold(ring);
    };
    const rings: YardRing[] = [
      { label: 'STEPS', onPress: ringTap.steps, onHold: ringHoldOf('steps'), frac: stepG ? stepG.pct / 100 : 0, color: '#2fa36b', big: stepG?.done ? 'Goal hit' : steps0.toLocaleString(), small: stepG?.done ? 'steps' : `of ${target >= 10000 ? `${Math.round(target / 1000)}k` : target.toLocaleString()}` },
    ];
    const o = fasting?.open ?? null;
    if (o) {
      const fh = hoursSince(o.startedAt, fastNow);
      rings.push({ label: 'FASTING', onPress: ringTap.fasting, onHold: ringHoldOf('fasting'), frac: Math.min(1, fh / o.goalHours), color: '#f08a24', big: fh >= o.goalHours ? 'Goal hit' : leftText(o.goalHours - fh).replace(/ ([hm])/g, '$1'), small: fh >= o.goalHours ? 'fasted' : 'left' });
    } else if (fastingPillar(fasting, myUses)) {
      rings.push({ label: 'FASTING', onPress: ringTap.fasting, onHold: ringHoldOf('fasting'), frac: 0, color: '#f08a24', big: 'Start', small: 'a fast' });
    }
    // The fasting streak inside its ring (0415's pill in Classic; Steve, Dec
    // 2026: "add the streak inside the ring for fasting").
    const fastRing = rings.find((r) => r.label === 'FASTING');
    const streak = fasting?.numbers.streak ?? 0;
    if (fastRing && streak >= 2) fastRing.streak = streak;
    if (liveNow) {
      // A recording or Just stretch going (Steve, Dec 2026: "When I'm
      // stretching, something on today should highlight it"): the Move ring
      // is it, its clock running, and a tap goes back to it.
      const total = steps0 + (movePts ?? 0);
      rings.push({
        label: liveNow.paused ? 'PAUSED' : liveNow.doing.toUpperCase(),
        onPress: () => {
          noteTodayTap('recording');
          onOpenAction(liveNow.route);
        },
        onHold: ringHoldOf('move'),
        frac: Math.min(1, total / target),
        color: '#3b6fd8',
        big: '',
        small: liveNow.sub,
        live: liveNow,
      });
    } else if (movePts !== null) {
      const total = steps0 + movePts;
      rings.push({ label: 'MOVE', onPress: ringTap.move, onHold: ringHoldOf('move'), frac: Math.min(1, total / target), color: '#3b6fd8', big: total.toLocaleString(), small: 'with workouts' });
    }
    const done = (goalProgress ?? []).filter((g) => g.goal.period === 'day' && g.done).length;
    const daily = (goalProgress ?? []).filter((g) => g.goal.period === 'day').length;
    const lg = league?.on ? tierOf(league.tier) : null;
    // One word, so the label never cuts it off (Steve's screenshot, Dec 2026:
    // "Calliope · doing…").
    const moodWord = kennel ? { happy: 'happy', okay: 'okay', hungry: 'hungry', sleepy: 'sleepy' }[kennel.mood] ?? null : null;
    const firstTurn = turnGroups[0];
    return (
      <TodayYard
        stepsPill={<StepsArrivedPill compact />}
        view={todayView.look}
        onView={(v) => setYardLook(v).catch(() => {})}
        kennelHound={
          kennel
            ? {
                name: kennel.name,
                rank: rankForLevel(levelProgressForXp(kennel.xpTotal ?? 0).level).id,
                mood: kennel.mood,
                neckId: kennel.neckId,
                headId: kennel.headId,
                faceId: kennel.faceId,
                coatId: kennel.coatId,
                breedId: kennel.breedId,
                bodyId: kennel.bodyId,
                feetId: kennel.feetId,
                ears: kennel.ears,
                tail: kennel.tail,
                markings: kennel.markings,
              }
            : null
        }
        look={houndLookOf(kennel)}
        outfit={kennel ? outfitOf(kennel) : null}
        name={kennel?.name ?? 'Your hound'}
        mood={moodWord}
        hungry={kennel?.mood === 'hungry'}
        steps={steps0}
        movePts={movePts ?? 0}
        rings={rings}
        goalsLine={daily ? `${done} of ${daily} goals today` : 'Your day'}
        board={checkin?.today ?? null}
        leagueName={lg?.name ?? null}
        leagueColor={lg?.color ?? null}
        turns={turnGroups.length}
        running={activeCount}
        nextGame={firstTurn ? (turnGroups.length > 1 ? `${firstTurn.challengeName}, then ${turnGroups.length - 1} more` : firstTurn.challengeName) : null}
        needs={needsRows}
        streakRisk={streakRisk}
        onNameHound={askName ? () => setNamingHound(true) : null}
        onFirstMeal={
          firstMeal
            ? () => {
                noteHoundIntro('feed_tap');
                onGoTab('kennel');
              }
            : null
        }
        heart={breathless.prefs?.enabled ? { minutes: breathless.today?.minutes ?? 0, goal: breathless.prefs.goal } : null}
        water={
          water.goal
            ? { frac: water.todayMl / water.goal.targetMl, text: `${amountNumber(water.todayMl, water.goal.units)} of ${amountText(water.goal.targetMl, water.goal.units)}` }
            : null
        }
        onWater={() => {
          if (!water.goal) return setOpenTile('water');
          water
            .add()
            .then((e) => e && waterAdded(e))
            .catch(() => {});
        }}
        stick={
          trailState.open
            ? {
                glow: waitingBones(dailyPlay, 'fetch') > 0,
                onOpen: () => {
                  noteTodayTap('fetch_trail');
                  onGoTab('fetchTrail');
                },
              }
            : null
        }
        pile={
          boneToday
            ? {
                glow: waitingBones(dailyPlay, 'bone') > 0,
                onOpen: () => {
                  noteTodayTap('bone_pile');
                  onGoTab('bonePile');
                },
              }
            : null
        }
        toys={
          pupToday
            ? {
                glow: waitingBones(dailyPlay, 'pup') > 0,
                onOpen: () => {
                  noteTodayTap('pup_up');
                  onGoTab('pupUp');
                },
              }
            : null
        }
        paper={sniff?.unread || sniff?.bonus ? { onOpen: () => openSniff('yard'), bonus: !sniff.unread } : null}
        legends={legendsSign ? { onOpen: () => void legends.open('yard') } : null}
        gift={
          yearRecap && !yearRecap.hidden
            ? { glow: !yearRecap.opened, onOpen: () => onOpenAction(['YearRecap', { from: 'box' }]) }
            : null
        }
        focused={yardFocus}
        onOpen={(k) => {
          if (k === 'pair') return onOpenAction(['PairStreaks', undefined]);
          if (k === 'train') return onOpenAction(['Train', undefined]);
          if (k === 'heart') return onOpenAction(['Breathless', undefined]);
          setYardFocus(k);
          setOpenTile('yard');
        }}
        onRivalry={(rivalryId) => onOpenAction(['Rivalry', { rivalryId }])}
        onPlayTurns={playTurns}
        onRecord={() => onOpenAction(['Record', undefined])}
        onMoreNeeds={() => setOpenTile('needs')}
        onOpenChallenge={onOpenChallenge}
        joinOpensPage={(id) => {
          const g = globalChallenges.find((x) => x.id === id);
          return !!g && picksGoalFirst(g);
        }}
        onJoinGlobal={(id) =>
          joinGlobalChallenge(id)
            .then(() => {
              loadGlobalChallenges();
              return true;
            })
            .catch((e) => {
              const msg = e instanceof Error ? e.message : 'Try again in a moment.';
              if (/username/i.test(msg)) {
                const c = globalChallenges.find((x) => x.id === id);
                if (c) askUsernameHere(COMMUNITY_USERNAME_WHY, () => joinGlobal(c));
              } else Alert.alert('Couldn’t join', msg);
              return false;
            })
        }
      />
    );
  })();
  // Today's notifications card takes the day's slot too (home/dailySlot.ts),
  // once this open's pop-ups have had their chance.
  const pushCardTurn =
    offerPush && !freshStart && !!user?.id && !!onboarding && (onboarding.hasFriend || onboarding.joinedChallenge) && slotLate('push_card');
  useEffect(() => {
    if (pushCardTurn) takeSlot('push_card');
  }, [pushCardTurn]);
  // The yard's tour (0441): on the next open once Admin's tour switch is on,
  // one pop-up an open like What's new, never on the quiet first day.
  const yardTourOn =
    HAS_3D && todayView.tour && !yardOn && tourChecked && !tourOn && !wnCandidate && !freshStart && !youreIn?.show && openTile === null && whatsNewTurn('yard-tour');
  useEffect(() => {
    if (yardTourOn) markWhatsNewShown('yard-tour');
  }, [yardTourOn]);

  return (
    <HolidayProvider enabled={extras.holiday} onHide={hideHoliday}>
    <View style={{ flex: 1 }}>
      {sharing && <ShareSheet content={sharing} onClose={() => setSharing(null)} />}
      {namingHound && <NameHoundSheet current={kennel?.name ?? 'Scout'} onNamed={reloadKennel} onClose={() => setNamingHound(false)} />}
      {kennel && <WidgetHound kennel={kennel} />}
      {/* Offline mode (0271): no connection, or things waiting to sync. */}
      {/* One notice at a time (the streamlining): the most important
          that wants to show, then the next once it goes. */}
      <NoticeSlot>
      <OfflineStrip cacheKeys={['fasting:my', 'logged:mine', 'move:my']} />
      <UpdateReadyBanner />
      {/* Admin's maintenance window (0190), from a few hours before:
          above the announcement banner. */}
      <MaintenanceHeadsUp />
      {/* Health has shown no steps for days: Hound probably can't read
          them (Steps off for Hound in Health). Says how to fix it. */}
      {/* An Android phone without Health Connect (IHC1): how to get it. */}
      <HealthConnectCard />
      <HealthZeroBanner />
      <NoticeTurn id="announcement" show={!!announcementBar}>
        {announcementBar}
      </NoticeTurn>
      </NoticeSlot>
      {/* The theme's snow, leaves or confetti, behind Today's cards so it
          falls in the gaps and never over their words (Steve, Dec 2026: snow
          over "0 of 2 goals" and Water's cups). */}
      <View style={{ flex: 1 }}>
      <HolidayParticles />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.container}
        // Today scrolls while a tour shows: the dimming and the tip are in
        // the scroll with the part they point at, so they move together, and
        // a tip that ends up off screen can always be scrolled to (a stuck
        // tour, Dec 2026: Today wouldn't move and only a tab got away).
        onContentSizeChange={(w, h) => setScrollSize({ w, h })}
      >
      {/* A holiday theme (0184), when one's on: its countdown and garland
          across the top. Decoration only; nothing moves. */}
      <HolidayHeader />
      {/* The Move board's morning check-in (0359): first, until collected. */}
      {checkin && !checkin.collected && !freshStart && (
        <View onLayout={tourMark('board', false)}>
          <MoveBoardMorning state={checkin} collecting={collecting} onCollect={collectCheckin} onOpen={() => onOpenAction(['MoveRank', undefined])} />
        </View>
      )}
      {/* The day in one sentence (version A), above everything. */}
      {/* Not for a new account (Steve, Nov 2026: "totally confusing for
          someone's first time"): the line waits until the first week's
          seven days are over, even if its steps were done on day 1, and
          while You're in shows. */}
      {extras.one_line && starterChecked && !inFirstWeek && !youreIn?.show && (
        <TodayLine input={lineInput} lead={houndLead} onLink={onLineLink} />
      )}
      {/* A new account's Global challenges (0222): "You're in", with
          Leave and Undo, until Got it. Where the Global challenges sit. */}
      {youreIn?.show && youreIn.challenges.length > 0 && (
        <YoureInCard
          card={youreIn}
          waiting={new Map(pendingActions.map((a) => [a.challengeId, a.label.replace(` in ${a.challengeName}`, '').replace(/ in the [A-Z][\w’' -]+$/, '')]))}
          onLeave={(c) => leaveYoureIn(c.id)}
          onUndo={(c) => undoYoureIn(c.id)}
          onGotIt={dismissYoureIn}
          onOpen={(c) => onOpenChallenge(c.id)}
        />
      )}
      {/* Try this (0281): Global challenges one at a time, as an
          invitation, kinds you haven't played first. In You're in's
          place once that's done; steps aside while you're in two Globals,
          for the day after Not now, and for a week after three. The full
          list is on Challenges → Join. */}
      {showTryThis && (
        <TryThisCard
          starterStep={
            starterGlobalNext && starter
              ? { n: starter.steps.filter((x) => !x.skipped).findIndex((x) => x.id === 'global') + 1, of: starter.steps.filter((x) => !x.skipped).length }
              : null
          }
          challenges={tryList}
          joiningId={joiningGlobalId}
          onJoin={(c) => {
            noteTodayTap('try_join');
            if (c.kind === 'slots') setSlotsPreview(c);
            else joinGlobal(c);
          }}
          onOpen={(c) => {
            noteTodayTap('try_open');
            onOpenChallenge(c.id);
          }}
          onNotNow={tryNotNow}
          onSeen={() => {
            const day = localDayKey(new Date());
            if (trySeen.current === day) return;
            trySeen.current = day;
            noteTodayTap('try_seen');
          }}
        />
      )}
      {/* Globals left off Today (T2): one flag with the new ones to join. */}
      {!freshStart && newOffToday.length > 0 && <MoreGlobalsFlag count={newOffToday.length} onPress={openMoreGlobals} />}
      {slotsPreview && (
        <SlotsJoinSheet
          challengeId={slotsPreview.id}
          name={slotsPreview.name}
          when={globalTimingLine(slotsPreview)}
          joining={joiningGlobalId === slotsPreview.id}
          onJoin={() => {
            const c = slotsPreview;
            setSlotsPreview(null);
            joinGlobal(c);
          }}
          onClose={() => setSlotsPreview(null)}
        />
      )}

      {/* Needs you (Dec 2026, Inv1): above Your day while something waits. */}
      {(needsCardOn || (!!streakRow && needsNotNow.hidden === false)) && !yardOn && <NeedsYouCard
          rows={streakRow ? [streakRow, ...needsRows] : needsRows}
          onNotNow={needsNotNow.notNow}
          onHide={(key) => needsHidden.hide(key, needsYou.map((n) => n.key))}
        />}

      {setupOpen && (
        <GoalSetupCard
          canDismiss
          onDone={() => setSetupOpen(false)}
          onMoreOptions={() => {
            setSetupOpen(false);
            onGoTab('goals');
          }}
        />
      )}

      {/* Today as tiles (TodayTiles.tsx): goals across the top, then your
          hound, what needs you, your challenges and last week. Each opens
          a sheet with the full cards. Testers found the long stack of
          cards too much at once. */}
      <View
        style={tileGrid}
        onLayout={(e) => {
          tourGrid.current = { x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y };
          placeTour();
        }}
      >
        {yardBlock}
        {!yardOn && !setupOpen && goalProgress && (
          <View onLayout={tourMark('day', true)}>
          {yourDayBlock}
          </View>
        )}
        {/* The first Today asks the hound's name (0483, On7). */}
        {!yardOn && askName && (
          <NameHoundCard current={kennel?.name ?? 'Scout'} onNamed={reloadKennel} />
        )}
        {/* 2026 in Hound (0453): a small card under Your day until Jan 7. */}
        {!yardOn && yearRecap && !yearRecap.hidden && (
          <YearRecapCard
            year={yearRecap.year}
            houndName={kennel?.name ?? 'Your hound'}
            onOpen={() => onOpenAction(['YearRecap', { from: 'card' }])}
            onHide={() => {
              noteYearRecap('hide');
              setYearRecap((y) => (y ? { ...y, hidden: true } : y));
            }}
          />
        )}
        {starter?.show && (
          <StarterCard
            path={starter}
            houndName={kennel?.name ?? null}
            claiming={claimingStarter}
            onStep={openStarterStep}
            onSkip={skipStarter}
            onClaim={claimStarterPath}
          />
        )}
        {!yardOn && (<>
        {/* Your hound, the Move board and Your games in the order chosen in
            Customize Today (0400; Your day stays first). */}
        {sectionOrder.map((k) =>
          k === 'hound' ? (
            <React.Fragment key="hound">
              {kennelTrail && <View onLayout={tourMark('hound', true)}>{kennelTrail}</View>}
              {!kennelTrail && houndOnTop && houndStrip && <View onLayout={tourMark('hound', true)}>{houndStrip}</View>}
            </React.Fragment>
          ) : k === 'move' ? (
            <React.Fragment key="move">{moveBoard}</React.Fragment>
          ) : (
            <React.Fragment key="games">{gamesSection}</React.Fragment>
          ),
        )}
        </>)}
        {/* The optional sections come after the core four, so Your games
            stays on the first screen (Steve's staging review, Dec 2026); in
            the yard they sit under it, closed (0441). */}
        {/* Pair streaks (0439): you and a friend, only once you're in one. */}
        {/* In the yard, pairs and the rivalry are things in it (the friend's
            dog at the gate, the flagpole), so their sections are Classic's. */}
        {!yardOn && <PairToday onOpen={() => onOpenAction(['PairStreaks', undefined])} open={sections.open('pair')} onToggle={() => sections.toggle('pair')} />}
        {/* Ideas for Hound (0438): your idea shipping, else the monthly question. */}
        <IdeasToday hidden={freshStart} onOpenIdeas={(suggest) => onOpenAction(['Ideas', suggest ? { suggest: true } : undefined])} />
        {/* Rivalries (0411): your team against theirs, only while you're in one. */}
        {!yardOn && (
          <RivalryToday
            onOpen={(rivalryId) => onOpenAction(['Rivalry', { rivalryId }])}
            open={sections.open('rivalry')}
            onToggle={() => sections.toggle('rivalry')}
          />
        )}
        {/* Training for a race (0404): the day's workout, only with a plan. */}
        <TrainingToday
          onOpen={() => onOpenAction(['Train', undefined])}
          onRecord={() => onOpenAction(['Record', undefined])}
          wantsRace={!!myUses?.includes('race')}
          onSetup={() => onOpenAction(['TrainSetup', undefined])}
          open={sections.open('train')}
          onToggle={() => sections.toggle('train')}
          inYard={yardOn}
        />
        {/* Two to a row, in rows of their own: a wrapping row let a tile
            with long text take the whole width on some phones. */}
        {smallTiles
          .filter((_, i) => i % 2 === 0)
          .map((tile, row) => {
            const partner = smallTiles[row * 2 + 1];
            return (
              // Keyed by both tiles, so a row that gains a partner is built
              // fresh rather than resized.
              <View key={`${tile.key}-${partner?.key ?? 'alone'}`} style={tileRow}>
                {tile.render(!partner)}
                {partner?.render(false)}
              </View>
            );
          })}
        {extras.journey && journey && <JourneyTile journey={journey} onOpen={() => onGoTab('journey')} />}
      </View>

      {offerPush && pushCardTurn && !freshStart && user?.id && onboarding && (onboarding.hasFriend || onboarding.joinedChallenge) && (
        <PushAskCard userId={user.id} onDone={() => setOfferPush(false)} />
      )}

      {/* Finish setting up and its Bones are retired with Your first week. */}
      {GET_STARTED_ON && onboarding && !onboarding.rewardClaimed && !getStartedDismissed && !(starter && starter.steps.length > 0) && (
        <GetStartedCard
          status={onboarding}
          currencyName={currencyName}
          claiming={claimingOnboarding}
          onConnectHealth={() => onGoTab('healthData')}
          onAddFriend={() => onGoTab('friends')}
          onFindChallenge={() => onGoTab('games')}
          onClaim={claimGetStarted}
          onDismiss={dismissGetStarted}
        />
      )}

      {!yardOn && !kennelTrail && !houndOnTop && houndStrip && <View onLayout={tourMark('hound', false)}>{houndStrip}</View>}

      {/* Customize Today (0278): the extras, off until turned on. */}
      <Pressable
        onPress={() => {
          noteTodayTap('customize');
          setOpenTile('customize');
        }}
        style={styles.customizeLink}
        accessibilityRole="button"
        hitSlop={6}
      >
        <Text style={styles.customizeText}>Customize Today ›</Text>
      </Pressable>

      {!yardOn && tourShowing && tourRect && (
        <TodayTour steps={tourSteps} at={tourAt} rect={tourRect} contentW={scrollSize.w} contentH={scrollSize.h} kennel={kennel} onNext={tourNext} onSkip={tourSkip} />
      )}
      {!yardOn && wnShowing && wnRect && wnTour?.onTabs && (
        <TabsTour steps={wnTour.steps} at={wnAt} rect={wnRect} kennel={kennel} onNext={wnNext} onSkip={() => wnFinish('skip')} />
      )}
      {!yardOn && wnShowing && wnRect && !wnTour?.onTabs && (
        <TodayTour
          badge="New on Today"
          steps={wnSteps}
          at={wnAt}
          rect={wnRect}
          contentW={scrollSize.w}
          contentH={scrollSize.h}
          kennel={kennel}
          onNext={wnNext}
          onSkip={() => wnFinish('skip')}
        />
      )}
    </ScrollView>
    </View>
    {/* Play your turns (0279): back from one game, the next. */}
    <PlayTurnsBar onOpen={(a) => onOpenAction(actionRoute(a))} />
    {openTile === 'yard' && yardFocus && (
      <TileSheet
        title={{ day: 'Your day', board: 'Move board', games: 'Your games', hound: 'Your hound', pair: 'Pair streaks', train: 'Training', heart: 'Breathless minutes', water: 'Water', team: 'Rivalry', stick: 'Fetch Trail', pile: 'Bone Pile', toys: 'Pup Up', paper: 'The Daily Sniff', gift: '2026 in Hound', legends: 'Hound Legends', global: 'Global challenge' }[yardFocus]}
        onClose={closeTile}
      >
        {yardFocus === 'day'
          ? yourDayBlock
          : yardFocus === 'board'
            ? moveBoard ?? <Text style={{ color: colors.text }}>Collect this morning's check-in to see today's board.</Text>
            : yardFocus === 'games'
              ? gamesSection
              : kennelTrail ?? houndStrip}
      </TileSheet>
    )}
    {yardTourOn && (
      <YardTour
        name={kennel?.name ?? 'Your hound'}
        look={houndLookOf(kennel)}
        outfit={kennel ? outfitOf(kennel) : null}
        onAnswer={(a) => {
          setTodayView(a === 'yes' ? 'yard' : 'classic', a).catch(() => {});
        }}
      />
    )}
    {openTile === 'goals' && goalProgress && (
      <TileSheet title="Goals" onClose={closeTile}>
        <GoalsSheet
          snap={snap}
          workouts={workouts}
          onWorkoutsChanged={() => {
            health.getRecentWorkouts(50).then(setWorkouts).catch(() => {});
          }}
          // Log a workout opens Move (0270): an activity, a routine or strength.
          onOpenMove={
            isSupabaseConfigured
              ? () => {
                  setOpenTile(null);
                  onOpenAction(['Move', undefined]);
                }
              : undefined
          }
          progress={goalProgress}
          // The goal streak and its shields are retired (0458): freezes are earned.
          streak={null}
          currencyName={currencyName}
          onBuyShield={null}
          avatar={{
            initials: user?.initials ?? '',
            frameId: myLook?.frameId,
            backgroundId: myLook?.backgroundId,
            iconId: myLook?.iconId,
          }}
          needsSetup={!goalsSet}
          onOpenGoal={() => sheetGoTab('stats')}
          onEdit={() => sheetGoTab('goals')}
          onSetGoals={() => {
            setOpenTile(null);
            setSetupOpen(true);
          }}
          onShare={goalsSet ? () => setSharing({ kind: 'goals', progress: goalProgress, streak: goalStreak }) : null}
        />
        {/* Fasting (0261): the way in before your first fast (the Today
            tile only shows once you've started one). Hidden for under 16. */}
        {isSupabaseConfigured && fasting?.age !== 'under' && (
          <SheetLink
            label={fasting?.startedAny ? 'Fasting' : 'Try intermittent fasting'}
            onPress={() => {
              setOpenTile(null);
              onOpenAction(['Fasting', undefined]);
            }}
          />
        )}
        {/* Breathless minutes (0315): the way in, and back in once it's on. */}
        {isSupabaseConfigured && breathless.prefs !== undefined && (
          <SheetLink
            label={breathless.prefs?.enabled ? 'Breathless minutes' : 'Count breathless minutes'}
            onPress={() => {
              setOpenTile(null);
              onOpenAction(['Breathless', undefined]);
            }}
          />
        )}
      </TileSheet>
    )}
    {openTile === 'customize' && (
      <TileSheet title="Customize Today" onClose={closeTile}>
        <CustomizeTodaySheet onOpenUses={() => sheetGoTab('settings')} />
      </TileSheet>
    )}
    {openTile === 'water' && water.goal && (
      <TileSheet title="Water" onClose={closeTile}>
        <WaterSheet onAdded={waterAdded} onEdit={() => sheetGoTab('goals')} />
      </TileSheet>
    )}
    {openTile === 'needs' && (
      <TileSheet title="Up next" onClose={closeTile}>
        {upCount === 0 && <Text style={styles.caughtUp}>All caught up. Nothing is waiting on you.</Text>}
        {needsMuted && needsMutedUntil && (
          <View style={styles.mutedRow}>
            <Text style={styles.mutedText}>Muted on Today until {untilLabel(needsMutedUntil)}.</Text>
            <Pressable onPress={unmuteNeeds} hitSlop={8} style={styles.mutedBtn} accessibilityRole="button">
              <Text style={styles.mutedBtnText}>Unmute</Text>
            </Pressable>
          </View>
        )}
        {/* Your turns (0279): one row per challenge, live-clock games
            first, each with its button and Quiet this one. */}
        {(turnGroups.length > 0 || quietGroups.length > 0) && (
          <Card style={styles.needsCard} elevated={false}>
            <View style={[styles.needsHeader, { justifyContent: 'space-between' }]}>
              <Text style={styles.needsTitle}>Your turns</Text>
              {turnGroups.length > 1 && (
                <Pressable
                  onPress={() => {
                    setOpenTile(null);
                    playTurns();
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                >
                  <Text style={styles.playAll}>▶ Play your turns ({turnGroups.length})</Text>
                </Pressable>
              )}
            </View>
            {[...turnGroups, ...quietGroups].map((g, i) => {
              const quiet = quietIds.includes(g.challengeId);
              const first = g.actions[0];
              return (
                <View key={g.challengeId} style={[styles.needsRow, i > 0 && styles.needsRowDivider, quiet && { opacity: 0.6 }]}>
                  <Pressable style={styles.needsRowMain} onPress={() => sheetOpenChallenge(g.challengeId)}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.inviteTitle}>
                        {g.challengeName}
                        {g.live && !quiet ? '  ⏱' : ''}
                      </Text>
                      <Text style={styles.inviteSub}>{g.actions.map(actionLine).join(' · ')}</Text>
                    </View>
                  </Pressable>
                  <View style={styles.needsButtons}>
                    {!quiet && (
                      <Button
                        label={ACTION_VERB[first.kind]}
                        variant="primary"
                        small
                        onPress={() => {
                          setOpenTile(null);
                          noteTodayTap('upnext');
                          onOpenAction(actionRoute(first));
                        }}
                      />
                    )}
                    <Button label={quiet ? 'Unquiet' : 'Quiet this one'} small onPress={() => quietOne(g.challengeId, !quiet)} />
                  </View>
                </View>
              );
            })}
            {quietGroups.length > 0 && (
              <Text style={styles.inviteSub}>Quieted challenges stay out of Up next. They’re still on the Challenges tab, and their notifications still come.</Text>
            )}
          </Card>
        )}
        {/* Only Pack Activities waiting on you (invited, your club's, or on
            now). Starting one lives on the Clubs tab, not here. */}
        {packActivities.length > 0 && (
          <PackActivitiesCard
            list={packActivities}
            onOpen={(id) => {
              setOpenTile(null);
              onOpenPackFun(id);
            }}
            emptyNote={null}
          />
        )}
        {needsYou.length > 0 && (
          <Card style={styles.needsCard} elevated={false}>
            {/* No count here: the tile's "N waiting" counts Bone Dig, nudges
                and bounties too, and a second, smaller number read as a
                contradiction. */}
            <View style={styles.needsHeader}>
              <Text style={styles.needsTitle}>Needs you</Text>
            </View>
            {shownNeedsYou.map((item, i) => (
              <View key={item.key} style={[styles.needsRow, i > 0 && styles.needsRowDivider]}>
                {item.type === 'invite' ? (
                  <>
                    <View style={styles.needsRowMain}>
                      <EnvelopeOpenIcon size={16} color={color.accent300} weight="fill" />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.inviteTitle}>
                          {item.invite.inviterName} invited you to &ldquo;{item.invite.challengeName}&rdquo;
                        </Text>
                        <Text style={styles.inviteSub}>
                          {item.invite.challengeKind === 'hunt'
                            ? huntKindName()
                            : CHALLENGE_TYPES.find((t) => t.id === item.invite.challengeKind)?.name ??
                              item.invite.challengeKind}{' '}
                          · {item.invite.durationDays} days
                        </Text>
                      </View>
                    </View>
                    <View style={styles.needsButtons}>
                      <Button
                        label="Join"
                        variant="primary"
                        small
                        disabled={respondingId === item.invite.id}
                        onPress={() => respondToInvite(item.invite, true)}
                      />
                      <Button
                        label="Decline"
                        small
                        disabled={respondingId === item.invite.id}
                        onPress={() => respondToInvite(item.invite, false)}
                      />
                    </View>
                  </>
                ) : item.type === 'fast' ? (
                  <>
                    <View style={styles.needsRowMain}>
                      <HourglassMediumIcon size={16} color={color.accent300} weight="fill" />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.inviteTitle}>{item.fast.club ? `${item.fast.from.name} started a club fast in ${item.fast.club}` : `${item.fast.from.name} asked you to fast together`}</Text>
                        <Text style={styles.inviteSub}>
                          {item.fast.joined} in · join until{' '}
                          {new Date(item.fast.joinUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.needsButtons}>
                      <Button
                        label="See it"
                        variant="primary"
                        small
                        onPress={() => {
                          setOpenTile(null);
                          onOpenAction(['FastingPack', { packId: item.fast.packId }]);
                        }}
                      />
                      <Button
                        label="Not now"
                        small
                        disabled={respondingFastId === item.fast.packId}
                        onPress={() => {
                          setRespondingFastId(item.fast.packId);
                          declineFastPack(item.fast.packId)
                            .then(loadFasting)
                            .catch(() => {})
                            .finally(() => setRespondingFastId(null));
                        }}
                      />
                    </View>
                  </>
                ) : item.type === 'pair' ? (
                  <>
                    <View style={styles.needsRowMain}>
                      <FireIcon size={16} color={color.accent300} weight="fill" />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.inviteTitle}>{item.pair.friend.name} wants a pair streak with you</Text>
                        <Text style={styles.inviteSub}>{goalLine(item.pair)}, every day{item.pair.match ? `. ${matchLine(item.pair)}` : ''}</Text>
                      </View>
                    </View>
                    <View style={styles.needsButtons}>
                      <Button
                        label="Pair up"
                        variant="primary"
                        small
                        onPress={() => {
                          setOpenTile(null);
                          respondPair(item.pair.id, true)
                            .then(() => onOpenAction(['PairStreaks', undefined]))
                            .catch(() => {});
                        }}
                      />
                      <Button label="Not now" small onPress={() => respondPair(item.pair.id, false).catch(() => {})} />
                    </View>
                  </>
                ) : item.type === 'move' ? (
                  <>
                    <View style={styles.needsRowMain}>
                      <UsersThreeIcon size={16} color={color.accent300} weight="fill" />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.inviteTitle}>
                          {item.move.from.name} is doing the {item.move.routineName}. Do it together?
                        </Text>
                        <Text style={styles.inviteSub}>
                          {item.move.joined} in · join until{' '}
                          {new Date(item.move.joinUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.needsButtons}>
                      <Button
                        label="See it"
                        variant="primary"
                        small
                        onPress={() => {
                          setOpenTile(null);
                          onOpenAction(['MoveTogether', { packId: item.move.packId }]);
                        }}
                      />
                      <Button
                        label="Not now"
                        small
                        disabled={respondingFastId === item.move.packId}
                        onPress={() => {
                          setRespondingFastId(item.move.packId);
                          declineMovePack(item.move.packId)
                            .then(loadMoveInvites)
                            .catch(() => {})
                            .finally(() => setRespondingFastId(null));
                        }}
                      />
                    </View>
                  </>
                ) : item.type === 'club' ? (
                  <>
                    <View style={styles.needsRowMain}>
                      <ClubBadge sport={item.club.clubSport} color={item.club.clubColor} size={22} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.inviteTitle}>
                          {item.club.postedBy ?? 'Someone'} posted &ldquo;{item.club.challengeName}&rdquo; in {item.club.clubName}
                        </Text>
                        <Text style={styles.inviteSub}>{clubGameSub(item.club)}</Text>
                      </View>
                    </View>
                    <View style={styles.needsButtons}>
                      <Button
                        label="Join"
                        variant="primary"
                        small
                        disabled={respondingClubId === item.club.challengeId}
                        onPress={() => respondToClubGame(item.club, true)}
                      />
                      <Button
                        label="Not now"
                        small
                        disabled={respondingClubId === item.club.challengeId}
                        onPress={() => respondToClubGame(item.club, false)}
                      />
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.needsRowMain}>
                      <UserPlusIcon size={16} color={color.accent300} weight="fill" />
                      <Text style={[styles.inviteTitle, { flex: 1 }]}>{item.friend.name} wants to be friends</Text>
                    </View>
                    <View style={styles.needsButtons}>
                      <Button
                        label="Accept"
                        variant="primary"
                        small
                        disabled={respondingFriendId === item.friend.friendshipId}
                        onPress={() => respondToFriendRequest(item.friend.friendshipId, true)}
                      />
                      <Button
                        label="Decline"
                        small
                        disabled={respondingFriendId === item.friend.friendshipId}
                        onPress={() => respondToFriendRequest(item.friend.friendshipId, false)}
                      />
                    </View>
                  </>
                )}
              </View>
            ))}
            {needsYou.length > NEEDS_YOU_LIMIT && (
              <Pressable onPress={() => setNeedsYouExpanded((v) => !v)} hitSlop={6} style={styles.needsMore}>
                <Text style={styles.needsMoreText}>{needsYouExpanded ? 'Show less' : `See all ${needsYou.length}`}</Text>
              </Pressable>
            )}
          </Card>
        )}
        {boneDig && goalProgress?.some((p) => p.goal.period === 'day') && (
          <BoneDigCard dig={boneDig} goalsDone={goalDayHit} currencyName={currencyName} onDig={dig} />
        )}
        {visibleNudges.length > 0 && (
          <NudgesCard nudges={visibleNudges} onOpenChallenge={sheetOpenChallenge} onDismiss={dismissNudges} />
        )}
        {bounties && (bounties.length > 0 || onboarding?.hasFriend) && (
          <BountiesCard
            bounties={bounties}
            stepsToday={snap?.stepsToday ?? null}
            movePtsToday={movePts}
            currencyName={currencyName}
            onPost={
              onboarding?.hasFriend && canPostToday() && !bounties.some((b) => b.mine && b.status === 'open')
                ? () => setBountyModal('open')
                : null
            }
            onCancel={takeBackBounty}
          />
        )}
      </TileSheet>
    )}
    {openTile === 'challenges' && (
      <TileSheet title="Your challenges" onClose={closeTile} scrollEnabled={!sheetDragging}>
        {/* Nothing featured though challenges are running (Settings → don't
            feature my newest challenge): they're all in the list below. */}
        {!loadingPrimary && (primary || !challengeCounts || challengeCounts.active === 0) && (
          <View style={styles.heroRow}>
            <View style={styles.heroText}>
              <Text style={text.eyebrow}>{hero?.eyebrow ?? 'GET STARTED'}</Text>
              <Text style={[text.h2, styles.heroTitle]}>{heroHeadline}</Text>
            </View>
            <Button
              label={primary ? 'View challenge' : 'New challenge'}
              variant="primary"
              icon={
                primary ? (
                  <CrosshairIcon size={15} color={color.accent} />
                ) : (
                  <PlusCircleIcon size={15} color={color.accent} />
                )
              }
              onPress={sheetOpenPrimary}
            />
          </View>
        )}

        {/* Pinned by you (0356; Steve, Dec 2026: "I want to be able to also
            UNPIN from today, from this same screen"). */}
        {primary && pinnedId === primary.challenge.id && (
          <View style={styles.pinnedStrip}>
            <PushPinIcon size={16} color={colors.accentActive} weight="fill" />
            <Text style={styles.pinnedStripText} numberOfLines={1}>
              Pinned first on Today
            </Text>
            <Pressable
              onPress={() => unpinFromToday(primary.challenge.id, primary.challenge.name)}
              style={({ pressed }) => [styles.unpinBtn, pressed && { opacity: 0.7 }]}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Unpin ${primary.challenge.name} from Today`}
            >
              <Text style={styles.unpinText}>Unpin</Text>
            </Pressable>
          </View>
        )}
        {/* Your pinned (highlighted) challenge, then the rest. */}
        {/* Last time's featured challenge, by name only, while its
            standings load: steps on Today are never old ones. */}
        {loadingPrimary && !primary && cachedFeatured && (
          <Card style={styles.featuredLoading} elevated={false}>
            <Text style={text.h4} numberOfLines={1}>
              {cachedFeatured.name}
            </Text>
            <LoadingView style={styles.challengesLoading} />
          </Card>
        )}

        {primary && (
          <View style={styles.cardsRow}>
            {primary.challenge.kind === 'hunt' && primary.board.length === 2 ? (
              <LiveHuntCard primary={primary} userId={user?.id ?? null} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'hunt' ? (
              <LiveMultiHuntCard primary={primary} userId={user?.id ?? null} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'bingo' ? (
              <BingoCardPreview
                primary={primary}
                filled={primaryBingoFilled}
                card={primaryBingoCard}
                onOpen={sheetOpenPrimary}
                styles={styles}
              />
            ) : primary.challenge.kind === 'tictacgo' ? (
              <TicTacGoPreview primary={primary} game={primaryTttGame} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'rally' ? (
              <RallyPreview primary={primary} game={primaryRallyGame} userId={user?.id ?? null} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'soccer' ? (
              <SoccerPreview primary={primary} game={primarySoccerGame} userId={user?.id ?? null} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'cricket' ? (
              <CricketPreview primary={primary} game={primaryCricket.game} onStrike={primaryCricket.onStrike} userId={user?.id ?? null} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'hoops' ? (
              <HoopsPreview primary={primary} game={primaryHoops} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'horse' ? (
              <HorsePreview primary={primary} game={primaryHorse} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'golf' ? (
              <GolfPreview primary={primary} game={primaryGolf} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'derby' ? (
              <DerbyPreview primary={primary} derby={primaryDerby} onOpen={sheetOpenPrimary} styles={styles} colors={colors} />
            ) : primary.challenge.kind === 'bout' ? (
              <BoutPreview primary={primary} bout={primaryBout} onOpen={sheetOpenPrimary} styles={styles} colors={colors} />
            ) : primary.challenge.kind === 'titlebout' ? (
              <TitleBoutPreview primary={primary} t={primaryTitleBout} onOpen={sheetOpenPrimary} styles={styles} colors={colors} />
            ) : primary.challenge.kind === 'football' ? (
              <FootballPreview primary={primary} f={primaryFootball} onOpen={sheetOpenPrimary} styles={styles} colors={colors} />
            ) : primary.challenge.kind === 'bowling' ? (
              <LanesPreview name={primary.challenge.name} f={primaryLanes} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'ramproll' ? (
              <RampPreview name={primary.challenge.name} f={primaryRamp} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'puttputt' ? (
              <PuttPreview
                name={primary.challenge.name}
                f={primaryPutt}
                sw={stepsWord(primary.challenge)}
                onOpen={sheetOpenPrimary}
                onPlay={() => {
                  setOpenTile(null);
                  onOpenAction(['PuttPutt', { challengeId: primary.challenge.id }]);
                }}
              />
            ) : primary.challenge.kind === 'breakaway' ? (
              <BreakawayPreview
                name={primary.challenge.name}
                f={primaryBreakaway}
                sw={stepsWord(primary.challenge)}
                onOpen={sheetOpenPrimary}
                onPlay={() => {
                  setOpenTile(null);
                  onOpenAction(['Breakaway', { challengeId: primary.challenge.id }]);
                }}
              />
            ) : primary.challenge.kind === 'nets' ? (
              <NetsPreview
                name={primary.challenge.name}
                f={primaryNets}
                sw={stepsWord(primary.challenge)}
                onOpen={sheetOpenPrimary}
                onPlay={() => {
                  setOpenTile(null);
                  onOpenAction(['Nets', { challengeId: primary.challenge.id }]);
                }}
              />
            ) : primary.challenge.kind === 'threept' ? (
              <ThreePtPreview
                name={primary.challenge.name}
                f={primaryThreePt}
                sw={stepsWord(primary.challenge)}
                onOpen={sheetOpenPrimary}
                onPlay={() => {
                  setOpenTile(null);
                  onOpenAction(['ThreePt', { challengeId: primary.challenge.id }]);
                }}
              />
            ) : primary.challenge.kind === 'dunk' ? (
              <DunkPreview
                name={primary.challenge.name}
                f={primaryDunk}
                sw={stepsWord(primary.challenge)}
                onOpen={sheetOpenPrimary}
                onPlay={() => {
                  setOpenTile(null);
                  onOpenAction(['Dunk', { challengeId: primary.challenge.id }]);
                }}
              />
            ) : primary.challenge.kind === 'pinball' ? (
              <PinballPreview
                name={primary.challenge.name}
                f={primaryPinball}
                onOpen={sheetOpenPrimary}
                onPlay={() => {
                  setOpenTile(null);
                  onOpenAction(['Pinball', { challengeId: primary.challenge.id }]);
                }}
              />
            ) : primary.challenge.kind === 'range' ? (
              <RangePreview
                name={primary.challenge.name}
                f={primaryRange}
                onOpen={sheetOpenPrimary}
                onPlay={() => {
                  setOpenTile(null);
                  onOpenAction(['HoundRange', { challengeId: primary.challenge.id }]);
                }}
              />
            ) : primary.challenge.kind === 'shootout' ? (
              <ShootoutPreview primary={primary} so={primaryShootout} onOpen={sheetOpenPrimary} styles={styles} colors={colors} />
            ) : primary.challenge.kind === 'baseball' ? (
              <BaseballPreview primary={primary} game={primaryBaseball.game} innings={primaryBaseball.innings} userId={user?.id ?? null} onOpen={sheetOpenPrimary} styles={styles} />
            ) : primary.challenge.kind === 'houndopoly' ? (
              <HoundopolyPreview
                primary={primary}
                game={primaryHoundopoly}
                userId={user?.id ?? null}
                stepsToday={snap?.stepsToday ?? null}
                onOpen={sheetOpenPrimary}
                styles={styles}
                colors={colors}
              />
            ) : primary.challenge.kind === 'steps' ? (
              <StepRacePinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'tag' && primary.challenge.tagMode === 'chase' ? (
              <TagPinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'distance' ? (
              <DistancePinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'streak' ? (
              <StreakPinned
                challenge={primary.challenge}
                board={primary.board}
                userId={user?.id ?? null}
                onOpen={sheetOpenPrimary}
                statuses={primaryStreakStatuses}
                stepsToday={snap?.stepsToday ?? null}
              />
            ) : primary.challenge.kind === 'seventyfive' ? (
              <SeventyFivePinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'journey' ? (
              <JourneyPinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'checklist' ? (
              <ChecklistPinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'doors' ? (
              <DoorsPinned
                challenge={primary.challenge}
                board={primary.board}
                userId={user?.id ?? null}
                onOpen={sheetOpenPrimary}
                houndName={kennel?.name ?? 'your hound'}
              />
            ) : primary.challenge.kind === 'chess' ? (
              <ChessPinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'bullseye' ? (
              <BullseyePinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'longshot' ? (
              <LongShotPinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'slots' ? (
              <SlotsPinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'roulette' ? (
              <RoulettePinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : primary.challenge.kind === 'packs' ? (
              <PacksPinned challenge={primary.challenge} board={primary.board} userId={user?.id ?? null} onOpen={sheetOpenPrimary} />
            ) : (
              <LiveLeaderboardCard primary={primary} userId={user?.id ?? null} onOpen={sheetOpenPrimary} styles={styles} colors={colors} />
            )}
          </View>
        )}
        {loadingPrimary && !challengeCounts && (
          <Card style={styles.yoursCard} elevated={false}>
            <LoadingView style={styles.challengesLoading} />
          </Card>
        )}
        {(otherActive.length > 0 ||
          (challengeCounts && challengeCounts.active + challengeCounts.finished + (liveInvites?.length ?? 0) > 0)) && (
          <Card style={styles.yoursCard} elevated={false}>
            <Pressable
              style={({ pressed }) => [styles.yoursHeader, pressed && { opacity: 0.7 }]}
              onPress={() => sheetGoTab('challenges')}
              accessibilityRole="button"
              accessibilityLabel="All challenges"
            >
              <FlagCheckeredIcon size={15} color={color.accent} />
              <Text style={styles.yoursHeaderText}>
                {challengeCounts
                  ? `${challengeCounts.active} active ${challengeCounts.active === 1 ? 'challenge' : 'challenges'} · ${challengeCounts.finished} finished`
                  : 'Your challenges'}
                {(liveInvites?.length ?? 0) > 0 && (
                  <Text style={styles.countsInvited}> · {liveInvites!.length} invited</Text>
                )}
              </Text>
              <Text style={styles.yoursSeeAll}>See all</Text>
              <CaretRightIcon size={13} color={withAlpha(colors.text, 0.4)} />
            </Pressable>
            {(() => {
              // On Today in your order (drag the grip), then the hidden ones (0356).
              const onToday = orderGames(otherActive, gamePrefs, null);
              const hidden = otherActive.filter((c) => gamePrefs.get(c.id)?.hidden);
              const row = (c: (typeof otherActive)[number], grip: React.ReactNode, isHidden: boolean) => {
                const isGlobal = globalIds.has(c.id);
                const KindIcon = isGlobal ? GlobeHemisphereWestIcon : CHALLENGE_KIND_ICON[c.kind] ?? DEFAULT_CHALLENGE_ICON;
                const typeName =
                  c.kind === 'hunt' ? huntKindName() : distanceKindLabel(c, CHALLENGE_TYPES.find((t) => t.id === c.kind)?.name ?? 'Challenge');
                return (
                  <Pressable
                    style={({ pressed }) => [styles.yoursRow, pressed && { opacity: 0.7 }]}
                    onPress={() => sheetOpenChallenge(c.id)}
                    accessibilityRole="button"
                  >
                    {grip}
                    <View style={isHidden ? { opacity: 0.45 } : null}>
                      <KindIcon size={16} color={colors.accentActive} />
                    </View>
                    <Text style={[styles.otherText, isHidden && { opacity: 0.5 }]} numberOfLines={1}>
                      <Text style={styles.otherName}>{c.name}</Text>
                      {' · '}
                      {c.rank ? `${ordinal(c.rank)} of ${c.total}` : typeName} · {timeLeftLabel(c.endsAt)}
                    </Text>
                    {/* Pin this one to Today instead, right here (Steve, Nov 2026). */}
                    {!isHidden && (
                      <Pressable
                        onPress={() => pinFromToday(c.id, c.name)}
                        hitSlop={8}
                        style={styles.pinOther}
                        accessibilityRole="button"
                        accessibilityLabel={`Pin ${c.name} first on Today`}
                      >
                        <PushPinIcon size={16} color={colors.accentActive} />
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => hideFromToday(c.id, c.name, !isHidden)}
                      hitSlop={8}
                      style={styles.pinOther}
                      accessibilityRole="button"
                      accessibilityLabel={isHidden ? `Show ${c.name} on Today` : `Hide ${c.name} from Today`}
                    >
                      {isHidden ? (
                        <EyeSlashIcon size={17} color={withAlpha(colors.text, 0.5)} />
                      ) : (
                        <EyeIcon size={17} color={withAlpha(colors.text, 0.7)} />
                      )}
                    </Pressable>
                    <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />
                  </Pressable>
                );
              };
              return (
                <>
                  {onToday.length > 1 && <Text style={styles.sheetSection}>On Today · drag to reorder</Text>}
                  <ReorderRows
                    items={onToday}
                    onReorder={reorderOnToday}
                    onDragging={setSheetDragging}
                    render={(c, grip) => row(c, onToday.length > 1 ? grip : null, false)}
                  />
                  {hidden.length > 0 && (
                    <>
                      <Text style={styles.sheetSection}>Hidden from Today · {hidden.length}</Text>
                      {hidden.map((c) => (
                        <View key={c.id}>{row(c, null, true)}</View>
                      ))}
                    </>
                  )}
                </>
              );
            })()}
          </Card>
        )}
        <SheetLink label="All challenges" onPress={() => sheetGoTab('challenges')} />
      </TileSheet>
    )}
    {openTile === 'week' && weeklyRecap && (
      <TileSheet title="Your week" onClose={closeTile}>
        {weeklyRecap && (
          <WeeklyRecapCard
            recap={weeklyRecap}
            currencyName={currencyName}
            onDismiss={dismissWeeklyRecap}
            onShare={() => setSharing({ kind: 'week', recap: weeklyRecap })}
          />
        )}
      </TileSheet>
    )}
    {ringHold && (
      // Hold a Your day ring (0357): its shortcuts.
      <RingHoldMenu ring={ringHold} fasting={fasting} recording={recordingNow} onAction={ringAct} onClose={() => setRingHold(null)} />
    )}
    {holdGame && (
      // Hold a game on Today (0356, option D): its menu.
      <GameHoldMenu
        game={holdGame}
        quiet={quietIds.includes(holdGame.id)}
        onPlay={(() => {
          const waiting = turnGroups.find((t) => t.challengeId === holdGame.id);
          return waiting ? () => onOpenAction(actionRoute(waiting.actions[0])) : null;
        })()}
        onPin={() => (holdGame.pinned ? unpinFromToday(holdGame.id, holdGame.name) : pinFromToday(holdGame.id, holdGame.name))}
        onHide={() => hideFromToday(holdGame.id, holdGame.name, true)}
        onQuiet={() => quietOne(holdGame.id, !quietIds.includes(holdGame.id))}
        onOpen={() => onOpenChallenge(holdGame.id)}
        onClose={() => setHoldGame(null)}
      />
    )}
    {bountyModal !== 'closed' && (
      <PostBountyModal
        currencyName={currencyName}
        posting={bountyModal === 'posting'}
        onPost={submitBounty}
        onClose={() => setBountyModal('closed')}
      />
    )}
    {digging && (
      <BoneDigModal
        result={digging.result}
        avatar={{
          initials: user?.initials ?? '',
          frameId: myLook?.frameId,
          backgroundId: myLook?.backgroundId,
          iconId: myLook?.iconId,
        }}
        currencyName={currencyName}
        onClose={() => {
          setDigging(null);
          notifyBonesChanged();
        }}
      />
    )}
    {dailyBonus && (
      <DailyBonusModal
        bonesAwarded={dailyBonus.bonesAwarded}
        streak={dailyBonus.streak}
        nextBonus={dailyBonus.nextBones}
        weeklyBonus={dailyBonus.weeklyBones}
        currencyName={currencyName}
        onClose={() => {
          setDailyBonus(null);
          notifyBonesChanged();
        }}
      />
    )}
    {!dailyBonus && unlocked.length === 0 && newRecords.length > 0 && (
      <NewRecordModal
        records={newRecords}
        onViewAll={() => {
          setNewRecords([]);
          onGoTab('stats');
        }}
        onClose={() => setNewRecords([])}
      />
    )}
    {!dailyBonus && unlocked.length > 0 && (
      <AchievementUnlockedModal
        achievements={unlocked}
        currencyName={currencyName}
        onViewAll={() => {
          setUnlocked([]);
          onOpenAchievements();
        }}
        onClose={() => setUnlocked([])}
        onShare={(a) => {
          setUnlocked([]);
          const earnedAt = new Date().toISOString();
          // With what it took ("Finish 100 challenges."), when the catalog
          // can be read; without, the card still works.
          listAchievements()
            .then((all) => all.find((x) => x.id === a.id)?.description)
            .catch(() => undefined)
            .then((description) => setSharing({ kind: 'badge', id: a.id, name: a.name, description, earnedAt }));
        }}
      />
    )}
    {moonPlay && kennel && !dailyBonus && unlocked.length === 0 && (
      <MoonSequence forms={moonPlay.forms} look={lookFromKennel(kennel)} how={moonPlay.how} onDone={() => setMoonPlay(null)} />
    )}
    {moonCatchup && !moonPlay && !dailyBonus && unlocked.length === 0 && (
      <MoonCatchupModal
        forms={moonCatchup}
        kennel={kennel}
        onWatch={() => {
          setMoonPlay({ forms: moonCatchup, how: 'catchup' });
          setMoonCatchup(null);
        }}
        onLater={() => {
          setMoonCatchup(null);
          moonCatchupSeen().catch(() => {});
        }}
      />
    )}
    {levelUp && !(moonPlay && kennel) && !dailyBonus && unlocked.length === 0 && (
      <LevelUpModal
        fromLevel={levelUp.from}
        toLevel={levelUp.to}
        avatar={{
          initials: user?.initials ?? '',
          frameId: myLook?.frameId,
          backgroundId: myLook?.backgroundId,
          iconId: myLook?.iconId,
        }}
        unlockedNames={levelUp.unlockedNames}
        onClose={() => {
          setLevelUp(null);
          notifyBonesChanged();
        }}
        onStartGame={() => onOpenAction(['Create', {}])}
      />
    )}
    {streakMoment && houndStreak?.enabled && !dailyBonus && !levelUp && (
      <HoundStreakMoment
        s={houndStreak}
        kind={streakMoment}
        houndName={kennel?.name ?? 'Your hound'}
        onClose={() => {
          noteHoundStreak(streakMoment === 'launch' ? 'launch' : 'moment');
          // The launch covers any stop the count-back passed.
          patchHoundStreak(streakMoment === 'launch' ? { launch: null, moment: null } : { moment: null });
          if (streakMoment === 'launch' && houndStreak.moment) noteHoundStreak('moment');
          setStreakMoment(null);
          notifyBonesChanged();
        }}
      />
    )}
    {yearPopup && yearRecap && !dailyBonus && !levelUp && (
      <YearRecapPopup
        year={yearRecap.year}
        yard={yardOn}
        onClose={() => setYearPopup(false)}
        onOpen={() => {
          setYearPopup(false);
          onOpenAction(['YearRecap', { from: 'popup' }]);
        }}
      />
    )}
    {leagueMoment && !dailyBonus && !levelUp && (
      <LeagueMomentModal
        m={leagueMoment}
        onClose={() => setLeagueMoment(null)}
        onSee={() => {
          setLeagueMoment(null);
          onOpenAction(['League', { from: 'today' }]);
        }}
      />
    )}
    {stopMoment && !dailyBonus && unlocked.length === 0 && !levelUp && (
      <StopReachedModal
        course={stopMoment.course}
        stop={stopMoment.stop}
        celebrate
        friendsHere={stopMoment.friendsHere}
        cheerFor={user?.initials}
        onClose={() => setStopMoment(null)}
      />
    )}
    {askUsername && <UsernamePrompt onClose={() => setAskUsername(false)} />}
    {celebrations.card && (
      <CelebrationModal
        kind={celebrations.card.kind}
        title={celebrations.card.title}
        body={celebrations.card.body}
        kennel={kennel}
        onShare={
          celebrations.card.kind === 'allDone' && goalProgress
            ? () => {
                celebrations.closeCard();
                setSharing({ kind: 'goals', progress: goalProgress, streak: goalStreak });
              }
            : undefined
        }
        onClose={celebrations.closeCard}
        confetti={
          celebrations.confetti && (
            <Confetti key={celebrations.confetti.key} big={celebrations.confetti.big} onDone={celebrations.clearConfetti} />
          )
        }
      />
    )}
    {celebrations.confetti && !celebrations.card && (
      <Confetti key={celebrations.confetti.key} big={celebrations.confetti.big} onDone={celebrations.clearConfetti} />
    )}
    {toasts.length > 0 && (
      <Toast key={toasts[0].id} message={toasts[0]} brief={toasts.length > 1} onDone={() => setToasts((cur) => cur.slice(1))} />
    )}
    </View>
    </HolidayProvider>
  );
}

// A real two-way hunt, laid out the same as the sample card: a track with
// both racers' positions and a lead/behind readout. Positions are a
// proportional stand-in for "who's ahead by how much" (clamped so the gap
// stays readable), not a literal distance-to-pixel mapping.
function LiveHuntCard({
  primary,
  userId,
  onOpen,
  styles,
}: {
  primary: PrimaryChallenge;
  userId: string | null;
  onOpen: () => void;
  styles: HomeStyles;
}) {
  const { challenge, board } = primary;
  const me = board.find((r) => r.userId === userId);
  const rival = board.find((r) => r.userId !== userId);
  if (!me || !rival) return null;

  const daysElapsed = challengeDayNumber(challenge);
  // Once either side is 'zombie' the chase is over — the marker gap and
  // lead/behind readout below stop meaning anything the moment that's
  // true, so both collapse to "caught" instead of stale numbers.
  const caught = me.role === 'zombie' || rival.role === 'zombie';
  const { lead, unit, rivalTotal } = huntLeadMetric(me, rival, challenge);
  // Same "readable gap, not a literal scale" idea in either unit — 1 mi
  // moves the marker 2 points, 250 steps moves it 1 point, both clamped
  // to the same readable range.
  const gapPct = caught ? 0 : Math.min(40, Math.max(4, Math.abs(lead) * (unit === 'mi' ? 2 : 1 / 250)));
  const meLeft = lead >= 0 ? 78 : 78 - gapPct;
  const rivalLeft = lead >= 0 ? 78 - gapPct : 78;

  return (
    <Card style={styles.huntCard} elevated={false}>
      <View style={styles.huntHeader}>
        <PawPrintIcon size={15} color={color.accent300} weight="fill" />
        <Text style={styles.huntTitle}>{challenge.name}</Text>
        <Tag label={caught ? 'Caught' : `day ${daysElapsed} / ${challenge.durationDays}`} variant="outline" />
      </View>
      <View style={styles.huntTrack}>
        <View style={styles.huntTrackLine} />
        <View style={[styles.huntMarker, styles.hunterMarker, { left: `${rivalLeft}%` }]}>
          <SneakerMoveIcon size={14} color={color.neutral200} />
        </View>
        <View style={[styles.huntMarker, styles.huntedMarker, { left: `${meLeft}%` }]}>
          <SneakerMoveIcon size={14} color={color.accent100} weight="fill" />
        </View>
      </View>
      <View style={styles.huntStatsRow}>
        {caught ? (
          <>
            <Text style={styles.huntLead}>{me.role === 'zombie' ? 'Caught' : 'Got them!'}</Text>
            <Text style={styles.huntNote}>
              {me.role === 'zombie'
                ? `${rival.name} caught you — the chase is over.`
                : `You caught ${rival.name} — the chase is over.`}
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.huntLead}>
              {formatLead(Math.abs(lead), unit)}
              <Text style={styles.huntLeadSuffix}> {lead >= 0 ? 'lead' : 'behind'}</Text>
            </Text>
            <Text style={styles.huntNote}>
              {rival.name} has logged {formatLead(rivalTotal, unit)} so far.
            </Text>
          </>
        )}
      </View>
      <Button label="See the tally" variant="primary" small onPress={onOpen} />
    </Card>
  );
}

// A hunt with more than one Hunted (bots, multiple friends, or both) —
// LiveHuntCard's own two-person "open road between you" framing doesn't
// generalize to more than one rival on a fixed scale, so this puts
// every Hunted/Zombie participant on one shared 0-100% track instead,
// each positioned by how much of their own gap the Hunter's real
// effective progress (huntEffectiveMetric — the same number
// ChallengeDetailScreen's own "Chase progress" card already computes,
// condensed for Home) has actually closed. 100% always means caught,
// regardless of that person's own total, so pucks stay comparable to
// each other even though they're each being chased toward a different
// number.
function LiveMultiHuntCard({
  primary,
  userId,
  onOpen,
  styles,
}: {
  primary: PrimaryChallenge;
  userId: string | null;
  onOpen: () => void;
  styles: HomeStyles;
}) {
  const { labelsForOrg } = useLabels();
  const { challenge, board } = primary;
  // This challenge's own words, not the viewer's — see LabelsContext's
  // own comment on why those can differ.
  const labels = labelsForOrg(challenge.organizationId);
  const hunter = board.find((r) => r.role === 'hunter');
  if (!hunter) return null;

  const sortBy = boardSortFor(challenge);
  const unit: 'mi' | 'steps' = sortBy === 'distance' ? 'mi' : 'steps';
  const hunterMetric = huntEffectiveMetric(hunter, sortBy);
  const targets = board
    .filter((r) => r.role === 'hunted' || r.role === 'zombie')
    .map((row) => {
      const total = sortBy === 'distance' ? row.totalDistanceMi : row.totalSteps;
      const pct = row.role === 'zombie' ? 100 : total > 0 ? Math.min(100, (hunterMetric / total) * 100) : 0;
      return { row, total, pct, gap: Math.max(0, total - hunterMetric) };
    });
  // The headline and the spotlighted puck both feature whoever's
  // genuinely closest to being caught — a Zombie is never "closest," it
  // already happened, so this only ever looks at who's still Hunted.
  const stillOut = targets.filter((t) => t.row.role === 'hunted').sort((a, b) => b.pct - a.pct);
  const closest = stillOut[0];
  const closestName = closest?.row.userId === userId ? 'you' : closest?.row.name;
  const hunterIsMe = hunter.userId === userId;
  const hunterName = hunterIsMe ? 'You' : hunter.name;
  const caughtCount = targets.length - stillOut.length;

  const daysElapsed = challengeDayNumber(challenge);
  const concluded = targets.length > 0 && stillOut.length === 0;

  // Most people read left to right, and the Hunter is the one *behind*,
  // doing the chasing — so it anchors the left edge (HUNTER_POS), not
  // the finish line on the right. A still-Hunted target's own pct (0 =
  // hasn't been touched, approaching 100 = about to be caught) maps
  // backward from there: the safest sits out near the right edge, and
  // closing the gap pulls their puck leftward, toward the Hunter — but
  // never quite reaching or passing it, since that position would read
  // as "about to be caught," not "already caught." A Zombie isn't on
  // that gradient at all: it jumps to a fixed spot *behind* the Hunter
  // (CAUGHT_POS, left of HUNTER_POS) the instant withHuntCatches flips
  // them, the same way the Hunter has visibly already passed them by in
  // a real chase, rather than sitting just short of the Hunter forever.
  const HUNTER_POS = 8;
  const CAUGHT_POS = 2;
  const trackPosFor = (pct: number) => 90 - (Math.min(100, Math.max(0, pct)) / 100) * 76;

  return (
    <Card style={styles.huntCard} elevated={false}>
      <View style={styles.huntHeader}>
        <PawPrintIcon size={15} color={color.accent300} weight="fill" />
        <Text style={styles.huntTitle}>{challenge.name}</Text>
        <Tag label={concluded ? 'Caught everyone' : `day ${daysElapsed} / ${challenge.durationDays}`} variant="outline" />
      </View>

      {!closest ? (
        <Text style={styles.huntNote}>
          {concluded
            ? `The ${labels.hunter}'s caught everyone — the chase is over.`
            : 'No one to chase yet.'}
        </Text>
      ) : (
        <>
          <View style={styles.huntStatsRow}>
            <Text style={styles.huntLead}>
              <Text style={styles.huntLeadSuffix}>{hunterName} {hunterIsMe ? 'need' : 'needs'} </Text>
              {formatLead(closest.gap, unit)}
              <Text style={styles.huntLeadSuffix}> left to catch {closestName}</Text>
            </Text>
            <Text style={styles.huntNote}>
              {caughtCount > 0
                ? `${caughtCount} of ${targets.length} already caught.`
                : `${targets.length} still out there.`}
            </Text>
          </View>
          <View style={styles.multiTrack}>
            <View style={styles.multiTrackDots}>
              {Array.from({ length: 18 }).map((_, i) => (
                <View key={i} style={styles.multiTrackDot} />
              ))}
            </View>
            {targets.map((t) => {
              const caught = t.row.role === 'zombie';
              return (
                <View
                  key={t.row.userId}
                  style={[
                    styles.multiPuck,
                    caught ? styles.multiPuckCaught : t.row.userId === closest.row.userId && styles.multiPuckSpotlight,
                    { left: `${caught ? CAUGHT_POS : trackPosFor(t.pct)}%` },
                  ]}
                >
                  <Avatar
                    initials={t.row.initials}
                    tint={caught ? color.neutral800 : TINT_N}
                    size={22}
                    fontSize={9}
                    frameId={t.row.frameId}
                    backgroundId={t.row.backgroundId}
                    iconId={t.row.iconId}
                  />
                  {/* A literal strikethrough, not just the dimmed
                      opacity above — "caught" should read at a glance,
                      not just as a slightly-fainter avatar next to
                      everyone else's. */}
                  {caught && <View style={styles.multiPuckStrike} />}
                </View>
              );
            })}
            {/* Amber + paw print, not the same neutral gray a caught
                Zombie's puck already uses — the Hunter needs its own
                unmistakable color so it doesn't read as just another
                (caught) participant. Fixed at the left edge, ahead of
                every Zombie's own fixed CAUGHT_POS — see trackPosFor's
                own comment for why. */}
            <View style={[styles.multiPuck, styles.multiHunterPuck, { left: `${HUNTER_POS}%` }]}>
              <PawPrintIcon size={14} color="#232a54" weight="fill" />
            </View>
          </View>
        </>
      )}
      <Button label="See the tally" variant="primary" small onPress={onOpen} />
    </Card>
  );
}

// Any real challenge that isn't a hunt at all (a step race, streak, or
// distance pool) — a ranked list scaled to whoever's currently leading,
// same shape as the sample race card.
function LiveLeaderboardCard({
  primary,
  userId,
  onOpen,
  styles,
  colors,
}: {
  primary: PrimaryChallenge;
  userId: string | null;
  onOpen: () => void;
  styles: HomeStyles;
  colors: Palette;
}) {
  const { challenge, board } = primary;
  const top = board.slice(0, 4);
  const scoredByDistance = boardSortFor(challenge) === 'distance';
  const metric = (r: BoardEntry) => (scoredByDistance ? r.totalDistanceMi : r.totalSteps);
  const maxMetric = Math.max(1, ...board.map(metric));
  const daysLeft = Math.max(0, Math.ceil((new Date(challenge.endsAt).getTime() - Date.now()) / 86_400_000));

  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        <Text style={styles.raceMeta}>
          {board.length} {board.length === 1 ? 'person' : 'people'} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
        </Text>
      </View>
      {top.map((row, i) => {
        const isMe = row.userId === userId;
        return (
          <View key={row.userId} style={styles.raceRow}>
            <Text style={styles.raceRank}>{i + 1}</Text>
            <Avatar
              initials={row.initials}
              tint={isMe ? TINT_A : TINT_N}
              size={24}
              fontSize={10}
              frameId={row.frameId}
              backgroundId={row.backgroundId}
              iconId={row.iconId}
            />
            <Text style={styles.raceName} numberOfLines={1}>
              {isMe ? 'You' : row.name}
            </Text>
            <View style={styles.raceBarWrap}>
              <ProgressBar
                pct={(metric(row) / maxMetric) * 100}
                fillColor={isMe ? colors.accentActive : '#796cbf'}
                height={3}
              />
            </View>
            <Text style={[styles.raceSteps, isMe && { color: colors.accentActive }]}>
              {scoredByDistance ? fmtDist(row.totalDistanceMi) : row.totalSteps.toLocaleString()}
            </Text>
          </View>
        );
      })}
      {top.length === 0 && <Text style={styles.tileSub}>No one&rsquo;s logged anything yet.</Text>}
      <Button label="Full leaderboard" variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

// A compact version of ChallengeDetailScreen's own "Your bingo card" grid
// — the viewer's own 9 squares, not the whole group's (that ranked
// leaderboard, and everyone else's cards, live on the detail screen; Home
// only ever shows "your own standing" for every other kind too).
function BingoCardPreview({
  primary,
  filled,
  card,
  onOpen,
  styles,
}: {
  primary: PrimaryChallenge;
  filled: Set<BingoCategory>;
  // A hound card (houndBingo.ts): drawn as its own small grid instead.
  card: BingoCardRow | null;
  onOpen: () => void;
  styles: HomeStyles;
}) {
  const { challenge, board } = primary;
  const daysLeft = Math.max(0, Math.ceil((new Date(challenge.endsAt).getTime() - Date.now()) / 86_400_000));
  if (card) {
    const size = Math.round(Math.sqrt(card.squares.length));
    const { done } = lineStatus(card.squares, filled);
    const inLine = new Set(done.flat());
    const count = card.squares.filter((s) => s !== 'free' && filled.has(s)).length;
    return (
      <Card style={styles.raceCard} elevated={false}>
        <View style={styles.raceHeader}>
          <TrophyIcon size={15} color={color.accent} />
          <Text style={styles.raceTitle}>{challenge.name}</Text>
          <Text style={styles.raceMeta}>
            {board.length} {board.length === 1 ? 'person' : 'people'} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
          </Text>
        </View>
        <View style={{ gap: 4 }}>
          {Array.from({ length: size }, (_, r) => (
            <View key={r} style={{ flexDirection: 'row', gap: 4 }}>
              {card.squares.slice(r * size, r * size + size).map((cell, c) => {
                const i = r * size + c;
                const on = cell === 'free' || filled.has(cell);
                return (
                  <View
                    key={i}
                    style={[styles.houndMiniCell, on && styles.houndMiniOn, inLine.has(i) && styles.houndMiniLine]}
                  >
                    <Text style={styles.houndMiniEmoji}>{cell === 'free' ? '★' : SQUARES[cell].emoji}</Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
        <Text style={styles.tileSub}>
          {card.bingoAt ? 'BINGO! ' : ''}
          {count} of {card.squares.filter((s) => s !== 'free').length} squares.
        </Text>
        <Button label="Your card" variant="ghost" small onPress={onOpen} />
      </Card>
    );
  }
  const bingoCategories = categoriesForCardType(challenge.bingoCardType ?? DEFAULT_BINGO_CARD_TYPE);

  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        <Text style={styles.raceMeta}>
          {board.length} {board.length === 1 ? 'person' : 'people'} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
        </Text>
      </View>
      <View style={styles.bingoMiniGrid}>
        {bingoCategories.map((category) => {
          const isFilled = filled.has(category);
          return (
            <View key={category} style={[styles.bingoMiniSquare, isFilled && styles.bingoMiniSquareFilled]}>
              <Text style={[styles.bingoMiniLabel, isFilled && styles.bingoMiniLabelFilled]} numberOfLines={2}>
                {BINGO_CATEGORY_LABEL[category]}
              </Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.tileSub}>
        {filled.size} of {BINGO_SQUARE_COUNT} squares filled.
      </Text>
      <Button label="Full leaderboard" variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

// Home's compact view of a Tic-Tac-Go game — the live board, no goal
// labels under claimed marks; the full game (and claiming) lives on the
// detail screen.
function TicTacGoPreview({
  primary,
  game,
  onOpen,
  styles,
}: {
  primary: PrimaryChallenge;
  game: TicTacGoGame | null;
  onOpen: () => void;
  styles: HomeStyles;
}) {
  const { challenge } = primary;
  const daysLeft = Math.max(0, Math.ceil((new Date(challenge.endsAt).getTime() - Date.now()) / 86_400_000));

  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        <Text style={styles.raceMeta}>
          1v1 · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
        </Text>
      </View>
      {game ? <TicTacGoBoard game={game} compact /> : <Text style={styles.tileSub}>Loading the board…</Text>}
      <Button label="Open game" variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

function RallyPreview({
  primary,
  game,
  userId,
  onOpen,
  styles,
}: {
  primary: PrimaryChallenge;
  game: RallyGame | null;
  userId: string | null;
  onOpen: () => void;
  styles: HomeStyles;
}) {
  const { challenge, board } = primary;
  const daysLeft = Math.max(0, Math.ceil((new Date(challenge.endsAt).getTime() - Date.now()) / 86_400_000));

  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        <Text style={styles.raceMeta}>
          1v1 · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
        </Text>
      </View>
      {game ? (
        <>
          <RallyCourt game={game} people={board} userId={userId} compact />
          <RallyScore game={game} people={board} userId={userId} compact />
        </>
      ) : (
        <Text style={styles.tileSub}>Loading the score…</Text>
      )}
      <Button label="Open match" variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

function SoccerPreview({
  primary,
  game,
  userId,
  onOpen,
  styles,
}: {
  primary: PrimaryChallenge;
  game: SoccerGame | null;
  userId: string | null;
  onOpen: () => void;
  styles: HomeStyles;
}) {
  const { challenge, board } = primary;
  const daysLeft = Math.max(0, Math.ceil((new Date(challenge.endsAt).getTime() - Date.now()) / 86_400_000));

  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        <Text style={styles.raceMeta}>
          {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
        </Text>
      </View>
      {game ? (
        <>
          <SoccerScore game={game} people={board} userId={userId} days={challenge.durationDays} compact />
          <SoccerPitch game={game} people={board} userId={userId} compact />
        </>
      ) : (
        <Text style={styles.tileSub}>Loading the match…</Text>
      )}
      <Button label="Open match" variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

function HoopsPreview({ primary, game, onOpen, styles }: { primary: PrimaryChallenge; game: HoopsGame | null; onOpen: () => void; styles: HomeStyles }) {
  const { challenge } = primary;
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
      </View>
      {game ? (
        <>
          <Text style={styles.raceTitle}>
            {game.teams.home.name} {game.teams.home.score} · {game.teams.away.name} {game.teams.away.score}
          </Text>
          <HoopsCourt game={game} compact />
          <Text style={styles.tileSub}>{game.status === 'final' ? hoopsHeadline(challenge.name, game) : `Every 2,000 or so ${stepsWord(primary.challenge)} today is a shot. Pick a drive, a mid-range or a three.`}</Text>
        </>
      ) : (
        <Text style={styles.tileSub}>Loading the score…</Text>
      )}
      <Button label="Open game" variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

function GolfPreview({ primary, game, onOpen, styles }: { primary: PrimaryChallenge; game: GolfGame | null; onOpen: () => void; styles: HomeStyles }) {
  const { challenge } = primary;
  const me = game?.players.find((p) => p.userId === game.me) ?? null;
  const hole = game && me ? game.course.holes[(me.hole - 1) % Math.max(1, game.course.holes.length)] : null;
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
      </View>
      {game && me && hole && !me.done && game.status !== 'final' && (
        <GolfHole hole={hole} course={game.course.id} ball={me.ball} plan={null} flight={null} houndIcon={me.iconId} height={170} compact />
      )}
      {game && game.players.length > 1 &&
        [...game.players]
          .sort((a, b) => (game.format === 'skins' ? b.skins - a.skins : a.toPar - b.toPar))
          .slice(0, 3)
          .map((p, i) => (
            <View key={p.userId} style={styles.raceRow}>
              <Text style={styles.raceRank}>{i + 1}</Text>
              <Text style={[styles.raceName, { flex: 1 }]} numberOfLines={1}>
                {p.userId === game.me ? 'You' : p.name.split(' ')[0]}
              </Text>
              <Text style={styles.tileSub}>{p.done ? 'F' : `thru ${p.thru}`}</Text>
              <Text style={styles.raceSteps}>{game.format === 'skins' ? `${p.skins} skins` : toParText(p.toPar)}</Text>
            </View>
          ))}
      {game && me && (
        <View style={{ flexDirection: 'row', gap: 3 }}>
          {me.scores.slice(0, 18).map((sc, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
              <Text style={[styles.tileSub, { fontSize: 10.5 }]}>{i + 1}</Text>
              <Text style={[styles.raceName, { fontSize: 12.5 }]}>{sc ?? '–'}</Text>
            </View>
          ))}
        </View>
      )}
      {!game && <Text style={styles.tileSub}>Loading the course…</Text>}
      {game && me && !me.done && game.status === 'live' && game.handsOn && (game.today.canStart || me.strokesOnHole > 0) ? (
        <Button label={me.strokesOnHole > 0 ? `Play on: hole ${me.hole}` : `Play hole ${me.hole}`} variant="primary" block onPress={onOpen} />
      ) : (
        <Button label="Open game" variant="ghost" small onPress={onOpen} />
      )}
    </Card>
  );
}

// The Home Run Derby pinned (0211): the ballpark with the Top 5's longest
// home runs in the stands, then the Top 5 by home runs with each one's
// longest, and you underneath if you're further down.
function DerbyPreview({
  primary,
  derby,
  onOpen,
  styles,
  colors,
}: {
  primary: PrimaryChallenge;
  derby: { board: DerbyBoard | null; live: DerbyLive | null } | null;
  onOpen: () => void;
  styles: HomeStyles;
  colors: Palette;
}) {
  const { challenge } = primary;
  const b = derby?.board ?? null;
  const top = (b?.rows ?? []).slice(0, 5);
  const meRow = b?.rows.find((r) => r.isMe) ?? null;
  const meBelow = b?.me && b.me.pos != null && !top.some((r) => r.isMe) ? b.me : null;
  const ready = derby?.live?.swingsLeft ?? 0;
  const row = (key: string, pos: string, isMe: boolean, name: string, initials: string, iconId: string | null, frameId: string | null, backgroundId: string | null, hrs: number, ft: number) => (
    <View key={key} style={styles.raceRow}>
      <Text style={styles.raceRank}>{pos}</Text>
      <Avatar initials={initials} tint={isMe ? TINT_A : TINT_N} size={24} fontSize={10} frameId={frameId} backgroundId={backgroundId} iconId={iconId} />
      <Text style={[styles.raceName, { flex: 1 }]} numberOfLines={1}>
        {isMe ? 'You' : name}
      </Text>
      <Text style={[styles.raceSteps, isMe && { color: colors.accentActive }]}>
        {hrs} HR{ft > 0 ? ` · ${ft} ft` : ''}
      </Text>
    </View>
  );
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        {b ? (
          <Text style={styles.raceMeta}>
            {b.field.toLocaleString()} playing · day {b.dayNo} of {b.days}
          </Text>
        ) : null}
      </View>
      {b && top.length > 0 ? (
        <>
          <DerbyLongBalls rows={top} />
          {top.map((r) => row(r.userId, derbyPos(r.pos, r.tied), r.isMe, r.name, r.initials, r.iconId, r.frameId, r.backgroundId, r.hrs, r.longestFt))}
          {meBelow && meRow == null
            ? row('me', derbyPos(meBelow.pos, meBelow.tied), true, 'You', '', null, null, null, meBelow.hrs, meBelow.longestFt)
            : null}
          {b.longestWeek ? <Text style={styles.tileSub}>Longest this week: {b.longestWeek.name}, {b.longestWeek.ft} ft</Text> : null}
        </>
      ) : (
        <Text style={styles.tileSub}>{b ? 'No home runs yet. Be the first on the board.' : 'Loading the board…'}</Text>
      )}
      <Button label={ready > 0 ? `Step up to the plate · ${ready} ${ready === 1 ? 'swing' : 'swings'}` : 'Open the Derby'} variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

// The Hound Shootout pinned (0221): the goal with where the top five
// score most, the Top 5 by goals with each one's conversion, and you
// underneath if you're further down.
function ShootoutPreview({
  primary,
  so,
  onOpen,
  styles,
  colors,
}: {
  primary: PrimaryChallenge;
  so: { board: ShootoutBoard | null; live: ShootoutLive | null } | null;
  onOpen: () => void;
  styles: HomeStyles;
  colors: Palette;
}) {
  const { challenge } = primary;
  const b = so?.board ?? null;
  const top = (b?.rows ?? []).filter((r) => r.pos != null).slice(0, 5);
  const meBelow = b?.me && b.me.pos != null && !top.some((r) => r.isMe) ? b.me : null;
  const ready = so?.live && so.live.canKick ? so.live.kicksLeft : 0;
  const dots = ['#f0892a', '#4f7be0', '#3f9a6b', '#c2410c', '#8b6fd6'];
  const spots = top
    .filter((r) => r.favZone != null)
    .map((r, i) => ({ zone: r.favZone as number, initials: r.initials, me: r.isMe, color: r.isMe ? '#9184d9' : dots[i % dots.length] }));
  const shirt = b?.sponsor?.color && /^#[0-9a-fA-F]{6}$/.test(b.sponsor.color) ? b.sponsor.color : '#e0a94f';
  const row = (key: string, pos: string, isMe: boolean, name: string, initials: string, iconId: string | null, frameId: string | null, backgroundId: string | null, points: number, rate: string) => (
    <View key={key} style={styles.raceRow}>
      <Text style={styles.raceRank}>{pos}</Text>
      <Avatar initials={initials} tint={isMe ? TINT_A : TINT_N} size={24} fontSize={10} frameId={frameId} backgroundId={backgroundId} iconId={iconId} />
      <Text style={[styles.raceName, { flex: 1 }]} numberOfLines={1}>
        {isMe ? 'You' : name}
      </Text>
      <Text style={[styles.raceSteps, isMe && { color: colors.accentActive }]}>
        {points} {points === 1 ? 'goal' : 'goals'} · {rate}
      </Text>
    </View>
  );
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        {b ? (
          <Text style={styles.raceMeta}>
            {b.field.toLocaleString()} kicking · day {b.dayNo} of {b.days}
          </Text>
        ) : null}
      </View>
      {b && top.length > 0 ? (
        <>
          {spots.length > 0 && <ShootoutGoal spots={spots} board={b.sponsor?.name ?? 'Hound'} keeperColor={shirt} height={150} />}
          {top.map((r) => row(r.userId, shootoutPos(r.pos, r.tied), r.isMe, r.name, r.initials, r.iconId, r.frameId, r.backgroundId, r.points, conversion(r.goals, r.kicks)))}
          {meBelow ? row('me', shootoutPos(meBelow.pos, meBelow.tied), true, 'You', '', null, null, null, meBelow.points, conversion(meBelow.goals, meBelow.kicks)) : null}
          <Text style={styles.tileSub}>Most goals wins; ties go to the best conversion. Top bins count 2.</Text>
        </>
      ) : (
        <Text style={styles.tileSub}>{b ? 'No goals yet. Be the first on the board.' : 'Loading the board…'}</Text>
      )}
      <Button label={ready > 0 ? `Step up to the spot · ${ready} ${ready === 1 ? 'kick' : 'kicks'}` : 'Open the Shootout'} variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

// Punt, Pass & Kick pinned (0298): the field from behind your hound with
// the ball, your best in each event today, the top of the board in points,
// and one button for what's left to play.
function FootballPreview({ primary, f, onOpen, styles, colors }: { primary: PrimaryChallenge; f: PrimaryFootball | null; onOpen: () => void; styles: HomeStyles; colors: Palette }) {
  const { challenge } = primary;
  const [w, setW] = useState(0);
  const H = 130;
  const fv: FieldView | null = useMemo(() => (w > 0 ? { v: perspective(w, H, { stand: H * 0.18, a: 0.3, b: 0.62 }), from: 24, to: 120 } : null), [w]);
  const st = f?.state ?? null;
  const b = f?.board ?? null;
  const left = st ? playsLeft(st) : 0;
  const top = (b?.rows ?? []).slice(0, 5);
  const meBelow = b?.me && !top.some((r) => r.isMe) ? b.me : null;
  const row = (key: string, pos: string, isMe: boolean, name: string, initials: string, iconId: string | null, frameId: string | null, backgroundId: string | null, total: number, bestRun: number | null) => (
    <View key={key} style={styles.raceRow}>
      <Text style={styles.raceRank}>{pos}</Text>
      <Avatar initials={initials} tint={isMe ? TINT_A : TINT_N} size={24} fontSize={10} frameId={frameId} backgroundId={backgroundId} iconId={iconId} />
      <Text style={[styles.raceName, { flex: 1 }]} numberOfLines={1}>
        {isMe ? 'You' : name}
      </Text>
      <Text style={[styles.raceSteps, isMe && { color: colors.accentActive }]}>
        {total.toLocaleString()} pts{bestRun != null ? ` · run ${bestRun}` : ''}
      </Text>
    </View>
  );
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        {st ? (
          <Text style={styles.raceMeta}>
            {(b?.players ?? st.players).toLocaleString()} playing · day {st.dayNo} of {st.days}
          </Text>
        ) : null}
      </View>
      <View style={{ height: H, borderRadius: 12, overflow: 'hidden', backgroundColor: '#1d2a3a' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {fv && (
          <Svg width={w} height={H}>
            <FieldArt f={fv} />
            <FootballHound f={fv} yard={30} x={0.5} num="3" k={1.1} />
            <Football x={fv.v.w * 0.5 + 18} y={H - 34} size={1.3} />
          </Svg>
        )}
      </View>
      {st && st.joined ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {st.events.map((e) => (
            <View key={e} style={{ flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10, backgroundColor: withAlpha(colors.green, 0.1) }}>
              <Text style={styles.tileSub}>{EVENT_NAMES[e]}</Text>
              <Text style={[styles.raceSteps, { fontSize: 16 }]}>{st.best[e] ?? '—'}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {b && top.length > 0 && top.some((r) => r.total > 0) ? (
        <>
          {top.map((r) => row(r.userId, r.tied ? `T${r.pos}` : String(r.pos), r.isMe, r.name, r.initials, r.iconId, r.frameId, r.backgroundId, r.total, r.bestRun))}
          {meBelow ? row('me', String(meBelow.pos), true, 'You', meBelow.initials, meBelow.iconId, meBelow.frameId, meBelow.backgroundId, meBelow.total, meBelow.bestRun) : null}
          <Text style={styles.tileSub}>Each event's best try counts every day. Most points at the end wins.</Text>
        </>
      ) : (
        <Text style={styles.tileSub}>{b ? 'No points yet. Take your tries to get on the board.' : 'Loading the board…'}</Text>
      )}
      <Button label={left > 0 ? `Play today's tries · ${left} left` : 'Open Punt, Pass & Kick'} variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

// A Hound Bout pinned (0225): the two hounds in the ring, the scorecard so
// far, and one button for what you can do now.
function BoutPreview({ primary, bout, onOpen, styles, colors }: { primary: PrimaryChallenge; bout: BoutLive | null; onOpen: () => void; styles: HomeStyles; colors: Palette }) {
  const { challenge } = primary;
  const [w, setW] = useState(0);
  const H = 140;
  const rv = useMemo(() => (w > 0 ? ringView(w, H) : null), [w]);
  const opp = bout?.opponent?.name.split(' ')[0] ?? 'Opponent';
  const t = (bout?.card ?? []).reduce((x, r) => ({ m: x.m + r.mine, o: x.o + r.theirs }), { m: 0, o: 0 });
  const label = !bout
    ? 'Open the fight'
    : bout.combos > 0 && bout.canAct
      ? `Face ${bout.combos} incoming`
      : bout.canAct && bout.day.left > 0
        ? `Throw an exchange · ${bout.day.left} left`
        : 'Open the fight';
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        {bout ? (
          <Text style={styles.raceMeta}>
            {bout.status === 'final' ? 'final' : `round ${Math.max(1, Math.min(bout.rounds, bout.round))} of ${bout.rounds}`}
          </Text>
        ) : null}
      </View>
      <View style={{ height: H, borderRadius: 12, overflow: 'hidden', backgroundColor: '#1d2133' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {rv && (
          <>
            <RingArt rv={rv} apron="Hound Bout" compact />
            <Boxer at={rv.opp} height={rv.v.h * 0.46 * rv.opp.s} facing="front" trunks="#e05b5b" gloves="#c2410c" act={{ pose: 'idle', k: 0 }} />
            <Boxer at={{ x: rv.me.x, y: rv.v.h + rv.v.h * 0.05 }} height={rv.v.h * 0.5} facing="back" trunks="#4f7be0" gloves="#4f7be0" coat="#c08a52" act={{ pose: 'idle', k: 0 }} />
          </>
        )}
      </View>
      {bout && bout.card.length > 0 ? (
        <View style={styles.raceRow}>
          <Text style={[styles.raceName, { flex: 1 }]}>
            You {t.m} – {t.o} {opp}
          </Text>
          <Text style={[styles.raceSteps, { color: colors.accentActive }]}>{bout.card.map((r) => `${r.mine}-${r.theirs}`).join(' · ')}</Text>
        </View>
      ) : (
        <Text style={styles.tileSub}>{bout?.opponent ? `You vs ${bout.opponent.name}. Every 1,500 ${stepsWord(primary.challenge)} is an exchange or a defense.` : 'Waiting for your opponent.'}</Text>
      )}
      <Button label={label} variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

// The Title Bout pinned (0227): the ring with today's opponent (or the
// title fight), the top of the ladder, and one button for what you can do.
function TitleBoutPreview({ primary, t, onOpen, styles, colors }: { primary: PrimaryChallenge; t: { live: BoutLive; tb: TitleBout } | null; onOpen: () => void; styles: HomeStyles; colors: Palette }) {
  const { challenge } = primary;
  const [w, setW] = useState(0);
  const H = 140;
  const rv = useMemo(() => (w > 0 ? ringView(w, H) : null), [w]);
  const live = t?.live ?? null;
  const tb = t?.tb ?? null;
  const ti = tb?.title ?? null;
  const label = !live
    ? 'Open the Title Bout'
    : live.combos > 0 && live.canAct
      ? `Face ${live.combos} incoming`
      : live.canAct && live.day.left > 0
        ? `${tb?.fight?.title ? 'Fight for the belt' : 'Throw an exchange'} · ${live.day.left} left`
        : tb?.picks?.open && !tb.picks.mine && !ti?.mine
          ? 'Pick your champion'
          : 'Open the Title Bout';
  const top = (tb?.ladder ?? []).slice(0, 3);
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TitleBeltBadge size={14} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        {tb ? <Text style={styles.raceMeta}>{tb.phase === 'final' ? 'final' : ti ? 'title fight' : tb.dayNo >= 1 ? `day ${tb.dayNo} of 7` : 'soon'}</Text> : null}
      </View>
      <View style={{ height: H, borderRadius: 12, overflow: 'hidden', backgroundColor: '#1d2133' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {rv && (
          <>
            <RingArt rv={rv} apron={tb?.sponsor?.name ?? 'Title Bout'} compact />
            <Boxer at={rv.opp} height={rv.v.h * 0.46 * rv.opp.s} facing="front" trunks="#e05b5b" gloves="#c2410c" act={{ pose: 'idle', k: 0 }} />
            <Boxer at={{ x: rv.me.x, y: rv.v.h + rv.v.h * 0.05 }} height={rv.v.h * 0.5} facing="back" trunks="#4f7be0" gloves="#4f7be0" coat="#c08a52" act={{ pose: 'idle', k: 0 }} />
          </>
        )}
      </View>
      {top.map((r) => (
        <View key={r.userId} style={styles.raceRow}>
          <Text style={[styles.raceName, { flex: 1 }, r.isMe && { color: colors.accentActive }]} numberOfLines={1}>
            {r.pos}. {r.isMe ? 'You' : r.name}
          </Text>
          <Text style={styles.raceSteps}>{r.pts} pts</Text>
        </View>
      ))}
      {tb?.me && tb.me.pos > 3 && (
        <View style={styles.raceRow}>
          <Text style={[styles.raceName, { flex: 1, color: colors.accentActive }]}>{tb.me.pos}. You</Text>
          <Text style={styles.raceSteps}>{tb.me.pts} pts</Text>
        </View>
      )}
      <Button label={label} variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

function HorsePreview({ primary, game, onOpen, styles }: { primary: PrimaryChallenge; game: HorseGame | null; onOpen: () => void; styles: HomeStyles }) {
  const { challenge } = primary;
  const live = game?.handsOn ? game.live : null;
  const them = game?.players.find((p) => p.userId !== game.me)?.name.split(' ')[0] ?? 'them';
  const left = live?.turn?.endsAt ? Math.max(0, Math.round((Date.parse(live.turn.endsAt) - Date.now()) / 3_600_000)) : null;
  const myTurn = !!live?.turn?.mine && live.canShoot && game?.status !== 'final';
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        {left != null && game?.status !== 'final' ? (
          <Text style={styles.raceMeta}>
            {left} h left in {live?.turn?.mine ? 'your' : 'their'} turn
          </Text>
        ) : null}
      </View>
      {game ? (
        <>
          <HorseBoard game={game} />
          <HoopsCourt game={horseCourt(game)} compact />
          <Text style={styles.tileSub}>
            {game.status === 'final'
              ? horseHeadline(challenge.name, game, stepsWord(challenge))
              : live
                ? live.last
                  ? `Last: ${live.last.by === game.me ? 'you' : them}, ${live.last.description}${live.last.made ? ', made' : ', missed'}. ${live.tries} ${live.tries === 1 ? 'try' : 'tries'} ready.`
                  : `${live.tries} ${live.tries === 1 ? 'try' : 'tries'} ready (1 per 2,000 ${stepsWord(primary.challenge)}).`
                : horseHeadline(challenge.name, game, stepsWord(challenge))}
          </Text>
        </>
      ) : (
        <Text style={styles.tileSub}>Loading the court…</Text>
      )}
      <Button
        label={myTurn ? (live?.turn?.kind === 'match' ? 'Take your turn: match it' : 'Take your turn: set a shot') : 'Open game'}
        variant={myTurn ? 'primary' : 'ghost'}
        small={!myTurn}
        block={myTurn}
        onPress={onOpen}
      />
    </Card>
  );
}

function BaseballPreview({
  primary,
  game,
  innings,
  userId,
  onOpen,
  styles,
}: {
  primary: PrimaryChallenge;
  game: BaseballGame | null;
  innings: BaseballInning[];
  userId: string | null;
  onOpen: () => void;
  styles: HomeStyles;
}) {
  const { challenge, board } = primary;
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
      </View>
      {game ? (
        <>
          <BaseballLineScore game={game} innings={innings} people={board} userId={userId} />
          <BaseballField game={game} people={board} userId={userId} moment={{ battingTeam: awayTeam(game), onFirst: null, onSecond: null, onThird: null }} compact />
          <Text style={styles.tileSub}>
            {game.status === 'final' ? baseballHeadline(challenge.name, game, userId) : `Aim your swing today: your ${stepsWord(primary.challenge)} tonight bat, pitch and field.`}
          </Text>
        </>
      ) : (
        <Text style={styles.tileSub}>Loading the line score…</Text>
      )}
      <Button label="Open game" variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

function CricketPreview({
  primary,
  game,
  onStrike,
  userId,
  onOpen,
  styles,
}: {
  primary: PrimaryChallenge;
  game: CricketGame | null;
  onStrike: CricketOnStrike | null;
  userId: string | null;
  onOpen: () => void;
  styles: HomeStyles;
}) {
  const { challenge, board } = primary;
  const daysLeft = Math.max(0, Math.ceil((new Date(challenge.endsAt).getTime() - Date.now()) / 86_400_000));
  const nameOf = (id: string | undefined) => (id === userId ? 'You' : (board.find((r) => r.userId === id)?.name ?? 'Someone'));
  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        <Text style={styles.raceMeta}>
          {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
        </Text>
      </View>
      {game ? (
        <>
          <CricketScore game={game} people={board} userId={userId} compact />
          <CricketGround game={game} onStrike={onStrike} people={board} userId={userId} compact />
          {onStrike && (
            <Text style={styles.tileSub}>
              Today, over {onStrike.overNo}: {nameOf(onStrike.batterId)} bat{onStrike.batterId === userId ? '' : 's'} against {nameOf(onStrike.bowlerId)}.
              {game.innings === 2 && game.target != null
                ? ` Chasing ${game.target}.`
                : ` ${otherSide(game.battingFirst) === cricketTeamOf(game, userId) ? 'You chase next.' : 'You bowl next.'}`}
            </Text>
          )}
        </>
      ) : (
        <Text style={styles.tileSub}>Loading the scoreboard…</Text>
      )}
      <Button label="Open match" variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

// A pinned Hound'opoly: the standings by net worth (cash plus the price
// of every square owned), with the viewer's own row marked, and their
// next roll — the dice today's steps have earned so far and when it
// rolls. The full board stays on the challenge screen.
function HoundopolyPreview({
  primary,
  game,
  userId,
  stepsToday,
  onOpen,
  styles,
  colors,
}: {
  primary: PrimaryChallenge;
  game: HoundopolyGame | null;
  userId: string | null;
  stepsToday: number | null;
  onOpen: () => void;
  styles: HomeStyles;
  colors: Palette;
}) {
  const { challenge, board } = primary;
  const daysLeft = Math.max(0, Math.ceil((new Date(challenge.endsAt).getTime() - Date.now()) / 86_400_000));
  const nameOf = (id: string) => (id === userId ? 'You' : (board.find((r) => r.userId === id)?.name ?? 'Player'));
  const ranked = game
    ? game.players
        .map((p) => ({ p, worth: houndopolyNetWorth(p, game.deeds), deeds: game.deeds.filter((d) => d.ownerId === p.userId).length }))
        .sort((a, b) => b.worth - a.worth)
    : [];
  const myAt = ranked.findIndex((r) => r.p.userId === userId);
  // The top four, plus the viewer's own row if they sit lower.
  const shown = ranked.slice(0, 4);
  if (myAt >= 4) shown.push(ranked[myAt]);
  const counted = game ? game.myTurnsToday.filter((t) => t.slot === 'noon').reduce((s, t) => s + t.steps, 0) : 0;
  const turnSteps = stepsToday !== null ? Math.max(0, stepsToday - counted) : null;
  const dice = game && turnSteps !== null ? diceFor(turnSteps, game.settings) : null;
  const upcoming = game ? houndopolyNextTurn(game.settings, game.myTurnsToday) : null;
  const rollsAt = upcoming ? upcoming.at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
  const me = game?.players.find((p) => p.userId === userId);

  return (
    <Card style={styles.raceCard} elevated={false}>
      <View style={styles.raceHeader}>
        <TrophyIcon size={15} color={color.accent} />
        <Text style={styles.raceTitle}>{challenge.name}</Text>
        <Text style={styles.raceMeta}>
          {ranked.length} {ranked.length === 1 ? 'player' : 'players'} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
        </Text>
      </View>
      {!game ? (
        <Text style={styles.tileSub}>Loading the board…</Text>
      ) : (
        <>
          <Text style={styles.tileSub}>Standings by net worth · cash and squares</Text>
          {shown.map((r) => {
            const place = ranked.indexOf(r) + 1;
            const mine = r.p.userId === userId;
            return (
              <View key={r.p.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 }}>
                <Text style={[styles.tileSub, { width: 16 }]}>{place}</Text>
                <Text style={[styles.raceTitle, mine && { color: colors.accentActive }]} numberOfLines={1}>
                  {nameOf(r.p.userId)}
                  {r.p.bankrupt ? ' · bankrupt' : ''}
                </Text>
                <Text style={styles.tileSub}>
                  {r.p.cash.toLocaleString()} cash · {r.deeds} {r.deeds === 1 ? 'sq' : 'sqs'}
                </Text>
                <Text style={[styles.raceTitle, { flex: 0, color: mine ? colors.accentActive : colors.text }]}>{r.worth.toLocaleString()}</Text>
              </View>
            );
          })}
          {me && upcoming && (
            <Text style={styles.tileSub}>
              {dice === null
                ? `Next roll ${upcoming.slot === 'noon' ? 'at midday' : 'overnight'}, about ${rollsAt}.`
                : dice === 0
                  ? `${(turnSteps ?? 0).toLocaleString()} steps this turn: not enough to roll yet. Rolls ${upcoming.slot === 'noon' ? 'at' : 'overnight, about'} ${rollsAt}.`
                  : `${(turnSteps ?? 0).toLocaleString()} steps this turn = ${dice} ${dice === 1 ? 'die' : 'dice'}, rolling ${upcoming.slot === 'noon' ? 'at' : 'overnight, about'} ${rollsAt}: ${squareAt(me.position + dice).name} through ${squareAt(me.position + dice * 6).name}.`}
            </Text>
          )}
        </>
      )}
      <Button label="Open board" variant="ghost" small onPress={onOpen} />
    </Card>
  );
}

// The hunt card's own background used to be a fixed, hand-tuned dark navy
// regardless of theme, so it'd keep reading as a branded highlight
// instead of turning white like every other card in Light mode — but a
// permanently-dark card sitting in an otherwise-light screen just read as
// broken, not "branded." An accent wash over this theme's own `colors.bg`
// keeps the same "this card is special" pop in both themes (a muted
// purple-navy tint in Dark mode, a pale lavender in Light mode) without
// abandoning the theme, and its own text/divider styles below
// (huntTitle through multiTrackDot) go back to the theme-following
// `colors` param to match — the old Hunt demo's progressCard and
// ChallengesScreen's inviteCard get the same treatment, for the same
// reason.
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 20, paddingBottom: 48 },
    caughtUp: { fontSize: 14, color: withAlpha(colors.text, 0.65), textAlign: 'center', paddingVertical: 8 },
    mutedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, padding: 12, backgroundColor: withAlpha(colors.text, 0.06) },
    mutedText: { flex: 1, fontSize: 13.5, color: colors.text },
    mutedBtn: { minHeight: 36, borderRadius: 10, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent400 },
    mutedBtnText: { fontFamily: font.headingSemibold, fontSize: 14, color: '#1b1d29' },
    challengesLoading: { paddingVertical: 18 },
    featuredLoading: { gap: 4 },
  customizeLink: { alignSelf: 'center', paddingVertical: 10 },
    customizeText: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.accentActive },
    announcementBar: {
      flexDirection: 'row',
      // flex-start, not center — now that the message can wrap to as
      // many lines as it needs (see announcementText), a growing block
      // would otherwise carry the dismiss "x" down to its vertical
      // middle instead of keeping it pinned to the top corner.
      alignItems: 'flex-start',
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 10,
      backgroundColor: withAlpha(colors.accent, 0.16),
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: withAlpha(colors.accent, 0.4),
    },
    announcementText: { flex: 1, fontSize: 13, color: colors.text },
    heroRow: { gap: 14 },
    heroText: { gap: 6 },
    heroTitle: { fontSize: 28 },
    yoursCard: { gap: 0, paddingVertical: 4 },
    yoursHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
    yoursHeaderText: { flex: 1, fontFamily: font.heading, fontSize: 14, color: colors.text },
    yoursSeeAll: { fontSize: 13, color: colors.accentActive, fontFamily: font.heading },
    yoursRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 11,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.divider,
    },
    countsInvited: { color: colors.accentActive },
    // Same shape as ChallengesScreen's own inviteCard/inviteTitle/inviteSub.
    // Same accent-wash look the separate invite cards had, now one card.
    otherText: { flex: 1, fontSize: 13.5, color: withAlpha(colors.text, 0.7) },
    pinOther: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    pinnedStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: withAlpha(colors.accent, 0.12) },
    pinnedStripText: { flex: 1, fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.accentActive },
    unpinBtn: { paddingHorizontal: 12, minHeight: 32, borderRadius: 9, borderWidth: 1.5, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    unpinText: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.accentActive },
    sheetSection: { fontSize: 11.5, letterSpacing: 0.7, textTransform: 'uppercase', fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55), marginTop: 10, marginBottom: 2 },
    otherName: { fontFamily: font.heading, color: colors.text },
    needsCard: {
      gap: 0,
      paddingVertical: 6,
      backgroundColor: withAlpha(colors.accent, 0.12),
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.4),
    },
    needsHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, paddingBottom: 4 },
    needsTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    playAll: { fontFamily: font.headingSemibold, fontSize: 13.5, color: '#f08a24' },
    needsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
    needsRowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.accent, 0.35) },
    needsRowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
    needsButtons: { flexDirection: 'row', gap: 6 },
    needsMore: { alignSelf: 'flex-start', paddingTop: 4, paddingBottom: 8 },
    needsMoreText: { fontFamily: font.heading, fontSize: 13, color: colors.accentActive },
    inviteTitle: { fontFamily: font.heading, fontSize: 14, color: colors.text },
    inviteSub: { fontSize: 12.5, color: withAlpha(colors.text, 0.7) },
    tileSub: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    cardsRow: { gap: 12 },
    // Fixed, hand-tuned dark background regardless of theme — the same
    // "always-dark spotlight card" reasoning as the old Hunt demo's progressCard
    // (see that file's own comment). Everything drawn on top of it below
    // (huntTitle through multiTrackDot) uses the fixed dark `color` import
    // rather than this theme-following `colors` param, for the same
    // reason: in Light mode, `colors.text`/`colors.divider` flip to their
    // near-black light-mode values, which would read as invisible against
    // this card's permanently-dark navy.
    huntCard: {
      backgroundColor: withAlpha(colors.accent, 0.14),
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.4),
      gap: 12,
      padding: 16,
    },
    huntHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    huntTitle: { fontFamily: font.heading, fontSize: 16, color: colors.text, flex: 1 },
    huntTrack: { height: 44, borderRadius: 8, justifyContent: 'center' },
    huntTrackLine: { height: 1, backgroundColor: colors.divider },
    huntMarker: {
      position: 'absolute',
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      top: 7,
    },
    hunterMarker: { backgroundColor: colors.neutral800 },
    huntedMarker: { backgroundColor: colors.accent800, borderWidth: 1, borderColor: colors.accent },
    huntStatsRow: { gap: 4 },
    huntLead: { fontFamily: font.heading, fontSize: 24, color: colors.text },
    huntLeadSuffix: { fontSize: 13, color: withAlpha(colors.text, 0.65), fontFamily: font.body },
    huntNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    multiTrack: { height: 36, justifyContent: 'center' },
    multiTrackDots: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    multiTrackDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: colors.divider },
    multiPuck: { position: 'absolute', top: 3 },
    multiPuckSpotlight: { borderRadius: 15, borderWidth: 1.5, borderColor: colors.accent, padding: 1.5 },
    multiPuckCaught: { opacity: 0.6 },
    multiPuckStrike: {
      position: 'absolute',
      top: 10,
      left: 0,
      width: 22,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.amber,
    },
    multiHunterPuck: {
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.amber,
      alignItems: 'center',
      justifyContent: 'center',
    },
    raceCard: { padding: 16, gap: 10 },
    raceHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    raceTitle: { fontFamily: font.heading, fontSize: 16, color: colors.text, flex: 1 },
    raceMeta: { fontSize: 12, color: withAlpha(colors.text, 0.55) },
    bingoMiniGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    bingoMiniSquare: {
      width: '31%',
      aspectRatio: 1,
      borderRadius: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: withAlpha(colors.text, 0.15),
      alignItems: 'center',
      justifyContent: 'center',
      padding: 4,
    },
    bingoMiniSquareFilled: { backgroundColor: withAlpha(colors.green, 0.15), borderColor: colors.green },
    bingoMiniLabel: { fontSize: 9.5, color: withAlpha(colors.text, 0.7), textAlign: 'center' },
    bingoMiniLabelFilled: { color: colors.text, fontFamily: font.heading },
    houndMiniCell: {
      flex: 1,
      aspectRatio: 1,
      borderRadius: 7,
      backgroundColor: withAlpha(colors.text, 0.06),
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      borderColor: 'transparent',
    },
    houndMiniOn: { backgroundColor: withAlpha(colors.accent, 0.35) },
    houndMiniLine: { backgroundColor: withAlpha(colors.gold, 0.35), borderColor: colors.gold },
    houndMiniEmoji: { fontSize: 13 },
    raceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
    raceRank: { minWidth: 14, fontSize: 12, color: withAlpha(colors.text, 0.55) },
    raceName: { fontSize: 13.5, color: colors.text, width: 62 },
    raceBarWrap: { flex: 1, minWidth: 0 },
    raceSteps: { fontSize: 12.5, color: colors.text, width: 56, textAlign: 'right' },
  });
}

type HomeStyles = ReturnType<typeof makeStyles>;

// A round-cornered square with a Phosphor icon, the size of a game's (Needs you's rows).
function NeedsIcon({ Icon }: { Icon: React.ComponentType<any> }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) }}>
      <Icon size={20} color={colors.text} weight="fill" />
    </View>
  );
}
