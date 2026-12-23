import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AirplaneTiltIcon, ArrowClockwiseIcon, ArrowCounterClockwiseIcon, ArrowLeftIcon, MapTrifoldIcon, CrosshairIcon, EyeIcon, XIcon } from 'phosphor-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { PUTT_HOW_TO } from '../puttPutt/howTo';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { HAS_3D } from '../health/nativeBuild';
import { openStoreForUpdate } from '../updates/versionGate';
import { useStepsWord } from '../challenges/stepsWord';
import { buzz, playSound } from '../celebrate/feedback';
import { getKennel, type Kennel } from '../kennel/kennelApi';
import { houndLookOf } from '../fetchTrail/houndLook';
import { ordinal } from '../challenges/lanesApi';
import * as WebBrowser from 'expo-web-browser';
import {
  getPuttState,
  holeWord,
  NOVELTY_LINES,
  puttDrop,
  puttRedo,
  puttStroke,
  THEME_NAMES,
  toParText,
  type PuttResult,
  type PuttState,
} from '../challenges/puttApi';
import { recordSponsorClick, recordSponsorViews } from '../challenges/globalChallenges';
import { PUTT_PARTY_HOW_TO } from '../puttPutt/howTo';
import type { PuttHandle, PuttPutt3DProps } from '../puttPutt/PuttPutt3D';
import type { FlyFeature, PuttView, PuttWorldEvent } from '../puttPutt/puttWorld';
import { GolferPicker } from '../components/GolferPicker';
import { useGolfer } from '../three/golferPref';

// Putt-Putt (0331), on the course in 3D: the hole the server sends, your
// hound by the ball. Drag back from anywhere, like a slingshot: the way the
// ball goes is the other way, and how far you pull is how hard (the dotted
// line and the bar say both). The server rolls it (putt_stroke) and the
// course plays the path back. ⟲ ⟳ turn the view round the ball, Look around
// shows the whole hole (a drag moves it, a pinch zooms, and nothing putts
// there), Back to the tee is +1. While you aim, a circle sits where your
// finger went down: let go in it and there's no putt.
//
// Each hole's first time on this phone starts with a flyover (Steve, Dec
// 2026: "when a new hole starts up, we need to be a fly over of sorts ... I
// just wanted to look around"): the whole hole, its special part, the cup,
// then back to the ball; a tap skips it and ✈ plays it again. The phone keeps
// which holes it has flown (FLOWN_KEY), so a game already running gets it
// on its next hole. The course never scrolls
// away and what you can do is pinned under it (Steve's rule).
//
// 3D only (HAS_3D, 1.3.0): Steve, Dec 2026, "I want this to be the
// incentive to upgrade to 1.3.0". Older builds see how to get it.
//
// The Party course (0446): a novelty hole says what's special as you reach
// it, and a sponsored Global has the sponsor on every hole and, after a putt
// that didn't drop, "Do over" through their page (2 a course).

type Phase = 'loading' | 'ready' | 'waiting' | 'rolling' | 'holed';

const PULL = 0.42; // a full-strength pull, as a share of the screen's width
// Let go within this many points of where the finger went down: no putt.
const CANCEL_PX = 44;
const FLOWN_KEY = (challengeId: string) => `hound.putt.flown.${challengeId}`;

// The flyover's words for a hole's special part.
const FEATURE_WORDS: Record<FlyFeature, [string, string]> = {
  doors: ['Doghouse doors', NOVELTY_LINES.doors],
  goalie: ['The goalie', NOVELTY_LINES.goalie],
  hydrant: ['The hydrant', NOVELTY_LINES.hydrant],
  bowls: ['Water bowls', NOVELTY_LINES.bowls],
  jump: ['The jump', NOVELTY_LINES.jump],
  tube: ['Bone tube', 'Roll it in gently: a hole in one'],
  belt: ['Leash belt', NOVELTY_LINES.belt],
  pins: ['The pins', NOVELTY_LINES.pins],
  pinball: ['Kickers', NOVELTY_LINES.pinball],
  windmill: ['The windmill', 'Time it between the blades'],
  tunnel: ['The tunnel', 'In one end and out the other'],
  water: ['Water', 'In the water is +1, back where you hit it'],
};

let Putt3D: React.ForwardRefExoticComponent<PuttPutt3DProps & React.RefAttributes<PuttHandle>> | null = null;
function putt3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Putt3D) Putt3D = require('../puttPutt/PuttPutt3D').PuttPutt3D;
  } catch {
    return null;
  }
  return Putt3D;
}

export function PuttPuttScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const health = useHealthProvider();
  const { sw } = useStepsWord();
  const [s, setS] = useState<PuttState | null>(null);
  // The leaderboard over the game (GameBoardSheet).
  const [boardOpen, setBoardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  // How to play (0336's card): over the course until it's closed.
  const howTo = useHowToPlay(s?.party ? PUTT_PARTY_HOW_TO : PUTT_HOW_TO);
  const guide = s?.party ? PUTT_PARTY_HOW_TO : PUTT_HOW_TO;
  const [golfer] = useGolfer();
  const [message, setMessage] = useState<{ text: string; good?: boolean } | null>(null);
  const [power, setPower] = useState(0);
  const [view, setView] = useState<PuttView>('ball');
  // Behind the ball or Above it: the one picked is kept for the next hole.
  const near = useRef<'ball' | 'top'>('ball');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [last, setLast] = useState<PuttResult | null>(null);
  const world = useRef<PuttHandle | null>(null);
  const [worldReady, setWorldReady] = useState(false);
  const shownHole = useRef<string>('');
  const pending = useRef<PuttResult | null>(null);
  const drag = useRef<{ x: number; y: number; angle: number | null; k: number; out: boolean } | null>(null);
  // Where the finger went down while aiming (the cancel circle), and whether
  // it has left the circle yet.
  const [aimAt, setAimAt] = useState<{ x: number; y: number; out: boolean; inside: boolean } | null>(null);
  // Looking around: the last drag, and two fingers' spread for a pinch.
  const gest = useRef<{ mode: 'putt' | 'look' | 'none'; lx: number; ly: number; pinch: number | null } | null>(null);
  // The flyover: on now, its card, and the holes this phone has flown.
  const [flying, setFlying] = useState(false);
  const [flyCard, setFlyCard] = useState<{ title: string; line: string } | null>(null);
  const flown = useRef<Set<number> | null>(null);
  const [flownReady, setFlownReady] = useState(false);
  const wantFly = useRef(false);
  const Course = putt3D();
  const look = useMemo(() => houndLookOf(kennel), [kennel]);
  const sRef = useRef<PuttState | null>(null);
  sRef.current = s;

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      const st = await getPuttState(challengeId, steps);
      setS(st);
      setPhase('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Putt-Putt.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    AsyncStorage.getItem(FLOWN_KEY(challengeId))
      .then((v) => {
        flown.current = new Set<number>(v ? (JSON.parse(v) as number[]) : []);
      })
      .catch(() => {
        flown.current = new Set<number>();
      })
      .finally(() => setFlownReady(true));
  }, [challengeId]);
  useEffect(() => {
    load();
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, [load]);

  // Draw the hole being played whenever it changes (a new hole, or the
  // course just appeared).
  const showHole = useCallback((st: PuttState | null) => {
    if (!st?.hole || !world.current) return;
    const key = `${st.hole.n}:${st.ball?.join(',')}`;
    if (shownHole.current === key) return;
    shownHole.current = key;
    world.current.setSponsor(st.sponsor ? { name: st.sponsor.name, color: st.sponsor.color } : null);
    world.current.setHole(st.hole, st.ball ?? st.hole.tee);
    setFlying(false);
    setFlyCard(null);
    // The flyover, the first time this phone starts this hole.
    wantFly.current = st.strokes === 0 && !flown.current?.has(st.hole.n);
    // A novelty hole says what's special about it as you reach it.
    if (st.hole.novelty && st.strokes === 0) setMessage({ text: NOVELTY_LINES[st.hole.novelty] });
  }, []);
  // The sponsor's board on the course, counted once a minute at most.
  useEffect(() => {
    if (s?.sponsor && phase === 'ready') recordSponsorViews(challengeId, ['course']);
  }, [s?.sponsor, s?.current, phase, challengeId]);
  useEffect(() => {
    if (phase === 'ready' && worldReady && flownReady) showHole(s);
  }, [s, phase, worldReady, flownReady, showHole]);

  const startFly = useCallback(() => {
    const w = world.current;
    const n = s?.hole?.n;
    if (!w || n == null) return;
    if (w.flyover() <= 0) return;
    setFlying(true);
    const set = flown.current ?? new Set<number>();
    if (!set.has(n)) {
      set.add(n);
      flown.current = set;
      AsyncStorage.setItem(FLOWN_KEY(challengeId), JSON.stringify([...set])).catch(() => {});
    }
  }, [s?.hole?.n, challengeId]);
  // After How to play is closed, so the two aren't over each other.
  useEffect(() => {
    if (wantFly.current && phase === 'ready' && worldReady && !howTo.open) {
      wantFly.current = false;
      startFly();
    }
  }, [s, phase, worldReady, flownReady, howTo.open, startFly]);

  const onWorld = useCallback((h: PuttHandle | null) => {
    world.current = h;
    shownHole.current = '';
    setWorldReady(!!h);
  }, []);

  // What the course says as the ball rolls, and once it stops.
  const onEvent = useCallback(
    (e: PuttWorldEvent) => {
      if (e.type === 'fly') {
        const h = sRef.current?.hole;
        if (e.at === 'end' || !h) {
          setFlying(false);
          setFlyCard(null);
        } else if (e.at === 'start') {
          setFlyCard({ title: `Hole ${h.n} · ${h.name}`, line: `Par ${h.par}${h.novelty ? ' · a Party hole' : ''} · ${THEME_NAMES[h.theme].replace(/^the /, '')}` });
        } else if (e.at === 'feature') {
          const f = world.current?.feature();
          if (f) setFlyCard({ title: FEATURE_WORDS[f][0], line: FEATURE_WORDS[f][1] });
        } else if (e.at === 'cup') setFlyCard({ title: 'The cup', line: `Down in ${h.par} is par` });
        return;
      }
      if (e.type === 'hit') buzz('light');
      if (e.type === 'lip') setMessage({ text: 'Lipped it!' });
      if (e.type === 'novelty') {
        if (e.k === 'goalie' || e.k === 'kick') buzz('light');
        if (e.k === 'goalie') setMessage({ text: 'Saved by the goalie!' });
        if (e.k === 'tube_out') setMessage({ text: 'Too fast for the tube' });
        if (e.k === 'jump') setMessage({ text: 'Up and over!' });
      }
      if (e.type !== 'done') return;
      const r = pending.current;
      pending.current = null;
      if (!r) return;
      setLast(r);
      if (r.done) {
        setPhase('holed');
        if (r.ace) {
          playSound('party');
          buzz('success');
        } else if (r.pickedUp) {
          playSound('womp');
        } else {
          playSound('pop');
          if (r.strokes <= r.par) buzz('success');
        }
        const word = holeWord(r.strokes, r.par, r.pickedUp);
        const text =
          r.via === 'tube'
            ? `Down the tube! ${word}`
            : r.via === 'bowl'
              ? `${['A back', 'A middle', 'A front'][Math.min(2, r.add)]} bowl: ${1 + r.add}${r.strokes > 1 + r.add ? ' more' : ''} · ${word}`
              : word;
        setMessage({ text, good: !r.pickedUp && r.strokes <= r.par });
        setS(r.state);
        return;
      }
      setS(r.state);
      // Keep the hole as it is (the ball is where the course left it).
      shownHole.current = `${r.state.hole?.n}:${r.state.ball?.join(',')}`;
      setPhase('ready');
      if (r.outcome === 'water') {
        playSound('womp');
        setMessage({ text: 'Splash! +1, back where you hit it from' });
      } else setMessage({ text: r.strokes === 5 ? 'Last putt: 6 is the most on a hole' : 'Drag back to putt again' });
    },
    [],
  );

  const canPutt = phase === 'ready' && !!s?.canPlay && !!s.hole && !s.over && s.started && s.joined && !s.reason;

  const putt = useCallback(
    async (angle: number, pw: number) => {
      if (!world.current) return;
      setPhase('waiting');
      setMessage(null);
      try {
        const at = world.current.phase();
        const r = await puttStroke(challengeId, angle, pw, at);
        pending.current = r;
        setPhase('rolling');
        world.current.play(r.path, r.events, r.outcome, r.ball, at);
      } catch (e) {
        world.current.aim(null);
        setPhase('ready');
        setMessage({ text: e instanceof Error ? e.message : 'That putt didn’t go. Try again.' });
        load();
      }
    },
    [challengeId, load],
  );

  // Drag back from anywhere: the ball goes the other way. Looking around, a
  // drag moves the view and two fingers zoom; during the flyover a touch
  // skips it.
  const live = useRef({ canPutt, look: false });
  live.current = { canPutt, look: view === 'hole' };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (ev) => {
          const w = world.current;
          if (w?.flying()) {
            w.skipFly();
            gest.current = { mode: 'none', lx: 0, ly: 0, pinch: null };
            return;
          }
          if (live.current.look) {
            gest.current = { mode: 'look', lx: 0, ly: 0, pinch: null };
            return;
          }
          if (!live.current.canPutt) {
            gest.current = { mode: 'none', lx: 0, ly: 0, pinch: null };
            return;
          }
          gest.current = { mode: 'putt', lx: 0, ly: 0, pinch: null };
          const x = ev.nativeEvent.locationX;
          const y = ev.nativeEvent.locationY;
          drag.current = { x, y, angle: null, k: 0, out: false };
          setAimAt({ x, y, out: false, inside: true });
        },
        onPanResponderMove: (ev, g) => {
          const w = world.current;
          const gs = gest.current;
          if (!w || !gs || size.w === 0) return;
          if (gs.mode === 'look') {
            const t = ev.nativeEvent.touches;
            if (t.length >= 2) {
              const d = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
              if (gs.pinch) w.lookZoom(d / gs.pinch);
              gs.pinch = d;
            } else if (gs.pinch != null) {
              // A finger lifted off a pinch: don't jump.
              gs.pinch = null;
            } else w.lookPan(g.dx - gs.lx, g.dy - gs.ly, size.h);
            gs.lx = g.dx;
            gs.ly = g.dy;
            return;
          }
          const d = drag.current;
          if (gs.mode !== 'putt' || !d) return;
          const len = Math.hypot(g.dx, g.dy);
          const k = Math.min(1, len / (size.w * PULL));
          const ball = w.ballOnScreen();
          // Back in the circle: called off.
          if (len < CANCEL_PX || !ball) {
            d.angle = null;
            w.aim(null);
            setPower(0);
            setAimAt((a) => (a && !a.inside ? { ...a, inside: true } : a));
            return;
          }
          if (!d.out) {
            d.out = true;
            setAimAt((a) => (a ? { ...a, out: true, inside: false } : a));
          } else setAimAt((a) => (a && a.inside ? { ...a, inside: false } : a));
          // The ball on the screen, then the spot opposite the pull.
          const bx = ((ball[0] + 1) / 2) * size.w;
          const by = ((1 - ball[1]) / 2) * size.h;
          const tx = bx - (g.dx / len) * 80;
          const ty = by - (g.dy / len) * 80;
          const at = w.toGround((tx / size.w) * 2 - 1, -((ty / size.h) * 2 - 1));
          const [px, pz] = w.ballAt();
          if (!at) return;
          d.angle = Math.atan2(at[0] - px, at[1] - pz);
          d.k = k;
          w.aim(d.angle, k);
          setPower(k);
        },
        onPanResponderRelease: () => {
          const gs = gest.current;
          gest.current = null;
          const d = drag.current;
          drag.current = null;
          setAimAt(null);
          if (gs?.mode !== 'putt') return;
          setPower(0);
          if (!d || d.angle == null || d.k < 0.03) {
            world.current?.aim(null);
            if (d?.out) setMessage({ text: 'Called off: no putt' });
            return;
          }
          putt(d.angle, Math.max(1, d.k * 100));
        },
        onPanResponderTerminate: () => {
          gest.current = null;
          drag.current = null;
          setAimAt(null);
          setPower(0);
          world.current?.aim(null);
        },
      }),
    [size.w, size.h, putt],
  );

  const turn = (d: number) => {
    world.current?.skipFly();
    world.current?.turn(d);
    setView((v) => (v === 'hole' ? 'ball' : v));
  };
  const toggleView = () => {
    const v = view === 'hole' ? near.current : 'hole';
    world.current?.skipFly();
    world.current?.setView(v);
    setView(v);
  };
  const toggleAbove = () => {
    const v = view === 'top' ? 'ball' : 'top';
    near.current = v;
    world.current?.skipFly();
    world.current?.setView(v);
    setView(v);
  };
  const backToTee = async () => {
    if (phase !== 'ready') return;
    setPhase('waiting');
    try {
      const r = await puttDrop(challengeId);
      setS(r.state);
      shownHole.current = '';
      if (r.done) {
        setLast(null);
        setPhase('holed');
        setMessage({ text: holeWord(6, s?.hole?.par ?? 3, true) });
      } else {
        setPhase('ready');
        setMessage({ text: 'Back on the tee: +1' });
      }
    } catch (e) {
      setPhase('ready');
      setMessage({ text: e instanceof Error ? e.message : 'Could not go back to the tee.' });
    }
  };
  // The sponsor's do-over: their page, then the last putt comes off.
  const doOver = async () => {
    const link = s?.sponsor?.link;
    if (phase !== 'ready' || !link) return;
    setPhase('waiting');
    recordSponsorClick(challengeId, 'hole');
    try {
      await WebBrowser.openBrowserAsync(link);
    } catch {
      // Back from their page or not, the do-over is still given.
    }
    try {
      const r = await puttRedo(challengeId);
      setS(r.state);
      shownHole.current = '';
      setPhase('ready');
      setMessage({ text: `Done over: putt it again${r.state.redosLeft ? ` · ${r.state.redosLeft} left` : ''}` });
    } catch (e) {
      setPhase('ready');
      setMessage({ text: e instanceof Error ? e.message : 'Could not do that putt over.' });
    }
  };
  const nextHole = () => {
    setMessage(null);
    setLast(null);
    shownHole.current = '';
    setView(near.current);
    world.current?.setView(near.current);
    setPhase('ready');
  };

  if (!HAS_3D || !Course) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} title="Putt-Putt" />
        <View style={styles.update}>
          <Text style={styles.updateTitle}>Putt-Putt is in 3D</Text>
          <Text style={styles.updateText}>18 holes of mini golf in 3D: the Backyard, the Park, the Beach, Snow, the Farm and the Kennel at night. Update Hound to 1.3.0 to play.</Text>
          <Pressable onPress={() => openStoreForUpdate()} style={styles.button} accessibilityRole="button">
            <Text style={styles.buttonText}>Update Hound</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!s) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} title="Putt-Putt" />
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />}
      </SafeAreaView>
    );
  }

  const hole = s.hole;
  // The hole on show: the one just finished until Next hole.
  const card = s.card;
  const doneHole = phase === 'holed' && last ? last.hole : null;
  const strokesNow = phase === 'holed' && last ? last.strokes : s.strokes;
  const holeName = phase === 'holed' && last ? (card.find((c) => c.n === last.hole)?.name ?? '') : (hole?.name ?? '');
  const holeNo = doneHole ?? s.current ?? 18;
  const holePar = phase === 'holed' && last ? last.par : (hole?.par ?? 0);

  // Why the next hole can't be played now, if it can't.
  const waitLine = !s.joined
    ? 'Join Putt-Putt to play.'
    : s.reason
      ? s.reason
      : s.current == null
        ? `All 18 done: ${s.total} (${toParText(s.toPar)})${s.rank ? `, ${ordinal(s.rank)} of ${s.players}` : ''}.`
        : !s.canPlay
          ? !s.unlimited && s.openToday >= 3
            ? `That’s 3 holes today. Hole ${s.current} is tomorrow.`
            : `Hole ${s.current} opens at ${(s.openToday * s.perHole).toLocaleString()} ${sw}: ${Math.max(0, s.openToday * s.perHole - s.points).toLocaleString()} to go.`
          : null;
  const todayLine = s.unlimited
    ? `${s.startedToday} ${s.startedToday === 1 ? 'hole' : 'holes'} today · every ${s.perHole.toLocaleString()} ${sw} opens another`
    : `${Math.min(s.startedToday, 3)} of 3 holes today${s.nextHoleAt != null && s.openToday < 3 ? ` · the next opens at ${s.nextHoleAt.toLocaleString()} ${sw}` : ''}`;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header styles={styles} colors={colors} onBack={onBack} title="Putt-Putt" />
      <View style={styles.strip}>
        <View style={{ flex: 1 }}>
          <Text style={styles.stripBold} numberOfLines={1}>
            Hole {holeNo} · {holeName}
          </Text>
          <Text style={styles.small} numberOfLines={1}>
            Par {holePar} · stroke {strokesNow}
            {s.sponsor ? ` · presented by ${s.sponsor.name}` : hole ? ` · ${THEME_NAMES[hole.theme]}` : ''}
          </Text>
        </View>
        <BoardButton onPress={() => setBoardOpen(true)}>
          <Text style={styles.stripBold}>{s.holesDone ? toParText(s.toPar) : 'E'}</Text>
          <Text style={styles.small}>{s.rank ? `${ordinal(s.rank)} of ${s.players}` : `thru ${s.holesDone}`}</Text>
        </BoardButton>
        <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="putt" challengeId={challengeId} title="Putt-Putt" refreshKey={s.toPar} />
      </View>
      <Scorecard s={s} styles={styles} />

      <View
        style={styles.course}
        onLayout={(e) => setSize({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}
      >
        {size.w > 0 && <Course ref={onWorld} w={size.w} h={size.h} look={look} golfer={golfer} onEvent={onEvent} />}
        <View style={StyleSheet.absoluteFill} {...pan.panHandlers} />
        {aimAt && (
          <View pointerEvents="none" style={[styles.cancel, { left: aimAt.x - CANCEL_PX, top: aimAt.y - CANCEL_PX }, aimAt.out && aimAt.inside && styles.cancelOn]}>
            <XIcon size={22} color="#fff" weight="bold" />
          </View>
        )}
        {flyCard && (
          <View pointerEvents="none" style={styles.flyCard}>
            <Text style={styles.flyTitle} numberOfLines={1}>
              {flyCard.title}
            </Text>
            <Text style={styles.flyLine} numberOfLines={2}>
              {flyCard.line}
            </Text>
          </View>
        )}
        {power > 0 && (
          <View style={styles.powerWrap} pointerEvents="none">
            <View style={[styles.powerFill, { width: `${Math.round(power * 100)}%`, backgroundColor: power > 0.85 ? '#e5484d' : power > 0.55 ? '#ffd24a' : '#8fe36b' }]} />
          </View>
        )}
        {phase === 'waiting' && <ActivityIndicator style={styles.spinner} color="#fff" />}
        {flying ? (
          <View pointerEvents="none" style={styles.skip}>
            <Text style={styles.viewText}>Tap anywhere to skip</Text>
          </View>
        ) : (
        <View style={styles.camRow}>
          <RoundButton onPress={() => turn(0.45)} label="Turn the view left" styles={styles}>
            <ArrowCounterClockwiseIcon size={18} color="#fff" weight="bold" />
          </RoundButton>
          <View style={styles.viewPair}>
            <Pressable onPress={toggleAbove} style={styles.viewBtn} accessibilityRole="button" accessibilityLabel={view === 'top' ? 'View from behind the ball' : 'View from above the ball'}>
              {view === 'top' ? <CrosshairIcon size={16} color="#fff" /> : <EyeIcon size={16} color="#fff" />}
              <Text style={styles.viewText}>{view === 'top' ? 'Behind' : 'Above'}</Text>
            </Pressable>
            <Pressable onPress={toggleView} style={[styles.viewBtn, view === 'hole' && styles.viewBtnOn]} accessibilityRole="button">
              {view !== 'hole' ? <MapTrifoldIcon size={16} color="#fff" /> : <CrosshairIcon size={16} color="#fff" />}
              <Text style={styles.viewText}>{view !== 'hole' ? 'Look around' : 'Back to ball'}</Text>
            </Pressable>
          </View>
          <RoundButton onPress={() => turn(-0.45)} label="Turn the view right" styles={styles}>
            <ArrowClockwiseIcon size={18} color="#fff" weight="bold" />
          </RoundButton>
        </View>
        )}
        {phase === 'ready' && !howTo.open && !flying && <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', right: 10, top: 10 }} />}
        {phase === 'ready' && !howTo.open && !flying && !aimAt && (
          <Pressable onPress={startFly} style={[styles.round, styles.flyBtn]} hitSlop={6} accessibilityRole="button" accessibilityLabel="Fly over the hole">
            <AirplaneTiltIcon size={18} color="#fff" weight="bold" />
          </Pressable>
        )}
        {phase === 'ready' && !howTo.open && !flying && <GolferPicker game="puttputt" style={{ position: 'absolute', left: 10, top: 10 }} />}
        {phase === 'ready' && howTo.open && <HowToPlayCard guide={guide} onClose={howTo.close} />}
      </View>

      <View style={styles.bottom}>
        {phase === 'holed' ? (
          <View style={{ gap: 8 }}>
            {message && message.text !== holeWord(strokesNow, holePar, !!last?.pickedUp) && (
              <Text style={[styles.say, message.good && styles.sayGood]}>{message.text}</Text>
            )}
            <Text style={styles.result}>
              {holeWord(strokesNow, holePar, !!last?.pickedUp)} · {strokesNow} on a par {holePar}
              {last?.ace && s.prizes?.ace ? ` · +${s.prizes.ace} Bones at the end` : ''}
            </Text>
            {waitLine ? (
              <>
                <Text style={styles.note}>{waitLine}</Text>
                <Pressable onPress={onBack} style={styles.button} accessibilityRole="button">
                  <Text style={styles.buttonText}>Done</Text>
                </Pressable>
              </>
            ) : (
              <Pressable onPress={nextHole} style={styles.button} accessibilityRole="button">
                <Text style={styles.buttonText}>
                  Next hole: {s.current} · {s.hole?.name}
                </Text>
              </Pressable>
            )}
          </View>
        ) : waitLine && s.strokes === 0 ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.note}>{waitLine}</Text>
            <Text style={styles.note}>{todayLine}</Text>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {message && !aimAt && view !== 'hole' && <Text style={[styles.say, message.good && styles.sayGood]}>{message.text}</Text>}
            {aimAt ? (
              <Text style={styles.hint}>Let go to putt · slide back to the circle to cancel</Text>
            ) : view === 'hole' && phase === 'ready' ? (
              <Text style={styles.hint}>Looking around: drag to move, pinch to zoom. Back to ball to putt.</Text>
            ) : (
              !(message && (phase === 'rolling' || message.text.startsWith('Drag back'))) && (
                <Text style={styles.hint}>{phase === 'ready' ? 'Drag back from anywhere to putt: pull further for more' : phase === 'waiting' ? 'Putting…' : 'Rolling…'}</Text>
              )
            )}
            {s.canRedo && s.sponsor?.link && phase === 'ready' && (
              <Pressable onPress={doOver} style={[styles.ghost, styles.redo, { borderColor: s.sponsor.color || colors.accent }]} accessibilityRole="button">
                <Text style={styles.ghostText} numberOfLines={1}>
                  Visit {s.sponsor.name} & do that putt over · {s.redosLeft} left
                </Text>
              </Pressable>
            )}
            <View style={styles.row}>
              <Text style={[styles.small, { flex: 1 }]}>{todayLine}</Text>
              {s.strokes > 0 && (
                <Pressable onPress={backToTee} disabled={phase !== 'ready'} style={[styles.ghost, phase !== 'ready' && { opacity: 0.5 }]} accessibilityRole="button">
                  <Text style={styles.ghostText}>Back to the tee (+1)</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

// The 18 holes like a real scorecard: the hole numbers along the top and
// each one's strokes under it, coloured against its par, the one being
// played ringed. (It showed the strokes in the hole number's place, so hole
// 1 done in 2 read "2, 2, 3": Steve, Dec 2026.)
function Scorecard({ s, styles }: { s: PuttState; styles: Styles }) {
  return (
    <View style={styles.card} accessible accessibilityLabel={`Scorecard: ${s.holesDone} of 18 holes, ${toParText(s.toPar)}`}>
      {s.card.map((c) => {
        const d = c.done && c.strokes != null ? c.strokes - c.par : null;
        return (
          <View key={c.n} style={styles.col}>
            <Text style={[styles.colNo, c.n === s.current && styles.colNoNow]} maxFontSizeMultiplier={1}>
              {c.n}
            </Text>
            <View
              style={[
                styles.cell,
                c.n === s.current && styles.cellNow,
                d != null && (c.strokes === 1 && !c.pickedUp ? styles.cellAce : d < 0 ? styles.cellUnder : d > 0 ? styles.cellOver : styles.cellPar),
              ]}
            >
              <Text style={styles.cellText} maxFontSizeMultiplier={1}>
                {c.done ? c.strokes : ''}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function RoundButton({ onPress, label, styles, children }: { onPress: () => void; label: string; styles: Styles; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={styles.round} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}>
      {children}
    </Pressable>
  );
}

function Header({ styles, colors, onBack, title }: { styles: Styles; colors: Palette; onBack: () => void; title: string }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>{title}</Text>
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
    strip: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface },
    stripBold: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    note: { fontSize: 13, color: withAlpha(colors.text, 0.75), textAlign: 'center' },
    hint: { fontSize: 13.5, fontFamily: font.headingSemibold, color: colors.text, textAlign: 'center' },
    card: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 12, marginTop: 6, marginBottom: 6 },
    col: { alignItems: 'center', gap: 2 },
    colNo: { fontSize: 10, color: withAlpha(colors.text, 0.6) },
    colNoNow: { fontFamily: font.headingSemibold, color: colors.text },
    cell: { width: 17, height: 18, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.08) },
    cellNow: { borderWidth: 1.5, borderColor: colors.amber },
    cellPar: { backgroundColor: withAlpha(colors.text, 0.2) },
    cellUnder: { backgroundColor: '#2f9a5a' },
    cellOver: { backgroundColor: withAlpha('#e5484d', 0.6) },
    cellAce: { backgroundColor: '#e0a92e' },
    cellText: { fontSize: 10.5, fontFamily: font.headingSemibold, color: colors.text },
    course: { flex: 1, marginHorizontal: 12, borderRadius: 16, overflow: 'hidden', backgroundColor: '#9fd3ff' },
    // What the course says, under it: over the course it ran under the
    // Who swings pill and the ?, and anywhere on it covered the cup, the
    // ball or whoever putts (Steve, Dec 2026, hole 2's line cut off).
    say: { fontFamily: font.heading, fontSize: 16, color: colors.text, textAlign: 'center' },
    sayGood: { color: colors.amber },
    powerWrap: { position: 'absolute', top: 60, left: 40, right: 40, height: 10, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.35)', overflow: 'hidden' },
    powerFill: { height: 10, borderRadius: 5 },
    spinner: { position: 'absolute', top: '45%', alignSelf: 'center' },
    camRow: { position: 'absolute', bottom: 10, left: 10, right: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,20,32,0.55)' },
    viewPair: { flexDirection: 'row', gap: 8 },
    viewBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, backgroundColor: 'rgba(20,20,32,0.55)' },
    viewText: { color: '#fff', fontSize: 13, fontFamily: font.headingSemibold },
    viewBtnOn: { backgroundColor: 'rgba(131,113,209,0.92)' },
    skip: { position: 'absolute', bottom: 12, alignSelf: 'center', paddingHorizontal: 14, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: 'rgba(20,20,32,0.6)' },
    flyCard: { position: 'absolute', top: 10, left: 10, right: 10, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.92)' },
    flyTitle: { fontFamily: font.heading, fontSize: 16, color: '#14181f' },
    flyLine: { fontSize: 13, color: '#3a3f4a', marginTop: 1 },
    flyBtn: { position: 'absolute', right: 58, top: 10 },
    cancel: { position: 'absolute', width: CANCEL_PX * 2, height: CANCEL_PX * 2, borderRadius: CANCEL_PX, borderWidth: 2.5, borderColor: 'rgba(229,72,77,0.9)', backgroundColor: 'rgba(229,72,77,0.18)', alignItems: 'center', justifyContent: 'center' },
    cancelOn: { backgroundColor: 'rgba(229,72,77,0.6)', borderColor: '#fff' },
    bottom: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, minHeight: 92, justifyContent: 'center' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    result: { fontFamily: font.heading, fontSize: 17, color: colors.text, textAlign: 'center' },
    button: { backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
    buttonText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 15.5 },
    ghost: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25) },
    ghostText: { fontSize: 13, fontFamily: font.headingSemibold, color: colors.text },
    redo: { alignItems: 'center', borderWidth: 1.5 },
    update: { padding: 24, gap: 14 },
    updateTitle: { fontFamily: font.heading, fontSize: 22, color: colors.text },
    updateText: { fontSize: 15, lineHeight: 21, color: withAlpha(colors.text, 0.8) },
  });
}
