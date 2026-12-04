import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, type LayoutChangeEvent, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrowLeftIcon, ArrowUpIcon, LockSimpleIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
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
import { buzz } from '../celebrate/feedback';
import { recordSponsorViews, sponsorColor } from '../challenges/globalChallenges';

// Kennel Lanes (0313), at the line: the day's score sheet, the lane seen
// from behind your hound (LaneArt, through perspective.ts), and, pinned at
// the bottom, the swipe pad (or the meters). Drag across the lane, or tap
// the arrows, to move along the line; swipe up to roll. The server rolls
// it (lanes_roll) and the lane plays it back: down the lane, the hook, the
// pins. The lane never scrolls away and the pad stays put (Steve's rule).

type Phase = 'ready' | 'aim' | 'speed' | 'waiting' | 'rolling' | 'result';

const MODE_KEY = 'hound.lanes.rollWith';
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
  const [error, setError] = useState<string | null>(null);
  const [mode, setModeState] = useState<RollMode>('swipe');
  const [board, setBoardState] = useState(20);
  const [hook, setHook] = useState(55);
  const [phase, setPhase] = useState<Phase>('ready');
  const [t0, setT0] = useState(0);
  const [now, setNow] = useState(0);
  const [aim, setAim] = useState(0);
  const [roll, setRoll] = useState<LanesRollResult | null>(null);
  const [rollAt, setRollAt] = useState(0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const busy = useRef(false);
  const pending = useRef<LanesState | null>(null);

  useEffect(() => {
    AsyncStorage.multiGet([MODE_KEY, BOARD_KEY])
      .then(([[, m], [, b]]) => {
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
  const setBoard = useCallback((b: number) => {
    const n = clamp(Math.round(b), 5, 35);
    setBoardState(n);
    AsyncStorage.setItem(BOARD_KEY, String(n)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => x.stepsToday)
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

  // The pad: a swipe up rolls.
  const points = useRef<SwipePoint[]>([]);
  const ready = phase === 'ready' && canRoll && mode === 'swipe';
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const sendRef = useRef(send);
  sendRef.current = send;
  const pad = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => readyRef.current,
        onMoveShouldSetPanResponder: () => readyRef.current,
        onPanResponderGrant: (e) => {
          points.current = [{ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, t: Date.now() }];
        },
        onPanResponderMove: (e) => {
          points.current.push({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, t: Date.now() });
        },
        onPanResponderRelease: (e) => {
          points.current.push({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, t: Date.now() });
          const r = swipeToRoll(points.current);
          if (r) sendRef.current(r.aim, r.speed, r.hook, 'swipe');
        },
      }),
    [],
  );

  // Across the lane: drag to move along the line.
  const dragFrom = useRef(20);
  const boardRef = useRef(board);
  boardRef.current = board;
  const lanePan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          dragFrom.current = boardRef.current;
        },
        onPanResponderMove: (_, g) => setBoard(dragFrom.current - g.dx / 9),
      }),
    [setBoard],
  );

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
        <Header styles={styles} colors={colors} onBack={onBack} />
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
      <Header styles={styles} colors={colors} onBack={onBack} />
      <View style={styles.strip}>
        <Text style={styles.small}>
          Day {s.dayNo} of {s.days} · today {s.game.score}
        </Text>
        <Text style={styles.stripBold}>
          {s.total.toLocaleString()} pts{s.rank ? ` · ${ordinal(s.rank)} of ${s.players}` : ''}
        </Text>
      </View>
      <ScoreSheet s={s} styles={styles} colors={colors} />

      <View style={styles.lane} onLayout={onLayout} {...lanePan.panHandlers}>
        {size.w > 0 && (
          <LaneArt
            w={size.w}
            h={size.h}
            board={board}
            standing={standing}
            moving={fr?.moving}
            ball={fr?.ball ?? null}
            pose={playing || phase === 'waiting' ? 'throw' : 'ready'}
            heavy={s.perks.heavy}
            guide={phase === 'ready' && canRoll}
            sign={roll?.strike && phase === 'result' ? 'STRIKE' : 'HOUND'}
            zoom={zoom}
            sponsor={s.sponsor ? { name: s.sponsor.name, color: sponsorColor({ name: s.sponsor.name, message: null, url: null, color: s.sponsor.color }) } : null}
            leader={s.leader}
          />
        )}
        {banner && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{banner}</Text>
          </View>
        )}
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
          <View
            style={[styles.pad, !ready && styles.padOff]}
            {...pad.panHandlers}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`Swipe up to roll frame ${frame}`}
          >
            <View style={styles.padBall}>
              <ArrowUpIcon size={26} color="#fff" weight="bold" />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.padTitle}>{phase === 'ready' ? `Swipe up to roll · frame ${frame}` : 'Rolling…'}</Text>
              <Text style={styles.small}>Aim: the way you swipe · Speed: how fast · Hook: curve it</Text>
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

function Header({ styles, colors, onBack }: { styles: Styles; colors: Palette; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>Kennel Lanes</Text>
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
    padBall: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#3a2f7a', alignItems: 'center', justifyContent: 'center' },
    padTitle: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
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
