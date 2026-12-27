import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeftIcon, CoinsIcon, FireIcon, LightningIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { GolferPicker } from '../components/GolferPicker';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { THREEPT_HOW_TO } from '../threept/howTo';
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
import { ShootWithSwitch, useShootWith } from '../horse3d/shootWith';
import { countSponsor, flushSponsorCounts, openSponsor, PLACEMENTS, type LiveSponsor, type SponsorPlacement } from '../sponsors/sponsorApi';
import {
  finishThreePtRound,
  getThreePtState,
  roundsReady,
  startThreePtRound,
  threePtSponsorVisit,
  type ThreePtFinish,
  type ThreePtRound,
  type ThreePtShot,
  type ThreePtShotSent,
  type ThreePtSponsor,
  type ThreePtState,
} from '../challenges/threeptApi';
import { BALLS, DEEP_RACK, RACKS, RACK_LABEL, ballValue, greenFor, isMoneyBall, judge, madeShot, meterAt, shotWord, swipeMark, type SwipePt } from '../threept/rules';
import { feetToRim, jogMs, shotTiming } from '../threept/geom';
import type { ThreePt3DProps, ThreePtView } from '../threept/ThreePt3D';

// The 3-Point Contest (0382): five racks round the arc, five balls each,
// against the clock. Shoot with H-O-R-S-E's meter or its flick up the court
// (the same switch and words: "Similar games play the same"); the phone
// judges each ball the server's way (threept/rules.ts) so the picture is
// right away, and the server judges the whole round again when it's sent.
// The court never scrolls away and what you can do sits under it.
//
// 3D only (HAS_3D, 1.3.0), like Hound Pinball: older builds see how to get it.
//
// The sponsor (the `threept` surface): "Presented by" over the strip, their
// name at centre court and a banner from the rafters (the 3D world draws
// them), the money balls in their colour, and a visit to their page gives
// today's deep ball, worth 3, shot from the deep spot after the last rack.

type Phase = 'ready' | 'starting' | 'playing' | 'saving' | 'done';
type Fired = { id: number; rack: number; i: number; how: ThreePtShot; money: boolean; deep: boolean; at: number; pts: number };

// A ball comes up GATHER ms after the last left (once the jump shot has
// landed, threeptWorld.ts's 560 ms, so no ball appears in the hands
// mid-jump); the jog to the next rack waits JOG_WAIT ms after a rack's last
// ball (a money ball: its swing plays out) and takes geom's jogMs. The clock
// runs through all of it, as in the real contest.
const GATHER = 580;
const JOG_WAIT = 600;

let Court3D: React.ComponentType<ThreePt3DProps> | null = null;
function court3D() {
  if (!HAS_3D) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    if (!Court3D) Court3D = require('../threept/ThreePt3D').ThreePt3D as React.ComponentType<ThreePt3DProps>;
  } catch {
    return null;
  }
  return Court3D;
}

// The round's green, as the server reads it: the round keeps the green it
// was started with, already widened by Hot hand (threept_round_start).
export function roundGreen(round: ThreePtRound): number {
  return round.green;
}

// The state's sponsor in the shape the shared counting and link take.
function asLive(sp: ThreePtSponsor): LiveSponsor {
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

const fullCarts = () => Array.from({ length: RACKS }, () => Array.from({ length: BALLS }, () => true));

export function ThreePtScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const { sw } = useStepsWord();
  const [golfer] = useGolfer();
  const [shootWith, setShootWith] = useShootWith();
  const howTo = useHowToPlay(THREEPT_HOW_TO);
  const [s, setS] = useState<ThreePtState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kennel, setKennel] = useState<Kennel | null>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [moneyRack, setMoneyRack] = useState(4);
  const [boardOpen, setBoardOpen] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [banner, setBanner] = useState<{ text: string; good: boolean; money: boolean } | null>(null);
  const [gift, setGift] = useState<string | null>(null);
  const [result, setResult] = useState<ThreePtFinish | null>(null);
  const [unsent, setUnsent] = useState<{ roundId: number; shots: ThreePtShotSent[] } | null>(null);
  const [, setTick] = useState(0);
  const [trail, setTrail] = useState<SwipePt[]>([]);
  const Three = court3D();
  const look = useMemo(() => houndLookOf(kennel), [kennel]);
  const sponsor = useMemo(() => (s?.sponsor ? asLive(s.sponsor) : null), [s?.sponsor]);
  const on = useCallback((p: SponsorPlacement) => !!sponsor && sponsor.placements.includes(p), [sponsor]);

  // The round as it's played: everything the 3D court reads each frame.
  const round = useRef<ThreePtRound | null>(null);
  const t0 = useRef(0); // the round's start (Date.now())
  const meterT0 = useRef(0); // when the ball in hand came up
  const rack = useRef(0);
  const ball = useRef(0);
  const readyAt = useRef(0); // the next ball's in hand from then
  const moving = useRef<ThreePtView['moving']>(null);
  const fired = useRef<Fired[]>([]);
  const sent = useRef<ThreePtShotSent[]>([]);
  const left = useRef<boolean[][]>(fullCarts());
  const shown = useRef(0); // the score on the board, once each ball lands
  const finished = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const swipe = useRef<SwipePt[]>([]);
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
      setS(await getThreePtState(challengeId, steps));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the 3-Point Contest.');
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
    seen.forEach((p) => countSponsor(sponsor.id, p, { views: 1 }));
    const id = setInterval(() => seen.forEach((p) => countSponsor(sponsor.id, p, { seconds: 1 })), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sponsorId]);

  const rules = s?.rules;
  const secsNow = () => {
    const r = round.current;
    if (!r) return rules ? rules.secs + (s?.fresh ? rules.freshSecs : 0) : 60;
    return Math.max(0, r.secs - (Date.now() - t0.current) / 1000);
  };
  const deepRound = !!round.current?.deep;
  const lastRack = () => (deepRound ? DEEP_RACK : RACKS - 1);

  // The 3D court reads this every frame.
  const view = useCallback((): ThreePtView => {
    const r = round.current;
    const now = Date.now();
    const playing = !!r && !finished.current;
    const deep = rack.current === DEEP_RACK;
    const mr = r ? r.moneyRack : moneyRack;
    return {
      rack: rack.current,
      moving: moving.current && now - moving.current.at < jogMs(moving.current.from, moving.current.to) ? moving.current : null,
      ready: phase === 'ready' || (playing && now >= readyAt.current && secsNow() > 0),
      holdMoney: !deep && isMoneyBall(rack.current, ball.current, mr),
      holdDeep: deep,
      shots: fired.current.map((f) => ({ id: f.id, rack: f.rack, how: f.how, money: f.money, deep: f.deep, at: f.at })),
      left: left.current,
      moneyRack: mr,
      deepBall: r ? r.deep : !!s?.sponsor?.deep.claimed && !s?.sponsor?.deep.used,
      score: shown.current,
      secs: Math.ceil(secsNow()),
      sponsor: s?.sponsor
        ? { name: s.sponsor.name, color: s.sponsor.color, sign: s.sponsor.sign, court: on('court'), rafters: on('rafters'), money: on('money'), deep: on('deep') }
        : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, moneyRack, s, on]);

  // Send the round once the last ball has landed (or the clock's out).
  const finish = useCallback(async () => {
    const r = round.current;
    if (!r || finished.current) return;
    finished.current = true;
    const lastLand = fired.current.reduce((m, f) => Math.max(m, f.at + shotTiming(f.rack, f.how, f.money || f.deep).landAt), 0);
    const wait = Math.max(0, lastLand - Date.now()) + 600;
    later(async () => {
      setPhase('saving');
      const shots = sent.current.slice();
      try {
        const res = await finishThreePtRound(r.id, shots);
        setResult(res);
        setUnsent(null);
        setPhase('done');
        if (res.newBest) {
          buzz('success');
          playSound('party');
        }
        if (on('finish') && sponsor) countSponsor(sponsor.id, 'finish', { views: 1 });
        flushSponsorCounts();
        load();
      } catch (e) {
        setUnsent({ roundId: r.id, shots });
        setError(e instanceof Error ? e.message : 'Could not save the round.');
        setPhase('done');
      }
    }, wait);
  }, [load, on, sponsor]);

  const retry = async () => {
    if (!unsent) return;
    setPhase('saving');
    setError(null);
    try {
      setResult(await finishThreePtRound(unsent.roundId, unsent.shots));
      setUnsent(null);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the round.');
    }
    setPhase('done');
  };

  // The clock, the meter and the court's HUD.
  useEffect(() => {
    if (phase !== 'playing') return;
    const id = setInterval(() => {
      setTick((t) => t + 1);
      if (secsNow() <= 0 && !finished.current) finish();
    }, 50);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, finish]);

  // One start at a time: a second start would close the first round at 0.
  const starting = useRef(false);
  const start = async () => {
    if (!s || phase !== 'ready' || starting.current) return;
    starting.current = true;
    setPhase('starting');
    setError(null);
    try {
      const r = await startThreePtRound(challengeId, moneyRack);
      round.current = r;
      fired.current = [];
      sent.current = [];
      left.current = fullCarts();
      shown.current = 0;
      rack.current = 0;
      ball.current = 0;
      moving.current = null;
      finished.current = false;
      t0.current = Date.now();
      readyAt.current = t0.current + 600;
      meterT0.current = readyAt.current;
      setResult(null);
      setBanner(null);
      setPhase('playing');
      if (sponsor && on('money')) countSponsor(sponsor.id, 'money', { views: 1 });
      if (sponsor && r.deep && on('deep')) countSponsor(sponsor.id, 'deep', { views: 1 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the round.');
      setPhase('ready');
      load();
    } finally {
      starting.current = false;
    }
  };

  const canShoot = () => {
    const r = round.current;
    return !!r && phase === 'playing' && !finished.current && Date.now() >= readyAt.current && secsNow() > 0;
  };

  // One ball, from the meter's mark or a flick's.
  const shoot = (m: number) => {
    const r = round.current;
    if (!r || !rules || !canShoot()) return;
    const now = Date.now();
    const at = rack.current;
    const i = ball.current;
    const how = judge(m, roundGreen(r));
    const money = isMoneyBall(at, i, r.moneyRack);
    const deep = at === DEEP_RACK;
    const pts = madeShot(how) ? ballValue(at, i, r.moneyRack, rules.moneyPts, rules.deepPts) : 0;
    const f: Fired = { id: fired.current.length + 1, rack: at, i, how, money, deep, at: now, pts };
    fired.current = [...fired.current, f];
    sent.current.push({ rack: at, i, m, t: now - t0.current });
    if (!deep) left.current = left.current.map((row, ri) => (ri === at ? row.map((v, bi) => (bi === i ? false : v)) : row));
    buzz('light');

    // The banner and the board as the ball gets there.
    const land = shotTiming(at, how, money || deep).landAt;
    later(() => {
      shown.current += pts;
      setBanner({ text: pts > 0 ? `${shotWord(how, money, deep)} +${pts}` : shotWord(how, money, deep), good: pts > 0, money: money || deep });
      if (pts > 0) playSound('pop');
    }, land);
    later(() => setBanner((b) => (b ? null : b)), land + 850);

    // The next ball, the next rack, or done.
    const lastBall = deep || i === BALLS - 1;
    if (!lastBall) {
      ball.current = i + 1;
      readyAt.current = now + GATHER;
    } else if (at < lastRack()) {
      const to = at === RACKS - 1 ? DEEP_RACK : at + 1;
      moving.current = { from: at, to, at: now + JOG_WAIT };
      rack.current = to;
      ball.current = 0;
      readyAt.current = now + JOG_WAIT + jogMs(at, to);
    } else {
      finish();
      return;
    }
    meterT0.current = readyAt.current;
  };

  // Their page, then today's deep ball (once a day).
  const deepOffer = !!s?.sponsor && on('deep') && s.sponsor.deep.offer && !s.sponsor.deep.claimed;
  const deepReady = !!s?.sponsor && s.sponsor.deep.claimed && !s.sponsor.deep.used;
  const visit = async (placement: SponsorPlacement) => {
    if (!sponsor) return;
    await openSponsor(sponsor, placement);
    if (!deepOffer) return;
    try {
      const n = await threePtSponsorVisit(challengeId);
      if (n > 0) {
        setGift(`The deep ball is yours today, from ${sponsor.name}`);
        buzz('success');
        later(() => setGift(null), 2800);
      }
      load();
    } catch {
      // The offer ended meanwhile: their page still opened.
    }
  };
  useEffect(() => {
    if (deepOffer && sponsor && phase !== 'playing') countSponsor(sponsor.id, 'deep', { views: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepOffer, sponsorId]);

  if (!HAS_3D || !Three) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Header styles={styles} colors={colors} onBack={onBack} />
        <View style={styles.update}>
          <Text style={styles.updateTitle}>The 3-Point Contest is in 3D</Text>
          <Text style={styles.updateText}>Five racks round the arc, 60 seconds, money balls worth 2, in the gym from H-O-R-S-E. Update Hound to 1.3.0 to play.</Text>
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
  const playing = phase === 'playing';
  const inRound = playing || phase === 'saving';
  const r = round.current;
  const roundNo = Math.min(s.roundsTotal || 1, s.roundsStarted + (inRound || phase === 'done' ? 0 : 1));
  const meter = playing && Date.now() >= readyAt.current ? meterAt(Date.now() - meterT0.current) : null;
  const w = r ? roundGreen(r) : greenFor(rules.green, s.hot, rules.hotWiden);
  const secsLeft = secsNow();
  const madeSoFar = fired.current.filter((f) => madeShot(f.how)).length;
  const waitLine = !s.joined
    ? 'Join the 3-Point Contest to play.'
    : s.over
      ? 'The contest is over.'
      : !s.started
        ? 'The contest hasn’t started yet.'
        : s.reason
          ? s.reason
          : ready > 0
            ? null
            : s.nextRoundAt != null
              ? `Round ${s.roundsStarted + 1} opens at ${s.nextRoundAt.toLocaleString()} ${sw}: ${Math.max(0, s.nextRoundAt - s.points).toLocaleString()} to go.`
              : `That’s all ${s.roundsTotal} ${s.roundsTotal === 1 ? 'round' : 'rounds'} today. Back tomorrow.`;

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
        <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="threept" challengeId={challengeId} title="3-Point Contest" refreshKey={s.total} />
      </View>

      <View style={styles.court} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {size.w > 0 && <Three w={size.w} h={size.h} look={look} golfer={golfer} view={view} />}

        {inRound && (
          <View style={styles.hud} pointerEvents="none">
            <Text style={styles.hudScore}>{shown.current}</Text>
            <Text style={[styles.hudClock, secsLeft <= 10 && { color: '#ff7a6b' }]}>{secsLeft.toFixed(secsLeft < 10 ? 1 : 0)}s</Text>
            <Text style={styles.hudRack}>
              {rack.current === DEEP_RACK ? 'Deep ball · worth 3' : `${RACK_LABEL[rack.current]} · ball ${ball.current + 1}`}
            </Text>
          </View>
        )}
        {banner && (
          <View style={[styles.banner, banner.good ? (banner.money ? styles.bannerMoney : styles.bannerGood) : styles.bannerMiss]} pointerEvents="none">
            <Text style={styles.bannerText}>{banner.text}</Text>
          </View>
        )}
        {gift && (
          <View style={[styles.banner, styles.bannerGood, { bottom: undefined, top: 56 }]} pointerEvents="none">
            <Text style={styles.bannerText}>{gift}</Text>
          </View>
        )}

        {phase === 'ready' && !howTo.open && (
          <>
            <View style={styles.topLeft}>
              <GolferPicker game="threept" />
            </View>
            <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', right: 10, top: 10 }} />
            <View style={styles.bottomRight}>
              <ShootWithSwitch mode={shootWith} onChange={setShootWith} onCourt />
            </View>
          </>
        )}
        {phase === 'ready' && howTo.open && <HowToPlayCard guide={THREEPT_HOW_TO} onClose={howTo.close} />}

        {playing && shootWith === 'swipe' && (
          // The flick: up anywhere on the court, firmer from farther out.
          <View
            style={StyleSheet.absoluteFill}
            onStartShouldSetResponder={() => true}
            onResponderGrant={(e) => {
              swipe.current = [{ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY, t: Date.now() }];
              setTrail(swipe.current.slice());
            }}
            onResponderMove={(e) => {
              swipe.current.push({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY, t: Date.now() });
              if (swipe.current.length % 2 === 0) setTrail(swipe.current.slice(-14));
            }}
            onResponderRelease={() => {
              const m = swipeMark(swipe.current, feetToRim(rack.current), size.h);
              setTrail([]);
              if (m != null) shoot(m);
            }}
          >
            {trail.map((p, k) => (
              <View key={k} pointerEvents="none" style={[styles.dot, { left: p.x - 5, top: p.y - 5, opacity: (k + 1) / trail.length }]} />
            ))}
          </View>
        )}
        {(phase === 'starting' || phase === 'saving') && <ActivityIndicator style={styles.spinner} color="#fff" />}
      </View>

      <View style={styles.bottom}>
        {error && <Text style={styles.errorSmall}>{error}</Text>}

        {phase === 'ready' || phase === 'starting' ? (
          waitLine ? (
            <>
              <Text style={styles.note}>{waitLine}</Text>
              {deepOffer && sponsor && <DeepOffer styles={styles} sponsor={sponsor} pts={rules.deepPts} onPress={() => void visit('deep')} />}
            </>
          ) : (
            <>
              <View>
                <Text style={styles.label}>
                  Money rack <Text style={styles.small}>· every ball on it is worth {rules.moneyPts}</Text>
                </Text>
                <View style={styles.racks}>
                  {RACK_LABEL.map((name, k) => {
                    const picked = moneyRack === k;
                    return (
                      <Pressable
                        key={k}
                        onPress={() => setMoneyRack(k)}
                        style={[styles.rackPill, picked && { backgroundColor: on('money') && sponsor ? sponsor.color : '#e0a92e', borderColor: 'transparent' }]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: picked }}
                        accessibilityLabel={`Money rack: ${name}`}
                      >
                        <Text style={[styles.rackText, picked && { color: '#1a1208' }]} numberOfLines={1}>
                          {name.replace(' corner', ' cnr').replace(' wing', ' wing')}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <View style={styles.perks}>
                <Perk styles={styles} on={s.hot} icon={<FireIcon size={14} color={s.hot ? '#ff8a5c' : withAlpha(colors.text, 0.45)} weight="fill" />} title="Hot hand" line={s.hot ? `green ${rules.hotWiden}% wider` : `${Math.max(0, s.hotNeed - s.strengthPts).toLocaleString()} strength ${sw} to go`} />
                <Perk styles={styles} on={s.fresh} icon={<LightningIcon size={14} color={s.fresh ? '#7fd4ff' : withAlpha(colors.text, 0.45)} weight="fill" />} title="Fresh legs" line={s.fresh ? `+${rules.freshSecs} s on the clock` : `${Math.max(0, s.freshNeed - s.cardioPts).toLocaleString()} cardio ${sw} to go`} />
              </View>
              {deepOffer && sponsor && <DeepOffer styles={styles} sponsor={sponsor} pts={rules.deepPts} onPress={() => void visit('deep')} />}
              {s.open && !s.open.done && (
                <Text style={styles.deepReady}>Your last round was left before the end: it counts 0 once you start this one.</Text>
              )}
              {deepReady && (
                <Text style={styles.deepReady}>
                  <CoinsIcon size={13} color="#e0a92e" weight="fill" /> This round ends with the deep ball, worth {rules.deepPts}
                  {sponsor ? `, from ${sponsor.name}` : ''}.
                </Text>
              )}
              <Pressable onPress={start} disabled={phase === 'starting'} style={[styles.button, phase === 'starting' && { opacity: 0.6 }]} accessibilityRole="button">
                <Text style={styles.buttonText}>
                  Start round {roundNo} · {rules.secs + (s.fresh ? rules.freshSecs : 0)} s
                </Text>
              </Pressable>
            </>
          )
        ) : inRound ? (
          shootWith === 'meter' ? (
            <>
              <Meter styles={styles} m={meter} w={w} />
              <Pressable
                onPressIn={() => canShoot() && shoot(meterAt(Date.now() - meterT0.current))}
                disabled={meter == null || phase !== 'playing'}
                style={[styles.button, styles.release, meter == null && { opacity: 0.55 }]}
                accessibilityRole="button"
                accessibilityLabel="Release"
              >
                <Text style={styles.buttonText}>{phase === 'saving' ? 'Saving…' : meter == null ? (moving.current ? 'Jogging to the rack…' : 'Ball coming…') : 'Release!'}</Text>
              </Pressable>
            </>
          ) : (
            <Text style={styles.note}>
              {phase === 'saving' ? 'Saving…' : meter == null ? (moving.current ? 'Jogging to the rack…' : 'Ball coming…') : `Flick up on the court · ${madeSoFar} made`}
            </Text>
          )
        ) : (
          <>
            {result?.round ? (
              <>
                <Text style={styles.result}>
                  {result.round.score} pts{result.newBest ? ' · best today!' : ''}
                </Text>
                <Text style={styles.note}>
                  {result.round.made} of {result.round.shots.length} in · {result.round.swishes} {result.round.swishes === 1 ? 'swish' : 'swishes'} · {result.round.money} money{' '}
                  {result.round.money === 1 ? 'ball' : 'balls'}
                  {result.rank ? ` · ${ordinal(result.rank)} of ${result.players}` : ''}
                </Text>
              </>
            ) : unsent ? (
              <Pressable onPress={retry} style={styles.button} accessibilityRole="button">
                <Text style={styles.buttonText}>Try saving again</Text>
              </Pressable>
            ) : null}
            {sponsor && on('finish') && (
              <Pressable onPress={() => void openSponsor(sponsor, 'finish')} style={[styles.finish, { borderColor: sponsor.color }]} accessibilityRole="link">
                <Text style={styles.small} numberOfLines={2}>
                  {sponsor.message ?? `Thanks to ${sponsor.name}`} <Text style={[styles.chipName, { color: sponsor.color }]}>{sponsor.label} ›</Text>
                </Text>
              </Pressable>
            )}
            {deepOffer && sponsor && <DeepOffer styles={styles} sponsor={sponsor} pts={rules.deepPts} onPress={() => void visit('deep')} />}
            {!unsent &&
              (waitLine ? (
                <Text style={styles.note}>{waitLine}</Text>
              ) : (
                <Pressable
                  onPress={() => {
                    round.current = null;
                    fired.current = [];
                    sent.current = [];
                    left.current = fullCarts();
                    rack.current = 0;
                    ball.current = 0;
                    moving.current = null;
                    shown.current = 0;
                    finished.current = false;
                    setResult(null);
                    setPhase('ready');
                  }}
                  style={styles.button}
                  accessibilityRole="button"
                >
                  <Text style={styles.buttonText}>Next round ({ready} left today)</Text>
                </Pressable>
              ))}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

function Meter({ styles, m, w }: { styles: Styles; m: number | null; w: number }) {
  // The bar 0..1: the rim-out band (up to w either side of the middle), the
  // green (w/2 either side) and its dark middle that swishes (w/4).
  const band = (half: number) => ({ left: `${(0.5 - half) * 100}%` as const, width: `${half * 200}%` as const });
  return (
    <View style={styles.meter}>
      <View style={[styles.meterBand, band(Math.min(0.5, w)), { backgroundColor: 'rgba(240,170,60,0.35)' }]} />
      <View style={[styles.meterBand, band(w / 2), { backgroundColor: '#5cc77a' }]} />
      <View style={[styles.meterBand, band(w / 4), { backgroundColor: '#2f9e55' }]} />
      {m != null && <View style={[styles.meterMark, { left: `${m * 100}%` }]} />}
    </View>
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

function DeepOffer({ styles, sponsor, pts, onPress }: { styles: Styles; sponsor: LiveSponsor; pts: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.offer, { borderColor: sponsor.color }]} accessibilityRole="link">
      <View style={[styles.chipDot, { backgroundColor: sponsor.color }]} />
      <Text style={styles.offerText} numberOfLines={2}>
        {sponsor.label}: <Text style={styles.chipName}>a deep ball worth {pts}</Text> today, from {sponsor.name} ›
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
      <Text style={styles.title}>3-Point Contest</Text>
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
    label: { fontFamily: font.headingSemibold, fontSize: 13, color: colors.text, marginBottom: 6 },
    court: { flex: 1, marginHorizontal: 12, marginTop: 8, borderRadius: 16, overflow: 'hidden', backgroundColor: '#20232f' },
    topLeft: { position: 'absolute', left: 10, top: 10 },
    bottomRight: { position: 'absolute', right: 10, bottom: 10 },
    hud: { position: 'absolute', top: 8, alignSelf: 'center', alignItems: 'center', backgroundColor: 'rgba(15,17,28,0.72)', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4 },
    hudScore: { color: '#fff', fontFamily: font.heading, fontSize: 26 },
    hudClock: { color: '#ffd27a', fontFamily: font.headingSemibold, fontSize: 15 },
    hudRack: { color: '#d6dbe8', fontSize: 12 },
    banner: { position: 'absolute', bottom: 14, alignSelf: 'center', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 7 },
    bannerGood: { backgroundColor: 'rgba(36,120,70,0.92)' },
    bannerMoney: { backgroundColor: 'rgba(196,140,24,0.95)' },
    bannerMiss: { backgroundColor: 'rgba(40,42,56,0.9)' },
    bannerText: { color: '#fff', fontFamily: font.heading, fontSize: 17 },
    dot: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: '#f08a24' },
    spinner: { position: 'absolute', top: '45%', alignSelf: 'center' },
    bottom: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, gap: 10 },
    racks: { flexDirection: 'row', gap: 6 },
    rackPill: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: withAlpha(colors.text, 0.25) },
    rackText: { fontFamily: font.headingSemibold, fontSize: 11.5, color: colors.text },
    perks: { flexDirection: 'row', gap: 8 },
    perk: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: 10, backgroundColor: colors.surface, opacity: 0.75 },
    perkOn: { opacity: 1, borderWidth: 1, borderColor: withAlpha(colors.accent, 0.5) },
    perkTitle: { fontFamily: font.headingSemibold, fontSize: 12.5, color: colors.text },
    perkLine: { fontSize: 11.5, color: withAlpha(colors.text, 0.65) },
    offer: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
    offerText: { flexShrink: 1, fontSize: 13, color: withAlpha(colors.text, 0.85) },
    deepReady: { fontSize: 12.5, color: withAlpha(colors.text, 0.8), textAlign: 'center' },
    finish: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
    meter: { height: 22, borderRadius: 11, backgroundColor: withAlpha(colors.text, 0.12), overflow: 'hidden' },
    meterBand: { position: 'absolute', top: 0, bottom: 0 },
    meterMark: { position: 'absolute', top: -2, bottom: -2, width: 4, marginLeft: -2, backgroundColor: colors.text, borderRadius: 2 },
    release: { paddingVertical: 16 },
    result: { fontFamily: font.heading, fontSize: 24, color: colors.text, textAlign: 'center' },
    button: { backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
    buttonText: { color: '#fff', fontFamily: font.heading, fontSize: 16 },
    update: { padding: 24, gap: 12 },
    updateTitle: { fontFamily: font.heading, fontSize: 20, color: colors.text },
    updateText: { fontSize: 14.5, lineHeight: 21, color: withAlpha(colors.text, 0.8) },
  });
}
