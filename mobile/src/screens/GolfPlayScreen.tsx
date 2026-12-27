import { HomeButton } from '../components/HomeButton';
import { useStepsWord } from '../challenges/stepsWord';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ActivityIndicator, Alert, Animated, Easing, Image, Linking, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { GolfHole, type GolfFlight } from '../components/GolfHole';
import { GolfHoleMap } from '../components/GolfHoleMap';
import { GolferPicker } from '../components/GolferPicker';
import { useGolfer } from '../three/golferPref';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { buzz, playSound } from '../celebrate/feedback';
import {
  GOLF_CLUBS,
  GOLF_LIE_NAME,
  GOLF_POWER_STEPS,
  GOLF_PULL_MAX,
  GOLF_STEPS_PER_YARD,
  caddieClub,
  distanceText,
  golfClub,
  ordinal,
  scoreWord,
  WEATHER_ICON,
  WEATHER_NAME,
  WEATHER_WHAT,
  playsLike,
  windCarry,
  windFrom,
  type GolfClubId,
} from '../challenges/golf';
import { getGolfGame, takeGolfShot, type GolfGame, type GolfShotResult, type GolfSpot } from '../challenges/golfApi';
import { PUTT_MIN_YD, dropBand, feetText, golfFringe, puttDrops, puttPath, puttRange, puttRest } from '../challenges/golfPutt';
import {
  getChallengeSponsor,
  recordSponsorClick,
  recordSponsorViews,
  sponsorColor,
  type ChallengeSponsor,
} from '../challenges/globalChallenges';
import { BoardLink } from '../components/BoardLink';
import { HAS_3D } from '../health/nativeBuild';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { GOLF_EXTREME_HOW_TO, GOLF_HOW_TO } from '../golf3d/howTo';
import type { Golf3DProps } from '../golf3d/Golf3D';

// Golf, played a shot at a time (0200_golf.sql), the way the prototype
// Steve played works: your steps since your last shot are yards, your
// workouts are power, and every shot spends what it used. Pull down on
// the course for distance (sideways to aim) and the caddie picks the club;
// tap a club to choose your own for one shot. Swing, then tap Hit as the
// marker crosses the middle. The server plays the shot and keeps the banks;
// the dotted line here is only a guide.
//
// On the green (0214) it's a putt: the pull only sets the line, and the
// pace meter sets the length (Putt, then Stop in the green band). The cup
// is a real cup with a ring where the ball must stop to drop, and the
// roll shows the green's break; the ring turns gold when it will drop.

type Phase = 'aim' | 'meter' | 'waiting' | 'flying' | 'holed';

// In 3D (Steve, Dec 2026: "Let's do ... Golf in 3D"; on a 1.3.0 build,
// HAS_3D, by default, with a 3D switch kept on the phone): the hole is
// golf3d/golfWorld.ts behind Golf3D's lazy require, with GolfHole's props,
// and the camera follows the ball (Steve: "I want the camera to follow the
// ball"). The swing is the same (pull, then Hit). Putting is Putt-Putt's
// (Steve: "for putting in Golf, we can follow the putt-putt mechanics"):
// drag back from anywhere like a slingshot, the direction the line and the
// length the strength, and let go to putt; the server rolls it as before
// (golf_shot with the putter, the yards and the aim). 2D keeps the pace
// meter.
const VIEW_KEY = 'hound.golf.3d';
// The pull-down and putting hints show until this phone has done each once
// (Steve, Dec 2026: "this message pops up on EVERY hole ... Once you finish
// the first hole, you know how to do it"), like Hound Range's.
const PULLED_KEY = 'hound.golf.pulled';
const PUTTED_KEY = 'hound.golf.putted';
// A full slingshot pull, in points: the putt's whole range (puttRange).
const SLING_PX = 170;
// Let go within this many points of where the finger went down: no putt
// (the circle drawn there; Putt-Putt's, Dec 2026).
export const SLING_CANCEL_PX = 44;

let Hole3D: React.ComponentType<Golf3DProps> | null = null;
function hole3D(): React.ComponentType<Golf3DProps> | null {
  if (!HAS_3D) return null;
  try {
    // Only now: three and React Three Fiber load with it.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Hole3D) Hole3D = require('../golf3d/Golf3D').Golf3D as React.ComponentType<Golf3DProps>;
  } catch {
    return null;
  }
  return Hole3D;
}

// The slingshot: the ball goes opposite the drag. Its line in degrees off
// the cup (+ right, as the pull's aim), and its strength 0-1.
export function slingPutt(dx: number, dy: number): { aim: number; strength: number } | null {
  const len = Math.hypot(dx, dy);
  if (len < SLING_CANCEL_PX || dy <= 0) return null;
  const aim = (Math.atan2(-dx, dy) * 180) / Math.PI;
  return { aim: Math.max(-35, Math.min(35, aim)), strength: Math.min(1, len / SLING_PX) };
}

const PULL_PX = 150; // a full pull, in points
const PACE_MS = 1100; // the pace marker, one way
const PUTT_AIM_PX = 5; // sideways points per degree of aim on the green

// Just off the green (0253): the putter's picked, a chip's a tap away.
function fringeWords(toPinYd: number): string {
  return `Just off the green, ${Math.round(toPinYd * 3)} ft to the cup: putt it (pull sideways to set the line), or tap Auto to chip.`;
}

// Extreme Golf's colour (0401).
const EXTREME = '#ff6a3d';

function windArrow(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  if (d < 45 || d >= 315) return '↑';
  if (d < 135) return '→';
  if (d < 225) return '↓';
  return '←';
}

export function GolfPlayScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { sw } = useStepsWord();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [game, setGame] = useState<GolfGame | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ball, setBall] = useState<GolfSpot>({ d: 0, lat: 0 });
  const [lie, setLie] = useState('tee');
  const [strokes, setStrokes] = useState(0);
  const [banks, setBanks] = useState({ yards: 0, power: 0 });
  const [club, setClub] = useState<GolfClubId>('driver');
  const [manual, setManual] = useState(false);
  const [pick, setPick] = useState(0);
  const [pull, setPull] = useState<{ dx: number; dy: number } | null>(null);
  const [phase, setPhase] = useState<Phase>('aim');
  const [flight, setFlight] = useState<GolfFlight | null>(null);
  const [msg, setMsg] = useState('');
  const [banner, setBanner] = useState<{ text: string; good: boolean } | null>(null);
  const [trail, setTrail] = useState<{ from: GolfSpot; to: GolfSpot }[]>([]);
  // Where the holing shot was played from: the camera stays there.
  const [holedFrom, setHoledFrom] = useState<GolfSpot | null>(null);
  const pending = useRef<GolfShotResult | null>(null);
  // A finger is on the course: hold the page still until it lifts.
  const [dragging, setDragging] = useState(false);
  // Where the finger went down on the course, for the putt's cancel circle.
  const courseRef = useRef<View>(null);
  const [downAt, setDownAt] = useState<{ x: number; y: number } | null>(null);
  // null until read: no hint flashes before we know.
  const [knows, setKnows] = useState<{ pull: boolean; putt: boolean } | null>(null);
  const knowsRef = useRef(knows);
  knowsRef.current = knows;
  useEffect(() => {
    AsyncStorage.multiGet([PULLED_KEY, PUTTED_KEY])
      .then((r) => setKnows({ pull: r[0][1] === '1', putt: r[1][1] === '1' }))
      .catch(() => setKnows({ pull: false, putt: false }));
  }, []);
  // The course takes whatever height the controls leave.
  const [courseH, setCourseH] = useState(0);
  // The last hole is in: nothing left to play.
  const [roundOver, setRoundOver] = useState(false);
  // The Hound Open's sponsor (0203), if it has one.
  const [sponsor, setSponsor] = useState<ChallengeSponsor | null>(null);
  // The pace meter (putts): where its marker is, 0 to 1, for the live roll.
  const paceAnim = useRef(new Animated.Value(0)).current;
  const paceAt = useRef(0);
  const [pace, setPace] = useState(0);
  // 3D (a 1.3.0 build, unless switched off) and your hound's look in it.
  const [in3D, setIn3D] = useState(HAS_3D);
  // 3D's hole from above, small in the corner or big (tap to switch).
  const [mapBig, setMapBig] = useState(false);
  // Extreme Golf (0401): the wind gusts a new way before every swing; when
  // it changes, a banner says so for a few seconds.
  const [gust, setGust] = useState<string | null>(null);
  const lastWind = useRef<{ hole: number; mph: number; deg: number } | null>(null);
  const gustTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (gustTimer.current) clearTimeout(gustTimer.current); }, []);
  const [golfer] = useGolfer();
  const [kennel, setKennel] = useState<Kennel | null>(null);
  useEffect(() => {
    if (!HAS_3D) return;
    AsyncStorage.getItem(VIEW_KEY)
      .then((v) => v === '0' && setIn3D(false))
      .catch(() => {});
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, []);
  const look3D = useMemo(() => houndLookOf(kennel), [kennel]);
  const Three = in3D ? hole3D() : null;
  const can3D = !!hole3D();
  const golfGuide = game?.extreme ? GOLF_EXTREME_HOW_TO : GOLF_HOW_TO;
  const howTo = useHowToPlay(golfGuide);

  const me = game?.players.find((p) => p.userId === game.me) ?? null;
  const holeNo = me?.hole ?? 1;
  const hole = game?.course.holes[(holeNo - 1) % Math.max(1, game.course.holes.length)] ?? null;
  const onGreen = lie === 'green';
  // Just off the green (0253): the putter or any club. Picking the putter
  // here switches to putting (the line, the pace meter), like the green.
  const onFringe = !!hole && golfFringe(hole, ball, lie);
  const putting = onGreen || (onFringe && club === 'putter');
  // The course's own hole number (18 holes play the nine twice).
  const courseNo = ((holeNo - 1) % 9) + 1;
  const sponsorHole = !!sponsor && sponsor.hole != null && sponsor.hole === courseNo;
  const toPin = hole ? Math.hypot(hole.pin.d - ball.d, hole.pin.lat - ball.lat) : 0;
  // Extreme Golf (0401): this hole's weather today, and what the pin plays
  // like in its wind (head or tail; the server's golf_flight).
  const weather = game?.extreme ? (game.extreme.days.find((d) => d.no === courseNo)?.weather ?? 'wind') : null;
  const plays = game?.extreme ? playsLike(toPin, game.wind) : toPin;

  const load = useCallback(async () => {
    try {
      const g = await getGolfGame(challengeId);
      if (!g) return;
      setGame(g);
      const mine = g.players.find((p) => p.userId === g.me);
      if (g.extreme && mine) {
        const was = lastWind.current;
        if (was && was.hole === mine.hole && (Math.abs(was.mph - g.wind.mph) >= 3 || Math.abs(((g.wind.deg - was.deg + 540) % 360) - 180) >= 12)) {
          setGust(`Gust! Now ${Math.round(g.wind.mph)} mph ${windFrom(g.wind.deg)}`);
          if (gustTimer.current) clearTimeout(gustTimer.current);
          gustTimer.current = setTimeout(() => setGust(null), 4000);
        }
        lastWind.current = { hole: mine.hole, mph: g.wind.mph, deg: g.wind.deg };
      }
      const h = mine ? g.course.holes[(mine.hole - 1) % Math.max(1, g.course.holes.length)] : null;
      if (mine && h) {
        setBall(mine.ball);
        setLie(mine.lie);
        setStrokes(mine.strokesOnHole);
        const left = Math.hypot(h.pin.d - mine.ball.d, h.pin.lat - mine.ball.lat);
        const fringe = golfFringe(h, mine.ball, mine.lie);
        setClub(mine.lie === 'green' || fringe ? 'putter' : caddieClub(left).id);
        setManual(false);
        if (mine.strokesOnHole === 0) setTrail([]);
      }
      setBanks({ yards: g.banks.yards, power: g.banks.power });
      setError(null);
      if (!msg) {
        setMsg(
          mine && h && golfFringe(h, mine.ball, mine.lie)
            ? fringeWords(Math.hypot(h.pin.d - mine.ball.d, h.pin.lat - mine.ball.lat))
            : mine?.lie === 'green' && h
            ? `On the green, ${Math.round(Math.hypot(h.pin.d - mine.ball.d, h.pin.lat - mine.ball.lat) * 3)} ft to the cup: pull sideways to set the line (it breaks ${h.green.break > 0 ? 'right' : 'left'}), then Putt.`
            : `Your ${g.banks.steps.toLocaleString()} ${sw} since your last shot are ${g.banks.yards.toLocaleString()} yards.${knowsRef.current?.pull ? '' : ' Pull down on the course: further is longer. The caddie picks the club.'}`,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the course.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challengeId]);

  useEffect(() => {
    load();
  }, [load]);

  // An Open's sponsor, read once the game says it's Global.
  const isGlobal = !!game?.isGlobal;
  useEffect(() => {
    if (!isGlobal) return;
    getChallengeSponsor(challengeId).then(setSponsor).catch(() => {});
  }, [isGlobal, challengeId]);

  // Counted for the sponsor's report: the boards on the course, their hole,
  // and (once the round's done) the finish message.
  const roundDone = roundOver || !!me?.done || game?.status === 'final';
  const showFinish = isGlobal && roundDone && !!sponsor?.finishMessage;
  useEffect(() => {
    if (!sponsor) return;
    const seen: ('course' | 'hole' | 'finish')[] = [];
    if (sponsor.boards) seen.push('course');
    if (sponsorHole) seen.push('hole');
    if (showFinish) seen.push('finish');
    recordSponsorViews(challengeId, seen);
  }, [sponsor, sponsorHole, showFinish, challengeId]);

  // What the pull asks for: yards (the caddie's club, or yours), aim, where it lands.
  const plan = useMemo(() => {
    if (!pull || !hole || putting) return null;
    const frac = Math.max(0.03, Math.min(1, pull.dy / PULL_PX));
    let c = golfClub(club);
    let yd: number;
    if (c.id === 'putter' || manual) yd = Math.round(frac * c.max);
    else {
      yd = Math.round(frac * GOLF_PULL_MAX);
      c = caddieClub(yd);
    }
    const capped = yd > banks.yards;
    if (capped) yd = banks.yards;
    const aim = Math.max(-35, Math.min(35, -pull.dx / 2.5));
    const base = Math.atan2(hole.pin.lat - ball.lat, hole.pin.d - ball.d);
    const th = base + (aim * Math.PI) / 180;
    const carry = yd * (1 + (c.id === 'putter' ? 0 : pick) / 100);
    return { club: c.id, yd, capped, aim, th, carry, to: { d: ball.d + carry * Math.cos(th), lat: ball.lat + carry * Math.sin(th) } };
  }, [pull, hole, club, manual, banks.yards, ball, pick, putting]);

  // A putt: the line from the pull, the meter's range, the lengths that
  // drop on that line, and (while the meter runs) the roll at its pace.
  // In 3D the putt is a slingshot (the drag's direction and length).
  const slinging = !!Three && putting;
  const sling = slinging && pull && phase === 'aim' ? slingPutt(pull.dx, pull.dy) : null;
  const puttAim = slinging ? (sling?.aim ?? 0) : putting && pull ? Math.max(-35, Math.min(35, -pull.dx / PUTT_AIM_PX)) : 0;
  const putt = useMemo(() => {
    if (!hole || !putting) return null;
    const range = puttRange(Math.hypot(hole.pin.d - ball.d, hole.pin.lat - ball.lat));
    const band = dropBand(hole, ball, puttAim, range);
    const yards = phase === 'meter' ? Math.max(PUTT_MIN_YD, pace * range) : null;
    return {
      range,
      band,
      line: puttPath(hole, ball, puttAim, range),
      roll: yards != null ? puttPath(hole, ball, puttAim, yards) : null,
      rest: yards != null ? puttRest(hole, ball, puttAim, yards) : null,
      drops: yards != null && puttDrops(hole, ball, puttAim, yards),
      yards,
    };
  }, [hole, putting, ball, puttAim, phase, pace]);
  useEffect(() => {
    let last = 0;
    const id = paceAnim.addListener(({ value }) => {
      paceAt.current = value;
      // The roll on the green follows the marker, a dozen or so times a second.
      const now = Date.now();
      if (now - last > 70) {
        last = now;
        setPace(value);
      }
    });
    return () => paceAnim.removeListener(id);
  }, [paceAnim]);

  // The pull: down for distance, sideways to aim.
  const canPlay = !!game && !!me && game.handsOn && game.status === 'live' && !me.done && (strokes > 0 || game.today.canStart);
  const live = useRef<{ phase: Phase; canPlay: boolean; putting: boolean; onLetGo: (() => void) | null }>({ phase, canPlay: false, putting: false, onLetGo: null });
  live.current = { phase, canPlay: canPlay && !howTo.open, putting: slinging, onLetGo: null };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => live.current.phase === 'aim' && live.current.canPlay,
        onMoveShouldSetPanResponder: () => live.current.phase === 'aim' && live.current.canPlay,
        onPanResponderGrant: (ev) => {
          setDragging(true);
          const { pageX, pageY } = ev.nativeEvent;
          courseRef.current?.measureInWindow((x, y) => setDownAt({ x: pageX - x, y: pageY - y }));
          // Learned: the hint for this kind of shot doesn't come back.
          const k = knowsRef.current;
          const putt = live.current.putting;
          if (k && (putt ? !k.putt : !k.pull)) {
            setKnows({ ...k, [putt ? 'putt' : 'pull']: true });
            AsyncStorage.setItem(putt ? PUTTED_KEY : PULLED_KEY, '1').catch(() => {});
          }
          setPull({ dx: 0, dy: 0 });
        },
        onPanResponderMove: (_e, g) => setPull({ dx: g.dx, dy: g.dy }),
        onPanResponderRelease: () => {
          setDragging(false);
          // Letting go of the slingshot putts it (Putt-Putt's).
          live.current.onLetGo?.();
        },
        onPanResponderTerminate: () => setDragging(false),
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );

  // The meter: a marker sweeping across, there and back.
  const meter = useRef(new Animated.Value(0)).current;
  const meterAt = useRef(0);
  const loop = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => {
    const id = meter.addListener(({ value }) => {
      meterAt.current = value;
    });
    return () => meter.removeListener(id);
  }, [meter]);

  // A putt: the yards and the line, to the server, then the roll.
  const doPutt = async (yards: number, aim: number) => {
    buzz('light');
    setPhase('waiting');
    try {
      const r = await takeGolfShot(challengeId, { club: 'putter', yards, aim: Math.round(aim * 10) / 10, power: 0, timing: 0 });
      pending.current = r;
      setFlight({ from: r.from, to: r.to, putt: true, carry: r.carry, holed: r.holed, key: Date.now() });
      setPhase('flying');
    } catch (e) {
      setPhase('aim');
      setPull(null);
      Alert.alert('Golf', e instanceof Error ? e.message : 'Try again.');
    }
  };
  // Letting go of the slingshot putts it, as in Putt-Putt (Steve, Dec 2026:
  // "pull back on the screen and the power bar is visible like putt-putt").
  // Sliding back to where the finger went down calls it off, so a slip
  // still isn't a stroke.
  if (slinging && phase === 'aim' && canPlay && banks.yards > 0 && putt) {
    const range = putt.range;
    live.current.onLetGo = () => {
      const sl = pull ? slingPutt(pull.dx, pull.dy) : null;
      setPull(null);
      if (!sl) return;
      void doPutt(Math.max(PUTT_MIN_YD, Math.round(sl.strength * range * 100) / 100), sl.aim);
    };
  }

  const swing = async () => {
    if (phase === 'holed') {
      setBanner(null);
      setHoledFrom(null);
      setPhase('aim');
      setTrail([]);
      setPull(null);
      await load();
      return;
    }
    if (putting && putt && game) {
      if (phase === 'aim') {
        setPhase('meter');
        setMsg('Tap Stop as the marker crosses the green band: that pace drops it.');
        paceAnim.setValue(0);
        paceAt.current = 0;
        setPace(0);
        loop.current = Animated.loop(
          Animated.sequence([
            Animated.timing(paceAnim, { toValue: 1, duration: PACE_MS, easing: Easing.linear, useNativeDriver: false }),
            Animated.timing(paceAnim, { toValue: 0, duration: PACE_MS, easing: Easing.linear, useNativeDriver: false }),
          ]),
        );
        loop.current.start();
        return;
      }
      if (phase === 'meter') {
        loop.current?.stop();
        let at = paceAt.current;
        paceAnim.stopAnimation((x) => {
          at = x;
        });
        await doPutt(Math.max(0.34, Math.round(at * putt.range * 100) / 100), puttAim);
      }
      return;
    }
    if (phase === 'aim') {
      if (!plan || plan.yd <= 0) return;
      setPhase('meter');
      setMsg('Tap Hit as the marker crosses the middle. Early hooks it left, late slices it right.');
      meter.setValue(0.05);
      loop.current = Animated.loop(
        Animated.sequence([
          Animated.timing(meter, { toValue: 1, duration: 560, easing: Easing.linear, useNativeDriver: false }),
          Animated.timing(meter, { toValue: 0, duration: 560, easing: Easing.linear, useNativeDriver: false }),
        ]),
      );
      loop.current.start();
      return;
    }
    if (phase === 'meter' && plan && game) {
      loop.current?.stop();
      let at = meterAt.current;
      meter.stopAnimation((x) => {
        at = x;
      });
      const timing = at - 0.5;
      buzz('light');
      setPhase('waiting');
      try {
        const r = await takeGolfShot(challengeId, {
          club: plan.club,
          yards: plan.yd,
          aim: plan.aim,
          power: plan.club === 'putter' ? 0 : pick,
          timing,
        });
        pending.current = r;
        // Fly to where it came down; after water or out of bounds, the next
        // shot is from r.ball (the drop, or where it was).
        setFlight({ from: r.from, to: r.to, putt: plan.club === 'putter', carry: r.carry, lie: r.lie, holed: r.holed, key: Date.now() });
        setPhase('flying');
      } catch (e) {
        setPhase('aim');
        setPull(null);
        Alert.alert('Golf', e instanceof Error ? e.message : 'Try again.');
      }
    }
  };

  const landed = () => {
    const r = pending.current;
    setFlight(null);
    if (!r || !hole) {
      setPhase('aim');
      return;
    }
    setTrail((t) => t.concat([{ from: r.from, to: r.to }]));
    setBall(r.ball);
    setLie(r.holed ? 'holed' : r.lie === 'water' || r.lie === 'out' ? 'drop' : r.lie);
    setStrokes(r.strokesOnHole);
    setBanks(r.banks);
    setPull(null);
    setPick(0);
    if (r.holed || r.pickedUp) {
      setHoledFrom(r.from);
      const score = r.holeScore ?? r.strokesOnHole;
      const diff = score - hole.par;
      buzz(diff <= 0 ? 'success' : 'light');
      // Putt-Putt's sounds: a hole in one, picked up, or in the cup.
      playSound(r.pickedUp ? 'womp' : score === 1 ? 'party' : 'pop');
      setBanner({ text: `${r.pickedUp ? 'Picked up' : scoreWord(score, hole.par)} · ${score} ${score === 1 ? 'stroke' : 'strokes'}`, good: diff <= 0 });
      // The server's message already names a sponsor's Bones (0202).
      setMsg(
        r.message ||
          `In the hole in ${score}. ${r.banks.yards.toLocaleString()} yards left in the bank${r.nextHole ? ` for the ${ordinal(r.nextHole)}.` : '.'}`,
      );
      if (r.nextHole == null || r.finished) setRoundOver(true);
      setPhase('holed');
      return;
    }
    const left = Math.hypot(hole.pin.d - r.ball.d, hole.pin.lat - r.ball.lat);
    const green = r.lie === 'green';
    const fringe = golfFringe(hole, r.ball, r.lie);
    setClub(green || fringe ? 'putter' : caddieClub(left).id);
    setManual(false);
    const said = r.message || `${Math.round(r.carry)} yd, ${GOLF_LIE_NAME[r.lie] ?? r.lie}.`;
    setMsg(
      green
        ? `${said} ${Math.round(left * 3)} ft to the cup: pull sideways to set the line, then Putt.`
        : fringe
          ? `${said} ${fringeWords(left)}`
          : `${said} Caddie: ${caddieClub(left).name.toLowerCase()} for ${Math.round(left)} yd.`,
    );
    setPhase('aim');
  };

  if (!game || !hole || !me) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <TopBar onBack={onBack} styles={styles} colors={colors} />
        <View style={styles.center}>{error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color={colors.accent} />}</View>
      </SafeAreaView>
    );
  }

  // A Move points game's rows (0341, mult 0) are workout Move points.
  const powerFrom = game.banks.powerFrom
    .map((p) => (p.mult === 0 ? `${p.name} ${p.minutes.toLocaleString()}` : `${p.name.replace(/Traditional |Functional /, '')} ${p.minutes} min${p.mult > 1 ? ` ×${p.mult}` : ''}`))
    .join(' + ');
  const yardsFull = Math.max(1, game.banks.yards);
  const powerFull = Math.max(1, game.banks.power);
  const shownClub = plan ? plan.club : club;
  const limitHit = strokes === 0 && !game.today.canStart;
  const finished = roundOver || me.done || game.status === 'final';
  const swingReady =
    phase === 'meter' ||
    phase === 'holed' ||
    (phase === 'aim' && finished) ||
    (phase === 'aim' && putting && !slinging && canPlay && banks.yards > 0) ||
    (phase === 'aim' && !!plan && plan.yd > 0 && canPlay);
  const swingLabel =
    phase === 'meter'
      ? putting
        ? 'Stop!'
        : 'Hit!'
      : phase === 'waiting' || phase === 'flying'
        ? '…'
        : finished
          ? 'Back to the card'
          : phase === 'holed'
            ? 'Next hole'
            : limitHit
            ? `That's ${game.holesPerDay} holes today. More tomorrow.`
            : !game.handsOn
              ? 'Your walks play this game for you'
              : banks.yards <= 0
                ? 'No yards banked yet: go for a walk'
                : putting
                  ? slinging
                    ? 'Drag back on the course and let go to putt'
                    : 'Putt'
                  : plan
                    ? 'Swing'
                    : 'Pull down on the course to aim';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body} scrollEnabled={!dragging}>
        <View style={styles.head}>
          <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
            <ArrowLeftIcon size={20} color={colors.accentActive} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <BoardLink challengeId={challengeId}>
              <Text style={styles.kicker} numberOfLines={1}>
                {game.extreme ? <Text style={{ color: EXTREME }}>⚡ EXTREME · </Text> : null}
                {game.course.name.toUpperCase()} · HOLE {holeNo} · {hole.name.toUpperCase()}
                {hole.slope ? ` · ${hole.slope.toUpperCase()}` : ''}
              </Text>
            </BoardLink>
            <Text style={styles.title} numberOfLines={1}>
              Par {hole.par} · {hole.length} yd
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.small}>Stroke</Text>
            <Text style={styles.title}>{phase === 'holed' ? strokes : strokes + 1}</Text>
          </View>
          {can3D && (
            <Pressable
              onPress={() => {
                if (phase === 'waiting' || phase === 'flying' || phase === 'meter') return;
                const next = !in3D;
                setIn3D(next);
                setPull(null);
                AsyncStorage.setItem(VIEW_KEY, next ? '1' : '0').catch(() => {});
              }}
              style={[styles.toggle, in3D && styles.toggleOn]}
              accessibilityRole="switch"
              accessibilityState={{ checked: in3D }}
              accessibilityLabel="3D"
            >
              <Text style={[styles.toggleText, in3D && { color: '#fff' }]}>3D</Text>
            </Pressable>
          )}
          <HomeButton />
        </View>

        <View style={styles.banks}>
          <View style={styles.bank}>
            <View style={styles.bankTop}>
              <Text style={[styles.bankLabel, { color: '#a6e3b8' }]}>YARDS</Text>
              <Text style={styles.bankValue}>{banks.yards.toLocaleString()}</Text>
            </View>
            <View style={styles.bar}>
              <View style={[styles.barFill, { backgroundColor: colors.green, width: `${Math.round(Math.min(1, banks.yards / yardsFull) * 100)}%` }]} />
            </View>
            <Text style={styles.bankNote} numberOfLines={1}>
              {(banks.yards * GOLF_STEPS_PER_YARD).toLocaleString()} {sw} banked
            </Text>
          </View>
          <View style={styles.bank}>
            <View style={styles.bankTop}>
              <Text style={[styles.bankLabel, { color: '#ffd8b0' }]}>POWER</Text>
              <Text style={styles.bankValue}>{banks.power}</Text>
            </View>
            <View style={styles.bar}>
              <View style={[styles.barFill, { backgroundColor: '#f08a24', width: `${Math.round(Math.min(1, banks.power / powerFull) * 100)}%` }]} />
            </View>
            <Text style={styles.bankNote} numberOfLines={1}>
              {powerFrom || (sw === 'steps' ? 'From workouts: strength ×2' : 'From workout Move points: strength 1 a 50')}
            </Text>
          </View>
        </View>

        <View
          ref={courseRef}
          style={styles.course}
          onLayout={(e) => {
            const h = Math.floor(e.nativeEvent.layout.height);
            if (Math.abs(h - courseH) > 1) setCourseH(h);
          }}
          {...responder.panHandlers}
        >
          {courseH > 0 && Three && (
            <Three
              height={courseH}
              hole={hole}
              course={game.course.id}
              ball={ball}
              plan={plan && phase !== 'waiting' ? { to: plan.to, putt: plan.club === 'putter' } : null}
              flight={flight}
              onLanded={landed}
              trail={trail}
              cameraAt={phase === 'holed' ? holedFrom : null}
              holed={phase === 'holed'}
              aiming={dragging && phase === 'aim'}
              look={look3D}
              golfer={golfer}
              wind={game.wind}
              weather={weather}
              // The slingshot's line, its first stretch only: the length is yours to judge.
              puttLine={sling && putt ? putt.line.slice(0, 9) : null}
              sponsor={
                sponsor && (sponsor.boards || sponsorHole)
                  ? { name: sponsor.name, color: sponsorColor(sponsor), boards: !!sponsor.boards, holeSign: sponsorHole, holeLabel: `HOLE ${holeNo} PAR ${hole.par}` }
                  : null
              }
            />
          )}
          {courseH > 0 && !Three && (
          <GolfHole
            height={courseH}
            hole={hole}
            course={game.course.id}
            ball={ball}
            plan={plan && phase !== 'waiting' ? { to: plan.to, putt: plan.club === 'putter' } : null}
            flight={flight}
            onLanded={landed}
            trail={trail}
            cameraAt={phase === 'holed' ? holedFrom : null}
            putt={putt && (phase === 'aim' || phase === 'meter') ? { line: putt.line, roll: putt.roll, rest: putt.rest, drops: putt.drops } : null}
            weather={weather}
            wind={weather ? game.wind : null}
            holed={phase === 'holed'}
            sponsor={
              sponsor && (sponsor.boards || sponsorHole)
                ? {
                    name: sponsor.name,
                    color: sponsorColor(sponsor),
                    boards: !!sponsor.boards,
                    holeSign: sponsorHole,
                    holeLabel: `HOLE ${holeNo} · PAR ${hole.par}`,
                  }
                : null
            }
          />
          )}
          {/* One row: they used to overlap when the lie chip got long.
              Wind doesn't move a putt (only the break does), so on the
              green its chip steps aside. */}
          <View style={styles.chips} pointerEvents="none">
            <Text style={styles.chip}>
              {phase === 'holed'
                ? 'In the hole'
                : `${distanceText(toPin)} to the ${toPin < 30 ? 'cup' : 'pin'}${weather && !putting && Math.abs(plays - toPin) >= 3 ? ` · plays ${Math.round(plays)}` : ''}`}
            </Text>
            {!putting && phase !== 'holed' && (
              <Text style={[styles.chip, weather ? { color: '#ffb08f' } : null]}>
                {weather ? `${WEATHER_ICON[weather]} ` : 'Wind '}
                {Math.round(game.wind.mph)} mph {windArrow(game.wind.deg)}
              </Text>
            )}
            {phase !== 'holed' && (
              <Text style={[styles.chip, styles.lieChip]}>
                {onFringe ? 'Fringe' : GOLF_LIE_NAME[lie] ?? (lie === 'drop' ? 'Drop' : lie)}
                {putting && Math.abs(hole.green.break) >= 0.02 ? ` · breaks ${hole.green.break > 0 ? 'right' : 'left'}` : ''}
              </Text>
            )}
          </View>
          {slinging && phase === 'aim' && !pull && canPlay && !howTo.open && knows?.putt === false && (
            <View style={styles.hint} pointerEvents="none">
              <Text style={styles.hintText}>Drag back from anywhere, like a slingshot: the way you pull is the line, how far is the power. Let go to putt.</Text>
            </View>
          )}
          {/* In 3D the camera is behind the ball, so the hole's shape and
              length show on a map in the corner (Steve, Dec 2026). */}
          {Three && !howTo.open && (
            <View style={{ position: 'absolute', left: 10, bottom: 10 }}>
              <GolfHoleMap
                hole={hole}
                ball={flight && phase !== 'aim' ? flight.from : ball}
                plan={plan && phase !== 'waiting' ? { to: plan.to, putt: plan.club === 'putter' } : null}
                big={mapBig}
                onToggle={() => setMapBig((b) => !b)}
                fog={weather === 'fog'}
              />
            </View>
          )}
          {/* Who swings and How to play stay while a shot is lined up (Steve,
              Dec 2026: "I cannot select the man or woman": they went at the
              first pull); only a finger on the view hides them. */}
          {Three && phase === 'aim' && !dragging && !howTo.open && <GolferPicker game="golf" style={{ position: 'absolute', right: 10, bottom: 58 }} />}
          {Three && phase === 'aim' && !dragging && !howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', right: 10, bottom: 10 }} />}
          {Three && phase === 'aim' && howTo.open && <HowToPlayCard guide={golfGuide} onClose={howTo.close} />}
          {phase === 'aim' && !pull && strokes === 0 && canPlay && !putting && knows?.pull === false && (
            <View style={styles.hint} pointerEvents="none">
              <Text style={styles.hintText}>Put your finger on the course and pull down toward you. Pull left or right to aim.</Text>
            </View>
          )}
          {/* Extreme Golf: the gust before this swing, and today's weather. */}
          {gust && phase === 'aim' && (
            <View style={styles.gust} pointerEvents="none">
              <Text style={styles.gustTitle}>{gust}</Text>
              <Text style={styles.gustSub}>It shifted since your last shot. Aim into it.</Text>
            </View>
          )}
          {weather && !gust && phase === 'aim' && strokes === 0 && !pull && (
            <View style={[styles.gust, { borderColor: withAlpha(EXTREME, 0.5) }]} pointerEvents="none">
              <Text style={styles.gustTitle}>
                {WEATHER_ICON[weather]} {WEATHER_NAME[weather]}: {WEATHER_WHAT[weather]}
              </Text>
              <Text style={styles.gustSub}>
                {Math.round(game.wind.mph)} mph {windFrom(game.wind.deg)}
                {Math.abs(plays - toPin) >= 3 ? ` · the pin plays ${Math.round(plays)}` : ''}
              </Text>
            </View>
          )}
          {plan && (phase === 'aim' || phase === 'meter') && (
            <View style={styles.pullInfo} pointerEvents="none">
              <Text style={styles.pullText}>
                <Text style={{ fontFamily: font.headingSemibold, color: '#fff' }}>{plan.club === 'putter' ? distanceText(plan.carry) : `${Math.round(plan.carry)} yd`}</Text> · {golfClub(plan.club).name}
                {manual ? ' (yours)' : ''} · {Math.abs(plan.aim) < 2 ? 'at the pin' : `${Math.round(Math.abs(plan.aim))}° ${plan.aim > 0 ? 'right' : 'left'}`}
                {plan.capped ? ' · all your yards' : ''}
              </Text>
              <Text style={[styles.pullText, { color: '#a6e3b8' }]}>
                {(plan.yd * GOLF_STEPS_PER_YARD).toLocaleString()} {sw}{pick && plan.club !== 'putter' ? ` + ${pick} power` : ''}
              </Text>
              {weather && plan.club !== 'putter' && Math.abs(windCarry(plan.carry, game.wind) - plan.carry) >= 3 && (
                <Text style={[styles.pullText, { color: '#ffb08f' }]}>
                  In this wind it goes about {Math.round(windCarry(plan.carry, game.wind))} yd
                </Text>
              )}
            </View>
          )}
          {slinging && dragging && phase === 'aim' && downAt && pull && (
            <View
              pointerEvents="none"
              style={[styles.cancel, { left: downAt.x - SLING_CANCEL_PX, top: downAt.y - SLING_CANCEL_PX }, !sling && Math.hypot(pull.dx, pull.dy) >= 14 && styles.cancelOn]}
            >
              <XIcon size={22} color="#fff" weight="bold" />
            </View>
          )}
          {slinging && sling && putt && (
            // Putt-Putt's power bar, on the course while you pull: green,
            // then yellow, then red; the gold tick is the cup.
            <View style={[styles.pullInfo, { flexDirection: 'column', gap: 6 }]} pointerEvents="none">
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={[styles.pullText, { flex: 1 }]}>
                  Line: <Text style={{ fontFamily: font.headingSemibold, color: '#fff' }}>{Math.abs(sling.aim) < 0.5 ? 'at the cup' : `${Math.abs(sling.aim).toFixed(1)}° ${sling.aim > 0 ? 'right' : 'left'}`}</Text>
                </Text>
                <Text style={[styles.pullText, { fontFamily: font.headingSemibold, color: '#fff' }]}>Let go to putt · back to the circle to cancel</Text>
              </View>
              <View style={styles.powerWrap}>
                <View
                  style={[
                    styles.powerFill,
                    { width: `${Math.round(sling.strength * 100)}%`, backgroundColor: sling.strength > 0.85 ? '#e5484d' : sling.strength > 0.55 ? '#ffd24a' : '#8fe36b' },
                  ]}
                />
                <View style={[styles.powerCup, { left: `${Math.min(1, toPin / putt.range) * 100}%` }]} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={styles.puttPowerText}>Power {Math.round(sling.strength * 100)}%</Text>
                <Text style={[styles.puttPowerText, { color: '#ffd36b' }]}>cup · {feetText(toPin)}</Text>
              </View>
            </View>
          )}
          {putt && !slinging && (phase === 'aim' || phase === 'meter') && (
            <View style={styles.pullInfo} pointerEvents="none">
              <Text style={[styles.pullText, { flex: 1 }]}>
                Line: <Text style={{ fontFamily: font.headingSemibold, color: '#fff' }}>{Math.abs(puttAim) < 0.5 ? 'at the cup' : `${Math.abs(puttAim).toFixed(1)}° ${puttAim > 0 ? 'right' : 'left'}`}</Text> · Putter
              </Text>
              <Text style={[styles.pullText, { fontFamily: font.headingSemibold, color: putt.drops ? '#ffd36b' : '#fff' }]}>
                {phase === 'meter' && putt.yards != null ? (putt.drops ? `${feetText(putt.yards)} · drops` : feetText(putt.yards)) : putt.band ? 'Set the pace' : 'This line misses'}
              </Text>
            </View>
          )}
          {sponsorHole && sponsor && !plan && !putting && phase === 'aim' && (
            <View style={styles.pullInfo} pointerEvents="none">
              <View style={[styles.logoDot, { backgroundColor: sponsorColor(sponsor) }]}>
                <Text style={styles.logoDotText}>{sponsor.name.slice(0, 1).toUpperCase()}</Text>
              </View>
              <Text style={[styles.pullText, { flex: 1 }]}>
                <Text style={{ fontFamily: font.headingSemibold, color: '#fff' }}>The {sponsor.name} {ordinal(holeNo)}.</Text>
                {sponsor.holeBones ? ` Birdie it and ${sponsor.name} adds ${sponsor.holeBones} Bones.` : ''}
              </Text>
            </View>
          )}
          {banner && (
            <View style={[styles.banner, { backgroundColor: banner.good ? '#ffd8b0' : '#e9e9ed' }]} pointerEvents="none">
              <Text style={styles.bannerText}>{banner.text}</Text>
            </View>
          )}
        </View>

        {/* The bag: the caddie (Auto), or a club of your own for one shot. */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.bag}>
          <Pressable
            onPress={() => {
              setManual(false);
              setPull(null);
              // Off the putter, back to the caddie's club (a chip from the fringe).
              if (club === 'putter' && onFringe) setClub(caddieClub(toPin).id);
            }}
            disabled={phase !== 'aim' || onGreen}
            style={[styles.clubChip, !manual && !putting && styles.clubOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: !manual && !putting }}
          >
            <Text style={styles.clubName}>Auto</Text>
            <Text style={styles.clubMax}>{manual ? 'Back to caddie' : 'Caddie picks'}</Text>
          </Pressable>
          {GOLF_CLUBS.map((c) => {
            const on = shownClub === c.id;
            const disabled = phase !== 'aim' || (c.id === 'putter' ? !onGreen && !onFringe : onGreen);
            return (
              <Pressable
                key={c.id}
                onPress={() => {
                  setClub(c.id);
                  setManual(c.id !== 'putter');
                  setPull(null);
                }}
                disabled={disabled}
                style={[styles.clubChip, on && styles.clubOn, disabled && !on && { opacity: 0.4 }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled }}
              >
                <Text style={styles.clubName}>{c.name}</Text>
                <Text style={styles.clubMax}>{c.max} yd</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {putting && putt && !slinging && (
          <View style={{ gap: 4 }}>
            <View style={styles.paceTop}>
              <Text style={styles.paceLabel}>PACE</Text>
              <Text style={styles.paceLabel}>
                {phase === 'meter' && putt.yards != null ? feetText(putt.yards) : putt.band ? 'Stop in the green band' : 'Aim off: no pace drops it'}
              </Text>
            </View>
            <View style={styles.paceBar}>
              {putt.band ? (
                <View style={[styles.paceBand, { left: `${putt.band.from * 100}%`, width: `${Math.max(1.2, (putt.band.to - putt.band.from) * 100)}%` }]} />
              ) : null}
              {Array.from({ length: Math.floor((putt.range * 3) / (putt.range * 3 > 45 ? 9 : 3)) }, (_, i) => {
                const every = putt.range * 3 > 45 ? 9 : 3;
                const share = ((i + 1) * every) / (putt.range * 3);
                return share < 1 ? <View key={i} style={[styles.paceTick, { left: `${share * 100}%` }]} /> : null;
              })}
              <View style={[styles.paceCup, { left: `${Math.min(1, toPin / putt.range) * 100}%` }]} />
              {phase === 'meter' ? (
                <Animated.View style={[styles.paceMarker, { left: paceAnim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
              ) : null}
            </View>
            <View style={styles.paceScale}>
              <Text style={styles.paceScaleText}>0</Text>
              <Text style={[styles.paceScaleText, { color: '#ffd36b' }]}>cup · {feetText(toPin)}</Text>
              <Text style={styles.paceScaleText}>{feetText(putt.range)}</Text>
            </View>
          </View>
        )}

        {phase !== 'meter' && !putting && (
        <View style={styles.powerRow}>
          <Text style={styles.powerLabel}>Power</Text>
          {GOLF_POWER_STEPS.map((p) => {
            const on = pick === p;
            const disabled = phase !== 'aim' || p > banks.power || putting;
            return (
              <Pressable
                key={p}
                onPress={() => setPick(p)}
                disabled={disabled}
                style={[styles.powerChip, on && styles.powerOn, disabled && !on && { opacity: 0.4 }]}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled }}
              >
                <Text style={styles.powerText}>{p ? `+${p}%` : 'None'}</Text>
              </Pressable>
            );
          })}
        </View>
        )}

        {phase === 'meter' && !putting && (
          <View style={styles.meter}>
            <View style={[styles.meterBand, { backgroundColor: '#e5484d', left: 0, width: '100%' }]} />
            <View style={[styles.meterBand, { backgroundColor: '#e0a94f', left: '15%', width: '70%' }]} />
            <View style={[styles.meterBand, { backgroundColor: '#7fd39b', left: '38%', width: '24%' }]} />
            <View style={[styles.meterBand, { backgroundColor: '#3fb37f', left: '46%', width: '8%' }]} />
            <Text style={[styles.meterWord, { left: 10 }]}>HOOK</Text>
            <Text style={[styles.meterWord, { right: 10 }]}>SLICE</Text>
            <Animated.View
              style={[
                styles.marker,
                { left: meter.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) },
              ]}
            />
          </View>
        )}

        {/* A timing tap counts when the finger lands, not when it lifts: a tap is about a tenth of a second, and the marker crosses a third of the bar in that time near the middle (Steve, Nov 2026: every Hoops shot came up long). */}
        <Pressable
          onPressIn={phase === 'meter' ? swing : undefined}
          onPress={phase === 'meter' ? undefined : finished && phase !== 'waiting' && phase !== 'flying' ? onBack : swing}
          disabled={!swingReady}
          style={[styles.swing, swingReady ? { backgroundColor: phase === 'meter' ? '#f08a24' : colors.green } : styles.swingOff]}
          accessibilityRole="button"
        >
          <Text style={[styles.swingText, !swingReady && { color: withAlpha(colors.text, 0.55) }]}>{swingLabel}</Text>
        </Pressable>
        <Text style={styles.msg} numberOfLines={2}>
          {msg}
        </Text>
        {showFinish && sponsor && (
          <View style={[styles.finish, { borderColor: withAlpha(sponsorColor(sponsor), 0.55) }]}>
            <View style={styles.finishFrom}>
              {sponsor.logoUrl ? (
                <Image source={{ uri: sponsor.logoUrl }} style={styles.finishLogo} />
              ) : (
                <View style={[styles.logoDot, { backgroundColor: sponsorColor(sponsor), width: 26, height: 26 }]}>
                  <Text style={styles.logoDotText}>{sponsor.name.slice(0, 1).toUpperCase()}</Text>
                </View>
              )}
              <Text style={styles.small}>A message from {sponsor.name}</Text>
            </View>
            <Text style={styles.finishText}>{sponsor.finishMessage}</Text>
            {sponsor.url ? (
              <Pressable
                onPress={() => {
                  recordSponsorClick(challengeId, 'finish');
                  Linking.openURL(sponsor.url!).catch(() => {});
                }}
                style={[styles.finishLink, { borderColor: withAlpha(sponsorColor(sponsor), 0.6) }]}
                accessibilityRole="link"
              >
                <Text style={[styles.finishLinkText, { color: sponsorColor(sponsor) }]}>{sponsor.finishLabel || `Visit ${sponsor.name}`} ↗</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function TopBar({ onBack, styles, colors }: { onBack: () => void; styles: ReturnType<typeof makeStyles>; colors: Palette }) {
  return (
    <View style={styles.top}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={20} color={colors.accentActive} />
      </Pressable>
      <HomeButton />
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    toggle: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25), marginBottom: 4 },
    toggleOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    toggleText: { fontFamily: font.headingSemibold, fontSize: 12.5, color: colors.text },
    top: { paddingHorizontal: 16, paddingVertical: 6, minHeight: 36 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    body: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6, gap: 8 },
    back: { paddingRight: 2, paddingBottom: 4 },
    course: { flex: 1, minHeight: 240 },
    note: { fontSize: 14.5, color: withAlpha(colors.text, 0.7), textAlign: 'center' },
    head: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
    kicker: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.8, color: withAlpha(colors.text, 0.6) },
    title: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text },
    small: { fontSize: 12, color: withAlpha(colors.text, 0.6) },
    banks: { flexDirection: 'row', gap: 8 },
    bank: { flex: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: colors.surface },
    bankTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    bankLabel: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.6 },
    bankValue: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    bar: { height: 4, borderRadius: 2, backgroundColor: withAlpha(colors.text, 0.1), marginTop: 4, overflow: 'hidden' },
    barFill: { height: 4 },
    bankNote: { fontSize: 11, color: withAlpha(colors.text, 0.6), marginTop: 3 },
    chips: { position: 'absolute', left: 10, right: 10, top: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      backgroundColor: 'rgba(15,17,28,0.75)',
      color: '#fff',
      borderRadius: 999,
      paddingHorizontal: 9,
      paddingVertical: 4,
      fontSize: 11.5,
      fontFamily: font.headingSemibold,
      overflow: 'hidden',
    },
    lieChip: { marginLeft: 'auto' },
    hint: { position: 'absolute', left: '50%', bottom: 70, width: 240, marginLeft: -120, backgroundColor: 'rgba(15,17,28,0.82)', borderRadius: 12, padding: 10 },
    gust: { position: 'absolute', left: 10, right: 10, top: 44, backgroundColor: 'rgba(40,16,10,0.9)', borderWidth: 1.5, borderColor: EXTREME, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, gap: 2 },
    gustTitle: { fontFamily: font.headingSemibold, fontSize: 14, color: '#ffb08f' },
    gustSub: { fontSize: 12, color: '#e0c8bd' },
    hintText: { color: '#fff', fontSize: 12.5, fontFamily: font.headingSemibold, textAlign: 'center' },
    pullInfo: {
      position: 'absolute',
      left: 10,
      right: 10,
      top: 44,
      backgroundColor: 'rgba(15,17,28,0.85)',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 8,
    },
    pullText: { color: 'rgba(255,255,255,0.85)', fontSize: 12.5, flexShrink: 1 },
    powerWrap: { height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
    cancel: { position: 'absolute', width: SLING_CANCEL_PX * 2, height: SLING_CANCEL_PX * 2, borderRadius: SLING_CANCEL_PX, borderWidth: 2.5, borderColor: 'rgba(229,72,77,0.9)', backgroundColor: 'rgba(229,72,77,0.18)', alignItems: 'center', justifyContent: 'center' },
    cancelOn: { backgroundColor: 'rgba(229,72,77,0.6)', borderColor: '#fff' },
    powerFill: { height: 10, borderRadius: 5 },
    powerCup: { position: 'absolute', top: 0, bottom: 0, width: 3, marginLeft: -1.5, backgroundColor: '#ffd36b' },
    puttPowerText: { color: 'rgba(255,255,255,0.8)', fontSize: 11.5 },
    banner: { position: 'absolute', alignSelf: 'center', top: '64%', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10 },
    bannerText: { fontFamily: font.headingSemibold, fontSize: 18, color: '#161826' },
    bag: { gap: 6, paddingVertical: 2 },
    clubChip: {
      minWidth: 62,
      minHeight: 44,
      borderRadius: 10,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.16),
      backgroundColor: colors.surface,
      justifyContent: 'center',
    },
    clubOn: { borderWidth: 2, borderColor: '#a6e3b8', backgroundColor: 'rgba(127,211,155,0.18)' },
    clubName: { fontFamily: font.headingSemibold, fontSize: 12.5, color: colors.text },
    clubMax: { fontSize: 10.5, color: withAlpha(colors.text, 0.7) },
    powerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    paceTop: { flexDirection: 'row', justifyContent: 'space-between' },
    paceLabel: { fontSize: 11.5, fontFamily: font.headingSemibold, letterSpacing: 0.4, color: withAlpha(colors.text, 0.65) },
    paceBar: { height: 40, borderRadius: 12, overflow: 'hidden', position: 'relative', backgroundColor: colors.surface },
    paceBand: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(127,211,155,0.55)' },
    paceTick: { position: 'absolute', bottom: 0, height: 12, width: 1, backgroundColor: withAlpha(colors.text, 0.35) },
    paceCup: { position: 'absolute', top: 0, bottom: 0, width: 3, marginLeft: -1.5, backgroundColor: '#ffd36b' },
    paceMarker: { position: 'absolute', top: 0, bottom: 0, width: 6, marginLeft: -3, borderRadius: 3, backgroundColor: '#ffffff', borderWidth: 2, borderColor: '#161826' },
    paceScale: { flexDirection: 'row', justifyContent: 'space-between' },
    paceScaleText: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    powerLabel: { fontSize: 12.5, color: withAlpha(colors.text, 0.7), minWidth: 46 },
    powerChip: {
      flex: 1,
      minHeight: 44,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: withAlpha(colors.text, 0.16),
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    powerOn: { borderWidth: 2, borderColor: '#ffd8b0', backgroundColor: 'rgba(240,138,36,0.18)' },
    powerText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    meter: { height: 44, borderRadius: 14, overflow: 'hidden', position: 'relative' },
    meterBand: { position: 'absolute', top: 0, bottom: 0 },
    meterWord: { position: 'absolute', top: 14, fontSize: 11, fontFamily: font.headingSemibold, color: '#161826' },
    marker: { position: 'absolute', top: 0, bottom: 0, width: 6, marginLeft: -3, borderRadius: 3, backgroundColor: '#161826', borderWidth: 2, borderColor: '#ffffff' },
    swing: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    swingOff: { backgroundColor: withAlpha(colors.text, 0.1) },
    swingText: { fontFamily: font.headingSemibold, fontSize: 17, color: '#161826', textAlign: 'center' },
    msg: { fontSize: 12.5, lineHeight: 17, color: withAlpha(colors.text, 0.72), minHeight: 34 },
    logoDot: { width: 20, height: 20, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
    logoDotText: { fontFamily: font.headingSemibold, fontSize: 11, color: '#161826' },
    finish: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8, alignItems: 'center', backgroundColor: colors.surface },
    finishFrom: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    finishLogo: { width: 26, height: 26, borderRadius: 7 },
    finishText: { fontFamily: font.headingSemibold, fontSize: 15, lineHeight: 20, color: colors.text, textAlign: 'center' },
    finishLink: { alignSelf: 'stretch', minHeight: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    finishLinkText: { fontFamily: font.headingSemibold, fontSize: 14 },
  });
}
