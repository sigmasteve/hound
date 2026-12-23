import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftIcon, CarProfileIcon, FeatherIcon, LightningIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { GolferPicker } from '../components/GolferPicker';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { DUNK_HOW_TO } from '../dunk/howTo';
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
import { useGolfer } from '../three/golferPref';
import { countSponsor, flushSponsorCounts, openSponsor, PLACEMENTS, type LiveSponsor, type SponsorPlacement } from '../sponsors/sponsorApi';
import {
  dunkSponsorVisit,
  getDunkState,
  roundsReady,
  sendDunk,
  startDunkRound,
  type DunkAttempt,
  type DunkRound,
  type DunkSent,
  type DunkSponsor,
  type DunkState,
} from '../challenges/dunkApi';
import {
  ARROW,
  DUNKS,
  DUNKS_A_ROUND,
  LINE_PX,
  RUN_MS,
  STEP_TICKS_MS,
  TURN_FIRE,
  TURN_LIFT,
  beatFor,
  beatOffsets,
  bestTwo,
  dirOf,
  dunkDef,
  grade,
  hangMs,
  madeDunk,
  turning,
  type DunkId,
  type Grade,
  type Pt,
  type Swipe,
} from '../dunk/rules';
import { IDLE_VIEW, type DunkView } from '../dunk/geom';
import type { Dunk3DProps } from '../dunk/Dunk3D';

// Hound Dunk (0384): three dunks a round, the best two count. Pick a dunk, tap
// Go: your dunker runs in from the top of the key; swipe up as the ring closes
// to jump, then swipe each arrow as its ring closes in the air. The phone
// grades every swipe the server's way (dunk/rules.ts) so the dunk plays out
// at once; each dunk is sent as it lands and the five judges' cards are the
// server's answer. The court never scrolls away; the dunks and Go sit under it.
//
// 3D only (HAS_3D, 1.3.0), like the 3-Point Contest: older builds see how to
// get it.
//
// The sponsor (the `dunk` surface): "Presented by" over the strip, their name
// at centre court and a banner from the rafters (the 3D world draws them),
// their car parked under the rim for anyone who visits their page (jump it
// for +3), and their message after a round.

type Phase = 'ready' | 'starting' | 'run' | 'air' | 'land' | 'done';
type Hit = { k: Swipe | null; g: Grade; at: number };

// The rings close over this long before each beat.
const RING_MS = 650;
// The five cards take this long to go up (180 ms apart, 260 ms each), then
// the total shows this long before the next dunk.
const CARDS_MS = 1000;
const NEXT_MS = 1700;

let Court3D: React.ComponentType<Dunk3DProps> | null = null;
function court3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Court3D) Court3D = require('../dunk/Dunk3D').Dunk3D as React.ComponentType<Dunk3DProps>;
  } catch {
    return null;
  }
  return Court3D;
}

// The state's sponsor in the shape the shared counting and link take.
function asLive(sp: DunkSponsor): LiveSponsor {
  return {
    id: sp.campaign,
    name: sp.name,
    logo: sp.logoUrl,
    color: sp.color,
    link: sp.link,
    label: sp.linkLabel,
    message: sp.message,
    sign: sp.sign,
    placements: sp.placements.filter((p): p is SponsorPlacement => (PLACEMENTS as string[]).includes(p)),
    endsAt: '',
    continuesLeft: 0,
    lookTreats: 0,
    lookDone: false,
    target: null,
    prizeNote: null,
  };
}

const gradeWord = (g: Grade, dt: number | null, wrong: boolean) => (g === 'perfect' ? 'Perfect!' : g === 'good' ? 'Good' : wrong ? 'Wrong way' : dt == null ? 'Missed it' : dt < 0 ? 'Early' : 'Late');
const dots = (diff: number) => '●'.repeat(diff + 1) + '○'.repeat(6 - diff);

export function DunkScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { sw } = useStepsWord();
  const [golfer] = useGolfer();
  const howTo = useHowToPlay(DUNK_HOW_TO);
  const [s, setS] = useState<DunkState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [pick, setPick] = useState<DunkId>('slam');
  const [jumpCar, setJumpCar] = useState(true);
  const [boardOpen, setBoardOpen] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [flash, setFlash] = useState<{ text: string; tone: 'good' | 'gold' | 'miss' } | null>(null);
  const [gift, setGift] = useState<string | null>(null);
  const [last, setLast] = useState<DunkAttempt | null>(null);
  const [showTotal, setShowTotal] = useState(false);
  const [unsent, setUnsent] = useState<{ roundId: number; sent: DunkSent } | null>(null);
  const [, setTick] = useState(0);
  const Three = court3D();
  const look = useMemo(() => houndLookOf(kennel), [kennel]);
  const sponsor = useMemo(() => (s?.sponsor ? asLive(s.sponsor) : null), [s?.sponsor]);
  const on = useCallback((p: SponsorPlacement) => !!sponsor && sponsor.placements.includes(p), [sponsor]);
  const carOn = !!s?.sponsor && on('car') && s.sponsor.car.unlocked && (s.rules.carPts ?? 0) > 0;
  const carOffer = !!s?.sponsor && on('car') && s.sponsor.car.offer && !s.sponsor.car.unlocked;

  // The dunk as it's played: everything the 3D court reads each frame.
  const round = useRef<DunkRound | null>(null);
  const d = useRef({
    dunk: 'slam' as DunkId,
    car: false,
    t0: 0,
    takeAt: null as number | null,
    takeDt: 0,
    take: null as Grade | null,
    early: false,
    beats: [] as { k: Swipe; at: number }[],
    hits: [] as Hit[],
    landAt: null as number | null,
    made: null as boolean | null,
    cards: null as number[] | null,
    ticks: 0, // the take-off's step ticks given so far
  });
  // The phase as the swipes and timers see it, set with the state in one go.
  const phaseRef = useRef<Phase>('ready');
  const toPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      flushSponsorCounts();
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      const st = await getDunkState(challengeId, steps);
      setS(st);
      // A round left mid-way carries on where it was.
      if (!round.current && st.open && !st.open.done) round.current = st.open;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Hound Dunk.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    load();
    getKennel()
      .then(setKennel)
      .catch(() => {});
  }, [load]);

  // Counts only: what the sponsor showed and for how long.
  const sponsorId = sponsor?.id;
  useEffect(() => {
    if (!sponsor) return;
    const seen = (['chip', 'court', 'rafters'] as SponsorPlacement[]).filter((p) => on(p) && (p === 'chip' || !!Three));
    if (carOn && Three) seen.push('car');
    seen.forEach((p) => countSponsor(sponsor.id, p, { views: 1 }));
    const id = setInterval(() => seen.forEach((p) => countSponsor(sponsor.id, p, { seconds: 1 })), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sponsorId, carOn]);
  useEffect(() => {
    if (carOffer && sponsor) countSponsor(sponsor.id, 'car', { views: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carOffer, sponsorId]);

  // A round keeps the numbers it was started with.
  const rules = round.current?.rules ?? s?.rules;
  const hops = round.current ? round.current.hops : !!s?.hops;
  const hang = round.current ? round.current.hang : !!s?.hang;
  const beat = rules ? beatFor(rules, hang) : 560;
  const doneDunks = round.current?.dunks ?? [];
  const roundScore = bestTwo(doneDunks.map((x) => x.pts));

  // The 3D court reads this every frame.
  const view = useCallback((): DunkView => {
    const x = d.current;
    const p = phaseRef.current;
    const live = p === 'run' || p === 'air' || p === 'land';
    return {
      ...IDLE_VIEW,
      phase: p === 'run' ? 'run' : p === 'air' ? 'air' : p === 'land' ? 'land' : 'idle',
      dunk: live ? x.dunk : pick,
      car: live ? x.car : carOn && jumpCar,
      carShown: carOn,
      t0: x.t0,
      takeAt: live ? x.takeAt : null,
      take: live ? x.take : null,
      early: x.early,
      beats: live ? x.beats : [],
      hits: live ? x.hits : [],
      landAt: live ? x.landAt : null,
      made: live ? x.made : null,
      dunkNo: Math.min(DUNKS_A_ROUND, (round.current?.dunks.length ?? 0) + (p === 'land' ? 0 : 1)),
      score: bestTwo((round.current?.dunks ?? []).map((a) => a.pts)),
      cards: p === 'land' ? x.cards : null,
      sponsor: s?.sponsor ? { name: s.sponsor.name, color: s.sponsor.color, sign: s.sponsor.sign, court: on('court'), rafters: on('rafters'), car: on('car') } : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick, s, on, carOn, jumpCar]);

  const say = (text: string, tone: 'good' | 'gold' | 'miss') => {
    setFlash({ text, tone });
    later(() => setFlash((f) => (f && f.text === text ? null : f)), 700);
  };

  // ── The dunk ──

  const takeBeat = () => d.current.t0 + RUN_MS;
  const win = () => (rules ? rules.goodMs * (hops ? rules.hopsMult : 1) : 175);

  // Every swipe up jumps: early leaves from farther out and lands short,
  // late runs under the rim. The moves still play, so it's practice.
  const jump = (t: number) => {
    if (!rules || phaseRef.current !== 'run') return;
    const x = d.current;
    const def = dunkDef(x.dunk);
    const dt = t - takeBeat();
    const g = grade(dt, rules, hops);
    x.takeAt = t;
    x.takeDt = dt;
    x.take = g;
    x.early = g === 'miss' && dt < 0;
    x.beats = beatOffsets(def, x.car, beat).map((o, i) => ({ k: def.seq[i], at: t + o }));
    x.landAt = t + hangMs(def, x.car, beat);
    toPhase('air');
    buzz(g === 'miss' ? 'warning' : 'light');
    say(g === 'perfect' ? 'Perfect take-off' : g === 'good' ? 'Good take-off' : dt < 0 ? 'Early jump' : 'Late jump', g === 'perfect' ? 'gold' : g === 'good' ? 'good' : 'miss');
    later(land, x.landAt - t);
  };

  const swipe = (k: Swipe, t: number) => {
    if (!rules) return;
    if (phaseRef.current === 'run') {
      if (k === 'U' && t > d.current.t0 + 250) jump(t);
      return;
    }
    if (phaseRef.current !== 'air') return;
    const x = d.current;
    const i = x.hits.length;
    const b = x.beats[i];
    if (!b) return;
    const dt = t - b.at;
    const wrong = k !== b.k;
    const g = wrong ? 'miss' : grade(dt, rules, hops);
    x.hits = [...x.hits, { k, g, at: t }];
    buzz(g === 'miss' ? 'warning' : 'light');
    say(gradeWord(g, dt, wrong), g === 'perfect' ? 'gold' : g === 'good' ? 'good' : 'miss');
  };

  // The ticker: draws the rings, misses a beat let go by, and jumps for you
  // if the take-off went by (late: you run under the rim).
  useEffect(() => {
    if (phase !== 'run' && phase !== 'air') return;
    const id = setInterval(() => {
      const now = Date.now();
      const x = d.current;
      // "Step, step, jump": a tick on each of the last two steps.
      if (phaseRef.current === 'run') {
        while (x.ticks < STEP_TICKS_MS.length && now >= takeBeat() - STEP_TICKS_MS[x.ticks]) {
          x.ticks += 1;
          buzz('light');
        }
      }
      if (phaseRef.current === 'run' && now > takeBeat() + win() + 250) jump(now);
      if (phaseRef.current === 'air') {
        while (x.hits.length < x.beats.length && now > x.beats[x.hits.length].at + win() + 60) {
          x.hits = [...x.hits, { k: null, g: 'miss', at: x.beats[x.hits.length].at }];
          say('Missed it', 'miss');
        }
      }
      setTick((n) => n + 1);
    }, 33);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // The 3D judges raise their cards at the later of the answer and 0.7 s
  // after landing, 180 ms apart (dunkWorld.ts); the total shows once the
  // last is up, and the next dunk a moment after.
  const send = async (roundId: number, sent: DunkSent) => {
    try {
      const res = await sendDunk(roundId, sent);
      d.current.cards = res.attempt.cards;
      setLast(res.attempt);
      setUnsent(null);
      if (res.round) round.current = res.round;
      const up = Math.max(0, (d.current.landAt ?? Date.now()) + 700 - Date.now());
      later(() => {
        setShowTotal(true);
        if (res.attempt.made && res.attempt.pts >= 45) playSound('party');
      }, up + CARDS_MS);
      later(() => {
        setShowTotal(false);
        if (round.current?.done) {
          toPhase('done');
          if (sponsor && on('finish')) countSponsor(sponsor.id, 'finish', { views: 1 });
          flushSponsorCounts();
          load();
        } else {
          toPhase('ready');
        }
      }, up + CARDS_MS + NEXT_MS);
    } catch (e) {
      setUnsent({ roundId, sent });
      setError(e instanceof Error ? e.message : 'Could not save the dunk.');
    }
  };

  // The slam (or the clang): send it, the judges' cards come back.
  const land = () => {
    const x = d.current;
    const r = round.current;
    if (!r || phaseRef.current !== 'air') return;
    while (x.hits.length < x.beats.length) x.hits.push({ k: null, g: 'miss', at: x.beats[x.hits.length].at });
    x.made = madeDunk(x.take ?? 'miss', x.hits.map((h) => h.g));
    toPhase('land');
    if (x.made) {
      buzz('success');
      playSound('pop');
    }
    void send(r.id, {
      idx: r.dunks.length,
      dunk: x.dunk,
      car: x.car,
      take: x.takeDt,
      swipes: x.hits.map((h, i) => ({ k: h.k, dt: h.k == null ? null : h.at - x.beats[i].at })),
    });
  };

  // One start at a time: a second start would close the first round.
  const starting = useRef(false);
  const go = async () => {
    if (!s || !rules || phase !== 'ready' || starting.current) return;
    starting.current = true;
    setError(null);
    try {
      if (!round.current || round.current.done) {
        toPhase('starting');
        round.current = await startDunkRound(challengeId);
      }
      const x = d.current;
      x.dunk = pick;
      x.car = carOn && jumpCar;
      x.t0 = Date.now();
      x.ticks = 0;
      x.takeAt = null;
      x.take = null;
      x.early = false;
      x.beats = [];
      x.hits = [];
      x.landAt = null;
      x.made = null;
      x.cards = null;
      setLast(null);
      setShowTotal(false);
      toPhase('run');
      if (sponsor && x.car) countSponsor(sponsor.id, 'car', { views: 1 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the round.');
      toPhase('ready');
      load();
    } finally {
      starting.current = false;
    }
  };

  // Their page, then their car under the rim today.
  const visit = async (placement: SponsorPlacement) => {
    if (!sponsor) return;
    await openSponsor(sponsor, placement);
    if (!carOffer) return;
    try {
      if (await dunkSponsorVisit(challengeId)) {
        setGift(`${sponsor.name}'s car is under the rim today: jump it for +${rules?.carPts ?? 3}`);
        buzz('success');
        later(() => setGift(null), 3000);
      }
      load();
    } catch {
      // The offer ended meanwhile: their page still opened.
    }
  };

  // ── Reading swipes: a line once it's 36 px long, a circle once it's turned 240° ──
  const pts = useRef<Pt[] | null>(null);
  const fired = useRef(false);
  const expectCircle = () => phaseRef.current === 'air' && d.current.beats[d.current.hits.length]?.k === 'C';
  const onGrant = (x: number, y: number) => {
    pts.current = [{ x, y }];
    fired.current = false;
  };
  const onMove = (x: number, y: number) => {
    const p = pts.current;
    if (!p || fired.current) return;
    p.push({ x, y });
    if (Math.abs(turning(p)) > TURN_FIRE) {
      fired.current = true;
      swipe('C', Date.now());
      return;
    }
    if (expectCircle()) return;
    const a = p[0];
    const dx = x - a.x;
    const dy = y - a.y;
    if (Math.hypot(dx, dy) > LINE_PX) {
      fired.current = true;
      swipe(dirOf(dx, dy), Date.now());
    }
  };
  const onRelease = () => {
    const p = pts.current;
    if (p && !fired.current && p.length > 3) {
      const a = p[0];
      const b = p[p.length - 1];
      if (Math.abs(turning(p)) > TURN_LIFT) swipe('C', Date.now());
      else if (Math.hypot(b.x - a.x, b.y - a.y) > 22) swipe(dirOf(b.x - a.x, b.y - a.y), Date.now());
    }
    pts.current = null;
  };

  if (!HAS_3D || !Three) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        <View style={styles.update}>
          <Text style={styles.updateTitle}>Hound Dunk is in 3D</Text>
          <Text style={styles.updateText}>Swipe on the beat to throw down tomahawks, windmills and 360s while five judges hold up their cards. Update Hound to 1.3.0 to play.</Text>
          <Pressable onPress={() => openStoreForUpdate()} style={styles.button} accessibilityRole="button">
            <Text style={styles.buttonText}>Update Hound</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }
  if (!s || !rules) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />}
      </SafeAreaView>
    );
  }

  const ready = roundsReady(s);
  // A round under way (started, not all three dunks in) carries on, even
  // with no rounds left to start.
  const openRound = !!round.current && !round.current.done;
  const midRound = openRound && (round.current?.dunks.length ?? 0) > 0;
  const live = phase === 'run' || phase === 'air' || phase === 'land';
  const roundNo = Math.max(1, Math.min(s.roundsTotal || 1, s.roundsStarted + (round.current && !round.current.done ? 0 : phase === 'done' ? 0 : 1)));
  const def = dunkDef(pick);
  const isDay = s.dayDunk === pick;
  const canGo = openRound || ready > 0;
  const waitLine = !s.joined
    ? 'Join Hound Dunk to play.'
    : s.over
      ? 'The contest is over.'
      : !s.started
        ? 'The contest hasn’t started yet.'
        : openRound
          ? null
          : s.reason
            ? s.reason
            : ready > 0
              ? null
              : s.nextRoundAt != null
                ? `Round ${s.roundsStarted + 1} opens at ${s.nextRoundAt.toLocaleString()} ${sw}: ${Math.max(0, s.nextRoundAt - s.points).toLocaleString()} to go.`
                : `That’s all ${s.roundsTotal} ${s.roundsTotal === 1 ? 'round' : 'rounds'} today. Back tomorrow.`;

  // The prompt: the next thing to swipe and its ring closing on the beat.
  const now = Date.now();
  const x = d.current;
  let prompt: { k: Swipe; k2: Swipe[]; ring: number; label: string } | null = null;
  if (phase === 'run') {
    prompt = { k: 'U', k2: dunkDef(x.dunk).seq, ring: Math.max(0, (takeBeat() - now) / RING_MS), label: 'Swipe up to jump' };
  } else if (phase === 'air' && x.hits.length < x.beats.length) {
    const b = x.beats[x.hits.length];
    // The last swipe is the slam: the ball goes down the moment it lands.
    const last = x.hits.length === x.beats.length - 1;
    prompt = {
      k: b.k,
      k2: x.beats.slice(x.hits.length + 1).map((y) => y.k),
      ring: Math.max(0, (b.at - now) / RING_MS),
      label: b.k === 'C' ? 'Draw a circle' : last ? 'Slam it at the top' : 'Swipe on the beat',
    };
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <Header styles={styles} colors={colors} onBack={onBack} />
      {sponsor && on('chip') && (
        <Pressable onPress={() => void openSponsor(sponsor, 'chip')} style={styles.chip} accessibilityRole="link" accessibilityLabel={`Presented by ${sponsor.name}`}>
          <View style={[styles.chipDot, { backgroundColor: sponsor.color }]} />
          <Text style={styles.small}>
            Presented by <Text style={styles.chipName}>{sponsor.name}</Text>
          </Text>
        </Pressable>
      )}
      <View style={styles.strip}>
        <View style={{ flexShrink: 1, flex: 1 }}>
          <Text style={styles.stripBold} numberOfLines={1}>
            {s.todayBest != null ? `Today’s best ${s.todayBest}` : 'No round yet today'} <Text style={styles.small}>· Day {s.dayNo} of {s.days}</Text>
          </Text>
          <Text style={styles.small} numberOfLines={1}>
            Round {roundNo} of {Math.max(1, s.roundsTotal)} · your best round a day counts
          </Text>
        </View>
        <BoardButton onPress={() => setBoardOpen(true)}>
          <Text style={styles.stripBold}>{s.rank ? `${ordinal(s.rank)} of ${s.players}` : `${s.players} playing`}</Text>
          <Text style={styles.small}>{s.total} pts</Text>
        </BoardButton>
        <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="dunk" challengeId={challengeId} title="Hound Dunk" refreshKey={s.total} />
      </View>

      <View style={styles.court} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.w > 0 && <Three w={size.w} h={size.h} look={look} golfer={golfer} view={view} />}

        {/* The round: three dunks, the best two count. */}
        {(live || midRound || phase === 'done') && (
          <View style={styles.slots} pointerEvents="none">
            {Array.from({ length: DUNKS_A_ROUND }, (_, i) => {
              const a = round.current?.dunks[i];
              const best = !!a && doneDunks.length > 1 && bestTwo(doneDunks.map((y) => y.pts)) > 0 && doneDunks.map((y) => y.pts).sort((p, q) => q - p).slice(0, 2).includes(a.pts);
              return (
                <View key={i} style={[styles.slot, best && styles.slotBest]}>
                  <Text style={styles.slotLabel}>Dunk {i + 1}</Text>
                  <Text style={styles.slotValue}>{a ? a.pts : '–'}</Text>
                </View>
              );
            })}
            <View style={[styles.slot, styles.slotSum]}>
              <Text style={styles.slotLabel}>Best 2</Text>
              <Text style={styles.slotValue}>{roundScore}</Text>
            </View>
          </View>
        )}

        {prompt && (
          <View style={styles.prompt} pointerEvents="none">
            <View style={styles.promptRow}>
              <View style={styles.promptTarget}>
                {/* Where the closing ring meets the beat. */}
                <View style={[styles.ringTarget, prompt.ring < (win() / RING_MS) && styles.ringTargetOn]} />
                <View style={[styles.ring, { transform: [{ scale: 1 + Math.min(1.6, prompt.ring * 1.6) }], opacity: prompt.ring > 1.4 ? 0.35 : 1 }]} />
                <Text style={styles.promptArrow}>{ARROW[prompt.k]}</Text>
              </View>
              {prompt.k2.slice(0, 3).map((k, i) => (
                <Text key={i} style={styles.promptNext}>
                  {ARROW[k]}
                </Text>
              ))}
            </View>
            <Text style={styles.promptLabel}>{prompt.label}</Text>
          </View>
        )}

        {flash && (
          <View style={[styles.flash, flash.tone === 'gold' ? styles.flashGold : flash.tone === 'good' ? styles.flashGood : styles.flashMiss]} pointerEvents="none">
            <Text style={styles.flashText}>{flash.text}</Text>
          </View>
        )}
        {gift && (
          <View style={[styles.flash, styles.flashGood, { top: 56, bottom: undefined }]} pointerEvents="none">
            <Text style={styles.flashText}>{gift}</Text>
          </View>
        )}

        {phase === 'land' && last && showTotal && (
          <View style={styles.judges} pointerEvents="none">
            {showTotal && (
              <Text style={styles.total}>
                {last.made ? `${dunkDef(last.dunk).name}! ` : 'Off the rim · '}
                {last.pts} pts{last.extras.length ? ` · ${last.extras.join(' ')}` : ''}
              </Text>
            )}
          </View>
        )}

        {phase === 'ready' && !howTo.open && (
          <>
            <View style={styles.topLeft}>
              <GolferPicker game="dunk" />
            </View>
            <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', right: 10, top: 10 }} />
          </>
        )}
        {phase === 'ready' && howTo.open && <HowToPlayCard guide={DUNK_HOW_TO} onClose={howTo.close} />}

        {(phase === 'run' || phase === 'air') && (
          // Swipes anywhere on the court: up to jump, then each arrow.
          <View
            style={StyleSheet.absoluteFill}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(e) => onGrant(e.nativeEvent.locationX, e.nativeEvent.locationY)}
            onResponderMove={(e) => onMove(e.nativeEvent.locationX, e.nativeEvent.locationY)}
            onResponderRelease={onRelease}
            onResponderTerminate={onRelease}
          />
        )}
        {phase === 'starting' && <ActivityIndicator style={styles.spinner} color="#fff" />}
      </View>

      <View style={styles.bottom}>
        {error && <Text style={styles.errorSmall}>{error}</Text>}
        {unsent && (
          <Pressable
            onPress={() => {
              setError(null);
              void send(unsent.roundId, unsent.sent);
            }}
            style={styles.button}
            accessibilityRole="button"
          >
            <Text style={styles.buttonText}>Try saving again</Text>
          </Pressable>
        )}

        {phase === 'ready' || phase === 'starting' ? (
          waitLine ? (
            <>
              <Text style={styles.note}>{waitLine}</Text>
              {carOffer && sponsor && <CarOffer styles={styles} sponsor={sponsor} pts={rules.carPts} onPress={() => void visit('car')} />}
            </>
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dunks}>
                {DUNKS.map((x2) => {
                  const picked = x2.id === pick;
                  return (
                    <Pressable
                      key={x2.id}
                      onPress={() => setPick(x2.id)}
                      style={[styles.dunkPill, picked && styles.dunkPillOn]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: picked }}
                      accessibilityLabel={`${x2.name}${s.dayDunk === x2.id ? ', dunk of the day' : ''}`}
                    >
                      <Text style={[styles.dunkText, picked && { color: '#fff' }]} numberOfLines={1}>
                        {x2.name}
                        {s.dayDunk === x2.id ? <Text style={styles.dayTag}> ×{rules.dayMult}</Text> : null}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <View style={styles.pattern}>
                <Text style={styles.small}>
                  {isDay ? 'Dunk of the day · ' : ''}
                  {dots(def.diff)} · {(hangMs(def, carOn && jumpCar, beat) / 1000).toFixed(1)} s in the air
                </Text>
                <Text style={styles.patternArrows}>{def.seq.map((k) => ARROW[k]).join(' ')}</Text>
              </View>
              <View style={styles.perks}>
                <Perk styles={styles} on={hops} icon={<LightningIcon size={14} color={hops ? '#ffb24a' : withAlpha(colors.text, 0.45)} weight="fill" />} title="Big hops" line={hops ? 'more time on every swipe' : `${s.hopsNeed.toLocaleString()} strength ${sw}`} />
                <Perk styles={styles} on={hang} icon={<FeatherIcon size={14} color={hang ? '#7fd4ff' : withAlpha(colors.text, 0.45)} weight="fill" />} title="Hang time" line={hang ? 'a slower beat in the air' : `${s.hangNeed.toLocaleString()} cardio ${sw}`} />
              </View>
              {carOn && sponsor && (
                <Pressable onPress={() => setJumpCar((v) => !v)} style={[styles.offer, { borderColor: sponsor.color }, !jumpCar && { opacity: 0.6 }]} accessibilityRole="switch" accessibilityState={{ checked: jumpCar }}>
                  <CarProfileIcon size={18} color={sponsor.color} weight="fill" />
                  <Text style={styles.offerText}>
                    {jumpCar ? 'Jumping ' : 'Not jumping '}
                    <Text style={styles.chipName}>{sponsor.name}</Text>
                    {`'s car: +${rules.carPts} if you make it · tap to ${jumpCar ? 'skip' : 'jump'} it`}
                  </Text>
                </Pressable>
              )}
              {carOffer && sponsor && <CarOffer styles={styles} sponsor={sponsor} pts={rules.carPts} onPress={() => void visit('car')} />}
              <Pressable onPress={go} disabled={phase === 'starting' || !canGo} style={[styles.button, (phase === 'starting' || !canGo) && { opacity: 0.6 }]} accessibilityRole="button">
                <Text style={styles.buttonText}>
                  {midRound ? `Go · dunk ${(round.current?.dunks.length ?? 0) + 1} of ${DUNKS_A_ROUND}` : `Go · round ${roundNo}`}
                </Text>
              </Pressable>
            </>
          )
        ) : live ? (
          <Text style={styles.note}>
            {phase === 'run' ? 'Swipe up as the ring closes to jump' : phase === 'air' ? 'Swipe each arrow as its ring closes' : last ? 'The judges…' : 'Saving…'}
          </Text>
        ) : (
          <>
            {round.current?.done && (
              <>
                <Text style={styles.result}>
                  {round.current.score} pts{s.todayBest != null && round.current.score >= s.todayBest ? ' · best today!' : ''}
                </Text>
                <Text style={styles.note}>
                  {round.current.dunks.filter((a) => a.made).length} of {round.current.dunks.length} made
                  {s.rank ? ` · ${ordinal(s.rank)} of ${s.players}` : ''}
                </Text>
              </>
            )}
            {sponsor && on('finish') && (
              <Pressable onPress={() => void openSponsor(sponsor, 'finish')} style={[styles.finish, { borderColor: sponsor.color }]} accessibilityRole="link">
                <Text style={styles.small} numberOfLines={2}>
                  {sponsor.message ?? `Thanks to ${sponsor.name}`} <Text style={[styles.chipName, { color: sponsor.color }]}>{sponsor.label} ›</Text>
                </Text>
              </Pressable>
            )}
            {carOffer && sponsor && <CarOffer styles={styles} sponsor={sponsor} pts={rules.carPts} onPress={() => void visit('car')} />}
            {waitLine ? (
              <Text style={styles.note}>{waitLine}</Text>
            ) : (
              <Pressable
                onPress={() => {
                  round.current = null;
                  setLast(null);
                  toPhase('ready');
                }}
                style={styles.button}
                accessibilityRole="button"
              >
                <Text style={styles.buttonText}>Next round ({ready} left today)</Text>
              </Pressable>
            )}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

function Perk({ styles, on, icon, title, line }: { styles: Styles; on: boolean; icon: React.ReactNode; title: string; line: string }) {
  return (
    <View style={[styles.perk, on && styles.perkOn]}>
      {icon}
      <View style={{ flexShrink: 1 }}>
        <Text style={styles.perkTitle}>{title}</Text>
        <Text style={styles.perkLine} numberOfLines={1}>
          {line}
        </Text>
      </View>
    </View>
  );
}

function CarOffer({ styles, sponsor, pts, onPress }: { styles: Styles; sponsor: LiveSponsor; pts: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.offer, { borderColor: sponsor.color }]} accessibilityRole="link">
      <CarProfileIcon size={18} color={sponsor.color} weight="fill" />
      <Text style={styles.offerText} numberOfLines={2}>
        {sponsor.label}: <Text style={styles.chipName}>park their car under the rim</Text> today and jump it for +{pts} ›
      </Text>
    </Pressable>
  );
}

function Header({ styles, colors, onBack }: { styles: Styles; colors: Palette; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <ArrowLeftIcon size={22} color={colors.accent} />
      </Pressable>
      <Text style={styles.title}>Hound Dunk</Text>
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
    errorSmall: { color: colors.amber, fontSize: 13, textAlign: 'center' },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginBottom: 6 },
    chipDot: { width: 10, height: 10, borderRadius: 5 },
    chipName: { fontFamily: font.headingSemibold, color: colors.text },
    strip: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.surface },
    stripBold: { fontFamily: font.headingSemibold, fontSize: 14, color: colors.text },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.65) },
    note: { fontSize: 13.5, color: withAlpha(colors.text, 0.8), textAlign: 'center' },
    court: { flex: 1, marginHorizontal: 12, marginTop: 8, borderRadius: 16, overflow: 'hidden', backgroundColor: '#20232f' },
    topLeft: { position: 'absolute', left: 10, top: 10 },
    slots: { position: 'absolute', top: 8, alignSelf: 'center', flexDirection: 'row', gap: 4, backgroundColor: 'rgba(15,17,28,0.72)', borderRadius: 12, padding: 4 },
    slot: { minWidth: 48, alignItems: 'center', paddingVertical: 2, paddingHorizontal: 6, borderRadius: 8 },
    slotBest: { backgroundColor: 'rgba(240,138,36,0.35)' },
    slotSum: { borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.25)' },
    slotLabel: { color: '#c9cfdd', fontSize: 10.5 },
    slotValue: { color: '#fff', fontFamily: font.heading, fontSize: 17 },
    prompt: { position: 'absolute', bottom: 22, alignSelf: 'center', alignItems: 'center' },
    promptRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    promptTarget: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
    ring: { position: 'absolute', width: 60, height: 60, borderRadius: 30, borderWidth: 3, borderColor: '#ffd24a' },
    ringTarget: { position: 'absolute', width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: 'rgba(255,255,255,0.55)', backgroundColor: 'rgba(0,0,0,0.25)' },
    ringTargetOn: { borderColor: '#3ddc84', backgroundColor: 'rgba(61,220,132,0.3)' },
    promptArrow: { color: '#fff', fontFamily: font.heading, fontSize: 34, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 },
    promptNext: { color: 'rgba(255,255,255,0.55)', fontFamily: font.heading, fontSize: 20 },
    promptLabel: { color: '#fff', fontSize: 12.5, marginTop: 2, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 4 },
    flash: { position: 'absolute', top: '38%', alignSelf: 'center', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 7 },
    flashGood: { backgroundColor: 'rgba(36,120,70,0.92)' },
    flashGold: { backgroundColor: 'rgba(196,140,24,0.95)' },
    flashMiss: { backgroundColor: 'rgba(40,42,56,0.9)' },
    flashText: { color: '#fff', fontFamily: font.heading, fontSize: 17 },
    judges: { position: 'absolute', bottom: 14, left: 0, right: 0, alignItems: 'center', gap: 6 },
    total: { color: '#fff', fontFamily: font.heading, fontSize: 17, backgroundColor: 'rgba(15,17,28,0.8)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5, overflow: 'hidden' },
    spinner: { position: 'absolute', top: '45%', alignSelf: 'center' },
    bottom: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 10 },
    dunks: { gap: 6, paddingRight: 8 },
    dunkPill: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25) },
    dunkPillOn: { backgroundColor: colors.accent, borderColor: 'transparent' },
    dunkText: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text },
    dayTag: { color: '#e0a92e', fontFamily: font.heading },
    pattern: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    patternArrows: { fontFamily: font.heading, fontSize: 20, color: colors.text, letterSpacing: 2 },
    perks: { flexDirection: 'row', gap: 8 },
    perk: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: 10, backgroundColor: colors.surface, opacity: 0.75 },
    perkOn: { opacity: 1, borderWidth: 1, borderColor: withAlpha(colors.accent, 0.5) },
    perkTitle: { fontFamily: font.headingSemibold, fontSize: 12.5, color: colors.text },
    perkLine: { fontSize: 11.5, color: withAlpha(colors.text, 0.65) },
    offer: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
    offerText: { flexShrink: 1, fontSize: 13, color: withAlpha(colors.text, 0.85) },
    finish: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
    result: { fontFamily: font.heading, fontSize: 24, color: colors.text, textAlign: 'center' },
    button: { backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
    buttonText: { color: '#fff', fontFamily: font.heading, fontSize: 16 },
    update: { padding: 24, gap: 12 },
    updateTitle: { fontFamily: font.heading, fontSize: 20, color: colors.text },
    updateText: { fontSize: 14.5, lineHeight: 21, color: withAlpha(colors.text, 0.8) },
  });
}
