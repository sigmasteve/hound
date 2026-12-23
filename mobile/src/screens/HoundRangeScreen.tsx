import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, type LayoutChangeEvent, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrowLeftIcon, LockSimpleIcon, StarIcon, TargetIcon, WindIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { buzz } from '../celebrate/feedback';
import { HAS_3D } from '../health/nativeBuild';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import { ordinal } from '../challenges/lanesApi';
import { countSponsor, flushSponsorCounts, getLiveSponsor, openSponsor, shows, type LiveSponsor, type SponsorPlacement } from '../sponsors/sponsorApi';
import { RANGE_HOW_TO } from '../range/howTo';
import { RangeArt } from '../range/RangeArt';
import { clubFor, flightAt, flightTimes, P as P2, project3D, rangeView, restCam, type RangeLevel } from '../range/rangeGeom';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { GolferPicker } from '../components/GolferPicker';
import { useGolfer } from '../three/golferPref';
import {
  ballsLeft,
  CLUB_NAME,
  GAME_LINE,
  getRangeSponsorOffer,
  rangeSponsorVisit,
  type RangeSponsorOffer,
  GAME_NAME,
  getRangeState,
  hitLine,
  rangeHit,
  type RangeClub,
  type RangeHit,
  type RangeState,
} from '../range/rangeApi';
import type { Range3DProps } from '../range/Range3D';
import type { RangeView3D } from '../range/rangeWorld';

// Hound Range (0365) in your bay: the range seen from behind your hound
// (RangeArt in 2D through perspective.ts; Range3D on a 1.3.0 build), your
// club and the swing pinned at the bottom (Steve's rule: the range never
// scrolls away). The controls are Golf's, exactly (Steve, Dec 2026: "the
// mechanics are inverse from other games, I'm used to pulling back to
// deeper ... the distance should dictate the club, similar to the Golf
// challenge ... the mechanics MUST be the same"): pull down anywhere on the
// range, farther for longer and sideways to aim; the caddie picks the club
// from the yards (Auto), or tap one for this shot; tap Swing, then Hit as
// the marker crosses the middle (early pulls it left, late pushes it right).
// The server flies it (range_hit) and the range plays it back.

type Phase = 'ready' | 'meter' | 'waiting' | 'flying' | 'result';

let Range3DView: React.ComponentType<Range3DProps> | null = null;
function range3D(): React.ComponentType<Range3DProps> | null {
  if (!HAS_3D) return null;
  try {
    // Only now: three and React Three Fiber load with it.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Range3DView) Range3DView = require('../range/Range3D').Range3D as React.ComponentType<Range3DProps>;
  } catch {
    return null;
  }
  return Range3DView;
}
const VIEW_KEY = 'hound.range.3d';
// Set once you've pulled to aim: the "put your finger on the range" hint
// is for the first ball only (Steve, Dec 2026: "Why does the instruction
// keep coming back? After the first hole, I know to pull down").
const PULLED_KEY = 'hound.range.pulled';
// The day's game this phone has shown (DayCard), per challenge: "day|game".
const DAY_KEY = 'hound.range.day.';

// What today's game means for the first ball (Steve, Dec 2026: "for a new
// day or new rules, should be something on the first shot of the new day
// that highlights this before I pull down and swing").
function dayDetail(s: RangeState): string {
  switch (s.game) {
    case 'around':
      return `Start on the ${s.aroundNext}. Land in it to move on to the next one; a ball anywhere else scores 0.`;
    case 'lit':
      return `One target is lit, the ${s.lit} first, and a new one lights after every ball. Only it scores: the closer to its middle, the more.`;
    case 'points':
      return 'Every target scores. The farther it is, the more it’s worth.';
    case 'long':
      return 'Go long: a target scores its yards ÷ 4, and a bullseye doubles it.';
  }
}
// In 3D, where you hit from: the upper deck (the default: it sees into the
// bowls and the most yardages; Steve, Dec 2026) or the ground floor, kept on
// the phone.
const LEVEL_KEY = 'hound.range.level';
const RESULT_MS = 1600;
const GREEN = 12;
const GOLDEN = '#ffcf3a';
// Golf's numbers (GolfPlayScreen): a full pull, in points, and the meter's
// sweep each way, in ms, starting just off the left.
const PULL_PX = 150;
const METER_MS = 560;

// The meter: 0..1 and back (Golf's marker), from when Swing was tapped.
const meterAt = (ms: number) => {
  const p = (ms / METER_MS + 0.05) % 2;
  return p <= 1 ? p : 2 - p;
};

// Where each 25 yards' line is on screen, for the labels down the edges:
// through the 3D resting camera (level) or the 2D view, far ones dropped
// where they'd crowd (under 18 points apart; the 50s win).
function yardRuler(w: number, h: number, level: RangeLevel | null): { d: number; y: number }[] {
  const at = (d: number): number | null => {
    if (level) return project3D(restCam(w, h, level), d, 0)?.y ?? null;
    return P2(rangeView(w, h), d, 0).y;
  };
  const out: { d: number; y: number }[] = [];
  for (const d of [50, 100, 150, 200, 25, 75, 125, 175]) {
    const y = at(d);
    if (y == null || y < 70 || y > h - 30) continue;
    if (out.some((o) => Math.abs(o.y - y) < 18)) continue;
    out.push({ d, y });
  }
  return out.sort((a, b) => b.d - a.d);
}

// The caddie's club for the yards (Golf's caddieClub): the shortest one
// that reaches them.
function caddiePick(clubs: { id: RangeClub; hi: number }[], yd: number): RangeClub {
  const sorted = [...clubs].sort((a, b) => a.hi - b.hi);
  return (sorted.find((c) => yd <= c.hi) ?? sorted[sorted.length - 1]).id;
}

export function HoundRangeScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const [s, setS] = useState<RangeState | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  // Today's game, shown once a day before the first pull (DayCard).
  const [dayCard, setDayCard] = useState(false);
  const dayMark = s ? `${s.dayNo}|${s.game}` : null;
  useEffect(() => {
    if (!dayMark) return;
    AsyncStorage.getItem(DAY_KEY + challengeId)
      .then((v) => setDayCard(v !== dayMark))
      .catch(() => setDayCard(false));
  }, [challengeId, dayMark]);
  const closeDayCard = () => {
    setDayCard(false);
    if (dayMark) AsyncStorage.setItem(DAY_KEY + challengeId, dayMark).catch(() => {});
  };
  const [error, setError] = useState<string | null>(null);
  // The pull (down for distance, sideways to aim) and a club you picked for
  // this shot (null: the caddie picks).
  const [pull, setPull] = useState<{ dx: number; dy: number } | null>(null);
  const [manual, setManual] = useState<RangeClub | null>(null);
  // A finger is down pulling: the 3D camera moves in on the spot.
  const [dragging, setDragging] = useState(false);
  // Has this phone ever pulled to aim (null until read).
  const [pulledOnce, setPulledOnce] = useState<boolean | null>(null);
  // The sponsor's bonus ball for a visit (0369), and the line once it's given.
  const [offer, setOffer] = useState<RangeSponsorOffer>({ balls: 0, done: false });
  const [gift, setGift] = useState<string | null>(null);
  const [golfer] = useGolfer();
  const [phase, setPhase] = useState<Phase>('ready');
  const [t0, setT0] = useState(0);
  const [now, setNow] = useState(0);
  const [hit, setHit] = useState<RangeHit | null>(null);
  const [hitAt, setHitAt] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [in3D, setIn3D] = useState(HAS_3D);
  const [level, setLevel] = useState<RangeLevel>('deck');
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [sponsor, setSponsor] = useState<LiveSponsor | null>(null);
  const howTo = useHowToPlay(RANGE_HOW_TO);
  const busy = useRef(false);
  const pending = useRef<RangeState | null>(null);

  useEffect(() => {
    getLiveSponsor('range').then(setSponsor).catch(() => {});
    getRangeSponsorOffer(challengeId).then(setOffer);
    AsyncStorage.getItem(PULLED_KEY)
      .then((v) => setPulledOnce(v === '1'))
      .catch(() => setPulledOnce(false));
    if (!HAS_3D) return;
    AsyncStorage.getItem(LEVEL_KEY)
      .then((v) => (v === 'deck' || v === 'ground') && setLevel(v))
      .catch(() => {});
    AsyncStorage.getItem(VIEW_KEY)
      .then((v) => v === '0' && setIn3D(false))
      .catch(() => {});
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, []);
  const look3D = useMemo(() => houndLookOf(kennel), [kennel]);
  const Three = in3D ? range3D() : null;
  const flip3D = () => {
    if (phase !== 'ready') return;
    const next = !in3D;
    setIn3D(next);
    AsyncStorage.setItem(VIEW_KEY, next ? '1' : '0').catch(() => {});
  };

  const flipLevel = () => {
    if (phase !== 'ready') return;
    const next: RangeLevel = level === 'deck' ? 'ground' : 'deck';
    setLevel(next);
    AsyncStorage.setItem(LEVEL_KEY, next).catch(() => {});
  };

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      setS(await getRangeState(challengeId, steps));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Hound Range.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    load();
  }, [load]);

  // What the pull asks for, as Golf's does: yards from how far down (the
  // caddie's club for them, or yours over its own yards), the aim from how
  // far sideways (pull left to aim right, like a slingshot), and the spot.
  const plan = useMemo(() => {
    if (!pull || !s || s.clubs.length === 0) return null;
    const frac = Math.max(0.03, Math.min(1, pull.dy / PULL_PX));
    const top = Math.max(...s.clubs.map((c) => c.hi));
    let c: RangeClub;
    let yd: number;
    if (manual) {
      c = manual;
      const r = clubFor(s.clubs, c);
      yd = Math.max(r.lo, Math.round(frac * r.hi));
    } else {
      yd = Math.max(25, Math.round(frac * top));
      c = caddiePick(s.clubs, yd);
    }
    const aim = Math.max(-25, Math.min(25, -pull.dx / 2.5));
    return { club: c, yd, aim, d: yd, x: Math.tan((aim * Math.PI) / 180) * yd };
  }, [pull, s, manual]);
  const pickClub = (c: RangeClub | null) => {
    if (phase !== 'ready') return;
    setManual(c);
  };

  // The sponsor's counts: what's on screen, a second at a time.
  const left = s ? ballsLeft(s) : 0;
  const finished = !!s && s.joined && !s.reason && left === 0 && s.bucket.nextAt == null && s.bucket.used > 0;
  const bayScreen = shows(sponsor, 'bay_screen') && phase === 'ready' && s && s.bucket.used > 0 && left > 0;
  useEffect(() => {
    if (!sponsor) return;
    const on: SponsorPlacement[] = [];
    if (shows(sponsor, 'chip')) on.push('chip');
    if (shows(sponsor, 'wall')) on.push('wall');
    if (shows(sponsor, 'target') && sponsor.target) on.push('target');
    if (bayScreen) on.push('bay_screen');
    if (finished && shows(sponsor, 'finish')) on.push('finish');
    on.forEach((p) => countSponsor(sponsor.id, p, { views: 1 }));
    const id = setInterval(() => on.forEach((p) => countSponsor(sponsor.id, p, { seconds: 1 })), 1000);
    return () => clearInterval(id);
  }, [sponsor, bayScreen, finished]);
  useEffect(() => () => flushSponsorCounts(), []);

  // The frame clock, only while something moves.
  useEffect(() => {
    let until = 0;
    if (phase === 'meter') until = Infinity;
    else if ((phase === 'flying' || phase === 'result') && hit) until = hitAt + flightTimes(hit.flight).total + (phase === 'result' ? RESULT_MS : 0);
    if (Date.now() >= until) return;
    let raf = 0;
    const tick = () => {
      const t = Date.now();
      setNow(Math.min(t, until));
      if (t < until) raf = requestAnimationFrame(tick);
      else if (phase === 'flying') {
        if (pending.current) setS(pending.current);
        pending.current = null;
        setPhase('result');
        buzz(hit && hit.points > 0 ? 'success' : 'light');
      } else if (phase === 'result') {
        // Ready for the next ball: a fresh pull, the caddie picking again.
        setPull(null);
        setManual(null);
        setPhase('ready');
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, hit, hitAt]);

  const canHit = !!s && left > 0;

  const send = async (timing: number) => {
    if (!s || !plan || busy.current || !canHit) return;
    busy.current = true;
    setPhase('waiting');
    try {
      const r = await rangeHit(challengeId, plan.club, plan.aim, plan.yd, timing);
      setHit(r);
      setHitAt(Date.now());
      setNow(Date.now());
      setPhase('flying');
      pending.current = r.state;
      if (r.golden && sponsor && shows(sponsor, 'golden')) countSponsor(sponsor.id, 'golden', { views: 1 });
    } catch (e) {
      Alert.alert('That ball didn’t go', e instanceof Error ? e.message : 'Try again.');
      setPhase('ready');
      load();
    } finally {
      busy.current = false;
    }
  };

  // Swing starts the meter; Hit stops it (Golf's two taps). The middle is
  // dead centre: early pulls it left, late pushes it right.
  const swing = () => {
    if (phase === 'ready' && plan && canHit) {
      setT0(Date.now());
      setNow(Date.now());
      setPhase('meter');
      buzz('light');
    } else if (phase === 'meter') {
      buzz('light');
      void send(Math.round((meterAt(Date.now() - t0) - 0.5) * 200));
    }
  };

  // The pull, anywhere on the range (Golf's PanResponder).
  const live = useRef({ phase, canHit });
  live.current = { phase, canHit: canHit && !howTo.open && !dayCard };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => live.current.phase === 'ready' && live.current.canHit,
        onMoveShouldSetPanResponder: () => live.current.phase === 'ready' && live.current.canHit,
        onPanResponderGrant: () => {
          setPull({ dx: 0, dy: 0 });
          setDragging(true);
        },
        onPanResponderMove: (_e, g) => setPull({ dx: g.dx, dy: g.dy }),
        onPanResponderRelease: () => {
          setDragging(false);
          setPulledOnce(true);
          AsyncStorage.setItem(PULLED_KEY, '1').catch(() => {});
        },
        onPanResponderTerminate: () => setDragging(false),
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - size.w) > 1 || Math.abs(height - size.h) > 1) setSize({ w: width, h: height });
  };

  const sw = s?.counts === 'move' ? 'Move points' : 'steps';

  if (!s) {
    return (
      <SafeAreaView style={styles.root}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />}
      </SafeAreaView>
    );
  }

  const playing = (phase === 'flying' || phase === 'result') && hit;
  const ms = playing ? now - hitAt : 0;
  const fNow = playing ? flightAt(hit.flight, ms) : null;
  const goldenColor = sponsor && shows(sponsor, 'golden') ? sponsor.color : GOLDEN;
  const sp3 = sponsor
    ? { color: sponsor.color, sign: sponsor.sign, target: shows(sponsor, 'target') ? sponsor.target : null, wall: shows(sponsor, 'wall'), mult: s.sponsorMult }
    : null;
  const marks = s.balls.map((b) => ({ d: b.d, x: b.x }));
  // The ball in the air keeps the target it was hit at; the next one lights
  // once it lands (0412).
  const lit = s.game === 'lit' ? (playing && hit?.lit ? hit.lit : s.lit) : null;
  const next = s.game === 'around' ? s.aroundNext : null;
  const flash = phase === 'result' && hit && hit.points > 0 ? hit.target ?? (s.game === 'lit' ? lit : null) : null;
  const view3DNow = (): RangeView3D => ({
    aim: (phase === 'ready' || phase === 'meter') && plan ? { d: plan.d, x: plan.x } : null,
    play: playing && hit ? { flight: hit.flight, at: hitAt, golden: hit.golden } : null,
    marks,
    lit,
    next,
    flash,
    goldenNext: s.golden.next,
    club: plan?.club ?? manual ?? 'iron',
    aiming: dragging && phase === 'ready',
  });
  const ballNow = fNow ? { d: fNow.d, x: fNow.x, h: fNow.h, golden: hit?.golden } : phase === 'ready' || phase === 'meter' ? { d: 0, x: 0, h: 0, golden: s.golden.next } : null;
  const meter = phase === 'meter' ? meterAt(now - t0) : null;
  const shownClub = plan?.club ?? manual;

  // Their page, then (once a day) a ball more today.
  const offerOpen = offer.balls > 0 && !offer.done && s.joined && !s.reason;
  const visitSponsor = async (placement: SponsorPlacement) => {
    if (!sponsor) return;
    await openSponsor(sponsor, placement);
    if (!offerOpen) return;
    try {
      const n = await rangeSponsorVisit(challengeId);
      setOffer((o) => ({ ...o, done: true }));
      if (n > 0) {
        setGift(`+${n} ${n === 1 ? 'ball' : 'balls'} from ${sponsor.name}`);
        buzz('success');
        setTimeout(() => setGift(null), 2600);
        load();
      }
    } catch {
      // The offer ended meanwhile: their page still opened.
    }
  };

  const waitLine = !s.joined
    ? 'Join Hound Range to play.'
    : s.reason
      ? s.reason
      : left === 0 && s.bucket.nextAt != null
        ? `That’s your bucket for now: ${s.bucket.ballsPer} more balls at ${s.bucket.nextAt.toLocaleString()} ${sw} (${Math.max(0, s.bucket.nextAt - s.points).toLocaleString()} to go).`
        : left === 0
          ? `That’s today’s bucket: ${s.todayScore.toLocaleString()} pts. Tomorrow: ${s.tomorrow ? GAME_NAME[s.tomorrow] : 'the last day’s over'}.`
          : null;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header styles={styles} colors={colors} onBack={onBack} in3D={!!Three} onFlip3D={range3D() ? flip3D : undefined} />
      {shows(sponsor, 'chip') && (
        <Pressable onPress={() => void openSponsor(sponsor, 'chip')} style={styles.chip} accessibilityRole="link" accessibilityLabel={`Presented by ${sponsor.name}`}>
          <View style={[styles.chipDot, { backgroundColor: sponsor.color }]} />
          <Text style={styles.small}>
            Presented by <Text style={styles.chipName}>{sponsor.name}</Text>
          </Text>
        </Pressable>
      )}
      <View style={styles.strip}>
        {/* The whole rule, on two lines if it needs them (Steve, Dec 2026:
            "Around the Range ... because it's cut off, folks won't know what
            that means"); the target you're on is also over the range. */}
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.stripBold} numberOfLines={1}>
            {GAME_NAME[s.game]} <Text style={styles.small}>· Day {s.dayNo} of {s.days}</Text>
          </Text>
          <Text style={styles.small} numberOfLines={2}>
            {GAME_LINE[s.game]}
            {s.sponsorTarget ? ` The ${s.sponsorTarget} is ×${s.sponsorMult}.` : ''}
          </Text>
        </View>
        <BoardButton onPress={() => setBoardOpen(true)}>
          <Text style={styles.stripBold}>{s.total.toLocaleString()} pts</Text>
          {!!s.rank && <Text style={styles.small}>{`${ordinal(s.rank)} of ${s.players}`}</Text>}
        </BoardButton>
        <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="range" challengeId={challengeId} title="Hound Range" refreshKey={s.total} />
      </View>
      <View style={styles.balls}>
        {Array.from({ length: Math.max(s.bucket.balls, s.bucket.used) }, (_, i) => i + 1).map((n) => {
          const b = s.balls.find((x) => x.ball === n);
          const isNow = !b && n === s.bucket.used + 1 && left > 0;
          const gold = n === s.golden.ball;
          return (
            <View key={n} style={[styles.ballCell, b ? (b.points > 0 ? styles.ballHit : styles.ballDone) : isNow ? styles.ballNow : null, gold && !b && { borderColor: goldenColor, borderWidth: 2 }]}>
              {b ? <Text style={styles.ballText}>{b.points}</Text> : gold ? <StarIcon size={10} color={goldenColor} weight="fill" /> : null}
            </View>
          );
        })}
      </View>

      <View style={styles.range} onLayout={onLayout}>
        {size.w > 0 && Three ? (
          <Three w={size.w} h={size.h} look={look3D} targets={s.targets} sponsor={sp3} level={level} golfer={golfer} view={view3DNow} />
        ) : (
          size.w > 0 && (
            <RangeArt
              w={size.w}
              h={size.h}
              targets={s.targets}
              aim={(phase === 'ready' || phase === 'meter') && plan ? { d: plan.d, x: plan.x } : null}
              ball={ballNow}
              marks={marks}
              lit={lit}
              next={next}
              flashTarget={flash}
              sponsor={sp3}
              goldenColor={goldenColor}
            />
          )
        )}
        <View
          style={StyleSheet.absoluteFill}
          {...pan.panHandlers}
          accessible
          accessibilityLabel={
            plan
              ? `${plan.yd} yards with the ${CLUB_NAME[plan.club]}, ${Math.abs(plan.aim) < 2 ? 'straight' : `${Math.round(Math.abs(plan.aim))} degrees ${plan.aim > 0 ? 'right' : 'left'}`}. Pull down for farther.`
              : 'The range: pull down on it to aim, farther for longer'
          }
        />
        {phase === 'ready' && !pull && canHit && !howTo.open && pulledOnce === false && (
          <View style={styles.hint} pointerEvents="none">
            <Text style={styles.hintText}>Put your finger on the range and pull down toward you. Pull left or right to aim.</Text>
          </View>
        )}
        {plan && (phase === 'ready' || phase === 'meter') && (
          <View style={styles.pullInfo} pointerEvents="none">
            <Text style={styles.pullText} numberOfLines={1}>
              <Text style={{ fontFamily: font.headingSemibold, color: '#fff' }}>{plan.yd} yd</Text> · {CLUB_NAME[plan.club]}
              {manual ? ' (yours)' : ''} · {Math.abs(plan.aim) < 2 ? 'straight' : `${Math.round(Math.abs(plan.aim))}° ${plan.aim > 0 ? 'R' : 'L'}`}
            </Text>
          </View>
        )}
        {/* The yards down the right edge, level with the lines on the grass
            (Steve, Dec 2026: "add distance on the sides"; one side, "both
            sides ... crowds it up"); at rest only, as the camera moves in
            flight. */}
        {size.w > 0 && (phase === 'ready' || phase === 'meter') && !(dragging && Three) &&
          yardRuler(size.w, size.h, Three ? level : null).map((r) => (
            <View key={r.d} style={[styles.yd, { right: 0, top: r.y - 9 }]} pointerEvents="none">
              <Text style={styles.ydText}>{r.d}</Text>
            </View>
          ))}
        {/* One row at the top right: the wind, then (at rest, 3D) where you
            hit from and who swings. */}
        <View style={styles.topRow} pointerEvents="box-none">
          <View style={styles.wind} pointerEvents="none">
            <WindIcon size={14} color="#fff" />
            <Text style={styles.windText}>
              {Math.abs(s.wind.x) < 1 && Math.abs(s.wind.y) < 1
                ? 'Calm'
                : `${Math.round(Math.hypot(s.wind.x, s.wind.y))} mph ${s.wind.x > 0 ? '→' : s.wind.x < 0 ? '←' : ''}${s.wind.y > 0 ? ' helping' : s.wind.y < 0 ? ' against' : ''}`}
            </Text>
          </View>
          {Three && phase === 'ready' && !plan && (
            <Pressable onPress={flipLevel} hitSlop={8} style={styles.levelPill} accessibilityRole="button" accessibilityLabel={level === 'deck' ? 'Hitting from the upper deck. Switch to the ground floor' : 'Hitting from the ground floor. Switch to the upper deck'}>
              <Text style={styles.levelText}>{level === 'deck' ? '▲ Deck' : '▼ Ground'}</Text>
            </Pressable>
          )}
          {Three && phase === 'ready' && !plan && !howTo.open && <GolferPicker game="range" />}
        </View>
        {/* The target that scores now, over the range while you line up. */}
        {(s.game === 'around' || s.game === 'lit') && (phase === 'ready' || phase === 'meter') && !howTo.open && (
          <View style={styles.onNow} pointerEvents="none">
            <TargetIcon size={15} color="#ffd23f" weight="bold" />
            <Text style={styles.onNowText}>{s.game === 'around' ? `Next: the ${s.aroundNext} · only it scores` : `Lit: the ${s.lit} · get close`}</Text>
          </View>
        )}
        {phase === 'flying' && fNow && (
          <View style={styles.follow} pointerEvents="none">
            <Text style={styles.followText}>{Math.round(fNow.d)} yd</Text>
          </View>
        )}
        {phase === 'result' && hit && (
          <View style={[styles.banner, hit.golden && { backgroundColor: goldenColor }]} pointerEvents="none">
            <Text style={styles.bannerText}>{hitLine(hit, s.game, s.game === 'around' ? s.aroundNext : null)}</Text>
            {hit.coins > 0 && <Text style={styles.bannerSub}>+{hit.coins} Paw Coins</Text>}
          </View>
        )}
        {bayScreen && sponsor && (
          <Pressable onPress={() => void visitSponsor('bay_screen')} style={[styles.bayAd, { borderColor: sponsor.color }]} accessibilityRole="link">
            <View style={[styles.chipDot, { backgroundColor: sponsor.color }]} />
            <Text style={[styles.small, { flexShrink: 1 }]} numberOfLines={1}>
              <Text style={styles.chipName}>{sponsor.name}</Text>
              {offerOpen ? '' : sponsor.message ? ` · ${sponsor.message}` : ''}
            </Text>
            <Text style={[styles.bayLink, { color: sponsor.color }]} numberOfLines={1}>
              {offerOpen ? `${sponsor.label}: +${offer.balls} ${offer.balls === 1 ? 'ball' : 'balls'} ›` : `${sponsor.label} ›`}
            </Text>
          </Pressable>
        )}
        {gift && (
          <View style={[styles.banner, { backgroundColor: sponsor?.color ?? colors.accent }]} pointerEvents="none">
            <Text style={styles.bannerText}>{gift}</Text>
          </View>
        )}
        {phase === 'ready' && !howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', left: 10, top: 10 }} />}
        {phase === 'ready' && howTo.open && <HowToPlayCard guide={RANGE_HOW_TO} onClose={howTo.close} />}
        {phase === 'ready' && !howTo.open && dayCard && canHit && (
          <View style={styles.dayWrap}>
            <View style={styles.dayCard}>
              <Text style={styles.dayKicker}>
                DAY {s.dayNo} OF {s.days} · TODAY’S GAME
              </Text>
              <Text style={styles.dayName}>{GAME_NAME[s.game]}</Text>
              <Text style={styles.dayText}>{dayDetail(s)}</Text>
              {s.sponsorTarget ? <Text style={styles.dayNote}>The {s.sponsorTarget} counts ×{s.sponsorMult} today.</Text> : null}
              <Pressable onPress={closeDayCard} style={styles.dayBtn} accessibilityRole="button">
                <Text style={styles.dayBtnText}>Got it</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      <View style={styles.controls}>
        {/* Golf's club row: Auto (the caddie picks from the yards) and each
            club, the one in hand marked; tap one for this shot only. */}
        <View style={styles.seg}>
          <Pressable onPress={() => pickClub(null)} style={[styles.segBtn, !manual && styles.segOn]} accessibilityRole="button" accessibilityState={{ selected: !manual }}>
            <Text style={[styles.segText, !manual && styles.segTextOn]}>Auto</Text>
            <Text style={styles.segSub}>Caddie picks</Text>
          </Pressable>
          {s.clubs.map((c) => (
            <Pressable key={c.id} onPress={() => pickClub(manual === c.id ? null : c.id)} style={[styles.segBtn, shownClub === c.id && styles.segOn]} accessibilityRole="button" accessibilityState={{ selected: shownClub === c.id }}>
              <Text style={[styles.segText, shownClub === c.id && styles.segTextOn]}>{CLUB_NAME[c.id]}</Text>
              <Text style={styles.segSub}>{c.hi} yd</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.row}>
          <Text style={[styles.perk, s.perks.power && styles.perkOn]}>💪 +{s.perks.powerYd} yd{s.perks.power ? ' ✓' : ` · ${Math.max(0, s.perks.powerNeed - s.perks.strengthPts).toLocaleString()} strength`}</Text>
          <Text style={[styles.perk, s.perks.steady && styles.perkOn]}>🫀 Steady{s.perks.steady ? ' ✓' : ` · ${Math.max(0, s.perks.steadyNeed - s.perks.cardioPts).toLocaleString()} cardio`}</Text>
          {s.golden.next && <Text style={[styles.perk, { backgroundColor: withAlpha(goldenColor, 0.3) }]}>★ Golden ball ×{s.golden.mult}</Text>}
        </View>
      </View>

      <View style={styles.bottom}>
        {waitLine ? (
          <View style={{ gap: 8 }}>
            <View style={[styles.pad, styles.padOff]}>
              {!finished && left === 0 && <LockSimpleIcon size={20} color={withAlpha(colors.text, 0.5)} />}
              <Text style={styles.waitText}>{waitLine}</Text>
            </View>
            {sponsor && left === 0 && s.joined && !s.reason && offerOpen && (shows(sponsor, 'finish') || shows(sponsor, 'bay_screen')) ? (
              <Pressable onPress={() => void visitSponsor(shows(sponsor, 'finish') ? 'finish' : 'bay_screen')} style={[styles.finish, { backgroundColor: sponsor.color }]} accessibilityRole="link">
                <Text style={styles.finishText} numberOfLines={2}>
                  One more ball: {sponsor.label.toLowerCase()} from {sponsor.name} ›
                </Text>
              </Pressable>
            ) : (
              finished &&
              shows(sponsor, 'finish') && (
                <Pressable onPress={() => void visitSponsor('finish')} style={[styles.finish, { backgroundColor: sponsor.color }]} accessibilityRole="link">
                  <Text style={styles.finishText} numberOfLines={2}>
                    {sponsor.message ?? sponsor.name} · {sponsor.label} ›
                  </Text>
                </Pressable>
              )
            )}
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {phase === 'meter' && (
              <View style={styles.meter}>
                <View style={[styles.meterGreen, { left: `${50 - GREEN / 2}%`, width: `${GREEN}%` }]} />
                {meter != null && <View style={[styles.needle, { left: `${meter * 100}%`, backgroundColor: colors.text }]} />}
              </View>
            )}
            <Pressable
              onPress={swing}
              disabled={!(phase === 'meter' || (phase === 'ready' && !!plan))}
              style={[styles.button, phase === 'meter' && styles.buttonHeld, !(phase === 'meter' || (phase === 'ready' && !!plan)) && { opacity: 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel={phase === 'meter' ? 'Hit: tap as the marker crosses the middle' : `Swing ball ${s.bucket.used + 1} of ${s.bucket.balls}`}
            >
              <Text style={styles.buttonText}>
                {phase === 'meter'
                  ? 'Hit!'
                  : phase === 'ready'
                    ? plan
                      ? `Swing · ball ${s.bucket.used + 1} of ${s.bucket.balls}`
                      : 'Pull down on the range to aim'
                    : phase === 'waiting'
                      ? 'Swinging…'
                      : 'Watch it fly…'}
              </Text>
            </Pressable>
            {phase === 'meter' && <Text style={styles.note}>Tap Hit as the marker crosses the middle. Early pulls it left, late pushes it right.</Text>}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

function Header({ styles, colors, onBack, in3D, onFlip3D }: { styles: Styles; colors: Palette; onBack: () => void; in3D?: boolean; onFlip3D?: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>Hound Range</Text>
      {onFlip3D && (
        <Pressable onPress={onFlip3D} style={[styles.toggle, in3D && styles.toggleOn]} accessibilityRole="switch" accessibilityState={{ checked: !!in3D }} accessibilityLabel="3D" hitSlop={6}>
          <Text style={[styles.toggleText, in3D && { color: '#fff' }]}>3D</Text>
        </Pressable>
      )}
      <HomeButton />
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 6 },
    title: { flex: 1, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 18, color: colors.text },
    toggle: { marginRight: 8, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.accent, 0.6) },
    toggleOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    toggleText: { fontSize: 12.5, fontFamily: font.headingSemibold, color: colors.accentActive },
    error: { padding: 20, color: colors.amber },
    chip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, paddingVertical: 4, paddingHorizontal: 10, marginBottom: 4, borderRadius: 12, backgroundColor: colors.surface },
    chipDot: { width: 10, height: 10, borderRadius: 5 },
    chipName: { fontFamily: font.headingSemibold, color: colors.text },
    strip: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginHorizontal: 12, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface },
    stripBold: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.7), textAlign: 'center' },
    balls: { flexDirection: 'row', flexWrap: 'wrap', gap: 3, marginHorizontal: 12, marginTop: 6 },
    ballCell: { flexGrow: 1, flexBasis: 16, maxWidth: 34, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    ballDone: { backgroundColor: colors.surface },
    ballHit: { backgroundColor: withAlpha(colors.green, 0.3) },
    ballNow: { backgroundColor: withAlpha(colors.accent, 0.18), borderWidth: 2, borderColor: colors.accent },
    ballText: { fontFamily: font.headingSemibold, fontSize: 10.5, color: colors.text },
    range: { flex: 1, marginTop: 6, overflow: 'hidden' },
    topRow: { position: 'absolute', right: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 6 },
    dayWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(8,12,20,0.45)', alignItems: 'center', justifyContent: 'center', padding: 22 },
    dayCard: { width: '100%', maxWidth: 380, borderRadius: 18, padding: 18, gap: 8, backgroundColor: colors.bg },
    dayKicker: { fontSize: 11.5, letterSpacing: 0.8, fontFamily: font.headingSemibold, color: colors.accent },
    dayName: { fontSize: 22, fontFamily: font.headingSemibold, color: colors.text },
    dayText: { fontSize: 15, lineHeight: 21, color: colors.text },
    dayNote: { fontSize: 13.5, color: withAlpha(colors.text, 0.7) },
    dayBtn: { marginTop: 6, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
    dayBtnText: { color: '#fff', fontSize: 16, fontFamily: font.headingSemibold },
    onNow: { position: 'absolute', alignSelf: 'center', top: 56, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 14, backgroundColor: 'rgba(20,28,40,0.78)' },
    onNowText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 14 },
    wind: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 10, backgroundColor: 'rgba(20,28,40,0.7)' },
    yd: { position: 'absolute', minWidth: 30, height: 18, paddingHorizontal: 4, justifyContent: 'center', alignItems: 'center', borderTopLeftRadius: 6, borderBottomLeftRadius: 6, backgroundColor: 'rgba(20,28,40,0.6)' },
    ydText: { color: '#fff', fontSize: 11.5, fontFamily: font.headingSemibold },
    hint: { position: 'absolute', left: 16, right: 16, bottom: 60, padding: 10, borderRadius: 12, backgroundColor: 'rgba(20,28,40,0.75)' },
    hintText: { color: '#fff', fontSize: 13.5, textAlign: 'center' },
    pullInfo: { position: 'absolute', left: 60, top: 12, maxWidth: '55%', paddingVertical: 5, paddingHorizontal: 9, borderRadius: 10, backgroundColor: 'rgba(20,28,40,0.75)' },
    pullText: { color: 'rgba(255,255,255,0.85)', fontSize: 12.5 },
    levelPill: { minHeight: 30, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 10, backgroundColor: 'rgba(20,28,40,0.7)' },
    levelText: { color: '#fff', fontSize: 12, fontFamily: font.headingSemibold },
    windText: { color: '#fff', fontSize: 12, fontFamily: font.headingSemibold },
    follow: { position: 'absolute', alignSelf: 'center', top: 12, paddingVertical: 4, paddingHorizontal: 12, borderRadius: 12, backgroundColor: 'rgba(20,28,40,0.75)' },
    followText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 16 },
    banner: { position: 'absolute', alignSelf: 'center', top: '30%', maxWidth: '90%', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 14, backgroundColor: colors.accent },
    bannerText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 16, textAlign: 'center' },
    bannerSub: { color: '#fff', fontSize: 13, textAlign: 'center', marginTop: 2 },
    bayAd: { position: 'absolute', left: 10, right: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, backgroundColor: colors.surface },
    bayLink: { marginLeft: 'auto', fontFamily: font.headingSemibold, fontSize: 13 },
    controls: { paddingHorizontal: 12, paddingTop: 6, gap: 6 },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
    seg: { flexDirection: 'row', gap: 3, padding: 3, borderRadius: 12, backgroundColor: withAlpha(colors.text, 0.08) },
    segBtn: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 9 },
    segOn: { backgroundColor: colors.surface },
    segText: { fontSize: 14, color: colors.text },
    segTextOn: { fontFamily: font.headingSemibold, color: colors.accentActive },
    segSub: { fontSize: 11, color: withAlpha(colors.text, 0.6) },
    perk: { fontSize: 12, paddingVertical: 4, paddingHorizontal: 9, borderRadius: 10, overflow: 'hidden', color: withAlpha(colors.text, 0.7), backgroundColor: withAlpha(colors.text, 0.06) },
    perkOn: { color: colors.text, backgroundColor: withAlpha(colors.green, 0.22) },
    bottom: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
    pad: { minHeight: 64, borderRadius: 16, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
    padOff: { justifyContent: 'center' },
    waitText: { flexShrink: 1, fontSize: 14, color: colors.text, textAlign: 'center' },
    finish: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
    finishText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 14.5, textAlign: 'center' },
    meter: { height: 16, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.12) },
    meterGreen: { position: 'absolute', top: 0, bottom: 0, backgroundColor: withAlpha(colors.green, 0.6) },
    needle: { position: 'absolute', top: -3, width: 4, height: 22, marginLeft: -2, borderRadius: 2 },
    button: { minHeight: 54, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    buttonHeld: { backgroundColor: colors.accentActive },
    buttonText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15.5, textAlign: 'center' },
  });
}
