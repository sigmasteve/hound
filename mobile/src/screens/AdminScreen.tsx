import { isStagingApp } from '../lib/appVersion';
import { BackRow } from '../components/HomeButton';
import { canCountMove } from '../challenges/scoring';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { globalInviteLink } from '../challenges/codeLinks';
import { Text } from '../components/Text';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import {
  ArrowCounterClockwiseIcon,
  XIcon,
  ArrowLeftIcon,
  CaretDownIcon,
  CaretRightIcon,
  FlagCheckeredIcon,
  GlobeHemisphereWestIcon,
  HandshakeIcon,
  ChartBarIcon,
  MagnifyingGlassIcon,
  MegaphoneIcon,
  PlusIcon,
  TrashIcon,
  UserPlusIcon,
} from 'phosphor-react-native';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { RadioPill, ToggleRow } from '../components/Selectable';
import { TextField } from '../components/TextField';
import { useTheme } from '../theme/ThemeContext';
import { font, TINT_A, withAlpha, type Palette } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import { useLabels } from '../labels/LabelsContext';
import { getHuntLabels, setHuntLabels } from '../labels/supabaseLabels';
import { DEFAULT_HUNT_LABELS, type HuntLabels } from '../labels/types';
import { StepStoryAdminCard } from '../components/StepStoryAdminCard';
import { CricketAdminCard } from '../components/CricketAdminCard';
import { RouletteAdminCard } from '../components/RouletteAdminCard';
import { SlotsAdminCard } from '../components/SlotsAdminCard';
import { LongShotAdminCard } from '../components/LongShotAdminCard';
import { BullseyeAdminCard } from '../components/BullseyeAdminCard';
import { bullseyeSummary, getBullseyeOverview } from '../challenges/bullseyeApi';
import { getLongShotOverview, longshotSummary } from '../challenges/longshotApi';
import { getSlotsOverview, slotsSummary } from '../challenges/slotsApi';
import { ChessAdminCard } from '../components/ChessAdminCard';
import { NeedsYouAdminCard } from '../components/NeedsYouAdminCard';
import { getNeedsYouOverview, needsYouSummary } from '../home/needsYouMute';
import { chessSummary, getChessOverview } from '../challenges/chessApi';
import { getRouletteOverview, rouletteSummary } from '../challenges/rouletteApi';
import { cricketSummary, getCricketOverview } from '../challenges/cricketApi';
import { getStepStoryOverview, stepStorySummary } from '../challenges/stepStoryApi';
import {
  getTotalUserCount,
  getUserActivityCounts,
  searchUsers,
  USER_PAGE,
  type ActiveFilter,
  type AdminUserSummary,
  type UserActivityCounts,
} from '../admin/adminApi';
import { UserActivityTiles } from '../admin/UserActivityTiles';
import { getAppBanner, setAppBanner, type AppBanner } from '../banner/supabaseBanner';
import { CHALLENGE_TYPES, type ChallengeKind } from '../data/sampleData';
import { huntKindName } from '../challenges/present';
import { AppVersionsCard } from '../components/AppVersionsCard';
import { DeveloperToolsCard } from '../components/DeveloperToolsCard';
import { GoalsAdminCard } from '../components/GoalsAdminCard';
import { WaterAdminCard } from '../components/WaterAdminCard';
import { BreathlessAdminCard } from '../components/BreathlessAdminCard';
import { RecordRepsAdminCard } from '../components/RecordRepsAdminCard';
import { WorkoutShareAdminCard, workoutShareSummary } from '../components/WorkoutShareAdminCard';
import { MoveShareAdminCard, moveShareSummary } from '../components/MoveShareAdminCard';
import { WorkoutLabelsAdminCard, workoutLabelsSummary } from '../components/WorkoutLabelsAdminCard';
import { getWorkoutShareOverview } from '../workoutShare/workoutShareApi';
import { StretchAdminCard, stretchAdminLine } from '../components/StretchAdminCard';
import { BreatheAdminCard } from '../components/BreatheAdminCard';
import { BeStillAdminCard } from '../components/BeStillAdminCard';
import { stillAdminLine } from '../still/stillApi';
import { breathAdminLine } from '../breathe/breatheApi';
import { RaceAdminCard, raceSummary } from '../components/RaceAdminCard';
import { RaceCheckAdminCard, raceCheckSummary } from '../components/RaceCheckAdminCard';
import { RivalriesAdminCard, rivalriesSummary } from '../components/RivalriesAdminCard';
import { SocialAdminCard, socialSummary } from '../components/SocialAdminCard';
import { ExtendedAdminCard } from '../components/ExtendedAdminCard';
import { extendedSummary } from '../challenges/extendedApi';
import { getRecordRepsOverview, recordRepsSummary } from '../record/recordApi';
import { HAS_3D } from '../health/nativeBuild';
import { breathlessSummary, getBreathlessOverview } from '../breathless/breathlessApi';
import { FastingAdminCard, FastingBonesCard, fastingSummary } from '../components/FastingAdminCard';
import { FastingStreakAdminCard, fastingStreakSummary } from '../components/FastingStreakAdminCard';
import { FastingGamesAdminCard, fastingGamesSummary } from '../components/FastingGamesAdminCard';
import { MoveAdminCard, MoveRatesCard, moveSummary } from '../components/MoveAdminCard';
import { OfflineAdminCard, offlineSummary } from '../components/OfflineAdminCard';
import { UsesAdminCard, usesSummary } from '../components/UsesAdminCard';
import { TodayAdminCard, todaySummary } from '../components/TodayAdminCard';
import { TestAccountsAdminCard } from '../components/TestAccountsAdminCard';
import { FirstFriendAdminCard, firstFriendSummary } from '../components/FirstFriendAdminCard';
import { AdminsAdminCard, adminsSummary } from '../components/AdminsAdminCard';
import { ReturnRatesAdminCard, returnRatesSummary } from '../components/ReturnRatesAdminCard';
import { testAccountsSummary } from '../admin/testAccounts';
import { TimeInAppAdminCard } from '../components/TimeInAppAdminCard';
import { timeInAppSummary } from '../usage/timeInAppApi';
import { UpNextAdminCard, upNextSummary } from '../components/UpNextAdminCard';
import { TryThisAdminCard, tryThisSummary } from '../components/TryThisAdminCard';
import { StarterAdminCard, starterSummary } from '../components/StarterAdminCard';
import { HoundClubsAdminCard, houndClubsSummary } from '../components/HoundClubsAdminCard';
import { MoonAdminCard, moonSummary } from '../components/MoonAdminCard';
import { getMoonOverview } from '../kennel/moonApi';
import { getHoundClubsOverview } from '../clubs/clubsApi';
import { getFastingOverview } from '../fasting/fastingApi';
import { WalksAdminCard } from '../components/WalksAdminCard';
import { GardenAdminCard } from '../components/GardenAdminCard';
import { CareAdminCard } from '../components/CareAdminCard';
import { BathAdminCard } from '../components/BathAdminCard';
import { ChallengesAdminCard } from '../components/ChallengesAdminCard';
import { HolidayAdminCard, holidaySummary } from '../components/HolidayAdminCard';
import { WatchAdminCard, getWatchOverview, watchSummary } from '../components/WatchAdminCard';
import { MaintenanceAdminCard, maintenanceSummary } from '../components/MaintenanceAdminCard';
import { DogPhotosAdminCard } from '../components/DogPhotosAdminCard';
import { dogPhotosSummary, getDogPhotosOverview } from '../dogPhotos/dogPhotos';
import { getMaintenanceOverview } from '../maintenance/maintenance';
import { PackFunAdminCard } from '../components/PackFunAdminCard';
import { getPackFunOverview, packFunSummary } from '../packFun/packFunApi';
import { ClubsAdminCard, clubsSummary } from '../components/ClubsAdminCard';
import { ClubGamesAdminCard } from '../components/ClubGamesAdminCard';
import { ServerSpeedAdminCard } from '../components/ServerSpeedAdminCard';
import { AppErrorsAdminCard, appErrorsSummary } from '../components/AppErrorsAdminCard';
import { EmailAdminCard, emailSummary } from '../components/EmailAdminCard';
import { IdeasAdminCard } from '../ideas/IdeasAdminCard';
import { ideasSummary } from '../ideas/ideasApi';
import { YardAdminCard, yardSummary } from '../yard3d/YardAdminCard';
import { YearRecapAdminCard, yearRecapSummary } from '../yearRecap/YearRecapAdminCard';
import { HoundStreakAdminCard, houndStreakSummary } from '../houndStreak/HoundStreakAdminCard';
import { YardGlobalsAdminCard, yardGlobalsSummary } from '../yard3d/YardGlobalsAdminCard';
import { PairAdminCard } from '../pairs/PairAdminCard';
import { pairsSummary } from '../pairs/pairsApi';
import { LeagueAdminCard } from '../leagues/LeagueAdminCard';
import { leagueSummary } from '../leagues/leaguesApi';
import { serverSpeedSummary } from '../admin/serverSpeedApi';
import { ClubsTabAdminCard } from '../components/ClubsTabAdminCard';
import { clubGamesSummary, clubsTabSummary } from '../clubs/clubsApi';
import { getClubsOverview } from '../clubs/clubsApi';
import { getHolidayOverview } from '../holiday/holidayApi';
import { localDayKey } from '../water/water';
import { TagAdminCard } from '../components/TagAdminCard';
import { getTagOverview } from '../tag/tagChaseApi';
import { getChallengesOverview } from '../admin/challengesOverview';
import { challengeUnlocksSummary, getChallengeUnlocksOverview } from '../admin/challengeUnlocksOverview';
import { ChallengeUnlocksAdminCard } from '../components/ChallengeUnlocksAdminCard';
import { GameLevelsAdminCard } from '../components/GameLevelsAdminCard';
import { gameLevelsSummary } from '../challenges/gameLevels';
import { RoomAdminCard } from '../components/RoomAdminCard';
import { TogetherAdminCard } from '../components/TogetherAdminCard';
import { getTogetherOverview } from '../together/together';
import { getBathOverview, getCareOverview, getRoomOverview } from '../care/care';
import { GrowthAdminCard } from '../components/GrowthAdminCard';
import { BaseballAdminCard } from '../components/BaseballAdminCard';
import { HoopsAdminCard } from '../components/HoopsAdminCard';
import { getHoopsOverview, hoopsSummary } from '../challenges/hoopsApi';
import { GolfAdminCard } from '../components/GolfAdminCard';
import { WorldAdminCard, worldSummary } from '../components/WorldAdminCard';
import { SponsorReportsCard, sponsorReportsSummary } from '../components/SponsorReportsCard';
import { dateWords, getSponsorIndex, type SponsorIndexRow } from '../sponsors/sponsorReport';
import { deleteSponsorDeal, getSponsorFinance, money, type SponsorFinance } from '../sponsors/sponsorMoney';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import {
  SponsorEditor,
  draftFromSponsor,
  draftPriceFor,
  saveDraftPrice,
  emptySponsorDraft,
  sponsorDraftProblem,
  sponsorFromDraft,
  usesPlacements,
  type SponsorDraft,
} from '../components/SponsorEditor';
import { draftGiftsFor, saveDraftGifts } from '../components/SponsorPrizesEditor';
import { SponsorPrizesAdminCard } from '../components/SponsorPrizesAdminCard';
import { getPrizesOverview, prizesDue, prizesSummary, type PrizesOverview } from '../sponsors/sponsorPrizes';
import { getGolfOverview, golfSummary } from '../challenges/golfApi';
import { getDerbyOverview, derbySummary } from '../challenges/derbyApi';
import { DerbyAdminCard } from '../components/DerbyAdminCard';
import { getShootoutOverview, shootoutSummary } from '../challenges/shootoutApi';
import { ShootoutAdminCard } from '../components/ShootoutAdminCard';
import { FootballAdminCard } from '../components/FootballAdminCard';
import { LanesAdminCard } from '../components/LanesAdminCard';
import { RampAdminCard } from '../components/RampAdminCard';
import { PinballAdminCard } from '../components/PinballAdminCard';
import { RangeAdminCard, rangeAdminLine } from '../components/RangeAdminCard';
import { GolferAdminCard } from '../components/GolferAdminCard';
import { getGolferOverview, golferSummary } from '../three/golferPref';
import { getRangeOverview } from '../range/rangeApi';
import { getPinballOverview, pinballSummary } from '../challenges/pinballApi';
import { getLanesOverview, lanesSummary } from '../challenges/lanesApi';
import { getRampOverview, rampSummary } from '../challenges/rampApi';
import { PuttAdminCard } from '../components/PuttAdminCard';
import { getPuttOverview, puttSummary } from '../challenges/puttApi';
import { BreakawayAdminCard } from '../components/BreakawayAdminCard';
import { RaceChaseAdminCard, chaseSummary } from '../race3d/RaceChaseAdminCard';
import { getBkOverview, bkSummary } from '../challenges/breakawayApi';
import { NetsAdminCard } from '../components/NetsAdminCard';
import { getNetsOverview, netsSummary } from '../challenges/netsApi';
import { ThreePtAdminCard } from '../components/ThreePtAdminCard';
import { getThreePtOverview, threePtSummary } from '../challenges/threeptApi';
import { DunkAdminCard } from '../components/DunkAdminCard';
import { dunkSummary, getDunkOverview } from '../challenges/dunkApi';
import { CrapsAdminCard } from '../components/CrapsAdminCard';
import { crapsSummary, getCrapsOverview } from '../challenges/crapsApi';
import { getFetchOverview, fetchSummary, getGhostOverview, ghostSummary } from '../fetchTrail/fetchApi';
import { FetchGhostAdminCard } from '../components/FetchGhostAdminCard';
import { FetchTrailAdminCard } from '../components/FetchTrailAdminCard';
import { BonePileAdminCard } from '../components/BonePileAdminCard';
import { PupUpAdminCard } from '../pupUp/PupUpAdminCard';
import { HoundGameAdminCard, HOUND_GAME_PILLS, type HoundGamePill } from '../components/HoundGameAdminCard';
import { DailySniffAdminCard, sniffSummary } from '../dailySniff/DailySniffAdminCard';
import { pupSummary } from '../pupUp/pupApi';
import { HoundIntroAdminCard, houndIntroSummary } from '../components/HoundIntroAdminCard';
import { DailyPlayAdminCard, dailyPlaySummary } from '../components/DailyPlayAdminCard';
import { boneSummary, getBoneOverview } from '../bonePile/bonePileApi';
import { MilesAdminCard } from '../components/MilesAdminCard';
import { MilesCheckAdminCard } from '../components/MilesCheckAdminCard';
import { StoppedComingAdminCard } from '../components/StoppedComingAdminCard';
import { stoppedComingSummary, type PersonPill } from '../admin/personPage';
import { getMilesCheck, milesCheckSummary } from '../admin/milesCheck';
import { getMilesOverview, milesSummary } from '../challenges/handMilesApi';
import { footballSummary, getFootballOverview } from '../challenges/footballApi';
import { BoutAdminCard } from '../components/BoutAdminCard';
import { boutSummary, getBoutOverview } from '../challenges/boutApi';
import { TitleBoutAdminCard } from '../components/TitleBoutAdminCard';
import { getTitleBoutOverview, titleBoutSummary } from '../challenges/titleBoutApi';
import { SportBonusAdminCard } from '../components/SportBonusAdminCard';
import { LoggedWorkoutsAdminCard } from '../components/LoggedWorkoutsAdminCard';
import { HealthZeroAdminCard } from '../components/HealthZeroAdminCard';
import { HealthSyncAdminCard } from '../components/HealthSyncAdminCard';
import { AutoJoinAdminCard } from '../components/AutoJoinAdminCard';
import { WhereAdminCard } from '../components/WhereAdminCard';
import { MoveRankAdminCard } from '../components/MoveRankAdminCard';
import { TodayGamesAdminCard } from '../components/TodayGamesAdminCard';
import { PushAskAdminCard } from '../components/PushAskAdminCard';
import { InviteFlagsAdminCard, inviteFlagsSummary } from '../components/InviteFlagsAdminCard';
import { PasteInviteAdminCard, pasteInviteSummary } from '../components/PasteInviteAdminCard';
import { DailyReasonsAdminCard } from '../components/DailyReasonsAdminCard';
import { SponsorsCard } from '../components/SponsorsCard';
import { dailyReasonsSummary } from '../rank/moveBoardApi';
import { pushAskSummary } from '../notifications/pushAsk';
import { todayGamesSummary } from '../home/todayGames';
import { moveRankSummary } from '../rank/moveRankApi';
import { whereSummary } from '../admin/whereOverview';
import { PowerUsersPanel } from '../components/PowerUsersPanel';
import { GlobalPrizesPanel } from '../components/GlobalPrizesPanel';
import { GlobalMembersPanel } from '../components/GlobalMembersPanel';
import { AnnounceGlobalPanel, announceLine } from '../components/AnnounceGlobalPanel';
import { PowerUsersAdminCard } from '../components/PowerUsersAdminCard';
import { getPowerOverview, powerSummary } from '../admin/powerUsers';
import { autoJoinSummary, getAutoJoinOverview } from '../challenges/autoJoinApi';
import { getBonesGrantsOverview, healthZeroSummary } from '../admin/adminApi';
import { getWorkoutLogOverview, workoutLogSummary } from '../workouts/loggedWorkouts';
import { getSportBonusOverview, sportBonusSummary } from '../challenges/sportBonusApi';
import { DoorsAdminCard } from '../components/DoorsAdminCard';
import { PacksAdminCard } from '../components/PacksAdminCard';
import { getPacksAdminOverview } from '../challenges/packWarsApi';
import { getDoorsAdminOverview } from '../challenges/doorsApi';
import { getBaseballOverview } from '../challenges/baseballApi';
import { getGrowthOverview } from '../growth/growth';
import { getGardenOverview } from '../garden/garden';
import { getWalksOverview } from '../admin/walksOverview';
import { ShopAdminCard } from '../components/ShopAdminCard';
import { PrizeCounterAdminCard } from '../components/PrizeCounterAdminCard';
import { getPrizeCounterOverview, prizeCounterSummary } from '../kennel/prizeCounterApi';
import { BonesGivenAdminCard } from '../components/BonesGivenAdminCard';
import { KennelUnlocksAdminCard } from '../components/KennelUnlocksAdminCard';
import { getKennelUnlocksOverview, kennelUnlocksSummary } from '../admin/kennelUnlocksOverview';
import { dollars, getShopOverview } from '../admin/shopOverview';
import { getWaterOverview } from '../admin/waterOverview';
import { EngagementAdminCard } from '../components/EngagementAdminCard';
import { AdsAdminCard } from '../components/AdsAdminCard';
import { ChecklistAdminCard } from '../components/ChecklistAdminCard';
import { HoundopolyAdminCard } from '../components/HoundopolyAdminCard';
import { GamesGlanceCard } from '../components/GamesGlanceCard';
import { endChallengeEarly } from '../challenges/supabaseChallenges';
import { PushReachCard } from '../components/PushReachCard';
import { BroadcastAdminCard } from '../components/BroadcastAdminCard';
import { broadcastSummary, getBroadcastOverview, type BroadcastRow } from '../admin/broadcastApi';
import { SignupAlertsCard } from '../components/SignupAlertsCard';
import { FindPeopleAdminCard } from '../components/FindPeopleAdminCard';
import { TrashTalkAdminCard } from '../components/TrashTalkAdminCard';
import { CommunityAdminCard } from '../components/CommunityAdminCard';
import { AdminFold, AdminGrid, AdminLayoutProvider, AdminNote, AdminTabs, adminMatches, type AdminLayout } from '../components/AdminParts';
import { useWideWeb } from '../web/wideFrame';
import { listSponsors, type Sponsor } from '../sponsors/sponsorApi';
import { listTrashTalkReports } from '../social/trashTalk';
import { groupApps, listActiveApps } from '../admin/appVersions';
import {
  listChallengeUnlockGates,
  removeChallengeUnlockGate,
  setChallengeUnlockGate,
  type ChallengeUnlockGates,
} from '../challenges/unlockGatesApi';
import { getDailyBonusConfig, setDailyBonusConfig } from '../bones/dailyBonusApi';
import { getGoalRewardConfig, setGoalRewardConfig } from '../goals/goalStreakApi';
import {
  deleteGlobalChallenge,
  getSponsorClickCounts,
  listGlobalChallenges,
  setChallengeSponsor,
  getChallengeSponsor,
  setChallengeSponsorV2,
  setGlobalCountsMove,
  globalAgainFrom,
  globalDayLine,
  globalPhase,
  matchesGlobal,
  sortForAdmin,
  type GlobalChallenge,
  type SponsorClicks,
} from '../challenges/globalChallenges';
import { GlobalsCalendar } from '../components/GlobalsCalendar';
import { CHALLENGE_KIND_ICON, DEFAULT_CHALLENGE_ICON } from '../data/challengeIcons';

// Reachable only via TopNav's own admin icon, which is itself only
// rendered for user?.isAdmin — but that's a UI convenience, not real
// enforcement (0021_admin_flag.sql's own column-level revoke is), so
// this still checks for itself rather than trusting it never gets
// navigated to some other way. Every card this screen grows should be
// backed by its own admin-gated RLS policy the same way Chase labels is
// (0022_admin_gate_app_labels.sql) — this check is belt, that's braces.
// Admin by subject (Steve, Dec 2026: "As an admin, this should be a pill
// under Admin -> People ... I need more user-centric data in people and
// game-centric data in games"; AR1-AR8 on the design canvas, option A): Home
// (Needs you and the headline numbers), then a tab for each subject, each with
// its pills. A new card goes in the tab of what it's about: how people use
// Hound in People, a game in Games, never a catch-all.
type AdminTab = 'home' | 'people' | 'games' | 'fitness' | 'hound' | 'legends' | 'publish' | 'settings';
const ADMIN_TABS: AdminTab[] = ['home', 'people', 'games', 'fitness', 'hound', 'legends', 'publish', 'settings'];
// Tabs from before, kept on phones as the last tab used.
const OLD_TAB: Record<string, AdminTab> = { overview: 'home', social: 'people', bones: 'settings' };
type PillTab = 'people' | 'games' | 'fitness';
const PILLS: Partial<Record<AdminTab, { id: string; label: string }[]>> = {
  people: [
    { id: 'directory', label: 'Directory' },
    { id: 'growth', label: 'Growth' },
    { id: 'inapp', label: 'In the app' },
    { id: 'phones', label: 'Phones' },
    { id: 'reach', label: 'Reach' },
    { id: 'safety', label: 'Safety' },
  ],
  games: [
    { id: 'glance', label: 'At a glance' },
    { id: 'running', label: 'Running now' },
    { id: 'each', label: 'Each game' },
    { id: 'rules', label: 'Rules' },
    { id: 'sponsors', label: 'Sponsors' },
  ],
  fitness: [
    { id: 'move', label: 'Move' },
    { id: 'fasting', label: 'Fasting' },
    { id: 'together', label: 'Together' },
    { id: 'clubs', label: 'Clubs' },
  ],
};
const PILL_KEY = 'hound:admin-pills';
// Needs you's dot for what's waiting on a person (a report, a miles day).
const URGENT = '#e0605a';
// Publish's own tabs (Steve, Dec 2026: "make this cleaner ... create sub-tabs
// for challenges, sponsors, etc."), kept on the phone.
// Admin's Global challenges list (GA1): which chip is showing.
type GlobalView = 'live' | 'soon' | 'ended' | 'calendar';
type PublishTab = 'challenges' | 'sponsors' | 'daily' | 'quiz' | 'ideas' | 'banner';
const PUBLISH_TABS: PublishTab[] = ['challenges', 'sponsors', 'daily', 'quiz', 'ideas', 'banner'];
const PUBLISH_TAB_KEY = 'hound:admin-publish-tab';
const HGAME_PILL_KEY = 'hound:admin-hgame-pill';
// Admin opens on the tab you last used.
const TAB_KEY = 'admin:tab';

// Admin's search (Steve, Dec 2026: "Search across all of Admin now"): besides
// every fold, which AdminGrid finds by its title and line, the cards and
// sections that aren't folds, by name and a few words, each opening its tab.
const TAB_LABEL: Record<AdminTab, string> = {
  home: 'Home',
  people: 'People',
  games: 'Games',
  fitness: 'Fitness',
  hound: 'Hound',
  legends: 'Legends',
  publish: 'Publish',
  settings: 'Settings',
};
const PUBLISH_LABEL: Record<PublishTab, string> = {
  challenges: 'Challenges',
  sponsors: 'Sponsors',
  daily: 'Daily',
  quiz: 'Quiz',
  ideas: 'Ideas',
  banner: 'Banner',
};
function pillLabel(tab: AdminTab, pill?: string): string | undefined {
  return pill ? PILLS[tab]?.find((p) => p.id === pill)?.label : undefined;
}
type SearchPlace = { label: string; words?: string; tab: AdminTab; pill?: string; publish?: PublishTab; hgame?: HoundGamePill };
const SEARCH_PLACES: SearchPlace[] = [
  { label: 'Needs you', words: 'waiting to do', tab: 'home' },
  { label: 'Engagement', words: 'opened the app active users today 7 days 30 days', tab: 'home' },
  { label: 'User directory', words: 'people search name email person account', tab: 'people', pill: 'directory' },
  { label: 'Organizations', words: 'orgs members roles labels company', tab: 'people', pill: 'directory' },
  { label: 'Signup alerts', words: 'new user sign up push', tab: 'people', pill: 'growth' },
  { label: 'Global challenges', words: 'new global run it again calendar live ended starting soon announce power users', tab: 'publish', publish: 'challenges' },
  { label: 'Globals on Today', words: 'featured driveway prop today yard try this show hide flag', tab: 'publish', publish: 'challenges' },
  { label: 'Chase labels', words: 'hunt chaser fox out zombie', tab: 'publish', publish: 'challenges' },
  { label: 'Sponsors', words: 'campaign put on game report price', tab: 'publish', publish: 'sponsors' },
  { label: 'The Hound Game', words: 'hound-game separate app legends players signed in', tab: 'legends', hgame: 'players' },
  { label: 'Hound Game · Players', words: 'hound-game legends versions update what gets played usage saved games saves opening legends from hound', tab: 'legends', hgame: 'players' },
  { label: 'Hound Game · Puzzles', words: 'hound-game legends puzzle bridge match level free play battle add a puzzle', tab: 'legends', hgame: 'puzzles' },
  { label: 'Hound Game · Valley', words: 'hound-game legends valley level xp bigger battle points ids neighbors errands tansy badger world boss old thunder', tab: 'legends', hgame: 'valley' },
  { label: 'Hound Game · Rewards', words: 'hound-game legends paw coins trading post shop trade-in battle gear helmet boots bell', tab: 'legends', hgame: 'rewards' },
  { label: 'Hound Game · Social', words: 'hound-game legends game invites invite codes brought in calls friends push notifications gifts walking together live', tab: 'legends', hgame: 'social' },
  { label: 'Daily reasons to open Hound', words: 'move board check-in collect pushes', tab: 'publish', publish: 'daily' },
  { label: "Today as your hound's yard", words: 'yard customize today tour switch', tab: 'publish', publish: 'daily' },
  { label: 'The Daily Sniff', words: 'quiz trivia questions papers drafts', tab: 'publish', publish: 'quiz' },
  { label: 'Ideas for Hound', words: 'approve merge label ship reply monthly question', tab: 'publish', publish: 'ideas' },
  { label: 'Home banner', words: 'banner announcement new version update', tab: 'publish', publish: 'banner' },
  { label: 'Reported messages', words: 'trash talk reports chat', tab: 'people', pill: 'safety' },
  { label: 'Trash talk', words: 'filter words settings', tab: 'people', pill: 'safety' },
  { label: 'Games at a glance', words: 'engagement players weekly trend popular quiet new came back', tab: 'games', pill: 'glance' },
  { label: 'Community challenges', words: 'feature queue paused reported popular', tab: 'games', pill: 'running' },
  { label: 'Find people', words: 'people you may know suggestions', tab: 'people', pill: 'growth' },
  { label: 'Developer tools', words: 'debug test', tab: 'settings' },
  { label: 'Daily bonus', words: 'bones each day weekly', tab: 'settings' },
  { label: 'Goal rewards', words: 'bones goal streak', tab: 'settings' },
];
function placeWhere(p: SearchPlace): string {
  return [TAB_LABEL[p.tab], pillLabel(p.tab, p.pill), p.publish && PUBLISH_LABEL[p.publish]].filter(Boolean).join(' · ');
}

// Admin, by subject: Home (what needs you), People, Games, Fitness, Hound,
// Legends (the separate game), Publish and Settings (Bones and the server).
export function AdminScreen({
  onBack,
  onOpenUser,
  onNewGlobalChallenge,
  onOpenOrgs,
  onOpenGLCheck,
  onOpenCameraCheck,
}: {
  onBack: () => void;
  onOpenUser: (user: AdminUserSummary, pill?: PersonPill) => void;
  onNewGlobalChallenge: () => void;
  onOpenOrgs: () => void;
  onOpenGLCheck: () => void;
  onOpenCameraCheck: () => void;
}) {
  const { user } = useAuth();
  const { text, colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [tab, setTab] = useState<AdminTab>('home');
  useEffect(() => {
    AsyncStorage.getItem(TAB_KEY)
      .then((t) => {
        const was = t ? (OLD_TAB[t] ?? t) : null;
        if (was && ADMIN_TABS.includes(was as AdminTab)) setTab(was as AdminTab);
      })
      .catch(() => {});
  }, []);
  const chooseTab = (t: AdminTab) => {
    setTab(t);
    setOpenKey(null);
    AsyncStorage.setItem(TAB_KEY, t).catch(() => {});
  };
  // Each tab's pill, kept on the phone.
  const [pills, setPills] = useState<Record<PillTab, string>>({ people: 'directory', games: 'glance', fitness: 'move' });
  useEffect(() => {
    AsyncStorage.getItem(PILL_KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as Record<string, string>;
        setPills((cur) => {
          const next = { ...cur };
          for (const k of Object.keys(cur) as PillTab[]) if (PILLS[k]?.some((p) => p.id === saved[k])) next[k] = saved[k];
          return next;
        });
      })
      .catch(() => {});
  }, []);
  const pillOf = (t: AdminTab): string => (t in pills ? pills[t as PillTab] : '');
  const choosePill = (t: AdminTab, p: string) => {
    if (!(t in pills)) return;
    setOpenKey(null);
    setPills((cur) => {
      const next = { ...cur, [t]: p };
      AsyncStorage.setItem(PILL_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };
  const at = (t: AdminTab, p: string) => tab === t && pillOf(t) === p;
  const [hgamePill, setHgamePill] = useState<HoundGamePill>('players');
  useEffect(() => {
    AsyncStorage.getItem(HGAME_PILL_KEY)
      .then((t) => {
        if (t && HOUND_GAME_PILLS.some((p) => p.id === t)) setHgamePill(t as HoundGamePill);
      })
      .catch(() => {});
  }, []);
  const chooseHgamePill = (p: HoundGamePill) => {
    setHgamePill(p);
    AsyncStorage.setItem(HGAME_PILL_KEY, p).catch(() => {});
  };
  const [publishTab, setPublishTab] = useState<PublishTab>('challenges');
  useEffect(() => {
    AsyncStorage.getItem(PUBLISH_TAB_KEY)
      .then((t) => {
        if (t && PUBLISH_TABS.includes(t as PublishTab)) setPublishTab(t as PublishTab);
      })
      .catch(() => {});
  }, []);
  const choosePublishTab = (t: PublishTab) => {
    setPublishTab(t);
    setOpenKey(null);
    AsyncStorage.setItem(PUBLISH_TAB_KEY, t).catch(() => {});
  };

  // On a computer (W1-W2): a sidebar for the tabs, Overview's folds as cards,
  // and what's opened in a pane beside them. A phone keeps Admin as it was.
  const { wide } = useWideWeb();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [detailNode, setDetailNode] = useState<unknown>(null);
  // One search across all of Admin: the folds (AdminGrid), the other cards,
  // Globals, sponsors and people.
  const [adminQuery, setAdminQuery] = useState('');
  const searching = adminQuery.trim().length > 0;
  const [matchCounts, setMatchCounts] = useState<Record<string, number>>({});
  const noteMatches = useCallback((group: string, n: number) => {
    setMatchCounts((m) => (m[group] === n ? m : { ...m, [group]: n }));
  }, []);
  const layout: AdminLayout = useMemo(
    () => ({ wide, query: adminQuery, openKey, setOpenKey, detail: detailNode, noteMatches }),
    [wide, adminQuery, openKey, detailNode, noteMatches],
  );
  // People for the search: a few, once typing stops.
  const [searchPeople, setSearchPeople] = useState<AdminUserSummary[]>([]);
  useEffect(() => {
    const q = adminQuery.trim();
    if (q.length < 2) {
      setSearchPeople([]);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      searchUsers(q, 0, 6, 'all')
        .then((rows) => live && setSearchPeople(rows.slice(0, 6)))
        .catch(() => live && setSearchPeople([]));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [adminQuery]);
  // Sponsors for the search, read the first time it's used.
  const [searchSponsors, setSearchSponsors] = useState<Sponsor[] | null>(null);
  useEffect(() => {
    if (searching && searchSponsors === null) listSponsors().then(setSearchSponsors).catch(() => setSearchSponsors([]));
  }, [searching, searchSponsors]);

  // For "Needs you" and the Social tab's badge: reported messages waiting,
  // and who isn't on the latest code.
  const [reportCount, setReportCount] = useState(0);
  // Community challenges waiting, paused or reported (0152).
  const [communityQueue, setCommunityQueue] = useState(0);
  const [behindCount, setBehindCount] = useState(0);
  const [versionsSummary, setVersionsSummary] = useState<string | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  // The Water fold's line: how many have a water goal (0154).
  const [waterSummary, setWaterSummary] = useState<string | null>(null);
  const [breathlessLine, setBreathlessLine] = useState<string | null>(null);
  const [recordLine, setRecordLine] = useState<string | null>(null);
  const [shareLine, setShareLine] = useState<string | null>(null);
  const [moveShareLine, setMoveShareLine] = useState<string | null>(null);
  const [workoutLabelsLine, setWorkoutLabelsLine] = useState<string | null>(null);
  const [stretchLine, setStretchLine] = useState<string | null>(null);
  const [breathLine, setBreathLine] = useState<string | null>(null);
  const [stillLine, setStillLine] = useState<string | null>(null);
  const [raceLine, setRaceLine] = useState<string | null>(null);
  const [raceCheckLine, setRaceCheckLine] = useState<string | null>(null);
  const [rivalriesLine, setRivalriesLine] = useState<string | null>(null);
  const [socialLine, setTogetherLine] = useState<string | null>(null);
  const [extendedLine, setExtendedLine] = useState<string | null>(null);
  // The Walks fold's line: who walked this week (0161).
  const [walksSummary, setWalksSummary] = useState<string | null>(null);
  // The Garden fold's line: gardens growing (0162).
  const [gardenSummary, setGardenSummary] = useState<string | null>(null);
  // The Bath and treats fold's line, and Inside the house's (0169).
  const [careSummary, setCareSummary] = useState<string | null>(null);
  // The Bath time fold's line: baths played this week (0177).
  const [bathSummary, setBathSummary] = useState<string | null>(null);
  // The Challenges fold's line: running now and made this week (0180).
  const [challengesSummary, setChallengesSummary] = useState<string | null>(null);
  const [gameUnlocksLine, setGameUnlocksLine] = useState<string | null>(null);
  const [gameLevelsLine, setGameLevelsLine] = useState<string | null>(null);
  // The Holiday themes fold's line (0184).
  const [holidaySummaryLine, setHolidaySummaryLine] = useState<string | null>(null);
  // The Apple Watch fold's line (0189).
  const [watchSummaryLine, setWatchSummaryLine] = useState<string | null>(null);
  // The Maintenance fold's line (0190).
  const [maintenanceLine, setMaintenanceLine] = useState<string | null>(null);
  // The Dog photos fold's line (0191).
  const [dogPhotosLine, setDogPhotosLine] = useState<string | null>(null);
  // The Pack Activity fold's line (0192).
  const [packFunLine, setPackFunLine] = useState<string | null>(null);
  // The Clubs fold's line (0185).
  const [clubsSummaryLine, setClubsSummaryLine] = useState<string | null>(null);
  // The Tag fold's line (0181).
  const [tagSummary, setTagSummary] = useState<string | null>(null);
  const [roomSummary, setRoomSummary] = useState<string | null>(null);
  // The Together fold's line (0170).
  const [togetherSummary, setTogetherSummary] = useState<string | null>(null);
  // The Growth fold's line: hounds with a trait (0165).
  const [growthSummary, setGrowthSummary] = useState<string | null>(null);
  // The Baseball fold's line: games on and played (0167).
  const [baseballSummary, setBaseballSummary] = useState<string | null>(null);
  // The Hoops & H-O-R-S-E fold's line (0195, 0196).
  const [hoopsLine, setHoopsLine] = useState<string | null>(null);
  // The Golf fold's line (0200).
  const [golfLine, setGolfLine] = useState<string | null>(null);
  // Walk Around the World (0402).
  const [worldLine, setWorldLine] = useState<string | null>(null);
  const [yardGlobalsLine, setYardGlobalsLine] = useState<string | null>(null);
  const [derbyLine, setDerbyLine] = useState<string | null>(null);
  const [shootoutLine, setShootoutLine] = useState<string | null>(null);
  const [footballLine, setFootballLine] = useState<string | null>(null);
  const [lanesLine, setLanesLine] = useState<string | null>(null);
  const [rampLine, setRampLine] = useState<string | null>(null);
  const [pinballLine, setPinballLine] = useState<string | null>(null);
  const [rangeLine, setRangeLine] = useState<string | null>(null);
  const [golferLine, setGolferLine] = useState<string | null>(null);
  const [puttLine, setPuttLine] = useState<string | null>(null);
  const [bkLine, setBkLine] = useState<string | null>(null);
  const [chaseLine, setChaseLine] = useState<string | null>(null);
  const [netsLine, setNetsLine] = useState<string | null>(null);
  const [threePtLine, setThreePtLine] = useState<string | null>(null);
  const [dunkLine, setDunkLine] = useState<string | null>(null);
  const [crapsLine, setCrapsLine] = useState<string | null>(null);
  const [fetchLine, setFetchLine] = useState<string | null>(null);
  const [boneLine, setBoneLine] = useState<string | null>(null);
  const [pupLine, setPupLine] = useState<string | null>(null);
  const [sniffLine, setSniffLine] = useState<string | null>(null);
  const [dailyPlayLine, setDailyPlayLine] = useState<string | null>(null);
  const [houndIntroLine, setHoundIntroLine] = useState<string | null>(null);
  const [ghostLine, setGhostLine] = useState<string | null>(null);
  // Miles challenges (0304): a goal each, and miles by hand.
  const [milesLine, setMilesLine] = useState<string | null>(null);
  // Miles checks (0526): days with more miles than steps or workouts explain.
  const [milesCheckLine, setMilesCheckLine] = useState<string | null>(null);
  // Miles days waiting on a decision, for Needs you and People → Safety's count.
  const [milesOpen, setMilesOpen] = useState(0);
  const [boutLine, setBoutLine] = useState<string | null>(null);
  const [titleBoutLine, setTitleBoutLine] = useState<string | null>(null);
  const [broadcastLine, setBroadcastLine] = useState<string | null>(null);
  // The Sponsors fold's line (0203).
  // Every sponsor, for Overview → Games → Sponsor reports and Needs you (0370).
  const [sponsorIndex, setSponsorIndex] = useState<SponsorIndexRow[] | null>(null);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const openSponsorReport = (id: string) => navigation.navigate('SponsorReport', { sponsorId: id });
  // What sponsors owe (0371), for the fold's line and Needs you.
  const [sponsorMoney, setSponsorMoney] = useState<SponsorFinance | null>(null);
  // A Global's prizes from its sponsor (0391), for the fold's line and Needs you.
  const [sponsorPrizes, setSponsorPrizes] = useState<PrizesOverview | null>(null);
  // The Sports bonuses fold's line (0198).
  const [sportBonusLine, setSportBonusLine] = useState<string | null>(null);
  // The Logged workouts fold's line (0204).
  const [workoutLogLine, setWorkoutLogLine] = useState<string | null>(null);
  const [fastingLine, setFastingLine] = useState<string | null>(null);
  const [fastingStreakLine, setFastingStreakLine] = useState<string | null>(null);
  const [fastingGamesLine, setFastingGamesLine] = useState<string | null>(null);
  const [moveLine, setMoveLine] = useState<string | null>(null);
  const [offlineLine, setOfflineLine] = useState<string | null>(null);
  const [usesLine, setUsesLine] = useState<string | null>(null);
  const [todayLine, setTodayLine] = useState<string | null>(null);
  const [testLine, setTestLine] = useState<string | null>(null);
  const [firstFriendLine, setFirstFriendLine] = useState<string | null>(null);
  const [adminsLine, setAdminsLine] = useState<string | null>(null);
  const [returnLine, setReturnLine] = useState<string | null>(null);
  const [stoppedLine, setStoppedLine] = useState<string | null>(null);
  const [timeInLine, setTimeInLine] = useState<string | null>(null);
  const [upNextLine, setUpNextLine] = useState<string | null>(null);
  const [tryThisLine, setTryThisLine] = useState<string | null>(null);
  const [starterLine, setStarterLine] = useState<string | null>(null);
  const [houndClubsLine, setHoundClubsLine] = useState<string | null>(null);
  const [clubGamesLine, setClubGamesLine] = useState<string | null>(null);
  const [serverSpeedLine, setServerSpeedLine] = useState<string | null>(null);
  const [appErrorsLine, setAppErrorsLine] = useState<string | null>(null);
  const [emailLine, setEmailLine] = useState<string | null>(null);
  const [ideasLine, setIdeasLine] = useState<string | null>(null);
  const [yardLine, setYardLine] = useState<string | null>(null);
  const [yearRecapLine, setYearRecapLine] = useState<string | null>(null);
  const [houndStreakLine, setHoundStreakLine] = useState<string | null>(null);
  const [pairsLine, setPairsLine] = useState<string | null>(null);
  const [leagueLine, setLeagueLine] = useState<string | null>(null);
  const [clubsTabLine, setClubsTabLine] = useState<string | null>(null);
  const [moonLine, setMoonLine] = useState<string | null>(null);
  // The Not seeing steps fold's line (0205).
  const [healthZeroLine, setHealthZeroLine] = useState<string | null>(null);
  const [healthSyncLine, setHealthSyncLine] = useState<string | null>(null);
  const [autoJoinLine, setAutoJoinLine] = useState<string | null>(null);
  const [whereLine, setWhereLine] = useState<string | null>(null);
  const [moveRankLine, setMoveRankLine] = useState<string | null>(null);
  const [todayGamesLine, setTodayGamesLine] = useState<string | null>(null);
  const [pushAskLine, setPushAskLine] = useState<string | null>(null);
  const [inviteFlagsLine, setInviteFlagsLine] = useState<string | null>(null);
  const [pasteInviteLine, setPasteInviteLine] = useState<string | null>(null);
  const [dailyReasonsLine, setDailyReasonsLine] = useState<string | null>(null);
  const [stepStoryLine, setStepStoryLine] = useState<string | null>(null);
  const [cricketLine, setCricketLine] = useState<string | null>(null);
  const [rouletteLine, setRouletteLine] = useState<string | null>(null);
  const [slotsLine, setSlotsLine] = useState<string | null>(null);
  const [longshotLine, setLongshotLine] = useState<string | null>(null);
  const [bullseyeLine, setBullseyeLine] = useState<string | null>(null);
  const [prizeLine, setPrizeLine] = useState<string | null>(null);
  const [chessLine, setChessLine] = useState<string | null>(null);
  // Power users added to Globals (0288).
  const [powerLine, setPowerLine] = useState<string | null>(null);
  const [needsYouLine, setNeedsYouLine] = useState<string | null>(null);
  const [doorsSummary, setDoorsSummary] = useState<string | null>(null);
  const [packsSummary, setPacksSummary] = useState<string | null>(null);
  // The Shop fold's line: this month's packs and buyers (0156).
  const [shopSummary, setShopSummary] = useState<string | null>(null);
  const [bonesGivenLine, setBonesGivenLine] = useState<string | null>(null);
  const [kennelUnlocksLine, setKennelUnlocksLine] = useState<string | null>(null);
  // Where the App versions fold sits, so "Versions" in Needs you can
  // scroll to it as it opens: it's below Engagement, off the screen.
  const scrollRef = useRef<ScrollView>(null);
  const [versionsY, setVersionsY] = useState<number | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!user?.isAdmin) return;
      listTrashTalkReports()
        .then((r) => setReportCount(r.length))
        .catch(() => {});
      getWaterOverview()
        .then((w) => setWaterSummary(`${w.withGoal} with a water goal`))
        .catch(() => {});
      getBreathlessOverview()
        .then((b) => b && setBreathlessLine(breathlessSummary(b)))
        .catch(() => {});
      getRecordRepsOverview()
        .then((o) => o && setRecordLine(recordRepsSummary(o)))
        .catch(() => {});
      getWorkoutShareOverview()
        .then((o) => setShareLine(workoutShareSummary(o)))
        .catch(() => {});
      getFastingOverview()
        .then((f) => setFastingLine(fastingSummary(f)))
        .catch(() => {});
      getHoundClubsOverview()
        .then((l) => setHoundClubsLine(houndClubsSummary(l)))
        .catch(() => {});
      getMoonOverview()
        .then((m) => setMoonLine(moonSummary(m)))
        .catch(() => {});
      getWalksOverview()
        .then((w) => setWalksSummary(`${w.walkers7d} walking this week · ${w.walks7d} walks`))
        .catch(() => {});
      getGardenOverview()
        .then((g) => setGardenSummary(`${g.growingNow} ${g.growingNow === 1 ? 'garden' : 'gardens'} growing`))
        .catch(() => {});
      getTagOverview()
        .then((t) => setTagSummary(`${t.running} ${t.running === 1 ? 'chase' : 'chases'} running · ${t.tags7d} tags this week`))
        .catch(() => {});
      getChallengeUnlocksOverview()
        .then((o) => setGameUnlocksLine(challengeUnlocksSummary(o)))
        .catch(() => {});
      getChallengesOverview()
        .then((c) => setChallengesSummary(`${c.running} running now · ${c.created7d} new this week`))
        .catch(() => {});
      getHolidayOverview(localDayKey())
        .then((o) => setHolidaySummaryLine(holidaySummary(o)))
        .catch(() => {});
      getWatchOverview()
        .then((o) => setWatchSummaryLine(watchSummary(o)))
        .catch(() => {});
      getMaintenanceOverview()
        .then((o) => setMaintenanceLine(maintenanceSummary(o)))
        .catch(() => {});
      getDogPhotosOverview()
        .then((o) => setDogPhotosLine(dogPhotosSummary(o)))
        .catch(() => {});
      getPackFunOverview()
        .then((o) => setPackFunLine(packFunSummary(o)))
        .catch(() => {});
      getClubsOverview()
        .then((o) => setClubsSummaryLine(clubsSummary(o)))
        .catch(() => {});
      getBathOverview()
        .then((b) => setBathSummary(`${b.played7d} ${b.played7d === 1 ? 'bath' : 'baths'} played this week · ${b.bones7d} Bones paid`))
        .catch(() => {});
      getCareOverview()
        .then((c) => setCareSummary(`${c.baths7d} ${c.baths7d === 1 ? 'bath' : 'baths'} this week · ${c.made7d} treats baked`))
        .catch(() => {});
      getTogetherOverview()
        .then((t) => setTogetherSummary(`${t.playdates7d} ${t.playdates7d === 1 ? 'playdate' : 'playdates'} this week · ${t.walksTogether7d} walks together`))
        .catch(() => {});
      getRoomOverview()
        .then((r) => setRoomSummary(`${r.rooms} ${r.rooms === 1 ? 'room' : 'rooms'} decorated`))
        .catch(() => {});
      getGrowthOverview()
        .then((g) => setGrowthSummary(`${g.withTrait} with a trait · ${g.byStage.puppy} ${g.byStage.puppy === 1 ? 'puppy' : 'puppies'}`))
        .catch(() => {});
      getPacksAdminOverview()
        .then((d) => setPacksSummary(`${d.joined} in a pack · ${d.votedToday} voted today`))
        .catch(() => {});
      getDoorsAdminOverview()
        .then((d) => setDoorsSummary(`${d.joined} joined · ${d.openedToday} opened a door today`))
        .catch(() => {});
      getSportBonusOverview()
        .then((o) => setSportBonusLine(sportBonusSummary(o)))
        .catch(() => {});
      getWorkoutLogOverview()
        .then((o) => setWorkoutLogLine(workoutLogSummary(o)))
        .catch(() => {});
      getHoopsOverview()
        .then((o) => setHoopsLine(hoopsSummary(o)))
        .catch(() => {});
      getGolfOverview()
        .then((o) => setGolfLine(golfSummary(o)))
        .catch(() => {});
      getDerbyOverview()
        .then((o) => setDerbyLine(derbySummary(o)))
        .catch(() => {});
      getAutoJoinOverview()
        .then((o) => setAutoJoinLine(autoJoinSummary(o)))
        .catch(() => {});
      getShootoutOverview()
        .then((o) => setShootoutLine(shootoutSummary(o)))
        .catch(() => {});
      getFootballOverview()
        .then((o) => o && setFootballLine(footballSummary(o)))
        .catch(() => {});
      getLanesOverview()
        .then((o) => o && setLanesLine(lanesSummary(o)))
        .catch(() => {});
      getRampOverview()
        .then((o) => o && setRampLine(rampSummary(o)))
        .catch(() => {});
      getPinballOverview()
        .then((o) => o && setPinballLine(pinballSummary(o)))
        .catch(() => {});
      getRangeOverview()
        .then((o) => o && setRangeLine(rangeAdminLine(o)))
        .catch(() => {});
      getGolferOverview()
        .then((o) => o && setGolferLine(golferSummary(o)))
        .catch(() => {});
      getPuttOverview()
        .then((o) => o && setPuttLine(puttSummary(o)))
        .catch(() => {});
      getBkOverview()
        .then((o) => o && setBkLine(bkSummary(o)))
        .catch(() => {});
      getNetsOverview()
        .then((o) => o && setNetsLine(netsSummary(o)))
        .catch(() => {});
      getThreePtOverview()
        .then((o) => o && setThreePtLine(threePtSummary(o)))
        .catch(() => {});
      getDunkOverview()
        .then((o) => o && setDunkLine(dunkSummary(o)))
        .catch(() => {});
      getCrapsOverview()
        .then((o) => o && setCrapsLine(crapsSummary(o)))
        .catch(() => {});
      getFetchOverview()
        .then((o) => o && setFetchLine(fetchSummary(o)))
        .catch(() => {});
      getBoneOverview()
        .then((o) => o && setBoneLine(boneSummary(o)))
        .catch(() => {});
      getGhostOverview()
        .then((o) => o && setGhostLine(ghostSummary(o)))
        .catch(() => {});
      getMilesOverview()
        .then((o) => o && setMilesLine(milesSummary(o)))
        .catch(() => {});
      getMilesCheck()
        .then((o) => {
          setMilesCheckLine(milesCheckSummary(o));
          setMilesOpen(o.open);
        })
        .catch(() => {});
      getBoutOverview()
        .then((o) => setBoutLine(boutSummary(o)))
        .catch(() => {});
      getTitleBoutOverview()
        .then((o) => setTitleBoutLine(titleBoutSummary(o)))
        .catch(() => {});
      getBroadcastOverview()
        .then((o) => setBroadcastLine(broadcastSummary(o)))
        .catch(() => {});
      getSponsorIndex()
        .then(setSponsorIndex)
        .catch(() => {});
      getSponsorFinance()
        .then(setSponsorMoney)
        .catch(() => {});
      getPrizesOverview()
        .then(setSponsorPrizes)
        .catch(() => {});
      getStepStoryOverview()
        .then((o) => setStepStoryLine(stepStorySummary(o)))
        .catch(() => {});
      getCricketOverview()
        .then((o) => setCricketLine(cricketSummary(o)))
        .catch(() => {});
      getSlotsOverview()
        .then((o) => setSlotsLine(slotsSummary(o)))
        .catch(() => {});
      getLongShotOverview()
        .then((o) => setLongshotLine(longshotSummary(o)))
        .catch(() => {});
      getBullseyeOverview()
        .then((o) => setBullseyeLine(bullseyeSummary(o)))
        .catch(() => {});
      getPrizeCounterOverview()
        .then((o) => setPrizeLine(prizeCounterSummary(o)))
        .catch(() => {});
      getRouletteOverview()
        .then((o) => setRouletteLine(rouletteSummary(o)))
        .catch(() => {});
      getChessOverview()
        .then((o) => setChessLine(chessSummary(o)))
        .catch(() => {});
      getPowerOverview()
        .then((o) => setPowerLine(powerSummary(o)))
        .catch(() => {});
      getNeedsYouOverview()
        .then((o) => setNeedsYouLine(needsYouSummary(o)))
        .catch(() => {});
      getBaseballOverview()
        .then((b) =>
          setBaseballSummary(
            `${b.active} ${b.active === 1 ? 'game' : 'games'} on now, ${b.finished} played${b.live && b.live.atBats7d > 0 ? ` · ${b.live.atBats7d} at-bats by hand` : ''}${b.live && b.live.pitched7d > 0 ? ` · ${b.live.pitched7d} pitched` : ''}`,
          ),
        )
        .catch(() => {});
      getKennelUnlocksOverview()
        .then((d) => setKennelUnlocksLine(kennelUnlocksSummary(d)))
        .catch(() => {});
      getBonesGrantsOverview()
        .then((d) => setBonesGivenLine(`${d.bones30d.toLocaleString()} given this month · ${d.people30d} ${d.people30d === 1 ? 'person' : 'people'}`))
        .catch(() => {});
      getShopOverview()
        .then((d) => setShopSummary(`${dollars(d.revenue30d)} this month · ${d.buyers30d} ${d.buyers30d === 1 ? 'buyer' : 'buyers'}`))
        .catch(() => {});
      listActiveApps(14)
        .then((apps) => {
          const { latestCount, unreported } = groupApps(apps);
          setBehindCount(apps.length - latestCount - unreported.length);
          setVersionsSummary(`${latestCount} of ${apps.length} on the latest`);
        })
        .catch(() => {});
    }, [user?.isAdmin]),
  );
  // The raw app-wide default, fetched and saved directly rather than via
  // useLabels() — that context's own labelsForOrg() resolves a SPECIFIC
  // challenge's own words (org override if that challenge has one, see
  // LabelsContext.tsx), which isn't what this card edits. This still
  // calls that context's refresh() after saving, which clears its
  // cached org lookups too, so any screen showing a global challenge
  // picks up the change without restarting the app.
  const { refresh: refreshEffectiveLabels } = useLabels();
  const [globalLabels, setGlobalLabels] = useState<HuntLabels>(DEFAULT_HUNT_LABELS);

  const [totalUsers, setTotalUsers] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AdminUserSummary[]>([]);
  const [dirSearching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  // Activity filters (0267): who's opened the app lately, with counts that
  // follow the search. Tap a tile to filter, tap it again for everyone.
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');
  const [activityCounts, setActivityCounts] = useState<UserActivityCounts | null>(null);
  const activeRef = useRef<ActiveFilter>('all');
  const loadCounts = useCallback((q: string) => {
    getUserActivityCounts(q)
      .then(setActivityCounts)
      .catch(() => {});
  }, []);

  // More pages to load (0232): the last page came back full.
  const [moreUsers, setMoreUsers] = useState(false);
  const loadingMore = useRef(false);
  const searchSeq = useRef(0);

  const runSearch = useCallback((q: string, f: ActiveFilter = activeRef.current) => {
    const seq = ++searchSeq.current;
    setSearching(true);
    setSearchError(null);
    searchUsers(q, 0, USER_PAGE, f)
      .then((rows) => {
        if (seq !== searchSeq.current) return;
        setResults(rows);
        setMoreUsers(rows.length >= USER_PAGE);
      })
      .catch((e) => setSearchError(e instanceof Error ? e.message : 'Could not load users.'))
      .finally(() => setSearching(false));
  }, []);

  // The next page, when the list is scrolled near its end.
  const loadMoreUsers = useCallback(() => {
    if (!moreUsers || loadingMore.current) return;
    loadingMore.current = true;
    const seq = searchSeq.current;
    searchUsers(query, results.length, USER_PAGE, activeFilter)
      .then((rows) => {
        if (seq !== searchSeq.current) return;
        setResults((r) => {
          const seen = new Set(r.map((u) => u.id));
          return [...r, ...rows.filter((u) => !seen.has(u.id))];
        });
        setMoreUsers(rows.length >= USER_PAGE);
      })
      .catch(() => {})
      .finally(() => {
        loadingMore.current = false;
      });
  }, [moreUsers, query, results.length, activeFilter]);

  const pickActive = useCallback(
    (f: ActiveFilter) => {
      const next = activeRef.current === f ? 'all' : f;
      activeRef.current = next;
      setActiveFilter(next);
      setResults([]);
      runSearch(query, next);
    },
    [query, runSearch],
  );

  useFocusEffect(
    useCallback(() => {
      if (!user?.isAdmin) return;
      getTotalUserCount().then(setTotalUsers).catch(() => {});
      runSearch(query);
      loadCounts(query);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.isAdmin]),
  );

  // Debounced rather than firing on every keystroke — profiles.select is
  // open to any signed-in user, but there's no reason to hit it that
  // often while someone's still typing a name.
  useEffect(() => {
    if (!user?.isAdmin) return;
    const t = setTimeout(() => {
      runSearch(query);
      loadCounts(query);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Global Hound Challenges (0075_global_challenges.sql) — every one
  // ever published, newest first, reloaded on focus so one just
  // published from the Create wizard shows up on return.
  const [globalChallenges, setGlobalChallenges] = useState<GlobalChallenge[] | null>(null);
  const [globalError, setGlobalError] = useState<string | null>(null);
  // Taps on each sponsored one's link (0111_sponsored_challenges.sql).
  const [sponsorClicks, setSponsorClicks] = useState<Map<string, SponsorClicks>>(new Map());
  // Each Global's last announce (a Send a push invite to it, 0228), newest first.
  const [announced, setAnnounced] = useState<Map<string, BroadcastRow>>(new Map());
  const loadGlobal = useCallback(() => {
    getBroadcastOverview()
      .then((o) => {
        const m = new Map<string, BroadcastRow>();
        for (const b of o.broadcasts) if (b.challengeId && !m.has(b.challengeId)) m.set(b.challengeId, b);
        setAnnounced(m);
      })
      .catch(() => {});
    listGlobalChallenges(true)
      .then((list) => {
        setGlobalChallenges(list);
        setGlobalError(null);
        return getSponsorClickCounts(list.filter((c) => c.sponsor).map((c) => c.id)).then(setSponsorClicks);
      })
      .catch((e) => setGlobalError(e instanceof Error ? e.message : 'Could not load global challenges.'));
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (!user?.isAdmin) return;
      loadGlobal();
    }, [user?.isAdmin, loadGlobal]),
  );
  // Its sponsor (0111_sponsored_challenges.sql), edited in place: one
  // challenge at a time. A blank name takes the sponsor off.
  const [sponsorFor, setSponsorFor] = useState<string | null>(null);
  const [prizesFor, setPrizesFor] = useState<string | null>(null);
  // The Global challenge whose members list is open (0296).
  const [membersFor, setMembersFor] = useState<string | null>(null);
  // The Global challenge whose Add power users panel is open (0288).
  const [powerFor, setPowerFor] = useState<string | null>(null);
  // The Global challenge whose Announce panel is open.
  const [announceFor, setAnnounceFor] = useState<string | null>(null);
  // Picked from the shared sponsors, or typed in (SponsorEditor, 0368).
  const [sponsorDraft, setSponsorDraft] = useState<SponsorDraft>(emptySponsorDraft);
  const [savingSponsor, setSavingSponsor] = useState(false);
  const editSponsor = (c: GlobalChallenge) => {
    setSponsorFor(c.id);
    setSponsorDraft(draftFromSponsor(c.sponsor ?? null));
    // What they're paying for it (0371), once it's read.
    draftPriceFor(c.sponsor?.sponsorId, c.id).then((p) => {
      if (Object.keys(p).length) setSponsorDraft((d) => ({ ...d, ...p }));
    });
    // The sponsor's own prizes (0391).
    draftGiftsFor(c.id).then((gifts) => {
      if (gifts.length) setSponsorDraft((d) => ({ ...d, gifts, giftsHad: true }));
    });
  };
  const saveSponsor = (c: GlobalChallenge) => {
    const problem = sponsorDraftProblem(sponsorDraft);
    if (problem) {
      Alert.alert('Sponsor', problem);
      return;
    }
    const sponsor = sponsorFromDraft(sponsorDraft, c.kind === 'golf');
    setSavingSponsor(true);
    (sponsor && usesPlacements(sponsor)
      ? setChallengeSponsorV2(c.id, sponsor).catch(() => setChallengeSponsor(c.id, sponsor))
      : setChallengeSponsor(c.id, sponsor))
      .then(async () => {
        // The price (0371): set, changed, or off with the sponsor.
        try {
          if (!sponsor) {
            if (sponsorDraft.priceDealId) await deleteSponsorDeal(sponsorDraft.priceDealId);
          } else if ((sponsorDraft.priceText ?? '').trim() || sponsorDraft.priceDealId) {
            const sid = sponsor.sponsorId ?? (await getChallengeSponsor(c.id))?.sponsorId ?? null;
            await saveDraftPrice(sponsorDraft, c.id, sid);
          }
        } catch (e) {
          Alert.alert('The sponsor saved, the price didn’t', e instanceof Error ? e.message : 'Set it on their report.');
        }
        // The sponsor's own prizes (0391): saved as listed; none with no sponsor.
        try {
          if ((sponsorDraft.gifts ?? []).length > 0 || sponsorDraft.giftsHad) await saveDraftGifts(sponsorDraft.gifts, c.id, !!sponsor);
        } catch (e) {
          Alert.alert('The sponsor saved, the prizes didn’t', e instanceof Error ? e.message : 'Try again.');
        }
        setSponsorFor(null);
        loadGlobal();
      })
      .catch((e) => Alert.alert('Couldn’t save the sponsor', e instanceof Error ? e.message : 'Try again.'))
      .finally(() => setSavingSponsor(false));
  };
  // Make today its last day (end_challenge_early, 0127): for a Bingo
  // that's been won many times over, or a race nobody's running.
  const confirmEndEarly = (c: GlobalChallenge) => {
    Alert.alert(
      `End “${c.name}” today?`,
      `Today becomes its last day for everyone. Results${c.prizes ? ' and prizes' : ''} are final after tomorrow’s grace period, and nobody can join after today. This can’t be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'End today',
          style: 'destructive',
          onPress: () => {
            endChallengeEarly(c.id)
              .then(loadGlobal)
              .catch((e) => setGlobalError(e instanceof Error ? e.message : 'Could not end that challenge.'));
          },
        },
      ],
    );
  };
  const confirmTakeDown = (c: GlobalChallenge) => {
    Alert.alert(
      `Take down “${c.name}”?`,
      c.participantCount > 0
        ? `It disappears for everyone, along with the progress of the ${c.participantCount} ${c.participantCount === 1 ? 'person' : 'people'} in it. This can’t be undone.`
        : 'It disappears from everyone’s Today screen. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Take down',
          style: 'destructive',
          onPress: () => {
            deleteGlobalChallenge(c.id)
              .then(loadGlobal)
              .catch((e) => setGlobalError(e instanceof Error ? e.message : 'Could not take that down.'));
          },
        },
      ],
    );
  };

  // Count Move points (0289): a switch until it starts, or (0299) until anyone joins.
  const canToggleMove = (c: GlobalChallenge) =>
    (Date.now() < new Date(c.startsAt).getTime() || c.participantCount === 0) && canCountMove({ kind: c.kind, distanceGoalUnit: c.distanceGoalUnit });
  const toggleCountsMove = (c: GlobalChallenge) => {
    const on = !c.countsMove;
    Alert.alert(
      on ? `Count Move points in ${c.name}?` : `Back to steps only in ${c.name}?`,
      on
        ? 'Steps plus every workout, by how hard it is. You can change it until it starts or anyone joins.'
        : 'Only steps will count. You can change it until it starts or anyone joins.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: on ? 'Count Move points' : 'Steps only',
          onPress: () =>
            setGlobalCountsMove(c.id, on)
              .then(loadGlobal)
              .catch((e) => Alert.alert('Couldn’t change it', e instanceof Error ? e.message : 'Try again.')),
        },
      ],
    );
  };

  // The list's search, its chip (GA1) and the Global that's open (GA2).
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalView, setGlobalView] = useState<GlobalView>('live');
  const [openGlobal, setOpenGlobal] = useState<string | null>(null);
  const globalSearching = globalQuery.trim().length > 0;
  const gameName = (k: ChallengeKind) => CHALLENGE_TYPES.find((t) => t.id === k)?.name ?? '';
  const globalSorted = useMemo(() => sortForAdmin(globalChallenges ?? []), [globalChallenges]);
  const globalCounts = useMemo(() => {
    const n = { live: 0, soon: 0, ended: 0 };
    for (const c of globalSorted) n[globalPhase(c)] += 1;
    return n;
  }, [globalSorted]);
  const globalShown = globalSearching
    ? globalSorted.filter((c) => matchesGlobal(c, globalQuery, gameName(c.kind)))
    : globalSorted.filter((c) => {
        const p = globalPhase(c);
        return globalView === 'live' ? p === 'live' : p === globalView;
      });
  // A computer's window (Hound on the web, once Admin can use the room): two columns,
  // or one while the open Global is in the pane beside the list (W1).
  const { width: windowWidth } = useWindowDimensions();
  const wideAdmin = windowWidth >= 900;
  const globalTwoCol = wideAdmin && !(wide && openGlobal);
  // Run it again (GA3): New Global filled in from this one, the sponsor left out.
  const runGlobalAgain = (c: GlobalChallenge) => navigation.navigate('Create', { global: true, again: globalAgainFrom(c) });

  const globalAction = (key: string, title: string, line: string | null, onPress: () => void, right?: React.ReactNode) => (
    <Pressable key={key} onPress={onPress} style={styles.globalAction} accessibilityRole="button" accessibilityLabel={line ? `${title}. ${line}` : title}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.globalActionTitle}>{title}</Text>
        {line ? <Text style={styles.footNote}>{line}</Text> : null}
      </View>
      {right ?? <CaretRightIcon size={15} color={withAlpha(colors.text, 0.45)} />}
    </Pressable>
  );

  const closeGlobal = () => {
    setOpenGlobal(null);
    setMembersFor(null);
    setAnnounceFor(null);
    setPowerFor(null);
    setSponsorFor(null);
    setPrizesFor(null);
  };

  const renderGlobal = (c: GlobalChallenge) => {
    const KindIcon = CHALLENGE_KIND_ICON[c.kind] ?? DEFAULT_CHALLENGE_ICON;
    const phase = globalPhase(c);
    const ended = phase === 'ended';
    const open = openGlobal === c.id;
    const endsToday = phase === 'live' && new Date(c.endsAt).getTime() - Date.now() < 86_400_000;
    const joinOpen = !ended && Date.now() < new Date(c.joinClosesAt).getTime();
    const tags: { label: string; tone: 'accent' | 'amber' | 'green' }[] = [];
    if (globalSearching && phase === 'live') tags.push({ label: 'Live', tone: 'green' });
    if (phase === 'soon') tags.push({ label: 'Starting soon', tone: 'accent' });
    if (endsToday) tags.push({ label: 'Ends today', tone: 'amber' });
    if (c.sponsor) tags.push({ label: 'Sponsor', tone: 'accent' });
    if (c.audienceCountries && c.audienceCountries.length > 0) tags.push({ label: c.audienceCountries.join(' · '), tone: 'accent' });
    const toneColor = { accent: colors.accentActive, amber: colors.amber, green: colors.green };
    const close = closeGlobal;
    return (
      <View style={[styles.globalItem, open && styles.globalItemOpen]}>
        <Pressable
          onPress={() => (open ? close() : setOpenGlobal(c.id))}
          style={styles.globalRow}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${c.name}. ${globalDayLine(c)}. ${c.participantCount} in.`}
        >
          <View style={styles.globalIcon}>
            <KindIcon size={18} color={withAlpha(colors.text, ended ? 0.45 : 0.85)} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Text style={[styles.globalName, ended && { color: withAlpha(colors.text, 0.6) }]} numberOfLines={1}>
                {c.name}
              </Text>
              {tags.map((t) => (
                <View key={t.label} style={[styles.globalTag, { backgroundColor: withAlpha(toneColor[t.tone], 0.15) }]}>
                  <Text style={[styles.globalTagText, { color: toneColor[t.tone] }]}>{t.label}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.footNote}>
              {globalDayLine(c)} · {c.participantCount} {ended ? 'played' : 'in'}
              {c.countsMove ? ' · Move points' : ''}
            </Text>
          </View>
          {open ? <CaretDownIcon size={15} color={colors.accent} /> : <CaretRightIcon size={15} color={withAlpha(colors.text, 0.45)} />}
        </Pressable>
        {ended && !open && (
          <View style={styles.globalEndedButtons}>
            <Button label="Run it again" variant="secondary" small onPress={() => runGlobalAgain(c)} />
            <Button label="Results" variant="ghost" small onPress={() => navigation.navigate('ChallengeDetail', { challengeId: c.id })} />
          </View>
        )}
        {open && !wide && globalPanel(c)}
      </View>
    );
  };

  // A Global's actions (GA2): under its row on a phone, in the pane beside
  // the list on a computer (W1).
  const globalPanel = (c: GlobalChallenge) => {
    const phase = globalPhase(c);
    const ended = phase === 'ended';
    const joinOpen = !ended && Date.now() < new Date(c.joinClosesAt).getTime();
    return (
          <View style={[styles.globalPanel, wide && styles.globalPanelPane]}>
            <Text style={styles.globalSection}>PEOPLE</Text>
            {globalAction('members', `Members · ${c.participantCount}`, 'Who’s in, what they’ve synced, add or take someone out', () =>
              setMembersFor(membersFor === c.id ? null : c.id),
            )}
            {membersFor === c.id && (
              <GlobalMembersPanel
                challengeId={c.id}
                word={c.countsMove ? 'Move points' : 'steps'}
                open={!ended}
                onOpenUser={onOpenUser}
                onChanged={loadGlobal}
              />
            )}
            {joinOpen &&
              globalAction(
                'announce',
                'Announce it',
                announced.get(c.id) ? announceLine(announced.get(c.id)!) : 'A push to everyone not in it · not sent yet',
                () => setAnnounceFor(announceFor === c.id ? null : c.id),
              )}
            {joinOpen &&
              globalAction('link', 'Share an invite link', isStagingApp() ? 'Staging link: opens only in Hound Staging, not the website' : 'For a text or a group chat: opens Hound on it, with Join', () => {
                const url = globalInviteLink(c.id);
                const message = isStagingApp()
                  ? `Staging test link (Hound Staging only): ${c.name} ${url}`
                  : `Join me in ${c.name} on Hound: ${url}`;
                Share.share({ message }).catch(() => {});
              })}
            {announceFor === c.id && joinOpen && (
              <AnnounceGlobalPanel
                challenge={c}
                onSent={() => {
                  setAnnounceFor(null);
                  loadGlobal();
                }}
              />
            )}
            {!ended && globalAction('power', 'Add power users', 'Put people straight in', () => setPowerFor(powerFor === c.id ? null : c.id))}
            {powerFor === c.id && !ended && (
              <PowerUsersPanel
                challengeId={c.id}
                challengeName={c.name}
                onAdded={() => {
                  setPowerFor(null);
                  loadGlobal();
                }}
              />
            )}
            <Text style={styles.globalSection}>SETUP</Text>
            {!ended &&
              globalAction(
                'sponsor',
                'Sponsor and price',
                c.sponsor ? c.sponsor.name : 'None · pick a sponsor, prizes, what they pay',
                () => (sponsorFor === c.id ? setSponsorFor(null) : editSponsor(c)),
              )}
            {sponsorFor === c.id && (
              <View style={{ gap: 8 }}>
                <SponsorEditor value={sponsorDraft} onChange={setSponsorDraft} golf={c.kind === 'golf'} withPrice />
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                  <Button label="Cancel" variant="ghost" small onPress={() => setSponsorFor(null)} />
                  <Button
                    label={savingSponsor ? 'Saving…' : 'Save sponsor'}
                    variant="primary"
                    small
                    disabled={savingSponsor}
                    onPress={() => saveSponsor(c)}
                  />
                </View>
              </View>
            )}
            {!ended &&
              !c.perPerson &&
              globalAction(
                'prizes',
                'Prizes',
                c.prizes && c.prizes.some((n) => n > 0) ? c.prizes.map((n) => n.toLocaleString()).join(' / ') + ' Bones' : 'None · set Bones for 1st, 2nd and 3rd',
                () => setPrizesFor(prizesFor === c.id ? null : c.id),
              )}
            {prizesFor === c.id && !ended && (
              <GlobalPrizesPanel
                challengeId={c.id}
                prizes={c.prizes}
                onCancel={() => setPrizesFor(null)}
                onSaved={() => {
                  setPrizesFor(null);
                  loadGlobal();
                }}
              />
            )}
            {c.sponsor?.sponsorId &&
              globalAction('report', `${c.sponsor.name}’s report`, c.sponsor.url ? sponsorClicksLine(sponsorClicks.get(c.id)) : null, () =>
                openSponsorReport(c.sponsor!.sponsorId!),
              )}
            {canToggleMove(c)
              ? globalAction(
                  'move',
                  c.countsMove ? 'Counts Move points' : 'Steps only',
                  c.countsMove ? 'Change to steps only' : 'Change to Move points',
                  () => toggleCountsMove(c),
                )
              : globalAction('move', c.countsMove ? 'Counts Move points' : 'Steps only', 'Locked: people have joined', () => {}, <View />)}
            {globalAction('page', 'Open the challenge page', ended ? 'The results, as players see them' : 'What players see', () =>
              navigation.navigate('ChallengeDetail', { challengeId: c.id }),
            )}
            {globalAction('again', 'Run it again', 'New Global filled in from this one, no sponsor', () => runGlobalAgain(c))}
            <View style={styles.globalDanger}>
              {phase === 'live' && (
                <View style={{ flex: 1 }}>
                  <Button label="End it today" variant="secondary" small onPress={() => confirmEndEarly(c)} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Button label="Take it down" variant="secondary" small onPress={() => confirmTakeDown(c)} />
              </View>
            </View>
          </View>
    );
  };

  const [hunterInput, setHunterInput] = useState(globalLabels.hunter);
  const [huntedInput, setHuntedInput] = useState(globalLabels.hunted);
  const [zombieInput, setZombieInput] = useState(globalLabels.zombie);
  const [savingLabels, setSavingLabels] = useState(false);
  const [labelsError, setLabelsError] = useState<string | null>(null);
  const [labelsSaved, setLabelsSaved] = useState(false);

  useEffect(() => {
    setHunterInput(globalLabels.hunter);
    setHuntedInput(globalLabels.hunted);
    setZombieInput(globalLabels.zombie);
  }, [globalLabels]);

  useFocusEffect(
    useCallback(() => {
      if (!user?.isAdmin) return;
      getHuntLabels()
        .then(setGlobalLabels)
        .catch(() => {
          // Same "quietly stay on whatever's already showing" convention
          // as LabelsContext's own refresh().
        });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.isAdmin]),
  );

  // How long a saved banner stays up from the moment it's saved — not a
  // scheduling tool (see 0050_app_banner.sql's own comment), just "for
  // this long from now." null means no expiry at all.
  const BANNER_DURATIONS: { label: string; ms: number | null }[] = [
    { label: '1 hour', ms: 60 * 60 * 1000 },
    { label: '6 hours', ms: 6 * 60 * 60 * 1000 },
    { label: '1 day', ms: 24 * 60 * 60 * 1000 },
    { label: '3 days', ms: 3 * 24 * 60 * 60 * 1000 },
    { label: '1 week', ms: 7 * 24 * 60 * 60 * 1000 },
    { label: 'No expiry', ms: null },
  ];

  const [currentBanner, setCurrentBanner] = useState<AppBanner | null>(null);
  const [bannerMessage, setBannerMessage] = useState('');
  const [bannerEnabled, setBannerEnabled] = useState(false);
  const [bannerDurationIdx, setBannerDurationIdx] = useState(2); // '1 day'
  const [savingBanner, setSavingBanner] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSaved, setBannerSaved] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user?.isAdmin) return;
      getAppBanner()
        .then((b) => {
          setCurrentBanner(b);
          setBannerMessage(b.message);
          setBannerEnabled(b.enabled);
        })
        .catch(() => {
          // Same "quietly stay on whatever's already showing" convention
          // as this screen's own Chase labels load.
        });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.isAdmin]),
  );

  const saveBanner = async () => {
    const message = bannerMessage.trim();
    if (!message) {
      setBannerError('The banner needs some text.');
      return;
    }
    setBannerError(null);
    setBannerSaved(false);
    setSavingBanner(true);
    try {
      const ms = BANNER_DURATIONS[bannerDurationIdx].ms;
      const expiresAt = ms === null ? null : new Date(Date.now() + ms).toISOString();
      await setAppBanner({ message, enabled: bannerEnabled, expiresAt });
      const updated = await getAppBanner();
      setCurrentBanner(updated);
      setBannerSaved(true);
    } catch (e) {
      setBannerError(e instanceof Error ? e.message : 'Could not save that — try again.');
    } finally {
      setSavingBanner(false);
    }
  };

  const submitLabels = async (next: { hunter: string; hunted: string; zombie: string }) => {
    const hunter = next.hunter.trim();
    const hunted = next.hunted.trim();
    const zombie = next.zombie.trim();
    if (!hunter || !hunted || !zombie) {
      setLabelsError('All three labels need at least one character.');
      return;
    }
    setLabelsError(null);
    setLabelsSaved(false);
    setSavingLabels(true);
    try {
      await setHuntLabels({ hunter, hunted, zombie });
      setGlobalLabels({ hunter, hunted, zombie });
      await refreshEffectiveLabels();
      setLabelsSaved(true);
    } catch (e) {
      setLabelsError(e instanceof Error ? e.message : 'Could not save that — try again.');
    } finally {
      setSavingLabels(false);
    }
  };

  // Which challenge kinds require Bones earned through play to unlock in
  // CreateScreen's picker, and how much (challenge_unlock_gates,
  // 0067_challenge_unlock_gates.sql). savedGates is what the server last
  // confirmed; gatedKinds/gateBonesInput are this card's own draft,
  // diffed against savedGates on Save rather than writing on every
  // toggle — same "edit freely, one Save button" shape as Chase labels
  // and the banner above.
  const [savedGates, setSavedGates] = useState<ChallengeUnlockGates>({});
  const [gatedKinds, setGatedKinds] = useState<Set<ChallengeKind>>(new Set());
  const [gateBonesInput, setGateBonesInput] = useState<Record<ChallengeKind, string>>(
    () => Object.fromEntries(CHALLENGE_TYPES.map((t) => [t.id, ''])) as Record<ChallengeKind, string>,
  );
  const [savingGates, setSavingGates] = useState(false);
  const [gatesError, setGatesError] = useState<string | null>(null);
  const [gatesSaved, setGatesSaved] = useState(false);

  const applyLoadedGates = (gates: ChallengeUnlockGates) => {
    setSavedGates(gates);
    setGatedKinds(new Set(Object.keys(gates) as ChallengeKind[]));
    setGateBonesInput(
      Object.fromEntries(
        CHALLENGE_TYPES.map((t) => [t.id, gates[t.id] !== undefined ? String(gates[t.id]) : '']),
      ) as Record<ChallengeKind, string>,
    );
  };

  useFocusEffect(
    useCallback(() => {
      if (!user?.isAdmin) return;
      listChallengeUnlockGates()
        .then(applyLoadedGates)
        .catch(() => {
          // Same "quietly stay on whatever's already showing" convention
          // as this screen's other real-data fetches.
        });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.isAdmin]),
  );

  const toggleGateKind = (kind: ChallengeKind) => {
    setGatesSaved(false);
    setGatedKinds((cur) => {
      const next = new Set(cur);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  const saveGates = async () => {
    setGatesError(null);
    setGatesSaved(false);
    const toSet: [ChallengeKind, number][] = [];
    const toRemove: ChallengeKind[] = [];
    for (const t of CHALLENGE_TYPES) {
      const isGated = gatedKinds.has(t.id);
      const wasGated = savedGates[t.id] !== undefined;
      if (isGated) {
        const n = Number(gateBonesInput[t.id]);
        if (!Number.isFinite(n) || n <= 0) {
          setGatesError(`Enter a positive Bones amount for ${t.id === 'hunt' ? huntKindName() : t.name}.`);
          return;
        }
        if (!wasGated || savedGates[t.id] !== n) toSet.push([t.id, n]);
      } else if (wasGated) {
        toRemove.push(t.id);
      }
    }
    setSavingGates(true);
    try {
      await Promise.all([
        ...toSet.map(([kind, bones]) => setChallengeUnlockGate(kind, bones)),
        ...toRemove.map((kind) => removeChallengeUnlockGate(kind)),
      ]);
      const updated = await listChallengeUnlockGates();
      applyLoadedGates(updated);
      setGatesSaved(true);
    } catch (e) {
      setGatesError(e instanceof Error ? e.message : 'Could not save that — try again.');
    } finally {
      setSavingGates(false);
    }
  };

  // The daily open bonus amounts (daily_bonus_config, 0070_daily_bonus.sql)
  // — takes effect on everyone's next claim, no code change or OTA.
  const [bonusDailyInput, setBonusDailyInput] = useState('');
  const [bonusWeeklyInput, setBonusWeeklyInput] = useState('');
  const [savingBonus, setSavingBonus] = useState(false);
  const [bonusError, setBonusError] = useState<string | null>(null);
  const [bonusSaved, setBonusSaved] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user?.isAdmin) return;
      getDailyBonusConfig()
        .then((c) => {
          setBonusDailyInput(String(c.dailyBones));
          setBonusWeeklyInput(String(c.weeklyBones));
        })
        .catch(() => {
          // Same "quietly stay on whatever's already showing" convention
          // as this screen's other real-data fetches.
        });
    }, [user?.isAdmin]),
  );

  const saveBonus = async () => {
    const dailyBones = Number(bonusDailyInput);
    const weeklyBones = Number(bonusWeeklyInput);
    if (!Number.isInteger(dailyBones) || dailyBones < 1 || !Number.isInteger(weeklyBones) || weeklyBones < 1) {
      setBonusError('Both amounts need to be whole numbers of at least 1.');
      return;
    }
    setBonusError(null);
    setBonusSaved(false);
    setSavingBonus(true);
    try {
      await setDailyBonusConfig({ dailyBones, weeklyBones });
      setBonusSaved(true);
    } catch (e) {
      setBonusError(e instanceof Error ? e.message : 'Could not save that — try again.');
    } finally {
      setSavingBonus(false);
    }
  };

  // What hitting your goals pays (goal_reward_config,
  // 0099_goal_streaks.sql): the same kind of form as the daily bonus.
  const [goalDayInput, setGoalDayInput] = useState('');
  const [goalStreakInput, setGoalStreakInput] = useState('');
  const [goalWeekInput, setGoalWeekInput] = useState('');
  const [shieldInput, setShieldInput] = useState('');
  const [savingGoalRewards, setSavingGoalRewards] = useState(false);
  const [goalRewardsError, setGoalRewardsError] = useState<string | null>(null);
  const [goalRewardsSaved, setGoalRewardsSaved] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user?.isAdmin) return;
      getGoalRewardConfig()
        .then((c) => {
          setGoalDayInput(String(c.dayBones));
          setGoalStreakInput(String(c.streakBones));
          setGoalWeekInput(String(c.weekBones));
          setShieldInput(String(c.shieldBones));
        })
        .catch(() => {});
    }, [user?.isAdmin]),
  );

  const saveGoalRewards = async () => {
    const amounts = [goalDayInput, goalStreakInput, goalWeekInput, shieldInput].map(Number);
    if (amounts.some((n) => !Number.isInteger(n) || n < 1)) {
      setGoalRewardsError('All four amounts need to be whole numbers of at least 1.');
      return;
    }
    const [dayBones, streakBones, weekBones, shieldBones] = amounts;
    setGoalRewardsError(null);
    setGoalRewardsSaved(false);
    setSavingGoalRewards(true);
    try {
      await setGoalRewardConfig({ dayBones, streakBones, weekBones, shieldBones });
      setGoalRewardsSaved(true);
    } catch (e) {
      setGoalRewardsError(e instanceof Error ? e.message : 'Could not save that — try again.');
    } finally {
      setSavingGoalRewards(false);
    }
  };

  const bannerLive =
    currentBanner?.enabled && (!currentBanner.expiresAt || new Date(currentBanner.expiresAt).getTime() > Date.now());
  const needs: { text: string; action: string; good?: boolean; urgent?: boolean; onPress: () => void }[] = [];
  const openPill = (t: AdminTab, p: string) => {
    chooseTab(t);
    choosePill(t, p);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };
  // Miles days the check cut or flagged, waiting on a decision (0526), the day
  // they happen, so nobody has to remember to look.
  if (milesOpen > 0) {
    needs.push({
      text: `${milesOpen} ${milesOpen === 1 ? 'day' : 'days'} of miles waiting on you (the miles check)`,
      action: 'Review',
      urgent: true,
      onPress: () => openPill('people', 'safety'),
    });
  }
  if (reportCount > 0) {
    needs.push({
      text: `${reportCount} reported ${reportCount === 1 ? 'message' : 'messages'}`,
      action: 'Review',
      urgent: true,
      onPress: () => openPill('people', 'safety'),
    });
  }
  if (communityQueue > 0) {
    needs.push({
      text: `${communityQueue} community ${communityQueue === 1 ? 'challenge' : 'challenges'} waiting, paused or reported`,
      action: 'Look',
      onPress: () => openPill('games', 'running'),
    });
  }
  if (behindCount > 0) {
    needs.push({
      text: `${behindCount} ${behindCount === 1 ? 'person' : 'people'} not on the latest code`,
      action: 'Versions',
      onPress: () => {
        openPill('people', 'phones');
        setVersionsOpen(true);
        if (versionsY !== null) scrollRef.current?.scrollTo({ y: Math.max(0, versionsY - 12), animated: true });
      },
    });
  }
  // A sponsor's game or Global ended and no report has gone since (0370).
  for (const r of sponsorIndex ?? []) {
    if (!r.due) continue;
    needs.push({
      text: `${r.name}: ${r.due.name} ended ${dateWords(r.due.endedAt)}. Send their report`,
      action: 'Report',
      onPress: () => openSponsorReport(r.id),
    });
  }
  // An invoice unpaid 30 days on (0371).
  for (const o of sponsorMoney?.owedList ?? []) {
    if (o.status !== 'invoiced' || (o.days ?? 0) <= 30) continue;
    needs.push({
      text: `${o.sponsor} owes ${money(o.amount, sponsorMoney?.currency)} for ${o.item}, invoiced ${o.days} days ago`,
      action: 'Finances',
      onPress: () => navigation.navigate('SponsorFinance'),
    });
  }
  // A Global's sponsor prizes short of codes, once it ends or within 3 days (0391).
  for (const g of prizesDue(sponsorPrizes)) {
    needs.push({
      text: g.given
        ? `${g.name}: ${g.short} ${g.short === 1 ? 'winner is' : 'winners are'} waiting for a sponsor prize code`
        : `${g.name} ends soon and needs ${g.short} more sponsor prize ${g.short === 1 ? 'code' : 'codes'}`,
      action: 'Codes',
      onPress: () => {
        chooseTab('publish');
        choosePublishTab('challenges');
      },
    });
  }
  if (bannerLive && currentBanner) {
    needs.push({
      text: currentBanner.expiresAt
        ? `Home banner live until ${new Date(currentBanner.expiresAt).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
        : 'Home banner live, no end',
      action: 'Edit',
      good: true,
      onPress: () => {
        chooseTab('publish');
        choosePublishTab('banner');
      },
    });
  }

  const gatedList = CHALLENGE_TYPES.filter((t) => savedGates[t.id] !== undefined);
  const unlocksSummary =
    gatedList.length === 0
      ? 'Nothing gated'
      : gatedList
          .map((t) => `${t.id === 'hunt' ? huntKindName() : t.name} at ${savedGates[t.id]}`)
          .join(', ');

  // The pane beside the list on a computer: the open Global (W1), or a fold
  // opened from the grid (W2), drawn into `detailNode` by AdminFold.
  const paneGlobal =
    wide && !searching && tab === 'publish' && publishTab === 'challenges' && openGlobal
      ? (globalChallenges ?? []).find((c) => c.id === openGlobal) ?? null
      : null;
  const paneOpen = !!paneGlobal || !!openKey;

  const sectionTitle =
    PILLS[tab]
      ? `${TAB_LABEL[tab]} · ${pillLabel(tab, pillOf(tab)) ?? ''}`
      : tab === 'publish'
        ? `Publish · ${PUBLISH_LABEL[publishTab]}`
        : TAB_LABEL[tab];

  const clearSearch = () => {
    setAdminQuery('');
    setOpenKey(null);
  };
  const goPlace = (p: SearchPlace) => {
    clearSearch();
    chooseTab(p.tab);
    if (p.pill) choosePill(p.tab, p.pill);
    if (p.publish) choosePublishTab(p.publish);
    if (p.hgame) chooseHgamePill(p.hgame);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const adminSearchBox = user?.isAdmin ? (
    <TextField
      label=""
      icon={<MagnifyingGlassIcon size={18} color={withAlpha(colors.text, 0.55)} />}
      placeholder="Search Admin: a card, a game, a person"
      value={adminQuery}
      onChangeText={(v) => {
        setAdminQuery(v);
        setOpenKey(null);
      }}
      autoCorrect={false}
      autoCapitalize="none"
      returnKeyType="search"
      accessibilityLabel="Search all of Admin"
    />
  ) : null;

  const resultRow = (key: string, title: string, line: string, onPress: () => void, icon?: React.ReactNode) => (
    <Pressable key={key} onPress={onPress} style={styles.resultRow} accessibilityRole="button" accessibilityLabel={`${title}. ${line}`}>
      {icon ?? null}
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.globalName} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.footNote} numberOfLines={1}>
          {line}
        </Text>
      </View>
      <CaretRightIcon size={14} color={withAlpha(colors.text, 0.45)} />
    </Pressable>
  );

  const searchResults = (() => {
    if (!searching) return null;
    const q = adminQuery;
    const places = SEARCH_PLACES.filter((p) => adminMatches(q, p.label, p.words, placeWhere(p)));
    const tabs: { label: string; go: () => void; where: string }[] = [];
    for (const t of ADMIN_TABS)
      if (adminMatches(q, TAB_LABEL[t])) tabs.push({ label: TAB_LABEL[t], where: 'Admin tab', go: () => goPlace({ label: '', tab: t }) });
    for (const t of ADMIN_TABS)
      for (const p of PILLS[t] ?? [])
        if (adminMatches(q, p.label)) tabs.push({ label: p.label, where: TAB_LABEL[t], go: () => goPlace({ label: '', tab: t, pill: p.id }) });
    for (const pt of PUBLISH_TABS)
      if (adminMatches(q, PUBLISH_LABEL[pt]))
        tabs.push({ label: PUBLISH_LABEL[pt], where: 'Publish', go: () => goPlace({ label: '', tab: 'publish', publish: pt }) });
    // A subtab and a card of the same name (Sponsors) show once.
    const placeNames = new Set(places.map((p) => p.label));
    const tabsShown = tabs.filter((t) => !placeNames.has(t.label));
    const globals = globalSorted.filter((c) => matchesGlobal(c, q, gameName(c.kind))).slice(0, 8);
    const sponsors = (searchSponsors ?? []).filter((x) => adminMatches(q, x.name)).slice(0, 6);
    const cards = Object.values(matchCounts).reduce((a, b) => a + b, 0);
    const nothing = !places.length && !tabsShown.length && !globals.length && !sponsors.length && !searchPeople.length && cards === 0;
    return (
      <View style={{ gap: 12 }}>
        {(places.length > 0 || tabsShown.length > 0) && (
          <Card style={styles.resultCard} elevated={false}>
            <Text style={styles.globalSection}>IN ADMIN</Text>
            {tabsShown.map((t) => resultRow(`tab:${t.where}:${t.label}`, t.label, t.where, t.go))}
            {places.map((p) => resultRow(`place:${p.label}`, p.label, placeWhere(p), () => goPlace(p)))}
          </Card>
        )}
        {globals.length > 0 && (
          <Card style={styles.resultCard} elevated={false}>
            <Text style={styles.globalSection}>GLOBAL CHALLENGES</Text>
            {globals.map((c) => {
              const KindIcon = CHALLENGE_KIND_ICON[c.kind] ?? DEFAULT_CHALLENGE_ICON;
              const phase = globalPhase(c);
              return resultRow(
                `g:${c.id}`,
                c.name,
                `${phase === 'live' ? 'Live' : phase === 'soon' ? 'Starting soon' : 'Ended'} · ${globalDayLine(c)} · ${c.participantCount} ${phase === 'ended' ? 'played' : 'in'}`,
                () => {
                  clearSearch();
                  chooseTab('publish');
                  choosePublishTab('challenges');
                  setGlobalQuery('');
                  setGlobalView(phase);
                  setOpenGlobal(c.id);
                },
                <View style={styles.globalIcon}>
                  <KindIcon size={16} color={withAlpha(colors.text, 0.8)} />
                </View>,
              );
            })}
          </Card>
        )}
        {sponsors.length > 0 && (
          <Card style={styles.resultCard} elevated={false}>
            <Text style={styles.globalSection}>SPONSORS</Text>
            {sponsors.map((x) => resultRow(`s:${x.id}`, x.name, 'Their report: every game and Global, and what they paid', () => openSponsorReport(x.id)))}
          </Card>
        )}
        {searchPeople.length > 0 && (
          <Card style={styles.resultCard} elevated={false}>
            <Text style={styles.globalSection}>PEOPLE</Text>
            {searchPeople.map((u) =>
              resultRow(`u:${u.id}`, u.displayName + (u.isAdmin ? ' · Admin' : ''), u.email ?? activeAgo(u.lastActiveAt), () => onOpenUser(u)),
            )}
          </Card>
        )}
        {cards > 0 && <Text style={styles.globalSection}>CARDS</Text>}
        {nothing && <Text style={styles.footNote}>Nothing in Admin matches that.</Text>}
      </View>
    );
  })();

  // The sidebar on a computer (W1): the five tabs, and the one you're on's own.
  const sideItem = (key: string, label: string, on: boolean, onPress: () => void, sub?: boolean, badge?: number) => (
    <Pressable
      key={key}
      onPress={onPress}
      style={[sub ? styles.sideSub : styles.sideItem, on && !sub && styles.sideItemOn]}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
    >
      <Text style={[sub ? styles.sideSubText : styles.sideText, on && (sub ? styles.sideSubTextOn : styles.sideTextOn)]} numberOfLines={1}>
        {label}
      </Text>
      {!!badge && (
        <View style={styles.sideBadge}>
          <Text style={styles.sideBadgeText}>{badge}</Text>
        </View>
      )}
    </Pressable>
  );
  const statusBadge = needs.filter((n) => !n.good).length;
  // The counts on a tab and its pill: what's waiting there.
  const safetyBadge = milesOpen + reportCount;
  const pillBadge = (t: AdminTab, p: string): number | undefined =>
    t === 'people' && p === 'safety' ? safetyBadge || undefined : t === 'games' && p === 'running' ? communityQueue || undefined : undefined;
  const tabBadge = (t: AdminTab): number | undefined =>
    t === 'home' ? statusBadge || undefined : t === 'people' ? safetyBadge || undefined : t === 'games' ? communityQueue || undefined : undefined;
  const pillTabs = (t: AdminTab) => (PILLS[t] ?? []).map((p) => ({ id: p.id, label: p.label, badge: pillBadge(t, p.id) }));
  const sidebar = (
    <View style={styles.sidebar}>
      <Text style={styles.sideBrand}>Hound Admin</Text>
      {ADMIN_TABS.map((t) => (
        <React.Fragment key={t}>
          {sideItem(
            t,
            TAB_LABEL[t],
            !searching && tab === t,
            () => {
              clearSearch();
              chooseTab(t);
            },
            false,
            tabBadge(t),
          )}
          {!searching && tab === t && PILLS[t] && (
            <View style={styles.sideSubs}>
              {PILLS[t]!.map((p) => sideItem(`p:${t}:${p.id}`, p.label, pillOf(t) === p.id, () => choosePill(t, p.id), true, pillBadge(t, p.id)))}
            </View>
          )}
          {!searching && tab === t && t === 'publish' && (
            <View style={styles.sideSubs}>
              {PUBLISH_TABS.map((pt) => sideItem(`p:${pt}`, PUBLISH_LABEL[pt], publishTab === pt, () => choosePublishTab(pt), true))}
            </View>
          )}
        </React.Fragment>
      ))}
      <View style={{ flex: 1 }} />
      <Pressable onPress={onBack} style={styles.sideBack} accessibilityRole="button">
        <Text style={styles.sideSubText}>← Back to Hound</Text>
      </Pressable>
    </View>
  );

  const body = (
  <>
        {!user?.isAdmin ? (
          <Text style={styles.footNote}>This page is for admins only.</Text>
        ) : (
          <>
            {wide && (
              <View style={styles.wideHead}>
                <Text style={[text.h2, { flex: 1 }]} numberOfLines={1}>
                  {searching ? 'Search' : sectionTitle}
                </Text>
              </View>
            )}
            {adminSearchBox}
            {searching && searchResults}
            {!wide && !searching && (
            <AdminTabs
              tabs={ADMIN_TABS.map((t) => ({ id: t, label: TAB_LABEL[t], badge: tabBadge(t) }))}
              value={tab}
              onChange={chooseTab}
              wrap
            />
            )}

            {tab === 'home' && !searching && (
              <>
                <Card style={{ gap: 6 }} elevated={false}>
                  <Text style={text.h4}>Needs you</Text>
                  {needs.length === 0 ? (
                    <Text style={styles.footNote}>All clear.</Text>
                  ) : (
                    needs.map((n, i) => (
                      <Pressable
                        key={n.text}
                        onPress={n.onPress}
                        style={[styles.needRow, i > 0 && styles.needDivider]}
                        accessibilityRole="button"
                      >
                        <View style={[styles.needDot, { backgroundColor: n.good ? colors.green : n.urgent ? URGENT : colors.amber }]} />
                        <Text style={styles.needText}>{n.text}</Text>
                        <Text style={styles.needGo}>{n.action} ›</Text>
                      </Pressable>
                    ))
                  )}
                </Card>
                <EngagementAdminCard onOpenUser={onOpenUser} />
              </>
            )}

            {!wide && !searching && PILLS[tab] && (
              <AdminTabs tabs={pillTabs(tab)} value={pillOf(tab)} onChange={(p) => choosePill(tab, p)} wrap />
            )}
            {(searching || at('people', 'directory')) && (
              <AdminGrid group="People · Directory">
                {!searching && (
                  <>
                  <Card style={{ gap: 12 }} elevated={false}>
                    <View style={styles.directoryHeader}>
                      <Text style={text.h4}>User directory</Text>
                      {totalUsers !== null && <Text style={styles.footNote}>{totalUsers} registered</Text>}
                    </View>
                    <TextField
                      label="Search"
                      value={query}
                      onChangeText={setQuery}
                      placeholder="Name or email"
                      icon={<MagnifyingGlassIcon size={16} color={withAlpha(colors.text, 0.5)} />}
                      autoCapitalize="none"
                    />
                    <UserActivityTiles counts={activityCounts} active={activeFilter} onPick={pickActive} searching={!!query.trim()} />
                    {searchError && <Text style={styles.loadError}>{searchError}</Text>}
                    {dirSearching && results.length === 0 ? (
                      <ActivityIndicator color={colors.accent} />
                    ) : results.length === 0 ? (
                      <Text style={styles.footNote}>
                        {activeFilter === 'all' ? 'No users match that search.' : 'Nobody here right now.'}
                      </Text>
                    ) : (
                      // Fixed to roughly 10 rows tall so a long directory doesn't
                      // push the rest of this screen's cards further and
                      // further down — scroll within the box to see the rest,
                      // and the next page loads as you near the end (0232).
                      <ScrollView
                        style={styles.directoryScroll}
                        nestedScrollEnabled
                        scrollEventThrottle={100}
                        onScroll={(e) => {
                          const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
                          if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 240) loadMoreUsers();
                        }}
                      >
                        {results.map((u) => (
                          <Pressable key={u.id} onPress={() => onOpenUser(u)} style={styles.userRow}>
                            <Avatar
                              initials={u.displayInitials}
                              tint={TINT_A}
                              size={34}
                              fontSize={12}
                              frameId={u.frameId}
                              backgroundId={u.backgroundId}
                              iconId={u.iconId}
                            />
                            <View style={{ flex: 1, gap: 1 }}>
                              <Text style={styles.userName}>
                                {u.displayName}
                                {u.isAdmin ? ' · Admin' : ''}
                              </Text>
                              <Text style={styles.footNote} numberOfLines={1}>
                                {u.email}
                              </Text>
                              <Text style={styles.footNote}>{activeAgo(u.lastActiveAt)}</Text>
                            </View>
                            <CaretRightIcon size={14} color={withAlpha(colors.text, 0.4)} />
                          </Pressable>
                        ))}
                        {moreUsers && (
                          <Pressable onPress={loadMoreUsers} style={styles.moreUsers} accessibilityRole="button">
                            <Text style={styles.moreUsersText}>Show more</Text>
                          </Pressable>
                        )}
                      </ScrollView>
                    )}
                  </Card>
  
                  <Pressable onPress={onOpenOrgs} accessibilityRole="button">
                    <Card style={styles.linkRow} elevated={false}>
                      <HandshakeIcon size={18} color={colors.accent} />
                      <Text style={styles.linkTitle}>Organizations</Text>
                      <Text style={styles.linkSummary} numberOfLines={1}>
                        Members, roles and labels
                      </Text>
                      <CaretRightIcon size={14} color={withAlpha(colors.text, 0.45)} />
                    </Card>
                  </Pressable>
                  </>
                )}
                  <AdminFold title="Admins" summary={adminsLine ?? 'Who has admin, and pausing or removing it'} words="admin pause remove resume owner access">
                    <AdminsAdminCard onLoaded={(o) => setAdminsLine(adminsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Everyone’s first friend" summary={firstFriendLine ?? 'Every new account’s first friend, and which friends are real'} words="default friend real friends automatic steve">
                    <FirstFriendAdminCard onLoaded={(o) => setFirstFriendLine(firstFriendSummary(o))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('people', 'growth')) && (
              <AdminGrid group="People · Growth">
                  <AdminFold title="Return rates" summary={returnLine ?? 'Of who joined, how many came back on day 1, 7 and 30'} words="retention cohort day 1 day 7 day 30 came back return churn d1 d7 d30">
                    <ReturnRatesAdminCard onOpenUser={onOpenUser} onLoaded={(o) => setReturnLine(returnRatesSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Stopped coming" summary={stoppedLine ?? 'Regulars who went quiet, with their last open'} words="churn quiet lapsed inactive gone left stopped drifted win back">
                    <StoppedComingAdminCard onOpenUser={onOpenUser} onLoaded={(o) => setStoppedLine(stoppedComingSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Where people are" summary={whereLine ?? 'Countries, from each phone’s time zone'}>
                    <WhereAdminCard onChanged={(o) => setWhereLine(whereSummary(o))} />
                  </AdminFold>
                  <AdminFold title="What people use Hound for" summary={usesLine ?? 'The welcome wizard’s checkboxes'}>
                    <UsesAdminCard onChanged={(o) => setUsesLine(usesSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Your first week" summary={starterLine ?? 'The starter path for new accounts'}>
                    <StarterAdminCard onChanged={(o) => setStarterLine(starterSummary(o))} />
                  </AdminFold>
                  <AdminFold title="New users in Global challenges" summary={autoJoinLine ?? 'Auto-joined, played, left'}>
                    <AutoJoinAdminCard onChanged={(o) => setAutoJoinLine(autoJoinSummary(o))} />
                  </AdminFold>
                  <AdminFold
                    title="Invites that survive the install"
                    summary={pasteInviteLine ?? 'Pasted on the welcome screen, or a link tapped signed out'}
                    words="paste invite link clipboard sign up fast lane connected"
                  >
                    <PasteInviteAdminCard onLoaded={(d) => setPasteInviteLine(pasteInviteSummary(d))} />
                  </AdminFold>
                {!searching && <SignupAlertsCard />}
                {!searching && <FindPeopleAdminCard />}
              </AdminGrid>
            )}
            {(searching || at('people', 'inapp')) && (
              <AdminGrid group="People · In the app">
                  <AdminFold title="Time in Hound" summary={timeInLine ?? 'How long people spend in Hound, and where'}>
                    <TimeInAppAdminCard onChanged={(o) => setTimeInLine(timeInAppSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Customize Today" summary={todayLine ?? 'Your day and the extras on Today'}>
                    <TodayAdminCard onChanged={(o) => setTodayLine(todaySummary(o))} />
                  </AdminFold>
                  <AdminFold title="Your games and ring shortcuts" summary={todayGamesLine ?? 'Hide, pin, your own order, hold menus, tours'}>
                    <TodayGamesAdminCard onChanged={(o) => setTodayGamesLine(todayGamesSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Up next" summary={upNextLine ?? 'Play your turns and Quiet this one'}>
                    <UpNextAdminCard onChanged={(o) => setUpNextLine(upNextSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Up next: muting" summary={needsYouLine ?? 'Who mutes it, and for how long'}>
                    <NeedsYouAdminCard onChanged={(o) => setNeedsYouLine(needsYouSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Try this & your hound" summary={tryThisLine ?? 'Global challenges one at a time, and the hound strip'}>
                    <TryThisAdminCard onChanged={(o) => setTryThisLine(tryThisSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Today as your hound's yard" summary={yardLine ?? 'Who picks the yard, the tour, what they tap'}>
                    <YardAdminCard onLoaded={(o) => setYardLine(yardSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Hound streak" summary={houndStreakLine ?? 'One streak: days kept, freezes, the push, Bones'}>
                    <HoundStreakAdminCard onLoaded={(o) => setHoundStreakLine(houndStreakSummary(o))} />
                  </AdminFold>
                  <AdminFold title="2026 in Hound" summary={yearRecapLine ?? 'The year recap: the pop-up, the gift, the card, shares'}>
                    <YearRecapAdminCard onLoaded={(o) => setYearRecapLine(yearRecapSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Ideas for Hound" summary={ideasLine ?? 'What people suggest and heart; approve and label them on Publish → Ideas'}>
                    <IdeasAdminCard part="overview" onLoaded={(o) => setIdeasLine(ideasSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Invites and joining" summary={inviteFlagsLine ?? 'Needs you on Today, the Games count, club flags'}>
                    <InviteFlagsAdminCard onChanged={(o) => setInviteFlagsLine(inviteFlagsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Daily reasons to open Hound" summary={dailyReasonsLine ?? 'The Move board check-in and its pushes'}>
                    <DailyReasonsAdminCard onChanged={(o) => setDailyReasonsLine(dailyReasonsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Move rank" summary={moveRankLine ?? 'The screen behind Today’s Move rank tile'}>
                    <MoveRankAdminCard onChanged={(o) => setMoveRankLine(moveRankSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Holiday themes" summary={holidaySummaryLine ?? 'Decorations on Today'}>
                    <HolidayAdminCard onChanged={(o) => setHolidaySummaryLine(holidaySummary(o))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('people', 'phones')) && (
              <AdminGrid group="People · Phones">
                  <View onLayout={(e) => setVersionsY(e.nativeEvent.layout.y)}>
                  <AdminFold
                    title="App versions"
                    summary={versionsSummary}
                    open={versionsOpen}
                    onOpenChange={setVersionsOpen}
                  >
                    <AppVersionsCard />
                  </AdminFold>
                  </View>
                  <AdminFold title="Health syncs" summary={healthSyncLine ?? 'Refused Health reads and skipped background syncs'} words="steps synced fresh last arrived nudge 6 PM stopped board tag">
                    <HealthSyncAdminCard onLine={setHealthSyncLine} />
                  </AdminFold>
                  <AdminFold title="Not seeing steps" summary={healthZeroLine ?? 'Phones sending 0 steps for days'}>
                    <HealthZeroAdminCard onChanged={(o) => setHealthZeroLine(healthZeroSummary(o))} />
                  </AdminFold>
                  <AdminFold title="App errors" summary={appErrorsLine ?? 'What broke on people\u2019s phones, by message and version'} words="crash crashes bug broken something went wrong stack fatal">
                    <AppErrorsAdminCard onLoaded={(o) => setAppErrorsLine(appErrorsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Apple Watch & widgets" summary={watchSummaryLine ?? 'Hound on the wrist and the home screen'}>
                    <WatchAdminCard />
                  </AdminFold>
                  {/* 1.3.0's new native modules: check each works on this phone. */}
                  <AdminFold title="1.3.0 checks" summary={HAS_3D ? '3D (expo-gl) and the camera’s frame processor' : 'Needs 1.3.0 on this phone'}>
                    {HAS_3D ? (
                      <>
                        <Pressable onPress={onOpenGLCheck} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
                          <Text style={{ color: colors.accentActive, fontSize: 15 }}>3D check: a spinning cube ›</Text>
                        </Pressable>
                        <Pressable onPress={onOpenCameraCheck} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
                          <Text style={{ color: colors.accentActive, fontSize: 15 }}>Camera check: frames for counting reps ›</Text>
                        </Pressable>
                      </>
                    ) : (
                      <Text style={{ color: colors.text, fontSize: 14 }}>This phone&rsquo;s build doesn&rsquo;t have 1.3.0&rsquo;s native modules. Install 1.3.0 to check.</Text>
                    )}
                  </AdminFold>
                  <AdminFold title="Offline mode" summary={offlineLine ?? 'Working without a connection, and syncing after'}>
                    <OfflineAdminCard onChanged={(o) => setOfflineLine(offlineSummary(o))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('people', 'reach')) && (
              <AdminGrid group="People · Reach">
                  <AdminFold title="Push reach" summary="Who pushes can reach">
                    <PushReachCard />
                  </AdminFold>
                  <AdminFold title="Asking for notifications" summary={pushAskLine ?? 'Who pushes reach, and each place Hound asks'}>
                    <PushAskAdminCard onChanged={(o) => setPushAskLine(pushAskSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Emails" summary={emailLine ?? 'What Resend sends, what the rules hold back, bounced addresses'}>
                    <EmailAdminCard onLoaded={(o) => setEmailLine(emailSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Send a push" summary={broadcastLine ?? 'One push to everyone, or an invite to a Global challenge'}>
                    <BroadcastAdminCard onChanged={(o) => setBroadcastLine(broadcastSummary(o))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('people', 'safety')) && (
              <AdminGrid group="People · Safety">
                  <AdminFold title="Miles checks" summary={milesCheckLine ?? 'Miles their steps or workouts don’t explain'} words="fake miles cheat distance cut flagged health connect steps">
                    <MilesCheckAdminCard onChanged={(o) => setMilesCheckLine(milesCheckSummary(o))} onOpenUser={onOpenUser} />
                  </AdminFold>
                  <AdminFold title="Test accounts" summary={testLine ?? 'Google Play’s pre-launch robots, out of the counts'} words="app in review reviewer apple google play store review">
                    <TestAccountsAdminCard onChanged={(t) => setTestLine(testAccountsSummary(t))} />
                  </AdminFold>
                {!searching && <TrashTalkAdminCard part="reports" onReportsChange={setReportCount} />}
                {!searching && <TrashTalkAdminCard part="settings" />}
              </AdminGrid>
            )}
            {!searching && at('games', 'glance') && (
              <GamesGlanceCard onPick={setQuery} />
            )}
            {(searching || at('games', 'running')) && (
              <AdminGrid group="Games · Running now">
                  <AdminFold title="Challenges" summary={challengesSummary ?? 'What’s running, by game'}>
                    <ChallengesAdminCard />
                  </AdminFold>
                  <AdminFold title="Power users" summary={powerLine ?? 'Added to Global challenges, and who stayed'}>
                    <PowerUsersAdminCard onChanged={(o) => setPowerLine(powerSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Globals on Today" words="yard driveway prop try this show hide" summary={yardGlobalsLine ?? 'The Globals offered on Today: seen, tapped, joined'}>
                    <YardGlobalsAdminCard onLoaded={(o) => setYardGlobalsLine(yardGlobalsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Step challenges" summary={stepStoryLine ?? 'The race, rivals, bounties and the finish'}>
                    <StepStoryAdminCard onChanged={(o) => setStepStoryLine(stepStorySummary(o))} />
                  </AdminFold>
                  <AdminFold title="Move races: the chase" summary={chaseLine ?? 'Most steps races in 3D: who picked a chase, catches, holds, Bones'} words="steps race rival tag chase 3D trail">
                    <RaceChaseAdminCard onLoaded={(o) => setChaseLine(chaseSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Walk Around the World" summary={worldLine ?? 'The pack round the globe, laps and records'}>
                    <WorldAdminCard onChanged={(o) => setWorldLine(worldSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Miles challenges" summary={milesLine ?? 'A goal each, and miles added by hand'}>
                    <MilesAdminCard onChanged={(o) => setMilesLine(milesSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Extended distance" summary={extendedLine ?? 'Long miles challenges with goals each: on pace, late joiners, finishers'}>
                    <ExtendedAdminCard onLoaded={(d) => setExtendedLine(extendedSummary(d))} />
                  </AdminFold>
                {!searching && <CommunityAdminCard onQueueChange={setCommunityQueue} />}
              </AdminGrid>
            )}
            {(searching || at('games', 'each')) && (
              <AdminGrid group="Games · Each game">
                  <AdminFold title="3-Point Contest" glance={['threept']} summary={threePtLine ?? 'Rounds, makes, money racks and the sponsor’s deep ball'}>
                    <ThreePtAdminCard onChanged={(o) => setThreePtLine(threePtSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Baseball" summary={baseballSummary ?? 'Games, picks and plays'}>
                    <BaseballAdminCard />
                  </AdminFold>
                  <AdminFold title="Hound Bout" glance={['bout']} summary={boutLine ?? 'Fights, punches, slips and knockdowns'}>
                    <BoutAdminCard onChanged={(o) => setBoutLine(boutSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Breakaway" glance={['breakaway']} summary={bkLine ?? 'Runs, touchdowns and how the tacklers were beaten'}>
                    <BreakawayAdminCard onChanged={(o) => setBkLine(bkSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Bullseye" glance={['bullseye']} summary={bullseyeLine ?? 'Archers, arrows and golds by target, bows, Robin Hoods, balloons'}>
                    <BullseyeAdminCard onChanged={(o) => setBullseyeLine(bullseyeSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Hound Chess" glance={['chess']} summary={chessLine ?? 'Games, the bot, and the puzzle of the day'}>
                    <ChessAdminCard onChanged={(o) => setChessLine(chessSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Hound Craps" glance={['craps']} summary={crapsLine ?? 'Rolls, every bet won and lost, levels and where the chips came from'}>
                    <CrapsAdminCard onChanged={(o) => setCrapsLine(crapsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Cricket" glance={['cricket']} summary={cricketLine ?? 'Matches, and balls batted and bowled by hand'}>
                    <CricketAdminCard onChanged={(o) => setCricketLine(cricketSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Cricket Nets" glance={['nets']} summary={netsLine ?? 'Overs, lessons, Training and who went on to a match'}>
                    <NetsAdminCard onChanged={(o) => setNetsLine(netsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Daily Doors" summary={doorsSummary ?? 'Doors opened and done'}>
                    <DoorsAdminCard />
                  </AdminFold>
                  <AdminFold title="Hound Dunk" glance={['dunk']} summary={dunkLine ?? 'Rounds, each dunk made, the dunk of the day and the sponsor’s car'}>
                    <DunkAdminCard onChanged={(o) => setDunkLine(dunkSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Game of Tag" summary={tagSummary ?? 'Daily chases, tags and head starts'}>
                    <TagAdminCard />
                  </AdminFold>
                  <AdminFold title="Golf" glance={['golf']} summary={golfLine ?? 'Rounds, shots and birdies'}>
                    <GolfAdminCard onChanged={(o) => setGolfLine(golfSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Home Run Derby" glance={['derby']} summary={derbyLine ?? 'Swings, home runs and golden balls'}>
                    <DerbyAdminCard onChanged={(o) => setDerbyLine(derbySummary(o))} />
                  </AdminFold>
                  <AdminFold title="Hoops & H-O-R-S-E" glance={['hoops', 'horse']} summary={hoopsLine ?? 'Games, shots and Bones'}>
                    <HoopsAdminCard onChanged={(o) => setHoopsLine(hoopsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Kennel Lanes" glance={['bowling']} summary={lanesLine ?? 'Games bowled, strikes and the high game'}>
                    <LanesAdminCard onChanged={(o) => setLanesLine(lanesSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Long Shot" glance={['longshot']} summary={longshotLine ?? 'Shooters, rounds and hits by plate, rifles, gold plates'}>
                    <LongShotAdminCard onChanged={(o) => setLongshotLine(longshotSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Pack Wars" summary={packsSummary ?? 'Packs, votes and the map'}>
                    <PacksAdminCard />
                  </AdminFold>
                  <AdminFold title="Paw Slots" glance={['slots']} summary={slotsLine ?? 'Presses, lines and bets, spins bought, Bones paid'}>
                    <SlotsAdminCard onChanged={(o) => setSlotsLine(slotsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Hound Pinball" glance={['pinball']} summary={pinballLine ?? 'Balls played, Jackpots and the replays'}>
                    <PinballAdminCard onChanged={(o) => setPinballLine(pinballSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Punt, Pass & Kick" glance={['football', 'football_run']} summary={footballLine ?? 'Tries, Breakaway runs and touchdowns'}>
                    <FootballAdminCard onChanged={(o) => setFootballLine(footballSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Putt-Putt" glance={['puttputt']} summary={puttLine ?? 'Holes putted, holes in one and the hardest hole'}>
                    <PuttAdminCard onChanged={(o) => setPuttLine(puttSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Ramp Roll" glance={['ramproll']} summary={rampLine ?? 'Balls rolled, 100 pockets and Paw Coins'}>
                    <RampAdminCard onChanged={(o) => setRampLine(rampSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Hound Range" glance={['range']} summary={rangeLine ?? 'Buckets hit, the games, the rings and bays'}>
                    <RangeAdminCard onChanged={(o) => setRangeLine(rangeAdminLine(o))} />
                  </AdminFold>
                  <AdminFold title="Hound Roulette" glance={['roulette']} summary={rouletteLine ?? 'Spins, stakes, Raids and Duels'}>
                    <RouletteAdminCard onChanged={(o) => setRouletteLine(rouletteSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Hound Shootout" glance={['shootout']} summary={shootoutLine ?? 'Kicks, goals and top bins'}>
                    <ShootoutAdminCard onChanged={(o) => setShootoutLine(shootoutSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Title Bout" glance={['title_bout']} summary={titleBoutLine ?? 'The ladder, the title fight, picks and the belt'}>
                    <TitleBoutAdminCard onChanged={(o) => setTitleBoutLine(titleBoutSummary(o))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('games', 'rules')) && (
              <AdminGrid group="Games · Rules">
                  <AdminFold title="Game levels" summary={gameLevelsLine ?? 'Who can start each game, by Hound level'}>
                    <GameLevelsAdminCard onChanged={(o) => setGameLevelsLine(gameLevelsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Game unlocks (Bones)" summary={gameUnlocksLine ?? 'Who has earned each locked game, for when levels are off'}>
                    <ChallengeUnlocksAdminCard />
                  </AdminFold>
                  <AdminFold title="Sports bonuses" summary={sportBonusLine ?? 'Strength workouts and game days in the sports games'}>
                    <SportBonusAdminCard onChanged={(o) => setSportBonusLine(sportBonusSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Who swings in 3D golf" summary={golferLine ?? 'Hound, man or woman, and the skin tones'}>
                    <GolferAdminCard onChanged={(o) => setGolferLine(golferSummary(o))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('games', 'sponsors')) && (
              <AdminGrid group="Games · Sponsors">
                  <AdminFold title="Sponsor reports" summary={
                      sponsorIndex
                        ? `${sponsorReportsSummary(sponsorIndex)}${sponsorMoney && sponsorMoney.totals.booked > 0 ? ` · ${money(sponsorMoney.totals.booked, sponsorMoney.currency)} booked, ${money(sponsorMoney.totals.owed, sponsorMoney.currency)} owed` : ''}`
                        : 'Each sponsor’s games and Globals, with a PDF to send'
                    }>
                    <SponsorReportsCard onChanged={setSponsorIndex} />
                  </AdminFold>
                  <AdminFold title="Sponsor prizes" summary={prizesSummary(sponsorPrizes)}>
                    <SponsorPrizesAdminCard onChanged={setSponsorPrizes} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('fitness', 'move')) && (
              <AdminGrid group="Fitness · Move">
                  <AdminFold title="Move points" summary={moveLine ?? 'Routines, strength logs and every kind of movement'}>
                    <MoveAdminCard onLoaded={(d) => setMoveLine(moveSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Goals" summary="Who sets goals and hits them">
                    <GoalsAdminCard />
                  </AdminFold>
                  <AdminFold title="Water" summary={waterSummary ?? 'Who tracks water'}>
                    <WaterAdminCard />
                  </AdminFold>
                  <AdminFold title="Breathless minutes" summary={breathlessLine ?? 'Hard minutes from heart rate'}>
                    <BreathlessAdminCard onLoaded={(d) => setBreathlessLine(breathlessSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Record & reps" summary={recordLine ?? 'Walks, runs, hikes and rides, and counted reps'}>
                    <RecordRepsAdminCard onLoaded={(d) => setRecordLine(recordRepsSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Workout share card" summary={shareLine ?? 'Sharing a recorded walk or run'} words="share card track sticker photo social instagram">
                    <WorkoutShareAdminCard onLoaded={(d) => setShareLine(workoutShareSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Today's Move card" summary={moveShareLine ?? "Sharing the day from Move's Today card"} words="share card move points resting heart rate breathless">
                    <MoveShareAdminCard onLoaded={(d) => setMoveShareLine(moveShareSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Named workouts" summary={workoutLabelsLine ?? 'What people say an Other from Health was'} words="other what was this name label kind apple health">
                    <WorkoutLabelsAdminCard onLoaded={(d) => setWorkoutLabelsLine(workoutLabelsSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Logged workouts" summary={workoutLogLine ?? 'Workouts logged by hand, for people without a watch'}>
                    <LoggedWorkoutsAdminCard onChanged={(o) => setWorkoutLogLine(workoutLogSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Training for a race" summary={raceLine ?? 'Race plans, their runs, finishers and club race groups'}>
                    <RaceAdminCard onLoaded={(d) => setRaceLine(raceSummary(d))} />
                  </AdminFold>
                  <AdminFold title="AI plan check" summary={raceCheckLine ?? 'Your hound checks race plans, and a Monday check-in'}>
                    <RaceCheckAdminCard onLoaded={(d) => setRaceCheckLine(raceCheckSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Recover" summary={stretchLine ?? 'Stretching: by sport, Just stretch, cool-downs'} words="stretch stretching recovery cool down mobility">
                    <StretchAdminCard onLoaded={(d) => setStretchLine(stretchAdminLine(d))} />
                  </AdminFold>
                  <AdminFold title="Breathe" summary={breathLine ?? 'Calm and Cardio breathing: levels, holds, safety'} words="breathe breathing breath work holds calm cardio nose meditation">
                    <BreatheAdminCard onLoaded={(d) => setBreathLine(breathAdminLine(d))} />
                  </AdminFold>
                  <AdminFold title="Be still" summary={stillLine ?? 'Wind down and sleep: sessions, voices, sounds, timers'} words="be still sleep wind down meditation body scan rain night">
                    <BeStillAdminCard onLoaded={(d) => setStillLine(stillAdminLine(d))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('fitness', 'fasting')) && (
              <AdminGrid group="Fitness · Fasting">
                  <AdminFold title="Fasting" summary={fastingLine ?? 'Who fasts, how long, and together'}>
                    <FastingAdminCard onLoaded={(d) => setFastingLine(fastingSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Fasting streaks" summary={fastingStreakLine ?? 'Milestones, the multiplier and the nudge'}>
                    <FastingStreakAdminCard onLoaded={(d) => setFastingStreakLine(fastingStreakSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Fasting games" summary={fastingGamesLine ?? 'The phase games and Fast Points'}>
                    <FastingGamesAdminCard onLoaded={(d) => setFastingGamesLine(fastingGamesSummary(d))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('fitness', 'together')) && (
              <AdminGrid group="Fitness · Together">
                  <AdminFold title="Together: feed and chats" summary={socialLine ?? 'Friends\' recordings, cheers, comments and chats; sharing and reports'}>
                    <SocialAdminCard onLoaded={(d) => setTogetherLine(socialSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Pair streaks" summary={pairsLine ?? 'Two friends, one goal each a day: pairs, streaks, freezes, pushes'}>
                    <PairAdminCard onLoaded={(o) => setPairsLine(pairsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Weekly leagues" summary={leagueLine ?? 'Leagues of ~30 on Move points, Monday to Sunday: tiers, who moved, pushes'}>
                    <LeagueAdminCard onLoaded={(o) => setLeagueLine(leagueSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Rivalries" summary={rivalriesLine ?? 'Teams against teams: codes, email invites, the fast lane'}>
                    <RivalriesAdminCard
                      onLoaded={(d) => setRivalriesLine(rivalriesSummary(d))}
                      onCreate={() => navigation.navigate('RivalryCreate')}
                      onOpen={(rivalryId) => navigation.navigate('Rivalry', { rivalryId })}
                    />
                  </AdminFold>
                  <AdminFold title="Pack Activities" summary={packFunLine ?? 'Live sessions, Bones and the daily cap'}>
                    <PackFunAdminCard onChanged={(o) => setPackFunLine(packFunSummary(o))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || at('fitness', 'clubs')) && (
              <AdminGrid group="Fitness · Clubs">
                  <AdminFold title="Clubs" summary={clubsSummaryLine ?? 'Run clubs, cycling clubs and who’s in them'}>
                    <ClubsAdminCard onChanged={(o) => setClubsSummaryLine(clubsSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Hound clubs" summary={houndClubsLine ?? 'Clubs open to everyone, like Intermittent Fasting'}>
                    <HoundClubsAdminCard onLoaded={(l) => setHoundClubsLine(houndClubsSummary(l))} />
                  </AdminFold>
                  <AdminFold title="Clubs for games" summary={clubGamesLine ?? 'Sports clubs, their games and the games started for a club'}>
                    <ClubGamesAdminCard onChanged={(o) => setClubGamesLine(clubGamesSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Together tab" summary={clubsTabLine ?? 'Pinned clubs, Something new, Your clubs and new public clubs'}>
                    <ClubsTabAdminCard onChanged={(o) => setClubsTabLine(clubsTabSummary(o))} />
                  </AdminFold>
              </AdminGrid>
            )}
            {(searching || tab === 'hound') && (
              <AdminGrid group="Hound">
                  <AdminFold title="Fetch Trail" glance={['fetch_trail']} summary={fetchLine ?? 'Runs, gear, Golden Bones and the Trail shop'}>
                    <FetchTrailAdminCard onLoaded={(o) => setFetchLine(fetchSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Bone Pile" glance={['bone_pile']} summary={boneLine ?? 'The tile game: players, piles cleared, friends, pack piles'}>
                    <BonePileAdminCard onLoaded={(o) => setBoneLine(boneSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Pup Up" glance={['pup_up']} summary={pupLine ?? 'The merge-tile game: testers, the switch, players'}>
                    <PupUpAdminCard onLoaded={(o) => setPupLine(pupSummary(o))} />
                  </AdminFold>
                  <AdminFold title="The Daily Sniff" glance={['daily_sniff']} summary={sniffLine ?? 'The daily quiz: who reads the paper, scores, the question store'}>
                    <DailySniffAdminCard part="overview" onLoaded={(o) => setSniffLine(sniffSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Meeting your hound" summary={houndIntroLine ?? 'New accounts name and feed their hound after sign-up'} words="name first meal kennel onboarding wizard">
                    <HoundIntroAdminCard onLoaded={(o) => setHoundIntroLine(houndIntroSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Daily play Bones" summary={dailyPlayLine ?? 'Bones for the day’s first Fetch Trail run and Bone Pile pile'}>
                    <DailyPlayAdminCard onLoaded={(o) => setDailyPlayLine(dailyPlaySummary(o))} />
                  </AdminFold>
                  <AdminFold title="Fetch Trail ghosts" summary={ghostLine ?? 'Races against a friend’s run or your own best'}>
                    <FetchGhostAdminCard onLoaded={(o) => setGhostLine(ghostSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Kennel unlocks" summary={kennelUnlocksLine ?? 'Who has reached each level of the Kennel'}>
                    <KennelUnlocksAdminCard />
                  </AdminFold>
                  <AdminFold title="Moon forms" summary={moonLine ?? 'The cut scenes at each new rank'}>
                    <MoonAdminCard onLoaded={(m) => setMoonLine(moonSummary(m))} />
                  </AdminFold>
                  <AdminFold title="Walks" summary={walksSummary ?? 'Walks, finds and the diary'}>
                    <WalksAdminCard />
                  </AdminFold>
                  <AdminFold title="Garden" summary={gardenSummary ?? 'Seeds planted and grown'}>
                    <GardenAdminCard />
                  </AdminFold>
                  <AdminFold title="Growth" summary={growthSummary ?? 'Fitness, traits and birthdays'}>
                    <GrowthAdminCard />
                  </AdminFold>
                  <AdminFold title="Bath time" summary={bathSummary ?? 'Baths played, bubbles and Bones'}>
                    <BathAdminCard />
                  </AdminFold>
                  <AdminFold title="Bath and treats" summary={careSummary ?? 'Baths, and treats baked'}>
                    <CareAdminCard />
                  </AdminFold>
                  <AdminFold title="Inside the house" summary={roomSummary ?? 'Rooms decorated'}>
                    <RoomAdminCard />
                  </AdminFold>
                  <AdminFold title="Together" summary={togetherSummary ?? 'Playdates, walks together, the dog park'}>
                    <TogetherAdminCard />
                  </AdminFold>
                  <AdminFold title="Dog photos" summary={dogPhotosLine ?? 'Dogs as avatars, and reports'}>
                    <DogPhotosAdminCard onChanged={(o) => setDogPhotosLine(dogPhotosSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Prize Counter" summary={prizeLine ?? 'Paw Coins banked and prizes bought'}>
                    <PrizeCounterAdminCard onChanged={(o) => setPrizeLine(prizeCounterSummary(o))} />
                  </AdminFold>
                  <AdminFold title="Shop" summary={shopSummary ?? 'Packs sold and Bones spent'}>
                    <ShopAdminCard />
                  </AdminFold>
                  <AdminFold title="Bones given" summary={bonesGivenLine ?? 'Bones admins gave members'}>
                    <BonesGivenAdminCard />
                  </AdminFold>
              </AdminGrid>
            )}
            {/* Hound Legends, the separate app: its own tab, the card open with its
                pills (players, Paw Coins, levels). Search finds it by SEARCH_PLACES. */}
            {!searching && tab === 'legends' && <HoundGameAdminCard onOpenUser={onOpenUser} pill={hgamePill} onPill={chooseHgamePill} />}
            {(searching || tab === 'settings') && (
              <AdminGrid group="Settings · Server">
                  <AdminFold title="Server speed" summary={serverSpeedLine ?? 'How fast the app\u2019s busiest calls are, against before'}>
                    <ServerSpeedAdminCard onChanged={(d) => setServerSpeedLine(serverSpeedSummary(d))} />
                  </AdminFold>
                  <AdminFold title="Maintenance" summary={maintenanceLine ?? 'Before changing the server'}>
                    <MaintenanceAdminCard onChanged={(o) => setMaintenanceLine(maintenanceSummary(o))} />
                  </AdminFold>
              </AdminGrid>
            )}

            {tab === 'publish' && !searching && (
              <>
                {!wide && (
                <AdminTabs
                  tabs={[
                    { id: 'challenges', label: 'Challenges' },
                    { id: 'sponsors', label: 'Sponsors' },
                    { id: 'daily', label: 'Daily' },
                    { id: 'quiz', label: 'Quiz' },
                    { id: 'ideas', label: 'Ideas' },
                    { id: 'banner', label: 'Banner' },
                  ]}
                  value={publishTab}
                  onChange={choosePublishTab}
                />
                )}
                {/* Daily reasons to open Hound (0359): each part off until turned on here. */}
                {publishTab === 'daily' && <DailyReasonsAdminCard editable />}
                {/* Today as your hound's yard (0441): in Customize Today, and the tour on next open. */}
                {publishTab === 'daily' && <YardAdminCard editable />}
                {/* The Daily Sniff (0455): the switch, the question store, the next papers. */}
                {publishTab === 'quiz' && <DailySniffAdminCard part="publish" />}
                {/* Ideas for Hound (0438): approve, label, reply, ship; the monthly question. */}
                {publishTab === 'ideas' && <IdeasAdminCard part="publish" />}
                {/* Sponsors (0367): each entered once, then put on a game (Fetch Trail, Hound Range) with the game's own dates, spots and extras. */}
                {publishTab === 'sponsors' && <SponsorsCard editable />}
                {publishTab === 'challenges' && (
                <Card style={{ gap: 12 }} elevated={false}>
                  {/* Global challenges (Dec 2026, GA1-GA5 on the design canvas; Steve: "Search functionality, Create
                      new challenge should be on top of the admin screen, not scrolling past 30-40 challenges"):
                      New Global and the search first, then only what's on; ended ones are a chip of their own. */}
                  <View style={styles.directoryHeader}>
                    <Text style={text.h4}>Global challenges</Text>
                    <Button
                      label="New Global"
                      variant="primary"
                      small
                      icon={<PlusIcon size={13} color={colors.accent} />}
                      onPress={onNewGlobalChallenge}
                    />
                  </View>
                  <TextField
                    label=""
                    icon={<MagnifyingGlassIcon size={18} color={withAlpha(colors.text, 0.55)} />}
                    placeholder="Search Globals, live or ended"
                    value={globalQuery}
                    onChangeText={setGlobalQuery}
                    autoCorrect={false}
                    returnKeyType="search"
                    accessibilityLabel="Search Global challenges"
                  />
                  {!globalSearching && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {(
                        [
                          ['live', `Live ${globalCounts.live}`],
                          ['soon', `Starting soon ${globalCounts.soon}`],
                          ['ended', `Ended ${globalCounts.ended}`],
                          ['calendar', 'Calendar'],
                        ] as [GlobalView, string][]
                      ).map(([v, label]) => (
                        <RadioPill key={v} label={label} selected={globalView === v} onPress={() => setGlobalView(v)} />
                      ))}
                    </ScrollView>
                  )}
                  {globalChallenges === null && !globalError ? (
                    <ActivityIndicator color={colors.accent} />
                  ) : globalView === 'calendar' && !globalSearching ? (
                    <GlobalsCalendar
                      list={globalChallenges ?? []}
                      wide={wideAdmin}
                      kindIcon={(c) => {
                        const KindIcon = CHALLENGE_KIND_ICON[c.kind] ?? DEFAULT_CHALLENGE_ICON;
                        return <KindIcon size={14} color={withAlpha(colors.text, 0.7)} />;
                      }}
                      onOpen={(c) => {
                        setGlobalView(globalPhase(c) === 'soon' ? 'soon' : 'live');
                        setOpenGlobal(c.id);
                      }}
                      onRunAgain={runGlobalAgain}
                    />
                  ) : (
                    <View style={globalTwoCol ? styles.globalGrid : undefined}>
                      {globalShown.map((c) => (
                        <View key={c.id} style={globalTwoCol ? styles.globalGridCell : undefined}>
                          {renderGlobal(c)}
                        </View>
                      ))}
                    </View>
                  )}
                  {globalChallenges !== null && globalView !== 'calendar' && globalShown.length === 0 && (
                    <Text style={styles.footNote}>
                      {globalSearching
                        ? 'No Global matches that.'
                        : globalView === 'live'
                          ? 'Nothing on right now.'
                          : globalView === 'soon'
                            ? 'Nothing coming up. Start one with New Global.'
                            : 'None ended yet.'}
                    </Text>
                  )}
                  {!globalSearching && globalView === 'live' && globalCounts.ended > 0 && (
                    <Pressable onPress={() => setGlobalView('ended')} style={styles.globalRow} accessibilityRole="button">
                      <View style={styles.globalIcon}>
                        <ArrowCounterClockwiseIcon size={17} color={withAlpha(colors.text, 0.6)} />
                      </View>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={styles.globalName}>Ended · {globalCounts.ended}</Text>
                        <Text style={styles.footNote}>Run one again, see results</Text>
                      </View>
                      <CaretRightIcon size={15} color={withAlpha(colors.text, 0.45)} />
                    </Pressable>
                  )}
                  {globalError && <Text style={styles.loadError}>{globalError}</Text>}
                </Card>
                )}
                {/* Globals in the yard (0448): up to 3 featured on Today's driveway. Under the list since GA1. */}
                {publishTab === 'challenges' && <YardGlobalsAdminCard editable />}

                {publishTab === 'banner' && (
                <Card style={{ gap: 12 }} elevated={false}>
                  <Text style={text.h4}>Home banner</Text>
                  <AdminNote
                    short="An announcement at the top of everyone’s Today, until it’s dismissed or runs out."
                    more={
                      <>
                        Use {'{version}'} anywhere for the reader&rsquo;s installed version, or wrap the whole message in{' '}
                        {'{if version=X}...{elseif version=Y}...{else}...{/if}'} to show a different message per version
                        (any number of {'{elseif}'} branches, {'{else}'} optional). A condition can check the phone too,
                        and several checks must all hold: {'{if version=1.2.0 platform=ios}'} is iPhones on 1.2.0
                        ({'platform=android'}, and {'!='} for &ldquo;not&rdquo;). Start with {'version='}: a phone without
                        the latest update shows anything else as raw text.
                      </>
                    }
                  />
                  <TextField
                    label="Message"
                    value={bannerMessage}
                    onChangeText={setBannerMessage}
                    placeholder="e.g. Scheduled maintenance Sunday 2-4pm"
                    multiline
                    numberOfLines={3}
                  />
                  <ToggleRow
                    label="Show this banner"
                    note="Visible to every signed-in user"
                    value={bannerEnabled}
                    onChange={setBannerEnabled}
                  />
                  <Text style={styles.footNote}>Visible for, starting now</Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {BANNER_DURATIONS.map((d, i) => (
                      <RadioPill key={d.label} label={d.label} selected={bannerDurationIdx === i} onPress={() => setBannerDurationIdx(i)} />
                    ))}
                  </View>
                  {currentBanner?.enabled && (
                    <Text style={styles.footNote}>
                      Currently live
                      {currentBanner.expiresAt ? ` until ${new Date(currentBanner.expiresAt).toLocaleString()}` : ' (no expiry)'}.
                    </Text>
                  )}
                  {bannerError && <Text style={styles.loadError}>{bannerError}</Text>}
                  {bannerSaved && !bannerError && <Text style={styles.successNote}>Saved.</Text>}
                  <Button
                    label={savingBanner ? 'Saving…' : 'Save'}
                    variant="primary"
                    disabled={savingBanner || !bannerMessage.trim()}
                    onPress={saveBanner}
                  />
                </Card>
                )}

                {publishTab === 'challenges' && (
                <Card style={{ gap: 12 }} elevated={false}>
                  <Text style={text.h4}>Chase labels</Text>
                  <AdminNote
                    short="What a chase’s three roles are called, app-wide."
                    more="This is the default for anyone not in an organization with its own labels; an organization’s own labels are set on its page under People → Organizations."
                  />
                  <TextField label="Chaser" value={hunterInput} onChangeText={setHunterInput} placeholder={DEFAULT_HUNT_LABELS.hunter} />
                  <TextField label="Fox" value={huntedInput} onChangeText={setHuntedInput} placeholder={DEFAULT_HUNT_LABELS.hunted} />
                  <TextField label="Out" value={zombieInput} onChangeText={setZombieInput} placeholder={DEFAULT_HUNT_LABELS.zombie} />
                  {labelsError && <Text style={styles.loadError}>{labelsError}</Text>}
                  {labelsSaved && !labelsError && <Text style={styles.successNote}>Saved — updated everywhere.</Text>}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button
                      label={savingLabels ? 'Saving…' : 'Save'}
                      variant="primary"
                      disabled={savingLabels}
                      onPress={() => submitLabels({ hunter: hunterInput, hunted: huntedInput, zombie: zombieInput })}
                    />
                    <Button label="Reset to default" disabled={savingLabels} onPress={() => submitLabels(DEFAULT_HUNT_LABELS)} />
                  </View>
                </Card>
                )}

              </>
            )}


            {(tab === 'settings' || searching) && (
              <AdminGrid group="Settings · Bones" grid={false}>
                <DeveloperToolsCard />
                <Card style={{ gap: 12 }} elevated={false}>
                  <Text style={text.h4}>Daily bonus</Text>
                  <AdminNote
                    short="What opening the app once a day pays."
                    more="Every 7th day in a row pays the weekly amount instead; missing a day starts the streak over. Changes apply to everyone’s next claim. Daily bonus Bones never count toward challenge unlocks."
                  />
                  <TextField
                    label="Each day"
                    value={bonusDailyInput}
                    onChangeText={(v) => {
                      setBonusDailyInput(v);
                      setBonusSaved(false);
                    }}
                    placeholder="e.g. 1"
                    keyboardType="number-pad"
                  />
                  <TextField
                    label="Every 7th day"
                    value={bonusWeeklyInput}
                    onChangeText={(v) => {
                      setBonusWeeklyInput(v);
                      setBonusSaved(false);
                    }}
                    placeholder="e.g. 25"
                    keyboardType="number-pad"
                  />
                  {bonusError && <Text style={styles.loadError}>{bonusError}</Text>}
                  {bonusSaved && !bonusError && <Text style={styles.successNote}>Saved.</Text>}
                  <Button label={savingBonus ? 'Saving…' : 'Save'} variant="primary" disabled={savingBonus} onPress={saveBonus} />
                </Card>

                <Card style={{ gap: 12 }} elevated={false}>
                  <Text style={text.h4}>Goal rewards</Text>
                  <AdminNote
                    short="What hitting goals pays, and what a Streak Shield costs."
                    more="A goal day is every daily goal done; every 7th goal day in a row pays the streak amount instead. A goal week is every weekly goal done, paid once a week. A Streak Shield covers one missed day. Changes apply to everyone’s next claim. These Bones never count toward challenge unlocks."
                  />
                  {(
                    [
                      ['Each goal day', goalDayInput, setGoalDayInput, 'e.g. 5'],
                      ['Every 7th goal day in a row', goalStreakInput, setGoalStreakInput, 'e.g. 25'],
                      ['Each goal week', goalWeekInput, setGoalWeekInput, 'e.g. 15'],
                      ['Streak Shield price', shieldInput, setShieldInput, 'e.g. 50'],
                    ] as const
                  ).map(([label, value, set, placeholder]) => (
                    <TextField
                      key={label}
                      label={label}
                      value={value}
                      onChangeText={(v) => {
                        set(v);
                        setGoalRewardsSaved(false);
                      }}
                      placeholder={placeholder}
                      keyboardType="number-pad"
                    />
                  ))}
                  {goalRewardsError && <Text style={styles.loadError}>{goalRewardsError}</Text>}
                  {goalRewardsSaved && !goalRewardsError && <Text style={styles.successNote}>Saved.</Text>}
                  <Button
                    label={savingGoalRewards ? 'Saving…' : 'Save'}
                    variant="primary"
                    disabled={savingGoalRewards}
                    onPress={saveGoalRewards}
                  />
                </Card>

                <AdminFold title="Fasting" summary="What a fast, a streak, a pack fast and a phase game pay">
                  <FastingBonesCard />
                </AdminFold>
                <AdminFold title="Move points" summary="Points a minute for each activity, and the cap by hand">
                  <MoveRatesCard />
                </AdminFold>
                <AdminFold title="Rewarded ads" summary="Ads for Bones, with a daily limit">
                  <AdsAdminCard />
                </AdminFold>
                <AdminFold title="Accountability lists" summary="How many items a list can hold">
                  <ChecklistAdminCard />
                  <HoundopolyAdminCard />
                </AdminFold>
                <AdminFold title="Challenge unlocks" summary={unlocksSummary}>
                  <Card style={{ gap: 12 }} elevated={false}>
                    <Text style={text.h4}>Challenge unlocks</Text>
                    <AdminNote
                      short="Gate a challenge kind behind Bones earned by playing."
                      more="New players meet the core loop first and unlock the rest by sticking around. Bought Bones never count toward this. Leave a kind off to keep it always available."
                    />
                    <View style={{ gap: 12 }}>
                      {CHALLENGE_TYPES.filter((t) => t.id !== 'doors' && t.id !== 'packs' && t.id !== 'derby' && t.id !== 'shootout' && t.id !== 'football' && t.id !== 'bowling' && t.id !== 'ramproll' && t.id !== 'puttputt' && t.id !== 'pinball' && t.id !== 'range' && t.id !== 'breakaway' && t.id !== 'nets' && t.id !== 'threept' && t.id !== 'dunk' && t.id !== 'titlebout').map((t) => {
                        const gated = gatedKinds.has(t.id);
                        return (
                          <View key={t.id} style={{ gap: 8 }}>
                            <ToggleRow
                              label={t.id === 'hunt' ? huntKindName() : t.name}
                              note={gated ? 'Gated' : 'Always available'}
                              value={gated}
                              onChange={() => toggleGateKind(t.id)}
                            />
                            {gated && (
                              <TextField
                                label="Bones required"
                                value={gateBonesInput[t.id]}
                                onChangeText={(v) => setGateBonesInput((cur) => ({ ...cur, [t.id]: v }))}
                                placeholder="e.g. 250"
                                keyboardType="number-pad"
                              />
                            )}
                          </View>
                        );
                      })}
                    </View>
                    {gatesError && <Text style={styles.loadError}>{gatesError}</Text>}
                    {gatesSaved && !gatesError && <Text style={styles.successNote}>Saved.</Text>}
                    <Button label={savingGates ? 'Saving…' : 'Save'} variant="primary" disabled={savingGates} onPress={saveGates} />
                  </Card>

                </AdminFold>
              </AdminGrid>
            )}
          </>
        )}
  </>
  );
  // On a computer (W1-W2): the sidebar, the page, and the pane beside it.
  if (wide) {
    return (
      <AdminLayoutProvider value={layout}>
        <SafeAreaView edges={['top']} style={{ flex: 1 }}>
          <View style={styles.wideRow}>
            {user?.isAdmin ? sidebar : null}
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={[styles.container, styles.wideMain]}
              keyboardShouldPersistTaps="handled"
            >
              {!user?.isAdmin && <BackRow label="Back" onBack={onBack} />}
              {body}
            </ScrollView>
            <View style={[styles.pane, !paneOpen && styles.paneHidden]}>
              <ScrollView contentContainerStyle={styles.paneInner} keyboardShouldPersistTaps="handled">
                {paneGlobal && (
                  <View style={{ gap: 12 }}>
                    <View style={styles.paneHead}>
                      <Text style={[text.h4, { flex: 1 }]} numberOfLines={2}>
                        {paneGlobal.name}
                      </Text>
                      <Pressable onPress={closeGlobal} hitSlop={8} style={styles.paneClose} accessibilityRole="button" accessibilityLabel="Close">
                        <XIcon size={16} color={withAlpha(colors.text, 0.7)} />
                      </Pressable>
                    </View>
                    <Text style={styles.footNote}>
                      {globalDayLine(paneGlobal)} · {paneGlobal.participantCount} {globalPhase(paneGlobal) === 'ended' ? 'played' : 'in'}
                      {paneGlobal.countsMove ? ' · Move points' : ''}
                    </Text>
                    {globalPanel(paneGlobal)}
                  </View>
                )}
                <View ref={(n) => setDetailNode(n)} style={{ gap: 12 }} />
              </ScrollView>
            </View>
          </View>
        </SafeAreaView>
      </AdminLayoutProvider>
    );
  }
  return (
    <AdminLayoutProvider value={layout}>
    <SafeAreaView edges={['top']} style={{ flex: 1 }}>
      {/* Lifts the fields above the keyboard (the Find people links sat
          under it), and lets a drag put the keyboard away. */}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.container}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <BackRow label="Back" onBack={onBack} />
        <Text style={text.h2}>Admin</Text>
        {body}
      </ScrollView>
    </SafeAreaView>
    </AdminLayoutProvider>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    container: { padding: 16, gap: 14, paddingBottom: 48 },
    // On a computer (W1-W2).
    wideRow: { flex: 1, flexDirection: 'row' },
    wideMain: { padding: 22, gap: 14 },
    wideHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    sidebar: {
      width: 212,
      paddingVertical: 18,
      paddingHorizontal: 12,
      gap: 3,
      backgroundColor: colors.surface,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: withAlpha(colors.text, 0.12),
    },
    sideBrand: { fontSize: 19, fontFamily: font.headingSemibold, color: colors.text, paddingHorizontal: 8, paddingBottom: 12 },
    sideItem: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 10 },
    sideItemOn: { backgroundColor: withAlpha(colors.accent, 0.16) },
    sideText: { flex: 1, fontSize: 14, fontFamily: font.heading, color: colors.text },
    sideTextOn: { fontFamily: font.headingSemibold, color: colors.accent400 },
    sideSubs: { paddingBottom: 6, gap: 1 },
    sideSub: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingLeft: 20, paddingRight: 10 },
    sideSubText: { flex: 1, fontSize: 13, color: withAlpha(colors.text, 0.6) },
    sideSubTextOn: { fontFamily: font.headingSemibold, color: colors.accent400 },
    sideBadge: { minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: colors.amber, alignItems: 'center', justifyContent: 'center' },
    sideBadgeText: { fontSize: 11, fontFamily: font.headingSemibold, color: '#1b1d29' },
    sideBack: { paddingVertical: 8, paddingHorizontal: 10 },
    pane: {
      width: 480,
      backgroundColor: colors.surface,
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: withAlpha(colors.text, 0.12),
    },
    paneHidden: { display: 'none' },
    paneInner: { padding: 20, gap: 12, paddingBottom: 48 },
    paneHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    paneClose: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    resultCard: { gap: 2 },
    resultRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 48,
      paddingVertical: 6,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: withAlpha(colors.text, 0.08),
    },
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    loadError: { fontSize: 12.5, color: colors.amber },
    successNote: { fontSize: 12.5, color: colors.green },
    directoryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    directoryScroll: { maxHeight: 520 },
    moreUsers: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    moreUsersText: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.accentActive },
    userRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: withAlpha(colors.text, 0.07),
    },
    userName: { fontFamily: font.body, fontSize: 14.5, color: colors.text },
    // Admin's Global challenges (GA1-GA5).
    globalGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    globalGridCell: { width: '49%' },
    globalItem: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.08) },
    globalItemOpen: { borderRadius: 12, borderTopWidth: 0, backgroundColor: withAlpha(colors.accent, 0.06), marginVertical: 4 },
    globalRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 4, minHeight: 52 },
    globalIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.07), alignItems: 'center', justifyContent: 'center' },
    globalName: { fontFamily: font.headingSemibold, fontSize: 14.5, color: colors.text, flexShrink: 1 },
    globalTag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
    globalTagText: { fontFamily: font.headingSemibold, fontSize: 10.5 },
    globalEndedButtons: { flexDirection: 'row', gap: 8, paddingLeft: 48, paddingBottom: 10 },
    globalPanel: { paddingHorizontal: 8, paddingBottom: 10, gap: 2 },
    globalPanelPane: { paddingHorizontal: 0 },
    globalSection: { fontFamily: font.headingSemibold, fontSize: 11, letterSpacing: 0.6, color: withAlpha(colors.text, 0.5), paddingTop: 8, paddingBottom: 2 },
    globalAction: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.07) },
    globalActionTitle: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    globalDanger: { flexDirection: 'row', gap: 8, paddingTop: 12 },
    needRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
    needDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
    needDot: { width: 8, height: 8, borderRadius: 4 },
    needText: { flex: 1, fontSize: 14, color: colors.text },
    needGo: { fontSize: 13, fontFamily: font.heading, color: colors.accent400 },
    linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
    linkTitle: { fontSize: 15, fontFamily: font.heading, color: colors.text },
    linkSummary: { flex: 1, textAlign: 'right', fontSize: 13, color: withAlpha(colors.text, 0.55) },
  });
}

// "42 link taps by 31 people · 38 while it ran", for a sponsored global
// challenge's row.
function sponsorClicksLine(c: SponsorClicks | undefined): string {
  if (!c || c.clicks === 0) return 'No link taps yet';
  const taps = `${c.clicks.toLocaleString()} link ${c.clicks === 1 ? 'tap' : 'taps'} by ${c.people.toLocaleString()} ${c.people === 1 ? 'person' : 'people'}`;
  return c.clicksDuring === c.clicks ? taps : `${taps} · ${c.clicksDuring.toLocaleString()} while it ran`;
}

// The directory's "active 2 h ago" (most recently active first, 0266).
function activeAgo(at: string | null): string {
  if (!at) return 'Never opened the app';
  const min = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000));
  if (min < 2) return 'Active just now';
  if (min < 60) return `Active ${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `Active ${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `Active ${d} ${d === 1 ? 'day' : 'days'} ago`;
  return `Active ${new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
}
