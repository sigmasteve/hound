import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { ArrowLeftIcon, CheckCircleIcon } from 'phosphor-react-native';
import { HomeButton } from '../components/HomeButton';
import { Text } from '../components/Text';
import { Button } from '../components/Button';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useStayAwake } from '../lib/stayAwake';
import { playSound } from '../celebrate/feedback';
import { speakLine } from '../reps/CoachPieces';
import { packFunModules } from '../packFun/packFunSensors';
import { StretchHound, useStretchHoundName } from '../move/StretchHound';
import { MusicButtons } from '../components/MusicButtons';
import { clockMS } from '../move/move';
import {
  BREATHE_TEAL,
  CALM,
  CARDIO,
  EASY,
  SETTLE_BREATHS,
  calmPhases,
  cycleSec,
  fmtHold,
  holdCap,
  lungs,
  phaseAt,
  phaseWord,
  type BreathTrack,
  type Phase,
} from './patterns';
import { cancelBreath, finishBreath, getBreathState, startBreath, type BreathFinish } from './breatheApi';

// A Breathe session (C3, C8 on the design canvas). Calm: your hound is the
// pacer, the ring growing on the in-breath, a soft tone and a light buzz at
// each turn so it works with your eyes closed. Cardio: rounds of a hold you
// end yourself (the clock counts up, the ring fills to the level's cap and
// at the cap your hound says breathe), each after easy breaths Hound paces,
// never fast breathing first.


type Step =
  | { kind: 'breathe'; phases: Phase[]; breaths: number; label: string }
  | { kind: 'lead'; start: 'in' | 'out' }
  | { kind: 'hold'; round: number; cap: number };

function cardioSteps(level: number, cap: number): Step[] {
  const l = CARDIO.find((x) => x.level === level)!;
  const out: Step[] = [{ kind: 'breathe', phases: EASY, breaths: SETTLE_BREATHS, label: 'Easy breaths through your nose' }];
  for (let r = 0; r < l.rounds; r++) {
    out.push({ kind: 'lead', start: l.start });
    out.push({ kind: 'hold', round: r, cap: holdCap(l, cap, r) });
    if (r < l.rounds - 1) out.push({ kind: 'breathe', phases: EASY, breaths: l.recover, label: `${l.recover} easy breaths` });
  }
  return out;
}
const LEAD_SEC = 4;

export function BreatheSessionScreen({ track, level, place, onBack }: { track: BreathTrack; level: number; place?: string; onBack: () => void }) {
  const { colors, text } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const name = useStretchHoundName();
  const calm = track === 'calm' ? CALM.find((x) => x.level === level) : undefined;
  const cardio = track === 'cardio' ? CARDIO.find((x) => x.level === level) : undefined;
  const [under16, setUnder16] = useState(false);
  const [caps, setCaps] = useState<Record<number, number> | null>(null);
  const [length, setLength] = useState(calm?.length ?? 3);
  const [session, setSession] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BreathFinish | null>(null);
  // Cardio: the step, when it began, the holds so far.
  const [stepIdx, setStepIdx] = useState(0);
  const [stepAt, setStepAt] = useState(0);
  const [holds, setHolds] = useState<number[]>([]);
  const [steps, setSteps] = useState<number | null>(null);
  const stepBase = useRef<number | null>(null);
  const lastPhase = useRef('');

  useEffect(() => {
    getBreathState()
      .then((s) => {
        setUnder16(s.under16);
        setCaps(s.caps);
      })
      .catch(() => setCaps({ 2: 60, 3: 45, 4: 90, 5: 120 }));
  }, []);

  const going = !!startedAt && !result;
  useStayAwake(going);
  useEffect(() => {
    if (!going) return;
    const t = setInterval(() => setNow(Date.now()), 50);
    return () => clearInterval(t);
  }, [going]);

  const phases = calm ? calmPhases(calm, under16) : EASY;
  const plan = useMemo(() => (cardio && caps ? cardioSteps(cardio.level, caps[cardio.level] ?? 60) : []), [cardio, caps]);
  const elapsed = startedAt ? (now - startedAt) / 1000 : 0;

  // Calm: where in the pattern, and done at the length.
  const calmAt = calm ? phaseAt(phases, elapsed) : null;
  const totalBreaths = calm ? Math.floor((length * 60) / cycleSec(phases)) : 0;

  // Cardio: where in the step.
  const step = plan[stepIdx];
  const inStep = (now - stepAt) / 1000;
  const breatheAt = step?.kind === 'breathe' ? phaseAt(step.phases, inStep) : null;

  // A tone and a buzz at each turn, and the words for the first few breaths.
  const cue = (key: string, word: string | null) => {
    if (lastPhase.current === key) return;
    const first = lastPhase.current === '';
    lastPhase.current = key;
    if (!first) playSound('chime');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (word) speakLine(word, true);
  };

  useEffect(() => {
    if (!going) return;
    if (calm && calmAt) {
      if (calmAt.breath >= totalBreaths) {
        finish();
        return;
      }
      const ph = phases[calmAt.i];
      cue(`${calmAt.breath}-${calmAt.i}`, !calm.quiet && calmAt.breath < 3 ? phaseWord(ph.kind) : null);
      return;
    }
    if (!step) return;
    if (step.kind === 'breathe' && breatheAt) {
      if (breatheAt.breath >= step.breaths) return next();
      cue(`${stepIdx}-${breatheAt.breath}-${breatheAt.i}`, breatheAt.breath === 0 && breatheAt.i === 0 ? 'Easy breaths' : null);
    } else if (step.kind === 'lead') {
      if (inStep >= LEAD_SEC) return next();
      cue(`${stepIdx}-lead`, step.start === 'out' ? 'Breathe out, then hold' : 'A normal breath in, then hold');
    } else if (step.kind === 'hold') {
      cue(`${stepIdx}-hold`, null);
      if (inStep >= step.cap) {
        speakLine('Breathe', true);
        endHold();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, going]);

  // Walking holds: Hound counts the steps in each hold.
  useEffect(() => {
    if (!going || !cardio?.walking || step?.kind !== 'hold') return;
    const m = packFunModules();
    if (!m) return;
    let sub: { remove: () => void } | null = null;
    stepBase.current = null;
    setSteps(0);
    try {
      sub = m.sensors.Pedometer.watchStepCount((r) => {
        if (stepBase.current == null) stepBase.current = r.steps;
        setSteps(r.steps - (stepBase.current ?? 0));
      });
    } catch {
      sub = null;
    }
    return () => sub?.remove();
  }, [going, cardio?.walking, step?.kind, stepIdx]);

  const next = () => {
    const n = stepIdx + 1;
    if (n >= plan.length) {
      finish();
      return;
    }
    setStepIdx(n);
    setStepAt(Date.now());
  };

  const endHold = () => {
    if (step?.kind !== 'hold') return;
    const held = Math.min(step.cap, (Date.now() - stepAt) / 1000);
    const hs = [...holds, held];
    setHolds(hs);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (stepIdx + 1 >= plan.length) finish(hs);
    else next();
  };

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      const s = await startBreath(track, level, place);
      const t = Date.now();
      lastPhase.current = '';
      setSession(s.id);
      setStartedAt(t);
      setStepAt(t);
      setNow(t);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start.');
    } finally {
      setBusy(false);
    }
  };

  const finishing = useRef(false);
  const finish = async (hs?: number[]) => {
    if (!session || !startedAt || finishing.current) return;
    finishing.current = true;
    setBusy(true);
    try {
      setResult(await finishBreath(session, (Date.now() - startedAt) / 1000, track === 'cardio' ? (hs ?? holds) : undefined));
    } catch (e) {
      finishing.current = false;
      setError(e instanceof Error ? e.message : 'Could not save it.');
    } finally {
      setBusy(false);
    }
  };

  const back = () => {
    if (!going) return onBack();
    Alert.alert('Stop here?', elapsed >= 60 ? 'Save what you did, or stop without saving.' : 'Under a minute isn’t saved.', [
      { text: 'Keep going', style: 'cancel' },
      ...(elapsed >= 60 ? [{ text: 'Save and stop', onPress: () => finish() }] : []),
      {
        text: 'Stop, don’t save',
        style: 'destructive' as const,
        onPress: () => {
          if (session) cancelBreath(session).catch(() => {});
          onBack();
        },
      },
    ]);
  };

  const title = calm?.name ?? cardio?.name ?? 'Breathe';
  const teal = BREATHE_TEAL;

  // The ring: how full, and the big words in it.
  let fill = 0;
  let big = '';
  let small = '';
  let ringCap: number | null = null;
  if (calm && calmAt) {
    const ph = phases[calmAt.i];
    fill = lungs(ph.kind, calmAt.frac);
    big = calm.quiet ? '' : phaseWord(ph.kind);
    small = calm.quiet ? '' : String(Math.ceil(calmAt.left));
  } else if (step?.kind === 'breathe' && breatheAt) {
    const ph = step.phases[breatheAt.i];
    fill = lungs(ph.kind, breatheAt.frac);
    big = phaseWord(ph.kind);
    small = `${step.label} · ${Math.min(step.breaths, breatheAt.breath + 1)} of ${step.breaths}`;
  } else if (step?.kind === 'lead') {
    fill = step.start === 'out' ? lungs('out', Math.min(1, inStep / LEAD_SEC)) : lungs('in', Math.min(1, inStep / LEAD_SEC));
    big = step.start === 'out' ? 'Breathe out' : 'Breathe in';
    small = 'A normal breath, then hold';
  } else if (step?.kind === 'hold') {
    fill = Math.min(1, inStep / step.cap);
    ringCap = step.cap;
    big = 'HOLD';
    small = clockMS(inStep);
  }

  const R = 120;
  const C = 2 * Math.PI * R;

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable onPress={back} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <ArrowLeftIcon size={20} color={colors.accentActive} />
        </Pressable>
        <Text style={[text.h4, { flex: 1, textAlign: 'center' }]}>
          {title}
          {cardio && going && step?.kind === 'hold' ? ` · Round ${step.round + 1} of ${cardio.rounds}` : ''}
        </Text>
        <View style={{ width: 20 }} />
        <HomeButton />
      </View>
      {result ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={{ alignItems: 'center', gap: 4, paddingTop: 10 }}>
            <StretchHound size={150} mat={withAlpha(teal, 0.4)} />
            <Text style={styles.doneTitle}>{result.counted ? (track === 'calm' ? 'Nice and calm' : 'Well held') : 'Short one'}</Text>
            <Text style={styles.small}>
              {title} · {clockMS(result.seconds)}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {result.bones > 0 && <Stat styles={styles} v={`+${result.bones}`} l="Bones · first today" col={colors.amber} />}
            <Stat styles={styles} v={String(result.calmMinWeek)} l="calm min this week" col={teal} />
            {result.bestHold != null && <Stat styles={styles} v={fmtHold(result.bestHold)} l="longest hold" col={teal} />}
          </View>
          {cardio && holds.length > 0 && <Text style={[styles.small, { textAlign: 'center' }]}>Your holds: {holds.map((h) => fmtHold(h)).join(' · ')}</Text>}
          <View style={styles.card}>
            {result.counted ? (
              <>
                <Line styles={styles} icon={<CheckCircleIcon size={17} color={colors.green} weight="fill" />} t="Counts toward your Hound streak" />
                {result.opened != null && (
                  <Line styles={styles} icon={<CheckCircleIcon size={17} color={teal} weight="fill" />} t={`Level ${result.opened} is open: ${(track === 'calm' ? CALM : CARDIO).find((x) => x.level === result.opened)?.name}`} />
                )}
                <Text style={styles.small}>Breathing isn’t Move points: it’s calm minutes, yours alone.</Text>
              </>
            ) : (
              <Text style={styles.small}>A session counts from a minute.</Text>
            )}
          </View>
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>
          <View style={styles.stage}>
            <View style={{ width: 2 * R + 40, height: 2 * R + 40, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={2 * R + 40} height={2 * R + 40} style={StyleSheet.absoluteFill}>
                {/* The breath: a disc that grows on the in-breath. */}
                <Circle cx={R + 20} cy={R + 20} r={48 + (R - 48) * (ringCap != null ? 1 : fill)} fill={withAlpha(teal, ringCap != null ? 0.1 : 0.12 + 0.14 * fill)} />
                <Circle cx={R + 20} cy={R + 20} r={R} stroke={withAlpha(teal, 0.25)} strokeWidth={6} fill="none" />
                {ringCap != null && (
                  <Circle
                    cx={R + 20}
                    cy={R + 20}
                    r={R}
                    stroke={teal}
                    strokeWidth={6}
                    fill="none"
                    strokeDasharray={`${C * fill} ${C}`}
                    strokeLinecap="round"
                    transform={`rotate(-90 ${R + 20} ${R + 20})`}
                  />
                )}
              </Svg>
              <View style={{ position: 'absolute', top: 44, left: 0, right: 0, alignItems: 'center' }}>
                <Text style={[styles.big, { color: teal }]}>{going ? big : ''}</Text>
                <Text style={styles.smallStrong}>{going ? small : ''}</Text>
              </View>
              <View style={{ position: 'absolute', bottom: 54 }}>
                <StretchHound size={110} mat="transparent" />
              </View>
            </View>
          </View>
          <View style={styles.under}>
            {!going ? (
              <>
                <Text style={[styles.body0, { textAlign: 'center' }]}>
                  {calm ? calm.how : cardio?.how}
                  {under16 && calm?.level === 4 ? ' (no hold for you: in 4, out 8)' : ''}
                </Text>
                {calm && (
                  <View style={styles.chips}>
                    {calm.lengths.map((m) => (
                      <Pressable
                        key={m}
                        onPress={() => setLength(m)}
                        style={[styles.chip, length === m && { borderColor: teal, backgroundColor: withAlpha(teal, 0.16) }]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: length === m }}
                      >
                        <Text style={[styles.chipText, length === m && { color: teal }]}>{m} min</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
                <Text style={[styles.small, { textAlign: 'center' }]}>
                  {cardio ? cardio.where : 'Sit or lie down. Not in water or driving.'} {cardio ? 'Let go at the first strong urge, and stop if you feel dizzy.' : `Close your eyes if you like: ${name} chimes each turn.`}
                </Text>
                <MusicButtons place="breathe" label="YOUR MUSIC" border={withAlpha(teal, 0.35)} bg={withAlpha(colors.text, 0.04)} ink={colors.text} />
                <Text style={[styles.small, { textAlign: 'center' }]}>Your music plays under the chime. Turn off Hound’s sounds in Settings to hear only the music and the buzz.</Text>
              </>
            ) : calm ? (
              <>
                {!calm.quiet && (
                  <View style={styles.chips}>
                    {phases.map((ph, i) => (
                      <View key={i} style={[styles.pchip, calmAt?.i === i && { backgroundColor: withAlpha(teal, 0.22) }]}>
                        <Text style={[styles.pchipText, calmAt?.i === i && { color: teal }]}>{ph.label}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <Text style={[styles.small, { textAlign: 'center' }]}>
                  Breath {Math.min(totalBreaths, (calmAt?.breath ?? 0) + 1)} of {totalBreaths} · {clockMS(Math.max(0, length * 60 - elapsed))} left
                </Text>
              </>
            ) : (
              <>
                {step?.kind === 'hold' && (
                  <Text style={[styles.body0, { textAlign: 'center' }]}>
                    Let go at the first strong urge to breathe.{cardio?.walking ? ` ${steps ?? 0} steps` : ''}
                  </Text>
                )}
                {holds.length > 0 && <Text style={[styles.small, { textAlign: 'center' }]}>{holds.map((h) => fmtHold(h)).join(' · ')}</Text>}
                {step?.kind === 'hold' && <Text style={[styles.small, { textAlign: 'center' }]}>The ring fills to {fmtHold(step.cap)}: then {name} says breathe.</Text>}
              </>
            )}
            {error && <Text style={styles.error}>{error}</Text>}
          </View>
        </View>
      )}
      <View style={styles.pinned}>
        {result ? (
          <Button label="Done" variant="primary" block onPress={onBack} />
        ) : !going ? (
          <Button label={busy ? 'Starting…' : 'Start'} variant="primary" block disabled={busy || (!!cardio && !caps)} onPress={start} />
        ) : step?.kind === 'hold' ? (
          <Button label="Breathe" variant="primary" block onPress={endHold} />
        ) : busy ? (
          <ActivityIndicator color={teal} />
        ) : (
          <Button label="End early" block onPress={back} />
        )}
      </View>
    </SafeAreaView>
  );
}

function Stat({ styles, v, l, col }: { styles: ReturnType<typeof makeStyles>; v: string; l: string; col: string }) {
  return (
    <View style={[styles.stat, { borderColor: withAlpha(col, 0.35), backgroundColor: withAlpha(col, 0.08) }]}>
      <Text style={[styles.statV, { color: col }]}>{v}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
}

function Line({ styles, icon, t }: { styles: ReturnType<typeof makeStyles>; icon: React.ReactNode; t: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {icon}
      <Text style={styles.body0}>{t}</Text>
    </View>
  );
}

function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
    scroll: { paddingHorizontal: 16, paddingBottom: 16, gap: 14 },
    stage: { alignItems: 'center', justifyContent: 'center', paddingTop: 8 },
    under: { paddingHorizontal: 20, gap: 10, alignItems: 'center' },
    big: { fontSize: 28, fontFamily: font.headingSemibold },
    smallStrong: { fontSize: 15, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.65), fontVariant: ['tabular-nums'] },
    doneTitle: { fontSize: 26, fontFamily: font.headingSemibold, color: colors.text },
    body0: { fontSize: 14.5, color: colors.text, lineHeight: 20 },
    small: { fontSize: 12.5, color: withAlpha(colors.text, 0.6), lineHeight: 17 },
    error: { fontSize: 13, color: colors.amber, textAlign: 'center' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
    chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 99, borderWidth: 1, borderColor: withAlpha(colors.text, 0.15) },
    chipText: { fontSize: 13, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.65) },
    pchip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: withAlpha(colors.text, 0.06) },
    pchipText: { fontSize: 12, fontFamily: font.headingSemibold, color: withAlpha(colors.text, 0.55) },
    card: { borderRadius: 14, borderWidth: 1, borderColor: withAlpha(colors.text, 0.1), padding: 12, gap: 8 },
    stat: { flex: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 4, borderRadius: 14, borderWidth: 1 },
    statV: { fontSize: 20, fontFamily: font.headingSemibold },
    statL: { fontSize: 11.5, color: withAlpha(colors.text, 0.6), marginTop: 2, textAlign: 'center' },
    pinned: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  });
}
