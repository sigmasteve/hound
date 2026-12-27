import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Ellipse, Line } from 'react-native-svg';
import { ArrowLeftIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { HomeButton } from '../components/HomeButton';
import { BoardButton, GameBoardSheet } from '../components/GameBoard';
import { HowToPlayButton, HowToPlayCard, useHowToPlay } from '../components/HowToPlay';
import { Batter, Figure } from './BaseballBatScreen';
import { COUNT_MS, COUNT_STEP, Countdown, TapMark } from '../components/baseballSwing';
import { ballAt, bannerFor, GOAL, GroundArt, groundView, KINDS, P, RING0, RING_MS, RUNUP, unproject, type Pt } from './CricketPlayScreen';
import { parseHoundAvatar } from '../kennel/houndAvatar';
import { useAuth } from '../auth/AuthContext';
import { getMyEquippedCosmetics } from '../cosmetics/cosmeticsApi';
import { useHealthProvider } from '../health/HealthContext';
import { useStepsWord } from '../challenges/stepsWord';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { buzz } from '../celebrate/feedback';
import { ordinal } from '../challenges/lanesApi';
import type { CricketBallKind, CricketDelivery } from '../challenges/cricketApi';
import { getNetsState, netsBall, netsBowl, netsShot, noteNetsLesson, type NetsBall, type NetsBowled, type NetsOver, type NetsShot, type NetsState } from '../challenges/netsApi';
import { explainBowl, explainShot, LESSONS } from '../nets/lessons';
import { NETS_HOW_TO } from '../nets/howTo';

// Cricket Nets (0375): an over a day in the nets, with the day's lesson.
// Team Cricket's ground and controls (CricketPlayScreen: the same pitch,
// the 3-2-1, tap the ball at the bat, the bowling day's pick a ball, tap
// your spot and let it go as the ring meets the circle), so whoever learns
// here can play a match the same way. The server bowls the over (seeded,
// shaped by the lesson) and judges every ball.
//
// Training (the admin's switch per game) only changes the words: the
// lesson card over the pitch before the day's first ball, the baseball
// comparisons, and each ball explained in plain words under the pitch.

type Phase = 'ready' | 'waiting' | 'flight' | 'result' | 'ring';
type Banner = { text: string; tone: 'gold' | 'good' | 'out' | 'plain' };

const lessonKey = (challengeId: string, dayNo: number) => `${challengeId}:${dayNo}`;

export function NetsScreen({ challengeId, onBack }: { challengeId: string; onBack: () => void }) {
  const { sw } = useStepsWord();
  const { colors } = useTheme();
  const { user } = useAuth();
  const health = useHealthProvider();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [s, setS] = useState<NetsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [iconId, setIconId] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [now, setNow] = useState(Date.now());
  const [msg, setMsg] = useState('');
  const [explain, setExplain] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [over, setOver] = useState<NetsOver | null>(null);
  const [overDone, setOverDone] = useState<NetsOver | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  // The lesson card: closed on this phone this session (the server keeps it too).
  const [lessonClosed, setLessonClosed] = useState<string | null>(null);
  // Batting: the ball coming, and the shot.
  const [ball, setBall] = useState<{ d: CricketDelivery; start: number; rel: number; arrive: number } | null>(null);
  const [tap, setTap] = useState<{ x: number; y: number; at: number } | null>(null);
  const [shot, setShot] = useState<(NetsShot & { at: number }) | null>(null);
  // Bowling: the kind, the aim, the ring and what happened.
  const [kind, setKind] = useState<CricketBallKind>('pace');
  const [aim, setAim] = useState<{ line: number; along: number } | null>(null);
  const [ringAt, setRingAt] = useState<number | null>(null);
  const [bowled, setBowled] = useState<(NetsBowled & { at: number; kind: CricketBallKind }) | null>(null);
  const [hive, setHive] = useState<{ line: number; along: number; c: string }[]>([]);
  const sent = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, Math.max(0, ms)));
  };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const howTo = useHowToPlay(NETS_HOW_TO);

  const load = useCallback(async () => {
    try {
      const steps = await health
        .getSnapshot()
        .then((x) => (x.stepsReadFailed ? null : x.stepsToday))
        .catch(() => null);
      const st = await getNetsState(challengeId, steps);
      setS(st);
      setOver(st.current);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Cricket Nets.');
    }
  }, [challengeId, health]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!user?.id) return;
    getMyEquippedCosmetics(user.id)
      .then((c) => setIconId(c.iconId))
      .catch(() => {});
  }, [user?.id]);
  const look = parseHoundAvatar(iconId);

  const moving = phase !== 'ready' ? true : !!banner;
  useEffect(() => {
    if (!moving) return;
    let raf = 0;
    const tick = () => {
      setNow(Date.now());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [moving]);

  const lesson = s ? LESSONS[s.lesson] : null;
  const bat = s?.role !== 'bowl';
  const showLesson = !!s && s.training && s.joined && !s.over && !s.lessonSeen && lessonClosed !== lessonKey(challengeId, s.dayNo) && phase === 'ready' && !overDone;
  const lessonNoted = useRef<string | null>(null);
  useEffect(() => {
    if (!showLesson || !s) return;
    const k = lessonKey(challengeId, s.dayNo);
    if (lessonNoted.current === k) return;
    lessonNoted.current = k;
    noteNetsLesson(challengeId, s.dayNo, false);
  }, [showLesson, s, challengeId]);
  const closeLesson = () => {
    if (!s) return;
    setLessonClosed(lessonKey(challengeId, s.dayNo));
    noteNetsLesson(challengeId, s.dayNo, true);
  };

  useEffect(() => {
    if (!s || msg) return;
    setMsg(
      bat
        ? s.training
          ? 'Tap Bowl it, look up for the 3-2-1, and watch where it bounces. Then tap the ball as it reaches your bat: where you tap is the shot, when you tap is the timing. Early pulls it to the leg side, late cuts it to the off side. Wide of the stumps? Don’t tap: leave it.'
          : 'Tap Bowl it and play the ball at the bat. Early to the leg side, late to the off side; no tap leaves it.'
        : 'Pick a ball, then tap where it should bounce: a good length on the stumps is the hardest to score off. A ring closes on your spot: tap again as it meets the circle.',
    );
  }, [s, msg, bat]);

  const v = useMemo(() => (size.w > 0 ? groundView(size.w, size.h) : null), [size.w, size.h]);
  const zoneR = size.w * 0.06;

  const afterBall = (o: NetsOver | null) => {
    setOver(o);
    if (o?.done) {
      later(() => setOverDone(o), 900);
    }
  };

  // ── Batting ──
  const bowlIt = async () => {
    if (!s || phase !== 'ready' || !s.canPlay) return;
    setBanner(null);
    setShot(null);
    setTap(null);
    setExplain(null);
    setOverDone(null);
    setPhase('waiting');
    try {
      const d = await netsBall(challengeId);
      const t = Date.now();
      sent.current = false;
      const rel = t + COUNT_MS + RUNUP;
      setBall({ d, start: t, rel, arrive: rel + d.ms });
      setNow(t);
      setPhase('flight');
      setMsg(s.training ? 'Eyes up: watch where it bounces…' : 'Eyes up…');
    } catch (e) {
      setPhase('ready');
      Alert.alert('Cricket Nets', e instanceof Error ? e.message : 'Try again.');
      load();
    }
  };

  const sendShot = async (timing: number | null, miss: number | null) => {
    if (sent.current || !ball || !s) return;
    sent.current = true;
    try {
      const r = await netsShot(challengeId, timing, miss);
      const at = Math.max(Date.now(), ball.arrive);
      setShot({ ...r, at });
      setPhase('result');
      const travel = r.outcome === '6' ? 1400 : 1000;
      later(() => {
        setBanner(bannerFor(r.outcome, r.how));
        if (r.outcome === '6' || r.outcome === '4') buzz('success');
        const feel = timing == null ? '' : ` (${Math.abs(Math.round(timing))} ms ${timing < 0 ? 'early' : 'late'}${miss != null ? `, ${miss <= 0.25 ? 'right on the ball' : `${miss.toFixed(1)} off the ball`}` : ''})`;
        setMsg(r.message + feel);
        if (s.training) setExplain(explainShot(r.outcome, r.how, s.wicketCost));
        afterBall(r.over);
      }, at - Date.now() + Math.min(500, travel));
      later(() => {
        setBanner(null);
        setBall(null);
        setShot(null);
        setTap(null);
        setPhase('ready');
        if (r.over?.done) load();
      }, at - Date.now() + travel + 1300);
    } catch (e) {
      setBall(null);
      setPhase('ready');
      Alert.alert('Cricket Nets', e instanceof Error ? e.message : 'Try again.');
      load();
    }
  };

  // No tap by the time it's past the bat: left alone.
  useEffect(() => {
    if (!bat || phase !== 'flight' || !ball || sent.current || tap) return;
    if (now > ball.arrive + 140) sendShot(null, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, phase]);

  // ── Bowling ──
  const ringR = ringAt != null ? Math.max(0, RING0 * (1 - (now - ringAt) / RING_MS)) : 0;
  const release = async (t: number) => {
    if (phase !== 'ring' || !aim || ringAt == null || !s) return;
    const r = Math.max(0, RING0 * (1 - (t - ringAt) / RING_MS));
    const err = r <= 0 ? 1 : Math.min(1, Math.abs(r - GOAL) / 30);
    setPhase('waiting');
    setRingAt(null);
    buzz('light');
    try {
      const b = await netsBowl(challengeId, kind, { line: aim.line, length: aim.along }, err);
      const at = Date.now();
      setBowled({ ...b, at, kind });
      setPhase('result');
      const ms = kind === 'spin' ? 960 : kind === 'pace' ? 640 : 620;
      later(() => {
        setBanner(bannerFor(b.outcome, b.how));
        if (b.outcome === 'W') buzz('success');
        setMsg(b.message);
        if (s.training) setExplain(explainBowl(b.outcome, b.how, s.bowlWicket));
        setHive((hv) => [...hv, { line: b.line, along: b.bounce, c: b.outcome === 'W' ? '#7fd39b' : b.outcome === '0' ? '#b4b6c2' : b.outcome === '4' || b.outcome === '6' ? '#e05b5b' : '#ffd27a' }]);
        afterBall(b.over);
      }, ms + 250);
      later(() => {
        setBanner(null);
        setBowled(null);
        setAim(null);
        setPhase('ready');
        if (b.over?.done) load();
      }, ms + 1900);
    } catch (e) {
      setPhase('ready');
      setAim(null);
      Alert.alert('Cricket Nets', e instanceof Error ? e.message : 'Try again.');
      load();
    }
  };
  useEffect(() => {
    if (phase === 'ring' && ringAt != null && now - ringAt > RING_MS + 60) release(now);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, phase]);

  const onField = (x: number, y: number) => {
    if (!v || !s || showLesson || howTo.open) return;
    const t = Date.now();
    if (bat) {
      if (phase !== 'flight' || !ball || sent.current || t < ball.rel) return;
      const c = ballAt(v, ball.d, ball.d.ms);
      const miss = Math.hypot(x - c.x, y - c.y) / zoneR;
      setTap({ x, y, at: t });
      buzz('light');
      sendShot(t - ball.arrive, miss);
      return;
    }
    if (phase === 'ring') {
      release(t);
      return;
    }
    if (phase !== 'ready' || !s.canPlay) return;
    const g = unproject(v, x, y);
    if (g.along < 0.01 || g.along > 0.72 || Math.abs(g.line) > 1.2) {
      setMsg('Bounce it on the strip: tap the pitch between you and the batter.');
      return;
    }
    setBanner(null);
    setExplain(null);
    setOverDone(null);
    setAim(g);
    setRingAt(t);
    setNow(t);
    setPhase('ring');
  };

  if (!s) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.top}>
          <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
            <ArrowLeftIcon size={20} color={colors.accentActive} />
          </Pressable>
          <HomeButton />
        </View>
        <View style={styles.center}>{error ? <Text style={styles.note}>{error}</Text> : <ActivityIndicator color={colors.accent} />}</View>
      </SafeAreaView>
    );
  }

  // ── This frame ──
  const counting = bat && phase === 'flight' && !!ball && now < ball.start + COUNT_MS;
  let ballPt: (Pt & { r: number; ground: Pt }) | null = null;
  let puff: { p: Pt; k: number } | null = null;
  let bowlerPose: 'set' | 'windup' | 'thrown' = 'set';
  let bowlerY = 0;
  let batK = 0;
  if (v && bat && ball) {
    const t = now - ball.rel;
    if (now >= ball.start + COUNT_MS && now < ball.rel) {
      const r = (now - ball.start - COUNT_MS) / RUNUP;
      bowlerPose = r > 0.6 ? 'windup' : 'set';
      bowlerY = (1 - r) * 40;
    } else if (t >= 0) bowlerPose = 'thrown';
    const frac = Math.max(0.05, (0.92 - ball.d.bounce) / 0.89);
    const tb = ball.d.ms * frac;
    if (t >= tb && t < tb + 500) puff = { p: P(v, ball.d.line, ball.d.bounce), k: (t - tb) / 500 };
    if (t >= 0 && !shot) ballPt = ballAt(v, ball.d, t);
    if (shot) {
      const k = Math.min(1, (now - shot.at) / (shot.outcome === '6' ? 1400 : 1000));
      const c = ballAt(v, ball.d, ball.d.ms);
      const how = shot.how;
      const dir = how === 'pulled' || how === 'flicked' ? 1 : how === 'cut' || how === 'driven' ? -1 : 0;
      const far = shot.outcome === '6' || shot.outcome === '4' ? 1 : shot.outcome === '2' ? 0.7 : 0.45;
      let tx = c.x + dir * v.w * 0.55 * far;
      let ty = c.y + (dir === 0 ? v.h * 0.55 * far : v.h * 0.12 * far);
      if (how === 'caught_behind' || how === 'beaten' || how === 'bowled' || how === 'left') {
        tx = c.x;
        ty = c.y - 18;
      }
      const lift = shot.outcome === '6' ? v.h * 0.4 : 20;
      if (k < 1)
        ballPt = {
          x: lerp(c.x, tx, k),
          y: lerp(c.y, ty, k) - lift * Math.sin(Math.PI * k),
          s: c.s,
          r: c.r + (shot.outcome === '6' ? 4 * Math.sin(Math.PI * k) : 0),
          ground: { x: lerp(c.x, tx, k), y: lerp(c.y, ty, k) + 4, s: c.s },
        };
      if (shot.timing != null && how !== 'beaten' && how !== 'bowled' && how !== 'left') batK = Math.min(1, (now - shot.at + 80) / 200);
    }
    if (tap && now - tap.at < 300) batK = Math.max(batK, Math.min(1, (now - tap.at) / 200));
  }
  if (v && !bat && bowled) {
    const ms = bowled.kind === 'spin' ? 960 : bowled.kind === 'pace' ? 640 : 620;
    const t = now - bowled.at;
    bowlerPose = t < 150 ? 'windup' : 'thrown';
    const d = { line: bowled.line, bounce: bowled.bounce, turn: bowled.turn, length: bowled.length, ms };
    if (t < ms + 250) ballPt = ballAt(v, d, t);
    const frac = Math.max(0.05, (0.92 - bowled.bounce) / 0.89);
    if (t >= ms * frac && t < ms * frac + 500) puff = { p: P(v, bowled.line, bowled.bounce), k: (t - ms * frac) / 500 };
    if (bowled.outcome !== '0' && bowled.how !== 'bowled' && t > ms - 80) batK = Math.min(1, (t - ms + 80) / 200);
  }
  if (!bat && phase === 'ring') bowlerPose = 'windup';

  const batterAt = v ? P(v, -0.55, 0.035) : null;
  const bowlerAt = v ? P(v, 0.45, 1.02) : null;
  const aimPt = v && aim ? P(v, aim.line, aim.along) : null;
  const near = phase === 'ring' && Math.abs(ringR - GOAL) <= 2.4;
  const busy = phase === 'waiting' || phase === 'flight' || phase === 'result';
  const inOver = !!over && !over.done;
  const ballsLeft = Math.max(0, s.oversTotal - s.oversStarted) + (inOver ? 1 : 0);

  const label = bat
    ? phase === 'flight'
      ? counting
        ? 'Eyes on the pitch…'
        : 'Tap the ball at the bat'
      : busy
        ? '…'
        : s.canPlay
          ? inOver
            ? `Bowl it · ball ${(over?.balls ?? 0) + 1} of 6`
            : overDone && ballsLeft > 0
              ? 'Next over'
              : 'Bowl it'
          : s.reason || waitLine(s, sw)
    : phase === 'ring'
      ? 'Let it go'
      : busy
        ? 'Here it goes…'
        : s.canPlay
          ? 'Tap your spot on the pitch'
          : s.reason || waitLine(s, sw);
  const on = bat ? phase === 'ready' && s.canPlay && !showLesson : phase === 'ring';
  const runs = (b: NetsBall) => (b.outcome === 'W' ? 'W' : b.outcome === '0' ? '•' : b.outcome);
  const shown = overDone ?? over;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.fixed}>
        <View style={styles.head}>
          <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={{ paddingBottom: 4 }}>
            <ArrowLeftIcon size={20} color={colors.accentActive} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker} numberOfLines={1}>
              CRICKET NETS · DAY {s.dayNo} OF {s.days}
              {s.mult > 1 ? ` · ×${s.mult}` : ''}
            </Text>
            <Text style={styles.title} numberOfLines={1}>
              {lesson?.title ?? 'The nets'}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.title}>{shown ? `${shown.runs}/${shown.wickets}` : '0/0'}</Text>
            <Text style={styles.small}>{bat ? 'this over' : 'off your over'}</Text>
          </View>
          <HomeButton />
        </View>

        <View style={styles.banks}>
          <View style={styles.bank}>
            <View style={styles.bankTop}>
              <Text style={[styles.bankLabel, { color: '#a6e3b8' }]}>OVERS TODAY</Text>
              <Text style={styles.bankValue}>
                {s.oversDone}/{s.oversTotal}
              </Text>
            </View>
            <Text style={styles.bankNote} numberOfLines={2}>
              {s.points.toLocaleString()} {sw}
              {s.nextOverAt != null ? ` · next over at ${s.nextOverAt.toLocaleString()}` : ' · all overs open'}
              {s.power ? ' · power' : ''}
              {s.steady ? ' · steady eye' : ''}
            </Text>
          </View>
          <View style={styles.bank}>
            <BoardButton onPress={() => setBoardOpen(true)} align="left">
              <View style={styles.bankTop}>
                <Text style={[styles.bankLabel, { color: '#ffd8b0' }]}>{s.rank ? `${ordinal(s.rank).toUpperCase()} OF ${s.players}` : 'YOUR TOTAL'}</Text>
                <Text style={styles.bankValue}>{s.total.toLocaleString()}</Text>
              </View>
              <Text style={styles.bankNote} numberOfLines={1}>
                {s.todayBest != null ? `Best over today ${s.todayBest}` : 'A day counts its best over'}
              </Text>
            </BoardButton>
          </View>
        </View>

        <View style={styles.field} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          {v && (
            <>
              <GroundArt v={v} bands={!bat} />
              <Svg width={v.w} height={v.h} style={StyleSheet.absoluteFill} pointerEvents="none">
                {hive.map((h, i) => {
                  const q = P(v, h.line, h.along);
                  return <Circle key={i} cx={q.x} cy={q.y} r={3.2} fill={h.c} stroke="#161826" strokeWidth={0.8} />;
                })}
                {[-0.2, 0, 0.2].map((l) => {
                  const q = P(v, l, 0);
                  return <Line key={l} x1={q.x} y1={q.y} x2={q.x} y2={q.y - 30 * q.s} stroke="#f2e6c9" strokeWidth={2.4} />;
                })}
                {(() => {
                  const a = P(v, -0.22, 0, 30);
                  const b = P(v, 0.22, 0, 30);
                  return banner?.text === 'BOWLED!' ? null : <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#c9a06a" strokeWidth={2.4} />;
                })()}
                {puff && <Ellipse cx={puff.p.x} cy={puff.p.y} rx={(4 + 10 * puff.k) * puff.p.s * 1.4} ry={(1.5 + 3 * puff.k) * puff.p.s * 1.4} fill="#f2e6c9" opacity={0.85 * (1 - puff.k)} />}
                {aimPt && (phase === 'ring' || phase === 'waiting') && (
                  <>
                    <Ellipse cx={aimPt.x} cy={aimPt.y} rx={GOAL} ry={GOAL * 0.55} fill="rgba(255,210,122,0.3)" stroke="#ffd27a" strokeWidth={2} />
                    {phase === 'ring' && <Ellipse cx={aimPt.x} cy={aimPt.y} rx={ringR} ry={ringR * 0.55} fill="none" stroke={near ? '#7fd39b' : '#ffffff'} strokeWidth={2.5} />}
                  </>
                )}
              </Svg>
              {/* The nets: no fielders but the keeper, and a net either side. */}
              <NetSides v={v} />
              {(() => {
                const q = P(v, 0, -0.07);
                return <Figure x={q.x} y={q.y} s={q.s * 0.55} color="#3a3f5c" pose={banner?.text === 'Caught behind!' ? 'catch' : 'ready'} />;
              })()}
              {batterAt && <Batter x={batterAt.x} y={batterAt.y} s={batterAt.s * 0.62} look={bat ? look : null} angle={-60 + 130 * batK} />}
              {ballPt && (
                <View pointerEvents="none" style={{ position: 'absolute', left: ballPt.x - ballPt.r, top: ballPt.y - ballPt.r }}>
                  <Svg width={ballPt.r * 2} height={ballPt.r * 2}>
                    <Circle cx={ballPt.r} cy={ballPt.r} r={ballPt.r - 0.5} fill="#c0392b" stroke="#ffffff" strokeWidth={0.8} />
                  </Svg>
                </View>
              )}
              {bowlerAt && <Figure x={bowlerAt.x} y={bowlerAt.y + bowlerY} s={bowlerAt.s * 1.15} color={bat ? '#e05b5b' : '#4f7be0'} pose={bowlerPose} />}
              {tap && now - tap.at < 900 && <TapMark x={tap.x} y={tap.y} />}
            </>
          )}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPressIn={(e) => onField(e.nativeEvent.locationX, e.nativeEvent.locationY)}
            accessibilityRole="button"
            accessibilityLabel={bat ? 'Play the ball: tap it as it reaches the bat' : 'Tap your spot on the pitch, then let it go'}
          />
          <Text style={[styles.chip, { left: 10 }]} pointerEvents="none">
            {bat
              ? ball && now >= ball.rel
                ? `${ball.d.kind === 'pace' ? 'Pace' : ball.d.kind === 'spin' ? 'Spin' : 'Yorker'} · ${ball.d.mph} mph`
                : lesson?.short ?? 'The nets'
              : phase === 'ring'
                ? 'Wait for the ring…'
                : `Keeper’s sign: ${KINDS.find((k) => k.kind === kind)?.name}`}
          </Text>
          {counting && ball && <Countdown n={Math.max(1, Math.ceil((ball.start + COUNT_MS - now) / COUNT_STEP))} />}
          {banner && (
            <View
              pointerEvents="none"
              style={[
                styles.banner,
                { backgroundColor: banner.tone === 'gold' ? '#f0c24a' : banner.tone === 'good' ? '#7fd39b' : banner.tone === 'out' ? (bat ? '#f2a3a3' : '#7fd39b') : '#e9e9ed' },
              ]}
            >
              <Text style={styles.bannerText}>{banner.text}</Text>
            </View>
          )}
          {overDone && !banner && phase === 'ready' && (
            <View style={styles.doneCard} pointerEvents="none">
              <Text style={styles.doneKicker}>OVER {overDone.overNo} DONE</Text>
              <Text style={styles.doneScore}>{overDone.score} points</Text>
              <Text style={styles.doneLine}>{overLine(overDone, s)}</Text>
            </View>
          )}
          {phase === 'ready' && !showLesson && !howTo.open && <HowToPlayButton onPress={howTo.reopen} style={{ position: 'absolute', right: 10, top: 10 }} />}
          {phase === 'ready' && !showLesson && howTo.open && <HowToPlayCard guide={NETS_HOW_TO} onClose={howTo.close} />}
          {showLesson && lesson && <LessonCard lesson={lesson} dayNo={s.dayNo} days={s.days} styles={styles} onClose={closeLesson} />}
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody}>
        <View style={styles.overRow}>
          <Text style={styles.small}>{shown ? `Over ${shown.overNo}` : 'Your over'}</Text>
          {(shown?.list ?? []).map((b) => (
            <Text key={b.n} style={[styles.ballPill, b.outcome === 'W' ? (bat ? styles.pillBad : styles.pillGood) : b.outcome === '4' || b.outcome === '6' ? (bat ? styles.pillGood : styles.pillBad) : null]}>
              {runs(b)}
            </Text>
          ))}
          {Array.from({ length: Math.max(0, 6 - (shown?.list.length ?? 0)) }, (_, i) => (
            <Text key={`e${i}`} style={[styles.ballPill, styles.pillEmpty]}>
              {' '}
            </Text>
          ))}
        </View>
        {explain && (
          <View style={styles.explain}>
            <Text style={styles.explainText}>{explain}</Text>
          </View>
        )}
        <Text style={styles.msg}>{s.joined ? msg : s.reason ?? 'Join Cricket Nets to bat.'}</Text>
        <Text style={styles.small}>
          {bat
            ? `An over is 6 balls: its runs score, and a wicket takes ${s.wicketCost} off. Your best over each day counts.`
            : `You start the over with ${s.bowlBase}: their runs come off it, each wicket adds ${s.bowlWicket}.`}
          {s.mult > 1 ? ` Today counts ×${s.mult}.` : ''} {s.oversFree === 1 ? 'One over a day is free' : `${s.oversFree} overs a day are free`}; every {s.overPer.toLocaleString()} {sw} opens another, up to {s.oversMax}.
        </Text>
      </ScrollView>

      <View style={styles.pinned}>
        {!bat && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {KINDS.map((k) => {
              const sel = kind === k.kind;
              return (
                <Pressable key={k.kind} onPress={() => phase === 'ready' && setKind(k.kind)} style={[styles.kind, sel && styles.kindOn]} accessibilityRole="button" accessibilityState={{ selected: sel }}>
                  <Text style={[styles.kindName, sel && { color: '#ffd2a6' }]}>{k.name}</Text>
                  <Text style={styles.kindSub}>{k.sub}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        <Pressable
          onPressIn={!bat && phase === 'ring' ? () => release(Date.now()) : undefined}
          onPress={bat ? bowlIt : undefined}
          disabled={!on}
          style={[styles.act, on ? { backgroundColor: bat ? colors.green : '#f08a24' } : busy && bat ? { backgroundColor: '#2a2c38' } : styles.actOff]}
          accessibilityRole="button"
        >
          <Text style={[styles.actText, !on && { color: busy && bat ? '#ffd8b0' : withAlpha(colors.text, 0.6), fontSize: 14 }]}>{label}</Text>
        </Pressable>
      </View>
      <GameBoardSheet open={boardOpen} onClose={() => setBoardOpen(false)} kind="nets" challengeId={challengeId} title="Cricket Nets" refreshKey={s.total} />
    </SafeAreaView>
  );
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// Why there's nothing to play: the next over's Move points, or tomorrow.
function waitLine(s: NetsState, sw: string): string {
  if (s.nextOverAt != null) return `Your next over opens at ${s.nextOverAt.toLocaleString()} ${sw}`;
  return 'That’s today’s overs: back tomorrow';
}

function overLine(o: NetsOver, s: NetsState): string {
  const mult = o.mult > 1 ? `, ×${o.mult}` : '';
  if (o.role === 'bowl') return `They scored ${o.runs}: ${s.bowlBase} − ${o.runs}${o.wickets ? ` + ${o.wickets * s.bowlWicket} for ${o.wickets === 1 ? 'the wicket' : `${o.wickets} wickets`}` : ''}${mult}.`;
  return `${o.runs} ${o.runs === 1 ? 'run' : 'runs'}${o.wickets ? `, ${o.wickets} ${o.wickets === 1 ? 'wicket' : 'wickets'} (−${o.wickets * s.wicketCost})` : ''}${mult}.`;
}

// The nets themselves: a net down each side of the pitch, so it reads as
// practice, not a match.
const NetSides = React.memo(function NetSides({ v }: { v: ReturnType<typeof groundView> }) {
  const lines: React.ReactNode[] = [];
  for (const side of [-1, 1]) {
    const l = side * 1.9;
    for (let i = 0; i <= 8; i++) {
      const a = -0.08 + (i / 8) * 1.16;
      const b = P(v, l, a);
      const t = P(v, l, a, 70);
      lines.push(<Line key={`${side}v${i}`} x1={b.x} y1={b.y} x2={t.x} y2={t.y} stroke="rgba(235,235,245,0.35)" strokeWidth={0.8} />);
    }
    for (let j = 0; j <= 5; j++) {
      const h = (j / 5) * 70;
      const a = P(v, l, -0.08, h);
      const b = P(v, l, 1.08, h);
      lines.push(<Line key={`${side}h${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(235,235,245,0.3)" strokeWidth={j === 5 ? 1.6 : 0.7} />);
    }
  }
  return (
    <Svg width={v.w} height={v.h} style={StyleSheet.absoluteFill} pointerEvents="none">
      {lines}
    </Svg>
  );
});

function LessonCard({
  lesson,
  dayNo,
  days,
  styles,
  onClose,
}: {
  lesson: (typeof LESSONS)[keyof typeof LESSONS];
  dayNo: number;
  days: number;
  styles: Styles;
  onClose: () => void;
}) {
  return (
    <View style={styles.lessonWrap} accessibilityViewIsModal>
      <View style={styles.lessonCard}>
        <Text style={styles.lessonKicker}>
          {lesson.kicker.toUpperCase()} · DAY {dayNo} OF {days}
        </Text>
        <Text style={styles.lessonTitle}>{lesson.title}</Text>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }} showsVerticalScrollIndicator={false}>
          {lesson.lines.map((l, i) => (
            <View key={i} style={styles.lessonLine}>
              <Text style={styles.lessonDot}>{i + 1}</Text>
              <Text style={styles.lessonText}>{l}</Text>
            </View>
          ))}
          <View style={styles.baseball}>
            <Text style={styles.baseballLabel}>IF YOU KNOW BASEBALL</Text>
            <Text style={styles.lessonText}>{lesson.baseball}</Text>
          </View>
          <View style={styles.words}>
            {lesson.words.map((w) => (
              <Text key={w.word} style={styles.word}>
                <Text style={styles.wordBold}>{w.word}</Text> {w.means}
              </Text>
            ))}
          </View>
        </ScrollView>
        <Pressable onPress={onClose} style={styles.lessonGo} accessibilityRole="button">
          <Text style={styles.lessonGoText}>Got it: to the nets</Text>
        </Pressable>
      </View>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { paddingHorizontal: 16, paddingVertical: 6, minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    note: { fontSize: 14.5, color: withAlpha(colors.text, 0.7), textAlign: 'center' },
    fixed: { flex: 1, paddingHorizontal: 16, paddingTop: 4, gap: 8 },
    head: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
    kicker: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.8, color: withAlpha(colors.text, 0.6) },
    title: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text },
    small: { fontSize: 12, lineHeight: 17, color: withAlpha(colors.text, 0.6) },
    banks: { flexDirection: 'row', gap: 8 },
    bank: { flex: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: colors.surface },
    bankTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 },
    bankLabel: { fontFamily: font.headingSemibold, fontSize: 11.5, letterSpacing: 0.6, flexShrink: 1 },
    bankValue: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    bankNote: { fontSize: 11, color: withAlpha(colors.text, 0.65), marginTop: 2 },
    field: { flex: 1, minHeight: 320, borderRadius: 16, overflow: 'hidden', backgroundColor: '#1d2133' },
    chip: {
      position: 'absolute',
      top: 10,
      maxWidth: '72%',
      backgroundColor: 'rgba(15,17,28,0.8)',
      color: '#fff',
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
      fontSize: 11.5,
      fontFamily: font.headingSemibold,
      overflow: 'hidden',
    },
    banner: { position: 'absolute', alignSelf: 'center', top: '32%', borderRadius: 14, paddingHorizontal: 18, paddingVertical: 10 },
    bannerText: { fontFamily: font.headingSemibold, fontSize: 22, color: '#161826' },
    doneCard: { position: 'absolute', alignSelf: 'center', top: '24%', borderRadius: 16, paddingHorizontal: 20, paddingVertical: 12, alignItems: 'center', backgroundColor: 'rgba(15,17,28,0.88)', gap: 2 },
    doneKicker: { fontFamily: font.headingSemibold, fontSize: 11, letterSpacing: 1, color: '#a6e3b8' },
    doneScore: { fontFamily: font.headingSemibold, fontSize: 26, color: '#ffffff' },
    doneLine: { fontSize: 12.5, color: 'rgba(255,255,255,0.8)', textAlign: 'center' },
    scroll: { flexGrow: 0, height: 132, marginTop: 8 },
    scrollBody: { paddingHorizontal: 16, gap: 6, paddingBottom: 6 },
    overRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
    ballPill: {
      minWidth: 26,
      height: 26,
      borderRadius: 13,
      overflow: 'hidden',
      textAlign: 'center',
      lineHeight: 26,
      fontSize: 12,
      fontFamily: font.headingSemibold,
      color: withAlpha(colors.text, 0.8),
      backgroundColor: colors.surface,
    },
    pillGood: { backgroundColor: '#7fd39b', color: '#161826' },
    pillBad: { backgroundColor: '#e05b5b', color: '#ffffff' },
    pillEmpty: { backgroundColor: 'transparent', borderWidth: 1, borderColor: withAlpha(colors.text, 0.2) },
    explain: { borderRadius: 10, padding: 9, backgroundColor: withAlpha(colors.green, 0.14) },
    explainText: { fontSize: 13, lineHeight: 18, color: colors.text },
    msg: { fontSize: 12.5, lineHeight: 18, color: withAlpha(colors.text, 0.75) },
    pinned: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 8, gap: 8 },
    kind: {
      flex: 1,
      minHeight: 50,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: withAlpha(colors.text, 0.18),
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    kindOn: { borderColor: '#f08a24', backgroundColor: withAlpha('#f08a24', 0.14) },
    kindName: { fontFamily: font.headingSemibold, fontSize: 13.5, color: colors.text },
    kindSub: { fontSize: 10.5, color: withAlpha(colors.text, 0.6) },
    act: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    actOff: { backgroundColor: withAlpha(colors.text, 0.1) },
    actText: { fontFamily: font.headingSemibold, fontSize: 17, color: '#161826', textAlign: 'center' },
    lessonWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 10, justifyContent: 'center', backgroundColor: 'rgba(10,12,20,0.4)' },
    lessonCard: { maxHeight: '100%', gap: 8, padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: withAlpha(colors.text, 0.1) },
    lessonKicker: { fontFamily: font.headingSemibold, fontSize: 11, letterSpacing: 0.8, color: colors.green },
    lessonTitle: { fontFamily: font.heading, fontSize: 21, color: colors.text },
    lessonLine: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
    lessonDot: {
      width: 20,
      height: 20,
      borderRadius: 10,
      overflow: 'hidden',
      textAlign: 'center',
      lineHeight: 20,
      fontSize: 11,
      fontFamily: font.headingSemibold,
      color: '#ffffff',
      backgroundColor: colors.green,
    },
    lessonText: { flex: 1, fontSize: 14, lineHeight: 19, color: colors.text },
    baseball: { gap: 3, padding: 9, borderRadius: 10, backgroundColor: withAlpha('#3fa9f5', 0.12) },
    baseballLabel: { fontFamily: font.headingSemibold, fontSize: 10.5, letterSpacing: 0.8, color: '#3f8fd0' },
    words: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    word: { fontSize: 12, color: withAlpha(colors.text, 0.8), borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden', backgroundColor: withAlpha(colors.text, 0.07) },
    wordBold: { fontFamily: font.headingSemibold, fontSize: 12, color: colors.text },
    lessonGo: { backgroundColor: colors.green, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
    lessonGoText: { color: '#ffffff', fontFamily: font.headingSemibold, fontSize: 15 },
  });
}
