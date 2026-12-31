import { BackRow } from '../components/HomeButton';
import { canCountMove, moveBonusSport } from '../challenges/scoring';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/Text';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import {
  ArrowLeftIcon,
  ArrowsClockwiseIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CircleIcon,
  CubeIcon,
  DevicesIcon,
  GlobeHemisphereWestIcon,
  LockSimpleIcon,
  MagnifyingGlassIcon,
  QrCodeIcon,
  UsersThreeIcon,
  TrophyIcon,
  RobotIcon,
  XIcon,
} from 'phosphor-react-native';
import { THREE_D_KINDS } from '../discover/discoverCatalog';
import { WHAT_NAMES, WHO_NAMES, pickFiltering, pickMatches, type PickFilter, type PickWhat, type PickWho } from '../create/pickFilters';
import { Avatar } from '../components/Avatar';
import { FriendPickList } from '../components/FriendPickList';
import { Button } from '../components/Button';
import { RadioPill } from '../components/Selectable';
import { EXT_POINT_GOALS, extendedSetup, extendedSpan, extendedYear, type ExtendedLength } from '../challenges/extendedApi';
import { SegmentedControl } from '../components/SegmentedControl';
import { TextField } from '../components/TextField';
import { useTheme } from '../theme/ThemeContext';
import { huntKindName } from '../challenges/present';
import { useLabels } from '../labels/LabelsContext';
import { font, TINT_N, withAlpha, type Palette } from '../theme/tokens';
import { CHALLENGE_GROUPS, CHALLENGE_TYPES, GAME_TAGS, type ChallengeKind, type GameTagTone } from '../data/sampleData';
import { CHALLENGE_KIND_ICON } from '../data/challengeIcons';
import { COURSES, courseById, formatMiles } from '../journeys/courses';
import { JourneyMap } from '../journeys/JourneyMap';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { supabaseChallengesProvider } from '../challenges/supabaseChallenges';
import { supabaseFriendsProvider } from '../friends/supabaseFriends';
import type { Friend } from '../friends/types';
import { friendEligible } from '../friends/eligibility';
import { getOrganization } from '../organizations/supabaseOrganizations';
import type { Organization } from '../organizations/types';
import { BOT_FITNESS_LEVELS, BOT_PRESETS, botInitials } from '../challenges/botSimulation';
import type { BingoCardType } from '../challenges/bingo';
import { CARD_COLUMNS, cardSizeForDays, type CardCell, type CardSize } from '../challenges/houndBingo';
import { dealCardPreview } from '../challenges/bingoApi';
import { BingoCardPreview } from '../components/BingoCardPreview';
import { RACE_SCENES, RaceCourse, type RaceScene } from '../components/RaceCourse';
import {
  DEFAULT_TICTACGO_WINDOW_HOURS,
  drawBoard,
  goalById,
  TICTACGO_DIFFICULTIES,
  TICTACGO_DIFFICULTY_DESC,
  TICTACGO_DIFFICULTY_NAME,
  TICTACGO_WINDOW_OPTIONS,
  type TicTacGoDifficulty,
} from '../challenges/tictacgo';
import { setupTicTacGoBoard } from '../challenges/tictacgoApi';
import {
  DEFAULT_RALLY_DAYS,
  DEFAULT_RALLY_SERVE_STEPS,
  DEFAULT_RALLY_WINDOW_HOURS,
  RALLY_SERVE_OPTIONS,
  RALLY_WINDOW_OPTIONS,
  rallyWindowLabel,
  rallyWindowNote,
} from '../challenges/rally';
import { setupRally } from '../challenges/rallyApi';
import {
  DEFAULT_SOCCER_DAYS,
  DEFAULT_SOCCER_SHOT_STEPS,
  SOCCER_MAX_TEAM,
  SOCCER_POSITION_DESC,
  SOCCER_POSITION_NAME,
  SOCCER_POSITIONS,
  SOCCER_SHOT_OPTIONS,
  type SoccerPosition,
} from '../challenges/soccer';
import { setupSoccer, type SoccerSeat } from '../challenges/soccerApi';
import { CRICKET_MAX_SIDE, DEFAULT_CRICKET_DAYS, oversPerInnings } from '../challenges/cricket';
import { setCricketHandsOn, setupCricket, type CricketSeat } from '../challenges/cricketApi';
import { BASEBALL_INNINGS, BASEBALL_MAX_SIDE, DEFAULT_BASEBALL_INNINGS, POSITION_SHORT, positionsFor } from '../challenges/baseball';
import { setupBaseball, type BaseballSeat } from '../challenges/baseballApi';
import { DEFAULT_HOOPS_SHOT_STEPS, HOOPS_MAX_SIDE, HOOPS_SHOT_OPTIONS, HORSE_DAYS, HORSE_LENGTHS, HORSE_SHOTS, HORSE_WORDS, spelled, type HorseWord } from '../challenges/hoops';
import { setupHoops } from '../challenges/hoopsApi';
import { setupHorse } from '../challenges/horseApi';
import { setupBout } from '../challenges/boutApi';
import { setupChess } from '../challenges/chessApi';
import { setupSlots } from '../challenges/slotsApi';
import { setupLongShot, type LongShotMoon, type LongShotPlace } from '../challenges/longshotApi';
import { setupBullseye } from '../challenges/bullseyeApi';
import { BOT_NAME as CHESS_BOT_NAME, type ChessBotLevel } from '../challenges/chess';

// H-O-R-S-E stakes (0209): a treat_recipes id the loser bakes, or none.
const HORSE_STAKES: { id: string | null; name: string }[] = [
  { id: null, name: 'None' },
  { id: 'pumpkin_biscuits', name: 'Pumpkin biscuits' },
  { id: 'pb_pupcake', name: 'Peanut butter pupcake' },
  { id: 'frosty_paws', name: 'Frosty paws' },
  { id: 'birthday_cake', name: 'Birthday cake' },
];
import { setGolfExtreme, setupGlobalGolf, setupGolf } from '../challenges/golfApi';
import { setWorldTour } from '../world/worldApi';
import { DEFAULT_DERBY_PRIZES, setupGlobalDerby } from '../challenges/derbyApi';
import { DEFAULT_SHOOTOUT_PRIZES, setupGlobalShootout } from '../challenges/shootoutApi';
import { ALL_EVENTS, DEFAULT_FOOTBALL_PRIZES, EVENT_NAMES, setupGlobalFootball, type FootballEvent } from '../challenges/footballApi';
import { DEFAULT_LANES_PRIZES, setupGlobalLanes } from '../challenges/lanesApi';
import { DEFAULT_RAMP_PRIZES, setupGlobalRamp } from '../challenges/rampApi';
import { DEFAULT_PUTT_PRIZES, setPuttParty, setupGlobalPutt, setupPutt } from '../challenges/puttApi';
import { DEFAULT_PINBALL_PRIZES, pinballSetup, setupGlobalPinball, type DayScore } from '../challenges/pinballApi';
import { DEFAULT_RANGE_PRIZES, GAME_LINE as RANGE_GAME_LINE, GAME_NAME as RANGE_GAME_NAME, GAMES as RANGE_GAMES, setupGlobalRange, setupRange, type RangeGame } from '../range/rangeApi';
import { DEFAULT_BK_PRIZES, setupGlobalBreakaway } from '../challenges/breakawayApi';
import { DEFAULT_NETS_PRIZES, setupGlobalNets } from '../challenges/netsApi';
import { DEFAULT_THREEPT_PRIZES, setupGlobalThreePt } from '../challenges/threeptApi';
import { DEFAULT_DUNK_PRIZES, setupGlobalDunk } from '../challenges/dunkApi';
import { DEFAULT_CRAPS_OPTIONS, DEFAULT_CRAPS_PRIZES, setCrapsOptions, setupGlobalCraps, type CrapsOptions } from '../challenges/crapsApi';
import { DEFAULT_TITLE_PRIZES, setupTitleBoutGlobal } from '../challenges/titleBoutApi';
import { AudiencePicker } from '../regional/AudiencePicker';
import { SponsorEditor, emptySponsorDraft, saveDraftPrice, sponsorDraftProblem, sponsorFromDraft, usesPlacements } from '../components/SponsorEditor';
import { saveDraftGifts } from '../components/SponsorPrizesEditor';
import { GOLF_COURSES, GOLF_FORMAT_NAME, GOLF_FORMAT_NOTE, GOLF_HOLES_PER_DAY, golfDays, type GolfCourseId, type GolfFormat } from '../challenges/golf';
import {
  autoHint,
  CHECKLIST_LABEL_MAX,
  CHECKLIST_PRESETS,
  DEFAULT_CHECKLIST_DAYS,
  DEFAULT_CHECKLIST_KINDS,
  DEFAULT_MAX_CHECKLIST_ITEMS,
  DEFAULT_STEPS_TARGET,
  MAX_STEPS_TARGET,
  MIN_STEPS_TARGET,
  stepsItemLabel,
  type ChecklistItemKind,
} from '../challenges/checklist';
import { addChecklistItems, getChecklistMaxItems, type NewChecklistItem } from '../challenges/checklistApi';
import { DEFAULT_HOUNDOPOLY_DAYS } from '../challenges/houndopoly';
import { DEFAULT_GLOBAL_PRIZES, GLOBAL_PRIZE_MAX, POT_CHOICES, POT_KINDS, setChallengePot, setGlobalPrizes } from '../challenges/potApi';
import type { DistanceGoalUnit, DistanceSource, HuntRole, ScoringMethod } from '../challenges/types';
import { setMilesCounts } from '../challenges/handMilesApi';
import { milesModeOf, type MilesMode } from '../challenges/milesCount';
import type { RematchDraft } from '../challenges/rematch';
import { useAuth } from '../auth/AuthContext';
import {
  lockDistance,
  lockOf,
  lockText,
  nextLevelGames,
  noteGameLevel,
  shareToLevel,
  useGameLevels,
  type GameLock,
} from '../challenges/gameLevels';
import { NextGamesCard } from '../components/NextGamesCard';
import { HoundLadderSheet } from '../kennel/HoundLadderSheet';
import { LockedGameSheet } from '../components/LockedGameSheet';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { ShareWithClubs } from '../clubs/ShareWithClubs';
import { CLUB_KINDS, postToClubs } from '../clubs/clubsApi';
import {
  GLOBAL_KINDS,
  GLOBAL_TEMPLATES,
  JOIN_WINDOW_LABEL,
  globalStartDate,
  joinClosesAt,
  publishGlobalChallenge,
  setChallengeAudience,
  setGlobalCountsMove,
  setChallengeSponsor,
  getChallengeSponsor,
  setChallengeSponsorV2,
  deleteGlobalChallenge,
  startsLabel,
  listGlobalChallenges,
  matchesTemplate,
  recentGlobals,
  globalAgainFrom,
  globalDayLine,
  TEMPLATE_GROUPS,
  type GlobalAgain,
  type GlobalChallenge,
  type GlobalTemplate,
  type TemplateGroup,
  type JoinWindow,
} from '../challenges/globalChallenges';
import { globalGroup } from '../home/tryThis';
import {
  confirmCommunityAge,
  getCommunityStatus,
  publishCommunityChallenge,
  COMMUNITY_KINDS,
  type CommunityStatus,
} from '../challenges/communityApi';
import { distanceUnit, fmtDist, goalToMiles, toUnit, unitLong, unitShort, useDistanceUnit } from '../units/distance';

// A goal typed in km, kept in miles to 4 decimals so it reads back the same.
const kmGoal = (k: number) => Math.round(goalToMiles(k, 'km') * 10000) / 10000;

const SCORING_METHODS: { id: ScoringMethod; label: string }[] = [
  { id: 'gps_distance', label: 'GPS distance from runs & walks' },
  { id: 'any_workout', label: 'Any logged workout' },
  { id: 'device_steps', label: 'Device step count' },
];

// 'today' starts at midnight this morning (Steve, Dec 2026: "I need to be
// able to start from this morning ... it's a December challenge"), so the
// whole day counts, workouts and miles too; 'now' starts this minute.
type StartOption = 'today' | 'now' | 'tomorrow';

// The actual Challenge.startsAt this challenge gets created with — every
// downstream read (ChallengeDetailScreen's syncFromDevice, daysElapsedFraction,
// the head-start math) just works off whatever this resolves to, so this
// is the one place the three choices below turn into a real Date.
function startsAtFor(option: StartOption): Date {
  const d = new Date();
  if (option === 'now') return d;
  d.setHours(0, 0, 0, 0);
  if (option === 'tomorrow') d.setDate(d.getDate() + 1);
  return d;
}

// Every challenge kind shares this one name field (step 2 below) and this
// one save path (start()), so this single constant is the whole rule —
// there's no per-kind name validation to keep in sync.
const NAME_MIN_LENGTH = 4;

// The games that were locked last time "Pick the game" showed, so one
// that has opened since gets a "New" tag.
const LOCKED_GAMES_KEY = 'hound.create.lockedGames';

// One short line per game in "Pick the game"; the full description shows
// only for the one you've picked. The list ran well past one screen with
// every description open.
// A friends' Craps table seats 6 (craps_config.table_seats): you and 5.
const CRAPS_FRIENDS = 5;

const TAGLINES: Record<ChallengeKind, string> = {
  hunt: 'Catch the runner before time runs out.',
  tictacgo: 'Claim squares; three in a row wins.',
  rally: 'Return the shuttle on your steps. To 21, best of three.',
  soccer: 'Forwards shoot, defenders block, the keeper saves. All on steps.',
  cricket: 'An over a day: your steps against the bowler’s. Then chase.',
  baseball: 'An inning a day: step up, read the pitch and swing.',
  hoops: 'A quarter a day: take your own shots as your steps earn them.',
  horse: 'Call your shot from anywhere. Match it or take a letter.',
  golf: 'A shot at a time: steps are yards, workouts are power.',
  steps: 'Most steps wins.',
  tag: 'One hound is IT each day. Stay ahead, or be IT tomorrow.',
  distance: 'The group chases one shared target.',
  streak: 'Hit your goal every day.',
  bingo: 'Real bingo with steps and workouts; first line wins.',
  seventyfive: 'A daily checklist for 75 days.',
  checklist: 'Your own daily list. Tick it all, every day.',
  houndopoly: 'Buy the squares your steps land you on. Richest wins.',
  journey: 'Same course, same start. First to the end wins.',
  doors: 'A door a day: open it, then do what’s behind it.',
  packs: 'Four packs, one map. Vote your march; take the most ground.',
  derby: 'Every pitch a meatball: most home runs in a week wins.',
  shootout: 'Penalty kicks for a week: top corners count 2. Most goals wins.',
  football: 'Punt, pass, kick and Breakaway runs every day. Most points wins.',
  bowling: 'A game of bowling every day: swipe to roll, Move points open the frames. Most pins wins.',
  ramproll: 'An arcade lane: flick nine balls a game into the rings. Your best game a day counts.',
  pinball: 'A pinball table in 3D: 3 free balls a day, Move points add more. Spell H-O-U-N-D for multiball.',
  range: 'A target driving range: a bucket of balls a day, Move points add more. A new game each day.',
  puttputt: '18 holes of mini golf in 3D, opened by Move points. Lowest to par wins.',
  breakaway: 'Run back the kickoff through 16 tacklers in 7 lanes, and pitch it to your trailer. Your best run a day counts.',
  nets: 'Learn cricket an over a day: a lesson, then 6 balls to face. Best over a day counts.',
  threept: 'Five racks round the arc in 60 seconds, money balls worth 2. Best round a day counts.',
  dunk: 'A dunk contest in 3D: swipe on the beat, five judges score it. Best two of three dunks a round.',
  craps: 'Craps in 3D with friends: chips from Move points, ride with the shooter or bet against.',
  bout: 'Boxing, one on one: punch, slip, set your guard. A round a day.',
  titlebout: 'Hound Bout for everyone: a ladder, then the top two fight for the belt.',
  roulette: 'Spin for today’s task. Bank it, ride it, or raid a friend.',
  chess: 'Real chess with hounds. Your steps free your pieces.',
  slots: 'A slot machine on your steps. Most Paw Coins wins the Bones.',
  longshot: 'Long-range steel plates on your steps. Read the wind, hold, fire.',
  bullseye: 'Archery for the whole family. Draw, aim off for the breeze, let go.',
};

// A Journey's default run: about two miles a day, at least three days,
// at most the server's year. The slider stays free to change it.
function journeyDefaultDays(miles: number): number {
  return Math.min(365, Math.max(3, Math.ceil(miles / 2)));
}

export function CreateScreen({
  onCancel,
  onFinish,
  rematch,
  global = false,
  again,
  kind,
  inviteUserIds,
  clubId,
  onOpenChallenge,
  startCommunity = false,
  picker,
  startAtRules = false,
  startPinballDuel = false,
}: {
  // Games → Start (Dec 2026, Inv2 on the design canvas): only "Pick the
  // game", inside the tab (no Cancel, steps or Continue); tapping a game
  // you can start hands it on, and Create opens at Set the rules.
  picker?: { onPicked: (kind: ChallengeKind, opts: { pinballDuel: boolean }) => void };
  // Opened from Games → Start with the game already picked.
  startAtRules?: boolean;
  startPinballDuel?: boolean;
  // Opened from Clubs → Community challenges → Publish your own: starts on
  // "Anyone with the code" (Steve, Dec 2026), once the account may publish.
  startCommunity?: boolean;
  // 0185: opened from a club's "Post a challenge": that club starts
  // ticked under Share with your clubs.
  clubId?: string;
  onCancel: () => void;
  onFinish: () => void;
  // Opens a challenge just published as a community challenge, where its
  // code and invite card are.
  onOpenChallenge?: (challengeId: string) => void;
  // Friends already picked on step 3, from a friend's page.
  inviteUserIds?: string[];
  // An admin publishing a Global Hound Challenge (opened from the Admin
  // screen) — see src/challenges/globalChallenges.ts. Same wizard, with
  // templates on step 1, a start date and join window on step 2, and a
  // review in place of "Bring friends" on step 3.
  global?: boolean;
  // Set when opened from a finished challenge's Rematch button — every
  // field below starts from it instead of the usual defaults, and the
  // wizard opens on "Set the rules" since the game's already picked.
  rematch?: RematchDraft;
  // Admin's Run it again (Dec 2026, GA3): a past Global's setup, the
  // sponsor left out; opens on Set the rules.
  again?: GlobalAgain;
  // The kind to start with (the setup wizard's suggestion).
  kind?: ChallengeKind;
}) {
  const { user } = useAuth();
  // Pulled out once as a plain string|null rather than repeating
  // user?.organizationId everywhere below — TypeScript doesn't carry a
  // `user?.foo` truthiness check into a callback closure (only a plain
  // variable narrows that way), and several of this screen's own
  // friend-eligibility checks live inside .map()/.filter() callbacks.
  const myOrgId = user?.organizationId ?? null;
  const { colors, text } = useTheme();
  const { labelsForOrg } = useLabels();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [step, setStep] = useState<1 | 2 | 3>(rematch || (startAtRules && kind) ? 2 : 1);
  // A Step Race to start with: four fields, the simplest kind, so a
  // first challenge doesn't open on the chase's six controls.
  const [draftType, setDraftType] = useState<ChallengeKind>(rematch?.kind ?? kind ?? 'steps');
  // 0185: the clubs it's posted to once it's made.
  const [clubIds, setClubIds] = useState<string[]>(clubId ? [clubId] : []);
  const [draftName, setDraftName] = useState(rematch?.name ?? '');
  const [headStart, setHeadStart] = useState(rematch?.headStartDays ?? 2);
  const [distanceGoalUnit, setDistanceGoalUnit] = useState<DistanceGoalUnit>(rematch?.distanceGoalUnit ?? 'miles');
  // Game of Tag: how long It has to pick and catch someone (0168).
  // Game of Tag, the daily chase (0181): everyone's head start on IT.
  const [tagHeadStart, setTagHeadStart] = useState<string>(String(rematch?.tagHeadStart ?? 2000));
  // Tag and Chase (0182): the scene the race is drawn on; until picked,
  // the game's default (the track for Tag, the woods for Chase).
  const { width: screenWidth } = useWindowDimensions();
  const [pickedScene, setPickedScene] = useState<RaceScene | null>(rematch?.raceScene ?? null);
  const raceScene: RaceScene = pickedScene ?? (draftType === 'tag' ? 'track' : 'woods');
  // A miles pool: logged workouts' distance, or every mile the phone
  // counts (Challenge.distanceSource).
  const [distanceSource, setDistanceSource] = useState<DistanceSource>(rematch?.distanceSource ?? 'workouts');
  // Every new Bingo plays like real bingo (0117_hound_bingo.sql).
  const bingoCardType: BingoCardType = 'hound';
  const [tictacgoDifficulty, setTictacgoDifficulty] = useState<TicTacGoDifficulty>('easy');
  const [tictacgoBoard, setTictacgoBoard] = useState<string[]>(() => drawBoard('easy'));
  const [tictacgoWindow, setTictacgoWindow] = useState<number>(DEFAULT_TICTACGO_WINDOW_HOURS);
  const [rallyServe, setRallyServe] = useState<number>(DEFAULT_RALLY_SERVE_STEPS);
  const [rallyWindow, setRallyWindow] = useState<number>(DEFAULT_RALLY_WINDOW_HOURS);
  // Doubles: `invited` holds the partner and both opponents; this says
  // which of them is the partner.
  const [rallyDoubles, setRallyDoubles] = useState(false);
  const [rallyPartnerId, setRallyPartnerId] = useState<string | null>(null);
  // Soccer: the shot size, your own position, and a seat (team and
  // position) for every friend or bot in `invited`.
  const [soccerShot, setSoccerShot] = useState<number>(DEFAULT_SOCCER_SHOT_STEPS);
  // Hoops (0195): steps a shot, and whether bots fill each side to five.
  const [hoopsShot, setHoopsShot] = useState<number>(DEFAULT_HOOPS_SHOT_STEPS);
  const [hoopsFillBots, setHoopsFillBots] = useState(true);
  // 0206: take your own shots during the day (off: walks play them overnight).
  const [hoopsHandsOn, setHoopsHandsOn] = useState(true);
  // 0207: Baseball, take your own at-bats during the day (off: walks bat
  // for you overnight).
  const [baseballHandsOn, setBaseballHandsOn] = useState(true);
  const [cricketHandsOn, setCricketHandsOnPick] = useState(true);
  // 0233: a Most steps challenge's extras.
  const [stepRivals, setStepRivals] = useState(true);
  const [stepBounties, setStepBounties] = useState(true);
  const [stepBlackout, setStepBlackout] = useState(false);
  // 0270: count Move points (steps plus every workout) instead of steps.
  const [stepCountsMove, setStepCountsMove] = useState(false);
  // H-O-R-S-E (0209): call your own shots, turn by turn, and what the
  // loser bakes the winner's hound.
  const [horseHandsOn, setHorseHandsOn] = useState(true);
  const [horseStakes, setHorseStakes] = useState<string | null>('pb_pupcake');
  // H-O-R-S-E (0196): the word.
  const [horseWord, setHorseWord] = useState<HorseWord>('HORSE');
  // Hound Chess (0238): a friend, or the Hound bot at a level.
  const [chessOpp, setChessOpp] = useState<'friend' | ChessBotLevel>(rematch?.chessBot ?? 'friend');
  // Paw Slots (0242): solo or 2 to 4 packs, and a Global's pool.
  const [slotsTeams, setSlotsTeams] = useState<'0' | '2' | '3' | '4'>('0');
  const [slotsPoolText, setSlotsPoolText] = useState('2500');
  // Long Shot (0247): where, how far, Moon days, the gold plate, a Global's pool.
  const [lsPlace, setLsPlace] = useState<LongShotPlace>('desert');
  const [lsFar, setLsFar] = useState<'1000' | '2000' | '3000'>('3000');
  const [lsMoon, setLsMoon] = useState<LongShotMoon>('sat');
  const [lsGold, setLsGold] = useState<'on' | 'off'>('on');
  const [lsPoolText, setLsPoolText] = useState('2500');
  // Bullseye (0249): the farthest target, Moon and Balloon days, the aim
  // helper, the gold balloon, a Global's pool.
  const [beFar, setBeFar] = useState<'30' | '70' | '150'>('150');
  const [beMoon, setBeMoon] = useState<'none' | 'sat'>('sat');
  const [beBalloons, setBeBalloons] = useState<'none' | 'wed'>('wed');
  const [beHelper, setBeHelper] = useState<'on' | 'off'>('off');
  const [beGold, setBeGold] = useState<'on' | 'off'>('on');
  const [bePoolText, setBePoolText] = useState('2500');
  // Golf (0200): the course, 9 or 18, the format, whether you take every
  // shot yourself, and the daily cap on holes started.
  const [golfCourse, setGolfCourse] = useState<GolfCourseId>('links');
  const [golfHoles, setGolfHoles] = useState<9 | 18>(9);
  const [golfFormat, setGolfFormat] = useState<GolfFormat>('stroke');
  const [golfHandsOn, setGolfHandsOn] = useState(true);
  const [golfDailyCap, setGolfDailyCap] = useState(true);
  // Extreme Golf (0401): the same course with high winds that gust every
  // shot, weather each day and more to clear.
  const [golfExtreme, setGolfExtremeOn] = useState(false);
  const [myPosition, setMyPosition] = useState<SoccerPosition>('forward');
  const [soccerSeats, setSoccerSeats] = useState<Map<string, { team: 'a' | 'b'; position: SoccerPosition }>>(new Map());
  // A distance goal is typed in the person's unit and kept in miles (0351):
  // 100 km is 62.1371 mi, shown back as 100 km.
  const du = useDistanceUnit();
  const km = du === 'km';
  const [distanceGoalMi, setDistanceGoalMi] = useState(rematch?.distanceGoalMi ?? (distanceUnit() === 'km' ? kmGoal(100) : 100));
  const [distanceGoalSteps, setDistanceGoalSteps] = useState(rematch?.distanceGoalSteps ?? 500_000);
  const [dailyGoalSteps, setDailyGoalSteps] = useState(rematch?.dailyGoalSteps ?? 10_000);
  // Journey only: the course everyone walks (src/journeys/courses.ts).
  const [courseId, setCourseId] = useState<string>(rematch?.courseId ?? 'windy-city');
  const course = courseById(courseId) ?? COURSES[0];
  // A miles pool: the course map to show the group's miles along, if any.
  const [poolCourseId, setPoolCourseId] = useState<string | null>(rematch?.kind === 'distance' ? (rematch.courseId ?? null) : null);
  // Walk Around the World's map (0402): picked, or not, on "Show the miles
  // on a map"; until then on for a Global of 24,901 miles together.
  const [worldPick, setWorldPick] = useState<boolean | null>(null);
  // A miles challenge (0304): a goal for each person instead of the group's,
  // and miles by hand up to a cap a day (null: off). Friends' challenges.
  const [milesEach, setMilesEach] = useState<boolean>(rematch?.kind === 'distance' ? !!rematch.distancePerPerson : false);
  const [handCap, setHandCap] = useState<number | null>(rematch?.kind === 'distance' ? (rematch.handMilesCap ?? null) : null);
  // 0307: which workouts' miles count: walks, runs and hikes (the default),
  // rides only (0525) or both.
  const [milesMode, setMilesMode] = useState<MilesMode>(milesModeOf(rematch ?? {}));
  // Extended distance (0423; Steve, Dec 2026: "choose any mileage as well as
  // time, with defaults to end of year, 365 days"): a miles challenge with
  // goals each that runs up to a year. In November and December the default
  // is all of next year, with next year's number as the goal (2,027 in 2027).
  const [extOn, setExtOn] = useState(false);
  const [extLength, setExtLength] = useState<ExtendedLength>(() => (new Date().getMonth() >= 10 ? 'next_year' : 'year_end'));
  const [extPickDays, setExtPickDays] = useState(180);
  const [extGoalText, setExtGoalText] = useState(() => String(new Date().getMonth() >= 10 ? new Date().getFullYear() + 1 : 1000));
  const [length, setLength] = useState(rematch ? String(rematch.durationDays) : '7');
  // Bingo (0179): the card's size, picked or (until it's picked) by
  // length, and the creator's own card, dealt by the server to look at
  // and shuffle; it's theirs when the challenge is made.
  const [pickedBingoSize, setPickedBingoSize] = useState<CardSize | null>(rematch?.bingoSize ?? null);
  const bingoSize: CardSize = pickedBingoSize ?? cardSizeForDays(Number(length) || 7);
  const [cardPreview, setCardPreview] = useState<CardCell[] | null>(null);
  const [cardDealing, setCardDealing] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  // K-04: "Anyone with the code", a community challenge (0152). The same
  // start date, join window and review as a global challenge; only the
  // crowd-safe kinds; a description; optionally just your organization.
  const [community, setCommunity] = useState(false);
  const [communityStatus, setCommunityStatus] = useState<CommunityStatus | null>(null);
  const [description, setDescription] = useState('');
  const [orgOnly, setOrgOnly] = useState(false);
  useEffect(() => {
    if (global || rematch) return;
    getCommunityStatus()
      .then(setCommunityStatus)
      .catch(() => {});
    // Once, when the wizard opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dealCard = () => {
    setCardDealing(true);
    setCardError(null);
    dealCardPreview(bingoSize)
      .then(setCardPreview)
      .catch(() => {
        setCardPreview(null);
        setCardError('Couldn’t deal a card to show. Yours is dealt when the challenge is made.');
      })
      .finally(() => setCardDealing(false));
  };
  useEffect(() => {
    if (draftType !== 'bingo') return;
    dealCard();
    // A new card when the size changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftType, bingoSize]);
  // Published to a crowd rather than started with invites.
  const crowd = global || community;
  // How far ahead it can start: a community challenge within two weeks
  // (0152's limit), a global one any day in the next year.
  const maxStartDays = community ? 14 : 365;
  // Accountability only: the shared list as drafted (src/challenges/
  // checklist.ts), the steps item's daily count, and the admin cap.
  const [checklistItems, setChecklistItems] = useState<{ key: string; label: string; kind: ChecklistItemKind }[]>(() =>
    CHECKLIST_PRESETS.filter((pr) => DEFAULT_CHECKLIST_KINDS.includes(pr.kind)).map((pr) => ({ key: pr.label, label: pr.label, kind: pr.kind })),
  );
  const [stepsTarget, setStepsTarget] = useState(DEFAULT_STEPS_TARGET);
  const [customItem, setCustomItem] = useState('');
  const [checklistMax, setChecklistMax] = useState(DEFAULT_MAX_CHECKLIST_ITEMS);
  const checklistHasSteps = checklistItems.some((it) => it.kind === 'steps');
  const addChecklistItem = (label: string, kind: ChecklistItemKind) => {
    const clean = label.trim().slice(0, CHECKLIST_LABEL_MAX);
    if (!clean) return;
    setChecklistItems((cur) => {
      if (cur.length >= checklistMax) return cur;
      if (cur.some((it) => it.label.toLowerCase() === clean.toLowerCase())) return cur;
      return [...cur, { key: `${clean}-${Date.now()}`, label: clean, kind }];
    });
  };
  const addCustomItem = () => {
    addChecklistItem(customItem, 'manual');
    setCustomItem('');
  };
  const removeChecklistItem = (key: string) => setChecklistItems((cur) => cur.filter((it) => it.key !== key));
  // What gets written: the steps item carries its count in its words.
  const checklistToSave: NewChecklistItem[] = checklistItems.map((it) =>
    it.kind === 'steps' ? { label: stepsItemLabel(stepsTarget), kind: 'steps', stepsTarget } : { label: it.label, kind: it.kind },
  );
  // Now or Tomorrow, nothing else: the old third choice ("Today",
  // counting from midnight) was one more thing to read for a difference
  // most people never needed.
  const [startOption, setStartOption] = useState<StartOption>('now');
  // Global only: which day it starts (0 = today), and how long after
  // that people can still join.
  const [startInDays, setStartInDays] = useState(1);
  const [joinWindow, setJoinWindow] = useState<JoinWindow>('1');
  const [scoringMethod, setScoringMethod] = useState<ScoringMethod>(rematch?.scoringMethod ?? 'device_steps');
  // Real friends' userIds picked to invite once the challenge exists —
  // see start()'s inviteFriendToChallenge calls below. Never populated
  // (and this screen just shows an empty state) while Supabase isn't
  // configured, same reasoning as every other real-data screen.
  const [invited, setInvited] = useState<string[]>(rematch?.invitedUserIds ?? inviteUserIds ?? []);
  // null = the real fetch hasn't resolved yet, or never will (Supabase
  // unconfigured) — both render the same honest empty state below,
  // never fabricated friends (see ChallengesScreen's own fix for why).
  const [liveFriends, setLiveFriends] = useState<Friend[] | null>(null);
  // Only meaningful when user?.organizationId is set — everyone else
  // never sees the Global/org toggle at all, so this stays 'global' and
  // inert for them (the same, only behavior a challenge's
  // organizationId ever had before this existed). Defaults to 'global'
  // even for an org member: creating a challenge with everyone you know,
  // org or not, is the more common case, and matches what
  // createChallenge already does when organizationId is omitted.
  const [challengeScope, setChallengeScope] = useState<'global' | 'org'>(
    rematch?.organizationId && rematch.organizationId === myOrgId ? 'org' : 'global',
  );
  const [myOrg, setMyOrg] = useState<Organization | null>(null);
  // Which games you can start: by Hound level (0421), or the Bones gates
  // while Admin has levels off. Joining is never gated.
  const { levels: gameLevels } = useGameLevels();
  const [ladderOpen, setLadderOpen] = useState(false);
  const currencyName = useCurrencyName();
  // The draft's own words — org-scoped once "org" is picked (live, as
  // the toggle changes), global otherwise. Same per-challenge (here,
  // per-draft) resolution ChallengeDetailScreen/ChallengesScreen use,
  // not the viewer's own membership — see LabelsContext's own comment.
  const labels = labelsForOrg(challengeScope === 'org' ? myOrgId : null);
  const [selectedBots, setSelectedBots] = useState<string[]>(rematch?.botPresetIds ?? []);
  // 'me', a BOT_PRESETS id, or an invited friend's userId — the one
  // Hunter; every other selected bot/invited friend (and the creator, if
  // they're not it) is Hunted. Only meaningful for draftType === 'hunt'.
  const [hunterId, setHunterId] = useState<string>(rematch?.hunterId ?? 'me');
  // Bones pot entry (0107_challenge_pot.sql), Step Race and Tic-Tac-Go
  // only; 'none' for no pot.
  const [potChoice, setPotChoice] = useState<string>('none');
  // Global challenges: Bones for 1st, 2nd and 3rd place, as typed.
  const [prizeText, setPrizeText] = useState<[string, string, string]>(
    DEFAULT_GLOBAL_PRIZES.map(String) as [string, string, string],
  );
  // Up to 10,000 each (0535; it was 1,000 and cut quietly). Over it, the
  // field says so rather than lowering what was typed without a word.
  const prizeTyped = prizeText.map((t) => Math.round(Number(t.replace(/[^0-9]/g, '')) || 0));
  const prizesOver = prizeTyped.some((v) => v > GLOBAL_PRIZE_MAX);
  const prizes = prizeTyped.map((v) => Math.max(0, Math.min(GLOBAL_PRIZE_MAX, v))) as [
    number,
    number,
    number,
  ];
  // Global challenges: an optional sponsor (0111_sponsored_challenges.sql)
  // and where they show (0203).
  const [sponsorDraft, setSponsorDraft] = useState(emptySponsorDraft);
  // 0351: the countries a Global is for (empty = everyone).
  const [audience, setAudience] = useState<string[]>([]);
  const sponsorName = sponsorDraft.name;
  // The Hound Open (0202): Bones for finishing every hole.
  const [golfFinishText, setGolfFinishText] = useState('10');
  const golfFinishBones = Math.max(0, Math.min(500, Math.round(Number(golfFinishText.replace(/[^0-9]/g, '')) || 0)));
  const globalGolf = global && draftType === 'golf';
  // The Home Run Derby (0211): Bones past the top three, for the longest
  // home run, for 10+ home runs, and for hitting the sponsor's sign.
  const [derbyTop10Text, setDerbyTop10Text] = useState(String(DEFAULT_DERBY_PRIZES.top10));
  const [derbyLongestText, setDerbyLongestText] = useState(String(DEFAULT_DERBY_PRIZES.longest));
  const [derbyTenPlusText, setDerbyTenPlusText] = useState(String(DEFAULT_DERBY_PRIZES.tenPlus));
  const [derbySignText, setDerbySignText] = useState('25');
  const [derbySignCapText, setDerbySignCapText] = useState('5');
  // The Hound Shootout (0221): Bones past the top three, for the longest
  // scoring streak, and for 15+ goals.
  const [shootTop10Text, setShootTop10Text] = useState(String(DEFAULT_SHOOTOUT_PRIZES.top10));
  const [shootStreakText, setShootStreakText] = useState(String(DEFAULT_SHOOTOUT_PRIZES.streak));
  const [shootFifteenText, setShootFifteenText] = useState(String(DEFAULT_SHOOTOUT_PRIZES.fifteen));
  // Punt, Pass & Kick (0298): Bones past the top three, for the longest
  // Breakaway run, and which events it uses (the mix and match).
  const [fbTop10Text, setFbTop10Text] = useState(String(DEFAULT_FOOTBALL_PRIZES.top10));
  const [fbLongestText, setFbLongestText] = useState(String(DEFAULT_FOOTBALL_PRIZES.longestRun));
  const [fbEvents, setFbEvents] = useState<FootballEvent[]>(ALL_EVENTS);
  // Kennel Lanes (0313): Bones past the top three, for the high game, and
  // how the week is scored (null: every day; or the best few days).
  const [lanesTop10Text, setLanesTop10Text] = useState(String(DEFAULT_LANES_PRIZES.top10));
  const [lanesHighText, setLanesHighText] = useState(String(DEFAULT_LANES_PRIZES.highGame));
  const [lanesBestDays, setLanesBestDays] = useState<number | null>(null);
  // Ramp Roll (0314): Bones past the top three and for the high game.
  const [rampTop10Text, setRampTop10Text] = useState(String(DEFAULT_RAMP_PRIZES.top10));
  const [rampHighText, setRampHighText] = useState(String(DEFAULT_RAMP_PRIZES.highGame));
  // Hound Pinball (0353): a day's best ball or all its balls, and 4th-10th's Bones.
  const [pinballDayScore, setPinballDayScore] = useState<DayScore>('best');
  // Hound Pinball one on one (Steve, Dec 2026: "can pinball also be a 1 on 1 game"): one friend, head to head.
  const [pinballDuel, setPinballDuel] = useState(startPinballDuel);
  const [pinballTop10Text, setPinballTop10Text] = useState(String(DEFAULT_PINBALL_PRIZES.top10));
  // Hound Range (0365): the games, in turn, day by day; 4th-10th for a Global.
  const [rangeGames, setRangeGames] = useState<RangeGame[]>([...RANGE_GAMES]);
  const [rangeTop10Text, setRangeTop10Text] = useState(String(DEFAULT_RANGE_PRIZES.top10));
  // Putt-Putt (0331): 3 holes a day or Unlimited, and Bones past the top
  // three and for every hole in one.
  const [puttUnlimited, setPuttUnlimited] = useState(false);
  // Putt-Putt's course (0446): Classic, or the Party course with nine novelty holes.
  const [puttParty, setPuttPartyOn] = useState(false);
  const [puttTop10Text, setPuttTop10Text] = useState(String(DEFAULT_PUTT_PRIZES.top10));
  const [puttAceText, setPuttAceText] = useState(String(DEFAULT_PUTT_PRIZES.ace));
  // Breakaway (0334): Bones past the top three and for every touchdown.
  const [bkTop10Text, setBkTop10Text] = useState(String(DEFAULT_BK_PRIZES.top10));
  const [bkTdText, setBkTdText] = useState(String(DEFAULT_BK_PRIZES.td));
  // Cricket Nets (0375): Bones past the top three and for every six, and
  // Training (the lessons and plain words), on unless turned off.
  const [netsTop10Text, setNetsTop10Text] = useState(String(DEFAULT_NETS_PRIZES.top10));
  const [netsSixText, setNetsSixText] = useState(String(DEFAULT_NETS_PRIZES.six));
  const [netsTraining, setNetsTraining] = useState(true);
  // The 3-Point Contest (0382): Bones past the top three.
  const [threePtTop10Text, setThreePtTop10Text] = useState(String(DEFAULT_THREEPT_PRIZES.top10));
  // Hound Dunk (0384): Bones past the top three, for a Global.
  const [dunkTop10Text, setDunkTop10Text] = useState(String(DEFAULT_DUNK_PRIZES.top10));
  // Hound Craps (0417): chips fresh each day or all week (with a morning
  // top-up), bets unlocked by level or Any bet, Training; 4th-10th's Bones.
  const [crapsOpts, setCrapsOpts] = useState<CrapsOptions>(DEFAULT_CRAPS_OPTIONS);
  const [crapsTop10Text, setCrapsTop10Text] = useState(String(DEFAULT_CRAPS_PRIZES.top10));
  // The Title Bout (0227): most KOs, five days fought, and a right pick
  // (the champion, runner-up and 3rd-10th go in the top 3's boxes).
  const [tbKosText, setTbKosText] = useState(String(DEFAULT_TITLE_PRIZES.mostKos));
  const [tbFiveText, setTbFiveText] = useState(String(DEFAULT_TITLE_PRIZES.fiveDays));
  const [tbPickText, setTbPickText] = useState('25');
  const bonesOf = (t: string, max: number) => Math.max(0, Math.min(max, Math.round(Number(t.replace(/[^0-9]/g, '')) || 0)));
  const canHavePot = !crowd && POT_KINDS.includes(draftType);
  // Paw Slots has its own pool.
  // Putt-Putt under 6 days can only be Unlimited (18 holes at 3 a day take 6).
  const puttShort = draftType === 'puttputt' && Number(length) < 6;
  // Hound Craps' options (0417), for a Global and for just you.
  const crapsOptionsBlock = () => (
    <View style={styles.huntBlock}>
      <Text style={styles.huntBlockLabel}>Chips</Text>
      <SegmentedControl
        options={[
          { value: 'day' as const, label: 'Fresh each day' },
          { value: 'week' as const, label: 'Carry all week' },
        ]}
        value={crapsOpts.chipsMode}
        onChange={(v) => setCrapsOpts((o) => ({ ...o, chipsMode: v }))}
      />
      <Text style={styles.footNote}>
        {crapsOpts.chipsMode === 'day'
          ? 'A new stack each morning, and the board adds up each day’s winnings.'
          : 'One bankroll for the whole game: what you win or lose carries over. Best for regulars.'}
      </Text>
      {crapsOpts.chipsMode === 'week' && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.huntBlockLabel}>Morning top-up</Text>
            <Text style={styles.footNote}>
              {crapsOpts.topUp > 0 ? `Each morning anyone under ${crapsOpts.topUp} chips is topped back up to ${crapsOpts.topUp}, so one bad night doesn’t end the week.` : 'Off: one bankroll, win or lose.'}
            </Text>
          </View>
          <Switch
            value={crapsOpts.topUp > 0}
            onValueChange={(on) => setCrapsOpts((o) => ({ ...o, topUp: on ? 200 : 0 }))}
            trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
            ios_backgroundColor={withAlpha(colors.text, 0.3)}
            accessibilityLabel="Morning top-up"
          />
        </View>
      )}
      <Text style={[styles.huntBlockLabel, { marginTop: 6 }]}>Bets</Text>
      <SegmentedControl
        options={[
          { value: 'unlock' as const, label: 'Unlock as you play' },
          { value: 'any' as const, label: 'Any bet' },
        ]}
        value={crapsOpts.bets}
        onChange={(v) => setCrapsOpts((o) => ({ ...o, bets: v }))}
      />
      <Text style={styles.footNote}>
        {crapsOpts.bets === 'unlock'
          ? 'Your first Craps game is the Pass Line, Odds and Place 6 & 8; each new Craps game someone joins opens more of the table for them.'
          : 'The whole table open to everyone in this game, from the first roll.'}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.huntBlockLabel}>Training</Text>
          <Text style={styles.footNote}>{crapsOpts.training ? 'On: every roll explained in plain words under the table.' : 'Off: the table alone.'}</Text>
        </View>
        <Switch
          value={crapsOpts.training}
          onValueChange={(v) => setCrapsOpts((o) => ({ ...o, training: v }))}
          trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
          ios_backgroundColor={withAlpha(colors.text, 0.3)}
          accessibilityLabel="Training"
        />
      </View>
      {global && (
        <TextField label={`${currencyName} for 4th to 10th`} value={crapsTop10Text} onChangeText={setCrapsTop10Text} keyboardType="number-pad" maxLength={3} />
      )}
      {global && <Text style={styles.footNote}>The top 10 also get Paw Coins for the Prize Counter (Admin’s numbers). Chips never come from Bones or money.</Text>}
    </View>
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  // Only called at the two points that actually move the wizard forward
  // (Continue from step 2, and Start on step 3 as a defense-in-depth
  // recheck — see the footer button below) rather than on every
  // keystroke, matching this app's other forms (e.g. SignUpScreen): no
  // red border before you've tried to move on.
  const validateName = () => {
    if (draftName.trim().length < NAME_MIN_LENGTH) {
      setNameError(`Give it a name — at least ${NAME_MIN_LENGTH} characters.`);
      return false;
    }
    setNameError(null);
    return true;
  };

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    supabaseFriendsProvider
      .listFriends()
      .then(setLiveFriends)
      .catch(() => {
        // Stay on the empty state on any failure — this screen never
        // shows an error for the friend list itself.
      });
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !myOrgId) return;
    getOrganization(myOrgId)
      .then(setMyOrg)
      .catch(() => {
        // Same "quietly stay on whatever's already showing" convention
        // as this file's other real-data fetches — the toggle below
        // just falls back to a generic "Your organization" label.
      });
  }, [myOrgId]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    getChecklistMaxItems()
      .then(setChecklistMax)
      .catch(() => {
        // Keep the default; the server enforces the real cap anyway.
      });
  }, []);

  // A locked game tapped in "Pick the game": its sheet (how close you
  // are, ways to earn). Games that were locked the last time you looked
  // and are open now get a "New" tag.
  const [lockedSheet, setLockedSheet] = useState<ChallengeKind | null>(null);
  const [newlyOpen, setNewlyOpen] = useState<Set<ChallengeKind>>(new Set());
  useEffect(() => {
    if (global || !gameLevels) return;
    const lockedNow = CHALLENGE_TYPES.map((t) => t.id).filter((k) => lockOf(gameLevels, k) !== null);
    AsyncStorage.getItem(LOCKED_GAMES_KEY)
      .then((raw) => {
        const before: ChallengeKind[] = raw ? JSON.parse(raw) : [];
        const opened = before.filter((k) => !lockedNow.includes(k));
        if (opened.length > 0) setNewlyOpen(new Set(opened));
      })
      .catch(() => {})
      .finally(() => {
        AsyncStorage.setItem(LOCKED_GAMES_KEY, JSON.stringify(lockedNow)).catch(() => {});
      });
  }, [global, gameLevels]);

  // A friend invited (or picked as Hunter) under one scope can stop being
  // eligible the moment the scope flips — see friendEligible below. Drop
  // them rather than silently create a challenge that includes someone
  // the picker itself says they can't invite under the chosen scope.
  useEffect(() => {
    if (!myOrgId || !liveFriends) return;
    const eligibleIds = new Set(
      liveFriends.filter((f) => friendEligible(f, challengeScope, myOrgId)).map((f) => f.userId),
    );
    const droppedHunter = invited.includes(hunterId) && !eligibleIds.has(hunterId);
    setInvited((cur) => {
      const next = cur.filter((id) => eligibleIds.has(id));
      return next.length === cur.length ? cur : next;
    });
    // hunterId is otherwise 'me' or a selectedBots id, neither of which
    // this scope change ever affects — only a friend can be dropped here.
    if (droppedHunter) setHunterId('me');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challengeScope]);

  // No other kind needs a default length beyond the generic '21' — 75 Day
  // Challenge's own name is specifically about the number, so seed the
  // picker the moment it's picked. Still just seeds `length`'s starting
  // value: the segmented control and slider above work exactly the same
  // afterward, so this never locks anyone out of a shorter or longer run.
  // Skipped on the very first render of a rematch, which already carries
  // the old challenge's own length.
  const seededFromRematch = useRef(!!rematch);
  useEffect(() => {
    if (seededFromRematch.current) {
      seededFromRematch.current = false;
      return;
    }
    if (draftType === 'seventyfive') setLength('75');
    if (draftType === 'checklist') setLength(String(DEFAULT_CHECKLIST_DAYS));
    if (draftType === 'houndopoly') setLength(String(DEFAULT_HOUNDOPOLY_DAYS));
    if (draftType === 'packs') setLength('14');
    if (draftType === 'tag') setLength('7');
    if (draftType === 'rally') setLength(String(DEFAULT_RALLY_DAYS));
    if (draftType === 'soccer') setLength(String(DEFAULT_SOCCER_DAYS));
    if (draftType === 'cricket') setLength(String(DEFAULT_CRICKET_DAYS));
    if (draftType === 'baseball') setLength(String(DEFAULT_BASEBALL_INNINGS));
    if (draftType === 'hoops') setLength('4');
    if (draftType === 'horse') setLength(String(HORSE_DAYS));
    if (draftType === 'bout') setLength('5');
    if (draftType === 'roulette') setLength('7');
    if (draftType === 'chess') setLength('7');
    if (draftType === 'slots') setLength('7');
    if (draftType === 'longshot') setLength('7');
    if (draftType === 'bullseye') setLength('7');
    if (draftType === 'golf') setLength(String(golfDays(golfHoles)));
    // The Hound Open: joining closes 3 days in, and bigger prizes.
    if (draftType === 'golf' && global) {
      setJoinWindow('3');
      setPrizeText(['500', '250', '100']);
    }
    // The Home Run Derby: a week, joining closes 3 days in, 500 / 300 / 200.
    if (draftType === 'derby' || draftType === 'shootout' || draftType === 'football' || draftType === 'bowling' || draftType === 'ramproll' || draftType === 'puttputt' || draftType === 'pinball' || draftType === 'range' || draftType === 'breakaway' || draftType === 'nets' || draftType === 'threept' || draftType === 'dunk' || draftType === 'craps') {
      setLength('7');
      setJoinWindow('3');
      setPrizeText(['500', '300', '200']);
    }
    // The Title Bout: exactly a week, joining closes 3 days in.
    if (draftType === 'titlebout') {
      setLength('7');
      setJoinWindow('3');
      setPrizeText([String(DEFAULT_TITLE_PRIZES.champion), String(DEFAULT_TITLE_PRIZES.runnerUp), String(DEFAULT_TITLE_PRIZES.top10)]);
    }
    if (draftType === 'journey') setLength(String(journeyDefaultDays(course.miles)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftType]);

  // Picking a course sets a fitting length, and names the challenge
  // after it until you type your own.
  const pickCourse = (id: string) => {
    const c = courseById(id);
    if (!c) return;
    setCourseId(id);
    setLength(String(journeyDefaultDays(c.miles)));
    if (!draftName.trim() || draftName === course.name) setDraftName(c.name);
    if (nameError) setNameError(null);
  };

  // Choosing "Anyone with the code": only when they can publish, after a
  // one-time 13+ when that's on, and only the crowd-safe kinds.
  const pickCommunity = (on: boolean) => {
    if (!on) {
      setCommunity(false);
      return;
    }
    const st = communityStatus;
    if (!st) return;
    if (st.publishProblem) {
      Alert.alert('Not yet', st.publishProblem);
      return;
    }
    const turnOn = () => {
      // Only the kinds a community challenge can be (publish_community_challenge's list).
      if (!COMMUNITY_KINDS.includes(draftType)) setDraftType('steps');
      setCommunity(true);
    };
    if (st.ageGate && !st.ageOk) {
      Alert.alert(
        'Are you 13 or older?',
        'Community challenges are open to people you don’t know, so they’re for ages 13 and up.',
        [
          { text: 'No', style: 'cancel' },
          {
            text: 'I’m 13 or older',
            onPress: () =>
              confirmCommunityAge()
                .then(() => {
                  setCommunityStatus({ ...st, ageOk: true });
                  turnOn();
                })
                .catch((e) => Alert.alert('Couldn’t save that', e instanceof Error ? e.message : 'Try again.')),
          },
        ],
      );
      return;
    }
    turnOn();
  };
  // Publish your own: pick "Anyone with the code" once its status is known
  // (with the 13+ question or the "not yet" reason, as a tap would).
  const startedCommunity = useRef(false);
  useEffect(() => {
    if (!startCommunity || startedCommunity.current || !communityStatus?.enabled) return;
    startedCommunity.current = true;
    pickCommunity(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityStatus, startCommunity]);

  // Whether a kind is still Bones-locked for this viewer — the picker
  // below disables locked rows, but a rematch skips the picker entirely,
  // so start() checks this too.
  // "Pick the game" (Nov 2026): the groups that have something to show
  // here (a global or community challenge offers fewer games), the jump
  // chips that pin to the top, and Play again.
  // Above the list below, which reads it as it's worked out.
  const lockedAt = (kind: ChallengeKind): GameLock | null => {
    // Levels are about a player's own progress — they don't apply to an
    // admin publishing for everyone.
    if (global) return null;
    return lockOf(gameLevels, kind);
  };

  // Find a game (Steve, Dec 2026, option A of
  // claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY): a search, who's playing and
  // what kind (3D among them), and only the games you can start, unless
  // "Ready to start only" is turned off (create/pickFilters.ts).
  const [pick, setPick] = useState<PickFilter>({ query: '', who: null, what: null });
  const [readyOnly, setReadyOnly] = useState(true);
  const filtering = pickFiltering(pick);
  const pickText = (k: ChallengeKind) => {
    const t = CHALLENGE_TYPES.find((ct) => ct.id === k);
    return [t?.name ?? k, TAGLINES[k] ?? '', t?.desc ?? ''];
  };
  // The games this kind of challenge offers at all.
  const kindOffered = (k: ChallengeKind) =>
    // A Global: its kinds. A community challenge: the ones the server takes (0335 added Putt-Putt).
    (!crowd || (global ? GLOBAL_KINDS.includes(k) : COMMUNITY_KINDS.includes(k))) &&
    // Pack Wars: invite-only games for admins while it's tested (global
    // ones come from the templates above); never a community challenge.
    (k !== 'packs' || (!!user?.isAdmin && !community));
  // Offered and matching the search and filters, before Bones.
  const kindMatching = (k: ChallengeKind) => kindOffered(k) && pickMatches(k, pick, pickText(k));
  const kindShown = (k: ChallengeKind) => kindMatching(k) && (!readyOnly || lockedAt(k) === null);
  // A game can sit in two groups (Hound Pinball: Play it yourself and One
  // on one); in the flat, filtered list it shows once.
  const seenKinds = new Set<ChallengeKind>();
  const visibleGroups = CHALLENGE_GROUPS.map((g) => ({
    ...g,
    sections: g.sections
      .map((sec) => ({
        ...sec,
        kinds: sec.kinds.filter((k) => {
          if (!kindShown(k) || (filtering && seenKinds.has(k))) return false;
          seenKinds.add(k);
          return true;
        }),
      }))
      .filter((sec) => sec.kinds.length > 0),
  })).filter((g) => g.sections.length > 0);
  const scrollRef = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  // Play again: the last three kinds of game you made yourself (not ones
  // you were invited to), newest first, with the last one's name. Only
  // for a friends' challenge, and only games this list offers.
  const [recentKinds, setRecentKinds] = useState<{ kind: ChallengeKind; lastName: string }[]>([]);
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !user?.id) return;
    let live = true;
    supabase
      .from('challenges')
      .select('kind, name, created_at, is_global')
      .eq('created_by', user.id)
      .order('created_at', { ascending: false })
      .limit(40)
      .then(({ data }) => {
        if (!live || !data) return;
        const seen = new Set<string>();
        const out: { kind: ChallengeKind; lastName: string }[] = [];
        for (const r of data as { kind: ChallengeKind; name: string; is_global: boolean | null }[]) {
          if (r.is_global || seen.has(r.kind)) continue;
          seen.add(r.kind);
          out.push({ kind: r.kind, lastName: r.name });
        }
        setRecentKinds(out);
      });
    return () => {
      live = false;
    };
  }, [user?.id]);

  const applyTemplate = (t: GlobalTemplate) => {
    // Set the kind first: picking 75 Day seeds its own length (see the
    // effect above), and the template's length should win.
    if (t.kind !== draftType) {
      setDraftType(t.kind);
      seededFromRematch.current = true;
    }
    setDraftName(t.name);
    setLength(String(t.durationDays));
    setJoinWindow(t.joinWindow);
    if (t.dailyGoalSteps) setDailyGoalSteps(t.dailyGoalSteps);
    if (t.distanceGoalUnit) setDistanceGoalUnit(t.distanceGoalUnit);
    if (t.distanceGoalMi) setDistanceGoalMi(t.distanceGoalMi);
    if (t.distanceGoalSteps) setDistanceGoalSteps(t.distanceGoalSteps);
    setDistanceSource(t.distanceSource ?? 'workouts');
    if (t.courseId && t.kind === 'journey') setCourseId(t.courseId);
    if (t.kind === 'golf') {
      setGolfHoles(t.durationDays >= 7 ? 18 : 9);
      setPrizeText(['500', '250', '100']);
    }
    if (t.kind === 'derby' || t.kind === 'shootout' || t.kind === 'football' || t.kind === 'bowling' || t.kind === 'ramproll' || t.kind === 'puttputt' || t.kind === 'pinball' || t.kind === 'range' || t.kind === 'breakaway' || t.kind === 'nets' || t.kind === 'threept' || t.kind === 'dunk' || t.kind === 'craps') setPrizeText(['500', '300', '200']);
    if (t.kind === 'titlebout') setPrizeText([String(DEFAULT_TITLE_PRIZES.champion), String(DEFAULT_TITLE_PRIZES.runnerUp), String(DEFAULT_TITLE_PRIZES.top10)]);
    setPoolCourseId(t.kind === 'distance' ? (t.courseId ?? null) : null);
    setNameError(null);
    setStep(2);
  };

  // Run it again (GA3): the template's fields, then what's the Global's own:
  // its prizes, who sees it and Move points. The sponsor starts empty
  // (Steve, Dec 2026: "Run it again starts with an empty slate for sponsor").
  const appliedAgain = useRef(false);
  const [againSource, setAgainSource] = useState<string | null>(null);
  const applyAgain = (a: GlobalAgain) => {
    applyTemplate(a);
    if (a.prizes) setPrizeText(a.prizes.map(String) as [string, string, string]);
    setAudience(a.audienceCountries);
    setStepCountsMove(a.countsMove);
  };
  useEffect(() => {
    if (!again || appliedAgain.current) return;
    appliedAgain.current = true;
    applyAgain(again);
    setAgainSource(again.sourceName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [again]);
  // New Global's step 1 (GA4): your last Globals to run again, and the
  // templates' chip.
  const [pastGlobals, setPastGlobals] = useState<GlobalChallenge[]>([]);
  useEffect(() => {
    if (!global || again) return;
    let live = true;
    listGlobalChallenges(true)
      .then((list) => live && setPastGlobals(recentGlobals(list)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [global, again]);
  const [templateGroup, setTemplateGroup] = useState<TemplateGroup | null>(null);
  const groupOfTemplate = (t: GlobalTemplate): TemplateGroup => (t.seasonal ? 'seasonal' : globalGroup(t.kind));

  // "At start" closes joining before anyone could have — only offered
  // for a challenge that starts on a later day.
  const joinWindowOptions = (['start', '1', '3', '7', 'end'] as JoinWindow[]).filter(
    (w) => !(w === 'start' && startInDays === 0),
  );
  const effectiveJoinWindow: JoinWindow = startInDays === 0 && joinWindow === 'start' ? '1' : joinWindow;
  const globalStartsAt = globalStartDate(startInDays);
  const globalJoinClosesAt = joinClosesAt(globalStartsAt, Number(length) || 1, effectiveJoinWindow);

  const toggleFriend = (userId: string) => {
    // Tic-Tac-Go and Rally singles are strictly 1v1 — picking someone
    // replaces the last pick.
    if (draftType === 'tictacgo' || draftType === 'horse' || draftType === 'bout' || draftType === 'chess' || (draftType === 'golf' && golfFormat === 'match') || (draftType === 'rally' && !rallyDoubles) || (draftType === 'pinball' && pinballDuel)) {
      setInvited((cur) => (cur.includes(userId) ? [] : [userId]));
      setRallyPartnerId(null);
      return;
    }
    // Soccer and Cricket: a tap adds someone to the other team (their
    // seat's own controls move them), a second tap takes them out. In
    // Cricket the order they're added is the batting order.
    if (draftType === 'soccer' || draftType === 'cricket' || draftType === 'baseball' || draftType === 'hoops') {
      if (invited.includes(userId)) {
        setInvited((cur) => cur.filter((id) => id !== userId));
        setSoccerSeats((cur) => {
          const next = new Map(cur);
          next.delete(userId);
          return next;
        });
      } else {
        setInvited((cur) => [...cur, userId]);
        setSoccerSeats((cur) => new Map(cur).set(userId, { team: 'b', position: 'forward' }));
      }
      return;
    }
    // Rally doubles: each tap moves a friend on — opponent, then partner,
    // then out — within one partner and two opponents.
    if (draftType === 'rally') {
      const opponents = invited.filter((id) => id !== rallyPartnerId);
      if (userId === rallyPartnerId) {
        setRallyPartnerId(null);
        setInvited((cur) => cur.filter((id) => id !== userId));
      } else if (invited.includes(userId)) {
        if (rallyPartnerId) {
          setInvited((cur) => cur.filter((id) => id !== userId));
        } else {
          setRallyPartnerId(userId);
        }
      } else if (opponents.length < 2) {
        setInvited((cur) => [...cur, userId]);
      } else if (!rallyPartnerId) {
        setRallyPartnerId(userId);
        setInvited((cur) => [...cur, userId]);
      }
      return;
    }
    setInvited((cur) => (cur.includes(userId) ? cur.filter((id) => id !== userId) : [...cur, userId]));
    // Deselecting the friend currently picked as Hunter would leave
    // hunterId pointing at someone no longer invited — fall back to
    // "You", same reasoning toggleBot already uses.
    setHunterId((cur) => (cur === userId ? 'me' : cur));
  };
  // Soccer: a picked player's team and position, under their row.
  const soccerSeatControls = (id: string) => {
    const seat = soccerSeats.get(id) ?? { team: 'b' as const, position: 'forward' as const };
    const setSeat = (patch: Partial<{ team: 'a' | 'b'; position: SoccerPosition }>) =>
      setSoccerSeats((cur) => new Map(cur).set(id, { ...seat, ...patch }));
    return (
      <View style={{ gap: 6, paddingTop: 2 }}>
        <SegmentedControl
          options={[
            { value: 'a' as const, label: 'My team' },
            { value: 'b' as const, label: 'Other team' },
          ]}
          value={seat.team}
          onChange={(team) => setSeat({ team })}
        />
        {/* Baseball: positions follow the batting order, shown here. */}
        {draftType === 'baseball' &&
          (() => {
            const side = invited.filter((x) => (soccerSeats.get(x)?.team ?? 'b') === seat.team);
            const order = seat.team === 'a' ? ['me', ...side] : side;
            const at = order.indexOf(id) + 1;
            return (
              <Text style={styles.footNote}>
                Bats {at}
                {at === 1 ? 'st' : at === 2 ? 'nd' : at === 3 ? 'rd' : 'th'} ·{' '}
                {positionsFor(at, order.length).map((x) => POSITION_SHORT[x]).join(', ')}
              </Text>
            );
          })()}
        {/* Cricket has no positions: everyone bats and bowls. */}
        {draftType === 'soccer' && (
          <SegmentedControl
            options={SOCCER_POSITIONS.map((p) => ({ value: p, label: SOCCER_POSITION_NAME[p] }))}
            value={seat.position}
            onChange={(position) => setSeat({ position })}
          />
        )}
      </View>
    );
  };

  const toggleBot = (id: string) => {
    setSelectedBots((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    // Deselecting the bot currently picked as Hunter would leave hunterId
    // pointing at someone no longer in the challenge — fall back to "You".
    setHunterId((cur) => (cur === id ? 'me' : cur));
  };

  const headStartLabel = headStart === 1 ? '1 day' : `${headStart} days`;
  const customLength = Number(length) || 1;
  const customLengthLabel = customLength === 1 ? '1 day' : `${customLength} days`;
  const friendsLoading = liveFriends === null && isSupabaseConfigured;
  const acceptedFriends = (liveFriends ?? []).filter((f) => f.status === 'accepted');
  // Mirrors usesDeviceSteps (src/challenges/scoring.ts) against this
  // draft's own in-progress state, not a saved Challenge — just for the
  // "Starts" picker's own footnote below, since a step-only challenge
  // has no intraday data to distinguish "Today" from "Now" with.
  const usesStepsOnly =
    draftType === 'steps' ||
    draftType === 'streak' ||
    (draftType === 'hunt' && scoringMethod === 'device_steps') ||
    draftType === 'tag' ||
    (draftType === 'distance' && distanceGoalUnit === 'steps');

  // Count Move points (0289): every game whose day is its own steps.
  const moveEligible = canCountMove({ kind: draftType, distanceGoalUnit: draftType === 'tag' ? 'steps' : distanceGoalUnit, scoringMethod });
  // The days from the start picked to the end of its month ("To Dec 31").
  const monthEnd = (() => {
    const s0 = crowd ? globalStartsAt : startsAtFor(startOption);
    const first = new Date(s0.getFullYear(), s0.getMonth(), s0.getDate());
    const last = new Date(s0.getFullYear(), s0.getMonth() + 1, 0);
    return {
      days: Math.round((last.getTime() - first.getTime()) / 86_400_000) + 1,
      label: last.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    };
  })();
  // A miles challenge: a goal each, and miles by hand (0304), for friends'
  // and community challenges (0305), not Globals.
  const milesOnly = draftType === 'distance' && distanceGoalUnit === 'miles' && !global;
  // Extended distance (0423): made at Create's usual length (a community one
  // up to 31 days, a friends' one 45), then extendedSetup stretches it.
  // Globals too (0430; Steve, Dec 2026: "Add Extended distance to Globals",
  // for 2,027 in 2027): the switch shows for any miles Distance.
  // 0534 (Steve, Dec 2026: "I want each person to see their goal towards 2
  // million move points"): a steps Distance too, each person's goal in
  // points (steps + Move points with Move points on).
  const extAllowed = draftType === 'distance';
  const extActive = extAllowed && extOn;
  // No top-three prizes where each person chases their own goal (0537;
  // Steve, Dec 2026: "You vs You"). Reaching it pays instead (0423).
  const canHavePrizes = global && draftType !== 'seventyfive' && draftType !== 'checklist' && draftType !== 'slots' && draftType !== 'longshot' && draftType !== 'bullseye' && !extActive;
  const extPoints = extActive && distanceGoalUnit === 'steps';
  const extStart = crowd ? globalStartsAt : startsAtFor(startOption);
  const extSpan = extendedSpan(extLength, extStart, extPickDays);
  const extGoalUnit = Math.max(0, Math.min(99999, Number(extGoalText) || 0));
  const extGoalMi = km ? kmGoal(extGoalUnit) : extGoalUnit;
  const extYear = extSpan.year;
  // What extendedSetup takes as the goal: miles, or points.
  const extGoalArg = extPoints ? distanceGoalSteps : extGoalMi;
  useEffect(() => {
    if (!extActive) return;
    setMilesEach(true);
    // Goals each: no group map or world tour.
    setPoolCourseId(null);
    setWorldPick(false);
    setLength(String(Math.min(extSpan.days, community ? 31 : 45)));
    if (distanceGoalUnit === 'miles') setDistanceGoalMi(Math.max(10, Math.min(1000, extGoalMi || 10)));
  }, [extActive, extSpan.days, community, extGoalMi, distanceGoalUnit]);
  // A points year starts at 2,000,000 each, with Move points on.
  useEffect(() => {
    if (!extPoints) return;
    if (!EXT_POINT_GOALS.includes(distanceGoalSteps)) setDistanceGoalSteps(2_000_000);
    if (moveEligible) setStepCountsMove(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extPoints]);
  const worldTour = !!global && draftType === 'distance' && distanceGoalUnit === 'miles' && poolCourseId === null && (worldPick ?? distanceGoalMi === 24901);

  const start = async (allowDuplicate = false) => {
    // The Hunt screen still reads static sample data unconditionally —
    // see mobile/README.md "What's not implemented" for why that's a
    // deliberate, separate follow-up. Everything else this saves is
    // read back for real: the Challenges list, Home's hero card, and
    // (for whoever gets invited below) their own invite card.
    // Re-checked here, not just trusted from the step-2 gate below — this
    // is the actual save call, and the wizard has a Back button that can
    // in principle return here more than once.
    if (!validateName()) {
      setStep(2);
      return;
    }
    if (!isSupabaseConfigured) {
      onFinish();
      return;
    }
    if (draftType === 'checklist' && checklistItems.length === 0) {
      setSaveError('Add at least one item to the list.');
      setStep(2);
      return;
    }
    if (community) {
      setSaveError(null);
      setSaving(true);
      try {
        const isDistance = draftType === 'distance';
        const isJourney = draftType === 'journey';
        const published = await publishCommunityChallenge({
          name: draftName.trim(),
          description: description.trim() || null,
          kind: draftType,
          durationDays: Number(length),
          startsAt: globalStartsAt,
          joinClosesAt: globalJoinClosesAt,
          orgOnly,
          dailyGoalSteps: draftType === 'streak' ? dailyGoalSteps : undefined,
          distanceGoalUnit: isDistance ? distanceGoalUnit : undefined,
          distanceGoalMi: isDistance && distanceGoalUnit === 'miles' ? distanceGoalMi : isJourney ? course.miles : undefined,
          distanceGoalSteps: isDistance && distanceGoalUnit === 'steps' ? distanceGoalSteps : undefined,
          bingoCardType: draftType === 'bingo' ? bingoCardType : undefined,
          bingoSize: draftType === 'bingo' ? bingoSize : undefined,
          courseId: isJourney ? course.id : isDistance && distanceGoalUnit === 'miles' ? (poolCourseId ?? undefined) : undefined,
          distanceSource: isDistance && distanceGoalUnit === 'miles' ? distanceSource : undefined,
          distancePerPerson: milesOnly ? milesEach : undefined,
          handMilesCap: milesOnly ? handCap : undefined,
        });
        // Extended distance (0423): its real length, goal and first day.
        if (extActive) {
          try {
            await extendedSetup(published.id, extSpan.days, extGoalArg, extSpan.startDay);
          } catch (e) {
            await supabaseChallengesProvider.deleteChallenge(published.id).catch(() => {});
            throw e;
          }
        }
        // Hound Pinball (0353): all the balls a day, when that's the pick.
        if (draftType === 'pinball' && pinballDayScore === 'total') {
          await pinballSetup(published.id, 'total').catch((e: Error) => Alert.alert('Published, but “every ball adds up” didn’t save', e.message));
        }
        // Hound Range (0365): the games, when not all four.
        if (draftType === 'range' && rangeGames.length !== RANGE_GAMES.length) {
          await setupRange(published.id, rangeGames).catch((e: Error) => Alert.alert('Published, but the games didn’t save', e.message));
        }
        // Putt-Putt (0335): 3 a day or Unlimited.
        if (draftType === 'puttputt') {
          await setupPutt(published.id, puttUnlimited || puttShort).catch((e: Error) =>
            Alert.alert('Published, but Unlimited didn’t save', e.message),
          );
          if (puttParty) {
            await setPuttParty(published.id, true).catch((e: Error) => Alert.alert('Published, but the Party course didn’t save', e.message));
          }
        }
        if (draftType === 'checklist') {
          await addChecklistItems(published.id, checklistToSave).catch((e: Error) =>
            Alert.alert('Published, but the list didn’t save', e.message),
          );
        }
        // Rides too (0307): on foot is the server's default.
        if (isDistance && distanceGoalUnit === 'miles' && distanceSource === 'workouts' && milesMode !== 'foot') {
          await setMilesCounts(published.id, milesMode).catch(() => {});
        }
        if (onOpenChallenge) onOpenChallenge(published.id);
        else onFinish();
      } catch (e) {
        setSaveError(e instanceof Error ? e.message : 'Could not publish that challenge — try again.');
      } finally {
        setSaving(false);
      }
      return;
    }
    if (global) {
      const sponsorProblem = sponsorDraftProblem(sponsorDraft);
      if (sponsorProblem) {
        setSaveError(sponsorProblem);
        return;
      }
      setSaveError(null);
      setSaving(true);
      try {
        const isDistance = draftType === 'distance';
        const isJourney = draftType === 'journey';
        const globalId = await publishGlobalChallenge({
          name: draftName.trim(),
          kind: draftType,
          durationDays: Number(length),
          startsAt: globalStartsAt,
          joinClosesAt: globalJoinClosesAt,
          dailyGoalSteps: draftType === 'streak' ? dailyGoalSteps : undefined,
          distanceGoalUnit: isDistance ? distanceGoalUnit : undefined,
          distanceGoalMi: isDistance && distanceGoalUnit === 'miles' ? distanceGoalMi : isJourney ? course.miles : undefined,
          distanceGoalSteps: isDistance && distanceGoalUnit === 'steps' ? distanceGoalSteps : undefined,
          bingoCardType: draftType === 'bingo' ? bingoCardType : undefined,
          bingoSize: draftType === 'bingo' ? bingoSize : undefined,
          courseId: isJourney ? course.id : isDistance && distanceGoalUnit === 'miles' ? (poolCourseId ?? undefined) : undefined,
          distanceSource: isDistance && distanceGoalUnit === 'miles' ? distanceSource : undefined,
        });
        // Extended distance (0430): its real length, the goal each and its
        // first day, before anyone sees it; a failure takes it back down.
        if (extActive) {
          try {
            await extendedSetup(globalId, extSpan.days, extGoalArg, extSpan.startDay);
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Count Move points (0289), when it's on: right away, before
        // anyone joins. A failure takes it back down.
        if (moveEligible && stepCountsMove) {
          try {
            await setGlobalCountsMove(globalId, true);
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        if (isDistance && distanceGoalUnit === 'miles' && distanceSource === 'workouts' && milesMode !== 'foot') {
          await setMilesCounts(globalId, milesMode).catch(() => {});
        }
        // Who it's for (0351), before anyone sees it: a failure takes it
        // back down rather than show it to everyone.
        if (audience.length > 0) {
          try {
            await setChallengeAudience(globalId, audience);
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // The Hound Open: its course, right away. Without it nobody could
        // join, so a failure takes it back down.
        if (draftType === 'golf') {
          try {
            await setupGlobalGolf(globalId, {
              course: golfCourse,
              holes: golfHoles,
              holesPerDay: golfDailyCap ? GOLF_HOLES_PER_DAY : 0,
              finishBones: golfFinishBones,
            });
            if (golfExtreme) await setGolfExtreme(globalId, true);
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Walk Around the World (0402): on or off as picked (the server also
        // turns it on for 24,901 miles together).
        if (isDistance && distanceGoalUnit === 'miles') {
          await setWorldTour(globalId, worldTour).catch(() => {});
        }
        // The Home Run Derby: its prizes and the sponsor's sign, right away.
        // Without it nobody could swing, so a failure takes it back down.
        if (draftType === 'derby') {
          try {
            await setupGlobalDerby(globalId, {
              prizes: {
                first: prizes[0],
                second: prizes[1],
                third: prizes[2],
                top10: bonesOf(derbyTop10Text, 500),
                longest: bonesOf(derbyLongestText, 1000),
                tenPlus: bonesOf(derbyTenPlusText, 200),
              },
              signBones: bonesOf(derbySignText, 100),
              signCap: Math.max(1, bonesOf(derbySignCapText, 20)),
            });
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // The Hound Shootout: its prizes, right away. Without them nobody
        // could join, so a failure takes it back down.
        if (draftType === 'shootout') {
          try {
            await setupGlobalShootout(globalId, {
              first: prizes[0],
              second: prizes[1],
              third: prizes[2],
              top10: bonesOf(shootTop10Text, 500),
              streak: bonesOf(shootStreakText, 1000),
              fifteen: bonesOf(shootFifteenText, 200),
            });
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Punt, Pass & Kick: its prizes and its events, right away (as the
        // Shootout's).
        if (draftType === 'football') {
          try {
            await setupGlobalFootball(
              globalId,
              { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(fbTop10Text, 500), longestRun: bonesOf(fbLongestText, 1000) },
              fbEvents.length > 0 ? fbEvents : ALL_EVENTS,
            );
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Kennel Lanes: its prizes and how the week is scored, right away.
        if (draftType === 'bowling') {
          try {
            await setupGlobalLanes(
              globalId,
              { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(lanesTop10Text, 500), highGame: bonesOf(lanesHighText, 1000) },
              lanesBestDays != null && lanesBestDays < Number(length) ? lanesBestDays : null,
            );
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Ramp Roll: its prizes, right away.
        if (draftType === 'ramproll') {
          try {
            await setupGlobalRamp(globalId, { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(rampTop10Text, 500), highGame: bonesOf(rampHighText, 1000) });
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Hound Pinball: how a day counts and its prizes, right away.
        if (draftType === 'pinball') {
          try {
            await setupGlobalPinball(globalId, { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(pinballTop10Text, 500) }, pinballDayScore);
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Hound Range: its games and prizes, right away.
        if (draftType === 'range') {
          try {
            await setupGlobalRange(globalId, { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(rangeTop10Text, 500) }, rangeGames);
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Putt-Putt: the Unlimited switch and its prizes, right away.
        if (draftType === 'puttputt') {
          try {
            await setupGlobalPutt(globalId, {
              unlimited: puttUnlimited,
              prizes: { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(puttTop10Text, 500), ace: bonesOf(puttAceText, 500) },
            });
            if (puttParty) await setPuttParty(globalId, true);
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Breakaway: its prizes, right away.
        if (draftType === 'breakaway') {
          try {
            await setupGlobalBreakaway(globalId, {
              places: [prizes[0], prizes[1], prizes[2]],
              top10: bonesOf(bkTop10Text, 500),
              td: bonesOf(bkTdText, 100),
            });
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Cricket Nets: its prizes and Training, right away.
        if (draftType === 'nets') {
          try {
            await setupGlobalNets(
              globalId,
              { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(netsTop10Text, 500), six: bonesOf(netsSixText, 100) },
              netsTraining,
            );
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // The 3-Point Contest: its prizes, right away.
        if (draftType === 'threept') {
          try {
            await setupGlobalThreePt(globalId, { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(threePtTop10Text, 500) });
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Hound Craps: its prizes and options, right away.
        if (draftType === 'craps') {
          try {
            await setupGlobalCraps(globalId, { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(crapsTop10Text, 500) });
            await setCrapsOptions(globalId, crapsOpts);
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Hound Dunk: its prizes, right away.
        if (draftType === 'dunk') {
          try {
            await setupGlobalDunk(globalId, { places: [prizes[0], prizes[1], prizes[2]], top10: bonesOf(dunkTop10Text, 500) });
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // The Title Bout: its prizes and the pick's Bones, right away (as
        // the Shootout's).
        if (draftType === 'titlebout') {
          try {
            await setupTitleBoutGlobal(
              globalId,
              { champion: prizes[0], runnerUp: prizes[1], top10: prizes[2], mostKos: bonesOf(tbKosText, 5000), fiveDays: bonesOf(tbFiveText, 5000) },
              bonesOf(tbPickText, 500),
            );
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Bullseye: the field, and its pool, right away.
        if (draftType === 'bullseye') {
          try {
            await setupBullseye(
              globalId,
              { far: Number(beFar) as 30 | 70 | 150, moon: beMoon, balloons: beBalloons, helper: beHelper === 'on', bounty: beGold === 'on' },
              bonesOf(bePoolText, 20000),
            );
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Long Shot: the range, and its pool, right away.
        if (draftType === 'longshot') {
          try {
            await setupLongShot(
              globalId,
              { place: lsPlace, far: Number(lsFar) as 1000 | 2000 | 3000, moon: lsMoon, bounty: lsGold === 'on' },
              bonesOf(lsPoolText, 20000),
            );
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        // Paw Slots: solo or packs, and its pool, right away.
        if (draftType === 'slots') {
          try {
            await setupSlots(globalId, Number(slotsTeams), bonesOf(slotsPoolText, 20000));
          } catch (e) {
            await deleteGlobalChallenge(globalId).catch(() => {});
            throw e;
          }
        }
        if (draftType === 'checklist') {
          await addChecklistItems(globalId, checklistToSave).catch((e: Error) =>
            Alert.alert('Published, but the list didn’t save', `${e.message} Take it down from the Admin screen and publish again.`),
          );
        }
        if (canHavePrizes && prizes.some((b) => b > 0)) {
          await setGlobalPrizes(globalId, prizes).catch((e: Error) =>
            Alert.alert('Published, but the prizes didn’t save', `${e.message} Set them from the Admin screen.`),
          );
        }
        const sponsor = sponsorFromDraft(sponsorDraft, draftType === 'golf');
        if (sponsor) {
          // The placements need 0203; without them, the plain line still saves.
          const save = usesPlacements(sponsor)
            ? setChallengeSponsorV2(globalId, sponsor).catch(() => setChallengeSponsor(globalId, sponsor))
            : setChallengeSponsor(globalId, sponsor);
          const saved = await save.then(
            () => true,
            (e: Error) => {
              Alert.alert('Published, but the sponsor didn’t save', `${e.message} Add it from the Admin screen.`);
              return false;
            },
          );
          // What they're paying (0371): a new sponsor typed in is found
          // from the Global once it's saved.
          if (saved && (sponsorDraft.priceText ?? '').trim()) {
            try {
              const sid = sponsor.sponsorId ?? (await getChallengeSponsor(globalId))?.sponsorId ?? null;
              await saveDraftPrice(sponsorDraft, globalId, sid);
            } catch (e) {
              Alert.alert('Published, but the price didn’t save', `${e instanceof Error ? e.message : ''} Set it on their report: Admin → Sponsor reports.`);
            }
          }
          // The sponsor's own prizes (0391).
          if (saved && (sponsorDraft.gifts ?? []).length > 0) {
            await saveDraftGifts(sponsorDraft.gifts, globalId, true).catch((e: Error) =>
              Alert.alert('Published, but the sponsor’s prizes didn’t save', `${e.message} Add them from the Global’s sponsor button on Admin.`),
            );
          }
        }
        onFinish();
      } catch (e) {
        setSaveError(e instanceof Error ? e.message : 'Could not publish that challenge — try again.');
      } finally {
        setSaving(false);
      }
      return;
    }
    const lockNow = lockedAt(draftType);
    if (lockNow !== null) {
      noteGameLevel('start_refused', draftType);
      setSaveError(
        'level' in lockNow
          ? `You can start this game at Level ${lockNow.level}. You can still join one. Pick another one.`
          : `This game opens at ${lockText(lockNow, currencyName)} by playing. Pick another one.`,
      );
      setStep(1);
      return;
    }
    if ((draftType === 'tictacgo' || draftType === 'horse' || draftType === 'bout' || (draftType === 'chess' && chessOpp === 'friend') || (draftType === 'golf' && golfFormat === 'match') || (draftType === 'rally' && !rallyDoubles) || (draftType === 'pinball' && pinballDuel && !global && !community)) && invited.length !== 1) {
      setSaveError(draftType === 'golf' ? 'Match play is one on one: pick one friend.' : draftType === 'pinball' ? 'One on one: pick one friend to play against.' : draftType === 'bout' ? 'A Hound Bout is one on one: pick one friend to fight.' : draftType === 'chess' ? 'Hound Chess is one on one: pick one friend, or play the Hound bot.' : 'Pick one friend to play against.');
      return;
    }
    if (draftType === 'craps' && !global && invited.length > CRAPS_FRIENDS) {
      setSaveError(`A Craps table seats 6: pick up to ${CRAPS_FRIENDS} friends.`);
      return;
    }
    if (draftType === 'rally' && rallyDoubles && (!rallyPartnerId || invited.length !== 3)) {
      setSaveError('Doubles needs a partner and two opponents.');
      return;
    }
    if (draftType === 'soccer') {
      const seats = invited.map((id) => soccerSeats.get(id)).filter((s): s is { team: 'a' | 'b'; position: SoccerPosition } => !!s);
      const sizeA = 1 + seats.filter((s) => s.team === 'a').length;
      const sizeB = seats.filter((s) => s.team === 'b').length;
      const keepersA = (myPosition === 'keeper' ? 1 : 0) + seats.filter((s) => s.team === 'a' && s.position === 'keeper').length;
      const keepersB = seats.filter((s) => s.team === 'b' && s.position === 'keeper').length;
      if (sizeB === 0) {
        setSaveError('Pick at least one player for the other team.');
        return;
      }
      if (sizeA > SOCCER_MAX_TEAM || sizeB > SOCCER_MAX_TEAM) {
        setSaveError(`A team has at most ${SOCCER_MAX_TEAM} players.`);
        return;
      }
      if (keepersA > 1 || keepersB > 1) {
        setSaveError('One keeper a team.');
        return;
      }
    }
    if (draftType === 'cricket') {
      const teams = invited.map((id) => soccerSeats.get(id)?.team ?? 'b');
      const sizeA = 1 + teams.filter((t) => t === 'a').length;
      const sizeB = teams.filter((t) => t === 'b').length;
      if (sizeB === 0) {
        setSaveError('Pick at least one player for the other side.');
        return;
      }
      if (sizeA > CRICKET_MAX_SIDE || sizeB > CRICKET_MAX_SIDE) {
        setSaveError(`A side has at most ${CRICKET_MAX_SIDE} players.`);
        return;
      }
      if (Number(length) < 2) {
        setSaveError('A match needs at least two days, one an innings.');
        return;
      }
    }
    if (draftType === 'baseball') {
      const teams = invited.map((id) => soccerSeats.get(id)?.team ?? 'b');
      const sizeA = 1 + teams.filter((t) => t === 'a').length;
      const sizeB = teams.filter((t) => t === 'b').length;
      if (sizeB === 0) {
        setSaveError('Pick at least one player for the other side.');
        return;
      }
      if (sizeA > BASEBALL_MAX_SIDE || sizeB > BASEBALL_MAX_SIDE) {
        setSaveError(`A side has at most ${BASEBALL_MAX_SIDE} players.`);
        return;
      }
      if (!(BASEBALL_INNINGS as readonly number[]).includes(Number(length))) {
        setSaveError('A game is 3, 5, 7 or 9 innings, one a day.');
        return;
      }
    }
    if (draftType === 'hoops') {
      const teams = invited.map((id) => soccerSeats.get(id)?.team ?? 'b');
      const sizeA = 1 + teams.filter((t) => t === 'a').length;
      const sizeB = teams.filter((t) => t === 'b').length;
      if (sizeB === 0 && !hoopsFillBots) {
        setSaveError('Pick at least one player for the other side, or fill the sides with bots.');
        return;
      }
      if (sizeA > HOOPS_MAX_SIDE || sizeB > HOOPS_MAX_SIDE) {
        setSaveError(`A side has at most ${HOOPS_MAX_SIDE} players.`);
        return;
      }
    }
    if (draftType === 'hunt' && !global && invited.length === 0 && selectedBots.length === 0) {
      setSaveError('Invite a friend or add a bot: a chase needs someone to chase, or be chased by.');
      return;
    }
    setSaveError(null);
    // Names aren't unique anywhere (two friend groups can each run a
    // "Weekly Step-Off"), but a second active challenge of your own with
    // the same name is almost always a slip — a retry after a late error,
    // or a tap on Start twice over two visits. Ask once.
    if (!allowDuplicate && user?.id) {
      const wanted = draftName.trim().toLowerCase();
      const mine = await supabaseChallengesProvider.listMyChallenges().catch(() => []);
      const twin = mine.find(
        (c) => c.createdBy === user.id && c.name.trim().toLowerCase() === wanted && new Date(c.endsAt).getTime() > Date.now(),
      );
      if (twin) {
        Alert.alert(`You already have an active “${twin.name}”`, 'Start another with the same name anyway, or change the name first.', [
          { text: 'Change the name', style: 'cancel', onPress: () => setStep(2) },
          { text: 'Start anyway', onPress: () => void start(true) },
        ]);
        return;
      }
    }
    setSaving(true);
    try {
      const isHunt = draftType === 'hunt';
      // Neither Tag nor Variety Bingo has any bot support — Tag because a
      // bot has no way to "pick" a target in the UI (see
      // 0045_tag_game_state.sql's own comment), Bingo because a bot's
      // steps/distance are simulated numbers (botSimulation.ts), never a
      // real, classifiable workout. 75 Day Challenge is personal
      // accountability run alongside real friends, not against an
      // opponent at all — a bot "doing" a diet/water/reading checklist
      // means nothing. Never sends one along even if selectedBots somehow
      // has stale entries from switching kind after picking bots, not
      // just because the "Bot opponents" step above is hidden for all of
      // these.
      // A Rally's bots are picked in its own team picker (they sit in
      // `invited` under their preset ids), not the generic bot step.
      const rallyBots =
        draftType === 'rally' || draftType === 'soccer' || draftType === 'cricket' || draftType === 'baseball' ? BOT_PRESETS.filter((b) => invited.includes(b.id)) : [];
      const chosenBots =
        draftType === 'rally' || draftType === 'soccer' || draftType === 'cricket' || draftType === 'baseball'
          ? rallyBots
          : draftType === 'tag' ||
              draftType === 'bingo' ||
              draftType === 'tictacgo' ||
              draftType === 'seventyfive' ||
              draftType === 'checklist' ||
              draftType === 'houndopoly' ||
              draftType === 'packs' ||
              draftType === 'hoops' ||
              draftType === 'horse' ||
              draftType === 'bout' ||
              draftType === 'roulette' ||
              draftType === 'chess' ||
              draftType === 'slots' ||
              draftType === 'longshot' ||
              draftType === 'bullseye' ||
              draftType === 'puttputt' ||
              draftType === 'ramproll' ||
              draftType === 'pinball' ||
              draftType === 'range' ||
              draftType === 'dunk' ||
              draftType === 'golf'
            ? []
            : BOT_PRESETS.filter((b) => selectedBots.includes(b.id));
      const roleFor = (id: string): HuntRole | undefined => (isHunt ? (id === hunterId ? 'hunter' : 'hunted') : undefined);
      const created = await supabaseChallengesProvider.createChallenge({
        name: draftName.trim(),
        kind: draftType,
        durationDays: Number(length),
        scoringMethod: isHunt ? scoringMethod : undefined,
        creatorRole: roleFor('me'),
        bots: chosenBots.map((b) => ({
          name: b.name,
          fitnessLevel: b.fitnessLevel,
          role: roleFor(b.id),
        })),
        headStartDays: isHunt ? headStart : undefined,
        // A Journey is scored in miles along its course, so it carries the
        // course's length the way a miles Distance challenge carries its target.
        // A Tag chase is played in steps, with no group target (0181).
        distanceGoalUnit: draftType === 'distance' ? distanceGoalUnit : draftType === 'tag' ? 'steps' : draftType === 'journey' ? 'miles' : undefined,
        distanceGoalMi:
          draftType === 'distance' && distanceGoalUnit === 'miles'
            ? distanceGoalMi
            : draftType === 'journey'
              ? course.miles
              : undefined,
        courseId:
          draftType === 'journey' ? course.id : draftType === 'distance' && distanceGoalUnit === 'miles' ? (poolCourseId ?? undefined) : undefined,
        distanceGoalSteps: draftType === 'distance' && distanceGoalUnit === 'steps' ? distanceGoalSteps : undefined,
        tagMode: draftType === 'tag' ? 'chase' : undefined,
        tagHeadStart: draftType === 'tag' ? Number(tagHeadStart) : undefined,
        raceScene: draftType === 'tag' || draftType === 'hunt' ? raceScene : undefined,
        dailyGoalSteps: draftType === 'streak' ? dailyGoalSteps : undefined,
        stepRivals: draftType === 'steps' ? stepRivals : undefined,
        stepBounties: draftType === 'steps' ? stepBounties : undefined,
        blackoutLastDay: draftType === 'steps' ? stepBlackout : undefined,
        countsMove: moveEligible ? stepCountsMove : undefined,
        distanceSource: draftType === 'distance' && distanceGoalUnit === 'miles' ? distanceSource : undefined,
        distancePerPerson: milesOnly ? milesEach : undefined,
        handMilesCap: milesOnly ? handCap : undefined,
        milesOnFoot: draftType === 'distance' && distanceGoalUnit === 'miles' && distanceSource === 'workouts' ? milesMode === 'foot' : undefined,
        milesRidesOnly: draftType === 'distance' && distanceGoalUnit === 'miles' && distanceSource === 'workouts' && milesMode === 'rides' ? true : undefined,
        bingoCardType: draftType === 'bingo' ? bingoCardType : undefined,
        bingoSize: draftType === 'bingo' ? bingoSize : undefined,
        checklistItems: draftType === 'checklist' ? checklistToSave : undefined,
        startsAt: startsAtFor(startOption).toISOString(),
        organizationId: challengeScope === 'org' && myOrgId ? myOrgId : undefined,
      });
      // Extended distance (0423): its real length, goal and first day.
      if (extActive) {
        try {
          await extendedSetup(created.id, extSpan.days, extGoalArg, extSpan.startDay);
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (canHavePot && potChoice !== 'none') {
        await setChallengePot(created.id, Number(potChoice)).catch((e: Error) =>
          Alert.alert('Created, but the pot didn’t save', e.message),
        );
      }
      // Hound Pinball (0353): set up as it's made; the creator's pick of how a day counts.
      if (draftType === 'pinball' && pinballDayScore === 'total') {
        try {
          await pinballSetup(created.id, 'total');
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      // Hound Range (0365): set up as it's made; the creator's games.
      if (draftType === 'range' && rangeGames.length !== RANGE_GAMES.length) {
        try {
          await setupRange(created.id, rangeGames);
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      // Putt-Putt (0335): set up as it's made; the creator's 3 a day or Unlimited.
      if (draftType === 'puttputt') {
        try {
          await setupPutt(created.id, puttUnlimited || puttShort);
          if (puttParty) await setPuttParty(created.id, true);
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      // Hound Craps (0417): the creator's options, before anyone rolls.
      if (draftType === 'craps') {
        try {
          await setCrapsOptions(created.id, crapsOpts);
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (draftType === 'tictacgo') {
        try {
          await setupTicTacGoBoard(created.id, tictacgoDifficulty, tictacgoBoard, tictacgoWindow);
        } catch (e) {
          // A game with no board can't be played — don't leave it behind.
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      // A bot picked as a preset is now a real challenge_bots row; the
      // server wants that row's id.
      const createdBots = rallyBots.length > 0 ? await supabaseChallengesProvider.listBots(created.id).catch(() => []) : [];
      const resolve = (id: string) => {
        const preset = BOT_PRESETS.find((b) => b.id === id);
        if (!preset) return id;
        const bot = createdBots.find((b) => b.name === preset.name);
        if (!bot) throw new Error(`${preset.name} didn’t get added to the match.`);
        return bot.id;
      };
      if (draftType === 'cricket') {
        try {
          const seats: CricketSeat[] = [
            { id: user?.id ?? '', team: 'a' },
            ...invited.map((id) => ({ id: resolve(id), team: soccerSeats.get(id)?.team ?? ('b' as const) })),
          ];
          await setupCricket(created.id, seats);
          // 0234: bat and bowl yourself; an older server just plays itself.
          if (cricketHandsOn) await setCricketHandsOn(created.id, true).catch(() => {});
        } catch (e) {
          // A match with no sides can't be played — don't leave it behind.
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (draftType === 'baseball') {
        try {
          const seats: BaseballSeat[] = [
            { id: user?.id ?? '', team: 'a' },
            ...invited.map((id) => ({ id: resolve(id), team: soccerSeats.get(id)?.team ?? ('b' as const) })),
          ];
          await setupBaseball(created.id, seats, { handsOn: baseballHandsOn });
        } catch (e) {
          // A game with no sides can't be played — don't leave it behind.
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (draftType === 'hoops') {
        try {
          await setupHoops(created.id, {
            shotSteps: hoopsShot,
            daysPerQuarter: Number(length) >= 8 ? 2 : 1,
            fillBots: hoopsFillBots,
            handsOn: hoopsHandsOn,
            players: [
              { userId: user?.id ?? '', team: 'home' },
              ...invited.map((id) => ({ userId: id, team: (soccerSeats.get(id)?.team ?? 'b') === 'a' ? ('home' as const) : ('away' as const) })),
            ],
          });
        } catch (e) {
          // A game with no sides can't be played — don't leave it behind.
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (draftType === 'golf') {
        try {
          await setupGolf(created.id, {
            course: golfCourse,
            holes: golfHoles,
            format: golfFormat,
            handsOn: golfHandsOn,
            holesPerDay: golfDailyCap ? GOLF_HOLES_PER_DAY : 0,
            players: [user?.id ?? '', ...invited],
          });
          if (golfExtreme) await setGolfExtreme(created.id, true);
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (draftType === 'chess') {
        try {
          await setupChess(created.id, chessOpp === 'friend' ? null : chessOpp);
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      // Bullseye: the field, before anyone shoots.
      if (draftType === 'bullseye') {
        try {
          await setupBullseye(created.id, { far: Number(beFar) as 30 | 70 | 150, moon: beMoon, balloons: beBalloons, helper: beHelper === 'on', bounty: beGold === 'on' });
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      // Long Shot: the range, before anyone fires.
      if (draftType === 'longshot') {
        try {
          await setupLongShot(created.id, { place: lsPlace, far: Number(lsFar) as 1000 | 2000 | 3000, moon: lsMoon, bounty: lsGold === 'on' });
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      // Paw Slots: solo or packs, before anyone joins.
      if (draftType === 'slots') {
        try {
          await setupSlots(created.id, Number(slotsTeams));
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (draftType === 'bout') {
        try {
          await setupBout(created.id, Number(length));
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (draftType === 'horse') {
        try {
          await setupHorse(created.id, horseWord, { handsOn: horseHandsOn, stakes: horseStakes });
        } catch (e) {
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (draftType === 'soccer') {
        try {
          const seats: SoccerSeat[] = [
            { id: user?.id ?? '', team: 'a', position: myPosition },
            ...invited.map((id) => ({ id: resolve(id), ...(soccerSeats.get(id) ?? { team: 'b' as const, position: 'forward' as const }) })),
          ];
          await setupSoccer(created.id, soccerShot, seats);
        } catch (e) {
          // A match with no line-ups can't be played — don't leave it behind.
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      if (draftType === 'rally') {
        try {
          await setupRally(
            created.id,
            rallyServe,
            rallyWindow,
            rallyDoubles && rallyPartnerId ? resolve(rallyPartnerId) : null,
            invited.filter((id) => !rallyDoubles || id !== rallyPartnerId).map(resolve),
          );
        } catch (e) {
          // Same as Tic-Tac-Go: a match with no serve can't be played.
          await supabaseChallengesProvider.deleteChallenge(created.id).catch(() => {});
          throw e;
        }
      }
      // Best-effort, same reasoning as ChallengeDetailScreen's own
      // inviteFriend: the challenge itself already saved successfully by
      // this point, so one invite failing (a stale friendship row,
      // whatever) shouldn't read as "could not save that challenge" —
      // Promise.all would reject the whole thing on the first failure.
      await Promise.allSettled(
        invited
          .filter((id) => !BOT_PRESETS.some((b) => b.id === id))
          // A game against the Hound bot has nobody else in it.
          .filter(() => !(draftType === 'chess' && chessOpp !== 'friend'))
          .map((friendUserId) =>
            supabaseChallengesProvider.inviteFriendToChallenge(created.id, friendUserId, roleFor(friendUserId)),
          ),
      );
      // 0185: onto the clubs picked, best-effort like the invites (it can
      // be posted again from the challenge's Details).
      if (clubIds.length > 0 && CLUB_KINDS.includes(draftType)) {
        await postToClubs(created.id, clubIds).catch(() => {});
      }
      onFinish();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save that challenge — try again.');
    } finally {
      setSaving(false);
    }
  };

  const playAgain =
    crowd || rematch
      ? []
      : recentKinds.filter((r) => CHALLENGE_GROUPS.some((g) => g.sections.some((sec) => sec.kinds.includes(r.kind))) && kindOffered(r.kind) && lockedAt(r.kind) === null).slice(0, 3);
  // The matching games still locked, hidden while "Ready to start only" is on.
  const lockedMatching = readyOnly
    ? CHALLENGE_GROUPS.flatMap((g) => g.sections.flatMap((sec) => sec.kinds))
        .filter((k, i, all) => all.indexOf(k) === i && kindMatching(k) && lockedAt(k) !== null)
        .sort((a, b) => lockDistance(gameLevels, lockedAt(a)!) - lockDistance(gameLevels, lockedAt(b)!))
    : [];
  // The next level's games, from what this kind of challenge offers.
  const nextGames = global
    ? null
    : nextLevelGames(
        gameLevels,
        CHALLENGE_GROUPS.flatMap((g) => g.sections.flatMap((sec) => sec.kinds)).filter((k, i, all) => all.indexOf(k) === i && kindOffered(k)),
      );
  const anyLocked = !global && CHALLENGE_TYPES.some((t) => kindOffered(t.id) && lockedAt(t.id) !== null);
  const shownCount = visibleGroups.reduce((n, g) => n + g.sections.reduce((m, sec) => m + sec.kinds.length, 0), 0);

  return (
    <SafeAreaView edges={picker ? [] : ['top']} style={{ flex: 1 }}>
    <View style={{ flex: 1 }}>
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.container}
      // The list's "Or your own" field and the sponsor fields sit low on
      // the screen; without these the keyboard covers what's being typed.
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      {!picker && (
        <>
          <BackRow label="Cancel" onBack={onCancel} icon="close" />
          <View style={styles.stepsBar}>
            {[1, 2, 3].map((n) => (
              <View key={n} style={[styles.stepDot, n <= step && styles.stepDotOn]} />
            ))}
          </View>
          <Text style={text.eyebrow}>STEP {step} OF 3</Text>
        </>
      )}

      {step === 1 && (
        <View style={{ gap: 20 }}>
          {!global && !rematch && !picker && communityStatus?.enabled && (
            // Two clear choices (Steve, Dec 2026: "make that more prominent,
            // the difference between invite with friends and anyone with a
            // code"), not a small switch.
            <View style={{ gap: 8 }}>
              <Text style={styles.fieldLabel}>Who can join</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {(
                  [
                    {
                      on: !community,
                      Icon: UsersThreeIcon,
                      title: 'People I invite',
                      body: 'Your friends, picked by you, and bots where they can play. Private.',
                      press: () => pickCommunity(false),
                    },
                    {
                      on: community,
                      Icon: QrCodeIcon,
                      title: 'Anyone with the code',
                      body: communityStatus?.publishProblem
                        ? communityStatus.publishProblem
                        : 'Share a code or link: people join as they go. Great for a month-long goal.',
                      press: () => pickCommunity(true),
                      locked: !!communityStatus?.publishProblem,
                    },
                  ] as { on: boolean; Icon: typeof QrCodeIcon; title: string; body: string; press: () => void; locked?: boolean }[]
                ).map((o) => (
                  <Pressable
                    key={o.title}
                    onPress={o.press}
                    style={[styles.joinCard, o.on && styles.joinCardOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: o.on }}
                    accessibilityLabel={`${o.title}. ${o.body}`}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <o.Icon size={24} color={o.on ? colors.accent : withAlpha(colors.text, 0.6)} weight={o.on ? 'fill' : 'regular'} />
                      {o.locked ? (
                        <LockSimpleIcon size={15} color={withAlpha(colors.text, 0.45)} />
                      ) : o.on ? (
                        <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                      ) : null}
                    </View>
                    <Text style={[styles.joinTitle, o.on && { color: colors.text }]}>{o.title}</Text>
                    <Text style={styles.joinBody}>{o.body}</Text>
                  </Pressable>
                ))}
              </View>
              {community && (
                <Text style={styles.footNote}>
                  A community challenge: anyone with its code, link or QR code can join until the day you pick. It isn&rsquo;t listed anywhere, and it&rsquo;s people only.
                </Text>
              )}
            </View>
          )}
          {global && (
            <View style={{ gap: 10 }}>
              <View style={styles.rematchNote}>
                <GlobeHemisphereWestIcon size={15} color={colors.accentActive} />
                <Text style={[styles.typeDesc, { flex: 1 }]}>
                  A Global Hound Challenge shows on everyone’s Today screen, and anyone can join it until joining
                  closes.
                </Text>
              </View>
              {/* New Global (Dec 2026, GA4): one search for templates and games, your last Globals
                  to run again, then the templates a kind at a time. */}
              <TextField
                label=""
                icon={<MagnifyingGlassIcon size={18} color={withAlpha(colors.text, 0.55)} />}
                placeholder="Search templates and games"
                value={pick.query}
                onChangeText={(query) => setPick((f) => ({ ...f, query }))}
                returnKeyType="search"
                autoCorrect={false}
                accessibilityLabel="Search templates and games"
              />
              {pastGlobals.length > 0 && !filtering && (
                <View style={{ gap: 8 }}>
                  <Text style={styles.groupLabel}>Run one again</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                    {pastGlobals.map((c) => {
                      const PastIcon = CHALLENGE_KIND_ICON[c.kind];
                      const type = CHALLENGE_TYPES.find((ct) => ct.id === c.kind);
                      return (
                        <Pressable
                          key={c.id}
                          onPress={() => {
                            applyAgain(globalAgainFrom(c));
                            setAgainSource(c.name);
                          }}
                          style={styles.againCard}
                          accessibilityRole="button"
                          accessibilityLabel={`Run ${c.name} again`}
                        >
                          <View style={[styles.againIcon, { backgroundColor: type?.tint }]}>
                            <PastIcon size={16} color={type?.iconColor} />
                          </View>
                          <View style={{ gap: 1, maxWidth: 170 }}>
                            <Text style={styles.typeName} numberOfLines={1}>
                              {c.name}
                            </Text>
                            <Text style={styles.againLast} numberOfLines={1}>
                              {c.durationDays} days · {globalDayLine(c)} · {c.participantCount} played
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}
              <Text style={text.h2}>Start from a template</Text>
              {!filtering && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {TEMPLATE_GROUPS.map((g) => {
                    const n = GLOBAL_TEMPLATES.filter((t) => groupOfTemplate(t) === g.id).length;
                    if (n === 0) return null;
                    const on = templateGroup === g.id;
                    return (
                      <Pressable
                        key={g.id}
                        onPress={() => setTemplateGroup(on ? null : g.id)}
                        style={[styles.chip, styles.pickChip, on && styles.chip3DOn]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                      >
                        <Text style={[styles.chipText, on && { color: '#fff' }]}>
                          {g.title} · {n}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
              {(() => {
                const shown = GLOBAL_TEMPLATES.filter(
                  (t) => matchesTemplate(t, pick.query) && (filtering || templateGroup === null || groupOfTemplate(t) === templateGroup),
                );
                if (shown.length === 0) return <Text style={styles.typeDesc}>No template matches that. The games below do.</Text>;
                return shown.map((t) => {
                  const TypeIcon = CHALLENGE_KIND_ICON[t.kind];
                  const type = CHALLENGE_TYPES.find((ct) => ct.id === t.kind);
                  return (
                    <Pressable key={t.id} onPress={() => applyTemplate(t)} style={styles.templateRow} accessibilityRole="button" accessibilityLabel={`${t.name}. ${t.blurb} ${t.durationDays} days.`}>
                      <View style={[styles.templateIcon, { backgroundColor: type?.tint }]}>
                        <TypeIcon size={16} color={type?.iconColor} />
                      </View>
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={styles.typeName} numberOfLines={1}>
                          {t.name}
                          <Text style={styles.typeDesc}> · {t.durationDays} days</Text>
                        </Text>
                        <Text style={styles.typeDesc} numberOfLines={1}>
                          {t.blurb}
                        </Text>
                      </View>
                      <ArrowRightIcon size={14} color={withAlpha(colors.text, 0.45)} />
                    </Pressable>
                  );
                });
              })()}
            </View>
          )}
          {!picker && <Text style={text.h2}>{global ? 'Or pick the game' : 'Pick the game'}</Text>}
          {playAgain.length > 0 && !filtering && (
            <View style={{ gap: 8 }}>
              <Text style={styles.groupLabel}>Play again</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {playAgain.map((r) => {
                  const t = CHALLENGE_TYPES.find((ct) => ct.id === r.kind);
                  if (!t) return null;
                  const TypeIcon = CHALLENGE_KIND_ICON[t.id];
                  const picked = !picker && draftType === t.id;
                  return (
                    <Pressable
                      key={r.kind}
                      onPress={() => (picker ? picker.onPicked(t.id, { pinballDuel: false }) : setDraftType(t.id))}
                      style={[styles.againCard, picked && styles.typeRowOn]}
                      accessibilityRole="button"
                      accessibilityLabel={`${t.name}, last: ${r.lastName}`}
                    >
                      <View style={[styles.againIcon, { backgroundColor: t.tint }]}>
                        <TypeIcon size={16} color={t.iconColor} weight={t.id === 'hunt' ? 'fill' : 'regular'} />
                      </View>
                      <View style={{ gap: 1, maxWidth: 170 }}>
                        <Text style={styles.typeName} numberOfLines={1}>
                          {t.id === 'hunt' ? huntKindName() : t.name}
                        </Text>
                        <Text style={styles.againLast} numberOfLines={1}>
                          Last: {r.lastName}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}
          {/* Find a game: search, who, what kind, and only what you can start. */}
          <View style={{ gap: 10 }}>
            {!global && (
            <TextField
              label=""
              icon={<MagnifyingGlassIcon size={18} color={withAlpha(colors.text, 0.55)} />}
              placeholder="Search: golf, race, bingo, chess…"
              value={pick.query}
              onChangeText={(query) => setPick((f) => ({ ...f, query }))}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel="Search games"
            />
            )}
            <PickChips label="Who’s playing" options={WHO_NAMES} value={pick.who} onChange={(who) => setPick((f) => ({ ...f, who }))} styles={styles} />
            <PickChips label="What kind" options={WHAT_NAMES} value={pick.what} onChange={(what) => setPick((f) => ({ ...f, what }))} styles={styles} />
            <View style={styles.pickCountRow}>
              <Text style={styles.pickCount}>{shownCount === 1 ? '1 game' : `${shownCount} games`}</Text>
              {anyLocked && !readyOnly && (
                <Pressable onPress={() => setReadyOnly(true)} hitSlop={8} accessibilityRole="button">
                  <Text style={styles.pickClear}>Hide what&rsquo;s coming</Text>
                </Pressable>
              )}
            </View>
          </View>
          {visibleGroups.map((group) => (
            <View key={group.id} style={{ gap: 10 }}>
              {visibleGroups.length > 1 && !filtering && (
                <View style={{ gap: 2 }}>
                  <Text style={styles.groupLabel}>{group.label}</Text>
                  <Text style={styles.groupSub}>{group.sub}</Text>
                </View>
              )}
              {group.sections.map((section, si) => (
              <View key={si} style={{ gap: 10 }}>
                {!!section.title && !filtering && <Text style={styles.sectionTitle}>{section.title}</Text>}
                {section.kinds
                  .map((kindId) => {
                  const t = CHALLENGE_TYPES.find((ct) => ct.id === kindId);
                  if (!t) return null;
                  const lock = lockedAt(t.id);
                  const locked = lock !== null;
                  const picked = !picker && draftType === t.id;
                  const TypeIcon = CHALLENGE_KIND_ICON[t.id];
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() => {
                        if (locked) {
                          noteGameLevel('locked_tap', t.id);
                          setLockedSheet(t.id);
                          return;
                        }
                        // Hound Pinball from One on one starts as 1 on 1.
                        if (picker) {
                          picker.onPicked(t.id, { pinballDuel: t.id === 'pinball' && group.id === 'one' });
                          return;
                        }
                        if (t.id === 'pinball') setPinballDuel(group.id === 'one');
                        setDraftType(t.id);
                      }}
                      style={[styles.typeRow, picked && styles.typeRowOn]}
                      accessibilityRole="button"
                      accessibilityLabel={lock ? `${t.name}, locked: start it at ${lockText(lock, currencyName)}` : t.name}
                    >
                      <View style={[styles.typeIcon, { backgroundColor: t.tint }, locked && styles.typeIconLocked]}>
                        <TypeIcon size={19} color={t.iconColor} weight={t.id === 'hunt' ? 'fill' : 'regular'} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={styles.typeNameRow}>
                          <Text style={[styles.typeName, { flexShrink: 1 }]}>{t.id === 'hunt' ? huntKindName() : t.name}</Text>
                          {!locked && newlyOpen.has(t.id) && <Text style={styles.newTag}>New</Text>}
                          {THREE_D_KINDS.has(t.id) && (
                            <View style={styles.threeDTag}>
                              <CubeIcon size={11} color={colors.accentActive} weight="fill" />
                              <Text style={styles.threeDTagText}>3D</Text>
                            </View>
                          )}
                          {lock && 'level' in lock && <Text style={styles.lvTag}>Lv {lock.level}</Text>}
                        </View>
                        {lock ? (
                          <View style={{ gap: 5, marginTop: 2 }}>
                            <View style={styles.lockTrack}>
                              <View
                                style={[
                                  styles.lockFill,
                                  {
                                    width: `${Math.round(
                                      ('level' in lock
                                        ? shareToLevel(gameLevels?.xp ?? 0, lock.level)
                                        : Math.min(1, (gameLevels?.earned ?? 0) / Math.max(1, lock.bones))) * 100,
                                    )}%`,
                                  },
                                ]}
                              />
                            </View>
                            <Text style={styles.typeDesc}>
                              {'level' in lock
                                ? `Start it at Level ${lock.level} · ${lockDistance(gameLevels, lock).toLocaleString()} XP to go`
                                : `${(gameLevels?.earned ?? 0).toLocaleString()} of ${lockText(lock, currencyName)}`}
                            </Text>
                          </View>
                        ) : (
                          <Text style={styles.typeDesc}>{picked ? t.desc : TAGLINES[t.id]}</Text>
                        )}
                        {!locked && !!GAME_TAGS[t.id]?.length && (
                          <View style={styles.tags}>
                            {GAME_TAGS[t.id]!.map((tag) => (
                              <Text key={tag.text} style={[styles.tag, { backgroundColor: withAlpha(TAG_TONE[tag.tone], 0.18) }]}>
                                {tag.text}
                              </Text>
                            ))}
                          </View>
                        )}
                      </View>
                      {locked ? (
                        <LockSimpleIcon size={16} color={withAlpha(colors.text, 0.4)} />
                      ) : picker ? (
                        <CaretRightIcon size={16} color={withAlpha(colors.text, 0.4)} />
                      ) : picked ? (
                        <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                      ) : (
                        <CircleIcon size={18} color={colors.neutral700} />
                      )}
                    </Pressable>
                  );
                })}
              </View>
              ))}
            </View>
          ))}
          {shownCount === 0 && (
            <View style={styles.pickEmpty}>
              <Text style={styles.typeName}>{lockedMatching.length > 0 ? 'Nothing you can start yet matches that.' : 'Nothing matches that.'}</Text>
              <Pressable onPress={() => setPick({ query: '', who: null, what: null })} hitSlop={8} accessibilityRole="button">
                <Text style={styles.pickClear}>Clear search and filters</Text>
              </Pressable>
            </View>
          )}
          {nextGames && gameLevels ? (
            <NextGamesCard
              levels={gameLevels}
              next={nextGames}
              nameOf={(k) => CHALLENGE_TYPES.find((ct) => ct.id === k)?.name ?? k}
              showing={!readyOnly}
              onHowTo={() => setLadderOpen(true)}
              onSeeComing={() => {
                if (readyOnly) noteGameLevel('see_coming');
                setReadyOnly((r) => !r);
              }}
            />
          ) : (
            lockedMatching.length > 0 &&
            lockedAt(lockedMatching[0]) && (
              // The next game to open, and a way to see the locked ones.
              <Pressable onPress={() => setReadyOnly(false)} accessibilityRole="button" style={styles.pickLocked}>
                <LockSimpleIcon size={16} color={withAlpha(colors.text, 0.5)} />
                <Text style={[styles.typeDesc, { flex: 1 }]}>
                  {CHALLENGE_TYPES.find((ct) => ct.id === lockedMatching[0])?.name ?? lockedMatching[0]} opens at{' '}
                  {lockText(lockedAt(lockedMatching[0])!, currencyName)}
                  {lockedMatching.length > 1 ? ` · ${lockedMatching.length - 1} more locked` : ''} · Show ›
                </Text>
              </Pressable>
            )
          )}
          {anyLocked && (
            <Text style={styles.typeDesc}>Invited to a game you can&rsquo;t start yet? You can always join it.</Text>
          )}
        </View>
      )}

      {step === 2 && (
        <View style={{ gap: 16 }}>
          {global && againSource && (
            <View style={styles.rematchNote}>
              <ArrowsClockwiseIcon size={15} color={colors.accentActive} />
              <Text style={[styles.typeDesc, { flex: 1 }]}>
                Again: {againSource}, with its game, length, prizes and who sees it. Pick the start day, and a sponsor if
                there is one.
              </Text>
            </View>
          )}
          {rematch && (
            <View style={styles.rematchNote}>
              <ArrowsClockwiseIcon size={15} color={colors.accentActive} />
              <Text style={[styles.typeDesc, { flex: 1 }]}>
                Rematch of {rematch.sourceName} — same game, rules, and people. Change anything you like.
                {rematch.skippedCount > 0
                  ? ` (${rematch.skippedCount} ${rematch.skippedCount === 1 ? 'person isn’t' : 'people aren’t'} your friend yet, so they’re not re-invited.)`
                  : ''}
              </Text>
            </View>
          )}
          <Text style={text.h2}>Set the rules</Text>
          <TextField
            label="Challenge name"
            value={draftName}
            onChangeText={(t) => {
              setDraftName(t);
              if (nameError) setNameError(null);
            }}
            placeholder="Name your challenge"
            // The server's limit (0090_security_hardening.sql); a
            // community challenge's is 40 (0152).
            maxLength={community ? 40 : 60}
            error={nameError ?? undefined}
          />
          {community && (
            <TextField
              label="One line about it (optional)"
              value={description}
              onChangeText={setDescription}
              placeholder="Most steps in two weeks wins."
              maxLength={120}
            />
          )}
          {community && !!myOrgId && (
            <View style={styles.huntBlockHeader}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.fieldLabel}>Only my organization</Text>
                <Text style={styles.footNote}>Only people in your organization can join with the code.</Text>
              </View>
              <Switch value={orgOnly} onValueChange={setOrgOnly} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
            </View>
          )}
          {crowd ? (
            <>
              <View style={{ gap: 5 }}>
                <View style={styles.huntBlockHeader}>
                  <Text style={styles.fieldLabel}>Starts</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Pressable
                      onPress={() => setStartInDays((d) => Math.max(0, d - 1))}
                      disabled={startInDays === 0}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="A day earlier"
                      style={[styles.dayNudge, startInDays === 0 && { opacity: 0.3 }]}
                    >
                      <CaretLeftIcon size={18} color={colors.accentActive} />
                    </Pressable>
                    <Text style={styles.huntBlockValue}>{startsLabel(startInDays)}</Text>
                    <Pressable
                      onPress={() => setStartInDays((d) => Math.min(maxStartDays, d + 1))}
                      disabled={startInDays >= maxStartDays}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="A day later"
                      style={[styles.dayNudge, startInDays >= maxStartDays && { opacity: 0.3 }]}
                    >
                      <CaretRightIcon size={18} color={colors.accentActive} />
                    </Pressable>
                  </View>
                </View>
                <Slider
                  minimumValue={0}
                  maximumValue={maxStartDays}
                  step={1}
                  value={startInDays}
                  onValueChange={(v) => setStartInDays(Math.round(v))}
                  minimumTrackTintColor={colors.accent}
                  maximumTrackTintColor={colors.neutral700}
                  thumbTintColor={colors.accent}
                />
                <Text style={styles.footNote}>
                  Starts at the beginning of that day, so the whole day counts. Publishing ahead gives people time to
                  see it and join before it begins.
                </Text>
              </View>
              <View style={{ gap: 5 }}>
                <Text style={styles.fieldLabel}>Joining closes</Text>
                <SegmentedControl
                  options={joinWindowOptions.map((w) => ({ value: w, label: JOIN_WINDOW_LABEL[w] }))}
                  value={effectiveJoinWindow}
                  onChange={setJoinWindow}
                />
                <Text style={styles.footNote}>
                  {effectiveJoinWindow === 'end'
                    ? 'People can join any time until it ends.'
                    : effectiveJoinWindow === 'start'
                      ? `People can join until it starts on ${globalStartsAt.toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}.`
                    : `People can join until ${globalJoinClosesAt.toLocaleDateString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                      })}, ${JOIN_WINDOW_LABEL[effectiveJoinWindow].slice(1)} after it starts.`}
                  {draftType === 'steps' && effectiveJoinWindow !== 'start'
                    ? ' Late joiners start from zero in a Step Race, so a short window keeps it fair.'
                    : ''}
                </Text>
              </View>
            </>
          ) : extActive && extLength === 'next_year' ? null : (
          <View style={{ gap: 5 }}>
            <Text style={styles.fieldLabel}>Starts</Text>
            <SegmentedControl
              options={[
                { value: 'today', label: 'Today' },
                { value: 'now', label: 'Now' },
                { value: 'tomorrow', label: 'Tomorrow' },
              ]}
              value={startOption}
              onChange={setStartOption}
            />
            <Text style={styles.footNote}>
              {startOption === 'today'
                ? 'Starts at midnight this morning: everything from today counts, steps, miles and workouts.'
                : startOption === 'tomorrow'
                ? 'Starts fresh tomorrow. Nothing from today counts.'
                : usesStepsOnly
                  ? 'Starts now. Today’s steps count, since phones report steps for the whole day.'
                  : 'Starts now. Workouts from earlier today don’t count.'}
            </Text>
          </View>
          )}

          {/* Hoops, H-O-R-S-E and Golf set their length in their own block below. */}
          {draftType !== 'hoops' && draftType !== 'horse' && draftType !== 'golf' && draftType !== 'bout' && draftType !== 'titlebout' && draftType !== 'chess' && !extActive && (
          <View style={{ gap: 5 }}>
            <View style={styles.huntBlockHeader}>
              <Text style={styles.fieldLabel}>Runs for</Text>
              <Text style={styles.huntBlockValue}>{customLengthLabel}</Text>
            </View>
            <SegmentedControl
              options={
                draftType === 'tag' || draftType === 'roulette' || draftType === 'slots' || draftType === 'longshot' || draftType === 'bullseye'
                  ? [
                      { value: '7', label: '7 days' },
                      { value: '14', label: '14 days' },
                    ]
                  : [
                      { value: '7', label: '7 days' },
                      { value: '30', label: '30 days' },
                      // To the month's end from the start picked: a
                      // "December" challenge in one tap.
                      ...(monthEnd.days !== 7 && monthEnd.days !== 30 && monthEnd.days >= 3
                        ? [{ value: String(monthEnd.days), label: `To ${monthEnd.label}` }]
                        : []),
                    ]
              }
              value={length}
              onChange={setLength}
            />
            <Slider
              // A Hound'opoly game needs a week to go anywhere.
              minimumValue={
                // Putt-Putt: a Global 6 to 30 days (0331), so the 18 holes fit at 3
                // a day; friends' from 2 and community from 3, Unlimited under 6 (0335).
                draftType === 'puttputt'
                  ? global
                    ? 6
                    : community
                      ? 3
                      : 2
                  : // Ramp Roll (0345): a friends' game from a day.
                    (draftType === 'ramproll' || draftType === 'pinball' || draftType === 'range' || draftType === 'dunk') && !global && !community
                  ? 1
                  : draftType === 'tag' || draftType === 'derby' || draftType === 'shootout' || draftType === 'football' || draftType === 'bowling' || draftType === 'ramproll' || draftType === 'pinball' || draftType === 'range' || draftType === 'breakaway' || draftType === 'nets' || draftType === 'threept' || draftType === 'dunk' || draftType === 'roulette' || draftType === 'slots' || draftType === 'longshot' || draftType === 'bullseye'
                  ? 3
                  : community
                  ? draftType === 'seventyfive'
                    ? 75
                    : Math.max(3, draftType === 'houndopoly' ? 7 : 3)
                  : draftType === 'houndopoly' || draftType === 'packs'
                    ? 7
                    : 1
              }
              // Every other kind keeps its existing 45-day ceiling
              // unchanged — only 75 Day Challenge needs to reach past it,
              // since its own default (seeded below) is 75.
              maximumValue={
                // A Tag chase runs 3 to 14 days (0181), and Long Shot (0247).
                draftType === 'tag' || draftType === 'longshot' || draftType === 'bullseye'
                  ? 14
                  : // Paw Slots: 3 to 21 days, a Global up to 30 (0242).
                    draftType === 'slots'
                  ? global
                    ? 30
                    : 21
                  : // Hound Roulette: 3 to 21 spins (0236).
                    draftType === 'roulette'
                  ? 21
                  : // A community challenge runs 3 to 31 days, a whole month (0305; 75 Day: 75).
                    community
                  ? draftType === 'seventyfive'
                    ? 75
                    : 31
                  : draftType === 'packs' || draftType === 'derby' || draftType === 'shootout' || draftType === 'football' || draftType === 'bowling' || draftType === 'ramproll' || draftType === 'puttputt' || draftType === 'pinball' || draftType === 'range' || draftType === 'breakaway' || draftType === 'nets' || draftType === 'threept' || draftType === 'dunk'
                  ? 30
                  : draftType === 'seventyfive' || draftType === 'checklist'
                    ? 100
                    : draftType === 'journey'
                      ? 365
                      : 45
              }
              step={1}
              value={customLength}
              onValueChange={(v) => setLength(String(Math.round(v)))}
              minimumTrackTintColor={colors.accent}
              maximumTrackTintColor={colors.neutral700}
              thumbTintColor={colors.accent}
            />
          </View>
          )}

          {canHavePot && (
            <View style={{ gap: 5 }}>
              <Text style={styles.fieldLabel}>{currencyName} pot (optional)</Text>
              <SegmentedControl
                options={[{ value: 'none', label: 'None' }, ...POT_CHOICES.map((b) => ({ value: String(b), label: String(b) }))]}
                value={potChoice}
                onChange={setPotChoice}
              />
              <Text style={styles.footNote}>
                {potChoice === 'none'
                  ? `Add a pot and players can each put in ${currencyName} they’ve earned. ${
                      draftType === 'tictacgo'
                        ? 'The winner takes it.'
                        : draftType === 'bingo'
                          ? 'The first BINGO in the pot takes it.'
                          : 'Whoever in the pot has the most steps takes it.'
                    }`
                  : `Joining the pot is optional: ${potChoice} ${currencyName} each, until a day after it starts. ${
                      draftType === 'tictacgo'
                        ? 'The winner takes it; a draw gives everyone theirs back.'
                        : draftType === 'bingo'
                          ? 'The first BINGO in the pot takes it. With no BINGO, the most squares does.'
                          : 'Most steps in the pot takes it; a tie splits it.'
                    }`}
              </Text>
            </View>
          )}

          {draftType === 'distance' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>{(milesOnly && milesEach) || extActive ? 'Each person’s goal' : 'Group target'}</Text>
                <Text style={styles.huntBlockValue}>
                  {extActive && !extPoints ? fmtDist(extGoalMi, { whole: true }) : distanceGoalUnit === 'miles' ? fmtDist(distanceGoalMi, { whole: true }) : `${distanceGoalSteps.toLocaleString()} ${stepCountsMove ? 'Move points' : 'steps'}`}
                </Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'miles', label: km ? 'Distance' : 'Miles' },
                  { value: 'steps', label: 'Steps' },
                ]}
                value={distanceGoalUnit}
                onChange={setDistanceGoalUnit}
              />
              {distanceGoalUnit === 'miles' ? (
                extActive ? null : (
                <Slider
                  // A global pool is the whole app walking together, so
                  // its target can be far bigger than a friend group's.
                  minimumValue={global ? 100 : 10}
                  maximumValue={global ? 50_000 : 1000}
                  step={global ? 100 : 10}
                  value={Math.round(toUnit(distanceGoalMi))}
                  onValueChange={(v) => setDistanceGoalMi(km ? kmGoal(Math.round(v)) : Math.round(v))}
                  minimumTrackTintColor={colors.accent}
                  maximumTrackTintColor={colors.neutral700}
                  thumbTintColor={colors.accent}
                />
                )
              ) : extPoints ? null : (
                <Slider
                  minimumValue={global ? 1_000_000 : 50_000}
                  maximumValue={global ? 100_000_000 : 2_000_000}
                  step={global ? 1_000_000 : 50_000}
                  value={distanceGoalSteps}
                  onValueChange={(v) => setDistanceGoalSteps(Math.round(v))}
                  minimumTrackTintColor={colors.accent}
                  maximumTrackTintColor={colors.neutral700}
                  thumbTintColor={colors.accent}
                />
              )}
              {extAllowed && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.fieldLabel}>Extended distance</Text>
                    <Text style={styles.footNote}>
                      {distanceGoalUnit === 'steps'
                        ? 'Up to a year, a goal each in points: a pace line, a stop every 250,000, a bar a month. Each person picks 1, 2, 3 or 4 million.'
                        : 'Up to a year, a goal each: a pace line, a bar a month, a finish badge.'}
                    </Text>
                  </View>
                  <Switch
                    value={extOn}
                    onValueChange={setExtOn}
                    trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
                    ios_backgroundColor={withAlpha(colors.text, 0.3)}
                    accessibilityLabel="Extended distance"
                  />
                </View>
              )}
              {extActive && (
                <View style={{ gap: 8 }}>
                  <Text style={styles.fieldLabel}>How long</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {(['next_year', 'year_end', 'd365', 'pick'] as ExtendedLength[]).map((k) => (
                      <RadioPill
                        key={k}
                        label={k === 'next_year' ? `All of ${extendedYear(extStart)}` : k === 'year_end' ? 'To Dec 31' : k === 'd365' ? '365 days' : 'Pick days'}
                        selected={extLength === k}
                        onPress={() => setExtLength(k)}
                      />
                    ))}
                  </View>
                  {extLength === 'pick' && (
                    <Slider
                      minimumValue={7}
                      maximumValue={366}
                      step={1}
                      value={extPickDays}
                      onValueChange={(v) => setExtPickDays(Math.round(v))}
                      minimumTrackTintColor={colors.accent}
                      maximumTrackTintColor={colors.neutral700}
                      thumbTintColor={colors.accent}
                    />
                  )}
                  <Text style={styles.footNote}>
                    {extSpan.label} · {extSpan.days} days. Anyone can join until the last day.
                  </Text>
                  {extPoints ? (
                    <>
                      <Text style={[styles.fieldLabel, { marginTop: 4 }]}>Everyone starts on (each picks their own)</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {EXT_POINT_GOALS.map((g) => (
                          <RadioPill key={g} label={`${g / 1_000_000}M`} selected={distanceGoalSteps === g} onPress={() => setDistanceGoalSteps(g)} />
                        ))}
                      </View>
                      <Text style={styles.footNote}>
                        {`${Math.round(distanceGoalSteps / extSpan.days).toLocaleString()} a day. On the challenge, each person picks 1, 2, 3 or 4 million in their first week (they can change it a month after they start); someone who joins later gets it scaled to the days left. ${stepCountsMove ? 'Steps and every workout count (Move points).' : 'Turn on Move points so workouts count too.'}`}
                      </Text>
                    </>
                  ) : (
                    <>
                  <Text style={[styles.fieldLabel, { marginTop: 4 }]}>{km ? 'Each person’s goal (km)' : 'Each person’s goal (miles)'}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {Array.from(new Set([365, 500, 1000, extYear])).map((g) => (
                      <RadioPill key={g} label={g.toLocaleString()} selected={extGoalUnit === g} onPress={() => setExtGoalText(String(g))} />
                    ))}
                  </View>
                  <TextField
                    label="Or type your own"
                    value={extGoalText}
                    onChangeText={(t) => setExtGoalText(t.replace(/[^0-9]/g, ''))}
                    keyboardType="number-pad"
                    maxLength={5}
                  />
                  <Text style={styles.footNote}>
                    {extGoalUnit > 0
                      ? `${fmtDist(extGoalMi / extSpan.days)} a day, ${fmtDist((extGoalMi * 7) / extSpan.days, { whole: true })} a week. Someone who joins later gets the share left in the time left, or can take on all of it.`
                      : 'Type a goal.'}
                  </Text>
                    </>
                  )}
                </View>
              )}
              {milesOnly && !extActive && (
                <View style={{ gap: 5 }}>
                  <Text style={styles.fieldLabel}>Goal</Text>
                  <SegmentedControl
                    options={[
                      { value: 'together' as const, label: 'Together' },
                      { value: 'each' as const, label: 'Each person' },
                    ]}
                    value={milesEach ? 'each' : 'together'}
                    onChange={(v) => {
                      setMilesEach(v === 'each');
                      if (v === 'each') setPoolCourseId(null);
                    }}
                  />
                  <Text style={styles.footNote}>
                    {milesEach
                      ? `Everyone has their own ${fmtDist(distanceGoalMi, { whole: true, long: true })} to cover; the board ranks the furthest.`
                      : `Everyone’s ${km ? 'distance adds' : 'miles add'} up to ${fmtDist(distanceGoalMi, { whole: true })} together.`}
                  </Text>
                </View>
              )}
              {milesOnly && (
                <View style={{ gap: 8 }}>
                  <Text style={styles.fieldLabel}>{km ? 'Distance by hand' : 'Miles by hand'}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {([null, 5, 10, 15, 20, 30] as (number | null)[]).map((c) => (
                      <RadioPill key={String(c)} label={c == null ? 'Off' : `${km ? fmtDist(c, { whole: true }) : c} a day`} selected={handCap === c} onPress={() => setHandCap(c)} />
                    ))}
                  </View>
                  <Text style={styles.footNote}>
                    {handCap == null
                      ? km ? 'Only the distance phones track counts.' : 'Only the miles phones track count.'
                      : `Anyone can add ${km ? 'distance' : 'miles'} their phone missed (a walk without it, a treadmill), up to ${fmtDist(handCap, { whole: km })} a day, on any day back to the start. They're marked on the board.`}
                  </Text>
                </View>
              )}
              {draftType === 'distance' && distanceGoalUnit === 'miles' && !(milesOnly && milesEach) && !extActive && (
                <View style={{ gap: 8 }}>
                  <Text style={styles.fieldLabel}>{km ? 'Show the distance on a map' : 'Show the miles on a map'}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <RadioPill
                      label="No map"
                      selected={poolCourseId === null && !worldTour}
                      onPress={() => {
                        setPoolCourseId(null);
                        setWorldPick(false);
                      }}
                    />
                    {global && (
                      <RadioPill
                        label="🌍 Around the world"
                        selected={worldTour}
                        onPress={() => {
                          setPoolCourseId(null);
                          setWorldPick(true);
                          if (distanceGoalMi < 1000) setDistanceGoalMi(24901);
                        }}
                      />
                    )}
                    {COURSES.map((c) => (
                      <RadioPill
                        key={c.id}
                        label={c.name}
                        selected={poolCourseId === c.id}
                        onPress={() => {
                          setPoolCourseId(c.id);
                          setWorldPick(false);
                          // The course's length is the natural target.
                          setDistanceGoalMi(Math.max(1, Math.round(c.miles)));
                        }}
                      />
                    ))}
                  </View>
                  {poolCourseId && (
                    <Text style={styles.footNote}>
                      The group&rsquo;s miles move along the {courseById(poolCourseId)?.name ?? 'course'} together, from the first mile.
                    </Text>
                  )}
                  {worldTour && (
                    <Text style={styles.footNote}>
                      Everyone&rsquo;s miles walk one pack round the world: New York, Rio, Lagos, London, Paris, Rome, Cairo, Dubai, Mumbai, Singapore, Ho Chi Minh City, Beijing, Tokyo, Sydney, Los Angeles and home, on a globe and a map. A push for each big country; laps and records if it gets round.
                    </Text>
                  )}
                </View>
              )}
              {draftType === 'distance' && distanceGoalUnit === 'miles' && (
                <View style={{ gap: 5 }}>
                  <Text style={styles.fieldLabel}>What counts</Text>
                  <SegmentedControl
                    options={[
                      { value: 'workouts' as const, label: 'Logged workouts' },
                      { value: 'all' as const, label: 'Every mile' },
                    ]}
                    value={distanceSource}
                    onChange={setDistanceSource}
                  />
                  {distanceSource === 'workouts' && (
                    <>
                      <Text style={[styles.fieldLabel, { marginTop: 6 }]}>Which workouts</Text>
                      <SegmentedControl
                        options={[
                          { value: 'foot' as const, label: 'On foot' },
                          { value: 'rides' as const, label: 'Rides only' },
                          { value: 'both' as const, label: 'Both' },
                        ]}
                        value={milesMode}
                        onChange={setMilesMode}
                      />
                      <Text style={styles.huntBlockNote}>
                        {milesMode === 'foot'
                          ? km
                            ? 'Walks, runs and hikes. A bike ride’s distance doesn’t count.'
                            : 'Walks, runs and hikes. A bike ride’s miles don’t count.'
                          : milesMode === 'rides'
                            ? 'Bike rides only: Cycling, Spin and Peloton rides. Walks and runs don’t count.'
                            : km
                              ? 'Every workout’s distance, bike rides too.'
                              : 'Every workout’s miles, bike rides too.'}{' '}
                        Anyone can leave out a workout of theirs, and you can change this later on the challenge.
                      </Text>
                    </>
                  )}
                </View>
              )}
              <Text style={styles.huntBlockNote}>
                {distanceGoalUnit === 'miles' && distanceSource === 'all'
                  ? 'Every mile anyone’s phone counts adds up toward this one shared target, the same miles as on Today — it’s the whole group against the goal, not against each other.'
                  : `Everyone’s logged ${distanceGoalUnit === 'miles' ? 'miles' : 'steps'} add up toward this one shared target — it’s the whole group against the goal, not against each other.`}
              </Text>
            </View>
          )}

          {draftType === 'tag' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Head start</Text>
                <Text style={styles.huntBlockValue}>{Number(tagHeadStart).toLocaleString()} steps</Text>
              </View>
              <SegmentedControl
                options={[1000, 2000, 3000].map((n) => ({ value: String(n), label: n.toLocaleString() }))}
                value={tagHeadStart}
                onChange={setTagHeadStart}
              />
              <Text style={styles.huntBlockNote}>
                One hound is IT each day, a random one on day 1. Everyone else starts the day this many steps ahead.
                Whoever IT out-walks by the end of the day is tagged, and the slowest of them is IT tomorrow. +3 for each
                tag, +1 for each day you get away. Most points wins.
              </Text>
            </View>
          )}

          {(draftType === 'tag' || draftType === 'hunt') && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Scene</Text>
                <Text style={styles.huntBlockValue}>{RACE_SCENES.find((x) => x.id === raceScene)?.name}</Text>
              </View>
              <SegmentedControl
                options={RACE_SCENES.map((x) => ({ value: x.id, label: x.name }))}
                value={raceScene}
                onChange={(v) => setPickedScene(v as RaceScene)}
              />
              <View style={{ alignItems: 'center' }}>
                <RaceCourse key={raceScene} scene={raceScene} runners={[]} width={Math.min(screenWidth, 520) - 82} autoPlay={false} />
              </View>
              <Text style={styles.huntBlockNote}>
                Where everyone&rsquo;s hounds race when the {draftType === 'tag' ? 'days are played back' : 'chase is played back'}.
                Just the look: the rules are the same on every scene.
              </Text>
            </View>
          )}

          {draftType === 'journey' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Course</Text>
                <Text style={styles.huntBlockValue}>{formatMiles(course.miles)} {unitShort()}</Text>
              </View>
              <View style={{ gap: 8 }}>
                {COURSES.map((c) => {
                  const picked = c.id === course.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => pickCourse(c.id)}
                      style={[styles.typeRow, picked && styles.typeRowOn]}
                      accessibilityRole="button"
                      accessibilityLabel={`${c.name}, ${formatMiles(c.miles)} ${unitLong()}`}
                    >
                      <View style={styles.courseThumb}>
                        <JourneyMap course={c} width={56} height={56} miles={null} labels="none" compact />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.typeName}>{c.name}</Text>
                        <Text style={styles.typeDesc}>
                          {c.place} · {formatMiles(c.miles)} {unitShort()}
                        </Text>
                      </View>
                      {picked ? (
                        <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                      ) : (
                        <CircleIcon size={18} color={colors.neutral700} />
                      )}
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.huntBlockNote}>
                Everyone starts together and walks the same course on the map. Walks, runs and hikes logged on your phone
                count; bike rides don&rsquo;t. The first to reach the end wins — or, when time runs out, whoever is
                furthest along.
              </Text>
            </View>
          )}

          {draftType === 'bingo' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Card</Text>
                <Text style={styles.huntBlockValue}>{bingoCardLabel(bingoSize)}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: '3', label: '3×3' },
                  { value: '4', label: '4×4' },
                  { value: '5', label: '5×5' },
                ]}
                value={String(bingoSize)}
                onChange={(v) => setPickedBingoSize(Number(v) as CardSize)}
              />
              <Text style={styles.huntBlockNote}>
                Everyone gets the same squares, shuffled, so each card is different. Mark them by getting your steps in
                and working out. First to finish a row, column or diagonal wins; 2nd and 3rd go to the next BINGOs.
                {pickedBingoSize === null ? ' Sized for the length until you pick: 3×3 for a week, 4×4 up to 20 days, 5×5 after.' : ''}
              </Text>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Your card</Text>
                <Pressable onPress={dealCard} disabled={cardDealing} hitSlop={8} accessibilityRole="button" style={styles.shuffle}>
                  <ArrowsClockwiseIcon size={14} color={colors.accentActive} />
                  <Text style={styles.shuffleText}>{cardDealing ? 'Shuffling…' : 'Shuffle'}</Text>
                </Pressable>
              </View>
              {cardPreview && cardPreview.length === bingoSize * bingoSize ? (
                <BingoCardPreview card={cardPreview} />
              ) : cardError ? (
                <Text style={styles.huntBlockNote}>{cardError}</Text>
              ) : (
                <ActivityIndicator color={colors.accent} />
              )}
              {cardPreview && (
                <Text style={styles.huntBlockNote}>
                  This is the card you&rsquo;ll play with. Everyone who joins gets their own shuffle.
                </Text>
              )}
            </View>
          )}

          {draftType === 'rally' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Serve</Text>
                <Text style={styles.huntBlockValue}>{rallyServe.toLocaleString()} steps</Text>
              </View>
              <SegmentedControl
                options={RALLY_SERVE_OPTIONS.map((s) => ({ value: String(s), label: s >= 1000 ? `${s / 1000}K` : String(s) }))}
                value={String(rallyServe)}
                onChange={(v) => setRallyServe(Number(v))}
              />
              <Text style={styles.huntBlockNote}>
                What the first return of every rally needs. Each return after that needs 15% more, so long rallies get
                hard and a point eventually falls.
              </Text>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Return window</Text>
                <Text style={styles.huntBlockValue}>{rallyWindowLabel(rallyWindow)}</Text>
              </View>
              <SegmentedControl
                options={RALLY_WINDOW_OPTIONS.map((h) => ({ value: String(h), label: h >= 24 ? 'Day' : `${h}h` }))}
                value={String(rallyWindow)}
                onChange={(v) => setRallyWindow(Number(v))}
              />
              <Text style={styles.huntBlockNote}>
                {rallyWindowNote(rallyWindow)} Miss a return and your opponent scores. Games go to 21, win by two; best
                of three games wins the match. Smash once a game: double your own return to double theirs.
              </Text>
            </View>
          )}

          {draftType === 'cricket' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Overs a side</Text>
                <Text style={styles.huntBlockValue}>{oversPerInnings(Number(length) || 0)}</Text>
              </View>
              <Text style={styles.huntBlockNote}>
                One over a day: half the match for each innings, set by how long it runs (an odd last day is a rest day).
                A coin toss decides who bats first. Each day the next batter faces the next bowler, and every ball is
                their steps against each other&rsquo;s: out-walk your bowler for fours and sixes, fall behind and wickets
                fall. A side is all out after as many wickets as it has players, at least three. Then the other side
                chases the total.
              </Text>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Bat and bowl yourself</Text>
                  <Text style={styles.footNote}>
                    {cricketHandsOn
                      ? 'Your steps earn balls (one every 1,000, up to an over a day): bat by tapping the ball as it reaches you, or bowl your over by picking where it pitches. Tonight’s over uses them; the rest play for you.'
                      : 'Off: every ball plays itself overnight.'}
                  </Text>
                </View>
                <Switch value={cricketHandsOn} onValueChange={setCricketHandsOnPick} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
            </View>
          )}

          {draftType === 'baseball' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Innings</Text>
                <Text style={styles.huntBlockValue}>{length} days</Text>
              </View>
              <SegmentedControl
                options={BASEBALL_INNINGS.map((n) => ({ value: String(n), label: String(n) }))}
                value={(BASEBALL_INNINGS as readonly number[]).includes(Number(length)) ? length : String(DEFAULT_BASEBALL_INNINGS)}
                onChange={(v) => setLength(v)}
              />
              <Text style={styles.huntBlockNote}>
                One inning a day, both halves, played the next morning from that day&rsquo;s steps. Each at-bat is the
                batter&rsquo;s steps against the pitcher&rsquo;s, then the fielder&rsquo;s, then the catcher&rsquo;s at home
                plate. Batters aim left, center or right; the catcher calls a shift; the pitcher picks Power or Finesse.
                Big step days clear the fence. Tied after the last inning? Extra innings, up to three.
              </Text>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Take my own at-bats</Text>
                  <Text style={styles.footNote}>
                    {baseballHandsOn
                      ? 'Your steps earn at-bats (one every 3,000, up to 6 a day): bat, pitch to their batters and steal second in the app. The game uses each one when its turn comes; the rest play for you.'
                      : 'Off: your steps bat for you overnight.'}
                  </Text>
                </View>
                <Switch value={baseballHandsOn} onValueChange={setBaseballHandsOn} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
            </View>
          )}

          {draftType === 'pinball' && (
            <View style={styles.huntBlock}>
              {!global && !community && (
                <>
                  <Text style={styles.friendName}>Who’s playing</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[false, true].map((duel) => {
                      const on = pinballDuel === duel;
                      return (
                        <Pressable
                          key={String(duel)}
                          onPress={() => {
                            setPinballDuel(duel);
                            if (duel) setInvited((cur) => cur.slice(0, 1));
                          }}
                          style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10, backgroundColor: on ? colors.accent : withAlpha(colors.text, 0.08) }}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: on }}
                        >
                          <Text style={{ fontSize: 13.5, color: on ? '#fff' : colors.text }}>{duel ? '1 on 1' : 'Friends or just me'}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {pinballDuel && <Text style={styles.footNote}>You against one friend: the game shows you head to head, today and over the days.</Text>}
                </>
              )}
              <Text style={styles.friendName}>How a day counts</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(['best', 'total'] as DayScore[]).map((d) => {
                  const on = pinballDayScore === d;
                  return (
                    <Pressable
                      key={d}
                      onPress={() => setPinballDayScore(d)}
                      style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10, backgroundColor: on ? colors.accent : withAlpha(colors.text, 0.08) }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                    >
                      <Text style={{ fontSize: 13.5, color: on ? '#fff' : colors.text }}>{d === 'best' ? 'Best ball' : 'Every ball adds up'}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.footNote}>
                {pinballDayScore === 'best'
                  ? 'Each day counts your best ball: one great ball can win the day.'
                  : 'Each day adds up all your balls: more Move points, more balls, more points.'}
              </Text>
              <Text style={styles.huntBlockNote}>
                A pinball table in 3D: three balls a day free, then one per 1,500 Move points, up to 7. It needs Hound 1.3.0: anyone on an older
                version sees the board and how to update.
              </Text>
            </View>
          )}

          {draftType === 'range' && (
            <View style={styles.huntBlock}>
              <Text style={styles.friendName}>The games, one a day in turn</Text>
              {RANGE_GAMES.map((g) => {
                const on = rangeGames.includes(g);
                const n = rangeGames.indexOf(g);
                return (
                  <Pressable
                    key={g}
                    onPress={() =>
                      setRangeGames((cur) => (on ? (cur.length > 1 ? cur.filter((x) => x !== g) : cur) : RANGE_GAMES.filter((x) => x === g || cur.includes(x))))
                    }
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: on ? withAlpha(colors.accent, 0.14) : withAlpha(colors.text, 0.05) }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    <Text style={{ width: 22, textAlign: 'center', fontFamily: font.headingSemibold, color: on ? colors.accentActive : withAlpha(colors.text, 0.4) }}>{on ? n + 1 : '–'}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontFamily: font.headingSemibold, color: colors.text }}>{RANGE_GAME_NAME[g]}</Text>
                      <Text style={styles.footNote}>{RANGE_GAME_LINE[g]}</Text>
                    </View>
                  </Pressable>
                );
              })}
              <Text style={styles.huntBlockNote}>
                A target driving range: 6 balls a day free, then 2 per 1,500 Move points, up to 18. Strength Move points give Power, cardio Steady. In 3D on Hound 1.3.0 and drawn flat on older versions. Players can open bays: up to 4 friends ranked together.
              </Text>
            </View>
          )}

          {draftType === 'puttputt' && (
            <View style={styles.huntBlock}>
              {/* The Party course (0446; Steve, Dec 2026: "Party course should be
                  the option like Extreme and half the holes should be novelty
                  items"). */}
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Course</Text>
                <Text style={styles.huntBlockValue}>{puttParty ? '9 party holes' : 'The 18 holes'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'classic', label: 'Classic' },
                  { value: 'party', label: '🎉 Party' },
                ]}
                value={puttParty ? 'party' : 'classic'}
                onChange={(v) => setPuttPartyOn(v === 'party')}
              />
              {puttParty && (
                <Text style={styles.huntBlockNote}>
                  Every other hole is a party hole: doghouse doors, a goalie, a hydrant, water bowls you score in, a ski
                  jump, a bone tube for a hole in one, a leash belt, pins and a pinball alley. Still par 51.
                  {global ? ' With a sponsor, they’re on every hole, and a visit to their page gives a do-over, 2 a course.' : ''}
                </Text>
              )}
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Unlimited</Text>
                  <Text style={styles.footNote}>
                    {puttUnlimited || puttShort
                      ? 'Unlimited: every 2,000 Move points opens a hole, as many a day as they open.'
                      : '3 holes a day: the first is free, then one per 2,000 Move points.'}
                  </Text>
                </View>
                <Switch
                  value={puttUnlimited || puttShort}
                  disabled={puttShort}
                  onValueChange={setPuttUnlimited}
                  trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)}
                />
              </View>
              {puttShort && <Text style={styles.footNote}>Under 6 days it’s Unlimited: at 3 a day, the 18 holes take 6.</Text>}
              <Text style={styles.huntBlockNote}>
                18 holes of mini golf in 3D, par 51, played in order; 6 is the most on a hole. Lowest to par wins. It needs Hound
                1.3.0: anyone on an older version sees the board and how to update.
              </Text>
            </View>
          )}

          {draftType !== 'steps' && draftType !== 'puttputt' && moveEligible && (
            <View style={styles.huntBlock}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Count Move points</Text>
                  <Text style={styles.footNote}>
                    {stepCountsMove
                      ? `Steps plus every workout, by how hard it is: strength, yoga, classes, sports. Good for friends without a watch or who lift. By hand, up to 2 hours a day. Workouts don’t give extra bonuses${moveBonusSport(draftType) ? `, except ${moveBonusSport(draftType)}` : ''}.`
                      : 'Off: steps only, from a phone or watch.'}
                  </Text>
                </View>
                <Switch value={stepCountsMove} onValueChange={setStepCountsMove} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
            </View>
          )}

          {draftType === 'steps' && (
            <View style={styles.huntBlock}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Count Move points</Text>
                  <Text style={styles.footNote}>
                    {stepCountsMove
                      ? 'Steps plus every workout: strength, yoga, classes, sports, by how hard they are. Good for friends without a watch or who lift. By hand, up to 2 hours a day.'
                      : 'Off: steps only, from a phone or watch.'}
                  </Text>
                </View>
                <Switch value={stepCountsMove} onValueChange={setStepCountsMove} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>A rival every day</Text>
                  <Text style={styles.footNote}>Each morning, catch the person just ahead of you (or hold off the one behind). Out-walk them that day for a rival badge.</Text>
                </View>
                <Switch value={stepRivals} onValueChange={setStepRivals} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Daily bounties</Text>
                  <Text style={styles.footNote}>One small goal a day for everyone (10,000 steps, the biggest day, beat your yesterday...). Stars show on the board; they don’t change the score.</Text>
                </View>
                <Switch value={stepBounties} onValueChange={setStepBounties} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Blackout the last day</Text>
                  <Text style={styles.footNote}>
                    {stepBlackout ? 'For the last 24 hours the standings go dark: everyone sees only their own steps, until the finish is revealed.' : 'Off: the standings show the whole way.'}
                  </Text>
                </View>
                <Switch value={stepBlackout} onValueChange={setStepBlackout} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
            </View>
          )}

          {draftType === 'hoops' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Game length</Text>
                <Text style={styles.huntBlockValue}>{Number(length) >= 8 ? 'Two days a quarter' : 'A quarter a day'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: '4', label: '4 days' },
                  { value: '8', label: '8 days' },
                ]}
                value={Number(length) >= 8 ? '8' : '4'}
                onChange={(v) => setLength(v)}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>A shot is</Text>
                <Text style={styles.huntBlockValue}>{hoopsShot.toLocaleString()} steps</Text>
              </View>
              <SegmentedControl
                options={HOOPS_SHOT_OPTIONS.map((s) => ({ value: String(s), label: s.toLocaleString() }))}
                value={String(hoopsShot)}
                onChange={(v) => setHoopsShot(Number(v))}
              />
              <Text style={styles.huntBlockNote}>
                Four quarters, played overnight on that day&rsquo;s steps. Everyone takes a shot per that many steps, up to
                five a day, and picks a drive, a mid-range or a three. Out-walk whoever&rsquo;s guarding you and your shots
                fall more often. Each team votes on its defense: pack the paint or guard the arc. Tied at the end? An
                overtime day.
              </Text>
            </View>
          )}

          {draftType === 'golf' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Course</Text>
              </View>
              <View style={styles.golfCourses}>
                {GOLF_COURSES.map((c) => {
                  const on = golfCourse === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setGolfCourse(c.id)}
                      style={[styles.golfCourse, on && { borderColor: colors.accent, borderWidth: 2, backgroundColor: withAlpha(colors.accent, 0.1) }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={styles.golfCourseName}>{c.name}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.huntBlockNote}>{GOLF_COURSES.find((c) => c.id === golfCourse)?.note}. Nine holes, each its own shape.</Text>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Holes</Text>
                <Text style={styles.huntBlockValue}>{golfHoles === 18 ? 'Over a week' : 'Over 4 days'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: '9', label: '9 holes' },
                  { value: '18', label: '18 holes' },
                ]}
                value={String(golfHoles)}
                onChange={(v) => {
                  const n = v === '18' ? 18 : 9;
                  setGolfHoles(n);
                  setLength(String(golfDays(n)));
                }}
              />
              {/* Extreme Golf (0401; Steve, Dec 2026: "crazy weather and high
                  winds and obstacles"). */}
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Conditions</Text>
                <Text style={styles.huntBlockValue}>{golfExtreme ? 'Much harder' : 'As the course plays'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'normal', label: 'Normal' },
                  { value: 'extreme', label: '⚡ Extreme' },
                ]}
                value={golfExtreme ? 'extreme' : 'normal'}
                onChange={(v) => setGolfExtremeOn(v === 'extreme')}
              />
              {golfExtreme && (
                <Text style={styles.huntBlockNote}>
                  The same course and swing, much harder: 15 to 35 mph winds that gust before every shot (into it plays
                  longer), a storm, snow or fog on each hole each day, island greens, creeks across the fairways and
                  narrower fairways. Expect about +8 on 18.{globalGolf ? ' Its places pay 1.5 times the Bones.' : ''}
                </Text>
              )}
              {globalGolf ? (
                <Text style={styles.huntBlockNote}>
                  Stroke play only: Skins and Match play are for friends’ games. Everyone takes their own shots; there’s no
                  hands-off option in the Open. Steps count from the day each player joins.
                </Text>
              ) : (
                <>
                  <View style={styles.huntBlockHeader}>
                    <Text style={styles.huntBlockLabel}>Format</Text>
                    <Text style={styles.huntBlockValue}>{GOLF_FORMAT_NOTE[golfFormat]}</Text>
                  </View>
                  <SegmentedControl
                    options={(['stroke', 'skins', 'match'] as GolfFormat[]).map((f) => ({ value: f, label: GOLF_FORMAT_NAME[f] }))}
                    value={golfFormat}
                    onChange={(v) => {
                      setGolfFormat(v as GolfFormat);
                      if (v === 'match') setInvited((cur) => cur.slice(0, 1));
                    }}
                  />
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.friendName}>Take every shot myself</Text>
                      <Text style={styles.huntBlockNote}>
                        {golfHandsOn ? 'Pull to aim, then time your swing.' : 'Off: each walk of 10 minutes or more plays a shot tonight.'}
                      </Text>
                    </View>
                    <Switch value={golfHandsOn} onValueChange={setGolfHandsOn} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
                  </View>
                </>
              )}
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Up to {GOLF_HOLES_PER_DAY} holes a day</Text>
                  <Text style={styles.huntBlockNote}>So nobody plays the whole round on day one.</Text>
                </View>
                <Switch value={golfDailyCap} onValueChange={setGolfDailyCap} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
              <Text style={styles.huntBlockNote}>
                Every 10 steps bank a yard, and workouts bank power (strength counts double, golf triple). Every shot
                spends what it used.
              </Text>
            </View>
          )}

          {draftType === 'chess' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Play</Text>
                <Text style={styles.huntBlockValue}>{chessOpp === 'friend' ? 'A friend' : `The Hound bot · ${CHESS_BOT_NAME[chessOpp]}`}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'friend', label: 'A friend' },
                  { value: 'easy', label: 'Bot: Easy' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'hard', label: 'Hard' },
                ]}
                value={chessOpp}
                onChange={(v) => setChessOpp(v as 'friend' | ChessBotLevel)}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Up to</Text>
                <Text style={styles.huntBlockValue}>{length} days</Text>
              </View>
              <SegmentedControl
                options={['3', '7', '14'].map((n) => ({ value: n, label: `${n} days` }))}
                value={['3', '7', '14'].includes(length) ? length : '7'}
                onChange={(v) => setLength(v)}
              />
              <Text style={styles.huntBlockNote}>
                Real chess, and you’re White. Your steps free your pieces: pawns and the king always, knights and bishops at 2,500, rooks at
                5,000, the queen at 7,500 or after a 20-minute workout, on today’s steps or yesterday’s, whichever is more. In check, every
                piece is free. 24 hours a move: run out and Hound moves for
                you; miss two in a row and the game’s lost. Still going on the last day? It’s decided on the pieces left. Plus a mate-in-one puzzle
                every day at 5,000 steps.
              </Text>
            </View>
          )}

          {draftType === 'slots' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Play</Text>
                <Text style={styles.huntBlockValue}>{slotsTeams === '0' ? 'Everyone for themselves' : `In ${slotsTeams} packs`}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: '0', label: 'Solo' },
                  { value: '2', label: '2 packs' },
                  { value: '3', label: '3 packs' },
                  { value: '4', label: '4 packs' },
                ]}
                value={slotsTeams}
                onChange={(v) => setSlotsTeams(v as '0' | '2' | '3' | '4')}
              />
              {global && (
                <TextField
                  label="Prize pool (Bones)"
                  value={slotsPoolText}
                  onChangeText={setSlotsPoolText}
                  keyboardType="number-pad"
                  maxLength={5}
                />
              )}
              <Text style={styles.huntBlockNote}>
                Every 500 steps is a spin, up to 20 a day, plus 2 for a 20-minute workout; more can be bought with Paw Coins. 1, 3 or 5 lines at up to
                ×5 a line. {global ? `The pool is ${bonesOf(slotsPoolText, 20000).toLocaleString('en-US')} Bones` : 'The pool is 200 Bones a hound, 2,500 with 11 or more'},
                paid by place when it ends
                {slotsTeams === '0'
                  ? ': 1st 30%, 2nd 18%, 3rd 12%, 4th to 10th 4% each, and the rest shared by everyone else who spins on 5 days.'
                  : ': packs are filled evenly as hounds join and ranked by Paw Coins per hound; 60%, 26% and 14%, split by what each hound won.'}{' '}
                Nothing here takes money or Bones in.
              </Text>
            </View>
          )}

          {draftType === 'bullseye' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Farthest target</Text>
                <Text style={styles.huntBlockValue}>{beFar === '30' ? '30 m' : beFar === '70' ? '70 m' : '90 m + flag'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: '30', label: '30 m' },
                  { value: '70', label: '70 m' },
                  { value: '150', label: '90 m + flag' },
                ]}
                value={beFar}
                onChange={(v) => setBeFar(v as '30' | '70' | '150')}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Moon days</Text>
                <Text style={styles.huntBlockValue}>{beMoon === 'sat' ? 'Saturdays' : 'None'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'sat', label: 'Saturdays' },
                  { value: 'none', label: 'None' },
                ]}
                value={beMoon}
                onChange={(v) => setBeMoon(v as 'none' | 'sat')}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Balloon days</Text>
                <Text style={styles.huntBlockValue}>{beBalloons === 'wed' ? 'Wednesdays' : 'None'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'wed', label: 'Wednesdays' },
                  { value: 'none', label: 'None' },
                ]}
                value={beBalloons}
                onChange={(v) => setBeBalloons(v as 'none' | 'wed')}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Aim helper for everyone</Text>
                <Text style={styles.huntBlockValue}>{beHelper === 'on' ? 'On' : 'Off'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'off', label: 'Off' },
                  { value: 'on', label: 'On' },
                ]}
                value={beHelper}
                onChange={(v) => setBeHelper(v as 'on' | 'off')}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>The gold balloon</Text>
                <Text style={styles.huntBlockValue}>{beGold === 'on' ? 'On · 100 Bones' : 'Off'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'on', label: 'On' },
                  { value: 'off', label: 'Off' },
                ]}
                value={beGold}
                onChange={(v) => setBeGold(v as 'on' | 'off')}
              />
              {global && <TextField label="Prize pool (Bones)" value={bePoolText} onChangeText={setBePoolText} keyboardType="number-pad" maxLength={5} />}
              <Text style={styles.huntBlockNote}>
                Round targets from 18 m out to {beFar === '30' ? '30 m (good for little ones)' : beFar === '70' ? '70 m (the Olympic distance)' : '90 m, and a flag at 150 m to lob arrows at'}. A round of 3 arrows every 1,500 steps,
                up to 6 a day; a 20-minute workout steadies the hold.{beGold === 'on' ? ' The gold balloon pays 100 Bones a day to the first to pop it.' : ''}
                {beHelper === 'on' ? ' The aim helper shows everyone where the wind will take their arrow.' : ''} The breeze is the same for everyone each day. Rings score 1 to 10 times the target’s ×, more the farther it is; an arrow that splits one of your own is a Robin Hood, +25.{' '}
                {global ? `The pool is ${bonesOf(bePoolText, 20000).toLocaleString('en-US')} Bones` : 'The pool is 200 Bones a hound, 2,500 with 11 or more'}, paid by
                points. Nothing here takes money or Bones in.
              </Text>
            </View>
          )}

          {draftType === 'longshot' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Where</Text>
                <Text style={styles.huntBlockValue}>
                  {lsPlace === 'sea' ? 'Sea level: thick air' : lsPlace === 'desert' ? 'The desert, 4,800 ft' : 'The mountain, 9,000 ft'}
                </Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'sea', label: 'Sea level' },
                  { value: 'desert', label: 'Desert' },
                  { value: 'mountain', label: 'Mountain' },
                ]}
                value={lsPlace}
                onChange={(v) => setLsPlace(v as LongShotPlace)}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Farthest plate</Text>
                <Text style={styles.huntBlockValue}>{Number(lsFar).toLocaleString('en-US')} yards</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: '1000', label: '1,000 yd' },
                  { value: '2000', label: '2,000 yd' },
                  { value: '3000', label: '3,000 yd' },
                ]}
                value={lsFar}
                onChange={(v) => setLsFar(v as '1000' | '2000' | '3000')}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Moon days</Text>
                <Text style={styles.huntBlockValue}>{lsMoon === 'none' ? 'None' : lsMoon === 'sat' ? 'Saturdays' : 'Every day'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'none', label: 'None' },
                  { value: 'sat', label: 'Saturdays' },
                  { value: 'all', label: 'All Moon' },
                ]}
                value={lsMoon}
                onChange={(v) => setLsMoon(v as LongShotMoon)}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>The gold plate</Text>
                <Text style={styles.huntBlockValue}>{lsGold === 'on' ? 'On · 150 Bones' : 'Off'}</Text>
              </View>
              <SegmentedControl
                options={[
                  { value: 'on', label: 'On' },
                  { value: 'off', label: 'Off' },
                ]}
                value={lsGold}
                onChange={(v) => setLsGold(v as 'on' | 'off')}
              />
              {global && (
                <TextField label="Prize pool (Bones)" value={lsPoolText} onChangeText={setLsPoolText} keyboardType="number-pad" maxLength={5} />
              )}
              <Text style={styles.huntBlockNote}>
                Steel plates from 300 yards out to {Number(lsFar).toLocaleString('en-US')}. Every 1,000 steps is a round, up to 15 a day, and every 20 minutes of
                workouts adds one (up to 5 more); a 20-minute workout also steadies the hold. The wind and the air are the same for everyone each day. Center hits double; the day’s first hit adds 2.
                {lsGold === 'on' ? ' The gold plate pays 150 Bones a day to the first to ring it.' : ''}{' '}
                {global ? `The pool is ${bonesOf(lsPoolText, 20000).toLocaleString('en-US')} Bones` : 'The pool is 200 Bones a hound, 2,500 with 11 or more'}, paid
                by points: 1st 30%, 2nd 18%, 3rd 12%, 4th to 10th 4% each. Nothing here takes money or Bones in.
              </Text>
            </View>
          )}

          {draftType === 'bout' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Rounds</Text>
                <Text style={styles.huntBlockValue}>{length} rounds, one a day</Text>
              </View>
              <SegmentedControl
                options={['3', '5', '7'].map((n) => ({ value: n, label: `${n} rounds` }))}
                value={['3', '5', '7'].includes(length) ? length : '5'}
                onChange={(v) => setLength(v)}
              />
              <Text style={styles.huntBlockNote}>
                Every 1,500 steps is an action, up to 10 a day: throw an exchange (tap the openings on their hound: face jab 1, side of the head
                hook 2, chin uppercut 3) or face one of their combinations (move the right way to slip it; a tight slip lets you counter and earns
                a star for a Star punch). Set your guard each day. Each round is scored the next morning, 10-9; a combination that lands three
                with two power punches is a knockdown, and three in a round is a KO. Strength workouts add power, cardio adds actions.
              </Text>
            </View>
          )}

          {draftType === 'horse' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Play to</Text>
                <Text style={styles.huntBlockValue}>{spelled(horseWord)}</Text>
              </View>
              <SegmentedControl
                options={HORSE_WORDS.map((w) => ({ value: w, label: spelled(w) }))}
                value={horseWord}
                onChange={setHorseWord}
              />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Up to</Text>
                <Text style={styles.huntBlockValue}>{length} days</Text>
              </View>
              <SegmentedControl
                options={HORSE_LENGTHS.map((n) => ({ value: String(n), label: `${n} days` }))}
                value={Number(length) <= 7 ? '7' : '14'}
                onChange={(v) => setLength(v)}
              />
              {horseHandsOn ? (
                <Text style={styles.huntBlockNote}>
                  Turn by turn, 24 hours a turn. Call your shot from anywhere on the court (the bench too, and beyond the court once a big day
                  unlocks it), chain your calls, and take one shot. Make it and the other has to match it, or take a letter. Tries come from
                  steps, one per 2,000. Spell {spelled(horseWord)} and you lose; if nobody has by the last day, fewer letters wins.
                </Text>
              ) : (
                <Text style={styles.huntBlockNote}>
                  Whoever&rsquo;s setting picks a shot: {HORSE_SHOTS.map((x) => `${x.name.toLowerCase()} ${x.target.toLocaleString()}`).join(', ')} steps.
                  Walk it by midnight and the other has to match it, or take a letter. Miss and they set the next one. Spell{' '}
                  {spelled(horseWord)} and you lose. If nobody has by the last day, fewer letters wins.
                </Text>
              )}
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Take my own shots</Text>
                  <Text style={styles.footNote}>
                    {horseHandsOn
                      ? 'You call and take every shot in the app: pick the spot, chain the calls, time the release.'
                      : 'Off: the daily step targets play it (a layup is 6,000 steps, a three 10,000).'}
                  </Text>
                </View>
                <Switch value={horseHandsOn} onValueChange={setHorseHandsOn} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
              {horseHandsOn && (
                <View style={{ gap: 6 }}>
                  <View style={styles.huntBlockHeader}>
                    <Text style={styles.huntBlockLabel}>Stakes</Text>
                    <Text style={styles.huntBlockValue}>{HORSE_STAKES.find((x) => x.id === horseStakes)?.name ?? 'None'}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {HORSE_STAKES.map((x) => {
                      const on = x.id === horseStakes;
                      return (
                        <Pressable
                          key={x.id ?? 'none'}
                          onPress={() => setHorseStakes(x.id)}
                          style={{
                            borderRadius: 999,
                            paddingHorizontal: 11,
                            paddingVertical: 7,
                            borderWidth: on ? 2 : 1,
                            borderColor: on ? colors.accent : withAlpha(colors.text, 0.16),
                            backgroundColor: on ? withAlpha(colors.accent, 0.14) : 'transparent',
                          }}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                        >
                          <Text style={{ fontSize: 13, color: colors.text }}>{x.name}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={styles.huntBlockNote}>
                    {horseStakes
                      ? 'The loser bakes the winner’s hound this treat from the Kennel’s treat kitchen, and pays its Bones. A tie pays nothing.'
                      : 'No stakes: just the bragging rights.'}
                  </Text>
                </View>
              )}
            </View>
          )}

          {draftType === 'soccer' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>A shot is</Text>
                <Text style={styles.huntBlockValue}>{soccerShot.toLocaleString()} steps</Text>
              </View>
              <SegmentedControl
                options={SOCCER_SHOT_OPTIONS.map((s) => ({ value: String(s), label: `${s / 1000}K` }))}
                value={String(soccerShot)}
                onChange={(v) => setSoccerShot(Number(v))}
              />
              <Text style={styles.huntBlockNote}>
                A forward takes one shot per that many steps in a day, up to four. Each day is resolved the next
                morning: a shot is on target more often the more the forward walked and less often the more the other
                side&rsquo;s defenders walked; the keeper&rsquo;s steps decide how many on-target shots get saved. Most
                goals after the last day wins.
              </Text>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>You play</Text>
                <Text style={styles.huntBlockValue}>{SOCCER_POSITION_NAME[myPosition]}</Text>
              </View>
              <SegmentedControl
                options={SOCCER_POSITIONS.map((p) => ({ value: p, label: SOCCER_POSITION_NAME[p] }))}
                value={myPosition}
                onChange={setMyPosition}
              />
              <Text style={styles.huntBlockNote}>{SOCCER_POSITION_DESC[myPosition]}</Text>
            </View>
          )}

          {draftType === 'tictacgo' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Difficulty</Text>
                <Text style={styles.huntBlockValue}>{TICTACGO_DIFFICULTY_NAME[tictacgoDifficulty]}</Text>
              </View>
              <SegmentedControl
                options={TICTACGO_DIFFICULTIES.map((d) => ({ value: d, label: TICTACGO_DIFFICULTY_NAME[d] }))}
                value={tictacgoDifficulty}
                onChange={(d) => {
                  setTictacgoDifficulty(d);
                  setTictacgoBoard(drawBoard(d));
                }}
              />
              <Text style={styles.huntBlockNote}>{TICTACGO_DIFFICULTY_DESC[tictacgoDifficulty]}</Text>
              <View style={styles.tttGrid}>
                {tictacgoBoard.map((id) => (
                  <View key={id} style={styles.tttCell}>
                    <Text style={styles.tttCellText} numberOfLines={2}>
                      {goalById(id)?.label ?? '—'}
                    </Text>
                  </View>
                ))}
              </View>
              <Button label="Reshuffle board" variant="ghost" small onPress={() => setTictacgoBoard(drawBoard(tictacgoDifficulty))} />
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Activity counts from</Text>
                <Text style={styles.huntBlockValue}>{tictacgoWindow}h before a turn</Text>
              </View>
              <SegmentedControl
                options={TICTACGO_WINDOW_OPTIONS.map((h) => ({ value: String(h), label: `${h} hours` }))}
                value={String(tictacgoWindow)}
                onChange={(v) => setTictacgoWindow(Number(v))}
              />
              <Text style={styles.huntBlockNote}>
                Each player gets 24 hours per turn and claims one square a turn. Steps and workouts from the{' '}
                {tictacgoWindow} hours before your turn count too, so nothing done during your opponent&rsquo;s turn is
                wasted. Each workout can claim only one square, and a steps square uses up the steps behind it.
              </Text>
            </View>
          )}

          {draftType === 'checklist' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>The list</Text>
                <Text style={styles.huntBlockValue}>
                  {checklistItems.length} of {checklistMax}
                </Text>
              </View>
              <View style={{ gap: 6 }}>
                {checklistItems.map((it) => (
                  <View key={it.key} style={styles.friendRow}>
                    <Text style={styles.friendName}>{it.kind === 'steps' ? stepsItemLabel(stepsTarget) : it.label}</Text>
                    {autoHint(it.kind) && <Text style={styles.footNote}>Auto</Text>}
                    <Pressable onPress={() => removeChecklistItem(it.key)} hitSlop={10} accessibilityLabel={`Remove ${it.label}`}>
                      <XIcon size={14} color={withAlpha(colors.text, 0.55)} />
                    </Pressable>
                  </View>
                ))}
                {checklistItems.length === 0 && <Text style={styles.footNote}>Add at least one item below.</Text>}
              </View>
              {checklistHasSteps && (
                <View style={{ gap: 5 }}>
                  <View style={styles.huntBlockHeader}>
                    <Text style={styles.fieldLabel}>Steps a day</Text>
                    <Text style={styles.huntBlockValue}>{stepsTarget.toLocaleString()}</Text>
                  </View>
                  <Slider
                    minimumValue={MIN_STEPS_TARGET}
                    maximumValue={MAX_STEPS_TARGET}
                    step={500}
                    value={stepsTarget}
                    onValueChange={(v) => setStepsTarget(Math.round(v))}
                    minimumTrackTintColor={colors.accent}
                    maximumTrackTintColor={colors.neutral700}
                    thumbTintColor={colors.accent}
                  />
                </View>
              )}
              {checklistItems.length < checklistMax && (
                <View style={{ gap: 8 }}>
                  <Text style={styles.fieldLabel}>Add</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {CHECKLIST_PRESETS.filter(
                      (pr) =>
                        !checklistItems.some((it) =>
                          pr.kind === 'manual' ? it.label.toLowerCase() === pr.label.toLowerCase() : it.kind === pr.kind,
                        ),
                    ).map((pr) => (
                      <RadioPill key={pr.label} label={pr.label} selected={false} onPress={() => addChecklistItem(pr.label, pr.kind)} />
                    ))}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                    <TextField
                      style={{ flex: 1 }}
                      label="Or your own"
                      value={customItem}
                      onChangeText={setCustomItem}
                      placeholder="e.g. Call a friend"
                      maxLength={CHECKLIST_LABEL_MAX}
                      returnKeyType="done"
                      onSubmitEditing={addCustomItem}
                    />
                    <Button label="Add" small onPress={addCustomItem} disabled={!customItem.trim()} />
                  </View>
                </View>
              )}
              <Text style={styles.huntBlockNote}>
                Everyone gets this list, and each person can add one line of their own. Steps, workouts and mindfulness
                tick themselves from the phone; anything can be ticked by hand. A day counts only when everything is
                ticked, and a miss resets the streak without ending the challenge.
              </Text>
            </View>
          )}

          {draftType === 'streak' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Daily goal</Text>
                <Text style={styles.huntBlockValue}>{dailyGoalSteps.toLocaleString()} steps</Text>
              </View>
              <Slider
                minimumValue={2_000}
                maximumValue={25_000}
                step={500}
                value={dailyGoalSteps}
                onValueChange={(v) => setDailyGoalSteps(Math.round(v))}
                minimumTrackTintColor={colors.accent}
                maximumTrackTintColor={colors.neutral700}
                thumbTintColor={colors.accent}
              />
              <Text style={styles.huntBlockNote}>
                Miss this on any day (including days you don&rsquo;t log anything) and you&rsquo;re out — everyone else keeps going.
              </Text>
            </View>
          )}

          {draftType === 'hunt' && (
            <View style={styles.huntBlock}>
              <View style={styles.huntBlockHeader}>
                <Text style={styles.huntBlockLabel}>Head start for the {labels.hunted.toLowerCase()}</Text>
                <Text style={styles.huntBlockValue}>{headStartLabel}</Text>
              </View>
              <Slider
                minimumValue={1}
                maximumValue={3}
                step={1}
                value={headStart}
                onValueChange={setHeadStart}
                minimumTrackTintColor={colors.accent}
                maximumTrackTintColor={colors.neutral700}
                thumbTintColor={colors.accent}
              />
              <Text style={styles.huntBlockNote}>
                The {labels.hunted} logs alone for {headStartLabel}. Then the {labels.hunter} starts
                tallying and has to close the gap before the clock runs out. Pick who&rsquo;s chasing
                whom on the next step — a chase always has exactly one {labels.hunter}, but can have more
                than one {labels.hunted}.
              </Text>
            </View>
          )}

          {draftType === 'hunt' && (
            <View style={{ gap: 8 }}>
              <Text style={styles.fieldLabel}>What counts</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {SCORING_METHODS.map((m) => (
                  <RadioPill
                    key={m.id}
                    label={m.label}
                    selected={scoringMethod === m.id}
                    onPress={() => setScoringMethod(m.id)}
                  />
                ))}
              </View>
            </View>
          )}

          {draftType === 'hunt' && (
            <View style={styles.notice}>
              <DevicesIcon size={17} color={colors.accentActive} />
              <Text style={styles.noticeText}>
                {scoringMethod === 'device_steps'
                  ? 'Everyone in this chase is scored on today’s device step count, synced automatically from their own phone.'
                  : scoringMethod === 'any_workout'
                    ? 'Everyone in this chase is scored on total distance from every logged workout today, GPS or not.'
                    : 'Everyone in this chase is scored on GPS distance from today’s runs and walks specifically — a treadmill session or a phone left on a desk won’t count.'}
              </Text>
            </View>
          )}
        </View>
      )}

      {step === 3 && crowd && (
        <View style={{ gap: 14 }}>
          <Text style={text.h2}>Review and publish</Text>
          <View style={styles.huntBlock}>
            {(() => {
              const endsAt = new Date(globalStartsAt.getTime() + (Number(length) || 1) * 86_400_000);
              const fmt = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: extActive ? 'numeric' : undefined });
              // Extended distance is made at Create's usual length and then
              // stretched (extendedSetup), so Review shows what it becomes.
              const firstDay = extActive ? extSpan.first : globalStartsAt;
              const lastDay = extActive
                ? new Date(extSpan.first.getFullYear(), extSpan.first.getMonth(), extSpan.first.getDate() + extSpan.days - 1)
                : new Date(endsAt.getTime() - 86_400_000); // ends_at is the midnight after the last day.
              const rows: [string, string][] = [
                ['Name', draftName.trim()],
                // A goal each isn't a group target (Steve, Dec 2026: Review said
                // "Group Distance Target" for the 2027 Move points year).
                [
                  'Game',
                  draftType === 'distance' && ((milesOnly && milesEach) || extActive)
                    ? distanceGoalUnit === 'miles' ? 'Miles each' : 'A goal each'
                    : (CHALLENGE_TYPES.find((t) => t.id === draftType)?.name ?? draftType),
                ],
                ['Starts', fmt(firstDay)],
                ['Last day', fmt(lastDay)],
                ['Joining closes', effectiveJoinWindow === 'end' ? 'When it ends' : fmt(globalJoinClosesAt)],
              ];
              if (draftType === 'streak') rows.push(['Daily goal', `${dailyGoalSteps.toLocaleString()} steps`]);
              if (draftType === 'distance')
                rows.push([
                  (milesOnly && milesEach) || extActive ? 'Each person' : 'Group target',
                  distanceGoalUnit === 'miles'
                    ? fmtDist(extActive ? extGoalMi : distanceGoalMi, { whole: true })
                    : `${distanceGoalSteps.toLocaleString()} ${stepCountsMove ? 'Move points' : 'steps'}`,
                ]);
              if (draftType === 'distance' && distanceGoalUnit === 'miles')
                rows.push(['Counts', distanceSource === 'all' ? 'Every mile' : milesMode === 'foot' ? 'Walks, runs and hikes' : milesMode === 'rides' ? 'Bike rides only' : 'Workouts, rides too']);
              if (milesOnly) rows.push(['By hand', handCap == null ? 'Off' : `Up to ${fmtDist(handCap, { whole: km })} a day`]);
              if (extActive) rows.push(['Extended distance', `${extSpan.days} days`]);
              if (draftType === 'distance' && distanceGoalUnit === 'miles' && poolCourseId)
                rows.push(['Map', courseById(poolCourseId)?.name ?? poolCourseId]);
              else if (worldTour) rows.push(['Map', 'Around the world']);
              if (draftType === 'bingo') rows.push(['Card', bingoCardLabel(bingoSize)]);
              if (draftType === 'journey') rows.push(['Course', `${course.name} · ${formatMiles(course.miles)} ${unitShort()}`]);
              if (draftType === 'checklist') rows.push(['List', `${checklistItems.length} item${checklistItems.length === 1 ? '' : 's'} a day`]);
              if (global && extActive) rows.push(['Prizes', 'None: you against your own goal']);
              if (canHavePrizes)
                rows.push([
                  'Prizes',
                  prizes.some((b) => b > 0) ? prizes.map((b) => `${b}`).join(' / ') + ` ${currencyName}` : 'None',
                ]);
              if (draftType === 'derby') {
                rows.push(['Swings', '1 per 1,000 steps, up to 20 a day']);
                rows.push(['Also', `4th–10th ${bonesOf(derbyTop10Text, 500)} · longest ${bonesOf(derbyLongestText, 1000)} · 10+ HR ${bonesOf(derbyTenPlusText, 200)}`]);
                if (sponsorName.trim()) rows.push(['Sign', `${bonesOf(derbySignText, 100)} a hit, up to ${Math.max(1, bonesOf(derbySignCapText, 20))} each`]);
              }
              if (draftType === 'titlebout') {
                rows.push(['Fights', 'Days 1–5 on the ladder, then the top 2 for the belt']);
                rows.push(['Also', `most KOs ${bonesOf(tbKosText, 5000)} · 5+ days ${bonesOf(tbFiveText, 5000)} · a right pick ${bonesOf(tbPickText, 500)} (double on the underdog)`]);
              }
              if (draftType === 'football') {
                rows.push(['Events', (fbEvents.length > 0 ? fbEvents : ALL_EVENTS).map((e) => EVENT_NAMES[e]).join(', ')]);
                rows.push(['Also', `4th–10th ${bonesOf(fbTop10Text, 500)} · longest run ${bonesOf(fbLongestText, 1000)}`]);
              }
              if (draftType === 'bowling') {
                rows.push(['Frames', '3 a day, then 1 per 1,000 Move points (all 10 at 7,000)']);
                rows.push(['Week', lanesBestDays != null && lanesBestDays < Number(length) ? `Best ${lanesBestDays} days count` : 'Every day counts']);
                rows.push(['Also', `4th–10th ${bonesOf(lanesTop10Text, 500)} · high game ${bonesOf(lanesHighText, 1000)}`]);
              }
              if (draftType === 'ramproll') {
                rows.push(['Games', '1 a day, then 1 per 1,500 Move points, up to 3; the best counts']);
                if (global) rows.push(['Also', `4th–10th ${bonesOf(rampTop10Text, 500)} · high game ${bonesOf(rampHighText, 1000)} · Paw Coins every ball`]);
                else rows.push(['Also', 'Paw Coins come with Global games only']);
              }
              if (draftType === 'pinball') {
                rows.push(['Balls', '3 free a day, then 1 per 1,500 Move points, up to 7']);
                rows.push(['A day', pinballDayScore === 'total' ? 'Every ball adds up' : 'The best ball counts']);
                if (global) rows.push(['Also', `4th–10th ${bonesOf(pinballTop10Text, 500)} · 10 a Jackpot · Paw Coins every ball`]);
                else rows.push(['Also', 'Paw Coins come with Global games only']);
              }
              if (draftType === 'range') {
                rows.push(['Balls', '6 free a day, then 2 per 1,500 Move points, up to 18']);
                rows.push(['Games', rangeGames.map((g) => RANGE_GAME_NAME[g]).join(' → ')]);
                if (global) rows.push(['Also', `4th–10th ${bonesOf(rangeTop10Text, 500)} · Paw Coins every ball`]);
                else rows.push(['Also', 'Paw Coins come with Global games only']);
              }
              if (draftType === 'puttputt') {
                rows.push(['Course', puttParty ? 'Party: 9 novelty holes' : 'Classic']);
                rows.push(['Holes', puttUnlimited || puttShort ? 'Unlimited: 1 free a day, then 1 per 2,000 Move points' : '1 free a day, then 1 per 2,000 Move points, up to 3']);
                if (global) rows.push(['Also', `4th–10th ${bonesOf(puttTop10Text, 500)} · ${bonesOf(puttAceText, 500)} a hole in one`]);
              }
              if (draftType === 'breakaway') {
                rows.push(['Runs', '2 a day, then 1 per 5,000 Move points, up to 4; the best a day counts']);
                rows.push(['Also', `4th–10th ${bonesOf(bkTop10Text, 500)} · ${bonesOf(bkTdText, 100)} a touchdown`]);
              }
              if (draftType === 'nets') {
                rows.push(['Overs', '1 a day, then 1 per 2,500 Move points, up to 3; the best a day counts']);
                rows.push(['Days', 'A lesson a day; the last-but-one you bowl, the last is the super over (×2)']);
                rows.push(['Training', netsTraining ? 'On: lessons, baseball comparisons, plain words' : 'Off: the game alone']);
                rows.push(['Also', `4th–10th ${bonesOf(netsTop10Text, 500)} · ${bonesOf(netsSixText, 100)} a six`]);
              }
              if (draftType === 'threept') {
                rows.push(['Rounds', '1 a day, then 1 per 1,500 Move points, up to 3; the best a day counts']);
                rows.push(['Round', '5 racks × 5 balls in 60 s; money balls 2, a money rack of your pick']);
                rows.push(['Also', `4th–10th ${bonesOf(threePtTop10Text, 500)}`]);
              }
              if (draftType === 'craps') {
                rows.push(['Chips', crapsOpts.chipsMode === 'day' ? '500 fresh each day, +50 per 1,000 Move points' : `One bankroll all week${crapsOpts.topUp > 0 ? `, topped up to ${crapsOpts.topUp} each morning` : ''}`]);
                rows.push(['Bets', crapsOpts.bets === 'any' ? 'Any bet, the whole table' : 'Unlock as you play: each new Craps game opens more']);
                rows.push(['Training', crapsOpts.training ? 'On: every roll explained' : 'Off']);
                if (global) rows.push(['Also', `4th–10th ${bonesOf(crapsTop10Text, 500)} · the top 10 get Paw Coins too`]);
              }
              if (draftType === 'dunk') {
                rows.push(['Rounds', '1 a day, then 1 per 1,500 Move points, up to 3; the best a day counts']);
                rows.push(['Round', '3 dunks swiped on the beat, five judges; the best two count']);
                if (global) rows.push(['Also', `4th–10th ${bonesOf(dunkTop10Text, 500)}`]);
              }
              if (draftType === 'shootout') {
                rows.push(['Kicks', '1 per 1,000 steps, up to 20 a day']);
                rows.push(['Also', `4th–10th ${bonesOf(shootTop10Text, 500)} · longest streak ${bonesOf(shootStreakText, 1000)} · 15+ goals ${bonesOf(shootFifteenText, 200)}`]);
              }
              if (draftType === 'golf') {
                rows.push(['Course', GOLF_COURSES.find((c) => c.id === golfCourse)?.name ?? golfCourse]);
                rows.push(['Holes', `${golfHoles}, stroke play`]);
                if (golfExtreme) rows.push(['Conditions', 'Extreme: places pay 1.5×']);
                rows.push(['Holes a day', golfDailyCap ? `Up to ${GOLF_HOLES_PER_DAY}` : 'No limit']);
              }
              if (sponsorName.trim()) rows.push(['Sponsor', sponsorName.trim()]);
              return rows.map(([k, v]) => (
                <View key={k} style={styles.huntBlockHeader}>
                  <Text style={styles.huntBlockLabel}>{k}</Text>
                  <Text style={styles.reviewValue}>{v}</Text>
                </View>
              ));
            })()}
          </View>
          {canHavePrizes && (
            <View style={styles.huntBlock}>
              <Text style={styles.huntBlockLabel}>{currencyName} for the top 3</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(draftType === 'titlebout' ? (['Champion', 'Runner-up', '3rd–10th each'] as const) : (['1st', '2nd', '3rd'] as const)).map((place, i) => (
                  <View key={place} style={{ flex: 1 }}>
                    <TextField
                      label={place}
                      value={prizeText[i]}
                      onChangeText={(t: string) =>
                        setPrizeText((cur) => cur.map((v, j) => (j === i ? t : v)) as [string, string, string])
                      }
                      keyboardType="number-pad"
                      maxLength={5}
                    />
                  </View>
                ))}
              </View>
              {prizesOver && (
                <Text style={[styles.footNote, { color: colors.amber }]}>
                  A place's prize is 10,000 at most, so anything over it is saved as 10,000.
                </Text>
              )}
              <Text style={styles.footNote}>
                {draftType === 'golf'
                  ? 'Lowest score wins. Ties share the Bones of the places they cover'
                  : draftType === 'derby'
                  ? 'Most home runs wins; ties go to the longest home run, then share the Bones of the places they cover'
                  : draftType === 'shootout'
                  ? 'Most goals wins (top bins count 2); ties go to the best conversion, then share the Bones of the places they cover'
                  : draftType === 'football'
                  ? 'Most points wins; ties share the Bones of the places they cover'
                  : draftType === 'bowling'
                  ? 'Most pins over the week wins; ties go to the best game, then share the Bones of the places they cover'
                  : draftType === 'ramproll'
                  ? global
                    ? 'Most points (each day’s best game) wins; ties go to the best game, then share the Bones of the places they cover'
                    : 'Most points (each day’s best game) wins; ties go to the best game'
                  : draftType === 'pinball'
                  ? global
                    ? 'Most points over the days wins; ties go to the best ball, then share the Bones of the places they cover'
                    : 'Most points over the days wins; ties go to the best ball'
                  : draftType === 'range'
                  ? global
                    ? 'Most points over the days wins; ties go to the best day, then share the Bones of the places they cover'
                    : 'Most points over the days wins; ties go to the best day'
                  : draftType === 'puttputt'
                  ? 'Lowest to par wins (at the end every unfinished hole counts 6); ties share the Bones of the places they cover'
                  : draftType === 'breakaway'
                  ? 'Most points wins (each day’s best run: its yards, +20 a touchdown); ties go to touchdowns, then share the Bones of the places they cover'
                  : draftType === 'nets'
                  ? 'Most points wins (each day’s best over); ties go to sixes, then share the Bones of the places they cover'
                  : draftType === 'threept'
                  ? 'Most points wins (each day’s best round); ties go to the best round, then share the Bones of the places they cover'
                  : draftType === 'dunk'
                  ? 'Most points wins (each day’s best round, its best two dunks); ties go to the best round, then share the places they cover'
                  : draftType === 'titlebout'
                  ? 'The title fight decides the champion and the runner-up; then the ladder'
                  : draftType === 'bingo'
                  ? 'BINGOs place in the order they come in, then most squares'
                  : draftType === 'streak'
                    ? 'Finishing the streak comes first, then most steps'
                    : draftType === 'journey'
                      ? 'Furthest along the course wins'
                      : draftType === 'distance' && distanceGoalUnit === 'miles'
                        ? 'Most miles wins'
                        : 'Most steps wins'}
                {draftType === 'golf' || draftType === 'derby' || draftType === 'shootout' || draftType === 'football' || draftType === 'bowling' || draftType === 'ramproll' || draftType === 'puttputt' || draftType === 'pinball' || draftType === 'range' || draftType === 'breakaway' || draftType === 'nets' || draftType === 'threept' || draftType === 'dunk' || draftType === 'titlebout' ? '' : '. Ties share a place'}. 0 means no prize for that place; up to 10,000 each.
              </Text>
              {draftType === 'derby' && (
                <>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={derbyTop10Text}
                    onChangeText={setDerbyTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <TextField
                    label={`${currencyName} for the longest home run`}
                    value={derbyLongestText}
                    onChangeText={setDerbyLongestText}
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                  <TextField
                    label={`${currencyName} for 10 or more home runs`}
                    value={derbyTenPlusText}
                    onChangeText={setDerbyTenPlusText}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <TextField
                        label={`Sign hit (${currencyName})`}
                        value={derbySignText}
                        onChangeText={setDerbySignText}
                        keyboardType="number-pad"
                        maxLength={3}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <TextField label="Hits paid each" value={derbySignCapText} onChangeText={setDerbySignCapText} keyboardType="number-pad" maxLength={2} />
                    </View>
                  </View>
                  <Text style={styles.footNote}>
                    The sign sits on the center-field wall and only shows with a sponsor. A center home run of 410 to 445 feet can hit it.
                  </Text>
                </>
              )}
              {draftType === 'bowling' && (
                <>
                  <Text style={styles.footNote}>The week&rsquo;s score: every day&rsquo;s game added up, or only the best few days (so a missed day doesn&rsquo;t sink anyone).</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[null, 3, 5].map((n) => {
                      const on = lanesBestDays === n;
                      const fits = n == null || n < Number(length);
                      return (
                        <Pressable
                          key={String(n)}
                          onPress={() => fits && setLanesBestDays(n)}
                          style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, opacity: fits ? 1 : 0.4, backgroundColor: on ? colors.accent : withAlpha(colors.text, 0.08) }}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: on, disabled: !fits }}
                        >
                          <Text style={{ fontSize: 13, color: on ? '#fff' : colors.text }}>{n == null ? 'Every day' : `Best ${n} of ${length}`}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={lanesTop10Text}
                    onChangeText={setLanesTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <TextField
                    label={`${currencyName} for the high game of the week`}
                    value={lanesHighText}
                    onChangeText={setLanesHighText}
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                  <Text style={styles.footNote}>A sponsor (below) goes on the sign over the pins, painted on the lane and on the frames board.</Text>
                </>
              )}
              {draftType === 'pinball' && (
                <>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={pinballTop10Text}
                    onChangeText={setPinballTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <Text style={styles.footNote}>Every Jackpot pays 10 {currencyName} at the end (Admin sets it), and every ball pays Paw Coins.</Text>
                </>
              )}
              {draftType === 'range' && (
                <>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={rangeTop10Text}
                    onChangeText={setRangeTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <Text style={styles.footNote}>Every ball pays Paw Coins. A Hound Range sponsor (Admin → Publish → Hound Range sponsors) names a target and shows on the board as “Prizes from”.</Text>
                </>
              )}
              {draftType === 'ramproll' && (
                <>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={rampTop10Text}
                    onChangeText={setRampTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <TextField
                    label={`${currencyName} for the high game of the week`}
                    value={rampHighText}
                    onChangeText={setRampHighText}
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                  <Text style={styles.footNote}>Every ball also pays Paw Coins (1 per 10 points) for the Prize Counter.</Text>
                </>
              )}
              {draftType === 'puttputt' && (
                <>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={puttTop10Text}
                    onChangeText={setPuttTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <TextField
                    label={`${currencyName} for every hole in one`}
                    value={puttAceText}
                    onChangeText={setPuttAceText}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                </>
              )}
              {draftType === 'nets' && (
                <>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={netsTop10Text}
                    onChangeText={setNetsTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <TextField
                    label={`${currencyName} for every six`}
                    value={netsSixText}
                    onChangeText={setNetsSixText}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                </>
              )}
              {draftType === 'threept' && (
                <TextField
                  label={`${currencyName} each for 4th to 10th`}
                  value={threePtTop10Text}
                  onChangeText={setThreePtTop10Text}
                  keyboardType="number-pad"
                  maxLength={3}
                />
              )}
              {draftType === 'dunk' && global && (
                <TextField
                  label={`${currencyName} each for 4th to 10th`}
                  value={dunkTop10Text}
                  onChangeText={setDunkTop10Text}
                  keyboardType="number-pad"
                  maxLength={3}
                />
              )}
              {draftType === 'breakaway' && (
                <>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={bkTop10Text}
                    onChangeText={setBkTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <TextField
                    label={`${currencyName} for every touchdown`}
                    value={bkTdText}
                    onChangeText={setBkTdText}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                </>
              )}
              {draftType === 'football' && (
                <>
                  <Text style={styles.footNote}>Events in this game (each day&rsquo;s score adds the ones on):</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {ALL_EVENTS.map((e) => {
                      const on = fbEvents.includes(e);
                      return (
                        <Pressable
                          key={e}
                          onPress={() => setFbEvents((cur) => (on ? (cur.length > 1 ? cur.filter((x) => x !== e) : cur) : ALL_EVENTS.filter((x) => x === e || cur.includes(x))))}
                          style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: on ? colors.accent : withAlpha(colors.text, 0.08) }}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: on }}
                        >
                          <Text style={{ fontSize: 13, color: on ? '#fff' : colors.text }}>{EVENT_NAMES[e]}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={fbTop10Text}
                    onChangeText={setFbTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <TextField
                    label={`${currencyName} for the longest Breakaway run`}
                    value={fbLongestText}
                    onChangeText={setFbLongestText}
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                </>
              )}
              {draftType === 'shootout' && (
                <>
                  <TextField
                    label={`${currencyName} each for 4th to 10th`}
                    value={shootTop10Text}
                    onChangeText={setShootTop10Text}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <TextField
                    label={`${currencyName} for the longest scoring streak`}
                    value={shootStreakText}
                    onChangeText={setShootStreakText}
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                  <TextField
                    label={`${currencyName} for 15 or more goals`}
                    value={shootFifteenText}
                    onChangeText={setShootFifteenText}
                    keyboardType="number-pad"
                    maxLength={3}
                  />
                  <Text style={styles.footNote}>
                    A sponsor shows on the boards behind the goal and on the keeper’s shirt.
                  </Text>
                </>
              )}
              {draftType === 'titlebout' && (
                <>
                  <TextField label={`${currencyName} for the most KOs (ties split)`} value={tbKosText} onChangeText={setTbKosText} keyboardType="number-pad" maxLength={4} />
                  <TextField label={`${currencyName} for fighting 5 or more days`} value={tbFiveText} onChangeText={setTbFiveText} keyboardType="number-pad" maxLength={4} />
                  <TextField label={`${currencyName} for picking the champion`} value={tbPickText} onChangeText={setTbPickText} keyboardType="number-pad" maxLength={3} />
                  <Text style={styles.footNote}>
                    Picks are free: anyone in it picks who takes the belt once the title fight is set. A right pick on the one fewer picked earns double. A sponsor’s name goes on the belt and the ring’s apron.
                  </Text>
                </>
              )}
              {draftType === 'golf' && (
                <TextField
                  label={`${currencyName} for finishing every hole`}
                  value={golfFinishText}
                  onChangeText={setGolfFinishText}
                  keyboardType="number-pad"
                  maxLength={3}
                />
              )}
            </View>
          )}
          {global && draftType === 'craps' && crapsOptionsBlock()}
          {global && draftType === 'nets' && (
            <View style={styles.huntBlock}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.huntBlockLabel}>Training</Text>
                  <Text style={styles.footNote}>
                    {netsTraining
                      ? 'On: a lesson each day, baseball comparisons and every ball explained in plain words. For people new to cricket.'
                      : 'Off: the game alone, for people who already play. You can switch it on the challenge’s page any time.'}
                  </Text>
                </View>
                <Switch
                  value={netsTraining}
                  onValueChange={setNetsTraining}
                  trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
                  ios_backgroundColor={withAlpha(colors.text, 0.3)}
                  accessibilityLabel="Training"
                />
              </View>
            </View>
          )}
          {global && (
            <View style={styles.huntBlock}>
              <Text style={styles.huntBlockLabel}>Who sees it</Text>
              <AudiencePicker value={audience} onChange={setAudience} />
            </View>
          )}
          {global && (
            <View style={styles.huntBlock}>
              <Text style={styles.huntBlockLabel}>Sponsor (optional)</Text>
              <SponsorEditor value={sponsorDraft} onChange={setSponsorDraft} golf={draftType === 'golf'} withPrice />
            </View>
          )}
          {global ? (
            <Text style={styles.footNote}>
              Publishing shows it on everyone’s Today screen under Global Hound Challenges. You’re not added
              automatically — join it from Today like anyone else. You can take it down from the Admin screen.
            </Text>
          ) : (
            <Text style={styles.footNote}>
              You’ll get a code, a link and a QR code to share; only people you share them with can find it, and
              you’re in it already.
              {communityStatus?.preReview ? ' New community challenges are checked first, so the code starts working once it’s approved.' : ''}
            </Text>
          )}
        </View>
      )}

      {step === 3 && !crowd && (
        <View style={{ gap: 14 }}>
          <Text style={text.h2}>
            {draftType === 'tictacgo' || draftType === 'rally' || draftType === 'horse' || draftType === 'bout' || draftType === 'chess' || (draftType === 'golf' && golfFormat === 'match')
              ? 'Pick your opponent'
              : draftType === 'soccer' || draftType === 'cricket' || draftType === 'baseball' || draftType === 'hoops'
                ? 'Pick the teams'
                : 'Bring friends'}
          </Text>
          <>
          {draftType === 'craps' && (
            <>
              <Text style={styles.footNote}>
                A friends&rsquo; table: up to {CRAPS_FRIENDS} friends. One of you shoots at a time and everyone bets with the shooter or against them; the dice pass on a seven-out. Or play it alone.
              </Text>
              {crapsOptionsBlock()}
            </>
          )}
          {/* 0185: club members see it and join, alongside anyone invited.
              At the top, so a challenge started from a club shows it's going there. */}
          <ShareWithClubs kind={draftType} value={clubIds} onChange={setClubIds} fromClubId={clubId} />
          {draftType === 'golf' && (
            <Text style={styles.footNote}>
              {golfFormat === 'match'
                ? 'Match play is one on one, hole by hole.'
                : 'Everyone plays their own ball. Friends tee off once they accept. Or play it alone.'}
            </Text>
          )}
          {draftType === 'bout' && (
            <Text style={styles.footNote}>A Hound Bout is one on one. The first bell rings once they accept.</Text>
          )}
          {draftType === 'chess' && (
            <Text style={styles.footNote}>
              {chessOpp === 'friend'
                ? 'Hound Chess is one on one. You’re White, so you move first once they accept.'
                : `You’re playing the Hound bot (${CHESS_BOT_NAME[chessOpp]}): nobody to invite. Start, and make your first move.`}
            </Text>
          )}
          {draftType === 'horse' && (
            <Text style={styles.footNote}>
              {horseHandsOn
                ? 'H-O-R-S-E is one on one. You set the first shot once they accept.'
                : 'H-O-R-S-E is one on one. You set the first shot; the game starts the day after they accept.'}
            </Text>
          )}
          {draftType === 'hoops' && (
            <View style={{ gap: 8 }}>
              <Text style={styles.footNote}>
                {`Tap a friend to put them on the other side, then set their side. Friends play from the day they accept. Up to ${HOOPS_MAX_SIDE} a side.`}
              </Text>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Fill to 5 with bots</Text>
                  <Text style={styles.footNote}>Bots walk about 7,000 steps a day and take a friend’s place when one joins.</Text>
                </View>
                <Switch value={hoopsFillBots} onValueChange={setHoopsFillBots} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.friendName}>Take my own shots</Text>
                  <Text style={styles.footNote}>
                    {hoopsHandsOn
                      ? 'Your steps earn the shots; take them in the app and time the release. Any you don’t take play for you tonight.'
                      : 'Off: your steps play every shot for you overnight.'}
                  </Text>
                </View>
                <Switch value={hoopsHandsOn} onValueChange={setHoopsHandsOn} trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} />
              </View>
              <Text style={[text.h4, { marginTop: 4 }]}>Friends</Text>
            </View>
          )}
          {draftType === 'tictacgo' && (
            <Text style={styles.footNote}>
              Tic-Tac-Go is one-on-one. The game starts when they accept — a coin flip decides who&rsquo;s X and
              goes first.
            </Text>
          )}
          {draftType === 'rally' && (
            <View style={{ gap: 8 }}>
              <SegmentedControl
                options={[
                  { value: 'singles' as const, label: 'Singles' },
                  { value: 'doubles' as const, label: 'Doubles' },
                ]}
                value={rallyDoubles ? 'doubles' : 'singles'}
                onChange={(v) => {
                  setRallyDoubles(v === 'doubles');
                  setInvited([]);
                  setRallyPartnerId(null);
                }}
              />
              <Text style={styles.footNote}>
                {rallyDoubles
                  ? 'Tap a friend or a bot once for an opponent, again to make them your partner. The match starts when everyone has accepted — your team serves, and partners take turns returning.'
                  : 'One-on-one, against a friend or a bot. The match starts when they accept — you serve, so the shuttle lands on their side first.'}
              </Text>
              <Text style={[text.h4, { marginTop: 4 }]}>Bots</Text>
              <Text style={styles.footNote}>
                A bot walks a steady, plausible number of steps a day at its pace, and returns the shuttle the moment
                it has walked the target. It never smashes.
              </Text>
              {BOT_PRESETS.map((b) => {
                const picked = invited.includes(b.id);
                const level = BOT_FITNESS_LEVELS[b.fitnessLevel];
                return (
                  <Pressable key={b.id} onPress={() => toggleFriend(b.id)} style={[styles.friendRow, picked && styles.friendRowOn]}>
                    <Avatar initials={botInitials(b.name)} tint={colors.neutral800} size={30} fontSize={11} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.friendName}>
                        {b.name}
                        {rallyDoubles && picked ? (b.id === rallyPartnerId ? ' · your partner' : ' · opponent') : ''}
                      </Text>
                      <Text style={styles.botLevelDesc}>{level.desc}</Text>
                    </View>
                    <View style={styles.platformBadge}>
                      <RobotIcon size={11} color={colors.neutral200} />
                      <Text style={styles.platformBadgeText}>{level.label}</Text>
                    </View>
                    {picked ? (
                      <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                    ) : (
                      <CircleIcon size={18} color={colors.neutral700} />
                    )}
                  </Pressable>
                );
              })}
              <Text style={[text.h4, { marginTop: 4 }]}>Friends</Text>
            </View>
          )}
          {(draftType === 'soccer' || draftType === 'cricket' || draftType === 'baseball') && (
            <View style={{ gap: 8 }}>
              <Text style={styles.footNote}>
                {draftType === 'baseball'
                  ? `Tap a friend or a bot to put them on the other side, then set their side. You lead off for your side; everyone else bats in the order you add them, and positions go in that order (1st pitches, 2nd catches, then short, center, second, third, left, first, right; round again on a smaller side). Friends play from the day they accept; a bot plays from day 1. Up to ${BASEBALL_MAX_SIDE} a side.`
                  : draftType === 'cricket'
                  ? `Tap a friend or a bot to put them on the other side, then set their side. You open the batting for your side; everyone else bats in the order you add them. Friends play from the day they accept; a bot plays from day 1. Up to ${CRICKET_MAX_SIDE} a side.`
                  : `Tap a friend or a bot to put them on the other team, then set their team and position. Friends count from the day they accept; a bot plays from day 1. Up to ${SOCCER_MAX_TEAM} a side, one keeper each.`}
              </Text>
              <Text style={[text.h4, { marginTop: 4 }]}>Bots</Text>
              {BOT_PRESETS.map((b) => {
                const picked = invited.includes(b.id);
                const level = BOT_FITNESS_LEVELS[b.fitnessLevel];
                return (
                  <View key={b.id} style={{ gap: 6 }}>
                    <Pressable onPress={() => toggleFriend(b.id)} style={[styles.friendRow, picked && styles.friendRowOn]}>
                      <Avatar initials={botInitials(b.name)} tint={colors.neutral800} size={30} fontSize={11} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.friendName}>{b.name}</Text>
                        <Text style={styles.botLevelDesc}>{level.desc}</Text>
                      </View>
                      <View style={styles.platformBadge}>
                        <RobotIcon size={11} color={colors.neutral200} />
                        <Text style={styles.platformBadgeText}>{level.label}</Text>
                      </View>
                      {picked ? (
                        <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                      ) : (
                        <CircleIcon size={18} color={colors.neutral700} />
                      )}
                    </Pressable>
                    {picked && soccerSeatControls(b.id)}
                  </View>
                );
              })}
              <Text style={[text.h4, { marginTop: 4 }]}>Friends</Text>
            </View>
          )}
          {draftType !== 'tictacgo' && draftType !== 'rally' && draftType !== 'soccer' && draftType !== 'cricket' && draftType !== 'baseball' && draftType !== 'hoops' && draftType !== 'horse' && draftType !== 'bout' && draftType !== 'bingo' && draftType !== 'seventyfive' && draftType !== 'checklist' && draftType !== 'roulette' && draftType !== 'chess' && (
            <Text style={styles.footNote}>
              Rewards need at least one friend to join. Bots and pending invites don&rsquo;t count.
            </Text>
          )}
          {!!myOrgId && (
            <View style={{ gap: 8 }}>
              <Text style={text.h4}>Who&rsquo;s this challenge for?</Text>
              <SegmentedControl
                options={[
                  { value: 'global' as const, label: 'Everyone' },
                  { value: 'org' as const, label: myOrg?.name ?? 'My organization' },
                ]}
                value={challengeScope}
                onChange={setChallengeScope}
              />
              <Text style={styles.footNote}>
                {challengeScope === 'org'
                  ? `Only friends in ${myOrg?.name ?? 'your organization'} can join this one.`
                  : `Friends in ${myOrg?.name ?? 'your organization'} aren’t eligible for this one — switch above to invite them instead.`}
              </Text>
            </View>
          )}
          {friendsLoading ? (
            <View style={styles.friendsLoadingRow}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : (
            <>
              <FriendPickList
                items={acceptedFriends}
                pickedIds={invited}
                onUnpick={toggleFriend}
                renderItem={(f) => {
                const picked = invited.includes(f.userId);
                const eligible = !myOrgId || friendEligible(f, challengeScope, myOrgId);
                return (
                  <Pressable
                    key={f.userId}
                    onPress={() => eligible && toggleFriend(f.userId)}
                    disabled={!eligible}
                    style={[styles.friendRow, picked && styles.friendRowOn, !eligible && styles.friendRowDisabled]}
                  >
                    <Avatar
                      initials={f.initials}
                      tint={TINT_N}
                      size={30}
                      fontSize={11}
                      frameId={f.frameId}
                      backgroundId={f.backgroundId}
                      iconId={f.iconId}
                    />
                    <View style={{ flex: 1, gap: 1 }}>
                      <Text style={styles.friendName}>
                        {f.name}
                        {draftType === 'rally' && rallyDoubles && picked
                          ? f.userId === rallyPartnerId
                            ? ' · your partner'
                            : ' · opponent'
                          : ''}
                      </Text>
                      {(draftType === 'soccer' || draftType === 'cricket' || draftType === 'baseball' || draftType === 'hoops') && picked && soccerSeatControls(f.userId)}
                      {!eligible && (
                        <Text style={styles.footNote}>
                          {challengeScope === 'org' ? `Not in ${myOrg?.name ?? 'this organization'}` : `In ${myOrg?.name ?? 'your organization'}`}
                        </Text>
                      )}
                    </View>
                    {picked ? (
                      <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                    ) : (
                      <CircleIcon size={18} color={eligible ? colors.neutral700 : withAlpha(colors.neutral700, 0.4)} />
                    )}
                  </Pressable>
                );
                }}
              />
              {acceptedFriends.length === 0 && (
                <Text style={styles.footNote}>Add friends from the Friends tab, then invite them here.</Text>
              )}
            </>
          )}
          </>
          <Text style={styles.footNote}>
            Friends on iPhone connect Apple Health, friends on Android connect Health Connect.
          </Text>

          {draftType !== 'tag' &&
            draftType !== 'bingo' &&
            draftType !== 'tictacgo' &&
            draftType !== 'rally' &&
            draftType !== 'soccer' &&
            draftType !== 'cricket' &&
            draftType !== 'baseball' &&
            draftType !== 'hoops' &&
            draftType !== 'horse' &&
            draftType !== 'bout' &&
            draftType !== 'golf' &&
            draftType !== 'seventyfive' &&
            draftType !== 'checklist' &&
            draftType !== 'houndopoly' &&
            draftType !== 'roulette' &&
            draftType !== 'chess' &&
            draftType !== 'slots' &&
            draftType !== 'longshot' &&
            draftType !== 'bullseye' &&
            draftType !== 'packs' && (
            <>
              <Text style={[text.h4, { marginTop: 4 }]}>Bot opponents</Text>
              <Text style={styles.footNote}>
                Not enough friends free to race? Add a bot — it logs a plausible number of steps every
                day on its own, at whichever pace you pick.
              </Text>
              {BOT_PRESETS.map((b) => {
                const picked = selectedBots.includes(b.id);
                const level = BOT_FITNESS_LEVELS[b.fitnessLevel];
                return (
                  <Pressable
                    key={b.id}
                    onPress={() => toggleBot(b.id)}
                    style={[styles.friendRow, picked && styles.friendRowOn]}
                  >
                    <Avatar initials={botInitials(b.name)} tint={colors.neutral800} size={30} fontSize={11} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.friendName}>{b.name}</Text>
                      <Text style={styles.botLevelDesc}>{level.desc}</Text>
                    </View>
                    <View style={styles.platformBadge}>
                      <RobotIcon size={11} color={colors.neutral200} />
                      <Text style={styles.platformBadgeText}>{level.label}</Text>
                    </View>
                    {picked ? (
                      <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                    ) : (
                      <CircleIcon size={18} color={colors.neutral700} />
                    )}
                  </Pressable>
                );
              })}
            </>
          )}

          {draftType === 'hunt' && (
            <View style={{ gap: 8, marginTop: 4 }}>
              <Text style={text.h4}>Who&rsquo;s the {labels.hunter}?</Text>
              <Text style={styles.footNote}>
                Exactly one {labels.hunter} chases everyone else — everyone else is {labels.hunted},
                however many there are.
              </Text>
              <Pressable
                onPress={() => setHunterId('me')}
                style={[styles.friendRow, hunterId === 'me' && styles.friendRowOn]}
              >
                <Avatar initials={user?.initials ?? 'Y'} tint={colors.accent800} size={30} fontSize={11} />
                <Text style={styles.friendName}>You</Text>
                {hunterId === 'me' ? (
                  <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                ) : (
                  <CircleIcon size={18} color={colors.neutral700} />
                )}
              </Pressable>
              {acceptedFriends
                .filter((f) => invited.includes(f.userId))
                .map((f) => (
                  <Pressable
                    key={f.userId}
                    onPress={() => setHunterId(f.userId)}
                    style={[styles.friendRow, hunterId === f.userId && styles.friendRowOn]}
                  >
                    <Avatar
                      initials={f.initials}
                      tint={TINT_N}
                      size={30}
                      fontSize={11}
                      frameId={f.frameId}
                      backgroundId={f.backgroundId}
                      iconId={f.iconId}
                    />
                    <Text style={styles.friendName}>{f.name}</Text>
                    {hunterId === f.userId ? (
                      <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                    ) : (
                      <CircleIcon size={18} color={colors.neutral700} />
                    )}
                  </Pressable>
                ))}
              {BOT_PRESETS.filter((b) => selectedBots.includes(b.id)).map((b) => (
                <Pressable
                  key={b.id}
                  onPress={() => setHunterId(b.id)}
                  style={[styles.friendRow, hunterId === b.id && styles.friendRowOn]}
                >
                  <Avatar initials={botInitials(b.name)} tint={colors.neutral800} size={30} fontSize={11} />
                  <Text style={styles.friendName}>{b.name}</Text>
                  {hunterId === b.id ? (
                    <CheckCircleIcon size={18} color={colors.accent} weight="fill" />
                  ) : (
                    <CircleIcon size={18} color={colors.neutral700} />
                  )}
                </Pressable>
              ))}
              {invited.length === 0 && selectedBots.length === 0 && (
                <Text style={styles.footNote}>
                  Invite a friend or add a bot above to give this chase someone else to chase, or be
                  chased by.
                </Text>
              )}
            </View>
          )}
        </View>
      )}

    </ScrollView>
    {/* Pinned under the form (Steve, Dec 2026: "the Continue button is way at the bottom"): Back and
        Continue / Start are always in view, whatever the step's length. */}
    {!picker && (
    <View style={[styles.pinnedBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {saveError && <Text style={styles.saveError}>{saveError}</Text>}
      <View style={styles.footer}>
        {step > 1 ? (
          <Button
            label="Back"
            icon={<ArrowLeftIcon size={13} color={colors.text} />}
            onPress={() => setStep((s) => (s - 1) as 1 | 2)}
            disabled={saving}
          />
        ) : (
          <View />
        )}
        <Button
          label={
            step === 3
              ? crowd
                ? saving
                  ? 'Publishing…'
                  : global
                    ? 'Publish to everyone'
                    : 'Publish and get the code'
                : saving
                  ? 'Starting…'
                  : 'Start the challenge'
              : 'Continue'
          }
          variant="primary"
          trailingIcon={<ArrowRightIcon size={13} color={colors.accent} />}
          disabled={saving}
          onPress={() => {
            if (step === 3) {
              start();
              return;
            }
            // Step 2 is where the name field lives (step 1 is just
            // picking the game) — this is the one gate a name has to
            // clear before the wizard lets you reach step 3 at all.
            if (step === 2 && !validateName()) return;
            setStep((s) => (s + 1) as 2 | 3);
          }}
        />
      </View>
    </View>
    )}
    {lockedSheet && lockedAt(lockedSheet) && (
      <LockedGameSheet
        name={CHALLENGE_TYPES.find((ct) => ct.id === lockedSheet)?.name ?? 'This game'}
        tagline={TAGLINES[lockedSheet] ?? ''}
        lock={lockedAt(lockedSheet)!}
        levels={gameLevels}
        currencyName={currencyName}
        onClose={() => setLockedSheet(null)}
      />
    )}
    {ladderOpen && <HoundLadderSheet onClose={() => setLadderOpen(false)} />}
    </View>
    </SafeAreaView>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    reviewValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontFamily: font.heading,
      fontSize: 14.5,
      color: colors.text,
    },
    container: { padding: 16, gap: 16, paddingBottom: 48 },
    stepsBar: { flexDirection: 'row', gap: 6 },
    stepDot: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.neutral800 },
    stepDotOn: { backgroundColor: colors.accent },
    typeRow: {
      flexDirection: 'row',
      gap: 14,
      alignItems: 'flex-start',
      padding: 15,
      borderRadius: 8,
      backgroundColor: colors.surface,
    },
    typeRowOn: { borderWidth: 1, borderColor: colors.accent },
    // New Global's templates, one line each (GA4).
    templateRow: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.surface, minHeight: 52 },
    templateIcon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    typeRowLocked: { opacity: 0.5 },
    typeNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    threeDTag: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: withAlpha(colors.accent, 0.14) },
    threeDTagText: { fontSize: 11.5, fontFamily: font.headingSemibold, color: colors.accentActive },
    chip3D: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: withAlpha(colors.accent, 0.6) },
    pickLabel: { fontSize: 12.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.6) },
    pickChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    pickChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: withAlpha(colors.text, 0.18), backgroundColor: colors.surface },
    pickCountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 36 },
    pickCount: { fontSize: 15, fontFamily: font.headingSemibold, color: colors.text },
    pickReady: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    pickEmpty: { gap: 6, alignItems: 'flex-start', paddingVertical: 8 },
    pickClear: { fontSize: 14, fontFamily: font.headingSemibold, color: colors.accentActive },
    pickLocked: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
    chip3DOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    chip3DText: { color: colors.accentActive },
    newTag: {
      borderRadius: 6,
      paddingHorizontal: 6,
      paddingVertical: 1,
      fontSize: 11,
      fontFamily: font.headingSemibold,
      color: '#1b1d29',
      backgroundColor: colors.green,
      overflow: 'hidden',
    },
    toGo: { marginLeft: 'auto', fontSize: 12.5, fontFamily: font.headingSemibold },
    lvTag: {
      marginLeft: 'auto',
      overflow: 'hidden',
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: withAlpha(colors.accentActive, 0.14),
      color: colors.accentActive,
      fontSize: 11.5,
      fontFamily: font.headingSemibold,
    },
    lockTrack: { height: 6, borderRadius: 3, backgroundColor: withAlpha(colors.text, 0.08), overflow: 'hidden' },
    lockFill: { height: 6, borderRadius: 3, backgroundColor: colors.green },
    earnedStrip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 12,
      borderRadius: 14,
      backgroundColor: withAlpha(colors.green, 0.1),
      borderWidth: 1,
      borderColor: withAlpha(colors.green, 0.3),
    },
    earnedStripTitle: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    earnedStripSub: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    typeIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    courseThumb: { borderRadius: 11, overflow: 'hidden' },
    typeIconLocked: { opacity: 0.6 },
    typeName: { fontFamily: font.heading, fontSize: 16, color: colors.text },
    typeDesc: { fontSize: 13, color: withAlpha(colors.text, 0.7) },
    joinCard: {
      flex: 1,
      gap: 6,
      padding: 14,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.14),
      backgroundColor: colors.surface,
    },
    joinCardOn: { borderWidth: 2, borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.12) },
    joinTitle: { fontFamily: font.headingSemibold, fontSize: 15.5, color: withAlpha(colors.text, 0.8) },
    joinBody: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    rematchNote: {
      flexDirection: 'row',
      gap: 8,
      alignItems: 'flex-start',
      padding: 12,
      borderRadius: 12,
      backgroundColor: withAlpha(colors.accent, 0.12),
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.4),
    },
    groupSub: { fontSize: 13.5, color: withAlpha(colors.text, 0.68) },
    sectionTitle: { fontSize: 12.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55), marginLeft: 2 },
    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4 },
    tag: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, fontSize: 12, fontFamily: font.headingSemibold, color: colors.text, overflow: 'hidden' },
    chip: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 8 },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    chipsPinned: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: withAlpha(colors.text, 0.15) },
    againCard: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 2, borderColor: 'transparent' },
    againIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    againLast: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    groupLabel: {
      fontSize: 11,
      letterSpacing: 1,
      textTransform: 'uppercase',
      fontFamily: font.heading,
      color: withAlpha(colors.text, 0.45),
    },
    fieldLabel: { fontSize: 12, color: withAlpha(colors.text, 0.7) },
    // An accent wash over this theme's own colors, not a fixed dark
    // background — same "spotlight card that actually follows the theme"
    // reasoning as Home's huntCard (see that file's own comment).
    huntBlock: {
      gap: 14,
      padding: 16,
      borderRadius: 8,
      backgroundColor: withAlpha(colors.accent, 0.14),
      borderWidth: 1,
      borderColor: withAlpha(colors.accent, 0.4),
    },
    huntBlockHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
    huntBlockLabel: { fontFamily: font.heading, fontSize: 15, color: colors.text },
    // Also used standalone for "Or pick any length" below, sitting
    // directly on the screen's own background rather than inside
    // huntBlock — accentActive (not the raw accent200 fixed token) is the
    // color meant for accent text on this theme's own bg/surface either
    // way (see tokens.ts), so one color works in both places.
    huntBlockValue: { fontFamily: font.heading, fontSize: 20, color: colors.accentActive, flexShrink: 1, textAlign: 'right' },
    huntBlockNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.7) },
    shuffle: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    shuffleText: { fontFamily: font.heading, fontSize: 14, color: colors.accentActive },
    dayNudge: { padding: 4 },
    tttGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    tttCell: {
      width: '31.5%',
      aspectRatio: 1,
      borderRadius: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.divider,
      backgroundColor: withAlpha(colors.text, 0.04),
      alignItems: 'center',
      justifyContent: 'center',
      padding: 6,
    },
    // includeFontPadding off: Android otherwise adds space above the text,
    // which pushes a label below the middle of its square.
    tttCellText: {
      width: '100%',
      fontSize: 12.5,
      textAlign: 'center',
      textAlignVertical: 'center',
      includeFontPadding: false,
      color: colors.text,
      fontFamily: font.heading,
    },
    // Same accent-wash-over-the-theme approach huntBlock uses above, just
    // at a lighter alpha since this sits inline rather than being its own
    // spotlight card.
    notice: {
      flexDirection: 'row',
      gap: 12,
      padding: 14,
      borderRadius: 8,
      backgroundColor: withAlpha(colors.accent, 0.09),
      alignItems: 'flex-start',
    },
    noticeText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: colors.accentActive },
    switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
    golfCourses: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    golfCourseName: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text, textAlign: 'center' },
    golfCourse: {
      flexBasis: '47%',
      flexGrow: 1,
      minHeight: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.16),
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
    },
    friendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 12,
      borderRadius: 8,
      backgroundColor: colors.surface,
    },
    friendRowOn: { borderWidth: 1, borderColor: colors.accent },
    friendRowDisabled: { opacity: 0.45 },
    friendName: { flex: 1, fontSize: 14, color: colors.text },
    botLevelDesc: { fontSize: 11.5, color: withAlpha(colors.text, 0.55) },
    platformBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 2,
      paddingHorizontal: 7,
      borderRadius: 5,
      backgroundColor: colors.neutral800,
    },
    platformBadgeText: { fontSize: 10, color: colors.neutral200 },
    footNote: { fontSize: 12.5, color: withAlpha(colors.text, 0.55) },
    friendsLoadingRow: { paddingVertical: 20, alignItems: 'center' },
    saveError: { fontSize: 12.5, color: colors.amber, textAlign: 'center' },
    footer: { flexDirection: 'row', justifyContent: 'space-between' },
    pinnedBar: { gap: 8, paddingHorizontal: 16, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.15), backgroundColor: colors.bg },
  });
}

// "5×5 · H-O-U-N-D", for a card this size.
function bingoCardLabel(size: CardSize): string {
  return size === 3 ? '3×3' : `${size}×${size} · ${CARD_COLUMNS[size].map((c) => c.letter).join('-')}`;
}

// The tags' tints (a wash behind the theme's own text, so they read in
// light and dark).
const TAG_TONE: Record<GameTagTone, string> = {
  you: '#8b7fd6',
  one: '#e07b28',
  team: '#3fb37f',
  group: '#4a8fd6',
  solo: '#b39a5a',
};

// A row of chips over "Pick the game": one picked at a time, tap it again to clear.
function PickChips<T extends string>({
  label,
  options,
  value,
  onChange,
  styles,
}: {
  label: string;
  options: [T, string][];
  value: T | null;
  onChange: (v: T | null) => void;
  styles: ReturnType<typeof makeStyles>;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.pickLabel}>{label}</Text>
      <View style={styles.pickChips}>
        {options.map(([id, name]) => {
          const on = value === id;
          return (
            <Pressable
              key={id}
              onPress={() => onChange(on ? null : id)}
              style={[styles.chip, styles.pickChip, on && styles.chip3DOn]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${label}: ${name}`}
            >
              {id === '3d' && <CubeIcon size={14} color={on ? '#fff' : styles.chip3DText.color} weight={on ? 'fill' : 'regular'} />}
              <Text style={[styles.chipText, on && { color: '#fff' }]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
