import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStayAwake } from '../lib/stayAwake';
import { ActivityIndicator, Alert, Animated, Platform, Pressable, ScrollView, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { CheckIcon, LightningIcon, MinusIcon, PlusIcon, StarIcon } from 'phosphor-react-native';
import { Text } from '../components/Text';
import { BackRow } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { HAS_HEALTH_WRITE, HAS_POSE, HAS_SPEECH } from '../health/nativeBuild';
import { packFunModules } from '../packFun/packFunSensors';
import { offlineEnabled } from '../offline/offlineConfig';
import { isNetworkError, reportNetworkFailure } from '../offline/network';
import { cancelMoveSession, finishMoveSession, saveSessionOffline, startMoveSession, type MoveFinish } from '../move/moveApi';
import { getRepConfig, noteRepCounts, noteRepEvent, type CountedSet, type RepConfig } from '../record/recordApi';
import { EXERCISES, exerciseById, motionStep, newMotionCounter, newPoseCounter, poseStep, type Exercise, type RepMethod } from './repCount';
import { allowedCoach, COACHES, coachSays, getRepBests, isSlowRep, keepRepBest, useCoachPrefs, type Coach, type CoachPrefs } from './coach';
import { CoachBubble, CoachHound, PawRow, TreatBowl, useCoachKennel, useCoachVoice } from './CoachPieces';
import { DogBone } from './DogBone';
import { getMyFasting } from '../fasting/fastingApi';
import type { Kennel } from '../kennel/kennelApi';

// Count reps (0317; Steve's mock-up claude.ai/artifact/We2rZ5xVdk5St2d8Yd7wSp):
// pick an exercise and how to count it (the camera on 1.3.0 builds, or the
// phone's motion), count each set (−1 / +1 fixes a miss), rest, then
// finish: a strength session (move_session_finish: Move points, bests, the
// strength goal), how each set was counted for Admin, and Health when asked.
// Your hound coaches every set (0348, `coach.ts`, `CoachPieces.tsx`): Hype,
// Drill sergeant or Roast me, picked here, with its lines in a speech
// bubble, barks, a treat in its bowl each rep, paw stamps, the skeleton in
// dog bones, and a big view when you're across the room or on a tablet.

type Phase = 'pick' | 'count' | 'rest' | 'done';
interface DoneSet extends CountedSet {
  setNo: number;
  target: number;
  best: boolean;
}
// What a set hands back when it ends.
export interface SetEnd {
  reps: number;
  adjusted: number;
  shallow: number;
  across: boolean;
}
const healthName = Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect';

export function RepsScreen({ onBack }: { onBack: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const [config, setConfig] = useState<RepConfig | null>(null);
  const [phase, setPhase] = useState<Phase>('pick');
  // The screen stays on through the sets and the rests: you watch it, not touch it.
  useStayAwake(phase === 'count' || phase === 'rest');
  const [ex, setEx] = useState<Exercise>(EXERCISES[0]);
  const [method, setMethod] = useState<RepMethod>('camera');
  const [sets, setSets] = useState(3);
  const [target, setTarget] = useState(15);
  const [toHealth, setToHealth] = useState(true);
  const [session, setSession] = useState<{ id: string; startedAt: number } | null>(null);
  const [done, setDone] = useState<DoneSet[]>([]);
  const [result, setResult] = useState<MoveFinish | null>(null);
  const [queued, setQueued] = useState(false);
  const [savedToHealth, setSavedToHealth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useCoachPrefs();
  const [under16, setUnder16] = useState(false);
  const kennel = useCoachKennel();
  const coach = allowedCoach(prefs.coach, under16);
  const houndName = kennel?.name || 'Your hound';

  useEffect(() => {
    getRepConfig().then(setConfig);
    // Roast me isn't for anyone who told Fasting they're under 16.
    getMyFasting()
      .then((f) => setUnder16(f.age === 'under'))
      .catch(() => {});
  }, []);
  const canCamera = HAS_POSE && Platform.OS !== 'web' && config?.cameraEnabled !== false;
  const canMotion = Platform.OS !== 'web' && !!packFunModules();
  const methods = ex.methods.filter((m) => (m === 'camera' ? canCamera : canMotion));
  const healthOk = HAS_HEALTH_WRITE && !!health.saveWorkout;
  useEffect(() => {
    if (!methods.includes(method) && methods.length) setMethod(methods[0]);
  }, [ex.id, canCamera, canMotion]); // eslint-disable-line react-hooks/exhaustive-deps

  const setsOf = (id: string) => done.filter((d) => d.exercise === exerciseById(id).name);
  const nextSetNo = setsOf(ex.id).length + 1;

  const begin = async () => {
    if (!session) {
      try {
        const s = await startMoveSession('strength', 'reps');
        setSession({ id: s.id, startedAt: Date.now() });
      } catch (e) {
        if (offlineEnabled() && isNetworkError(e)) {
          reportNetworkFailure();
          setSession({ id: 'offline', startedAt: Date.now() });
        } else {
          Alert.alert('Couldn’t start', e instanceof Error ? e.message : 'Try again.');
          return;
        }
      }
    }
    setPhase('count');
  };

  const endSet = async ({ reps, adjusted, shallow, across }: SetEnd) => {
    if (reps > 0) {
      const before = (await getRepBests())[ex.id] ?? 0;
      keepRepBest(ex.id, reps);
      setDone((d) => [...d, { exercise: ex.name, method, reps, adjusted, setNo: nextSetNo, coach, shallow, across, sounds: prefs.sounds, voice: HAS_SPEECH ? prefs.voice : undefined, target, best: before > 0 && reps > before }]);
    }
    setPhase('rest');
  };

  const finish = async () => {
    if (!session || done.length === 0) {
      if (session && session.id !== 'offline') cancelMoveSession(session.id).catch(() => {});
      onBack();
      return;
    }
    setBusy(true);
    const minutes = Math.max(1, Math.round((Date.now() - session.startedAt) / 60000));
    const logged = done.map((d) => ({ exercise: d.exercise, setNo: d.setNo, weightLb: null, reps: d.reps }));
    try {
      if (toHealth && healthOk) {
        setSavedToHealth(await health.saveWorkout!({ kind: 'strength', start: new Date(session.startedAt), end: new Date() }).catch(() => false));
      }
      const offline = async () => {
        await saveSessionOffline({ kind: 'strength', ref: 'reps', startedAt: new Date(session.startedAt), endedAt: new Date(), minutes, hard: false, sets: logged, label: 'Counted reps' });
        setQueued(true);
      };
      if (session.id === 'offline') await offline();
      else {
        try {
          setResult(await finishMoveSession(session.id, minutes, false, logged));
          noteRepCounts(
            session.id,
            done.map(({ exercise, method: m, reps, adjusted, coach: c, shallow, across, sounds, voice }) => ({ exercise, method: m, reps, adjusted, coach: c, shallow, across, sounds, voice })),
          ).catch(() => {});
        } catch (e) {
          if (!(offlineEnabled() && isNetworkError(e))) throw e;
          reportNetworkFailure();
          await offline();
        }
      }
      setPhase('done');
    } catch (e) {
      Alert.alert('Couldn’t save it', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    if (phase === 'done' || (done.length === 0 && phase === 'pick')) {
      if (session && session.id !== 'offline' && phase !== 'done') cancelMoveSession(session.id).catch(() => {});
      return onBack();
    }
    Alert.alert('Leave without saving?', done.length ? 'Finish to save your sets.' : 'Nothing is saved yet.', [
      { text: 'Stay', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: () => {
          if (session && session.id !== 'offline') cancelMoveSession(session.id).catch(() => {});
          onBack();
        },
      },
    ]);
  };

  if (phase === 'count') {
    const coachProps = { coach, prefs, kennel, houndName };
    return method === 'camera' ? (
      <CameraCount styles={styles} colors={colors} ex={ex} setNo={nextSetNo} sets={sets} target={target} config={config} onEnd={endSet} onUseMotion={canMotion && ex.methods.includes('motion') ? () => setMethod('motion') : null} onBack={() => setPhase('pick')} {...coachProps} />
    ) : (
      <MotionCount styles={styles} colors={colors} ex={ex} setNo={nextSetNo} sets={sets} target={target} onEnd={endSet} onBack={() => setPhase('pick')} {...coachProps} onBuzz={(on) => setPrefs({ buzz: on })} />
    );
  }

  if (phase === 'rest') {
    const mine = setsOf(ex.id);
    const allDone = mine.length >= sets;
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.pad}>
          <BackRow label="Exercises" onBack={() => setPhase('pick')} />
        </View>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.h1}>{allDone ? `${ex.name}: done` : `Rest, then set ${mine.length + 1}`}</Text>
          {done.length > 0 && done[done.length - 1].exercise === ex.name && (
            <SetVerdict styles={styles} set={done[done.length - 1]} ex={ex} coach={coach} kennel={kennel} houndName={houndName} />
          )}
          <SetsCard styles={styles} done={done} />
          {!allDone && <RestTimer styles={styles} seconds={60} />}
        </ScrollView>
        <View style={[styles.bottom, styles.two]}>
          <Pressable onPress={() => setPhase('pick')} style={styles.secondary} accessibilityRole="button">
            <Text style={styles.secondaryText}>{allDone ? 'Another exercise' : 'Change exercise'}</Text>
          </Pressable>
          {allDone ? (
            <Pressable onPress={finish} disabled={busy} style={styles.primaryFlex} accessibilityRole="button">
              <Text style={styles.primaryText}>{busy ? 'Saving…' : 'Finish'}</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => setPhase('count')} style={styles.primaryFlex} accessibilityRole="button">
              <Text style={styles.primaryText}>Next set</Text>
            </Pressable>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (phase === 'done') {
    const total = done.reduce((a, d) => a + d.reps, 0);
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.pad}>
          <BackRow label="Move" onBack={onBack} />
        </View>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.doneHound}>
            <CoachHound kennel={kennel} coach={coach} size={110} cheer />
          </View>
          <Text style={styles.h1}>
            {total} reps{result ? ` in ${result.minutes} minutes` : ''}
          </Text>
          <SetsCard styles={styles} done={done} />
          {result && (
            <View style={styles.cardRow}>
              <LightningIcon size={22} color={colors.green} weight="bold" />
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{result.pts.toLocaleString()} Move points</Text>
                {/* 0373: by the rep, not the minute. */}
                <Text style={styles.small}>For your {total} reps, counted in Hound</Text>
              </View>
            </View>
          )}
          <View style={styles.card}>
            {result && (
              <Row styles={styles} colors={colors} icon="check">
                Strength day {result.strength.thisWeek} of {result.strength.target} this week
              </Row>
            )}
            {result?.prs.map((p) => (
              <Row key={p.exercise} styles={styles} colors={colors} icon="star">
                New best: {p.reps} {p.exercise.toLowerCase()} in a set
              </Row>
            ))}
            {queued && (
              <Row styles={styles} colors={colors} icon="check">
                Saved on your phone; it syncs when you’re back online
              </Row>
            )}
            {savedToHealth && (
              <Row styles={styles} colors={colors} icon="check">
                Saved to {healthName} as strength training
              </Row>
            )}
          </View>
          {done.some((d) => d.method === 'camera') && <Text style={styles.small}>Counted on your phone. No video was kept.</Text>}
        </ScrollView>
        <View style={styles.bottom}>
          <Pressable onPress={onBack} style={styles.primary} accessibilityRole="button">
            <Text style={styles.primaryText}>Done</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // Pick.
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.pad}>
        <BackRow label="Move" onBack={leave} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.h1}>Count reps</Text>
        <View style={styles.card0}>
          {EXERCISES.map((e) => {
            const on = e.id === ex.id;
            const how = e.methods.filter((m) => (m === 'camera' ? canCamera : canMotion));
            const doneN = setsOf(e.id).length;
            return (
              <Pressable key={e.id} onPress={() => setEx(e)} style={[styles.exRow, on && styles.exOn]} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: how.length === 0 }} disabled={how.length === 0}>
                <Text style={[styles.body, on && { fontFamily: font.headingSemibold }, how.length === 0 && { opacity: 0.45 }]}>{e.name}</Text>
                <View style={{ flex: 1 }} />
                {doneN > 0 && <Text style={styles.small}>{doneN} done · </Text>}
                <Text style={[styles.chip, on && styles.chipOn]}>
                  {how.length === 0 ? 'Needs the camera (1.3.0)' : how.map((m) => (m === 'camera' ? 'Camera' : 'In hand')).join(' or ')}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {methods.length > 1 && (
          <View style={{ gap: 6 }}>
            <Text style={styles.small}>Count with</Text>
            <View style={styles.seg}>
              {methods.map((m) => (
                <Pressable key={m} onPress={() => setMethod(m)} style={[styles.segBtn, method === m && styles.segOn]} accessibilityRole="radio" accessibilityState={{ checked: method === m }}>
                  <Text style={[styles.segText, method === m && styles.segTextOn]}>{m === 'camera' ? 'Camera' : 'Phone’s motion'}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}
        <Text style={styles.small}>{method === 'camera' ? `${ex.cameraHint} It counts on your phone; nothing is recorded.` : ex.motionHint ?? ''}</Text>
        <Text style={styles.strong}>Who’s coaching?</Text>
        <View style={{ gap: 8 }}>
          {COACHES.map((c) => {
            const locked = c.id === 'roast' && under16;
            const on = coach === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => !locked && setPrefs({ coach: c.id })}
                disabled={locked}
                style={[styles.coachCard, on && styles.coachOn, locked && { opacity: 0.5 }]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: locked }}
              >
                <CoachHound kennel={kennel} coach={c.id} size={52} head />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.strong}>
                    {c.icon} {c.name}
                  </Text>
                  <Text style={styles.small}>{locked ? 'For 16 and over.' : c.pitch}</Text>
                </View>
                <View style={[styles.radio, on && styles.radioOn]} />
              </Pressable>
            );
          })}
        </View>
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <Text style={[styles.body, { flex: 1 }]}>Barks and howls</Text>
            <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={prefs.sounds} onValueChange={(v) => setPrefs({ sounds: v })} accessibilityLabel="Barks and howls" />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.body, { flex: 1 }]}>A tap you can feel on each rep</Text>
            <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={prefs.buzz} onValueChange={(v) => setPrefs({ buzz: v })} accessibilityLabel="A tap you can feel on each rep" />
          </View>
          {HAS_SPEECH && (
            <View style={styles.switchRow}>
              <Text style={[styles.body, { flex: 1 }]}>Your hound talks</Text>
              <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={prefs.voice} onValueChange={(v) => setPrefs({ voice: v })} accessibilityLabel="Your hound says its lines out loud" />
            </View>
          )}
        </View>
        <View style={styles.card}>
          <Stepper styles={styles} colors={colors} label="Sets" value={sets} min={1} max={6} onChange={setSets} />
          <Stepper styles={styles} colors={colors} label="Reps a set" value={target} min={3} max={60} onChange={setTarget} />
          {healthOk && (
            <View style={styles.switchRow}>
              <Text style={[styles.body, { flex: 1 }]}>Save to {healthName}</Text>
              <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={toHealth} onValueChange={setToHealth} accessibilityLabel={`Save to ${healthName}`} />
            </View>
          )}
        </View>
      </ScrollView>
      <View style={[styles.bottom, done.length ? styles.two : null]}>
        {done.length > 0 && (
          <Pressable onPress={finish} disabled={busy} style={styles.secondary} accessibilityRole="button">
            <Text style={styles.secondaryText}>{busy ? 'Saving…' : 'Finish'}</Text>
          </Pressable>
        )}
        <Pressable onPress={begin} disabled={methods.length === 0} style={[done.length ? styles.primaryFlex : styles.primary, methods.length === 0 && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={styles.primaryText}>Start {ex.name.toLowerCase()}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

// ── Counting with the camera ──

type CoachProps = { coach: Coach; prefs: CoachPrefs; kennel: Kennel | null; houndName: string };
type CountProps = P & CoachProps & { ex: Exercise; setNo: number; sets: number; target: number; onEnd: (end: SetEnd) => void; onBack: () => void };

// How wide your shoulders are in the frame (a share of its width): small
// means you're across the room.
function shoulderShare(kp: number[]): number | null {
  if (kp[5 * 3 + 2] < 0.3 || kp[6 * 3 + 2] < 0.3) return null;
  return Math.abs(kp[5 * 3 + 1] - kp[6 * 3 + 1]);
}

// The coach's side of a set: turns what the counter saw into moments
// (a rep, a shallow one, a slow one, a pause, a new best, out of view).
function useSetCoach({ coach, prefs, ex, houndName, target, reps, shallow, lost, close = false, active }: CoachProps & { ex: Exercise; target: number; reps: number; shallow: number; lost: boolean; close?: boolean; active: boolean }) {
  const { say, tell } = useCoachVoice({ prefs, coach, ex, name: houndName });
  const best = useRef<number | null>(null);
  const last = useRef({ reps: 0, shallow: 0, at: Date.now(), idleTold: false, lostTold: false, closeTold: false, slowAt: -10 });
  const durations = useRef<number[]>([]);
  const [now, setNow] = useState(Date.now());
  const [marks, setMarks] = useState<('rep' | 'shallow')[]>([]);
  useEffect(() => {
    getRepBests().then((b) => (best.current = b[ex.id] ?? 0));
  }, [ex.id]);
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => tell({ kind: 'start' }), 600);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(t);
      clearInterval(tick);
    };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const L = last.current;
    if (reps > L.reps) {
      const t = Date.now();
      const took = t - L.at;
      if (L.reps > 0) durations.current.push(took);
      setMarks((m) => [...m, ...Array.from({ length: reps - L.reps }, () => 'rep' as const)]);
      const b = best.current ?? 0;
      if (b > 0 && reps === b + 1 && target - reps > 1) tell({ kind: 'best', n: reps });
      else if (L.reps > 0 && reps < target - 1 && reps - L.slowAt >= 4 && isSlowRep(durations.current, took)) {
        L.slowAt = reps;
        tell({ kind: 'rep', n: reps, target });
        tell({ kind: 'slow', secs: took / 1000 });
      } else tell({ kind: 'rep', n: reps, target });
      Object.assign(L, { reps, at: t, idleTold: false });
    } else if (reps < L.reps) {
      // −1: take the last stamp off.
      setMarks((m) => {
        const i = m.lastIndexOf('rep');
        return i < 0 ? m : [...m.slice(0, i), ...m.slice(i + 1)];
      });
      L.reps = reps;
    }
  }, [reps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (shallow > last.current.shallow) {
      last.current.shallow = shallow;
      setMarks((m) => [...m, 'shallow']);
      tell({ kind: 'shallow' });
    }
  }, [shallow]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const L = last.current;
    if (lost && !L.lostTold) {
      L.lostTold = true;
      tell({ kind: 'lost' });
    } else if (!lost) L.lostTold = false;
  }, [lost]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const L = last.current;
    if (close && !L.closeTold) {
      L.closeTold = true;
      tell({ kind: 'close' });
    } else if (!close) L.closeTold = false;
  }, [close]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const L = last.current;
    if (active && !lost && reps > 0 && reps < target && !L.idleTold && now - L.at > 9000) {
      L.idleTold = true;
      tell({ kind: 'idle' });
    }
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  return { say, marks };
}

function CameraCount({ styles, colors, ex, setNo, sets, target, config, onEnd, onUseMotion, onBack, coach, prefs, kennel, houndName }: CountProps & { config: RepConfig | null; onUseMotion: (() => void) | null }) {
  const [model, setModel] = useState<import('react-native-fast-tflite').TensorflowModel | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [counter, setCounter] = useState(newPoseCounter());
  const [adjust, setAdjust] = useState(0);
  const [lastSeen, setLastSeen] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [far, setFar] = useState(false);
  const farSince = useRef<{ far: number | null; near: number | null }>({ far: null, near: null });
  const [close, setClose] = useState(false);
  const closeSince = useRef<{ close: number | null; ok: number | null; wideAt: number }>({ close: null, ok: null, wideAt: 0 });
  const ref = useRef(counter);
  const noted = useRef(false);
  const flash = useRef(new Animated.Value(0)).current;
  const { width, height } = useWindowDimensions();
  const tablet = Math.min(width, height) >= 600;

  useEffect(() => {
    if (!config) return;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { loadPoseModel } = require('./poseModel') as typeof import('./poseModel');
    loadPoseModel(config.poseModelUrl)
      .then(setModel)
      .catch((e) => {
        const msg = e instanceof Error ? e.message : String(e);
        setFailed(msg);
        noteRepEvent('model_failed', msg);
      });
  }, [config]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const onPose = (kp: number[]) => {
    const t = Date.now();
    const next = poseStep(ref.current, ex, kp, t);
    if (next.seenAt === t) setLastSeen(t);
    // Across the room: shoulders under 14% of the frame for over a second
    // (back near once they're over 18%).
    const share = shoulderShare(kp);
    if (share != null) {
      const f = farSince.current;
      if (share < 0.14) {
        f.near = null;
        f.far = f.far ?? t;
        if (t - f.far > 1200) setFar(true);
      } else if (share > 0.18) {
        f.far = null;
        f.near = f.near ?? t;
        if (t - f.near > 1200) setFar(false);
      }
    }
    // Too close (Steve, Dec 2026: "it should say to back up if I am"):
    // shoulders over 42% of the frame for most of a second, or gone from
    // the picture just after they were wide (you came at the lens). Fine
    // again once they're under 32% for 2 s.
    const c = closeSince.current;
    if (share != null) {
      if (share >= 0.35) c.wideAt = t;
      if (share >= 0.42) {
        c.ok = null;
        c.close = c.close ?? t;
        if (t - c.close > 800) setClose(true);
      } else {
        c.close = null;
        if (share < 0.32) {
          c.ok = c.ok ?? t;
          if (t - c.ok > 2000) setClose(false);
        } else c.ok = null;
      }
    } else if (t - c.wideAt < 600) {
      c.ok = null;
      setClose(true);
    }
    if (next.reps > ref.current.reps) {
      flash.setValue(1);
      Animated.timing(flash, { toValue: 0, duration: 500, useNativeDriver: true }).start();
    }
    ref.current = next;
    setCounter(next);
  };
  const lost = !!model && now - lastSeen > 6000;
  useEffect(() => {
    if (lost && !noted.current) {
      noted.current = true;
      noteRepEvent('no_pose');
    }
  }, [lost]);

  const reps = Math.max(0, counter.reps + adjust);
  const big = far || tablet;
  const { say, marks } = useSetCoach({ coach, prefs, ex, houndName, target, reps, shallow: counter.shallow, lost, close: close && !lost, active: !!model, kennel });
  const left = target - reps;
  const toGo = left > 0 ? `${left} to go` : left === 0 ? 'Goal!' : `${-left} past your goal`;
  const end = () => onEnd({ reps, adjusted: adjust, shallow: counter.shallow, across: far });
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const PoseCamera = model ? (require('./PoseCamera') as typeof import('./PoseCamera')).PoseCamera : null;
  const tint = COACHES.find((c) => c.id === coach)?.tint ?? colors.accent;
  const houndSize = big ? Math.min(width, height) * 0.36 : 140;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: '#14131c' }]} edges={['bottom']}>
      <View style={{ flex: 1 }}>
        {PoseCamera && model ? (
          <PoseCamera model={model} onPose={onPose} onDenied={() => noteRepEvent('camera_denied')} />
        ) : (
          <View style={styles.camWait}>
            {failed ? (
              <>
                <Text style={styles.camText}>The camera counter couldn’t get ready. Check your connection and try again.</Text>
                {onUseMotion && (
                  <Pressable onPress={onUseMotion} style={styles.camBtn} accessibilityRole="button">
                    <Text style={styles.primaryText}>Count with the phone’s motion</Text>
                  </Pressable>
                )}
                <Text style={styles.camSmall}>Or count with +1 below.</Text>
              </>
            ) : (
              <>
                <ActivityIndicator color="#fff" />
                <Text style={styles.camText}>Getting the counter ready…</Text>
                <Text style={styles.camSmall}>The first time it downloads (about 3 MB).</Text>
              </>
            )}
          </View>
        )}
        {/* Each rep flashes the edge in the coach's colour (read from across the room). */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderWidth: big ? 14 : 6, borderColor: tint, opacity: flash }]} />
        <SafeAreaView edges={['top']} style={styles.camTop} pointerEvents="box-none">
          <Pressable onPress={onBack} style={styles.camChip} accessibilityRole="button" accessibilityLabel="Back">
            <Text style={styles.camChipText}>‹</Text>
          </Pressable>
          <View style={styles.camChip}>
            <Text style={styles.camChipText}>
              {ex.name} · set {setNo} of {sets}
            </Text>
          </View>
          <View style={{ flex: 1 }} />
          {model && (
            <View style={styles.camChip}>
              <View style={[styles.dot, { backgroundColor: lost || close ? colors.amber : '#57d68d' }]} />
              {!big && <Text style={styles.camChipText}>{lost ? 'Can’t see you' : close ? 'Too close: back up' : 'Seeing you'}</Text>}
            </View>
          )}
        </SafeAreaView>
        {big ? (
          // Across the room, or a tablet: the count huge on the left, the
          // hound big on the right, its words in big letters.
          <View style={styles.bigWrap} pointerEvents="none">
            <View style={{ gap: 6 }}>
              <Text style={[styles.camBig, { fontSize: Math.min(width, height) * 0.42, lineHeight: Math.min(width, height) * 0.46 }]}>{reps}</Text>
              <Text style={[styles.togo, { fontSize: Math.min(width, height) * 0.055 }]}>{toGo}</Text>
            </View>
            <View style={{ flex: 1, alignItems: 'flex-end', gap: 10 }}>
              <CoachBubble say={say} coach={coach} size={Math.min(width, height) * 0.06} maxWidth={Math.max(width, height) * 0.4} />
              <CoachHound kennel={kennel} coach={coach} size={houndSize} cheer={left <= 0} />
            </View>
          </View>
        ) : (
          <>
            <View style={styles.camCount} pointerEvents="none">
              <Text style={styles.camBig}>{reps}</Text>
              <Text style={styles.togo}>{toGo}</Text>
              <TreatBowl n={reps} target={target} name={houndName} width={118} />
              <PawRow marks={marks} target={target} />
            </View>
            <View style={styles.coachWrap} pointerEvents="none">
              <CoachHound kennel={kennel} coach={coach} size={houndSize} cheer={left <= 0} />
              <View style={{ flex: 1, paddingBottom: 40 }}>
                <CoachBubble say={say} coach={coach} />
              </View>
            </View>
          </>
        )}
        {model && (
          // Full depth is the paw line: a rep counts once the bar reaches it.
          <View style={[styles.depth, big && { height: 260, width: 22, top: 120 }]} pointerEvents="none">
            <View style={[styles.depthFill, { height: `${Math.round(Math.min(1, counter.depth) * 80)}%` }, counter.cue ? { backgroundColor: colors.amber } : null]} />
            <View style={styles.depthLine} />
          </View>
        )}
      </View>
      <CountButtons styles={styles} dark onMinus={() => setAdjust((a) => (reps > 0 ? a - 1 : a))} onPlus={() => setAdjust((a) => a + 1)} onEnd={end} />
    </SafeAreaView>
  );
}

// ── Counting with the phone's motion ──

function MotionCount({ styles, colors, ex, setNo, sets, target, onEnd, onBack, coach, prefs, kennel, houndName, onBuzz }: CountProps & { onBuzz: (on: boolean) => void }) {
  const [counter, setCounter] = useState(newMotionCounter());
  const [adjust, setAdjust] = useState(0);
  const [w, setW] = useState(0);
  const ref = useRef(counter);

  useEffect(() => {
    const m = packFunModules();
    if (!m) return;
    const A = m.sensors.Accelerometer;
    // Android reads m/s², iPhone g.
    const k = Platform.OS === 'android' ? 1 / 9.81 : 1;
    let sub: { remove: () => void } | null = null;
    let shown = 0;
    A.isAvailableAsync()
      .then((ok: boolean) => {
        if (!ok) {
          noteRepEvent('motion_unavailable');
          return;
        }
        A.setUpdateInterval(20);
        sub = A.addListener(({ x, y, z }: { x: number; y: number; z: number }) => {
          const prev = ref.current;
          const next = motionStep(prev, x * k, y * k, z * k, Date.now());
          ref.current = next;
          // The screen needs a few updates a second, not 50.
          shown += 1;
          if (next.reps !== prev.reps || shown % 6 === 0) setCounter(next);
        });
      })
      .catch(() => noteRepEvent('motion_unavailable'));
    return () => sub?.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const reps = Math.max(0, counter.reps + adjust);
  // The coach (its buzz on each rep is the coach's switch).
  const { say, marks } = useSetCoach({ coach, prefs, ex, houndName, target, reps, shallow: 0, lost: false, active: true, kennel });
  const pct = Math.min(1, reps / Math.max(1, target));
  const R = 98;
  const C = 2 * Math.PI * R;
  const trace = counter.trace;
  const amp = Math.max(0.05, ...trace.map((v) => Math.abs(v)));
  const pts = w > 0 ? trace.map((v, i) => `${((i / 119) * w).toFixed(1)},${(35 - (v / amp) * 28).toFixed(1)}`).join(' ') : '';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.pad}>
        <BackRow label="Exercises" onBack={onBack} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.small, { textAlign: 'center' }]}>
          {ex.name} · set {setNo} of {sets}
        </Text>
        <View style={styles.coachRow}>
          <CoachHound kennel={kennel} coach={coach} size={72} cheer={reps >= target} />
          <View style={{ flex: 1 }}>
            <CoachBubble say={say} coach={coach} size={17} />
          </View>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Svg width={230} height={230} accessibilityLabel={`${reps} of ${target} reps`}>
            <CircleRing r={R} c={C} pct={pct} colors={colors} />
          </Svg>
          <View style={styles.ringText} pointerEvents="none">
            <Text style={styles.ringBig}>{reps}</Text>
            <Text style={styles.small}>of {target}</Text>
          </View>
        </View>
        <PawRow marks={marks} target={target} />
        <View style={styles.card} onLayout={(e) => setW(e.nativeEvent.layout.width - 28)}>
          <View style={styles.spread}>
            <Text style={styles.small}>The phone’s motion</Text>
            <Text style={styles.small}>each peak is a rep</Text>
          </View>
          {w > 0 && (
            <Svg width={w} height={70}>
              <Polyline points={pts} stroke={colors.accent} strokeWidth={3} fill="none" />
            </Svg>
          )}
        </View>
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.small}>Up</Text>
            <Text style={styles.statValue}>{counter.lastUpMs ? `${(counter.lastUpMs / 1000).toFixed(1)} s` : '–'}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.small}>Down</Text>
            <Text style={styles.statValue}>{counter.lastDownMs ? `${(counter.lastDownMs / 1000).toFixed(1)} s` : '–'}</Text>
            {counter.lastDownMs != null && counter.lastDownMs >= 1500 && <Text style={[styles.small, { color: colors.green }]}>Nice and slow</Text>}
          </View>
        </View>
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <Text style={[styles.body, { flex: 1 }]}>A tap you can feel on each rep</Text>
            <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={prefs.buzz} onValueChange={onBuzz} accessibilityLabel="A tap you can feel on each rep" />
          </View>
        </View>
        {ex.motionHint && <Text style={styles.small}>{ex.motionHint}</Text>}
      </ScrollView>
      <CountButtons styles={styles} onMinus={() => setAdjust((a) => (reps > 0 ? a - 1 : a))} onPlus={() => setAdjust((a) => a + 1)} onEnd={() => onEnd({ reps, adjusted: adjust, shallow: 0, across: false })} />
    </SafeAreaView>
  );
}

function CircleRing({ r, c, pct, colors }: { r: number; c: number; pct: number; colors: Palette }) {
  return (
    <>
      <Circle cx={115} cy={115} r={r} fill="none" stroke={withAlpha(colors.text, 0.1)} strokeWidth={16} />
      {pct > 0 && (
        <Circle cx={115} cy={115} r={r} fill="none" stroke={pct >= 1 ? colors.green : colors.accent} strokeWidth={16} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 115 115)" />
      )}
    </>
  );
}

// ── Pieces ──

type P = { styles: Styles; colors: Palette };

function CountButtons({ styles, dark, onMinus, onPlus, onEnd }: { styles: Styles; dark?: boolean; onMinus: () => void; onPlus: () => void; onEnd: () => void }) {
  return (
    <View style={[styles.bottom, styles.two, dark && { backgroundColor: '#14131c', borderTopColor: 'transparent' }]}>
      <Pressable onPress={onMinus} style={[styles.adj, dark && styles.adjDark]} accessibilityRole="button" accessibilityLabel="One rep less">
        <MinusIcon size={20} color={dark ? '#fff' : '#3f2f9e'} weight="bold" />
      </Pressable>
      <Pressable onPress={onPlus} style={[styles.adj, dark && styles.adjDark]} accessibilityRole="button" accessibilityLabel="One rep more">
        <PlusIcon size={20} color={dark ? '#fff' : '#3f2f9e'} weight="bold" />
      </Pressable>
      <Pressable onPress={onEnd} style={styles.primaryFlex} accessibilityRole="button">
        <Text style={styles.primaryText}>End set</Text>
      </Pressable>
    </View>
  );
}

// After a set: the hound's verdict, the paws, a new best, and bones
// everywhere when the goal was hit.
function SetVerdict({ styles, set, ex, coach, kennel, houndName }: { styles: Styles; set: DoneSet; ex: Exercise; coach: Coach; kennel: Kennel | null; houndName: string }) {
  const hit = set.reps >= set.target;
  const line = useMemo(
    () => coachSays(set.coach ?? coach, { kind: 'done', n: set.reps, target: set.target, shallow: set.shallow ?? 0 }, { name: houndName, ex, seq: set.setNo + set.reps })?.text ?? '',
    [set], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const marks: ('rep' | 'shallow')[] = [...Array.from({ length: set.reps }, () => 'rep' as const), ...Array.from({ length: set.shallow ?? 0 }, () => 'shallow' as const)];
  const bones = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({ x: (i * 71) % 300 + 10, y: (i * 47) % 120 + 6, a: (i * 53) % 180, c: ['#fff4d6', '#ffd166', '#f2a65a'][i % 3] })),
    [],
  );
  return (
    <View style={styles.verdict}>
      {hit && (
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          {bones.map((b, i) => {
            const r = (b.a * Math.PI) / 180;
            return <DogBone key={i} x1={b.x} y1={b.y} x2={b.x + Math.cos(r) * 20} y2={b.y + Math.sin(r) * 20} t={4} fill={b.c} />;
          })}
        </Svg>
      )}
      <View style={styles.verdictTop}>
        <CoachHound kennel={kennel} coach={set.coach ?? coach} size={86} cheer={hit} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={styles.strong}>
            {set.reps} {ex.name.toLowerCase()}
            {set.shallow ? ` · ${set.shallow} too shallow` : ''}
          </Text>
          <Text style={styles.body}>“{line}”</Text>
          {set.best && <Text style={styles.bestPill}>New best: {set.reps}</Text>}
        </View>
      </View>
      <PawRow marks={marks} target={set.target} size={16} />
    </View>
  );
}

function SetsCard({ styles, done }: { styles: Styles; done: DoneSet[] }) {
  const byEx = new Map<string, DoneSet[]>();
  for (const d of done) byEx.set(d.exercise, [...(byEx.get(d.exercise) ?? []), d]);
  if (!byEx.size) return <Text style={styles.small}>No sets counted yet.</Text>;
  return (
    <View style={styles.card}>
      {[...byEx.entries()].map(([name, list], i) => (
        <View key={name} style={[{ gap: 6 }, i > 0 && styles.divider]}>
          <View style={styles.spread}>
            <Text style={styles.strong}>{name}</Text>
            <Text style={styles.small}>
              {list[0].method === 'camera' ? 'camera' : 'in hand'} · {list.reduce((a, d) => a + d.reps, 0)} reps
            </Text>
          </View>
          <View style={styles.setRow}>
            {list.map((d) => (
              <Text key={d.setNo} style={styles.setPill}>
                {d.reps}
              </Text>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function RestTimer({ styles, seconds }: { styles: Styles; seconds: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <View style={[styles.card, { alignItems: 'center' }]}>
      <Text style={styles.small}>Rest</Text>
      <Text style={styles.ringBig}>{left > 0 ? `${left}s` : 'Go'}</Text>
    </View>
  );
}

function Stepper({ styles, colors, label, value, min, max, onChange }: P & { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <View style={styles.spread}>
      <Text style={styles.body}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable onPress={() => onChange(Math.max(min, value - 1))} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`${label}: one less`}>
          <MinusIcon size={16} color={colors.accentActive} weight="bold" />
        </Pressable>
        <Text style={styles.stepValue}>{value}</Text>
        <Pressable onPress={() => onChange(Math.min(max, value + 1))} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel={`${label}: one more`}>
          <PlusIcon size={16} color={colors.accentActive} weight="bold" />
        </Pressable>
      </View>
    </View>
  );
}

function Row({ styles, colors, icon, children }: P & { icon: 'check' | 'star'; children: React.ReactNode }) {
  return (
    <View style={styles.cardRow0}>
      {icon === 'check' ? <CheckIcon size={18} color={colors.green} weight="bold" /> : <StarIcon size={18} color={colors.amber} weight="fill" />}
      <Text style={[styles.body, { flex: 1 }]}>{children}</Text>
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
function makeStyles(colors: Palette) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    pad: { paddingHorizontal: 12 },
    scroll: { padding: 16, gap: 12, paddingBottom: 30 },
    h1: { fontFamily: font.headingSemibold, fontSize: 26, color: colors.text },
    small: { fontSize: 13, color: withAlpha(colors.text, 0.65), lineHeight: 18 },
    body: { fontSize: 15, color: colors.text },
    strong: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    card0: { borderRadius: 18, padding: 4, backgroundColor: colors.surface },
    card: { borderRadius: 18, padding: 14, gap: 8, backgroundColor: colors.surface },
    cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 14, backgroundColor: colors.surface },
    cardRow0: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 34 },
    divider: { paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    exRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, paddingHorizontal: 10, borderRadius: 14 },
    exOn: { backgroundColor: withAlpha(colors.accent, 0.12) },
    chip: { fontSize: 12, color: withAlpha(colors.text, 0.7), backgroundColor: withAlpha(colors.text, 0.07), borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
    chipOn: { color: colors.accentActive, backgroundColor: withAlpha(colors.accent, 0.18) },
    seg: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: withAlpha(colors.text, 0.08) },
    segBtn: { flex: 1, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    segOn: { backgroundColor: colors.surface },
    segText: { fontSize: 14.5, color: withAlpha(colors.text, 0.75) },
    segTextOn: { fontFamily: font.headingSemibold, color: colors.text },
    spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    stepBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.accent, 0.12) },
    stepValue: { minWidth: 34, textAlign: 'center', fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    bottom: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12), backgroundColor: colors.bg },
    two: { flexDirection: 'row', gap: 10 },
    primary: { minHeight: 56, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    primaryFlex: { flex: 1, minHeight: 56, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 17 },
    secondary: { flex: 1, minHeight: 56, borderRadius: 16, backgroundColor: withAlpha(colors.accent, 0.16), alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: colors.accentActive, fontFamily: font.headingSemibold, fontSize: 16 },
    adj: { width: 56, minHeight: 56, borderRadius: 16, backgroundColor: withAlpha(colors.accent, 0.16), alignItems: 'center', justifyContent: 'center' },
    adjDark: { backgroundColor: '#2d2b38' },
    setRow: { flexDirection: 'row', gap: 6 },
    setPill: { flex: 1, textAlign: 'center', paddingVertical: 8, borderRadius: 10, overflow: 'hidden', backgroundColor: withAlpha(colors.accent, 0.12), fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    statsRow: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, borderRadius: 16, padding: 12, gap: 2, backgroundColor: colors.surface },
    statValue: { fontFamily: font.headingSemibold, fontSize: 20, color: colors.text },
    ringText: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
    ringBig: { fontFamily: font.headingSemibold, fontSize: 64, color: colors.text },
    dot: { width: 8, height: 8, borderRadius: 4 },
    camWait: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
    camText: { color: '#fff', fontSize: 16, textAlign: 'center' },
    camSmall: { color: '#cfcce0', fontSize: 13, textAlign: 'center' },
    camBtn: { minHeight: 50, paddingHorizontal: 18, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    camTop: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 6 },
    camChip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, minWidth: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.5)' },
    camChipText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 14 },
    camCount: { position: 'absolute', top: 78, left: 24, right: 24, alignItems: 'center', gap: 4 },
    camBig: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 112, lineHeight: 120, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 12 },
    camOf: { color: '#e6e4f0', fontSize: 17, fontFamily: font.headingSemibold },
    depth: { position: 'absolute', right: 16, top: 250, width: 14, height: 180, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'flex-end' },
    depthFill: { backgroundColor: '#57d68d', borderRadius: 7 },
    cueWrap: { position: 'absolute', left: 16, right: 16, bottom: 16, alignItems: 'center' },
    cue: { backgroundColor: '#ffd166', color: '#2a1c00', borderRadius: 16, overflow: 'hidden', paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, fontFamily: font.headingSemibold },
    togo: { color: '#fff', fontSize: 15, fontFamily: font.headingSemibold, backgroundColor: 'rgba(0,0,0,0.4)', borderRadius: 999, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 4, alignSelf: 'center' },
    coachWrap: { position: 'absolute', left: 8, right: 50, bottom: 8, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
    coachRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, minHeight: 96 },
    bigWrap: { position: 'absolute', top: 70, left: 28, right: 56, bottom: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
    depthLine: { position: 'absolute', left: -6, right: -6, top: '20%', borderTopWidth: 2.5, borderColor: '#fff', borderStyle: 'dashed' },
    coachCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 10, backgroundColor: colors.surface, borderWidth: 2, borderColor: 'transparent' },
    coachOn: { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.1) },
    radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: withAlpha(colors.text, 0.35) },
    radioOn: { borderColor: colors.accent, backgroundColor: colors.accent },
    doneHound: { alignItems: 'center' },
    verdict: { borderRadius: 18, padding: 14, gap: 12, backgroundColor: colors.surface, overflow: 'hidden' },
    verdictTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    bestPill: { alignSelf: 'flex-start', overflow: 'hidden', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: withAlpha(colors.amber, 0.2), color: colors.text, fontFamily: font.headingSemibold, fontSize: 13 },
  });
}
