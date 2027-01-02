import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha } from '../theme/tokens';
import { ACT_ORANGE } from '../games/JoinRows';
import type { NeedsRow } from '../home/NeedsYouCard';
import type { HoundLook } from '../fetchTrail/trailLooks';
import { cachedPairs, firstName, getPairs, isTurn, onPairs, pairLine, type PairState } from '../pairs/pairsApi';
import { cachedRaceState, getRaceState, onRaceState, type RaceState } from '../train/trainApi';
import { todayTraining } from '../train/trainView';
import { onAppSynced } from '../challenges/appSync';
import { cachedRivalries, myRivalries, onRivalries, rivalryHex, type RivalryRow } from '../rivalries/rivalriesApi';
import { rivalrySummary } from '../rivalries/RivalryToday';
import type { Yard3DProps } from './Yard3D';
import { yardTimeNow, type LabelKey, type YardFacts, type YardKey } from './yardWorld';
import { Yard2D, type YardSurface } from './Yard2D';
import type { YardHound } from '../kennel/YardArt';
import type { YardLook } from './todayView';
import { getYardLast, noteTodayYard, setYardLast, useYardLabels } from './todayView';
import { useKennelYard } from './kennelYard';
import { useHoundLife } from './useHoundLife';
import type { HoundOutfit } from './outfit';
import { EyeIcon, EyeSlashIcon } from 'phosphor-react-native';
import { cachedYardGlobals, getYardGlobals, markYardGlobalOpened, noteYardGlobal, onYardGlobals, pickYardGlobal, type YardGlobal } from './yardGlobals';
import { GlobalYardSheet } from './GlobalYardSheet';
import { getExtendedState } from '../challenges/extendedApi';
import { useSniffLeads } from '../dailySniff/sniffLead';
import { kindShort } from '../data/challengeIcons';
import type { ChallengeKind } from '../data/sampleData';
import { CHIPS, CHIP_H, QUIET, TAG_H, chipHeight, compact, layoutLabels, shortName, standingLabels, type Box } from './yardLabels';
import { liveClock, useLiveClock, type LiveSession } from '../home/liveSession';
import { LiveDot } from '../home/LiveDot';
import { boardPlace, type BoardToday } from '../rank/boardPlace';

// Today as your hound's yard (0441; the design canvas's Yard1-4). Your day is a
// glass bar over the sky; the Move board, Your games and Your hound are things
// in the yard (a scoreboard on the fence, a hoop on the house, the doghouse and
// the hound), with a friend's dog at the gate for a pair streak and running
// shoes on the patio on a training day. Each has a label (Steve: "Labels always
// on start"). A tap moves the camera to the thing and opens it (onOpen; the
// screen shows that section in a sheet, or its screen). Under the yard is one
// action, the most urgent thing (Steve: "I like the one action under the yard"):
// what needs you first (a friend request, a pair request: "Urgent items ... can
// take precedent"), then turns waiting and today's training run (both go away
// tonight, so they beat a habit), else the last thing tapped today ("The last
// thing clicked can stay default for the rest of the day"), else a pair
// streak's turn, a hungry hound, the Move board.
//
// Only on a 3D build: the world is loaded by a lazy require behind HAS_3D.

let Yard3DView: React.ComponentType<Yard3DProps> | null = null;
const READY_WAIT_MS = 4000;

export interface YardRing {
  label: string;
  frac: number;
  color: string;
  big: string;
  small: string;
  // A tap opens where it's done (Goals, Fasting, Move); a hold its shortcuts.
  onPress?: () => void;
  onHold?: () => void;
  // A streak inside the ring (fasting's, from 2 days), a moon over the
  // number: the bar stays one row so the trees show (Steve, Dec 2026). Not a
  // flame: the top bar's 🔥 is the Hound streak, and two flames read as one.
  streak?: number;
  // Something going (a recording, Just stretch): its clock in place of big,
  // ticking in the bar, and a pulsing dot on the ring.
  live?: LiveSession;
}

export interface TodayYardProps {
  look: HoundLook;
  // What Today's sync just brought in (0475), under the glass bar.
  stepsPill?: React.ReactNode;
  // The Kennel's hound for the 2D yard (null until read).
  kennelHound: YardHound | null;
  // The hound's look, name and outfit above are the person's own (the live
  // Kennel, or this phone's copy from last time). Until then the yard waits,
  // so a stand-in hound never shows first (Jan 2027).
  houndKnown?: boolean;
  // The yard drawn in 3D or 2D (0447), and the chip that switches it.
  view: YardLook;
  onView: (v: YardLook) => void;
  // What the hound wears in the Kennel (outfitOf), drawn on it in the yard.
  outfit: HoundOutfit | null;
  name: string;
  mood: string | null;
  hungry: boolean;
  // Today's steps and Move points: at night, a rise wakes the hound.
  steps: number;
  movePts: number;
  rings: YardRing[];
  goalsLine: string;
  // Today's Move board (0359's check-in), null when it's off or you're not on it.
  board: BoardToday | null;
  leagueName: string | null;
  leagueColor: string | null;
  turns: number;
  running: number;
  nextGame: string | null;
  needs: NeedsRow[];
  // A heart on the fence that fills with Breathless minutes (null: off), and
  // the water bowl that fills with today's water (null: no goal). Steve, Dec
  // 2026: "Breathless minutes should be a heart that gets filled on the yard.
  // Water, should be a water bowl that visually gets filled up and by clicking
  // it, adds water".
  heart: { minutes: number; goal: number } | null;
  water: { frac: number; text: string } | null;
  onWater: () => void;
  // A stick on the lawn opens Fetch Trail, a small pile of bones Bone Pile
  // (null: that game isn't open here); each glows while its day's Bones wait.
  stick: { glow: boolean; onOpen: () => void } | null;
  pile: { glow: boolean; onOpen: () => void } | null;
  // A toy box opens Pup Up (0449), where it's open to this person.
  toys?: { glow: boolean; onOpen: () => void } | null;
  // The year's gift by the doghouse (0453): opens 2026 in Hound.
  gift?: { glow: boolean; onOpen: () => void } | null;
  // The Daily Sniff (0455): today's paper on the front lawn until it's read,
  // with its chip and, as the action, "Read it" (Steve, Dec 2026: "a prompt on
  // the Yard ... once the turn is done, it goes away").
  // `bonus`: the paper's read and the Bonus 5 is open, so it's back for that.
  paper?: { onOpen: () => void; bonus?: boolean } | null;
  // Hound Legends' signpost by the back fence (0511), only for people who
  // play the game on this kind of phone: a tap opens the game.
  legends?: { onOpen: () => void } | null;
  // The Hound streak not kept yet, in the evening (0458, HS2): the action
  // after a request, before everything else.
  streakRisk?: { title: string; sub: string; label: string; onPress: () => void } | null;
  // A new hound with no name yet (0483, On7): "Name your hound" is the action
  // until it's named, after a request.
  onNameHound?: (() => void) | null;
  // Its first days, hungry until the first meal (0483, On8): the hound's
  // action says Feed and goes straight to the Kennel.
  onFirstMeal?: (() => void) | null;
  // Open a thing: the screen shows its section (day, games, hound, board) or
  // its screen (pair, train). null: it's closed, back to the yard.
  focused: YardKey | null;
  onOpen: (key: YardKey) => void;
  // The flag opens the rivalry's page.
  onRivalry: (rivalryId: string) => void;
  onPlayTurns: () => void;
  onRecord: () => void;
  onMoreNeeds: () => void;
  // A featured Global on the driveway (0448): one you're in opens straight
  // away; one you aren't opens a sheet with Join (true once joined).
  onOpenChallenge: (id: string) => void;
  onJoinGlobal: (id: string) => Promise<boolean>;
  // A goal each: Join opens the challenge to pick the goal first.
  joinOpensPage?: (id: string) => boolean;
  // A new account's quiet first day (freshStart.ts): no Global to join.
  quiet?: boolean;
}

type Action = { key: string; title: string; sub?: string | null; label: string; onPress: () => void };

export function TodayYard(p: TodayYardProps) {
  const { colors, mode } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const w = width - 32;
  // The yard fills the screen between the top bar and the tab bar, with the
  // one action under it still in view (Steve, Dec 2026: "we can make the yard
  // larger, looking at the white space below it"): never shorter than the
  // 1:1.12 card, never taller than 1:1.5. The camera keeps its view across,
  // so a taller yard shows more sky and lawn (yardWorld's fov).
  const h = Math.round(Math.max(w * 1.12, Math.min(w * 1.5, height - insets.top - insets.bottom - YARD_RESERVE)));
  // The yard it draws, 3D or 2D: taps, labels and the camera go through it.
  const world = useRef<YardSurface | null>(null);
  const [labels, setLabels] = useState<Partial<Record<LabelKey, { x: number; y: number }>>>({});
  // Each thing's front foot, for a label that goes under it.
  const [feet, setFeet] = useState<Partial<Record<LabelKey, { x: number; y: number }>>>({});
  // Where the things no label may cover are (the scoreboard, your hound...).
  const [keepOut, setKeepOut] = useState<Box[]>([]);
  // The glass bar's bottom: labels stay under it (Your games hid under it).
  const [hudBottom, setHudBottom] = useState(76);
  const [pairs, setPairs] = useState<PairState | null>(cachedPairs());
  const [race, setRace] = useState<RaceState | null>(cachedRaceState());
  const [rivalries, setRivalries] = useState<RivalryRow[] | null>(cachedRivalries());
  const [last, setLast] = useState<string | null>(null);
  const [time, setTime] = useState(yardTimeNow());
  const [labelsOn, setLabelsOn] = useYardLabels();
  const [globals, setGlobals] = useState<YardGlobal[] | null>(cachedYardGlobals());
  const [globalSheet, setGlobalSheet] = useState<YardGlobal | null>(null);
  // A thing tapped that has no standing label shows its label for a while once
  // the camera is back (standingLabels in yardLabels.ts).
  const [peek, setPeek] = useState<LabelKey | null>(null);
  const peekUntil = useRef(0);
  const peekRef = useRef<LabelKey | null>(null);
  peekRef.current = peek;

  useEffect(() => {
    const load = () => {
      getPairs().catch(() => {});
      getRaceState().catch(() => {});
      myRivalries().catch(() => {});
      getYardGlobals().catch(() => {});
    };
    load();
    getYardLast().then(setLast);
    noteTodayYard('open');
    const off1 = onPairs(setPairs);
    const off2 = onRaceState(setRace);
    const off3 = onAppSynced(load);
    const off4 = onRivalries(setRivalries);
    const off5 = onYardGlobals(setGlobals);
    const tick = setInterval(() => setTime(yardTimeNow()), 60_000);
    return () => {
      off1();
      off2();
      off3();
      off4();
      off5();
      clearInterval(tick);
    };
  }, []);

  // The friend's dog comes to the gate for a pair streak, or one asked for.
  // With more than one, the longest streak (then the best ever) is the one
  // shown (Steve, Dec 2026: "make sure the code adjusts for highest streak").
  const pair =
    (pairs?.pairs ?? []).filter((x) => x.status === 'active').sort((a, b) => b.streak - a.streak || b.best - a.best)[0] ??
    (pairs?.pairs ?? [])[0] ??
    null;
  // A rivalry you're in (or captain): on now first.
  const rivals = (rivalries ?? []).filter((r) => r.my_side || r.captain);
  const rivalry = rivals.find((r) => r.phase === 'on') ?? rivals[0] ?? null;
  const mySide = rivalry ? rivalry.sides.find((s) => s.id === rivalry.my_side) ?? null : null;
  const teamColor = rivalry ? rivalryHex((mySide ?? rivalry.sides[0])?.color) : null;
  const pairTurn = (pairs?.pairs ?? []).find(isTurn) ?? null;
  const t = todayTraining(race);
  const run = t?.today && !t.today.done && t.today.kind !== 'strength' && t.plan.status === 'active' ? t.today : null;
  // The shoes sit on the driveway every day of a plan (Steve, Dec 2026: "I
  // like the training mockup of running shoes on the driveway"), done or rest.
  const plan = t && (t.plan.status === 'active' || t.plan.status === 'paused') ? t : null;
  const trainLine = !plan
    ? ''
    : plan.plan.status === 'paused'
      ? 'Plan paused'
      : plan.today
        ? `${plan.today.done ? '✓ ' : ''}${plan.today.title}`
        : plan.next
          ? `Rest · next ${plan.next.title}`
          : 'Rest day';

  // The On Today Global the prop shows, from Admin's two slots only (Steve,
  // Dec 31 2026: "Not an algorithm"): one they were put in and haven't opened
  // first ("the prop HAS to show people already in it"), then the first they
  // could join, then theirs. No invitation on a new account's quiet day.
  const pick = pickYardGlobal(globals ?? [], !!p.quiet);
  const featured = pick?.g ?? null;
  // In both slots, the prop is theirs with their progress (Steve, Dec 31 2026:
  // "yes" to "My 2027 · 41%"): a goal each's share of their own goal.
  const [progress, setProgress] = useState<{ id: string; pct: number } | null>(null);
  const yoursId = pick?.mode === 'yours' ? pick.g.id : null;
  useEffect(() => {
    if (!yoursId) return;
    let live = true;
    getExtendedState(yoursId)
      .then((st) => {
        if (live && st && st.myGoal && st.myGoal > 0) setProgress({ id: yoursId, pct: Math.min(100, Math.floor((st.myTotal / st.myGoal) * 100)) });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [yoursId]);
  const yoursPct = progress && progress.id === yoursId ? progress.pct : null;
  const featuredNew = !!featured && (!featured.joined || !featured.opened);
  const featuredName = featured ? kindShort(featured.kind as ChallengeKind, featured.name) : '';
  useEffect(() => {
    if (featured) noteYardGlobal(featured.id, 'seen');
    // Once per Global an open is plenty: the server counts people a day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [featured?.id]);

  const kennelYard = useKennelYard();
  // Draw once the hound and its house are known. On a first ever open that's
  // the live reads; if they never come (no connection), the stand-ins after
  // READY_WAIT_MS rather than an empty yard.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), READY_WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  const ready = waited || ((p.houndKnown ?? true) && kennelYard.known);
  const life = useHoundLife({
    time,
    steps: p.steps,
    stepsFrac: p.rings.find((r) => r.label === 'STEPS')?.frac ?? 0,
    movePts: p.movePts,
    water: p.water ? p.water.frac : null,
    hungry: p.hungry,
    turns: p.turns > 0,
    garden: !!kennelYard.garden?.some(Boolean),
  });
  const facts: YardFacts = useMemo(
    () => ({
      name: p.name,
      look: p.look,
      outfit: p.outfit,
      house: kennelYard.house,
      garden: kennelYard.garden,
      board: boardPlace(p.board, { short: true }),
      pennant: p.leagueColor,
      turns: p.turns,
      pair: !!pair,
      train: !!plan,
      heart: p.heart ? p.heart.minutes / Math.max(1, p.heart.goal) : null,
      water: p.water ? p.water.frac : null,
      team: teamColor,
      time,
      life,
      stick: p.stick ? { glow: p.stick.glow } : null,
      pile: p.pile ? { glow: p.pile.glow } : null,
      toys: p.toys ? { glow: p.toys.glow } : null,
      gift: p.gift ? { glow: p.gift.glow } : null,
      paper: p.paper ? { glow: true } : null,
      legends: p.legends ? { glow: true } : null,
      global: featured ? { prop: featured.prop, name: featured.name, glow: featuredNew } : null,
    }),
    [featured?.id, featured?.prop, featured?.name, featuredNew, !!p.stick, p.stick?.glow, !!p.pile, p.pile?.glow, !!p.toys, p.toys?.glow, !!p.gift, p.gift?.glow, !!p.paper, !!p.legends, life, p.name, p.look, p.outfit, kennelYard.house, kennelYard.garden, p.board?.place, p.board?.people, p.board?.total, p.board?.rows, p.leagueColor, p.turns, pair, plan, time, p.heart?.minutes, p.heart?.goal, p.water?.frac, teamColor],
  );

  // The labels follow the camera while it rests; hidden while it moves.
  useEffect(() => {
    const id = setInterval(() => {
      const wd = world.current;
      if (!wd) return;
      if (wd.moving() || wd.pouring() || p.focused) {
        setLabels((l) => (Object.keys(l).length ? {} : l));
        // The tapped thing's label waits for the camera to come back.
        if (peekRef.current) peekUntil.current = Date.now() + PEEK_MS;
        return;
      }
      if (peekRef.current && Date.now() > peekUntil.current) setPeek(null);
      const next: typeof labels = {};
      const nextFeet: typeof feet = {};
      for (const k of ['board', 'games', 'hound', 'pair', 'global', 'train', 'heart', 'water', 'team', 'paper'] as const) {
        const at = wd.screenOf(k);
        if (at) next[k] = at;
        const ft = wd.footOf?.(k);
        if (ft) nextFeet[k] = ft;
      }
      setLabels((l) => (JSON.stringify(l) === JSON.stringify(next) ? l : next));
      setFeet((l) => (JSON.stringify(l) === JSON.stringify(nextFeet) ? l : nextFeet));
      const ko = wd.keepOut().map((b) => ({ left: Math.round(b.left), top: Math.round(b.top), w: Math.round(b.w), h: Math.round(b.h) }));
      setKeepOut((o) => (JSON.stringify(o) === JSON.stringify(ko) ? o : ko));
    }, 250);
    return () => clearInterval(id);
  }, [p.focused]);

  useEffect(() => {
    world.current?.focus(p.focused);
  }, [p.focused]);

  // three loads only once the 3D yard is shown.
  if (!Yard3DView && p.view !== '2d') Yard3DView = require('./Yard3D').Yard3D as React.ComponentType<Yard3DProps>;
  const View3D = Yard3DView ?? (() => null);

  const open = (key: YardKey) => {
    noteTodayYard(`tap_${key}`);
    if (key !== 'day' && key !== 'stick' && key !== 'pile' && key !== 'toys' && key !== 'gift' && key !== 'paper' && key !== 'legends') {
      setPeek(key);
      peekUntil.current = Date.now() + PEEK_MS;
    }
    // The bowl adds a cup, it doesn't open anything (and isn't the day's
    // last tap).
    if (key === 'water') {
      world.current?.pour();
      return p.onWater();
    }
    // The stick and the bone pile go straight to their game.
    if (key === 'stick') return p.stick?.onOpen();
    if (key === 'pile') return p.pile?.onOpen();
    if (key === 'toys') return p.toys?.onOpen();
    if (key === 'gift') return p.gift?.onOpen();
    if (key === 'paper') return p.paper?.onOpen();
    if (key === 'legends') return p.legends?.onOpen();
    // The featured Global: yours opens at once, else its sheet with Join.
    if (key === 'global') {
      if (!featured) return;
      noteYardGlobal(featured.id, 'tap');
      if (featured.joined) return p.onOpenChallenge(featured.id);
      return setGlobalSheet(featured);
    }
    setYardLast(key);
    setLast(key);
    if (key === 'team') {
      if (rivalry) p.onRivalry(rivalry.id);
      return;
    }
    p.onOpen(key);
  };
  const tap = (e: GestureResponderEvent) => {
    // On the web a press is a DOM click with no locationX: read offsetX (the
    // tap inside this full-yard Pressable) instead, as H-O-R-S-E does. Without
    // it every tap picked with NaN and hit the friend's dog (Steve, Dec 2026).
    const ne = e.nativeEvent as GestureResponderEvent['nativeEvent'] & { offsetX?: number; offsetY?: number };
    const x = Number.isFinite(ne.locationX) ? ne.locationX : ne.offsetX ?? NaN;
    const y = Number.isFinite(ne.locationY) ? ne.locationY : ne.offsetY ?? NaN;
    const k = world.current?.pick(x, y);
    if (k) open(k);
  };

  // The scoreboard shows the place, so its label names the board (and league);
  // the turn count is in the games label's line, in red, not a badge that clips.
  const text: Record<LabelKey, { kicker: string; line: string; hot?: boolean }> = {
    board: { kicker: 'MOVE BOARD', line: p.leagueName ? `${p.leagueName} league` : 'Today' },
    games: { kicker: 'YOUR GAMES', line: p.turns ? `${p.turns} ${p.turns === 1 ? 'turn' : 'turns'} waiting` : `${p.running} running`, hot: p.turns > 0 },
    hound: { kicker: 'YOUR HOUND', line: life.out ? `${p.name} · out with you` : life.muddy ? `${p.name} · muddy` : p.mood ? `${p.name} · ${p.mood}` : p.name },
    pair: {
      kicker: 'PAIR STREAK',
      line: !pair ? '' : pair.status === 'invited' ? (pair.askedByMe ? `Asked ${firstName(pair.friend.name)}` : `${firstName(pair.friend.name)} asked you`) : `${firstName(pair.friend.name)} · 🔥 ${pair.streak}`,
      hot: !!pair && pair.status === 'invited' && !pair.askedByMe,
    },
    team: { kicker: 'RIVALRY', line: rivalry ? rivalryShort(rivalry) : '' },
    train: { kicker: 'TRAINING', line: trainLine },
    heart: { kicker: 'BREATHLESS', line: p.heart ? `${p.heart.minutes}/${p.heart.goal} min` : '' },
    water: { kicker: 'WATER', line: p.water ? `${p.water.text} +` : '' },
    paper: { kicker: 'DAILY TRIVIA', line: p.paper ? (p.paper.bonus ? 'Bonus 5 open' : 'Daily trivia') : '' },
    // "You're in!" until it's opened (Steve adds power users straight in).
    global: {
      kicker: !pick ? '' : pick.mode === 'new' ? "YOU'RE IN!" : pick.mode === 'yours' ? 'YOURS' : pick.tries.length > 1 ? `TRY THIS · 1 OF ${pick.tries.length}` : 'TRY THIS',
      line: !featured
        ? ''
        : featured.joined && !featured.opened
          ? `${featuredName} · tap to see`
          : yoursPct != null
            ? `${featuredName} · ${yoursPct}%`
            : featured.name.length > 22
              ? featuredName
              : featured.name,
      hot: !!featured && featured.joined && !featured.opened,
    },
  };
  const kickerColor: Record<LabelKey, string> = {
    // Blue, like everything about moving with others (Steve, Dec 2026).
    board: '#3b6fd8',
    games: '#7a5cc7',
    hound: '#a87822',
    pair: '#2c8a5c',
    train: ACT_ORANGE,
    heart: '#e5484d',
    water: '#3d9be0',
    team: teamColor ?? '#d64545',
    global: '#7a5cc7',
    paper: '#c98a3a',
  };

  // The one action.
  const paperLeads = useSniffLeads(!!p.paper && !p.paper.bonus);
  const paperAction: Action | null = p.paper
    ? p.paper.bonus
      ? { key: 'paper', title: 'Your Bonus 5 is open', sub: 'The Daily Sniff · 5 more questions', label: 'Read it', onPress: () => open('paper') }
      : { key: 'paper', title: 'Today’s trivia is here', sub: 'The Daily Sniff · 10 questions', label: 'Read it', onPress: () => open('paper') }
    : null;
  const action: Action | null = (() => {
    const n = p.needs[0];
    if (n) {
      return {
        key: 'needs',
        title: n.title,
        sub: p.needs.length > 1 ? `+${p.needs.length - 1} more waiting` : n.sub,
        label: n.label,
        onPress: n.onPress,
      };
    }
    if (p.onNameHound) return { key: 'name', title: 'Name your hound', sub: `${p.name} is waiting for a name`, label: 'Name it', onPress: p.onNameHound };
    if (p.streakRisk) return { key: 'streak', ...p.streakRisk };
    // Today's paper, until it's read, leads for the day's first two loads of
    // Today (a friend's or a pair request above still wins); after that it
    // waits behind whatever is pressing (`useSniffLeads`).
    if (paperAction && paperLeads) return paperAction;
    const cand = (k: string, forced: boolean): Action | null => {
      if (k === 'games') {
        if (p.turns > 0)
          return { key: k, title: p.turns === 1 ? '1 turn waiting' : `${p.turns} turns waiting`, sub: p.nextGame, label: 'Play your turns', onPress: p.onPlayTurns };
        return forced ? { key: k, title: `${p.running} games running`, label: 'Open', onPress: () => open('games') } : null;
      }
      if (k === 'train' && run) return { key: k, title: `Today: ${run.title}`, sub: 'Your training run', label: 'Start', onPress: p.onRecord };
      if (k === 'train' && forced && plan) return { key: k, title: trainLine, sub: plan.plan.race_name ?? 'Your race plan', label: 'Your plan', onPress: () => open('train') };
      if (k === 'pair' && (pairTurn || (forced && pair))) {
        const x = pairTurn ?? pair!;
        if (x.status === 'invited') return { key: k, title: pairLine(x), sub: 'Pair streaks', label: 'Open', onPress: () => open('pair') };
        return { key: k, title: pairLine(x), sub: `Pair streak with ${firstName(x.friend.name)} · 🔥 ${x.streak}`, label: 'Record a walk', onPress: p.onRecord };
      }
      if (k === 'hound' && (p.hungry || !!p.onFirstMeal || forced))
        return p.onFirstMeal
          ? { key: k, title: `${p.name} is hungry`, sub: 'Their first meal is on Hound', label: `Feed ${p.name}`, onPress: p.onFirstMeal }
          : { key: k, title: p.hungry ? `${p.name} is hungry` : `Visit ${p.name}`, sub: 'Feed, play and dress up in the Kennel', label: 'The Kennel', onPress: () => open('hound') };
      const bp = k === 'board' ? boardPlace(p.board) : null;
      if (k === 'board' && bp)
        return { key: k, title: `${bp.placeOf} on the Move board`, sub: [bp.line, p.leagueName ? `${p.leagueName} league` : null].filter(Boolean).join(' · ') || null, label: 'See it', onPress: () => open('board') };
      if (k === 'day' && forced) return { key: k, title: p.goalsLine, label: 'Your day', onPress: () => open('day') };
      return null;
    };
    // Something that goes away tonight comes before the last thing tapped.
    for (const k of ['games', 'train']) {
      const a = cand(k, false);
      if (a) return a;
    }
    if (last) {
      const a = cand(last, true);
      if (a) return a;
    }
    for (const k of ['pair', 'hound']) {
      const a = cand(k, false);
      if (a) return a;
    }
    if (paperAction) return paperAction;
    const a = cand('board', false);
    if (a) return a;
    return null;
  })();

  // Where each label goes (yardLabels.ts): the tags over their things, then
  // the chips, each in its own spot or the nearest clear one.
  const shown = standingLabels({ run: !!run, paper: !!p.paper, water: p.water ? p.water.frac : null, heart: p.heart ? p.heart.minutes / Math.max(1, p.heart.goal) : null, peek });
  const standing = Object.fromEntries((Object.keys(labels) as LabelKey[]).filter((k) => shown.has(k)).map((k) => [k, labels[k]!])) as typeof labels;
  const layout = layoutLabels({
    at: standing,
    lines: Object.fromEntries(Object.entries(text).map(([k, v]) => [k, v.line])) as Record<LabelKey, string>,
    kickers: Object.fromEntries(Object.entries(text).map(([k, v]) => [k, v.kicker])),
    foot: feet,
    // The labels' switch in the corner is off limits too.
    keepOut: [
      ...keepOut,
      { left: w - LABEL_BTN - 18, top: h - LABEL_BTN - 18, w: LABEL_BTN + 18, h: LABEL_BTN + 18 },
      // The 2D · 3D chip under the glass bar.
      { left: w - LOOK_W - 16, top: hudBottom, w: LOOK_W + 16, h: LOOK_H + 14 },
    ],
    w,
    h,
    top: hudBottom,
  });

  const glass = mode === 'dark' || time === 'night' ? 'rgba(18,20,30,0.6)' : 'rgba(255,255,255,0.78)';
  const ink = mode === 'dark' || time === 'night' ? '#ffffff' : '#1c1e2b';
  const sub = mode === 'dark' || time === 'night' ? '#d6d8e4' : '#5c6072';

  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.box, { width: w, height: h }]}>
        {!ready ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: time === 'night' ? '#1a1f35' : time === 'evening' ? '#f3c9a6' : '#cfe6f7' }]} />
        ) : p.view === '2d' ? (
          <Yard2D
            w={w}
            h={h}
            facts={facts}
            yard={kennelYard.yard}
            hound={p.kennelHound}
            guestName={pair ? firstName(pair.friend.name) : null}
            onWorld={(x) => (world.current = x)}
          />
        ) : (
          <View3D w={w} h={h} facts={facts} onWorld={(x) => (world.current = x)} />
        )}
        <Pressable style={StyleSheet.absoluteFill} onPress={tap} accessibilityRole="button" accessibilityLabel="Your hound's yard. Tap something in it to open it" />
        {(labelsOn ? (Object.keys(standing) as LabelKey[]) : []).map((k) => {
          const at = standing[k]!;
          const tx = text[k];
          const box = layout[k];
          if (!tx.line || !box) return null;
          // The heart, the bowl, the shoes and the flag get a one-line chip;
          // the heart's is small and quiet.
          if (CHIPS.has(k)) {
            const { left, top, w: cw } = box;
            return (
              <Pressable
                key={k}
                onPress={() => open(k)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={
                  k === 'water' ? `Water: ${p.water?.text}. Add a glass` : k === 'team' ? `Rivalry: ${rivalry ? rivalrySummary(rivalry) : ''}. Open` : k === 'train' ? `Training: ${tx.line}. Open your plan` : k === 'paper' ? (p.paper?.bonus ? 'Daily trivia, The Daily Sniff: your Bonus 5 is open. Read it' : 'Daily trivia, The Daily Sniff: today’s 10 questions. Read it') : `Breathless minutes: ${tx.line}. Open`
                }
                style={[styles.chip, { left, top, width: cw, height: chipHeight(k), backgroundColor: glass }, QUIET.has(k) && { opacity: 0.8 }]}
              >
                <Text style={[styles.chipText, { color: ink }, QUIET.has(k) && styles.chipQuiet]} numberOfLines={1}>
                  <Text style={{ color: kickerColor[k] }}>{k === 'heart' ? '♥ ' : k === 'team' ? '⚑ ' : k === 'train' ? '👟 ' : k === 'paper' ? '📰 ' : '💧 '}</Text>
                  {tx.line}
                </Text>
              </Pressable>
            );
          }
          return (
            <Pressable
              key={k}
              onPress={() => open(k)}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`${tx.kicker}: ${tx.line}. Open`}
              style={[styles.tag, { left: box.left, top: box.top, width: box.w, backgroundColor: glass }]}
            >
              <Text style={[styles.kicker, { color: kickerColor[k] }]} numberOfLines={1}>
                {tx.kicker}
              </Text>
              <Text style={[styles.line, { color: tx.hot ? '#e5484d' : ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {tx.line}
              </Text>
              {/* A pointer to the thing it names: down to it, up from under
                  it, or sideways beside it. */}
              {box.side ? (
                <View style={[box.side === 'right' ? styles.pointerRight : styles.pointerLeft, box.side === 'right' ? { borderLeftColor: glass } : { borderRightColor: glass }]} />
              ) : (
                <View
                  style={[
                    box.below ? styles.pointerUp : styles.pointer,
                    box.below ? { borderBottomColor: glass } : { borderTopColor: glass },
                    { left: Math.max(8, Math.min(box.w - 20, (box.below ? feet[k]?.x ?? at.x : at.x) - box.left - 6)) },
                  ]}
                />
              )}
            </Pressable>
          );
        })}
        {/* Labels on or off, in the corner (Steve, Dec 2026: "maybe give an
            option to hide them"); a tap on a thing still opens it. */}
        <Pressable
          onPress={() => setLabelsOn(!labelsOn)}
          hitSlop={8}
          style={[styles.labelBtn, { backgroundColor: glass }]}
          accessibilityRole="button"
          accessibilityLabel={labelsOn ? 'Hide the labels' : 'Show the labels'}
        >
          {labelsOn ? <EyeIcon size={17} color={ink} weight="bold" /> : <EyeSlashIcon size={17} color={ink} weight="bold" />}
        </Pressable>
        {/* 2D or 3D (0447; Steve's daughter: "I like the 2D a lot"), under the
            glass bar on the right; Customize Today has the same choice. */}
        <View style={[styles.lookChip, { top: hudBottom + 8, backgroundColor: glass }]}>
          {(['2d', '3d'] as const).map((v) => (
            <Pressable
              key={v}
              onPress={() => v !== p.view && p.onView(v)}
              hitSlop={6}
              style={[styles.lookOpt, p.view === v && styles.lookOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: p.view === v }}
              accessibilityLabel={v === '2d' ? 'Show the yard in 2D' : 'Show the yard in 3D'}
            >
              <Text style={[styles.lookText, { color: p.view === v ? '#ffffff' : sub }]}>{v === '2d' ? '2D' : '3D'}</Text>
            </Pressable>
          ))}
        </View>
        {p.stepsPill ? (
          <View pointerEvents="box-none" style={{ position: 'absolute', left: 10, right: LOOK_W + 26, top: hudBottom + 8 }}>
            {p.stepsPill}
          </View>
        ) : null}
        {/* Your day, over the sky. */}
        <Pressable
          onPress={() => open('day')}
          onLayout={(e) => setHudBottom(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}
          style={[styles.hud, { backgroundColor: glass }]}
          accessibilityRole="button"
          accessibilityLabel={`Your day: ${p.goalsLine}. ${p.rings.map((r) => `${r.big} ${r.small}`).join(', ')}. Open`}
        >
          {p.rings.map((r, i) => (
            <Pressable
              key={i}
              style={styles.hudItem}
              onPress={() => {
                noteTodayYard('tap_day');
                (r.onPress ?? (() => open('day')))();
              }}
              onLongPress={r.onHold}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={`${r.label}: ${r.big} ${r.small}${r.streak ? `, a ${r.streak}-day streak` : ''}. Open`}
              accessibilityHint={r.onHold ? 'Hold for shortcuts' : undefined}
            >
              <View style={styles.hudRow}>
                <View>
                  <Ring frac={r.frac} color={r.color} track={withAlpha(ink, 0.15)} streak={r.streak} ink={ink} />
                  {r.live && (
                    <View style={{ position: 'absolute', right: -2, top: -2 }}>
                      <LiveDot paused={r.live.paused} size={11} />
                    </View>
                  )}
                </View>
                <View style={{ flexShrink: 1 }}>
                  <Text style={[styles.hudLabel, { color: r.color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {r.label}
                  </Text>
                  {r.live ? (
                    <LiveBig s={r.live} style={[styles.hudBig, { color: ink }]} />
                  ) : (
                    <Text style={[styles.hudBig, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                      {r.big}
                    </Text>
                  )}
                  <Text style={[styles.hudSmall, { color: sub }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {r.small}
                  </Text>
                </View>
              </View>
            </Pressable>
          ))}
        </Pressable>
      </View>
      {globalSheet ? (
        <GlobalYardSheet
          g={globalSheet}
          slot={{ n: (pick?.tries ?? []).findIndex((x) => x.id === globalSheet.id) + 1, of: pick?.tries.length ?? 0 }}
          next={(pick?.tries ?? []).find((x) => x.id !== globalSheet.id) ?? null}
          onNext={(n) => {
            noteYardGlobal(n.id, 'seen');
            setGlobalSheet(n);
          }}
          onClose={() => setGlobalSheet(null)}
          onSee={() => {
            const id = globalSheet.id;
            setGlobalSheet(null);
            p.onOpenChallenge(id);
          }}
          onJoin={async () => {
            const id = globalSheet.id;
            if (p.joinOpensPage?.(id)) {
              setGlobalSheet(null);
              p.onOpenChallenge(id);
              return true;
            }
            const ok = await p.onJoinGlobal(id);
            if (ok) {
              noteYardGlobal(id, 'join');
              markYardGlobalOpened(id);
              setGlobalSheet(null);
              getYardGlobals().catch(() => {});
              p.onOpenChallenge(id);
            }
            return ok;
          }}
        />
      ) : null}
      {action ? (
        <View style={[styles.action, { backgroundColor: colors.surface }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actTitle, { color: colors.text }]} numberOfLines={2}>
              {action.title}
            </Text>
            {action.sub ? (
              <Pressable onPress={action.key === 'needs' && p.needs.length > 1 ? p.onMoreNeeds : undefined} disabled={!(action.key === 'needs' && p.needs.length > 1)}>
                <Text style={[styles.actSub, { color: withAlpha(colors.text, 0.6) }]} numberOfLines={1}>
                  {action.sub}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => {
              noteTodayYard(`action_${action.key}`);
              action.onPress();
            }}
            style={styles.actBtn}
            accessibilityRole="button"
            accessibilityLabel={`${action.label}: ${action.title}`}
          >
            <Text style={styles.actBtnText}>{action.label}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

// The live clock in the glass bar, ticking on its own.
function LiveBig({ s, style }: { s: LiveSession; style: React.ComponentProps<typeof Text>['style'] }) {
  const sec = useLiveClock(s);
  return (
    <Text style={style} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
      {liveClock(sec)}
    </Text>
  );
}

function Ring({ frac, color, track, streak, ink }: { frac: number; color: string; track: string; streak?: number; ink: string }) {
  const s = 32;
  const sw = 4.5;
  const r = (s - sw) / 2;
  const L = 2 * Math.PI * r;
  return (
    <Svg width={s} height={s}>
      <Circle cx={s / 2} cy={s / 2} r={r} stroke={track} strokeWidth={sw} fill="none" />
      <Circle
        cx={s / 2}
        cy={s / 2}
        r={r}
        stroke={color}
        strokeWidth={sw}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={`${Math.max(0.001, Math.min(1, frac)) * L} ${L}`}
        transform={`rotate(-90 ${s / 2} ${s / 2})`}
      />
      {streak ? (
        <>
          <SvgText x={s / 2} y={14} fontSize={8} textAnchor="middle">
            🌙
          </SvgText>
          <SvgText x={s / 2} y={23.5} fontSize={streak >= 100 ? 7.5 : 9} fontWeight="700" fill={ink} textAnchor="middle">
            {streak}
          </SvgText>
        </>
      ) : frac >= 1 ? (
        // Done: a tick, as Classic's Your day rings have (Steve, Dec 2026:
        // "What happened to the check box in the rings").
        <Path
          d={`M${s * 0.32} ${s * 0.52} L${s * 0.45} ${s * 0.65} L${s * 0.69} ${s * 0.38}`}
          stroke={color}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : null}
    </Svg>
  );
}

// What Today needs besides the yard: the top bar (about 49), the tab bar
// (about 64), the margins and the action card under the yard.
const LABEL_BTN = 30;
// How long a tapped thing's label stays once the camera is back.
const PEEK_MS = 5000;
const LOOK_W = 82;
const LOOK_H = 28;
const YARD_RESERVE = 49 + 64 + 16 + 12 + 72 + 12;

const styles = StyleSheet.create({
  lookChip: { position: 'absolute', right: 10, width: LOOK_W, height: LOOK_H, borderRadius: LOOK_H / 2, padding: 3, flexDirection: 'row' },
  lookOpt: { flex: 1, borderRadius: (LOOK_H - 6) / 2, alignItems: 'center', justifyContent: 'center' },
  lookOn: { backgroundColor: '#8371d1' },
  lookText: { fontSize: 12, fontFamily: font.headingSemibold },
  labelBtn: { position: 'absolute', right: 10, bottom: 10, width: LABEL_BTN, height: LABEL_BTN, borderRadius: LABEL_BTN / 2, alignItems: 'center', justifyContent: 'center' },
  box: { borderRadius: 22, overflow: 'hidden', alignSelf: 'center' },
  hud: { position: 'absolute', left: 10, right: 10, top: 10, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  // Each ring gets an equal third, so a long line under one (Move's "with
  // workouts") can't squeeze the others into "Goal…" (Steve's screenshot,
  // Dec 2026); the words shrink a little to fit their third.
  hudItem: { flex: 1, flexBasis: 0, minWidth: 0 },
  hudRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hudBig: { fontSize: 13.5, fontFamily: font.headingSemibold },
  hudSmall: { fontSize: 11, fontFamily: font.body },
  tag: { position: 'absolute', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, height: TAG_H, justifyContent: 'center' },
  pointerRight: { position: 'absolute', right: -6, top: TAG_H / 2 - 6, width: 0, height: 0, borderTopWidth: 6, borderBottomWidth: 6, borderLeftWidth: 6, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  pointerLeft: { position: 'absolute', left: -6, top: TAG_H / 2 - 6, width: 0, height: 0, borderTopWidth: 6, borderBottomWidth: 6, borderRightWidth: 6, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  pointerUp: { position: 'absolute', top: -6, width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderBottomWidth: 6, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  pointer: { position: 'absolute', bottom: -6, width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 6, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  chip: { position: 'absolute', borderRadius: 12, height: CHIP_H, paddingHorizontal: 8, justifyContent: 'center' },
  chipText: { fontSize: 12, fontFamily: font.headingSemibold },
  chipQuiet: { fontSize: 10.5 },
  hudLabel: { fontSize: 9, letterSpacing: 0.7, fontFamily: font.headingSemibold },
  kicker: { fontSize: 9.5, letterSpacing: 0.8, fontFamily: font.headingSemibold },
  line: { fontSize: 12.5, fontFamily: font.headingSemibold },
  action: { marginHorizontal: 0, borderRadius: 18, padding: 12, paddingLeft: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  actTitle: { fontSize: 14.5, fontFamily: font.headingSemibold },
  actSub: { fontSize: 12.5, fontFamily: font.body },
  actBtn: { backgroundColor: ACT_ORANGE, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  actBtnText: { color: '#fff', fontSize: 13.5, fontFamily: font.headingSemibold },
});

// The flag's chip, short: "UGA +420", "Level", "UGA won", "Starts soon".
function rivalryShort(r: RivalryRow): string {
  if (r.phase === 'upcoming') return 'Starts soon';
  const [a, b] = [...r.sides].sort((x, y) => y.total - x.total);
  if (!a || a.total === 0) return `Day ${r.day} of ${r.days}`;
  const gap = a.total - (b?.total ?? 0);
  if (r.phase === 'over') return gap === 0 ? 'A tie' : `${shortName(a.name)} won`;
  return gap === 0 ? 'Level' : `${shortName(a.name)} +${compact(gap)}`;
}
