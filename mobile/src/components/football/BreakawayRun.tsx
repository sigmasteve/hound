import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { Text } from '../Text';
import { perspective } from '../perspective';
import { at, FieldArt, Football, ME, THEM, type FieldView } from './FootballArt';
import { useTheme } from '../../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../../theme/tokens';
import { buzz } from '../../celebrate/feedback';
import {
  applyInputs,
  canAddInput,
  LANES,
  LENGTH,
  MS_PER_YARD,
  runResultLine,
  startRun,
  stepTo,
  TD_BONUS,
  type BreakawayAction,
  type BreakawayField,
  type BreakawayInput,
  type BreakawayResult,
  type RunState,
  type RunTackler,
} from '../../challenges/breakaway';
import type { BkView } from '../../breakaway/useBkRun';
import { asBkView } from '../../breakaway/ppkRunView';
import type { Breakaway3DProps } from '../../breakaway/Breakaway3D';
import type { BkLook } from '../../breakaway/bkWorld';
import type { GolferPref } from '../../three/golferPref';

// Breakaway's run (the "Run" event of Punt, Pass & Kick): your hound takes
// the kickoff at its own 30 and runs at the day's 12 tacklers, seen from
// behind the runner in 2.5D (FootballArt's field, every point through
// project()), the camera following ~25 yards ahead. Go starts the clock:
// 1 yard every MS_PER_YARD. ◀ Juke / Juke ▶ (or a swipe on the field) move
// a lane, Spin beats anyone met in the next 2 yards, and stiff-arms go
// off on their own. The live engine (breakaway.ts) plays it yard by yard
// with the server's rules; at the end onDone gets the inputs to send and
// the phone's own result (the server's answer is the truth).

// Run yard 0 is your own 30 (field yard 40), so the end zone (LENGTH) is
// the far goal line, field yard 110.
const FIELD0 = 40;
const BEHIND = 2.5; // yards of field shown behind the runner
const AHEAD = 25; // and ahead
const FRAME_MS = 32; // ~30 frames a second is plenty for 150 ms a yard
const BURST_MS = 800; // a broken tackle's burst and word

const laneX = (lane: number) => (lane + 0.5) / LANES;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

type Phase = 'ready' | 'run' | 'over';
// In 3D, Breakaway's stadium draws this run (breakaway/ppkRunView.ts).

export function BreakawayRun({
  field,
  juice,
  spins,
  stiffArms,
  runNo,
  runsLeft,
  onDone,
  disabled = false,
  Three = null,
  look,
  golfer,
}: {
  field: BreakawayField;
  juice: number;
  spins: number;
  stiffArms: number;
  // This run's number today (1..), and the runs left today counting this one.
  runNo: number;
  runsLeft: number;
  // Called once, as the run ends: the inputs to send (football_run) and
  // what the phone made of them.
  onDone: (inputs: BreakawayInput[], local: BreakawayResult) => void;
  disabled?: boolean;
  // The 3D field (Breakaway3D, loaded by the screen on a 1.3.0 build), the
  // hound's look and who runs it back (the golfer pick); 2D without it.
  Three?: React.ComponentType<Breakaway3DProps> | null;
  look?: BkLook;
  golfer?: GolferPref;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const kit = useMemo(() => ({ juice, spins, stiffArms }), [juice, spins, stiffArms]);
  const [phase, setPhase] = useState<Phase>('ready');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [, setFrame] = useState(0);
  const run = useRef<RunState>(startRun(field, kit));
  const inputs = useRef<BreakawayInput[]>([]);
  const t0 = useRef(0);
  const endAt = useRef(0);
  // The runner's lane on screen, eased toward the real one.
  const shownLane = useRef<number>(run.current.lane);
  const lastFrame = useRef(0);
  // When each broken tackle happened (by tackler), for its burst.
  const breakAt = useRef<Record<number, number>>({});
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  // A new run (another field, kit or run number) starts over; keyed on
  // the contents, so a parent re-creating the same field doesn't.
  const setup = useRef({ field, kit });
  setup.current = { field, kit };
  const runKey = `${runNo}|${juice}|${spins}|${stiffArms}|${field.map((t) => `${t.y}.${t.lane}`).join(',')}`;
  const firstKey = useRef(runKey);
  useEffect(() => {
    if (firstKey.current === runKey) return;
    firstKey.current = runKey;
    run.current = startRun(setup.current.field, setup.current.kit);
    inputs.current = [];
    breakAt.current = {};
    shownLane.current = run.current.lane;
    setPhase('ready');
  }, [runKey]);

  const posNow = useCallback(() => {
    const s = run.current;
    if (phase === 'ready') return 0;
    if (s.end) {
      // A touchdown carries on into the end zone a little.
      const extra = s.end.end === 'td' ? Math.min(4, (Date.now() - endAt.current) / (MS_PER_YARD * 1.6)) : 0;
      return s.end.yards + extra;
    }
    return clamp((Date.now() - t0.current) / MS_PER_YARD, 0, Math.min(juice, LENGTH));
  }, [phase, juice]);

  const tick = useCallback(() => {
    const now = Date.now();
    const s = run.current;
    if (!s.end) {
      const reached = Math.floor((now - t0.current) / MS_PER_YARD);
      const n = stepTo(s, reached, inputs.current);
      if (n !== s) {
        n.tacklers.forEach((t, i) => {
          if (t.broken && !s.tacklers[i].broken) breakAt.current[i] = now;
        });
        if (n.broken.length > s.broken.length) buzz('light');
        run.current = n;
        if (n.end) {
          endAt.current = now;
          buzz(n.end.end === 'td' ? 'success' : 'warning');
          setPhase('over');
          doneRef.current([...inputs.current], n.end);
        }
      }
    }
    // Ease the runner across to its lane.
    const want = applyInputs(run.current, run.current.y, inputs.current).lane;
    const dt = Math.min(100, now - (lastFrame.current || now));
    lastFrame.current = now;
    shownLane.current += (want - shownLane.current) * Math.min(1, dt / 70);
    if (Math.abs(want - shownLane.current) < 0.01) shownLane.current = want;
    setFrame((f) => f + 1);
  }, []);

  // The clock: while running, and for a moment after the end (the tackle,
  // the touchdown's few steps into the end zone).
  useEffect(() => {
    if (phase === 'ready') return;
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (phase === 'over' && Date.now() - endAt.current > 1800) return;
      if (t - last < FRAME_MS) return;
      last = t;
      tick();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, tick]);

  const go = () => {
    if (disabled || phase !== 'ready') return;
    t0.current = Date.now();
    lastFrame.current = 0;
    buzz('light');
    setPhase('run');
  };

  const act = useCallback(
    (a: BreakawayAction) => {
      if (disabled || phase !== 'run' || run.current.end) return;
      const y = Math.floor((Date.now() - t0.current) / MS_PER_YARD);
      // A tap for a yard already played can't happen (the clock only moves
      // on), but keep it to the yard being run now or later.
      const yard = Math.max(y, run.current.y);
      if (!canAddInput(inputs.current, yard)) return;
      inputs.current.push({ y: yard, a });
      buzz('light');
      setFrame((f) => f + 1);
    },
    [disabled, phase],
  );
  const actRef = useRef(act);
  actRef.current = act;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderRelease: (_, g) => {
          if (g.dx > 24) actRef.current('R');
          else if (g.dx < -24) actRef.current('L');
        },
      }),
    [],
  );

  // What the 3D world reads every frame: this run in its view's shape.
  const live = useRef({ phase, posNow });
  live.current = { phase, posNow };
  const view3D = useCallback(
    (): BkView => asBkView(run.current, inputs.current, live.current.phase, live.current.posNow(), shownLane.current, breakAt.current, endAt.current),
    [],
  );

  const s = run.current;
  const pos = posNow();
  const pending = applyInputs(s, s.y, inputs.current);
  const spinsLeft = s.end ? s.spinsLeft : pending.spinsLeft;
  const spinUntil = s.end ? s.spinUntil : pending.spinUntil;
  const spinning = phase !== 'ready' && spinUntil >= 0 && pos >= spinUntil - 2 && pos < spinUntil + 0.6;
  const total = runNo - 1 + runsLeft;
  const yards = Math.floor(pos);
  const left = Math.max(0, juice - Math.min(pos, juice));
  const juiceShare = juice > 0 ? left / juice : 0;
  const end = s.end;
  const playing = phase === 'run' && !disabled;
  const now = Date.now();
  // The latest broken tackle's word, for a moment.
  let word: { text: string; key: number } | null = null;
  for (const [i, at0] of Object.entries(breakAt.current)) {
    const t = s.tacklers[Number(i)];
    if (t?.broken && now - at0 < BURST_MS && (!word || at0 > word.key)) word = { text: t.broken === 'spin' ? 'SPIN!' : 'STIFF-ARM!', key: at0 };
  }

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - size.w) > 0.5 || Math.abs(height - size.h) > 0.5) setSize({ w: width, h: height });
  };

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <View style={styles.topRow}>
          <Text style={styles.topText}>
            Run {runNo} of {total}
          </Text>
          <Text style={styles.topYards}>
            {Math.min(yards, LENGTH)} yds · TD at {LENGTH}
          </Text>
        </View>
        <View style={styles.juiceRow}>
          <Text style={styles.juiceLabel}>Juice</Text>
          <View style={styles.juiceBar} accessibilityRole="progressbar" accessibilityLabel={`Juice: ${Math.round(left)} yards left`}>
            <View style={[styles.juiceFill, { width: `${Math.round(juiceShare * 100)}%`, backgroundColor: juiceShare < 0.25 ? colors.amber : '#3fae52' }]} />
          </View>
          <Text style={styles.juiceNum}>{Math.round(left)} yds</Text>
        </View>
      </View>

      <View style={styles.field} onLayout={onLayout} {...pan.panHandlers}>
        {size.w > 0 && size.h > 0 && Three && look && (
          <Three w={size.w} h={size.h} look={look} golfer={golfer} view={view3D} />
        )}
        {size.w > 0 && size.h > 0 && !(Three && look) && (
          <RunScene
            w={size.w}
            h={size.h}
            pos={pos}
            runnerLane={shownLane.current}
            lane={s.lane}
            tacklers={s.tacklers}
            breakAt={breakAt.current}
            now={now}
            spinning={spinning}
            end={end}
            phase={phase}
          />
        )}
        {word && !end && (
          <View pointerEvents="none" style={styles.word}>
            <Text style={styles.wordText}>{word.text}</Text>
          </View>
        )}
        {phase === 'ready' && (
          <View pointerEvents="none" style={styles.hint}>
            <Text style={styles.hintText}>Tacklers slide toward you 3 yards out. Juke late, spin through, and stiff-arms go off on their own.</Text>
          </View>
        )}
        {end && (
          <View
            pointerEvents="none"
            // A touchdown's runner is far off in the end zone: the banner goes under it.
            style={[styles.banner, end.end === 'td' ? { backgroundColor: '#ffd24a', top: '52%' } : { backgroundColor: 'rgba(15,17,28,0.86)' }]}
          >
            <Text style={[styles.bannerText, end.end === 'td' && { color: '#161826' }]}>{runResultLine(end)}</Text>
            <Text style={[styles.bannerSub, end.end === 'td' && { color: '#161826' }]}>
              {end.end === 'td' ? `${LENGTH} yards + ${TD_BONUS} = ${end.score}` : `${end.score} points`}
              {end.broken.length ? ` · ${end.broken.length} broken tackle${end.broken.length === 1 ? '' : 's'}` : ''}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.pin}>
        {phase === 'ready' ? (
          <Pressable
            onPress={go}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`Go: start run ${runNo}`}
            style={({ pressed }) => [styles.go, disabled && styles.off, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.goText}>Go!</Text>
          </Pressable>
        ) : end ? (
          <View style={styles.resultBox}>
            <Text style={styles.resultText}>{runResultLine(end)}</Text>
          </View>
        ) : (
          <View style={styles.row}>
            <Btn label="◀ Juke" onPress={() => act('L')} enabled={playing} styles={styles} a11y="Juke left" />
            <Btn label={`Spin (${spinsLeft})`} onPress={() => act('S')} enabled={playing && spinsLeft > 0} styles={styles} a11y={`Spin, ${spinsLeft} left`} accent />
            <Btn label="Juke ▶" onPress={() => act('R')} enabled={playing} styles={styles} a11y="Juke right" />
          </View>
        )}
        <View style={styles.under}>
          <Text style={styles.underText}>
            {phase === 'ready' ? `Spins: ${spinsLeft} · ` : ''}Stiff-arms: {s.stiffLeft}
          </Text>
          <Text style={styles.underText}>{phase === 'ready' ? `Juice: ${juice} yds` : 'Swipe works too'}</Text>
        </View>
      </View>
    </View>
  );
}

function Btn({ label, onPress, enabled, styles, a11y, accent = false }: { label: string; onPress: () => void; enabled: boolean; styles: ReturnType<typeof makeStyles>; a11y: string; accent?: boolean }) {
  return (
    <Pressable
      // On press-in, so a move lands on the yard it was meant for. The
      // empty onPress matters: without one, react-native-web drops a quick
      // tap's press-in.
      onPressIn={onPress}
      onPress={() => {}}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [styles.btn, accent ? styles.btnAccent : styles.btnPlain, !enabled && styles.off, pressed && { opacity: 0.8 }]}
    >
      <Text style={[styles.btnText, accent && { color: '#161826' }]}>{label}</Text>
    </Pressable>
  );
}

// ── The scene ────────────────────────────────────────────────────────

function RunScene({
  w,
  h,
  pos,
  runnerLane,
  lane,
  tacklers,
  spinning,
  end,
  phase,
  breakAt,
  now,
}: {
  w: number;
  h: number;
  pos: number;
  runnerLane: number;
  // The runner's lane in the engine (runnerLane is eased toward it).
  lane: number;
  tacklers: RunTackler[];
  spinning: boolean;
  end: BreakawayResult | null;
  phase: Phase;
  breakAt: Record<number, number>;
  now: number;
}) {
  const v = useMemo(() => perspective(w, h, { stand: h * 0.15, gap: h * 0.012, near: 0, botW: w * 1.1, a: 0.3, b: 0.3 }), [w, h]);
  // The camera follows the runner until the end line (10 yards past the
  // goal line) is just in view, then stays: the last stretch runs away
  // from it, toward the posts.
  const cam = Math.min(pos, LENGTH + 13 - AHEAD);
  const f: FieldView = { v, from: FIELD0 + cam - BEHIND, to: FIELD0 + cam + AHEAD };
  // px per figure unit at s = 1.
  const unit = h / 230;
  const tackledBy = end?.end === 'tackled' ? tacklers.find((t) => t.y === end.yards && !t.broken && t.lane === lane) : undefined;

  type Item = { yard: number; node: React.ReactNode };
  const items: Item[] = [];
  const bursts: { i: number; x: number; how: 'spin' | 'stiff'; fade: number }[] = [];
  tacklers.forEach((t, i) => {
    const yard = FIELD0 + t.y;
    if (yard < f.from - 1 || yard > f.to) return;
    // Sliding across a lane as it reacts.
    const slide = t.reactedAt == null ? 1 : clamp((pos - t.reactedAt) / 1.1, 0, 1);
    let x = laneX(t.from + (t.lane - t.from) * slide);
    const since = pos - t.y;
    let fall = 0;
    if (t.broken && since > 0) {
      fall = clamp(since / 1.2, 0, 1);
      x += (x >= laneX(runnerLane) ? 1 : -1) * 0.1 * fall;
    }
    const p = at(f, yard, x);
    const k = p.s * unit;
    const age = breakAt[i] != null ? now - breakAt[i] : Infinity;
    if (t.broken && age < BURST_MS) bursts.push({ i, x: p.x, how: t.broken, fade: age / BURST_MS });
    items.push({
      yard,
      node: (
        <G key={`t${i}`}>
          <Player x={p.x} y={p.y} k={k} jersey={THEM} helmet="#e8e8e8" num={String(((i * 37) % 60) + 20)} fall={fall} arms={t === tackledBy ? 'wrap' : 'out'} lean={t === tackledBy ? 1 : 0} />
        </G>
      ),
    });
  });
  const ry = FIELD0 + pos;
  const rp = at(f, ry, laneX(runnerLane));
  const rk = rp.s * unit * 1.08;
  const stride = phase === 'run' || (end?.end === 'td' && pos < LENGTH + 4) ? Math.sin(pos * Math.PI * 1.6) : 0;
  items.push({
    yard: ry - 0.01,
    node: (
      <G key="me">
        {spinning && <Swirl x={rp.x} y={rp.y - 24 * rk} k={rk} turn={pos * 260} />}
        <Player x={rp.x} y={rp.y} k={rk} jersey={ME} helmet={ME} num="22" ball stride={stride} fall={end?.end === 'tackled' ? 0.8 : 0} arms={end?.end === 'td' ? 'up' : 'ball'} />
      </G>
    ),
  });
  items.sort((a, b) => b.yard - a.yard);

  // Faint lane guides on the turf, so the five lanes read at a glance.
  const guides = [1, 2, 3, 4].map((l) => {
    const a = at(f, Math.max(f.from, FIELD0 - 10), l / LANES);
    const b = at(f, Math.min(f.to, FIELD0 + LENGTH), l / LANES);
    return <Line key={l} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ffffff" strokeWidth={1} strokeDasharray="2 6" opacity={0.22} />;
  });

  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      <Rect x={0} y={0} width={w} height={h} fill="#2a6f37" />
      <FieldArt f={f} />
      {guides}
      {items.map((it) => it.node)}
      {/* Broken tackles on top: between the runner and the tackler, at the
          runner's shoulder. */}
      {bursts.map((b) => (
        <Burst key={`b${b.i}`} x={(rp.x + b.x) / 2} y={rp.y - 28 * rk} k={rk} how={b.how} fade={b.fade} />
      ))}
    </Svg>
  );
}

// A hound in pads: shadow (shrinking with distance, as k does), legs,
// jersey with a number, arms, head, ears and helmet. fall 0..1 tips it
// over (a broken tackle, or the runner brought down); stride swings the
// legs.
export function Player({
  x,
  y,
  k,
  jersey,
  helmet,
  num,
  ball = false,
  stride = 0,
  fall = 0,
  arms = 'out',
  lean = 0,
}: {
  x: number;
  y: number;
  k: number;
  jersey: string;
  helmet: string;
  num: string;
  ball?: boolean;
  stride?: number;
  fall?: number;
  arms?: 'out' | 'ball' | 'up' | 'wrap';
  lean?: number;
}) {
  const rot = fall * 75 + lean * -18;
  const legA = stride * 4 * k;
  const armY = y - 26 * k;
  return (
    <G opacity={ball ? 1 : 1 - fall * 0.35}>
      <Ellipse cx={x + 3 * k} cy={y} rx={14 * k} ry={4 * k} fill="#000" opacity={0.28} />
      <G transform={`rotate(${rot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})`}>
        <Rect x={x - 6 * k} y={y - 13 * k - Math.max(0, legA)} width={4.2 * k} height={12 * k} rx={2 * k} fill="#8a5a2b" />
        <Rect x={x + 1.8 * k} y={y - 13 * k - Math.max(0, -legA)} width={4.2 * k} height={12 * k} rx={2 * k} fill="#8a5a2b" />
        <Rect x={x - 7 * k} y={y - 14 * k} width={14 * k} height={5 * k} rx={2 * k} fill="#e9e9ed" />
        {arms === 'out' && (
          <>
            <Line x1={x - 9 * k} y1={armY} x2={x - 16 * k} y2={armY + 6 * k} stroke={jersey} strokeWidth={4.5 * k} strokeLinecap="round" />
            <Line x1={x + 9 * k} y1={armY} x2={x + 16 * k} y2={armY + 6 * k} stroke={jersey} strokeWidth={4.5 * k} strokeLinecap="round" />
          </>
        )}
        {arms === 'wrap' && (
          <>
            <Line x1={x - 9 * k} y1={armY} x2={x - 18 * k} y2={armY + 10 * k} stroke={jersey} strokeWidth={4.5 * k} strokeLinecap="round" />
            <Line x1={x + 9 * k} y1={armY} x2={x + 20 * k} y2={armY - 4 * k} stroke={jersey} strokeWidth={4.5 * k} strokeLinecap="round" />
          </>
        )}
        {arms === 'up' && (
          <>
            <Line x1={x - 9 * k} y1={armY} x2={x - 15 * k} y2={armY - 20 * k} stroke={jersey} strokeWidth={4.5 * k} strokeLinecap="round" />
            <Line x1={x + 9 * k} y1={armY} x2={x + 15 * k} y2={armY - 20 * k} stroke={jersey} strokeWidth={4.5 * k} strokeLinecap="round" />
          </>
        )}
        <Rect x={x - 10 * k} y={y - 31 * k} width={20 * k} height={19 * k} rx={6 * k} fill={jersey} />
        <SvgText x={x} y={y - 17 * k} fontSize={9 * k} fontFamily={font.headingSemibold} fontWeight="800" fill="#fff" textAnchor="middle">
          {num}
        </SvgText>
        <Ellipse cx={x - 9 * k} cy={y - 38 * k} rx={4 * k} ry={7 * k} fill="#6b4220" />
        <Ellipse cx={x + 9 * k} cy={y - 38 * k} rx={4 * k} ry={7 * k} fill="#6b4220" />
        <Circle cx={x} cy={y - 37 * k} r={9 * k} fill="#a8723f" />
        <Path d={`M${x - 9 * k},${y - 40 * k} a${9 * k} ${9 * k} 0 0 1 ${18 * k} 0 z`} fill={helmet} />
        <Circle cx={x} cy={y - 33 * k} r={2.4 * k} fill="#2a1a0e" />
        {ball && arms === 'ball' && (
          <>
            <Football x={x + 11 * k} y={y - 22 * k} size={k * 0.95} />
            <Line x1={x + 8 * k} y1={armY} x2={x + 14 * k} y2={armY + 7 * k} stroke={jersey} strokeWidth={4.5 * k} strokeLinecap="round" />
          </>
        )}
        {ball && arms === 'up' && <Football x={x + 15 * k} y={y - 49 * k} size={k * 0.95} rot={-60} />}
      </G>
    </G>
  );
}

// A broken tackle: a swirl for a spin, a burst for a stiff-arm, fading
// (the word is a chip over the field).
export function Burst({ x, y, k, how, fade }: { x: number; y: number; k: number; how: 'spin' | 'stiff'; fade: number }) {
  const o = 1 - fade;
  if (how === 'spin') {
    return (
      <G opacity={o}>
        <Swirl x={x} y={y + 6 * k} k={k * (1 + fade * 0.4)} turn={fade * 540} />
      </G>
    );
  }
  const r1 = 13 * k * (1 + fade * 0.7);
  const r2 = r1 * 0.5;
  const pts = Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 ? r2 : r1;
    const a = (i / 16) * Math.PI * 2;
    return `${(x + Math.cos(a) * r).toFixed(1)},${(y + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');
  return <Polygon points={pts} fill="#ffd24a" stroke="#ff6a13" strokeWidth={1.2} opacity={o} />;
}

export function Swirl({ x, y, k, turn }: { x: number; y: number; k: number; turn: number }) {
  const r = 22 * k;
  return (
    <G transform={`rotate(${(turn % 360).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})`}>
      <Path d={`M${x - r},${y} A${r} ${r * 0.55} 0 0 1 ${x + r},${y}`} stroke="#ffd24a" strokeWidth={2.4 * k} fill="none" strokeLinecap="round" opacity={0.9} />
      <Path d={`M${x + r * 0.8},${y + 3 * k} A${r * 0.8} ${r * 0.45} 0 0 1 ${x - r * 0.8},${y + 3 * k}`} stroke="#ffffff" strokeWidth={1.6 * k} fill="none" strokeLinecap="round" opacity={0.8} />
    </G>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, gap: 8 },
    top: { gap: 5 },
    topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    topText: { fontFamily: font.headingSemibold, fontSize: 13, color: withAlpha(colors.text, 0.75) },
    topYards: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    juiceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    juiceLabel: { fontFamily: font.headingSemibold, fontSize: 12, color: colors.text },
    juiceBar: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.12) },
    juiceFill: { height: '100%', borderRadius: 5 },
    juiceNum: { fontSize: 12, color: withAlpha(colors.text, 0.7), minWidth: 46, textAlign: 'right' },
    field: { flex: 1, minHeight: 240, borderRadius: 16, overflow: 'hidden', backgroundColor: '#2a6f37' },
    word: { position: 'absolute', alignSelf: 'center', top: '22%', backgroundColor: '#ffd24a', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5 },
    wordText: { fontFamily: font.headingSemibold, fontSize: 18, color: '#161826', letterSpacing: 0.5 },
    hint: { position: 'absolute', left: 12, right: 12, bottom: 12, backgroundColor: 'rgba(15,17,28,0.8)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
    hintText: { fontSize: 12.5, lineHeight: 17, color: '#ffffff', textAlign: 'center' },
    banner: { position: 'absolute', alignSelf: 'center', top: '24%', borderRadius: 14, paddingHorizontal: 18, paddingVertical: 10, alignItems: 'center' },
    bannerText: { fontFamily: font.headingSemibold, fontSize: 22, color: '#ffffff' },
    bannerSub: { fontSize: 12.5, color: '#e9e9ed', marginTop: 2 },
    pin: { gap: 6 },
    row: { flexDirection: 'row', gap: 8 },
    btn: { flex: 1, minHeight: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
    btnPlain: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.divider },
    btnAccent: { backgroundColor: colors.accent },
    btnText: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    off: { opacity: 0.45 },
    go: { minHeight: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
    goText: { fontFamily: font.headingSemibold, fontSize: 19, color: '#161826' },
    resultBox: { minHeight: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
    resultText: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    under: { flexDirection: 'row', justifyContent: 'space-between' },
    underText: { fontSize: 12, color: withAlpha(colors.text, 0.65) },
  });
}

