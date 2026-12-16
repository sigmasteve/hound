import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dailyPlayChanged, useDailyPlayBones, waitingBones } from '../home/dailyPlayBones';
import { ActivityIndicator, Alert, AppState, Modal, Pressable, ScrollView, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { G, Rect } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowCounterClockwiseIcon, BoneIcon, MagnifyingGlassIcon, PauseIcon, PlayIcon, ShuffleIcon, TennisBallIcon, TimerIcon, TrophyIcon, XIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { BackRow } from '../components/HomeButton';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha } from '../theme/tokens';
import { useAuth } from '../auth/AuthContext';
import { useCurrencyName } from '../organizations/useCurrencyName';
import { BonesPacksCard } from '../bones/BonesPacksCard';
import { notifyBonesChanged } from '../bones/bonesChanged';
import { buzz } from '../celebrate/feedback';
import { HAS_3D, HAS_SCREEN_GUARD } from '../health/nativeBuild';
import { openStoreForUpdate } from '../updates/versionGate';
import { ordinal } from '../challenges/lanesApi';
import { BONE_HOW_TO } from './howTo';
import { freePairs, isFree, sameGroup } from './rules';
import type { BonePileHandle } from './BonePile3D';
import {
  askBonePile,
  boneAskState,
  dareBonePile,
  finishBonePile,
  getBoneBoard,
  getBoneState,
  giveBonePile,
  shuffleBonePile,
  startBonePile,
  waveBonePile,
  PILE_NAME,
  type Bag,
  type BoneBoardTab,
  type BoneConfig,
  type BoneFinish,
  type BonePerson,
  type BoneRun,
  type BoneState,
  type Move,
  type SpecialKind,
} from './bonePileApi';

// Bone Pile (0390; Steve, Dec 2026: "Everyone loves Fetch Trail and I want to
// make another one like it. A game similar to Mahjong (Hound themed) ... in
// 3D with texture and as we go through, show anyone that is passed. This is a
// social/fitness with friends app - so each thing needs to add community
// based elements throughout"; the "Bone Pile in 3D" row on
// claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY). Your hound's own tile game:
// tap two free tiles that match. The way in shows today's pile, who of your
// friends is on it, your clubs' pack piles and today's bag of special-ups
// (from Move points); playing, friends' runs race along the strip and
// passing one says so (Wave); stuck, a Golden Bone or your pack; cleared,
// who you passed, the friend ahead, your pack pile and Dare a friend. The
// server deals, reshuffles and checks every match (bone_finish).

let Pile3D: React.ComponentType<any> | null = null;
function pile3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Pile3D) Pile3D = require('./BonePile3D').BonePile3D;
  } catch {
    return null;
  }
  return Pile3D;
}

type Phase = 'home' | 'starting' | 'play' | 'stuck' | 'ending' | 'done';
type Stuck = 'pairs' | 'time';

const SPECIAL_ICON: Record<SpecialKind, (c: string) => React.ReactNode> = {
  sniff: (c) => <MagnifyingGlassIcon size={22} color={c} weight="bold" />,
  dig: (c) => <ShuffleIcon size={22} color={c} weight="bold" />,
  rewind: (c) => <ArrowCounterClockwiseIcon size={22} color={c} weight="bold" />,
  fetch: (c) => <TennisBallIcon size={22} color={c} weight="fill" />,
  zoomies: (c) => <TimerIcon size={22} color={c} weight="fill" />,
};
const SPECIAL_NAME: Record<SpecialKind, string> = { sniff: 'Sniff', dig: 'Dig', rewind: 'Rewind', fetch: 'Fetch', zoomies: 'Zoomies' };
const SPECIAL_TINT: Record<SpecialKind, string> = { sniff: '#7b6ee0', dig: '#c98a3a', rewind: '#1f7fb8', fetch: '#2fa36b', zoomies: '#d1423a' };
const FELT = '#0f2a24';
const INK = '#f3f1e8';
const SOFT = '#a9c7bc';

// A friend's pairs at a moment of their run (their match times, ms).
const pairsAt = (trace: number[], ms: number) => {
  let n = 0;
  for (const t of trace) if (t <= ms) n += 1;
  return n;
};
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, Math.floor(s) % 60)).padStart(2, '0')}`;

// The run as the phone plays it: the current faces and what's gone, the log
// for the server, and the score the server's way (100 × combo a pair, the
// combo growing while each match comes within combo_s of the last).
interface Play {
  run: BoneRun;
  faces: number[];
  removed: boolean[];
  moves: Move[];
  startedAt: number;
  timeS: number;
  pairs: number;
  score: number;
  combo: number;
  comboBest: number;
  lastMatch: number | null;
  stack: { a: number; b: number; pts: number; combo: number; last: number | null }[];
  digsGiven: number;
}

export function BonePileScreen({ onBack, askId }: { onBack: () => void; askId?: number }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(), []);
  const { user } = useAuth();
  const currencyName = useCurrencyName();
  const howTo = useHowToPlay(BONE_HOW_TO);
  const World = pile3D();
  const world = useRef<BonePileHandle | null>(null);

  const [st, setSt] = useState<BoneState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('home');
  const [stuck, setStuck] = useState<Stuck>('pairs');
  const [bag, setBag] = useState<Bag | null>(null);
  const [sel, setSel] = useState(-1);
  const [, setTick] = useState(0);
  const [toast, setToast] = useState<{ text: string; friend?: BonePerson } | null>(null);
  // A match's points pop beside the score, not over the pile.
  const [gain, setGain] = useState<{ pts: number; key: number } | null>(null);
  // 0414: today's first pile pays Bones (any pile, free play too).
  const [daily, reloadDaily] = useDailyPlayBones();
  const dailyBones = waitingBones(daily, 'bone');
  const [done, setDone] = useState<BoneFinish | null>(null);
  const [goldenNext, setGoldenNext] = useState<number | null>(null);
  const [goldenUsed, setGoldenUsed] = useState(0);
  const [asked, setAsked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // Paused (Steve, Dec 2026: "a pause option on bones pile, which hides the
  // screen so folks cannot cheat"): when it started, the clock stopped and the
  // pile covered. Resuming moves the run's start on by the pause, so the move
  // log's times are play time (the server checks they never run ahead of real
  // time, which a pause can't make them do).
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  // One pause a pile (Steve: "Can we only allow one pause a run?"). After it,
  // leaving Hound still covers the pile, but the clock keeps running.
  const [pauseUsed, setPauseUsed] = useState(false);
  const [covered, setCovered] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  // Today's three piles (0393): the one picked on the home screen (null: the
  // next to play) and the one being played (null: free play).
  const [pick, setPick] = useState<number | null>(null);
  const [lvl, setLvl] = useState<number | null>(null);
  const [dareOpen, setDareOpen] = useState(false);
  const [view, setView] = useState({ w: 0, h: 0 });
  // The 3D world mounts with the game; the pile goes in once it has drawn.
  // A ref, not state: start() reads it after its await, when a state value
  // from the render it began in would be stale (Steve's mom, Dec 2026: the
  // 3D world was ready before the deal came back, so start() read "not
  // ready", skipped setPile, and onReady had already run with no pile: an
  // empty table). Whichever of the two finishes last puts the pile in.
  const ready = useRef(false);
  const play = useRef<Play | null>(null);
  // Free shuffles used on this pile (0397).
  const freeUsed = useRef(0);
  const passed = useRef<Set<string>>(new Set());
  const cfg: BoneConfig | null = st?.config ?? null;

  const load = useCallback(() => {
    getBoneState()
      .then((s) => {
        setSt(s);
        setBag(s.bag);
        setError(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load Bone Pile.'));
  }, []);
  useFocusEffect(load);

  const say = (text: string, friend?: BonePerson) => {
    setToast({ text, friend });
    setTimeout(() => setToast((t) => (t && t.text === text ? null : t)), 2600);
  };

  // ── The clock and the race ──
  const elapsedMs = () => (play.current ? (pausedAt ?? Date.now()) - play.current.startedAt : 0);
  const leftS = () => (play.current ? play.current.timeS - elapsedMs() / 1000 : 0);
  useEffect(() => {
    if (phase !== 'play' || pausedAt != null) return;
    const id = setInterval(() => {
      const p = play.current;
      if (!p) return;
      if (leftS() <= 0) {
        setStuck('time');
        setPhase('stuck');
        buzz('warning');
      }
      setTick((n) => n + 1);
    }, 250);
    return () => clearInterval(id);
  }, [phase, pausedAt]);

  // Friends race on the pile being played: their best run on it.
  const friends = useMemo(
    () =>
      (st?.friends ?? [])
        .map((f) => (lvl ? { ...f, trace: f.levels?.[lvl]?.trace ?? [] } : f))
        .filter((f) => !f.me && f.trace.length > 0),
    [st, lvl],
  );

  // Passing someone: their pairs at this second of their run, against yours.
  const checkPasses = () => {
    const p = play.current;
    if (!p) return;
    const ms = elapsedMs();
    for (const f of friends) {
      if (passed.current.has(f.userId)) continue;
      const theirs = pairsAt(f.trace, ms);
      if (theirs > 0 && p.pairs > theirs) {
        passed.current.add(f.userId);
        say(`You passed ${f.name.split(' ')[0]}!`, f);
        buzz('success');
        return;
      }
    }
  };

  // ── Starting ──
  const start = async (mode: 'today' | 'free', level?: number) => {
    if (!HAS_3D) return void openStoreForUpdate();
    // The last pile's run is gone before the world (re)mounts, so its onReady
    // can't draw the old pile.
    play.current = null;
    setPhase('starting');
    try {
      const run = await startBonePile(mode, undefined, mode === 'today' ? level : undefined);
      if (dailyBones > 0) {
        const text = `+${dailyBones} Bones for today's first pile`;
        setToast({ text });
        setTimeout(() => setToast((t) => (t && t.text === text ? null : t)), 2600);
        reloadDaily();
        dailyPlayChanged();
      }
      freeUsed.current = 0;
      setLvl(mode === 'today' ? run.level : null);
      play.current = {
        run,
        faces: run.faces,
        removed: run.faces.map(() => false),
        moves: [],
        startedAt: Date.now(),
        timeS: run.timeS || cfg?.timeS || 360,
        pairs: 0,
        score: 0,
        combo: 0,
        comboBest: 0,
        lastMatch: null,
        stack: [],
        digsGiven: 0,
      };
      passed.current = new Set();
      setBag(run.bag);
      setSel(-1);
      setDone(null);
      setGoldenUsed(0);
      setGoldenNext(cfg?.goldenPrices[0] ?? 100);
      setAsked(null);
      if (ready.current) world.current?.setPile(run.cells, run.faces, play.current.removed);
      setPhase('play');
    } catch (e) {
      setPhase('home');
      Alert.alert('Couldn’t start', e instanceof Error ? e.message : 'Try again.');
    }
  };

  // ── Matching ──
  const t = () => Math.round(elapsedMs());
  const matchPair = (a: number, b: number, kind: 'm' | 'f') => {
    const p = play.current;
    if (!p || !cfg) return;
    const now = t();
    const within = p.lastMatch != null && now - p.lastMatch <= cfg.comboS * 1000;
    const combo = within ? Math.min(cfg.comboCap, p.combo + 1) : 1;
    const pts = cfg.pairPts * combo;
    p.stack.push({ a, b, pts, combo: p.combo, last: p.lastMatch });
    p.moves.push([now, kind, a, b]);
    p.removed[a] = true;
    p.removed[b] = true;
    p.pairs += 1;
    p.score += pts;
    p.combo = combo;
    p.comboBest = Math.max(p.comboBest, combo);
    p.lastMatch = now;
    world.current?.clear(a, b);
    setSel(-1);
    buzz('light');
    if (combo > 1) {
      const key = now;
      setGain({ pts, key });
      setTimeout(() => setGain((g) => (g && g.key === key ? null : g)), 1400);
    }
    checkPasses();
    if (p.removed.every(Boolean)) {
      void end('cleared');
      return;
    }
    if (freePairs(p.run.cells, p.faces, p.removed).length === 0) {
      // No pair left (0397): a free shuffle first, Admin's number a pile, when
      // a shuffle can help (two or more tiles free). Golden Bones are for time.
      const loose = p.removed.filter((r, i) => !r && isFree(p.run.cells, p.removed, i)).length >= 2;
      if (loose && freeUsed.current < (cfg?.freeShuffles ?? 0)) {
        freeUsed.current += 1;
        say('No pairs left: a free shuffle');
        void reshuffle('free');
        return;
      }
      setStuck('pairs');
      setPhase('stuck');
    }
  };

  const onTap = (e: GestureResponderEvent) => {
    const p = play.current;
    if (phase !== 'play' || pausedAt != null || covered || !p || !world.current) return;
    const i = world.current.pick(e.nativeEvent.locationX, e.nativeEvent.locationY, view.w, view.h);
    if (i < 0 || p.removed[i]) return;
    if (!isFree(p.run.cells, p.removed, i)) {
      world.current.shake(i);
      buzz('warning');
      return;
    }
    if (sel < 0 || sel === i) {
      const next = sel === i ? -1 : i;
      setSel(next);
      world.current.select(next);
      return;
    }
    if (sameGroup(p.faces[sel], p.faces[i])) matchPair(sel, i, 'm');
    else {
      setSel(i);
      world.current.select(i);
    }
  };

  // ── Special-ups ──
  const spend = (k: SpecialKind) => setBag((b) => (b ? { ...b, [k]: Math.max(0, b[k] - 1) } : b));
  const useSpecial = async (k: SpecialKind) => {
    const p = play.current;
    if (!p || !bag || bag[k] <= 0 || busy) return;
    const pairs = freePairs(p.run.cells, p.faces, p.removed);
    if (k === 'sniff') {
      if (!pairs.length) return;
      p.moves.push([t(), 'h']);
      world.current?.hint(pairs[0][0], pairs[0][1]);
      spend(k);
      say('Sniff found a pair');
    } else if (k === 'fetch') {
      if (!pairs.length) return;
      spend(k);
      matchPair(pairs[0][0], pairs[0][1], 'f');
    } else if (k === 'rewind') {
      const last = p.stack.pop();
      if (!last) return;
      p.moves.push([t(), 'u']);
      p.removed[last.a] = false;
      p.removed[last.b] = false;
      p.pairs -= 1;
      p.score -= last.pts;
      p.combo = last.combo;
      p.lastMatch = last.last;
      world.current?.restore(last.a, last.b);
      spend(k);
      if (phase === 'stuck') setPhase('play');
    } else if (k === 'zoomies') {
      p.moves.push([t(), 'z']);
      p.timeS += cfg?.zoomiesS ?? 20;
      spend(k);
      say(`Zoomies: +${cfg?.zoomiesS ?? 20} s`);
    } else if (k === 'dig') {
      await reshuffle('dig');
    }
  };

  const reshuffle = async (kind: 'dig' | 'golden' | 'free') => {
    const p = play.current;
    if (!p || busy) return;
    setBusy(true);
    try {
      const r = await shuffleBonePile(p.run.run, p.moves, kind);
      p.faces = r.faces;
      p.removed = r.removed.length ? r.removed : p.removed;
      p.timeS = r.timeS || p.timeS;
      // A shuffle (and the moves before it) is the server's now: Rewind can't
      // reach back past it.
      p.stack = [];
      p.lastMatch = null;
      setBag(r.bag);
      if (kind === 'golden') {
        setGoldenUsed(r.golden);
        setGoldenNext(r.priceNext);
        if (r.bones != null) notifyBonesChanged();
      }
      world.current?.reshuffle(r.faces);
      setPhase('play');
      buzz('success');
    } catch (e) {
      if (kind === 'free') {
        // The server said no (no free shuffle left, or a pair it can see): the
        // stuck card instead.
        setStuck('pairs');
        setPhase('stuck');
      } else Alert.alert(kind === 'golden' ? 'No Golden Bone' : 'No Dig', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  // ── Ask your pack: friends get a push; the first to tap gives you a Dig ──
  const ask = async () => {
    const p = play.current;
    if (!p) return;
    try {
      const id = await askBonePile(p.run.run);
      setAsked(id);
      say('Asked your pack');
    } catch (e) {
      Alert.alert('Couldn’t ask', e instanceof Error ? e.message : 'Try again.');
    }
  };
  useEffect(() => {
    if (phase !== 'stuck' || asked == null) return;
    const id = setInterval(() => {
      boneAskState(asked)
        .then((g) => {
          if (!g) return;
          setAsked(null);
          say(`${g.name.split(' ')[0]} gave you a Dig · +${cfg?.goldenS ?? 30} s`);
          void reshuffle('dig');
        })
        .catch(() => {});
    }, 4000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, asked]);

  // ── Ending ──
  const end = async (ended: 'cleared' | 'time' | 'quit') => {
    const p = play.current;
    if (!p) return;
    setPhase('ending');
    try {
      const r = await finishBonePile(p.run.run, p.moves, ended);
      setDone(r);
      setPhase('done');
      load();
    } catch (e) {
      setPhase('home');
      Alert.alert('That pile didn’t save', e instanceof Error ? e.message : 'Try again.');
    }
  };

  const give = async (id: number) => {
    try {
      await giveBonePile(id);
      say('You gave a Dig');
      load();
    } catch (e) {
      Alert.alert('Couldn’t give it', e instanceof Error ? e.message : 'Try again.');
    }
  };

  // ── Pausing ──
  const pause = () => {
    if (phase !== 'play' || pausedAt != null || pauseUsed) return;
    setPauseUsed(true);
    setPausedAt(Date.now());
    buzz('light');
  };
  const resume = () => {
    if (pausedAt == null) return;
    if (play.current) play.current.startedAt += Date.now() - pausedAt;
    setPausedAt(null);
  };
  // Leaving Hound mid-pile pauses it, so the pile isn't left running or on show.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' || phase !== 'play') return;
      if (!pauseUsed) {
        setPauseUsed(true);
        setPausedAt((cur) => cur ?? Date.now());
      } else {
        setCovered(true);
      }
    });
    return () => sub.remove();
  }, [phase, pauseUsed]);
  // A pile that ends while paused (End from the pause card) starts clean.
  useEffect(() => {
    if (phase !== 'play' && phase !== 'stuck') {
      setPausedAt(null);
      setCovered(false);
    }
    if (phase === 'starting') setPauseUsed(false);
  }, [phase]);

  // ── Views ──
  const p = play.current;
  const left = phase === 'play' || phase === 'stuck' ? leftS() : 0;
  // Fewer than two free tiles left (two stacked, say): no shuffle can help,
  // so the pile can only end.
  const deadEnd = !!p && p.removed.filter((r, i) => !r && isFree(p.run.cells, p.removed, i)).length < 2;
  const askFrom = st?.asks.find((a) => a.id === askId) ?? st?.asks[0] ?? null;

  const inGame = phase === 'play' || phase === 'stuck' || phase === 'ending' || phase === 'starting';
  // No screenshots or screen recordings of a pile (1.4.0, expo-screen-capture).
  useEffect(() => {
    if (!inGame || !HAS_SCREEN_GUARD) return;
    let SC: typeof import('expo-screen-capture') | null = null;
    try {
      SC = require('expo-screen-capture') as typeof import('expo-screen-capture');
      SC.preventScreenCaptureAsync('bone-pile').catch(() => {});
    } catch {
      SC = null;
    }
    return () => {
      SC?.allowScreenCaptureAsync('bone-pile').catch(() => {});
    };
  }, [inGame]);
  // The world unmounts with the game: the next one is a new world, not ready
  // until it says so.
  useEffect(() => {
    if (!inGame) ready.current = false;
  }, [inGame]);

  if (!HAS_3D) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <BackRow label="Back" onBack={onBack} />
        <View style={styles.center}>
          <Text style={styles.h1}>Bone Pile is in 3D</Text>
          <Text style={styles.soft}>Update Hound to 1.3.0 to play.</Text>
          <Button label="Update Hound" variant="primary" onPress={() => void openStoreForUpdate()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {!inGame && <BackRow label="Back" onBack={onBack} />}
      {inGame && (
        <View style={styles.gameTop}>
          <Pressable
            onPress={() =>
              Alert.alert('End this pile?', `It counts as it stands: ${p?.score.toLocaleString() ?? 0}.`, [
                { text: 'Keep playing', style: 'cancel' },
                { text: 'End', style: 'destructive', onPress: () => void end('quit') },
              ])
            }
            hitSlop={10}
            style={styles.roundBtn}
            accessibilityRole="button"
            accessibilityLabel="End this pile"
          >
            <XIcon size={18} color={INK} weight="bold" />
          </Pressable>
          {phase === 'play' && !pauseUsed && (
            <Pressable onPress={pause} hitSlop={10} style={styles.roundBtn} accessibilityRole="button" accessibilityLabel="Pause: the clock stops and the pile is hidden">
              <PauseIcon size={18} color={INK} weight="fill" />
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            {toast ? (
              <View style={styles.toast}>
                <Text style={styles.toastText} numberOfLines={1}>
                  {toast.text}
                </Text>
                {toast.friend && (
                  <Pressable
                    onPress={() => {
                      const f = toast.friend!;
                      waveBonePile(f.userId).catch(() => {});
                      setToast(null);
                    }}
                    style={styles.wave}
                    accessibilityRole="button"
                  >
                    <Text style={styles.waveText}>Wave</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <Race friends={friends} ms={elapsedMs()} me={p?.pairs ?? 0} total={p ? p.run.cells.length / 2 : 72} />
            )}
          </View>
        </View>
      )}
      {inGame && (
        <View style={styles.hud}>
          {lvl != null && <Text style={styles.pileTag}>{`${lvl} · ${PILE_NAME[lvl]}`}</Text>}
          <Text style={styles.soft}>
            Time <Text style={styles.ink}>{clock(left)}</Text>
          </Text>
          {(p?.combo ?? 0) > 1 && <Text style={styles.combo}>Combo ×{p?.combo}</Text>}
          {gain && <Text style={styles.gain}>+{gain.pts.toLocaleString()}</Text>}
          <Text style={[styles.score, gain && { marginLeft: 0 }]}>{(p?.score ?? 0).toLocaleString()}</Text>
          <Text style={styles.soft}>pts</Text>
        </View>
      )}

      {/* The pile: the 3D world, picking by tap while playing. */}
      {inGame && World && (
        <View style={styles.pile} onLayout={(e) => setView({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          {view.w > 0 && (
            <World
              ref={world}
              w={view.w}
              h={view.h}
              insets={{ top: 8, bottom: 8, left: 6, right: 6 }}
              onReady={() => {
                ready.current = true;
                const q = play.current;
                if (q) world.current?.setPile(q.run.cells, q.faces, q.removed);
              }}
            />
          )}
          <Pressable style={StyleSheet.absoluteFill} onPress={onTap} accessibilityLabel="The pile: tap two free tiles that match" />
          {phase === 'play' && !howTo.open && <HowToPlayButton onPress={howTo.reopen} style={styles.howBtn} />}
          {howTo.open && <HowToPlayCard guide={BONE_HOW_TO} onClose={howTo.close} />}
          {phase === 'starting' && <ActivityIndicator style={StyleSheet.absoluteFill} color={INK} />}
          {pausedAt != null && (
            <View style={styles.paused}>
              <PauseIcon size={40} color={INK} weight="fill" />
              <Text style={styles.pausedTitle}>Paused</Text>
              <Text style={styles.pausedSub}>The clock has stopped and the pile is hidden until you come back. This is the pile's one pause.</Text>
              <Pressable onPress={resume} style={styles.resumeBtn} accessibilityRole="button">
                <PlayIcon size={18} color="#fff" weight="fill" />
                <Text style={styles.playText}>Resume</Text>
              </Pressable>
            </View>
          )}
          {covered && pausedAt == null && (
            <View style={styles.paused}>
              <TimerIcon size={40} color={INK} weight="fill" />
              <Text style={styles.pausedTitle}>Back to your pile</Text>
              <Text style={styles.pausedSub}>The pile hides when you leave Hound. You&apos;ve used this pile&apos;s pause, so the clock kept running.</Text>
              <Pressable onPress={() => setCovered(false)} style={styles.resumeBtn} accessibilityRole="button">
                <PlayIcon size={18} color="#fff" weight="fill" />
                <Text style={styles.playText}>Show the pile</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
      {inGame && bag && (
        <View style={styles.specials}>
          {(['sniff', 'dig', 'rewind', 'fetch', 'zoomies'] as SpecialKind[]).map((k) => (
            <Pressable key={k} onPress={() => void useSpecial(k)} disabled={bag[k] <= 0 || busy || pausedAt != null || covered} style={[styles.special, (bag[k] <= 0 || pausedAt != null || covered) && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={`${SPECIAL_NAME[k]}: ${bag[k]} left`}>
              <View style={[styles.specialDot, { backgroundColor: SPECIAL_TINT[k] }]}>
                {SPECIAL_ICON[k]('#fff')}
                <Text style={styles.badge}>{bag[k]}</Text>
              </View>
              <Text style={styles.specialName}>{SPECIAL_NAME[k]}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Stuck: a Golden Bone, your pack, a Dig, or end it. */}
      {phase === 'stuck' && (
        <View style={styles.stuck}>
          <Text style={styles.stuckTitle}>{stuck === 'time' ? 'Out of time' : 'No pairs left'}</Text>
          {(() => {
            const ahead = friends.find((f) => pairsAt(f.trace, elapsedMs()) > (p?.pairs ?? 0));
            return ahead ? <Text style={styles.stuckSub}>{ahead.name.split(' ')[0]} is {pairsAt(ahead.trace, elapsedMs()) - (p?.pairs ?? 0)} pairs ahead</Text> : null;
          })()}
          {deadEnd && stuck === 'pairs' && <Text style={styles.stuckSub}>The last tiles are stacked: this pile ends here.</Text>}
          {!(deadEnd && stuck === 'pairs') && goldenNext != null && goldenUsed < (cfg?.goldenPrices.length ?? 5) ? (
            <Pressable onPress={() => void reshuffle('golden')} disabled={busy} style={styles.golden} accessibilityRole="button">
              <BoneIcon size={20} color="#3a2a05" weight="fill" />
              <Text style={styles.goldenText}>
                Golden Bone · {goldenNext} {currencyName}
              </Text>
            </Pressable>
          ) : null}
          {!deadEnd && !st?.askToday && asked == null && (
            <Pressable onPress={() => void ask()} style={styles.askBtn} accessibilityRole="button">
              <Text style={styles.askText}>Ask your pack for a Dig · +{cfg?.goldenS ?? 30} s</Text>
            </Pressable>
          )}
          {asked != null && <Text style={styles.stuckSub}>Asked your pack · waiting for a Dig…</Text>}
          <View style={{ flexDirection: 'row', gap: 16 }}>
            {stuck === 'pairs' && !deadEnd && (bag?.dig ?? 0) > 0 && (
              <Pressable onPress={() => void reshuffle('dig')} hitSlop={8}>
                <Text style={styles.link}>Use a Dig ({bag?.dig})</Text>
              </Pressable>
            )}
            <Pressable onPress={() => void end(stuck === 'time' ? 'time' : 'quit')} hitSlop={8}>
              <Text style={styles.linkSoft}>End at {(p?.score ?? 0).toLocaleString()}</Text>
            </Pressable>
          </View>
          {user && (
            <View style={{ alignSelf: 'stretch' }}>
              <BonesPacksCard userId={user.id} currencyName={currencyName} onCredited={() => notifyBonesChanged()} />
            </View>
          )}
        </View>
      )}

      {!inGame && phase !== 'done' && (
        <ScrollView contentContainerStyle={styles.home}>
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.h1}>Bone Pile</Text>
              <Text style={styles.soft}>Match the tiles before the clock runs out</Text>
            </View>
            <Pressable onPress={() => setBoardOpen(true)} style={styles.chipBtn} accessibilityRole="button">
              <TrophyIcon size={16} color={INK} weight="fill" />
              <Text style={styles.chipText}>{st?.myPlace ? `${ordinal(st.myPlace)} today` : 'Board'}</Text>
            </Pressable>
          </View>
          {error && <Text style={styles.soft}>{error}</Text>}
          {!st && !error && <ActivityIndicator color={INK} />}

          {/* Today's three piles (0393): the same layouts for everyone, harder
              each time (0395: a new layout each day, a fresh deal each start);
              each opens once the one before is played. Your day is the three
              bests added up. */}
          {st && st.piles.length > 0 && (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>Today’s piles</Text>
                <Text style={styles.soft}>{st.myBest ? `${st.myBest.score.toLocaleString()} today` : 'All three add up'}</Text>
              </View>
              <View style={styles.pileRow}>
                {st.piles.map((x) => {
                  const on = (pick ?? st.nextLevel) === x.level;
                  return (
                    <Pressable
                      key={x.level}
                      onPress={() => x.open && setPick(x.level)}
                      disabled={!x.open}
                      style={[styles.pileTile, on && x.open && styles.pileTileOn, !x.open && { opacity: 0.5 }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on, disabled: !x.open }}
                      accessibilityLabel={`Pile ${x.level}, ${PILE_NAME[x.level]}, ${x.tiles} tiles, ${x.types} kinds${x.best ? `, best ${x.best.score}` : ''}${x.open ? '' : ', locked'}`}
                    >
                      <PileStack level={x.level} />
                      <Text style={styles.pileName}>{`${x.level} · ${PILE_NAME[x.level]}`}</Text>
                      <Text style={styles.pileSub}>
                        {x.tiles} tiles · {Math.round(x.timeS / 60)} min
                      </Text>
                      {/* 0395: how many kinds of tile it's dealt from. */}
                      <Text style={styles.pileSub}>{x.types} kinds</Text>
                      <Text style={[styles.pileBest, x.best?.cleared && { color: '#3ddc84' }]} numberOfLines={1}>
                        {!x.open ? `After pile ${x.level - 1}` : x.best ? `${x.best.cleared ? '✓ ' : ''}${x.best.score.toLocaleString()}` : 'Not yet'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {askFrom && !st?.giftToday && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{askFrom.name.split(' ')[0]} is stuck</Text>
              <Text style={styles.soft}>Give them a Dig from your bag.</Text>
              <Button label="Give a Dig" small variant="primary" onPress={() => void give(askFrom.id)} />
            </View>
          )}

          {st && (
            <View style={styles.card}>
              {/* The title, then the score to beat on its own line (Steve's
                  screenshot, Dec 2026: side by side it ran off the card). */}
              <View style={{ gap: 2 }}>
                <Text style={styles.cardTitle}>Your friends on today’s piles</Text>
                {(() => {
                  const best = st.friends.find((f) => !f.me && f.score != null);
                  return best ? (
                    <Text style={styles.beat} numberOfLines={1}>
                      Beat {best.name.split(' ')[0]}: {best.score?.toLocaleString()}
                    </Text>
                  ) : null;
                })()}
              </View>
              {st.friends.length === 0 ? (
                <Text style={styles.soft}>Nobody yet. Be the first.</Text>
              ) : (
                st.friends.slice(0, 6).map((f) => (
                  <View key={f.userId} style={styles.friendRow}>
                    <Face name={f.name} me={f.me} live={f.playing} />
                    <Text style={styles.friendName} numberOfLines={1}>
                      {f.me ? 'You' : f.name}
                    </Text>
                    <Text style={styles.soft}>{f.playing ? 'playing now' : f.cleared ? 'cleared' : f.pairs != null ? `${f.pairs} pairs` : ''}</Text>
                    <Text style={styles.friendScore}>{f.score != null ? f.score.toLocaleString() : '–'}</Text>
                  </View>
                ))
              )}
            </View>
          )}

          {/* Every club's pack pile in one card, a row each, the biggest
              first (Steve's screenshot: a card a club, and long names pushed
              the count off the screen). */}
          {st && st.packs.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{st.packs.length === 1 ? 'Your club’s pack pile' : 'Your clubs’ pack piles'}</Text>
              {[...st.packs]
                .sort((a, b) => b.pairs / Math.max(1, b.goal) - a.pairs / Math.max(1, a.goal))
                .map((k) => (
                  <View key={k.clubId} style={{ gap: 5 }}>
                    <View style={styles.packRow}>
                      <Text style={styles.packName} numberOfLines={1}>
                        {k.name}
                      </Text>
                      <Text style={styles.packCount}>
                        {k.pairs.toLocaleString()} / {k.goal.toLocaleString()}
                        {k.mine ? ` · you ${k.mine}` : ''}
                      </Text>
                    </View>
                    <View style={styles.bar}>
                      <View style={[styles.barFill, { width: `${Math.min(100, Math.round((100 * k.pairs) / Math.max(1, k.goal)))}%` }]} />
                    </View>
                  </View>
                ))}
              <Text style={styles.soft}>Every pair anyone in the club matches this week counts.</Text>
            </View>
          )}

          {st && (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.cardTitle}>Your bag today</Text>
                <Text style={styles.soft}>from {st.points.all.toLocaleString()} Move points</Text>
              </View>
              <View style={styles.specials}>
                {(['sniff', 'dig', 'rewind', 'fetch', 'zoomies'] as SpecialKind[]).map((k) => (
                  <View key={k} style={[styles.special, (st.bag[k] ?? 0) <= 0 && { opacity: 0.4 }]}>
                    <View style={[styles.specialDot, { backgroundColor: SPECIAL_TINT[k] }]}>
                      {SPECIAL_ICON[k]('#fff')}
                      <Text style={styles.badge}>{st.bag[k]}</Text>
                    </View>
                    <Text style={styles.specialName}>{SPECIAL_NAME[k]}</Text>
                  </View>
                ))}
              </View>
              {st.next && (
                <Text style={[styles.soft, { textAlign: 'center' }]}>
                  {SPECIAL_NAME[st.next.kind]} at {st.next.need.toLocaleString()} more
                </Text>
              )}
            </View>
          )}
        </ScrollView>
      )}

      {phase === 'done' && done && (
        <ScrollView contentContainerStyle={styles.home}>
          <Text style={styles.h1}>
            {done.level ? `Pile ${done.level} ${done.cleared ? 'cleared!' : 'over'}` : done.cleared ? 'Pile cleared!' : 'Pile over'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <Text style={styles.place}>{done.place ? ordinal(done.place) : '–'}</Text>
            <Text style={[styles.soft, { paddingBottom: 8, flexShrink: 1 }]}>
              of {done.players} today · {(done.dayScore ?? done.score).toLocaleString()}
              {done.dayScore != null ? ` (${(st?.piles.filter((x) => x.best).length ?? 1)} of 3 piles)` : ''}
            </Text>
          </View>
          {done.nextLevel != null && (
            <Pressable onPress={() => void start('today', done.nextLevel ?? undefined)} style={styles.playBtn} accessibilityRole="button">
              <Text style={styles.playText}>{`Next: pile ${done.nextLevel} · ${PILE_NAME[done.nextLevel]}`}</Text>
            </Pressable>
          )}
          {done.passed.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>You passed today</Text>
              <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
                {done.passed.map((f) => (
                  <View key={f.userId} style={{ alignItems: 'center', gap: 4 }}>
                    <Face name={f.name} size={40} />
                    <Text style={styles.friendName}>{f.name.split(' ')[0]}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}
          {done.ahead && (
            <View style={[styles.card, styles.rowCard]}>
              <Face name={done.ahead.name} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{done.ahead.name.split(' ')[0]} is still ahead</Text>
                <Text style={styles.soft}>
                  {done.ahead.score.toLocaleString()} · {(done.ahead.score - done.score).toLocaleString()} more
                </Text>
              </View>
              <Button label="Race again" small variant="primary" onPress={() => void start('today', done.level ?? undefined)} />
            </View>
          )}
          {done.pack.map((k) => (
            <View key={k.clubId} style={styles.card}>
              <Text style={styles.cardTitle}>
                +{k.mineAdded} pairs for {k.name}
              </Text>
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${Math.min(100, Math.round((100 * k.pairs) / Math.max(1, k.goal)))}%` }]} />
              </View>
            </View>
          ))}
          <View style={styles.card}>
            {(() => {
              const base = done.pairs * (cfg?.pairPts ?? 100);
              const time = done.cleared ? done.timeLeftS * (cfg?.secPts ?? 10) : 0;
              const combo = Math.max(0, done.score - base - time);
              return (
                <>
                  <Line k={`${done.pairs} pairs`} v={base.toLocaleString()} />
                  {combo > 0 && <Line k={`Combos (best ×${done.comboBest})`} v={combo.toLocaleString()} />}
                  {done.cleared && <Line k={`Time left ${clock(done.timeLeftS)}`} v={time.toLocaleString()} />}
                </>
              );
            })()}
            <Line k="Score" v={done.score.toLocaleString()} strong />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button label="Dare a friend" onPress={() => setDareOpen(true)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Free play" variant="primary" onPress={() => void start('free')} />
            </View>
          </View>
          <Button label="Back to Bone Pile" variant="ghost" onPress={() => setPhase('home')} />
        </ScrollView>
      )}

      {/* Pinned under the scroll on a solid bar, full width (Steve's
          screenshot, Dec 2026: it floated over the last card). */}
      {!inGame && phase !== 'done' && (
        <View style={styles.pinned}>
          {(() => {
            const piles = st?.piles ?? [];
            const chosen = piles.find((x) => x.level === (pick ?? st?.nextLevel)) ?? null;
            const label = chosen
              ? `${chosen.best ? 'Play again' : 'Play'}: pile ${chosen.level} · ${PILE_NAME[chosen.level]}`
              : st?.myBest
                ? 'Play today’s pile again'
                : 'Play today’s pile';
            return (
              <Pressable
                onPress={() => void start('today', chosen?.level)}
                disabled={!st?.canPlay}
                style={({ pressed }) => [styles.playBtn, !st?.canPlay && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}
                accessibilityRole="button"
                accessibilityState={{ disabled: !st?.canPlay }}
              >
                <Text style={styles.playText}>{label}</Text>
                {dailyBones > 0 && <Text style={[styles.playText, { fontSize: 13, opacity: 0.9 }]}>+{dailyBones} Bones for today's first pile</Text>}
              </Pressable>
            );
          })()}
          <Pressable onPress={() => void start('free')} disabled={!st?.canPlay} hitSlop={8} style={{ alignSelf: 'center', minHeight: 32, justifyContent: 'center' }}>
            <Text style={styles.link}>Free play: any pile</Text>
          </Pressable>
        </View>
      )}

      <BoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} />
      <DareSheet open={dareOpen} friends={(st?.friends ?? []).filter((f) => !f.me)} score={done?.score ?? 0} onClose={() => setDareOpen(false)} />
    </SafeAreaView>
  );
}

// ── Pieces ──

// A pile's picture: one, two or three layers of tiles.
function PileStack({ level }: { level: number }) {
  const w = 54;
  const h = 34;
  const tiles: { x: number; y: number; l: number }[] = [];
  const base = [0, 1, 2, 3];
  for (let l = 0; l < level; l += 1) {
    const n = base.length - l;
    for (let i = 0; i < n; i += 1) tiles.push({ x: 2 + l * 6 + i * 12, y: 18 - l * 7, l });
  }
  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {tiles.map((t, i) => (
        <G key={i}>
          <Rect x={t.x} y={t.y + 3} width={11} height={13} rx={2.5} fill="#b58a52" />
          <Rect x={t.x} y={t.y} width={11} height={13} rx={2.5} fill={t.l === level - 1 ? '#fff6e4' : '#efe2c8'} stroke="rgba(0,0,0,0.18)" strokeWidth={0.6} />
        </G>
      ))}
    </Svg>
  );
}

const TINTS = ['#e0559a', '#1f7fb8', '#2fa36b', '#e0a92e', '#8a5a2b', '#5a4fb0', '#d1423a'];
const tintOf = (name: string) => TINTS[Math.abs([...name].reduce((h, c) => h * 31 + c.charCodeAt(0), 7)) % TINTS.length];
function Face({ name, size = 30, me, live }: { name: string; size?: number; me?: boolean; live?: boolean }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: me ? '#7b6ee0' : tintOf(name), alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontFamily: font.heading, fontSize: size * 0.42 }}>{(name || '?')[0].toUpperCase()}</Text>
      {live && <View style={{ position: 'absolute', right: -1, bottom: -1, width: 10, height: 10, borderRadius: 5, backgroundColor: '#3ddc84', borderWidth: 2, borderColor: FELT }} />}
    </View>
  );
}

// The race: friends' best runs today at this second, you among them.
function Race({ friends, ms, me, total }: { friends: BonePerson[]; ms: number; me: number; total: number }) {
  const [w, setW] = useState(0);
  const pts = [...friends.map((f) => ({ key: f.userId, name: f.name, n: pairsAt(f.trace, ms), me: false })), { key: 'me', name: 'You', n: me, me: true }].sort((a, b) => a.n - b.n);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width - 30)} style={{ height: 34, justifyContent: 'center' }} accessibilityLabel={`${me} of ${total} pairs`}>
      <View style={{ position: 'absolute', left: 15, right: 15, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.15)' }} />
      <View style={{ position: 'absolute', left: 15, width: Math.max(0, (w * me) / total), height: 5, borderRadius: 3, backgroundColor: '#f08a24' }} />
      {w > 0 &&
        pts.map((p) => (
          <View key={p.key} style={{ position: 'absolute', left: 15 + (w * Math.min(p.n, total)) / total - (p.me ? 15 : 11), top: p.me ? 2 : 6, borderRadius: 20, borderWidth: 2, borderColor: p.me ? '#f08a24' : FELT }}>
            <Face name={p.name} size={p.me ? 26 : 18} me={p.me} />
          </View>
        ))}
    </View>
  );
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: strong ? INK : '#d9e8e2', fontSize: strong ? 16 : 13.5, fontFamily: strong ? font.heading : undefined }}>{k}</Text>
      <Text style={{ color: INK, fontSize: strong ? 20 : 13.5, fontFamily: font.heading }}>{v}</Text>
    </View>
  );
}

function BoardSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<BoneBoardTab>('today');
  const [rows, setRows] = useState<BonePerson[] | null>(null);
  const [me, setMe] = useState<BonePerson | null>(null);
  useEffect(() => {
    if (!open) return;
    setRows(null);
    getBoneBoard(tab)
      .then((b) => {
        setRows(b.rows);
        setMe(b.meRow);
      })
      .catch(() => setRows([]));
  }, [open, tab]);
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={sheet.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={sheet.body}>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['today', 'friends', 'alltime'] as BoneBoardTab[]).map((x) => (
              <Pressable key={x} onPress={() => setTab(x)} style={[sheet.tab, tab === x && sheet.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === x }}>
                <Text style={[sheet.tabText, tab === x && { color: FELT }]}>{x === 'today' ? 'Today' : x === 'friends' ? 'Friends' : 'All-time'}</Text>
              </Pressable>
            ))}
          </View>
          {!rows ? (
            <ActivityIndicator color={INK} />
          ) : rows.length === 0 ? (
            <Text style={{ color: SOFT }}>No piles yet.</Text>
          ) : (
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 6 }}>
              {[...rows, ...(me && !rows.some((r) => r.me) ? [me] : [])].map((r, i) => (
                <View key={r.userId + i} style={[sheet.row, r.me && { backgroundColor: 'rgba(123,110,224,0.25)' }]}>
                  <Text style={{ color: SOFT, width: 24 }}>{i + 1}</Text>
                  <Face name={r.name} size={26} me={r.me} />
                  <Text style={{ color: INK, flex: 1 }} numberOfLines={1}>
                    {r.me ? 'You' : r.name}
                  </Text>
                  {r.golden > 0 && <Text style={{ color: '#f0b45a', fontSize: 12 }}>×{r.golden}</Text>}
                  <Text style={{ color: INK, fontFamily: font.heading }}>{(r.score ?? 0).toLocaleString()}</Text>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

function DareSheet({ open, friends, score, onClose }: { open: boolean; friends: BonePerson[]; score: number; onClose: () => void }) {
  const [sent, setSent] = useState<Set<string>>(new Set());
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <View style={sheet.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={sheet.body}>
          <Text style={{ color: INK, fontFamily: font.heading, fontSize: 17 }}>Dare a friend to beat {score.toLocaleString()}</Text>
          {friends.length === 0 && <Text style={{ color: SOFT }}>Add friends to dare them.</Text>}
          <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 6 }}>
            {friends.map((f) => (
              <Pressable
                key={f.userId}
                disabled={sent.has(f.userId)}
                onPress={() =>
                  dareBonePile(f.userId, score)
                    .then(() => setSent((s) => new Set(s).add(f.userId)))
                    .catch((e) => Alert.alert('Couldn’t send it', e instanceof Error ? e.message : 'Try again.'))
                }
                style={sheet.row}
                accessibilityRole="button"
              >
                <Face name={f.name} size={26} />
                <Text style={{ color: INK, flex: 1 }}>{f.name}</Text>
                <Text style={{ color: sent.has(f.userId) ? SOFT : '#f0b45a', fontFamily: font.headingSemibold }}>{sent.has(f.userId) ? 'Sent' : 'Dare'}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const sheet = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  body: { backgroundColor: '#163a32', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 34, gap: 12 },
  tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.1)' },
  tabOn: { backgroundColor: INK },
  tabText: { color: INK, fontFamily: font.headingSemibold, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 10 },
});

function makeStyles() {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: FELT },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
    home: { padding: 16, gap: 12, paddingBottom: 24 },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    h1: { color: INK, fontFamily: font.heading, fontSize: 26 },
    soft: { color: SOFT, fontSize: 13 },
    ink: { color: INK, fontFamily: font.headingSemibold },
    chipBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.1)' },
    chipText: { color: INK, fontFamily: font.headingSemibold, fontSize: 13 },
    card: { backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 18, padding: 12, gap: 10 },
    rowCard: { flexDirection: 'row', alignItems: 'center' },
    cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    cardTitle: { color: INK, fontFamily: font.heading, fontSize: 15 },
    beat: { color: '#f0b45a', fontFamily: font.headingSemibold, fontSize: 12.5 },
    friendRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    friendName: { color: INK, fontFamily: font.headingSemibold, fontSize: 14, flex: 1 },
    friendScore: { color: INK, fontFamily: font.heading, fontSize: 14, minWidth: 50, textAlign: 'right' },
    bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.14)' },
    barFill: { height: 6, borderRadius: 3, backgroundColor: '#3ddc84' },
    pinned: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 6, backgroundColor: FELT, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.18)' },
    pileRow: { flexDirection: 'row', gap: 8 },
    pileTile: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 10, paddingHorizontal: 4, borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.12)', backgroundColor: 'rgba(255,255,255,0.04)' },
    pileTileOn: { borderColor: '#f08a24', backgroundColor: 'rgba(240,138,36,0.12)' },
    pileName: { color: INK, fontFamily: font.heading, fontSize: 14, marginTop: 4 },
    pileSub: { color: SOFT, fontSize: 11.5 },
    pileBest: { color: INK, fontFamily: font.headingSemibold, fontSize: 13, marginTop: 2 },
    pileTag: { color: '#fff', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, fontFamily: font.headingSemibold, fontSize: 12, overflow: 'hidden' },
    playBtn: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f08a24' },
    playText: { color: '#fff', fontFamily: font.heading, fontSize: 17 },
    packRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
    packName: { flex: 1, color: INK, fontFamily: font.headingSemibold, fontSize: 14 },
    packCount: { flexShrink: 0, color: SOFT, fontSize: 13 },
    gameTop: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingTop: 6 },
    roundBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)' },
    // Solid, so no tile shows through while paused.
    paused: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: FELT, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 28 },
    pausedTitle: { color: INK, fontFamily: font.heading, fontSize: 24 },
    pausedSub: { color: SOFT, fontSize: 14, textAlign: 'center', lineHeight: 20 },
    resumeBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, paddingHorizontal: 32, borderRadius: 14, backgroundColor: '#f08a24', marginTop: 6 },
    hud: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6 },
    combo: { color: '#fff', backgroundColor: '#f08a24', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, fontFamily: font.heading, fontSize: 12, overflow: 'hidden' },
    score: { marginLeft: 'auto', color: INK, fontFamily: font.heading, fontSize: 22 },
    pile: { flex: 1, marginHorizontal: 6 },
    howBtn: { position: 'absolute', right: 10, top: 10 },
    toast: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 18, backgroundColor: '#f08a24' },
    gain: { marginLeft: 'auto', color: '#f0b45a', fontFamily: font.heading, fontSize: 16 },
    toastText: { flex: 1, color: '#fff', fontFamily: font.heading, fontSize: 14 },
    wave: { backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
    waveText: { color: '#e0559a', fontFamily: font.heading, fontSize: 13 },
    specials: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 8 },
    special: { flex: 1, alignItems: 'center', gap: 4 },
    specialDot: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#f0b45a' },
    badge: { position: 'absolute', right: -7, top: -7, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: '#d1423a', color: '#fff', fontFamily: font.heading, fontSize: 11, textAlign: 'center', lineHeight: 20, overflow: 'hidden' },
    specialName: { color: '#d9e8e2', fontFamily: font.headingSemibold, fontSize: 11.5 },
    stuck: { position: 'absolute', left: 14, right: 14, bottom: 24, backgroundColor: '#fffaf0', borderRadius: 20, padding: 16, gap: 10, alignItems: 'center' },
    stuckTitle: { color: '#1b1d29', fontFamily: font.heading, fontSize: 20 },
    stuckSub: { color: '#6b6879', fontSize: 13 },
    golden: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 13, borderRadius: 14, backgroundColor: '#e8b923' },
    goldenText: { color: '#3a2a05', fontFamily: font.heading, fontSize: 16 },
    askBtn: { alignSelf: 'stretch', alignItems: 'center', padding: 11, borderRadius: 14, borderWidth: 2, borderColor: '#7b6ee0' },
    askText: { color: '#5b4fc4', fontFamily: font.heading, fontSize: 15 },
    link: { color: '#7b6ee0', fontFamily: font.headingSemibold, fontSize: 13 },
    linkSoft: { color: '#6b6879', fontFamily: font.headingSemibold, fontSize: 13 },
    place: { color: INK, fontFamily: font.heading, fontSize: 46, letterSpacing: -1 },
  });
}
