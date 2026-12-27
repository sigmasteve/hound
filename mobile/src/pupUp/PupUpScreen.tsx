import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  LayoutAnimation,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  UIManager,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowCounterClockwiseIcon, ArrowsLeftRightIcon, TennisBallIcon, TrophyIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { font } from '../theme/tokens';
import { buzz } from '../celebrate/feedback';
import { notifyBonesChanged } from '../bones/bonesChanged';
import { dailyPlayChanged, useDailyPlayBones, waitingBones } from '../home/dailyPlayBones';
import { ordinal } from '../challenges/lanesApi';
import { PUP_HOW_TO } from './howTo';
import { Tile, TileIcon } from './TileArt';
import {
  GOLDEN,
  LADDER,
  SQUIRREL,
  canMove,
  fetchTile,
  replay,
  startState,
  swapTiles,
  swipe,
  type Dir,
  type Move,
  type PupState as Board,
} from './rules';
import {
  darePup,
  finishPup,
  getPupBoard,
  getPupState,
  savePup,
  startPup,
  wavePup,
  type PupBag,
  type PupBoardTab,
  type PupFinish,
  type PupPerson,
  type PupRun,
  type PupSpecial,
  type PupState,
} from './pupApi';

// Pup Up (0449; Steve's youngest daughter, Dec 2026: "a 2048-style game
// inside of Hound" that keeps the theme; the "Pup Up" row of the design
// canvas). Your hound's own sliding tile game, like Bone Pile: swipe and every
// tile slides; two the same merge up your hound's ladder (Kibble to Golden
// Bone, then the Moon Hound). Today's yard is the same drops for everyone; one
// counted try a day, more from Move points; free play any time. The way in
// shows your tries, your friends on today's yard and your bag; the end shows
// the Golden Bone, who you passed, the friend ahead and Dare a friend. The
// server replays every try from its seed (pup_finish).

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const NAV = '#161826';
const PANEL = 'rgba(255,255,255,0.06)';
const EDGE = 'rgba(179,169,243,0.2)';
const INK = '#f3f1e8';
const SOFT = '#b9b3e0';
const LAV = '#b3a9f3';
const ORANGE = '#f08a24';
const SLIDE_MS = 90;

type Phase = 'home' | 'starting' | 'play' | 'ending' | 'done';
type TileT = { id: number; level: number; cell: number };
type Pick = null | { kind: 'fetch' } | { kind: 'swap'; first: number | null };

const SPECIAL_NAME: Record<PupSpecial, string> = { rewind: 'Rewind', fetch: 'Fetch', swap: 'Swap' };
const SPECIAL_TINT: Record<PupSpecial, string> = { rewind: '#1f7fb8', fetch: '#2fa36b', swap: '#c98a3a' };
const SPECIAL_ICON: Record<PupSpecial, React.ReactNode> = {
  rewind: <ArrowCounterClockwiseIcon size={22} color="#fff" weight="bold" />,
  fetch: <TennisBallIcon size={22} color="#fff" weight="fill" />,
  swap: <ArrowsLeftRightIcon size={22} color="#fff" weight="bold" />,
};
const SPECIAL_HOW: Record<PupSpecial, string> = {
  rewind: '500 strength Move points',
  fetch: '1,000 cardio Move points',
  swap: '2,000 Move points',
};

let nextId = 1;
const tilesOf = (board: number[]): TileT[] => board.flatMap((v, cell) => (v === 0 ? [] : [{ id: nextId++, level: v, cell }]));

// The try as the phone plays it: the board, every earlier board (for Rewind),
// the log for the server and the special-ups used.
interface Play {
  run: PupRun;
  st: Board;
  history: Board[];
  moves: Move[];
  startedAt: number;
  lastSwipe: number;
  used: PupBag;
  savedAt: number;
}

export function PupUpScreen({ onBack }: { onBack: () => void }) {
  const howTo = useHowToPlay(PUP_HOW_TO);
  const { width } = useWindowDimensions();
  const [st, setSt] = useState<PupState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('home');
  const [tiles, setTiles] = useState<TileT[]>([]);
  const [score, setScore] = useState(0);
  const [peak, setPeak] = useState(1);
  const [pick, setPick] = useState<Pick>(null);
  const [stuck, setStuck] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [done, setDone] = useState<PupFinish | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  const [dareOpen, setDareOpen] = useState(false);
  const [waved, setWaved] = useState<Set<string>>(new Set());
  const [daily] = useDailyPlayBones();
  const dailyBones = waitingBones(daily, 'pup');
  const play = useRef<Play | null>(null);
  const busy = useRef(false);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(() => {
    getPupState()
      .then((s) => {
        setSt(s);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Couldn’t load Pup Up.'));
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (phase === 'home' || phase === 'done') load();
    }, [load, phase]),
  );

  const say = (text: string) => {
    setNote(text);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(null), 2600);
  };

  const left = (k: PupSpecial) => Math.max(0, (st?.bag[k] ?? 0) - (play.current?.used[k] ?? 0));

  const save = useCallback(() => {
    const p = play.current;
    if (!p || p.moves.length === p.savedAt) return;
    const n = p.moves.length;
    savePup(p.run.id, p.moves.slice()).then(
      () => {
        if (play.current === p) p.savedAt = Math.max(p.savedAt, n);
      },
      () => {},
    );
  }, []);

  // Keep the try when Hound goes to the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && save());
    return () => sub.remove();
  }, [save]);

  const show = (b: Board) => {
    setTiles(tilesOf(b.board));
    setScore(b.score);
    setPeak(b.peak);
  };

  const begin = (run: PupRun) => {
    const r = replay(run.seed, run.moves, run.rules);
    const b = r ? r.st : startState(run.seed, run.rules);
    const lastT = run.moves.length ? run.moves[run.moves.length - 1][0] : 0;
    play.current = {
      run,
      st: b,
      history: r ? r.history : [],
      moves: r ? run.moves.slice() : [],
      startedAt: Date.now() - lastT,
      lastSwipe: -1000,
      used: r ? r.used : { rewind: 0, fetch: 0, swap: 0 },
      savedAt: r ? run.moves.length : 0,
    };
    show(b);
    setPick(null);
    setStuck(!canMove(b.board));
    setPhase('play');
  };

  const start = async (mode: 'today' | 'free') => {
    if (phase === 'starting') return;
    setPhase('starting');
    try {
      const run = await startPup(mode);
      dailyPlayChanged();
      begin(run);
    } catch (e) {
      setPhase('home');
      Alert.alert('Couldn’t start', e instanceof Error ? e.message : 'Try again.');
    }
  };

  const end = useCallback(
    async (how: 'over' | 'quit') => {
      const p = play.current;
      if (!p) return;
      setPhase('ending');
      try {
        const f = await finishPup(p.run.id, p.moves, how);
        play.current = null;
        setDone(f);
        setWaved(new Set());
        if (f.goldenBones > 0) notifyBonesChanged();
        if (f.goldenBones > 0 || f.newBest) buzz('success');
        setPhase('done');
        load();
      } catch (e) {
        setPhase('play');
        Alert.alert('Couldn’t end the try', e instanceof Error ? e.message : 'Try again.');
      }
    },
    [load],
  );

  const now = (p: Play) => Date.now() - p.startedAt;

  const onSwipe = (dir: Dir) => {
    const p = play.current;
    if (!p || busy.current || pick || phase !== 'play') return;
    const r = swipe(p.st, dir, p.run.rules);
    if (!r) return;
    let t = now(p);
    if (t - p.lastSwipe < 45) t = p.lastSwipe + 45;
    p.lastSwipe = t;
    p.moves.push([t, 's', dir]);
    p.history.push(p.st);
    if (p.history.length > 10) p.history.shift();
    const before = p.st;
    p.st = r.st;
    busy.current = true;
    // First the slide: each tile to where it goes (the squirrel stays).
    const moved = tiles.map((tl) => {
      if (tl.level === SQUIRREL) return tl;
      const step = r.steps.find((s) => s.from === tl.cell);
      return step ? { ...tl, cell: step.to } : tl;
    });
    LayoutAnimation.configureNext({ duration: SLIDE_MS, update: { type: LayoutAnimation.Types.easeInEaseOut } });
    setTiles(moved);
    setTimeout(() => {
      // Then the board as it is: merges, the squirrel gone, the new drop.
      const taken = new Set<number>();
      const next: TileT[] = [];
      r.st.board.forEach((v, cell) => {
        if (v === 0) return;
        const t0 = moved.find((tl) => tl.cell === cell && !taken.has(tl.id));
        if (t0) {
          taken.add(t0.id);
          next.push({ id: t0.id, level: v, cell });
        } else next.push({ id: nextId++, level: v, cell });
      });
      LayoutAnimation.configureNext({
        duration: 140,
        create: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.scaleXY },
        update: { type: LayoutAnimation.Types.easeOut },
      });
      setTiles(next);
      setScore(r.st.score);
      setPeak(r.st.peak);
      busy.current = false;
      if (r.chasedAt >= 0) {
        say(`Chased the squirrel off! +${p.run.rules.chase_pts}`);
        buzz('light');
      } else if (r.left) say('The squirrel ran off.');
      else if (r.dropAt >= 0 && r.st.board[r.dropAt] === SQUIRREL) say('A squirrel jumped in! Merge next to it to chase it off.');
      if (r.st.peak > before.peak && r.st.peak >= 6) {
        say(r.st.peak === GOLDEN ? 'A Golden Bone!' : `First ${LADDER[r.st.peak]}!`);
        buzz(r.st.peak === GOLDEN ? 'success' : 'light');
      }
      if (!canMove(r.st.board)) {
        setStuck(true);
        buzz('warning');
      }
    }, SLIDE_MS);
    if (p.moves.length - p.savedAt >= 15) save();
  };

  const applySpecial = (k: PupSpecial) => {
    const p = play.current;
    if (!p || busy.current) return;
    if (left(k) <= 0) {
      Alert.alert(`No ${SPECIAL_NAME[k]} left today`, `Each one comes from ${SPECIAL_HOW[k]}.`);
      return;
    }
    if (k === 'rewind') {
      const prev = p.history.pop();
      if (!prev) return say('Nothing to take back yet.');
      p.moves.push([Math.max(now(p), p.moves.length ? p.moves[p.moves.length - 1][0] : 0), 'u']);
      p.st = { ...prev, peak: Math.max(prev.peak, p.st.peak) };
      p.used = { ...p.used, rewind: p.used.rewind + 1 };
      show(p.st);
      setStuck(!canMove(p.st.board));
      setPick(null);
      return;
    }
    setPick(pick?.kind === k ? null : k === 'fetch' ? { kind: 'fetch' } : { kind: 'swap', first: null });
  };

  const onTileTap = (cell: number) => {
    const p = play.current;
    if (!p || !pick) return;
    const t = Math.max(now(p), p.moves.length ? p.moves[p.moves.length - 1][0] : 0);
    if (pick.kind === 'fetch') {
      const nb = fetchTile(p.st, cell);
      if (!nb) return;
      p.history.push(p.st);
      p.moves.push([t, 'f', cell]);
      p.st = nb;
      p.used = { ...p.used, fetch: p.used.fetch + 1 };
    } else {
      if (pick.first == null) {
        if (p.st.board[cell] <= 0) return;
        setPick({ kind: 'swap', first: cell });
        return;
      }
      const nb = swapTiles(p.st, pick.first, cell);
      if (!nb) return setPick({ kind: 'swap', first: null });
      p.history.push(p.st);
      p.moves.push([t, 'w', pick.first, cell]);
      p.st = nb;
      p.used = { ...p.used, swap: p.used.swap + 1 };
    }
    if (p.history.length > 10) p.history.shift();
    LayoutAnimation.configureNext({ duration: 160, update: { type: LayoutAnimation.Types.easeInEaseOut }, delete: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.scaleXY } });
    show(p.st);
    setPick(null);
    setStuck(!canMove(p.st.board));
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) + Math.abs(g.dy) > 12,
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_e, g) => {
          const ax = Math.abs(g.dx);
          const ay = Math.abs(g.dy);
          if (Math.max(ax, ay) < 20) return;
          swipeRef.current(ax > ay ? (g.dx > 0 ? 1 : 3) : g.dy > 0 ? 2 : 0);
        },
      }),
    [],
  );
  const swipeRef = useRef(onSwipe);
  swipeRef.current = onSwipe;

  // ── Sizes ──
  const boardW = Math.min(width - 24, 420);
  const pad = 8;
  const gap = 8;
  const cellW = Math.floor((boardW - pad * 2 - gap * 3) / 4);
  const at = (cell: number) => ({ left: pad + (cell % 4) * (cellW + gap), top: pad + Math.floor(cell / 4) * (cellW + gap) });

  if (error && !st) {
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Back" onBack={onBack} />
        <View style={s.center}>
          <Text style={s.soft}>{error}</Text>
          <Pressable onPress={load} style={s.ghostBtn} accessibilityRole="button">
            <Text style={s.ghostText}>Try again</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }
  if (!st) {
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Back" onBack={onBack} />
        <ActivityIndicator color={INK} style={{ marginTop: 40 }} />
      </SafeAreaView>
    );
  }
  if (!st.canPlay) {
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Back" onBack={onBack} />
        <View style={s.center}>
          <Text style={s.h1}>Pup Up is coming</Text>
          <Text style={s.soft}>It’s being tested now. It opens to everyone soon.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const inGame = phase === 'play' || phase === 'ending';
  const p = play.current;
  const best = st.myBest?.score ?? null;
  const toBeat = st.friends.filter((f) => !f.me && (f.score ?? 0) > (best ?? 0)).sort((a, b) => (a.score ?? 0) - (b.score ?? 0))[0];

  // ── Playing ──
  if (inGame && p) {
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <View style={s.gameTop}>
          <Pressable
            onPress={() =>
              Alert.alert('End this try?', `It counts as it stands: ${score.toLocaleString()}.`, [
                { text: 'Keep playing', style: 'cancel' },
                { text: 'End', style: 'destructive', onPress: () => void end('quit') },
              ])
            }
            hitSlop={10}
            style={s.roundBtn}
            accessibilityRole="button"
            accessibilityLabel="End this try"
          >
            <XIcon size={18} color={INK} weight="bold" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={s.kicker}>{p.run.mode === 'free' ? 'Free play · doesn’t count' : `Today’s yard · try ${p.run.tryNo ?? 1}`}</Text>
          </View>
          {!howTo.open && <HowToPlayButton onPress={howTo.reopen} />}
        </View>
        <View style={s.scores}>
          <Stat k="Score" v={score.toLocaleString()} />
          <Stat k={p.run.mode === 'free' ? 'Top tile' : 'Your best today'} v={p.run.mode === 'free' ? LADDER[peak] : best != null ? best.toLocaleString() : '–'} />
          <Stat k="To beat" v={toBeat ? `${toBeat.name.split(' ')[0]} ${(toBeat.score ?? 0).toLocaleString()}` : '–'} />
        </View>
        <View style={s.noteRow}>
          {note ? (
            <Text style={s.note} numberOfLines={2}>
              {note}
            </Text>
          ) : pick ? (
            <Text style={s.note}>{pick.kind === 'fetch' ? 'Tap a tile for your hound to take away.' : pick.first == null ? 'Tap the first tile to swap.' : 'Now the tile to swap it with.'}</Text>
          ) : (
            <Text style={s.softSmall}>Swipe any way · two the same merge up</Text>
          )}
        </View>
        <View style={{ alignItems: 'center' }}>
          <View style={[s.board, { width: boardW, height: boardW }]} {...(pick ? {} : pan.panHandlers)} accessibilityLabel="The board: swipe up, down, left or right">
            {Array.from({ length: 16 }, (_, c) => (
              <View key={`c${c}`} style={[s.cell, at(c), { width: cellW, height: cellW, borderRadius: cellW * 0.18 }]} />
            ))}
            {tiles.map((tl) => (
              <Pressable
                key={tl.id}
                disabled={!pick}
                onPress={() => onTileTap(tl.cell)}
                style={[{ position: 'absolute', ...at(tl.cell) }, pick?.kind === 'swap' && pick.first === tl.cell && s.picked]}
                accessibilityLabel={tl.level === SQUIRREL ? 'Squirrel' : LADDER[tl.level]}
              >
                <Tile level={tl.level} size={cellW} />
              </Pressable>
            ))}
            {stuck && phase === 'play' && (
              <View style={s.stuck}>
                <Text style={s.stuckTitle}>No moves left</Text>
                <Text style={s.stuckSub}>
                  {left('rewind') + left('fetch') + left('swap') > 0 ? 'Use something from your bag, or see your score.' : `That’s ${score.toLocaleString()}.`}
                </Text>
                <Pressable onPress={() => void end('over')} style={s.cta} accessibilityRole="button">
                  <Text style={s.ctaText}>See your score</Text>
                </Pressable>
              </View>
            )}
            {phase === 'ending' && <ActivityIndicator style={StyleSheet.absoluteFill} color={INK} />}
          </View>
        </View>
        <View style={s.bagRow}>
          {(['rewind', 'fetch', 'swap'] as PupSpecial[]).map((k) => (
            <BagButton key={k} k={k} n={left(k)} on={pick?.kind === k} onPress={() => applySpecial(k)} />
          ))}
        </View>
        {howTo.open && <HowToPlayCard guide={PUP_HOW_TO} onClose={howTo.close} />}
      </SafeAreaView>
    );
  }

  // ── The end of a try ──
  if (phase === 'done' && done) {
    const friendsToDare = st.friends.filter((f) => !f.me);
    return (
      <SafeAreaView style={s.root} edges={['top', 'bottom']}>
        <BackRow label="Back" onBack={onBack} />
        <ScrollView contentContainerStyle={s.scroll}>
          {done.peak >= GOLDEN && (
            <View style={[s.panel, s.golden]}>
              <Tile level={GOLDEN} size={92} />
              <Text style={s.h1}>You made a Golden Bone!</Text>
              {done.goldenBones > 0 && (
                <Text style={s.soft}>
                  {done.goldenFirst ? 'First on Hound to make one today · ' : ''}+{done.goldenBones} Bones
                </Text>
              )}
            </View>
          )}
          <View style={s.panel}>
            <View style={s.rowBetween}>
              <Text style={s.h2}>{done.ended === 'over' ? 'No moves left' : 'Try ended'}</Text>
              <Text style={s.big}>{done.score.toLocaleString()}</Text>
            </View>
            <Text style={s.soft}>
              {done.mode === 'free'
                ? `Free play · top tile: ${LADDER[done.peak]}`
                : `${done.newBest ? 'Your best today' : `Your best today: ${(done.dayScore ?? 0).toLocaleString()}`}${done.place ? ` · ${ordinal(done.place)} of ${done.players}` : ''} · top tile: ${LADDER[done.peak]}`}
            </Text>
          </View>
          {done.passed.length > 0 && (
            <View style={s.panel}>
              <Text style={s.h2}>You passed</Text>
              {done.passed.map((f) => (
                <View key={f.userId} style={s.personRow}>
                  <Face name={f.name} />
                  <Text style={s.personName}>{f.name}</Text>
                  <Text style={s.personScore}>{f.score.toLocaleString()}</Text>
                  <Pressable
                    disabled={waved.has(f.userId)}
                    onPress={() => {
                      wavePup(f.userId).catch(() => {});
                      setWaved((w) => new Set(w).add(f.userId));
                    }}
                    style={s.pill}
                    accessibilityRole="button"
                  >
                    <Text style={s.pillText}>{waved.has(f.userId) ? 'Waved' : 'Wave'}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}
          {done.ahead && (
            <View style={s.panel}>
              <Text style={s.soft}>
                <Text style={s.inkBold}>{done.ahead.name}</Text> is just ahead with {done.ahead.score.toLocaleString()}.
              </Text>
            </View>
          )}
          <View style={[s.panel, s.rowBetween]}>
            <Text style={[s.soft, { flex: 1 }]}>
              {done.tries.left > 0
                ? `${done.tries.left} more ${done.tries.left === 1 ? 'try' : 'tries'} today`
                : done.tries.need != null
                  ? `Another try at ${done.tries.need.toLocaleString()} more Move points`
                  : 'That’s today’s tries'}
            </Text>
            {friendsToDare.length > 0 && (done.dayScore ?? done.score) > 0 && (
              <Pressable onPress={() => setDareOpen(true)} hitSlop={8} accessibilityRole="button">
                <Text style={s.link}>Dare a friend</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
        <View style={s.bottom}>
          {done.tries.left > 0 ? (
            <Pressable onPress={() => void start('today')} style={s.cta} accessibilityRole="button">
              <Text style={s.ctaText}>Try today’s yard again</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => setPhase('home')} style={s.cta} accessibilityRole="button">
              <Text style={s.ctaText}>Done</Text>
            </Pressable>
          )}
          <Pressable onPress={() => void start('free')} style={s.ghostBtn} accessibilityRole="button">
            <Text style={s.ghostText}>Free play (doesn’t count)</Text>
          </Pressable>
        </View>
        <DareSheet open={dareOpen} friends={friendsToDare} score={done.dayScore ?? done.score} onClose={() => setDareOpen(false)} />
      </SafeAreaView>
    );
  }

  // ── The way in ──
  const open = st.openRun;
  return (
    <SafeAreaView style={s.root} edges={['top', 'bottom']}>
      <BackRow label="Back" onBack={onBack} />
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={s.titleRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Pup Up</Text>
            <Text style={s.soft}>Swipe, merge, climb your hound’s ladder</Text>
          </View>
          <Pressable onPress={() => setBoardOpen(true)} style={s.pill} accessibilityRole="button" accessibilityLabel="Leaderboard">
            <TrophyIcon size={14} color={LAV} weight="fill" />
            <Text style={s.pillText}>{st.myPlace ? `${ordinal(st.myPlace)} today` : 'Board'}</Text>
          </Pressable>
          <HowToPlayButton onPress={howTo.reopen} />
        </View>
        {!st.forEveryone && <Text style={s.tester}>You’re testing Pup Up before it opens to everyone.</Text>}

        <View style={s.panel}>
          <View style={s.rowBetween}>
            <Text style={s.h2}>Today’s yard</Text>
            <Text style={s.softSmall}>the same drops for everyone</Text>
          </View>
          <View style={s.ladderPeek}>
            {[1, 2, 3, 4, 5, 6, 8, 10, 11].map((l) => (
              <Tile key={l} level={l} size={30} label={false} />
            ))}
          </View>
          <View style={s.rowBetween}>
            <View style={s.pips}>
              {Array.from({ length: st.tries.max }, (_, i) => (
                <View
                  key={i}
                  style={[s.pip, i < st.tries.used ? s.pipDone : i < st.tries.allowed ? s.pipReady : s.pipLocked]}
                />
              ))}
            </View>
            <Text style={s.softSmall}>
              {st.tries.left > 0
                ? `${st.tries.left} ${st.tries.left === 1 ? 'try' : 'tries'} left`
                : st.tries.need != null
                  ? `Next try at ${st.tries.need.toLocaleString()} more Move points`
                  : 'All tries played'}
            </Text>
          </View>
          {best != null && (
            <Text style={s.soft}>
              Your best today <Text style={s.inkBold}>{best.toLocaleString()}</Text>
              {st.myPlace ? ` · ${ordinal(st.myPlace)} of ${st.players}` : ''}
            </Text>
          )}
          {st.goldenBones > 0 && !st.goldenToday && <Text style={s.softSmall}>Your first Golden Bone today pays {st.goldenBones} Bones.</Text>}
        </View>

        {st.friends.some((f) => !f.me) && (
          <View style={s.panel}>
            <View style={s.rowBetween}>
              <Text style={s.h2}>Your friends today</Text>
              {toBeat && <Text style={s.gold}>Beat {toBeat.name.split(' ')[0]}: {(toBeat.score ?? 0).toLocaleString()}</Text>}
            </View>
            {st.friends.slice(0, 6).map((f) => (
              <View key={f.userId} style={s.personRow}>
                <Face name={f.name} live={f.playing} />
                <Text style={s.personName}>{f.me ? 'You' : f.name}</Text>
                <Text style={s.softSmall}>{f.playing ? 'playing now' : f.peak ? LADDER[f.peak] : ''}</Text>
                <Text style={s.personScore}>{f.score != null ? f.score.toLocaleString() : '–'}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={s.panel}>
          <View style={s.rowBetween}>
            <Text style={s.h2}>Your bag today</Text>
            <Text style={s.softSmall}>from Move points</Text>
          </View>
          <View style={s.bagRow}>
            {(['rewind', 'fetch', 'swap'] as PupSpecial[]).map((k) => (
              <BagButton key={k} k={k} n={st.bag[k]} />
            ))}
          </View>
          {st.next && (
            <Text style={s.softSmall}>
              {st.next.need.toLocaleString()} more Move points for a {SPECIAL_NAME[st.next.kind]}
            </Text>
          )}
        </View>
      </ScrollView>
      <View style={s.bottom}>
        {dailyBones > 0 && <Text style={s.dailyLine}>Today’s first try pays {dailyBones} Bones</Text>}
        {open ? (
          <Pressable onPress={() => begin(open)} style={s.cta} accessibilityRole="button">
            <Text style={s.ctaText}>{open.mode === 'free' ? 'Carry on your free play' : 'Carry on today’s try'}</Text>
          </Pressable>
        ) : st.tries.left > 0 ? (
          <Pressable onPress={() => void start('today')} disabled={phase === 'starting'} style={s.cta} accessibilityRole="button">
            {phase === 'starting' ? <ActivityIndicator color="#fff" /> : <Text style={s.ctaText}>Play today’s yard</Text>}
          </Pressable>
        ) : null}
        <Pressable onPress={() => void start('free')} disabled={phase === 'starting'} style={open || st.tries.left > 0 ? s.ghostBtn : s.cta} accessibilityRole="button">
          <Text style={open || st.tries.left > 0 ? s.ghostText : s.ctaText}>Free play (doesn’t count)</Text>
        </Pressable>
      </View>
      {howTo.open && <HowToPlayCard guide={PUP_HOW_TO} onClose={howTo.close} />}
      <BoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} />
    </SafeAreaView>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <View style={s.stat}>
      <Text style={s.statK} numberOfLines={1}>
        {k}
      </Text>
      <Text style={s.statV} numberOfLines={1}>
        {v}
      </Text>
    </View>
  );
}

function BagButton({ k, n, on, onPress }: { k: PupSpecial; n: number; on?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[s.bagBtn, n <= 0 && { opacity: 0.45 }]}
      accessibilityRole="button"
      accessibilityLabel={`${SPECIAL_NAME[k]}: ${n} left`}
    >
      <View style={[s.bagCircle, { backgroundColor: SPECIAL_TINT[k] }, on && { borderColor: '#ffffff' }]}>
        {SPECIAL_ICON[k]}
        <View style={s.bagCount}>
          <Text style={s.bagCountText}>{n}</Text>
        </View>
      </View>
      <Text style={s.bagName}>{SPECIAL_NAME[k]}</Text>
    </Pressable>
  );
}

const FACE_COLORS = ['#e0559a', '#1f7fb8', '#2fa36b', '#d1423a', '#8371d1', '#c98a3a'];
function Face({ name, live }: { name: string; live?: boolean }) {
  const c = FACE_COLORS[(name.charCodeAt(0) || 0) % FACE_COLORS.length];
  return (
    <View style={[s.face, { backgroundColor: c }]}>
      <Text style={s.faceText}>{(name[0] ?? '?').toUpperCase()}</Text>
      {live && <View style={s.live} />}
    </View>
  );
}

function BoardSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<PupBoardTab>('today');
  const [rows, setRows] = useState<PupPerson[] | null>(null);
  const [me, setMe] = useState<PupPerson | null>(null);
  useEffect(() => {
    if (!open) return;
    setRows(null);
    getPupBoard(tab)
      .then((b) => {
        setRows(b.rows);
        setMe(b.meRow);
      })
      .catch(() => setRows([]));
  }, [open, tab]);
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={s.sheet}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['today', 'friends', 'alltime'] as PupBoardTab[]).map((x) => (
              <Pressable key={x} onPress={() => setTab(x)} style={[s.tab, tab === x && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === x }}>
                <Text style={[s.tabText, tab === x && { color: NAV }]}>{x === 'today' ? 'Today' : x === 'friends' ? 'Friends' : 'All-time'}</Text>
              </Pressable>
            ))}
          </View>
          {!rows ? (
            <ActivityIndicator color={INK} />
          ) : rows.length === 0 ? (
            <Text style={s.soft}>No tries yet.</Text>
          ) : (
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 6 }}>
              {[...rows, ...(me && !rows.some((r) => r.me) ? [me] : [])].map((r) => (
                <View key={r.userId} style={[s.personRow, r.me && { backgroundColor: 'rgba(179,169,243,0.18)', borderRadius: 10, padding: 4 }]}>
                  <Text style={[s.softSmall, { width: 28 }]}>{r.place ?? ''}</Text>
                  <Face name={r.name} />
                  <Text style={s.personName} numberOfLines={1}>
                    {r.me ? 'You' : r.name}
                  </Text>
                  {r.peak != null && <TileIcon level={r.peak} size={22} />}
                  <Text style={s.personScore}>{(r.score ?? 0).toLocaleString()}</Text>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

function DareSheet({ open, friends, score, onClose }: { open: boolean; friends: PupPerson[]; score: number; onClose: () => void }) {
  const [sent, setSent] = useState<Set<string>>(new Set());
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={s.sheet}>
          <Text style={s.h2}>Dare a friend to beat {score.toLocaleString()}</Text>
          <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 6 }}>
            {friends.map((f) => (
              <Pressable
                key={f.userId}
                disabled={sent.has(f.userId)}
                onPress={() =>
                  darePup(f.userId, score)
                    .then(() => setSent((x) => new Set(x).add(f.userId)))
                    .catch((e) => Alert.alert('Couldn’t send it', e instanceof Error ? e.message : 'Try again.'))
                }
                style={s.personRow}
                accessibilityRole="button"
              >
                <Face name={f.name} />
                <Text style={s.personName}>{f.name}</Text>
                <Text style={[s.link, sent.has(f.userId) && { color: SOFT }]}>{sent.has(f.userId) ? 'Sent' : 'Dare'}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: NAV },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  scroll: { padding: 16, gap: 12, paddingBottom: 24 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: font.heading, fontSize: 26, color: INK },
  h1: { fontFamily: font.heading, fontSize: 22, color: INK, textAlign: 'center' },
  h2: { fontFamily: font.heading, fontSize: 16, color: INK },
  big: { fontFamily: font.heading, fontSize: 26, color: INK },
  soft: { fontSize: 14, color: SOFT },
  softSmall: { fontSize: 12.5, color: SOFT },
  inkBold: { color: INK, fontFamily: font.heading },
  gold: { fontSize: 12.5, color: '#f0b45a', fontFamily: font.heading },
  link: { fontSize: 14, color: LAV, fontFamily: font.heading },
  tester: { fontSize: 12.5, color: '#f0b45a' },
  panel: { backgroundColor: PANEL, borderWidth: 1, borderColor: EDGE, borderRadius: 18, padding: 12, gap: 10 },
  golden: { alignItems: 'center', backgroundColor: 'rgba(255,210,63,0.12)', borderColor: 'rgba(255,210,63,0.4)' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  ladderPeek: { flexDirection: 'row', gap: 4, flexWrap: 'wrap' },
  pips: { flexDirection: 'row', gap: 6 },
  pip: { width: 22, height: 22, borderRadius: 7 },
  pipDone: { backgroundColor: '#8371d1' },
  pipReady: { borderWidth: 2, borderColor: '#ffa64a' },
  pipLocked: { borderWidth: 2, borderColor: 'rgba(255,255,255,0.25)', borderStyle: 'dashed' },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  personName: { flex: 1, fontSize: 14, color: INK, fontFamily: font.headingSemibold },
  personScore: { fontSize: 14, color: INK, fontFamily: font.heading, minWidth: 54, textAlign: 'right' },
  face: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  faceText: { color: '#fff', fontSize: 12, fontFamily: font.heading },
  live: { position: 'absolute', right: -1, bottom: -1, width: 9, height: 9, borderRadius: 5, backgroundColor: '#3ddc84', borderWidth: 2, borderColor: NAV },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: LAV, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  pillText: { fontSize: 12.5, color: LAV, fontFamily: font.heading },
  bottom: { paddingHorizontal: 16, paddingBottom: 12, paddingTop: 6, gap: 6 },
  dailyLine: { textAlign: 'center', fontSize: 12.5, color: '#f0b45a', fontFamily: font.headingSemibold },
  cta: { backgroundColor: ORANGE, borderRadius: 16, paddingVertical: 15, alignItems: 'center', minHeight: 50, justifyContent: 'center' },
  ctaText: { color: '#fff', fontSize: 17, fontFamily: font.heading },
  ghostBtn: { paddingVertical: 10, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  ghostText: { color: LAV, fontSize: 14.5, fontFamily: font.heading },
  gameTop: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 6 },
  roundBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  kicker: { fontSize: 13, color: SOFT, fontFamily: font.headingSemibold },
  scores: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 10 },
  stat: { flex: 1, backgroundColor: PANEL, borderWidth: 1, borderColor: EDGE, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 10 },
  statK: { fontSize: 11.5, color: SOFT, fontFamily: font.headingSemibold },
  statV: { fontSize: 19, color: INK, fontFamily: font.heading },
  noteRow: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  note: { fontSize: 13.5, color: '#ffd9a8', fontFamily: font.headingSemibold, textAlign: 'center' },
  board: { backgroundColor: '#22253a', borderWidth: 2, borderColor: '#3a3466', borderRadius: 20 },
  cell: { position: 'absolute', backgroundColor: 'rgba(179,169,243,0.1)' },
  picked: { borderWidth: 3, borderColor: '#ffffff', borderRadius: 16 },
  stuck: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(22,24,38,0.82)', borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 20 },
  stuckTitle: { fontFamily: font.heading, fontSize: 22, color: INK },
  stuckSub: { fontSize: 14, color: SOFT, textAlign: 'center' },
  bagRow: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 12, paddingTop: 12 },
  bagBtn: { alignItems: 'center', gap: 4, minWidth: 72 },
  bagCircle: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#f0b45a' },
  bagCount: { position: 'absolute', right: -6, top: -6, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#d1423a', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  bagCountText: { color: '#fff', fontSize: 11, fontFamily: font.heading },
  bagName: { fontSize: 12, color: '#e4e0fb', fontFamily: font.headingSemibold },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: '#22253a', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 34, gap: 12 },
  tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.1)' },
  tabOn: { backgroundColor: INK },
  tabText: { color: INK, fontFamily: font.headingSemibold, fontSize: 13 },
});
