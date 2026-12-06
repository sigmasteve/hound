import type React from 'react';
import {
  FootballIcon,
  BowlingBallIcon,
  JoystickIcon,
  FlagPennantIcon,
  PersonSimpleRunIcon,
  TargetIcon,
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
  puttputt: FlagPennantIcon,
  breakaway: PersonSimpleRunIcon,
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
