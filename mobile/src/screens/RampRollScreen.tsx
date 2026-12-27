import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrowLeftIcon, CoinsIcon, LockSimpleIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { RAMP_HOW_TO } from '../components/ramp/howTo';
import { FlickSurface, type FlickTarget } from '../components/FlickSurface';
import { R, RampArt, T, rampView } from '../components/ramp/RampArt';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { useStepsWord } from '../challenges/stepsWord';
import { buzz } from '../celebrate/feedback';
import { HOP_SPREAD, flickSpeed, flickToRoll, getRampState, rampLine, rampRoll, type RampMode, type RampPerk, type RampRollResult, type RampState } from '../challenges/rampApi';
import { ordinal } from '../challenges/lanesApi';
import { HAS_3D } from '../health/nativeBuild';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import { aim3D, flick3DAngle, ramp3DProjector, ramp3DTimes } from '../components/ramp/ramp3dGeom';
import { NOISE, RINGS, RING_VALUES, aimLabel, rampAim } from '../components/ramp/rampTarget';
import type { Ramp3DProps } from '../components/ramp/Ramp3D';
import type { RampView } from '../components/ramp/rampWorld';

// Ramp Roll (0314), at the lane: the nine balls of the game, the arcade lane
// seen from behind the ball (RampArt, through perspective.ts), and, pinned
// at the bottom, how to roll (or the meters). Grab the ball on the lane
// and flick it up to roll (FlickSurface): the way
// you flick is the angle, how fast is the speed. The server lands it
// (ramp_roll) and the lane plays it back: up the ramp, over the hop, into
// a ring. The lane never scrolls away and the pad stays put (Steve's rule).

type Phase = 'ready' | 'aim' | 'power' | 'waiting' | 'rolling' | 'result';

// In 3D (Steve, Dec 2026: "build Ramp Roll 3D into the app"; mock-up
// claude.ai/artifact/VTRzGvYgVKAkmHqV7yyHZ3): on a 1.3.0 build (HAS_3D) by
// default, a 3D switch in the header kept on the phone; 2D before. The
// cabinet is components/ramp/rampWorld.ts behind Ramp3D's lazy require; the
// flick is read through its camera (ramp3dGeom.ts) and the replay runs at
// the flick's speed. The server decides every ball either way.
let Ramp3DView: React.ComponentType<Ramp3DProps> | null = null;
function ramp3D(): React.ComponentType<Ramp3DProps> | null {
  if (!HAS_3D) return null;
  try {
    // Only now: three and React Three Fiber load with it.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Ramp3DView) Ramp3DView = require('../components/ramp/Ramp3D').Ramp3D as React.ComponentType<Ramp3DProps>;
  } catch {
    return null;
  }
  return Ramp3DView;
}
const VIEW_KEY = 'hound.ramp.3d';

const MODE_KEY = 'hound.ramp.rollWith';
const UP_MS = 900;
const FLY_MS = 480;
const SETTLE_MS = 420;
const RESULT_MS = 1300;
const AIM_MS = 1500;
const POWER_MS = 1100;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const aimAt = (ms: number) => Math.round(Math.sin((ms / AIM_MS) * Math.PI * 2) * 100);
const powerAt = (ms: number) => {
  const p = (ms / POWER_MS) % 2;
  return Math.round((p <= 1 ? p : 2 - p) * 100);
};
const replayMs = (r: RampRollResult) => (r.landing.outcome === 'short' ? UP_MS * 1.6 : UP_MS + FLY_MS + SETTLE_MS);

type BallDraw = { lane?: [number, number]; target?: [number, number]; size?: number; hot?: boolean };

// The replay at ms: the ball on the lane, in the air, or on the target.
function ballAt(r: RampRollResult, angle: number, ms: number, w: number, h: number): BallDraw | null {
  const hot = r.perk === 'hot';
  const big = r.perk === 'big' ? 1.25 : 1;
  const xh = 0.5 + (angle / 100) * HOP_SPREAD;
  if (r.landing.outcome === 'short') {
    const k = ms / (UP_MS * 1.6);
    const y = k < 0.55 ? 0.95 - (0.7 * k) / 0.55 : 0.25 + (0.7 * (k - 0.55)) / 0.45;
    return { lane: [0.5 + (xh - 0.5) * Math.min(1, k * 1.4), clamp(y, 0, 0.95)], hot, size: big };
  }
  if (ms < UP_MS) {
    const k = ms / UP_MS;
    return { lane: [0.5 + (xh - 0.5) * k, 0.95 - 0.93 * k], hot, size: big };
  }
  // In the air: from the hop to where it hits the target, as screen points.
  const v = rampView(w, h);
  const from = R(v, xh, 0.02);
  const firstV = r.landing.outcome === 'over' ? 1.02 : r.landing.outcome === 'bounce' ? Math.min(1, r.landing.v + 0.25) : r.landing.v;
  const hit = T(v, r.landing.u, firstV);
  if (ms < UP_MS + FLY_MS) {
    const k = (ms - UP_MS) / FLY_MS;
    const x = from.x + (hit.x - from.x) * k;
    const y = from.y + (hit.y - from.y) * k - Math.sin(Math.PI * k) * 40;
    // Back to target numbers so RampArt draws it.
    const tv = rampView(w, h);
    const base = T(tv, 0, 0);
    const one = T(tv, 1, 1);
    return { target: [(x - base.x) / (one.x - base.x), (y - base.y) / (one.y - base.y)], hot, size: 1.3 * big - 0.4 * k };
  }
  const k = clamp((ms - UP_MS - FLY_MS) / SETTLE_MS, 0, 1);
  const vNow = firstV + (r.landing.v - firstV) * Math.min(1, k * 1.6);
  if (r.ring === 0) return { target: [r.landing.u + Math.sign(r.landing.u || 1) * k * 0.3, vNow - k * 0.4], hot, size: 0.9 * (1 - k) };
  return { target: [r.landing.u, vNow], hot, size: k < 0.6 ? 0.9 * big : 0.9 * big * (1 - (k - 0.6) / 0.4) };
}

export function RampRollScreen({ challengeId, onBack, onOpenPrizes }: { challengeId: string; onBack: () => void; onOpenPrizes: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { sw: swCtx } = useStepsWord();
  const [s, setS] = useState<RampState | null>(null);
  // The leaderboard over the game (GameBoardSheet).
  const [boardOpen, setBoardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setModeState] = useState<RampMode>('flick');
  const [perk, setPerk] = useState<RampPerk | null>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [t0, setT0] = useState(0);
  const [now, setNow] = useState(0);
  const [aim, setAim] = useState(0);
  const [roll, setRoll] = useState<RampRollResult | null>(null);
  const [rollAngle, setRollAngle] = useState(0);
  const [rollSpeed, setRollSpeed] = useState(0);
  const [in3D, setIn3D] = useState(HAS_3D);
  const howTo = useHowToPlay(RAMP_HOW_TO);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [rollAt, setRollAt] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const busy = useRef(false);
  const pending = useRef<RampState | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY)
      .then((m) => (m === 'flick' || m === 'meters') && setModeState(m))
      .catch(() => {});
    if (!HAS_3D) return;
    AsyncStorage.getItem(VIEW_KEY)
      .then((v) => v === '0' && setIn3D(false))
      .catch(() => {});
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, []);
  const look3D = useMemo(() => houndLookOf(kennel), [kennel]);
  const Three = in3D ? ramp3D() : null;
  const flip3D = () => {
    if (phase !== 'ready') return;
    const next = !in3D;
    setIn3D(next);
    AsyncStorage.setItem(VIEW_KEY, next ? '1' : '0').catch(() => {});
  };
  // How long a replay runs: in 3D it rolls at the flick's speed.
  const replayLen = (r: RampRollResult) => (Three ? ramp3DTimes(r, rollAngle, rollSpeed).total : replayMs(r));
  const setMode = (m: RampMode) => {
    setModeState(m);
    setPhase('ready');
    AsyncStorage.setItem(MODE_KEY, m).catch(() => {});
  };

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      setS(await getRampState(challengeId, steps));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Ramp Roll.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    load();
  }, [load]);

  // The frame clock, only while something moves; it stops when it's done.
  useEffect(() => {
    let until = 0;
    if (phase === 'aim' || phase === 'power') until = Infinity;
    else if (phase === 'rolling' && roll) until = rollAt + replayLen(roll);
    else if (phase === 'result' && roll) until = rollAt + replayLen(roll) + RESULT_MS;
    if (Date.now() >= until) return;
    let raf = 0;
    const tick = () => {
      const t = Date.now();
      setNow(Math.min(t, until));
      if (t < until) raf = requestAnimationFrame(tick);
      else if (phase === 'rolling') {
        if (pending.current) setS(pending.current);
        pending.current = null;
        setPhase('result');
      }
      else if (phase === 'result') setPhase('ready');
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, roll, rollAt]);

  const game = s?.next.game ?? null;
  const locked = !!s && game != null && game > s.gamesOpen;
  const canRoll = !!s && s.joined && !s.over && s.started && !s.next.done && !locked && !s.reason;

  // A perk you armed that's no longer there (used, or a new game) drops off.
  useEffect(() => {
    if (perk && s && !s.perks[perk]) setPerk(null);
  }, [s, perk]);

  const send = async (angle: number, speed: number, m: RampMode) => {
    if (!s || busy.current || !canRoll) return;
    busy.current = true;
    setPhase('waiting');
    buzz('light');
    try {
      const r = await rampRoll(challengeId, angle, speed, perk, m);
      setRoll(r);
      setRollAngle(angle);
      setRollSpeed(speed);
      setRollAt(Date.now());
      setNow(Date.now());
      setPhase('rolling');
      // The new state waits for the replay: the score sheet shouldn't give it away.
      pending.current = r.state;
      setPerk(null);
      buzz(r.ring >= 50 ? 'success' : 'light');
    } catch (e) {
      Alert.alert('That ball didn’t go', e instanceof Error ? e.message : 'Try again.');
      setPhase('ready');
      load();
    } finally {
      busy.current = false;
    }
  };

  // On the lane: grab the ball and flick it up (FlickSurface; Steve wanted
  // his finger on the game itself).
  const ready = phase === 'ready' && canRoll && mode === 'flick';
  const [holding, setHolding] = useState(false);
  // Read on the lane through the view that draws it, so the ball crosses
  // the hop where your line does; the line shows while you drag: up the
  // lane to the hop, then the column of the target it lands in (how high
  // is the flick's speed).
  const view = useMemo(() => (size.w > 0 ? rampView(size.w, size.h) : null), [size.w, size.h]);
  // In 3D, through the camera at the lane (ramp3dGeom.ts).
  const view3D = useMemo(() => (size.w > 0 && Three ? ramp3DProjector(size.w, size.h) : null), [size.w, size.h, Three]);
  const flick3D = (local: { x: number; y: number; t: number }[]) => {
    if (!view3D || local.length < 2) return null;
    const a = local[0];
    const b = local[local.length - 1];
    if (b.y - a.y > -30 || Math.hypot(b.x - a.x, b.y - a.y) < 40) return null;
    const angle = flick3DAngle(local, view3D);
    return angle == null ? null : { angle, speed: flickSpeed(local) };
  };
  const onFlick = (_page: { x: number; y: number; t: number }[], local: { x: number; y: number; t: number }[]) => {
    const r = view3D ? flick3D(local) : flickToRoll(local, view ?? undefined);
    if (r) send(r.angle, r.speed, 'flick');
  };
  // The live landing marker (Dec 2026; Steve: "the game mechanics doesn't
  // match my angle"): while you drag, the ball's path up the lane, over the
  // hop and onto the board, and a marker where it lands, from the server's
  // own rule (rampAim, ramp_land before its wobble; the ellipse is the
  // wobble). Swipe harder and it climbs the board; angle it and it slides
  // across; let go when it's on the ring you want. Worked out once a move.
  const aimRing = useRef<number | null>(null);
  const aimMemo = useRef<{ key: string; v: { path: { x: number; y: number }[]; target: FlickTarget; ring: number } | null } | null>(null);
  const aimOf = (local: { x: number; y: number; t: number }[]) => {
    const last = local[local.length - 1];
    const key = `${local.length}:${last?.t ?? 0}`;
    if (aimMemo.current?.key === key) return aimMemo.current.v;
    let v: { path: { x: number; y: number }[]; target: FlickTarget; ring: number } | null = null;
    const big = perk === 'big';
    const hot = perk === 'hot';
    const colorOf = (ring: number, outcome: string) =>
      outcome === 'short' || ring === 0 ? '#ff5a5a' : ring === 100 ? '#ffffff' : (RINGS[RING_VALUES.indexOf(ring)]?.color ?? '#ffd23f');
    if (view3D) {
      const r = flick3D(local);
      const a = r ? aim3D(r.angle, r.speed, big, view3D) : null;
      if (a) v = { path: a.path, target: { x: a.at.x, y: a.at.y, rx: a.rx, ry: a.ry, label: aimLabel(a, hot), color: colorOf(a.ring, a.outcome) }, ring: a.ring };
    } else if (view) {
      const r = flickToRoll(local, view);
      if (r && r.hopX != null) {
        const a = rampAim(r.angle, r.speed, big);
        const xh = 0.5 + (r.angle / 100) * HOP_SPREAD;
        const w = big ? 0.75 : 1;
        const at = a.outcome === 'short' ? R(view, xh * 0.5 + 0.25, 0.5) : T(view, a.u, a.v);
        const pu = T(view, a.u + NOISE.u * w, a.v);
        const pv = T(view, a.u, a.v + NOISE.v * w);
        const path = a.outcome === 'short' ? [R(view, 0.5, 0.95), at] : [R(view, 0.5, 0.95), R(view, xh, 0.02), at];
        v = {
          path,
          target: {
            x: at.x,
            y: at.y,
            rx: a.outcome === 'short' ? 14 : Math.max(10, Math.hypot(pu.x - at.x, pu.y - at.y)),
            ry: a.outcome === 'short' ? 8 : Math.max(6, Math.hypot(pv.x - at.x, pv.y - at.y)),
            label: aimLabel(a, hot),
            color: colorOf(a.ring, a.outcome),
          },
          ring: a.ring,
        };
      }
    }
    aimMemo.current = { key, v };
    aimRing.current = v ? v.ring : null;
    return v;
  };
  const flickPath = (local: { x: number; y: number; t: number }[]) => aimOf(local)?.path ?? null;
  const flickTarget = (local: { x: number; y: number; t: number }[]) => aimOf(local)?.target ?? null;

  const pressMeters = () => {
    if (!canRoll) return;
    if (phase === 'ready') {
      setT0(Date.now());
      setNow(Date.now());
      setPhase('aim');
    } else if (phase === 'aim') {
      setAim(aimAt(Date.now() - t0));
      setT0(Date.now());
      setPhase('power');
      buzz('light');
    } else if (phase === 'power') {
      send(aim, powerAt(Date.now() - t0), 'meters');
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - size.w) > 1 || Math.abs(height - size.h) > 1) setSize({ w: width, h: height });
  };

  // Every new game counts Move points (setup turns it on).
  const sw = s?.counts === 'move' ? 'Move points' : swCtx;

  if (!s) {
    return (
      <SafeAreaView style={styles.root}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />}
      </SafeAreaView>
    );
  }

  const playing = (phase === 'rolling' || phase === 'result') && roll;
  const ms = playing ? Math.min(now - rollAt, replayLen(roll)) : 0;
  // What the 3D cabinet shows (read each frame by the world).
  const view3DNow = (): RampView => ({
    holding,
    perk,
    aimRing: holding ? aimRing.current : null,
    play: playing && roll ? { roll, angle: rollAngle, speed: rollSpeed, perk: roll.perk, at: rollAt } : null,
    lit: phase === 'result' && roll && roll.ring > 0 ? roll.ring : null,
    score: shownScore,
    ballNo: s.next.done ? null : s.next.ball,
  });
  const ball: BallDraw | null =
    playing && size.w > 0 ? ballAt(roll, rollAngle, ms, size.w, size.h) : holding ? null : phase === 'ready' || phase === 'aim' || phase === 'power' ? { lane: [0.5, 0.95], hot: perk === 'hot', size: perk === 'big' ? 1.25 : 1 } : null;
  // The game on show: the one being played, or the last one once the day's done.
  const shownGame = s.next.done ? s.games[s.games.length - 1] : s.games.find((g) => g.game === game);
  const shownNo = shownGame?.game ?? game ?? 1;
  const shownScore = shownGame?.score ?? 0;
  const flash = phase === 'result' && roll && roll.ring >= 50 ? (roll.perk === 'hot' ? `${roll.ring} × 2 = ${roll.points}!` : `${roll.ring}!`) : null;
  const banner = phase === 'result' && roll ? `${rampLine(roll)}${roll.coins > 0 ? ` · +${roll.coins} Paw Coins` : ''}` : null;

  const waitLine = !s.joined
    ? 'Join Ramp Roll to play.'
    : s.reason
      ? s.reason
      : s.next.done
        ? `That’s all three games. Your best today: ${s.todayScore}.`
        : locked && game != null
          ? `Game ${game} opens at ${((game - 1) * 1500).toLocaleString()} ${sw}`
          : null;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header styles={styles} colors={colors} onBack={onBack} in3D={!!Three} onFlip3D={ramp3D() ? flip3D : undefined} />
      <View style={styles.strip}>
        <Text style={styles.small}>
          Day {s.dayNo} of {s.days} · best today {s.todayScore}
        </Text>
        <BoardButton onPress={() => setBoardOpen(true)}>
          <Text style={styles.stripBold}>
            {s.total.toLocaleString()} pts{s.rank ? ` · ${ordinal(s.rank)} of ${s.players}` : ''}
          </Text>
        </BoardButton>
        <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="ramp" challengeId={challengeId} title="Ramp Roll" refreshKey={s.total} />
      </View>
      <View style={styles.balls}>
        {Array.from({ length: 9 }, (_, i) => i + 1).map((n) => {
          const b = shownGame?.balls.find((x) => x.ball === n);
          const now_ = !s.next.done && s.next.game === shownNo && s.next.ball === n;
          return (
            <View key={n} style={[styles.ballCell, b ? (b.ring === 100 || b.points >= 100 ? styles.ballBig : styles.ballDone) : now_ ? styles.ballNow : null]}>
              <Text style={styles.ballText}>{b ? b.points : ''}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.lane} onLayout={onLayout}>
        {size.w > 0 && Three ? (
          <Three w={size.w} h={size.h} look={look3D} view={view3DNow} />
        ) : size.w > 0 && (
          <RampArt
            w={size.w}
            h={size.h}
            ball={ball}
            lit={phase === 'result' && roll ? roll.ring : null}
            score={shownScore}
            ballNo={s.next.done ? null : s.next.ball}
            flash={flash}
          />
        )}
        <FlickSurface
          enabled={ready}
          onFlick={onFlick}
          path={flickPath}
          target={flickTarget}
          onDragging={(on) => {
            if (!on) aimRing.current = null;
            setHolding(on);
          }}
          ballColor={perk === 'hot' ? '#ff7a2f' : '#c98a4a'}
          ballRadius={perk === 'big' ? 18 : 14}
          hint={`Flick it up: the marker shows where it lands · ball ${s.next.ball ?? 1} of 9`}
        />
        {banner && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{banner}</Text>
          </View>
        )}
        {phase === 'ready' && !howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', left: 10, top: 10 }} />}
        {phase === 'ready' && howTo.open && <HowToPlayCard guide={RAMP_HOW_TO} onClose={howTo.close} />}
      </View>

      {/* One row under the lane (Dec 2026; Steve: "it's really hard to see"):
          Flick or Meters, the perks and the coins, so the lane gets the room. */}
      <View style={styles.controls}>
        <View style={[styles.row, { flexWrap: 'wrap', rowGap: 6 }]}>
          <View style={styles.seg}>
            {(['flick', 'meters'] as const).map((m) => (
              <Pressable key={m} onPress={() => setMode(m)} style={[styles.segBtn, mode === m && styles.segOn]} accessibilityRole="button" accessibilityLabel={m === 'flick' ? 'Roll with a flick' : 'Roll with the meters'} accessibilityState={{ selected: mode === m }}>
                <Text style={[styles.segText, mode === m && styles.segTextOn]}>{m === 'flick' ? 'Flick' : 'Meters'}</Text>
              </Pressable>
            ))}
          </View>
          {s.perks.hot && canRoll && (
            <Pressable onPress={() => setPerk(perk === 'hot' ? null : 'hot')} style={[styles.perk, perk === 'hot' && styles.perkHot]} accessibilityRole="button" accessibilityState={{ selected: perk === 'hot' }}>
              <Text style={[styles.perkText, perk === 'hot' && { color: '#fff' }]}>Hot ball ×2{perk === 'hot' ? ' · on' : ''}</Text>
            </Pressable>
          )}
          {s.perks.big && canRoll && (
            <Pressable onPress={() => setPerk(perk === 'big' ? null : 'big')} style={[styles.perk, perk === 'big' && styles.perkBig]} accessibilityRole="button" accessibilityState={{ selected: perk === 'big' }}>
              <Text style={[styles.perkText, perk === 'big' && { color: '#fff' }]}>Big ball{perk === 'big' ? ' · on' : ''}</Text>
            </Pressable>
          )}
          <Pressable onPress={onOpenPrizes} style={styles.coins} accessibilityRole="button" accessibilityLabel={`${s.wallet} Paw Coins. Open the Prize Counter`}>
            <CoinsIcon size={16} color="#7a4d00" weight="fill" />
            <Text style={styles.coinsText}>{s.wallet.toLocaleString()}</Text>
          </Pressable>
        </View>
        <Text style={styles.note}>
          Game {Math.min(shownNo, 3)} · {s.gamesOpen} of 3 open
          {s.nextGameAt != null ? ` · ${Math.max(0, s.nextGameAt - s.points).toLocaleString()} more ${sw} opens the next` : ''}
        </Text>
      </View>

      <View style={styles.bottom}>
        {waitLine ? (
          <View style={[styles.pad, styles.padOff]}>
            {locked && <LockSimpleIcon size={22} color={withAlpha(colors.text, 0.5)} />}
            <Text style={styles.waitText}>{waitLine}</Text>
          </View>
        ) : mode === 'flick' ? null : (
          <View style={{ gap: 8 }}>
            <Meter label="Aim" value={phase === 'aim' ? aimAt(now - t0) : phase === 'ready' ? null : aim} min={-100} max={100} ticks={[-77, 0, 77]} styles={styles} colors={colors} />
            <Meter label="Power" value={phase === 'power' ? powerAt(now - t0) : null} min={0} max={100} green={[49, 61]} ticks={[83]} styles={styles} colors={colors} />
            <Pressable
              onPress={pressMeters}
              disabled={!(phase === 'ready' || phase === 'aim' || phase === 'power')}
              style={[styles.button, !(phase === 'ready' || phase === 'aim' || phase === 'power') && { opacity: 0.5 }]}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>
                {phase === 'ready' ? `Roll ball ${s.next.ball}` : phase === 'aim' ? 'Stop the aim' : phase === 'power' ? 'Stop the power' : 'Rolling…'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

function Meter({ label, value, min, max, green, ticks, styles, colors }: { label: string; value: number | null; min: number; max: number; green?: [number, number]; ticks?: number[]; styles: Styles; colors: Palette }) {
  const pct = (v: number) => `${((v - min) / (max - min)) * 100}%` as const;
  return (
    <View style={styles.meterRow}>
      <Text style={styles.meterLabel}>{label}</Text>
      <View style={styles.meter}>
        {green && <View style={[styles.meterGreen, { left: pct(green[0]), width: `${((green[1] - green[0]) / (max - min)) * 100}%` }]} />}
        {(ticks ?? []).map((t) => (
          <View key={t} style={[styles.meterTick, { left: pct(t) }]} />
        ))}
        {value != null && <View style={[styles.needle, { left: pct(value), backgroundColor: colors.text }]} />}
      </View>
    </View>
  );
}

function Header({ styles, colors, onBack, in3D, onFlip3D }: { styles: Styles; colors: Palette; onBack: () => void; in3D?: boolean; onFlip3D?: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>Ramp Roll</Text>
      {onFlip3D && (
        <Pressable
          onPress={onFlip3D}
          style={[styles.toggle, in3D && styles.toggleOn]}
          accessibilityRole="switch"
          accessibilityState={{ checked: !!in3D }}
          accessibilityLabel="3D"
          hitSlop={6}
        >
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
    strip: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface },
    stripBold: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.65), textAlign: 'center' },
    balls: { flexDirection: 'row', gap: 4, marginHorizontal: 12, marginTop: 8 },
    ballCell: { flex: 1, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    ballDone: { backgroundColor: colors.surface },
    ballBig: { backgroundColor: '#ffd24a' },
    ballNow: { backgroundColor: withAlpha(colors.accent, 0.18), borderWidth: 2, borderColor: colors.accent },
    ballText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    lane: { flex: 1, marginTop: 8, overflow: 'hidden' },
    banner: { position: 'absolute', alignSelf: 'center', bottom: '22%', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 14, backgroundColor: colors.accent },
    bannerText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 18, textAlign: 'center' },
    controls: { paddingHorizontal: 12, paddingTop: 8, gap: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    seg: { flexDirection: 'row', gap: 3, padding: 3, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.08) },
    segBtn: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 8 },
    segOn: { backgroundColor: colors.surface },
    segText: { fontSize: 13.5, color: colors.text },
    segTextOn: { fontFamily: font.headingSemibold, color: colors.accentActive },
    coins: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#fff4d6' },
    coinsText: { fontFamily: font.headingSemibold, fontSize: 14, color: '#7a4d00' },
    perk: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.08) },
    perkHot: { backgroundColor: '#ff7a2f' },
    perkBig: { backgroundColor: colors.accent },
    perkText: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text },
    bottom: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
    pad: { minHeight: 104, borderRadius: 20, borderWidth: 2, borderStyle: 'dashed', borderColor: withAlpha(colors.accent, 0.55), backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18 },
    padOff: { opacity: 0.6, justifyContent: 'center' },
    strip2: { minHeight: 64, borderRadius: 16, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
    padBall: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#c98a4a', alignItems: 'center', justifyContent: 'center' },
    padTitle: { fontFamily: font.headingSemibold, fontSize: 15.5, color: colors.text },
    waitText: { flexShrink: 1, fontSize: 14.5, color: colors.text, textAlign: 'center' },
    meterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    meterLabel: { width: 48, fontSize: 13.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    meter: { flex: 1, height: 16, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.12) },
    meterGreen: { position: 'absolute', top: 0, bottom: 0, backgroundColor: withAlpha(colors.green, 0.55) },
    meterTick: { position: 'absolute', top: 2, bottom: 2, width: 2, marginLeft: -1, backgroundColor: withAlpha(colors.text, 0.35) },
    needle: { position: 'absolute', top: -3, width: 4, height: 22, marginLeft: -2, borderRadius: 2 },
    button: { minHeight: 52, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 17 },
  });
}
