import type React from 'react';
import {
  DiceFiveIcon,
  FootballIcon,
  BowlingBallIcon,
  JoystickIcon, CirclesThreeIcon,
  FlagPennantIcon,
  PersonSimpleRunIcon,
  TargetIcon,
  RadioButtonIcon,
  CrosshairIcon,
  BaseballIcon,
  BaseballCapIcon,
  BaseballHelmetIcon,
  BasketballIcon,
  CourtBasketballIcon,
  BuildingsIcon,
  ClipboardTextIcon,
  DoorIcon,
  FlagIcon,
  FlagBannerIcon,
  FlagCheckeredIcon,
  FlameIcon,
  FootprintsIcon,
  GolfIcon,
  GridNineIcon,
  HandTapIcon,
  HashIcon,
  ListChecksIcon,
  MapTrifoldIcon,
  PawPrintIcon,
  RacquetIcon,
  SoccerBallIcon,
  CrosshairSimpleIcon,
  BoxingGloveIcon,
  CrownIcon,
  SpinnerBallIcon,
  CoinsIcon,
  CastleTurretIcon,
} from 'phosphor-react-native';
import type { ChallengeKind } from './sampleData';

export const CHALLENGE_KIND_ICON: Record<ChallengeKind, React.ComponentType<any>> = {
  hunt: PawPrintIcon,
  steps: FootprintsIcon,
  streak: FlameIcon,
  distance: FlagCheckeredIcon,
  tag: HandTapIcon,
  bingo: GridNineIcon,
  tictacgo: HashIcon,
  seventyfive: ListChecksIcon,
  checklist: ClipboardTextIcon,
  journey: MapTrifoldIcon,
  houndopoly: BuildingsIcon,
  rally: RacquetIcon,
  soccer: SoccerBallIcon,
  cricket: BaseballIcon,
  baseball: BaseballCapIcon,
  hoops: BasketballIcon,
  horse: CourtBasketballIcon,
  golf: GolfIcon,
  doors: DoorIcon,
  packs: FlagBannerIcon,
  derby: BaseballHelmetIcon,
  shootout: CrosshairSimpleIcon,
  football: FootballIcon,
  bowling: BowlingBallIcon,
  ramproll: JoystickIcon,
  pinball: CirclesThreeIcon,
  range: RadioButtonIcon,
  puttputt: FlagPennantIcon,
  breakaway: PersonSimpleRunIcon,
  nets: BaseballIcon,
  threept: BasketballIcon,
  dunk: BasketballIcon,
  craps: DiceFiveIcon,
  bout: BoxingGloveIcon,
  titlebout: CrownIcon,
  roulette: SpinnerBallIcon,
  chess: CastleTurretIcon,
  slots: CoinsIcon,
  longshot: CrosshairIcon,
  bullseye: TargetIcon,
};

// A build only ever ships knowing the challenge kinds that existed when
// it was compiled — a real server can (and, on a staggered rollout,
// will) start returning a newer kind before every installed client has
// updated to recognize it. `CHALLENGE_KIND_ICON[kind]` is `undefined`
// for anything outside that fixed map, and rendering `undefined` as a
// component throws ("Element type is invalid... got: undefined"),
// crashing the whole screen instead of just that one row. Callers
// indexing by real data (not a kind from this build's own
// CHALLENGE_TYPES list) should fall back to this rather than trust the
// lookup unconditionally.
export const DEFAULT_CHALLENGE_ICON: React.ComponentType<any> = FlagIcon;

// A kind's name in a word or two, for Today's icons (Your challenges, Up
// next; Steve, Dec 2026: "the Today page has too many words"): under an
// icon, where a challenge's own name ("Punt, Pass, Kick & Breakthrough")
// won't fit. A kind this build doesn't know falls back to the name's
// first word.
export const CHALLENGE_KIND_SHORT: Partial<Record<ChallengeKind, string>> = {
  hunt: 'Hunt',
  steps: 'Steps',
  streak: 'Streak',
  distance: 'Distance',
  tag: 'Tag',
  bingo: 'Bingo',
  tictacgo: 'Tic-Tac',
  seventyfive: '75 Day',
  checklist: 'Checklist',
  journey: 'Journey',
  houndopoly: 'Houndopoly',
  rally: 'Rally',
  soccer: 'Soccer',
  cricket: 'Cricket',
  baseball: 'Baseball',
  hoops: 'Hoops',
  horse: 'H-O-R-S-E',
  golf: 'Golf',
  doors: 'Doors',
  packs: 'Pack Wars',
  derby: 'Derby',
  shootout: 'Shootout',
  football: 'PPK',
  bowling: 'Lanes',
  ramproll: 'Ramp Roll',
  pinball: 'Pinball',
  range: 'Range',
  puttputt: 'Putt-Putt',
  breakaway: 'Breakaway',
  nets: 'Nets',
  threept: '3-Pt',
  dunk: 'Dunk',
  craps: 'Craps',
  bout: 'Bout',
  titlebout: 'Title Bout',
  roulette: 'Roulette',
  chess: 'Chess',
  slots: 'Slots',
  longshot: 'Long Shot',
  bullseye: 'Bullseye',
};

export function kindShort(kind: ChallengeKind | null | undefined, name: string): string {
  return (kind && CHALLENGE_KIND_SHORT[kind]) || name.split(/[\s,:&]+/)[0] || 'Game';
}

export function kindIcon(kind: ChallengeKind | null | undefined): React.ComponentType<any> {
  return (kind && CHALLENGE_KIND_ICON[kind]) || DEFAULT_CHALLENGE_ICON;
}
