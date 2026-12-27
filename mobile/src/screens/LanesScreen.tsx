import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrowLeftIcon, ArrowUpIcon, LockSimpleIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { FlickSurface } from '../components/FlickSurface';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { LANES_HOW_TO } from '../components/lanes/howTo';
import { LaneArt, type MovingPin } from '../components/lanes/LaneArt';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { useStepsWord } from '../challenges/stepsWord';
import {
  FULL_RACK,
  PIN_SPOTS,
  getLanesState,
  laneX,
  lanesRoll,
  ordinal,
  rollLine,
  type LanesRollResult,
  type LanesState,
  type RollMode,
} from '../challenges/lanesApi';
import { swipeToRoll, type SwipePoint } from '../challenges/lanesSwipe';
import { lane2DProjector, lane3DProjector, lanePath } from '../challenges/lanesAim';
import { buzz, playSound } from '../celebrate/feedback';
import { HAS_3D } from '../health/nativeBuild';
import type { Lane3DProps, LaneLook } from '../components/lanes/Lane3D';
import { recordSponsorViews, sponsorColor } from '../challenges/globalChallenges';

// Kennel Lanes (0313), at the line: the day's score sheet, the lane seen
// from behind your hound (LaneArt, through perspective.ts), and, pinned at
// the bottom, how to roll (or the meters). Drag across the lane, or tap
// the arrows, to move along the line; swipe the ball up the lane to roll
// (FlickSurface: Steve wanted his finger on the game itself). The server rolls
// it (lanes_roll) and the lane plays it back: down the lane, the hook, the
// pins. The lane never scrolls away and the controls stay put (Steve's rule).

type Phase = 'ready' | 'aim' | 'speed' | 'waiting' | 'rolling' | 'result';

const MODE_KEY = 'hound.lanes.rollWith';
// The 3D lane (components/lanes/Lane3D.tsx), for everyone on a 1.3.0 build
// and the default there (Steve, Dec 2026: "turn on 3D bowling for everyone
// on 1.3.0"); the switch goes back to 2D, kept on the phone.
const VIEW_KEY = 'hound.lanes.3d';
// The 3D lane's look: Day (the default), Fun or Night, kept on the phone.
const LOOK_KEY = 'hound.lanes.3dLook';
const LOOKS: { id: LaneLook; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'fun', label: 'Fun' },
  { id: 'night', label: 'Night' },
];
const CAN_3D = HAS_3D;
let Lane3DView: React.ComponentType<Lane3DProps> | null = null;
function lane3D(): React.ComponentType<Lane3DProps> | null {
  if (!CAN_3D) return null;
  try {
    // Only now: three and React Three Fiber load with it.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Lane3DView) Lane3DView = require('../components/lanes/Lane3D').Lane3D as React.ComponentType<Lane3DProps>;
  } catch {
    return null;
  }
  return Lane3DView;
}
const BOARD_KEY = 'hound.lanes.board';
const LANE_MS = 1600;
// The pin deck in slow motion: 1 s of the server's physics is 3 s here.
const SLOW = 3000;
const RESULT_MS = 1500;
const AIM_MS = 1600;
const SPEED_MS = 1200;
const HOOKS = [
  { label: 'Straight', value: 0 },
  { label: 'Medium', value: 55 },
  { label: 'Big hook', value: 100 },
];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const aimAt = (ms: number) => Math.round(Math.sin((ms / AIM_MS) * Math.PI * 2) * 100);
const speedAt = (ms: number) => {
  const p = (ms / SPEED_MS) % 2;
  return Math.round((p <= 1 ? p : 2 - p) * 100);
};

// How long a roll's replay takes.
function replayMs(r: LanesRollResult): number {
  if (r.gutter) return LANE_MS * 1.1;
  const lastPin = r.pins.reduce((m, p) => Math.max(m, p.t), 0);
  return LANE_MS + Math.max(0.3, lastPin + 0.35) * SLOW;
}

// The replay at ms: where the ball is and the pins on the move.
function frameAt(r: LanesRollResult, ms: number): { ball: { x: number; y: number } | null; moving: MovingPin[] } {
  const l = r.lane;
  if (ms < LANE_MS || r.gutter) {
    const y = -10 + (770 * ms) / LANE_MS;
    if (r.gutter && l.gutterY != null && y >= l.gutterY) {
      const side = Math.sign(laneX(l, l.gutterY)) || 1;
      return y > 770 ? { ball: null, moving: [] } : { ball: { x: side * 22.9, y }, moving: [] };
    }
    return { ball: { x: laneX(l, Math.min(y, 712)), y: Math.min(y, 712) }, moving: [] };
  }
  const t = (ms - LANE_MS) / SLOW;
  // The ball through the deck: a point every 0.015 s of the server's run.
  const path = r.ballPath;
  let ball: { x: number; y: number } | null = null;
  if (path.length > 0) {
    const f = t / 0.015;
    const i = Math.floor(f);
    if (i < path.length - 1) {
      const a = path[i];
      const b = path[i + 1];
      const k = f - i;
      ball = { x: a[0] + (b[0] - a[0]) * k, y: 720 + a[1] + (b[1] - a[1]) * k };
    }
  }
  const moving: MovingPin[] = r.pins.map((p) => {
    const sp = PIN_SPOTS[p.p - 1];
    if (t < p.t) return { p: p.p, x: sp.x, y: sp.y, fall: 0, spin: 0 };
    const q = clamp((t - p.t) / 0.35, 0, 1);
    const e = 1 - (1 - q) * (1 - q);
    return { p: p.p, x: sp.x + (p.x - sp.x) * e, y: sp.y + (p.y - sp.y) * e, fall: clamp(q * 1.6, 0, 1), spin: p.x - sp.x };
  });
  return { ball, moving };
}

export function LanesScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { sw: swCtx } = useStepsWord();
  const [s, setS] = useState<LanesState | null>(null);
  // The leaderboard over the game (GameBoardSheet).
  const [boardOpen, setBoardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setModeState] = useState<RollMode>('swipe');
  const [board, setBoardState] = useState(20);
  const [hook, setHook] = useState(55);
  const [phase, setPhase] = useState<Phase>('ready');
  // How to play (0336's card): over the lane until it's closed.
  const howTo = useHowToPlay(LANES_HOW_TO);
  const [t0, setT0] = useState(0);
  const [now, setNow] = useState(0);
  const [aim, setAim] = useState(0);
  const [roll, setRoll] = useState<LanesRollResult | null>(null);
  const [rollAt, setRollAt] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [in3D, setIn3D] = useState(CAN_3D);
  const [look, setLook] = useState<LaneLook>('day');
  const busy = useRef(false);
  const pending = useRef<LanesState | null>(null);

  useEffect(() => {
    AsyncStorage.multiGet([MODE_KEY, BOARD_KEY, VIEW_KEY, LOOK_KEY])
      .then(([[, m], [, b], [, v], [, lk]]) => {
        if (CAN_3D && v === '0') setIn3D(false);
        if (lk === 'day' || lk === 'fun' || lk === 'night') setLook(lk);
        if (m === 'swipe' || m === 'meters') setModeState(m);
        const n = Number(b);
        if (n >= 5 && n <= 35) setBoardState(n);
      })
      .catch(() => {});
  }, []);
  const setMode = (m: RollMode) => {
    setModeState(m);
    setPhase('ready');
    AsyncStorage.setItem(MODE_KEY, m).catch(() => {});
  };
  const flip3D = () => {
    const next = !in3D;
    setIn3D(next);
    AsyncStorage.setItem(VIEW_KEY, next ? '1' : '0').catch(() => {});
  };
  const nextLook = () => {
    const i = LOOKS.findIndex((x) => x.id === look);
    const n = LOOKS[(i + 1) % LOOKS.length].id;
    setLook(n);
    AsyncStorage.setItem(LOOK_KEY, n).catch(() => {});
  };
  const setBoard = useCallback((b: number) => {
    const n = clamp(Math.round(b), 5, 35);
    setBoardState(n);
    AsyncStorage.setItem(BOARD_KEY, String(n)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      setS(await getLanesState(challengeId, steps));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the lanes.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    load();
  }, [load]);
  // The sponsor's on the lane: that's a view of its course boards.
  const sponsored = !!s?.sponsor;
  useEffect(() => {
    if (sponsored) recordSponsorViews(challengeId, ['course']);
  }, [sponsored, challengeId]);

  // The frame clock: the meters while they move, the replay until it ends,
  // then it stops (a loop that never ends keeps the phone too busy to tap).
  useEffect(() => {
    let until = 0;
    if (phase === 'aim' || phase === 'speed') until = Infinity;
    else if (phase === 'rolling' && roll) until = rollAt + replayMs(roll);
    else if (phase === 'result' && roll) until = rollAt + replayMs(roll) + RESULT_MS;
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

  const frame = s?.next.frame ?? null;
  const locked = !!s && frame != null && frame > s.framesOpen;
  const canRoll = !!s && s.joined && !s.over && s.started && !s.next.done && !locked && !s.reason;

  const send = async (a: number, sp: number, hk: number, m: RollMode) => {
    if (!s || busy.current || !canRoll) return;
    busy.current = true;
    setPhase('waiting');
    buzz('light');
    try {
      const r = await lanesRoll(challengeId, board, a, sp, hk, m);
      setRoll(r);
      setRollAt(Date.now());
      setNow(Date.now());
      setPhase('rolling');
      // The new state waits for the replay: the score sheet shouldn't give it away.
      pending.current = r.state;
      buzz(r.strike || r.spare ? 'success' : 'light');
    } catch (e) {
      Alert.alert('That ball didn’t go', e instanceof Error ? e.message : 'Try again.');
      setPhase('ready');
      load();
    } finally {
      busy.current = false;
    }
  };

  // The sounds of a roll (Steve, Dec 2026), timed to its replay: the ball
  // down the lane (or into the gutter), the pins as it gets there, bigger
  // the more go down, then the party horn for a strike or the pop for a
  // spare. Hound's sound setting turns them off (playSound checks it).
  useEffect(() => {
    if (!roll || !rollAt) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, f: () => void) => timers.push(setTimeout(f, Math.max(0, rollAt + ms - Date.now())));
    if (roll.gutter) {
      at(0, () => playSound('lanesGutter'));
    } else {
      at(0, () => playSound('lanesRoll'));
      const firstHit = roll.pins.reduce((m, p) => Math.min(m, p.t), Infinity);
      const hitMs = LANE_MS + (Number.isFinite(firstHit) ? firstHit * SLOW : 0);
      if (roll.count > 0) {
        at(hitMs, () => playSound(roll.count >= 10 || roll.strike ? 'lanesCrashBig' : roll.count >= 5 ? 'lanesCrashMid' : 'lanesCrashSmall'));
      }
      if (roll.strike) at(hitMs + 900, () => playSound('party'));
      else if (roll.spare) at(hitMs + 700, () => playSound('pop'));
    }
    return () => timers.forEach(clearTimeout);
  }, [roll, rollAt]);

  // On the lane: a swipe up rolls (the ball follows your finger), a drag
  // sideways moves you along the line (FlickSurface).
  const ready = phase === 'ready' && canRoll;
  const [holding, setHolding] = useState(false);
  const dragFrom = useRef(20);
  // The swipe is read on the lane through the view that draws it (lanesAim.ts),
  // so the ball finishes where your line reaches the pins, and its path
  // shows while you drag.
  const laneView = useMemo(
    () => (size.w > 0 ? (in3D && lane3D() ? lane3DProjector(board, size.w, size.h) : lane2DProjector(size.w, size.h)) : null),
    [in3D, board, size.w, size.h],
  );
  const onFlick = (_page: SwipePoint[], local: SwipePoint[]) => {
    const r = swipeToRoll(local, laneView ? { view: laneView, board } : undefined);
    if (r) send(r.aim, r.speed, r.hook, 'swipe');
  };
  const swipePath = (local: SwipePoint[]) => {
    if (!laneView) return null;
    const r = swipeToRoll(local, { view: laneView, board });
    if (!r || r.target == null) return null;
    const pts = lanePath(board, r.aim, r.speed, r.hook)
      .map((p) => laneView.toScreen(p.x, p.y))
      .filter((p): p is { x: number; y: number } => !!p);
    return pts.length > 1 ? pts : null;
  };

  // The meters: Start, stop the line, stop the speed.
  const pressMeters = () => {
    if (!canRoll) return;
    if (phase === 'ready') {
      setT0(Date.now());
      setNow(Date.now());
      setPhase('aim');
    } else if (phase === 'aim') {
      setAim(aimAt(Date.now() - t0));
      setT0(Date.now());
      setPhase('speed');
      buzz('light');
    } else if (phase === 'speed') {
      send(aim, speedAt(Date.now() - t0), hook, 'meters');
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
        <Header styles={styles} colors={colors} onBack={onBack} in3D={in3D} onFlip3D={CAN_3D ? flip3D : undefined} look={look} onNextLook={nextLook} />
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />}
      </SafeAreaView>
    );
  }

  // What the lane shows now.
  const playing = (phase === 'rolling' || phase === 'result') && roll;
  const ms = playing ? Math.min(now - rollAt, replayMs(roll)) : 0;
  const fr = playing ? frameAt(roll, ms) : null;
  // Every pin stands until the ball gets there; then the knocked ones move.
  const standing = playing
    ? ms < LANE_MS || roll.gutter
      ? roll.standing
      : roll.standing & ~roll.knocked
    : s.next.standing ?? (s.next.done ? 0 : FULL_RACK);
  // The camera pushes in on the pins as the ball gets there, and stays
  // through the result.
  const zoom = !playing || roll.gutter ? 0 : phase === 'result' ? 1 : clamp((ms - LANE_MS * 0.55) / (LANE_MS * 0.4), 0, 1);
  const banner = phase === 'result' && roll ? `${rollLine(roll)}${roll.strike || roll.spare ? '' : ` · frame ${roll.frame}`}` : null;

  const waitLine = !s.joined
    ? 'Join Kennel Lanes to bowl.'
    : s.reason
      ? s.reason
      : s.next.done
        ? `Today’s game: ${s.game.score}. Back tomorrow for the next one.`
        : locked && frame != null
          ? `Frame ${frame} opens at ${((frame - 3) * 1000).toLocaleString()} ${sw}`
          : null;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header styles={styles} colors={colors} onBack={onBack} in3D={in3D} onFlip3D={CAN_3D ? flip3D : undefined} look={look} onNextLook={nextLook} />
      <View style={styles.strip}>
        <Text style={styles.small}>
          Day {s.dayNo} of {s.days} · today {s.game.score}
        </Text>
        <BoardButton onPress={() => setBoardOpen(true)}>
          <Text style={styles.stripBold}>
            {s.total.toLocaleString()} pts{s.rank ? ` · ${ordinal(s.rank)} of ${s.players}` : ''}
          </Text>
        </BoardButton>
        <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="lanes" challengeId={challengeId} title="Kennel Lanes" refreshKey={s.total} />
      </View>
      <ScoreSheet s={s} styles={styles} colors={colors} />

      {/* In 3D the lane sits in a frame, like the score sheet over it (Steve:
          "borders around"; edge to edge, the bright looks ran into the screen). */}
      <View style={[styles.lane, in3D && styles.lane3D]} onLayout={onLayout}>
        {size.w > 0 && (
          <LaneView
            in3D={in3D}
            look={look}
            w={size.w}
            h={size.h}
            board={board}
            standing={standing}
            moving={fr?.moving}
            ball={fr?.ball ?? null}
            pose={playing || phase === 'waiting' ? 'throw' : 'ready'}
            heavy={s.perks.heavy}
            guide={phase === 'ready' && canRoll && !holding}
            sign={roll?.strike && phase === 'result' ? 'STRIKE' : 'HOUND'}
            zoom={zoom}
            sponsor={s.sponsor ? { name: s.sponsor.name, color: sponsorColor({ name: s.sponsor.name, message: null, url: null, color: s.sponsor.color }) } : null}
            leader={s.leader}
            hideBall={holding}
          />
        )}
        <FlickSurface
          enabled={ready}
          canFlick={mode === 'swipe'}
          onFlick={onFlick}
          path={swipePath}
          onSidewaysStart={() => {
            dragFrom.current = board;
          }}
          onSideways={(dx) => setBoard(dragFrom.current - dx / 9)}
          onDragging={setHolding}
          ballColor={s.perks.heavy ? '#1d1846' : '#3a2f7a'}
          hint={`Swipe the ball up the lane · frame ${frame}`}
        />
        {banner && (
          // In 3D the pins fill the middle: the result goes under them.
          <View style={[styles.banner, in3D && { top: '68%' }]}>
            <Text style={styles.bannerText}>{banner}</Text>
          </View>
        )}
        {phase === 'ready' && !howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', left: 10, top: 10 }} />}
        {phase === 'ready' && howTo.open && <HowToPlayCard guide={LANES_HOW_TO} onClose={howTo.close} />}
      </View>

      <View style={styles.controls}>
        <View style={styles.row}>
          <Text style={styles.small}>Roll with</Text>
          <View style={styles.seg}>
            {(['swipe', 'meters'] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => setMode(m)}
                style={[styles.segBtn, mode === m && styles.segOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: mode === m }}
              >
                <Text style={[styles.segText, mode === m && styles.segTextOn]}>{m === 'swipe' ? 'Swipe' : 'Meters'}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.boardChip}>
            <Pressable onPress={() => setBoard(board + 1)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Move left">
              <Text style={styles.arrow}>‹</Text>
            </Pressable>
            <Text style={styles.boardText}>Board {board}</Text>
            <Pressable onPress={() => setBoard(board - 1)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Move right">
              <Text style={styles.arrow}>›</Text>
            </Pressable>
          </View>
        </View>
        <Text style={styles.note}>
          {s.framesOpen} of 10 frames open
          {s.nextFrameAt != null ? ` · ${s.nextFrameAt.toLocaleString()} ${sw} opens the next` : ''}
          {s.perks.heavy ? ' · heavy ball' : ''}
          {s.perks.steady ? ' · steady hand' : ''}
        </Text>
      </View>

      <View style={styles.bottom}>
        {waitLine ? (
          <View style={[styles.pad, styles.padOff]}>
            {locked && <LockSimpleIcon size={22} color={withAlpha(colors.text, 0.5)} />}
            <Text style={styles.waitText}>{waitLine}</Text>
          </View>
        ) : mode === 'swipe' ? (
          <View style={[styles.strip2, !ready && styles.padOff]} accessible accessibilityLabel={`Swipe the ball up the lane to roll frame ${frame}`}>
            <View style={styles.padBall}>
              <ArrowUpIcon size={20} color="#fff" weight="bold" />
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.padTitle}>{phase === 'ready' ? `Swipe the ball up the lane · frame ${frame}` : 'Rolling…'}</Text>
              <Text style={styles.small}>Aim: the way you swipe · Speed: how fast · Hook: curve it · drag sideways to move</Text>
            </View>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <View style={styles.row}>
              {HOOKS.map((h) => (
                <Pressable
                  key={h.value}
                  onPress={() => phase === 'ready' && setHook(h.value)}
                  style={[styles.hookChip, hook === h.value && styles.segOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: hook === h.value }}
                >
                  <Text style={[styles.segText, hook === h.value && styles.segTextOn]}>{h.label}</Text>
                </Pressable>
              ))}
            </View>
            <Meter
              label="Line"
              value={phase === 'aim' ? aimAt(now - t0) : phase === 'ready' ? null : aim}
              min={-100}
              max={100}
              styles={styles}
              colors={colors}
            />
            <Meter
              label="Speed"
              value={phase === 'speed' ? speedAt(now - t0) : null}
              min={0}
              max={100}
              green={[40, 62]}
              styles={styles}
              colors={colors}
            />
            <Pressable
              onPress={pressMeters}
              disabled={!(phase === 'ready' || phase === 'aim' || phase === 'speed')}
              style={[styles.button, !(phase === 'ready' || phase === 'aim' || phase === 'speed') && { opacity: 0.5 }]}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>
                {phase === 'ready' ? `Bowl frame ${frame}` : phase === 'aim' ? 'Stop the line' : phase === 'speed' ? 'Stop the speed' : 'Rolling…'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

function Meter({ label, value, min, max, green, styles, colors }: { label: string; value: number | null; min: number; max: number; green?: [number, number]; styles: Styles; colors: Palette }) {
  const pct = (v: number) => `${((v - min) / (max - min)) * 100}%` as const;
  return (
    <View style={styles.meterRow}>
      <Text style={styles.meterLabel}>{label}</Text>
      <View style={styles.meter}>
        {green && <View style={[styles.meterGreen, { left: pct(green[0]), width: `${((green[1] - green[0]) / (max - min)) * 100}%` }]} />}
        <View style={[styles.meterMid, { left: pct((min + max) / 2) }]} />
        {value != null && <View style={[styles.needle, { left: pct(value), backgroundColor: colors.text }]} />}
      </View>
    </View>
  );
}

function ScoreSheet({ s, styles, colors }: { s: LanesState; styles: Styles; colors: Palette }) {
  const byF = new Map(s.game.frames.map((f) => [f.f, f]));
  return (
    <View style={styles.sheet}>
      {Array.from({ length: 10 }, (_, i) => i + 1).map((f) => {
        const fr = byF.get(f);
        const current = s.next.frame === f && !s.next.done;
        const shut = !fr && f > s.framesOpen;
        return (
          <View key={f} style={[styles.cell, current && styles.cellNow, shut && styles.cellShut, f === 10 && { borderRightWidth: 0 }]}>
            <View style={styles.cellTop}>
              <Text style={styles.cellN}>{f}</Text>
              <Text style={styles.cellMarks}>{fr ? fr.marks.join(' ') : ''}</Text>
            </View>
            <View style={styles.cellBottom}>
              {shut ? (
                <LockSimpleIcon size={12} color={withAlpha(colors.text, 0.45)} />
              ) : (
                <Text style={styles.cellCum}>{fr?.cum != null ? fr.cum : ''}</Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// The lane: the 3D one when it's on (and loads), else LaneArt; the same props.
function LaneView({ in3D, ...props }: Lane3DProps & { in3D: boolean; shirt?: string }) {
  const View3D = in3D ? lane3D() : null;
  return View3D ? <View3D {...props} /> : <LaneArt {...props} />;
}

function Header({
  styles,
  colors,
  onBack,
  in3D,
  onFlip3D,
  look,
  onNextLook,
}: {
  styles: Styles;
  colors: Palette;
  onBack: () => void;
  in3D?: boolean;
  // In 3D: the look (Day, Fun, Night), a tap for the next.
  look?: LaneLook;
  onNextLook?: () => void;
  // On a 1.3.0 build (CAN_3D): the 3D lane on or off.
  onFlip3D?: () => void;
}) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>Kennel Lanes</Text>
      {onFlip3D && in3D && onNextLook && (
        <Pressable
          onPress={onNextLook}
          hitSlop={6}
          style={styles.chip3D}
          accessibilityRole="button"
          accessibilityLabel={`The lane's look: ${LOOKS.find((x) => x.id === look)?.label}. Tap for the next`}
        >
          <Text style={styles.chip3DText}>{LOOKS.find((x) => x.id === look)?.label ?? 'Day'}</Text>
        </Pressable>
      )}
      {onFlip3D && (
        <Pressable
          onPress={onFlip3D}
          hitSlop={6}
          style={[styles.chip3D, in3D && { backgroundColor: colors.accent }]}
          accessibilityRole="switch"
          accessibilityState={{ checked: !!in3D }}
          accessibilityLabel="The lane in 3D"
        >
          <Text style={[styles.chip3DText, in3D && { color: '#fff' }]}>3D</Text>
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
    chip3D: { minWidth: 44, height: 32, marginRight: 8, borderRadius: 16, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.accent },
    chip3DText: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.accentActive },
    error: { padding: 20, color: colors.amber },
    strip: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface },
    stripBold: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    note: { fontSize: 12.5, color: withAlpha(colors.text, 0.65), textAlign: 'center' },
    sheet: { flexDirection: 'row', marginHorizontal: 12, marginTop: 8, borderRadius: 10, borderWidth: 1.5, borderColor: withAlpha(colors.text, 0.14), backgroundColor: colors.surface, overflow: 'hidden' },
    cell: { flex: 1, height: 46, borderRightWidth: 1, borderRightColor: withAlpha(colors.text, 0.1) },
    cellNow: { backgroundColor: withAlpha(colors.accent, 0.16), borderBottomWidth: 3, borderBottomColor: colors.accent },
    cellShut: { backgroundColor: withAlpha(colors.text, 0.05) },
    cellTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 3, height: 16 },
    cellN: { fontSize: 9, color: withAlpha(colors.text, 0.55) },
    cellMarks: { fontSize: 10.5, fontFamily: font.headingSemibold, color: colors.text },
    cellBottom: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    cellCum: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    lane: { flex: 1, marginTop: 8, overflow: 'hidden' },
    lane3D: { marginHorizontal: 12, borderRadius: 18, borderWidth: 2, borderColor: withAlpha(colors.accent, 0.6) },
    banner: { position: 'absolute', alignSelf: 'center', top: '42%', paddingVertical: 10, paddingHorizontal: 22, borderRadius: 14, backgroundColor: colors.accent },
    bannerText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 22 },
    controls: { paddingHorizontal: 12, paddingTop: 8, gap: 6 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    seg: { flexDirection: 'row', gap: 3, padding: 3, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.08) },
    segBtn: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 8 },
    segOn: { backgroundColor: colors.surface },
    segText: { fontSize: 13.5, color: colors.text },
    segTextOn: { fontFamily: font.headingSemibold, color: colors.accentActive },
    boardChip: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.surface },
    boardText: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text, minWidth: 64, textAlign: 'center' },
    arrow: { fontFamily: font.headingSemibold, fontSize: 20, color: colors.accentActive, paddingHorizontal: 4 },
    bottom: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
    pad: { minHeight: 104, borderRadius: 20, borderWidth: 2, borderStyle: 'dashed', borderColor: withAlpha(colors.accent, 0.55), backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18 },
    padOff: { opacity: 0.6, justifyContent: 'center' },
    strip2: { minHeight: 64, borderRadius: 16, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
    padBall: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#3a2f7a', alignItems: 'center', justifyContent: 'center' },
    padTitle: { fontFamily: font.headingSemibold, fontSize: 15.5, color: colors.text },
    waitText: { flexShrink: 1, fontSize: 14.5, color: colors.text, textAlign: 'center' },
    hookChip: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, backgroundColor: withAlpha(colors.text, 0.08) },
    meterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    meterLabel: { width: 48, fontSize: 13.5, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.7) },
    meter: { flex: 1, height: 16, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.12) },
    meterGreen: { position: 'absolute', top: 0, bottom: 0, backgroundColor: withAlpha(colors.green, 0.55) },
    meterMid: { position: 'absolute', top: 2, bottom: 2, width: 2, marginLeft: -1, backgroundColor: withAlpha(colors.text, 0.3) },
    needle: { position: 'absolute', top: -3, width: 4, height: 22, marginLeft: -2, borderRadius: 2 },
    button: { minHeight: 52, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 17 },
  });
}
