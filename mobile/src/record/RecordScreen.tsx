import { coolDownFor, routineById, routineMinutes } from '../move/move';
import { StretchHound, useStretchHoundName } from '../move/StretchHound';
import { noteStretch } from '../move/stretchApi';
import { noseCueOn, noseDone, setNoseCue } from '../breathe/breatheApi';
import { BREATHE_TEAL } from '../breathe/patterns';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BellIcon, BellSlashIcon, BicycleIcon, CheckIcon, LightningIcon, MountainsIcon, PauseCircleIcon, PawPrintIcon, PersonSimpleRunIcon, PersonSimpleWalkIcon, WindIcon } from 'phosphor-react-native';
import { AUTO_PAUSE_DEFAULTS, autoStopSince, getAutoPausePrefs, setAutoPausePref } from './autoPause';
import { pingsOn, setPingsOn, splitLine } from './pacePings';
import { Text } from '../components/Text';
import { BackRow, HomeButton } from '../components/HomeButton';
import { useTheme } from '../theme/ThemeContext';
import { font, withAlpha, type Palette } from '../theme/tokens';
import { useHealthProvider } from '../health/HealthContext';
import { HAS_HEALTH_WRITE } from '../health/nativeBuild';
import { packFunModules, pedometerStepsSince } from '../packFun/packFunSensors';
import { watchRecordingSteps } from './stepMotion';
import { RouteMap } from './RouteMap';
import { useRouteHound } from './RecordingCard';
import { climbText, clock, metersToMiles, mileSplits, paceText, type RecordKind } from './track';
import {
  beginRecording,
  canRecord,
  discardRecording,
  finishActiveRecording,
  getActiveRecording,
  movingMs,
  onRecording,
  pauseRecording,
  resumeRecording,
  setRecordingAutoPause,
  checkStepsMoving,
  keepGoingPastTarget,
  type ActiveRecording,
  type FinishedRecording,
} from './recorder';
import { toUnit, unitLong, unitShort } from '../units/distance';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlagCheckeredIcon } from 'phosphor-react-native';
import { progressLine, shareDone, targetById, targetChoices } from './target';
import { CoachPickBanner, RunCoach } from '../train/RunCoach';
import { getRaceState, setCoachWorkout } from '../train/trainApi';

// Start a walk, run, hike or ride and record it with the GPS (0317; Steve's
// mock-up claude.ai/artifact/We2rZ5xVdk5St2d8Yd7wSp): pick, then the live
// view (keeps going with the phone locked), then the summary, saved to
// Hound and, when you leave the switch on, to Health with its route.

const KINDS: { kind: RecordKind; name: string; sub: string; Icon: React.ComponentType<any> }[] = [
  { kind: 'walk', name: 'Walk', sub: 'Steps and distance', Icon: PersonSimpleWalkIcon },
  { kind: 'run', name: 'Run', sub: 'Pace and splits', Icon: PersonSimpleRunIcon },
  { kind: 'hike', name: 'Hike', sub: 'Climb and trail', Icon: MountainsIcon },
  { kind: 'ride', name: 'Ride', sub: 'Speed and distance', Icon: BicycleIcon },
];
// Auto-pause's switches on Record (autoPause.ts), as drawn (AP4).
const AUTO_ROWS: { kind: RecordKind; line: string }[] = [
  { kind: 'run', line: 'Red lights, crossings, a drink' },
  { kind: 'walk', line: 'Waiting to cross, a chat' },
  { kind: 'ride', line: 'Lights and junctions' },
  { kind: 'hike', line: 'Off to start: stops are part of a hike' },
];
const kindName = (k: RecordKind) => KINDS.find((x) => x.kind === k)?.name ?? 'Walk';
const DOING: Record<RecordKind, string> = { walk: 'Walking', run: 'Running', hike: 'Hiking', ride: 'Riding' };
const TARGET_KEY = 'hound.record.targets';
const healthName = Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect';

export function RecordScreen({ onBack, onCoolDown }: { onBack: () => void; onCoolDown?: (routineId: string) => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const health = useHealthProvider();
  const [active, setActive] = useState<ActiveRecording | null | undefined>(undefined);
  const [done, setDone] = useState<FinishedRecording | null>(null);

  useEffect(() => {
    getActiveRecording().then(setActive);
    return onRecording(setActive);
  }, []);

  if (done) return <Summary styles={styles} colors={colors} done={done} onDone={onBack} onCoolDown={onCoolDown} />;
  if (active === undefined)
    return (
      <SafeAreaView style={styles.root}>
        <ActivityIndicator color={colors.accent} style={{ marginTop: 60 }} />
      </SafeAreaView>
    );
  if (active) return <Recording styles={styles} colors={colors} r={active} health={health} onDone={setDone} onBack={onBack} />;
  return <Pick styles={styles} colors={colors} health={health} onBack={onBack} />;
}

type P = { styles: Styles; colors: Palette };

// For previews: the summary on its own.
export function RecordSummaryPreview({ done }: { done: FinishedRecording }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return <Summary styles={styles} colors={colors} done={done} onDone={() => {}} />;
}

function Pick({ styles, colors, health, onBack }: P & { health: ReturnType<typeof useHealthProvider>; onBack: () => void }) {
  const [kind, setKind] = useState<RecordKind>('walk');
  const [toHealth, setToHealth] = useState(true);
  // Your hound on the map where you are (Steve: "for users who just want to
  // take their Hound out for a walk").
  const houndMark = useRouteHound(46);
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [gps, setGps] = useState<'looking' | 'ready' | 'off'>('looking');
  const [busy, setBusy] = useState(false);
  const healthOk = HAS_HEALTH_WRITE && !!health.saveWorkout;
  // Auto-pause at stops, one switch an activity, kept on the phone.
  const [auto, setAuto] = useState<Record<RecordKind, boolean>>(AUTO_PAUSE_DEFAULTS);
  useEffect(() => {
    getAutoPausePrefs().then(setAuto).catch(() => {});
  }, []);
  // Stop at a distance (target.ts), kept on the phone for each activity, so
  // runs can stop at 5K and walks not.
  const [targets, setTargets] = useState<Partial<Record<RecordKind, string | null>>>({});
  useEffect(() => {
    AsyncStorage.getItem(TARGET_KEY)
      .then((raw) => raw && setTargets(JSON.parse(raw)))
      .catch(() => {});
  }, []);
  const pickTarget = (id: string | null) =>
    setTargets((t) => {
      const next = { ...t, [kind]: id };
      AsyncStorage.setItem(TARGET_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  const target = targetById(targets[kind]);

  useEffect(() => {
    const m = packFunModules();
    if (!m) {
      setGps('off');
      return;
    }
    let live = true;
    (async () => {
      try {
        const perm = await m.location.requestForegroundPermissionsAsync();
        if (!perm.granted) {
          if (live) setGps('off');
          return;
        }
        const p = await m.location.getCurrentPositionAsync({ accuracy: m.location.Accuracy.Balanced });
        if (live) {
          setHere({ lat: p.coords.latitude, lng: p.coords.longitude });
          setGps('ready');
        }
      } catch {
        if (live) setGps('off');
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const start = async () => {
    setBusy(true);
    try {
      await beginRecording(kind, toHealth && healthOk, auto[kind], target ? { id: target.id, m: target.m } : null);
    } catch (e) {
      Alert.alert('Couldn’t start', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.pad}>
        <BackRow label="Move" onBack={onBack} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.h1}>Record an activity</Text>
        {/* A race plan's workout to coach (0404), from Start with Hound. */}
        <CoachPickBanner onKind={setKind} />
        <View style={styles.grid}>
          {KINDS.map((k) => {
            const on = k.kind === kind;
            return (
              <Pressable
                key={k.kind}
                onPress={() => setKind(k.kind)}
                style={[styles.tile, on && styles.tileOn]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <k.Icon size={28} color={on ? colors.accentActive : colors.text} weight={on ? 'bold' : 'regular'} />
                <Text style={styles.tileName}>{k.name}</Text>
                <Text style={styles.small}>{k.sub}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.card0}>
          <RouteMap points={[]} here={here} height={130} live finish={houndMark} finishSize={46} />
          <View style={styles.gpsRow}>
            <View style={[styles.dot, { backgroundColor: gps === 'ready' ? colors.green : gps === 'off' ? colors.amber : withAlpha(colors.text, 0.3) }]} />
            <Text style={styles.body}>{gps === 'ready' ? 'GPS ready' : gps === 'off' ? 'Allow location to record' : 'Finding you…'}</Text>
          </View>
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>STOP AT</Text>
          <View style={styles.targetRow}>
            {[null, ...targetChoices(unitShort())].map((t) => {
              const on = (target?.id ?? null) === (t?.id ?? null);
              return (
                <Pressable
                  key={t?.id ?? 'none'}
                  onPress={() => pickTarget(t?.id ?? null)}
                  style={[styles.targetChip, on && styles.targetChipOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={t ? `Stop at ${t.label}` : 'No distance to stop at'}
                >
                  <Text style={[styles.targetChipText, on && { color: '#fff' }]}>{t?.label ?? 'None'}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.small}>
            {target ? `Hound pauses your ${kindName(kind).toLowerCase()} at ${target.label} and tells you, phone locked too. Then save it or keep going.` : 'Pick a distance and Hound stops you there.'}
          </Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.label}>AUTO-PAUSE AT STOPS</Text>
          {AUTO_ROWS.map((row) => (
            <View key={row.kind} style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, row.kind === kind && { fontFamily: font.headingSemibold }]}>{kindName(row.kind)}</Text>
                <Text style={styles.small}>{row.line}</Text>
              </View>
              <Switch
                trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }}
                ios_backgroundColor={withAlpha(colors.text, 0.3)}
                value={auto[row.kind]}
                onValueChange={(v) => {
                  setAuto((a) => ({ ...a, [row.kind]: v }));
                  setAutoPausePref(row.kind, v).catch(() => {});
                }}
                accessibilityLabel={`Auto-pause ${kindName(row.kind).toLowerCase()}s at stops`}
              />
            </View>
          ))}
        </View>
        {healthOk && (
          <View style={styles.card}>
            <View style={styles.switchRow}>
              <Text style={[styles.body, { flex: 1 }]}>Save to {healthName}</Text>
              <Switch trackColor={{ true: colors.accent, false: withAlpha(colors.text, 0.3) }} ios_backgroundColor={withAlpha(colors.text, 0.3)} value={toHealth} onValueChange={setToHealth} accessibilityLabel={`Save to ${healthName}`} />
            </View>
          </View>
        )}
        <Text style={styles.small}>
          {kind === 'ride' ? 'Earns Move points for the ride. ' : 'Your steps on it count as Move points, as always. '}A watch recording the same {kindName(kind).toLowerCase()} counts once.
        </Text>
      </ScrollView>
      <View style={styles.bottom}>
        <Pressable onPress={start} disabled={busy || !canRecord()} style={[styles.primary, (busy || !canRecord()) && { opacity: 0.5 }]} accessibilityRole="button">
          <Text style={styles.primaryText}>{busy ? 'Starting…' : `Start ${kindName(kind).toLowerCase()}${target ? ` · stop at ${target.label}` : ''}`}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function Recording({
  styles,
  colors,
  r,
  health,
  onDone,
  onBack,
}: P & { r: ActiveRecording; health: ReturnType<typeof useHealthProvider>; onDone: (d: FinishedRecording) => void; onBack: () => void }) {
  const [now, setNow] = useState(Date.now());
  const [steps, setSteps] = useState<number | null>(null);
  const houndMark = useRouteHound(56);
  // Breathe's Nose only (0469): the cue, when it was picked for this one.
  const [nose, setNose] = useState(false);
  useEffect(() => {
    noseCueOn().then(setNose);
  }, []);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Pace pings at each mile (or km), muted here (pacePings.ts).
  const [pings, setPings] = useState(true);
  useEffect(() => {
    pingsOn().then(setPings).catch(() => {});
  }, []);
  const togglePings = () => {
    setPings((v) => {
      setPingsOn(!v).catch(() => {});
      return !v;
    });
  };

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  // Auto-pause asks the step counter too (stepMotion.ts): steps going up mean
  // you're moving even when the GPS sends nothing or reads still.
  useEffect(() => {
    if (r.kind === 'ride' || !r.autoPause) return;
    watchRecordingSteps();
    const t = setInterval(() => {
      checkStepsMoving().catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [r.kind, r.autoPause]);
  // Steps so far (iPhone's step counter keeps them for the whole walk).
  useEffect(() => {
    if (r.kind === 'ride') return;
    let live = true;
    const read = () => pedometerStepsSince(new Date(r.startedAt)).then((s) => live && s != null && setSteps(s));
    read();
    const t = setInterval(read, 15000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [r.kind, r.startedAt]);

  const ms = movingMs(r, now);
  // Auto-paused at a stop (autoPause.ts): since when, or null.
  const autoSince = autoStopSince(r, now);
  const paused = r.pausedAt != null || autoSince != null;
  const pace = paceText(r.kind, r.track.distanceM, ms);
  // Stop at a distance: the target, and whether it's been reached (paused there).
  const target = r.targetM ? targetById(r.targetId) : null;
  const reached = r.targetHitAt != null;

  const finish = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const fin = await finishActiveRecording(health);
      // The plan's workout is done with; the plan ticks it from the saved run.
      setCoachWorkout(null);
      getRaceState().catch(() => {});
      onDone(fin);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Couldn’t save it. It’s kept on your phone: try again.');
    } finally {
      setSaving(false);
    }
  };
  const startHold = () => {
    setHolding(true);
    holdTimer.current = setTimeout(() => {
      setHolding(false);
      finish();
    }, 900);
  };
  const endHold = () => {
    setHolding(false);
    if (holdTimer.current) clearTimeout(holdTimer.current);
  };
  const back = () =>
    Alert.alert(`Your ${kindName(r.kind).toLowerCase()} keeps recording`, 'Come back from Move to pause or finish it.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave it running', onPress: onBack },
      {
        text: 'Discard it',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Discard this recording?', 'It won’t be saved anywhere.', [
            { text: 'Keep it', style: 'cancel' },
            { text: 'Discard', style: 'destructive', onPress: () => discardRecording().then(onBack) },
          ]),
      },
    ]);

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <View>
        <RouteMap points={r.track.points} height={290} live finish={houndMark} finishSize={56} />
        <SafeAreaView edges={['top']} style={styles.mapTop}>
          <Pressable onPress={back} style={styles.chip} accessibilityRole="button" accessibilityLabel="Back">
            <Text style={styles.chipText}>‹ Move</Text>
          </Pressable>
          <View style={styles.chip}>
            <View style={[styles.dot, { backgroundColor: paused ? colors.amber : '#d6453d' }]} />
            <Text style={styles.chipText}>{reached ? `${target?.label ?? 'Distance'} done` : autoSince != null ? 'Auto-paused' : paused ? 'Paused' : DOING[r.kind]}</Text>
          </View>
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={togglePings}
            style={styles.chip}
            accessibilityRole="button"
            accessibilityLabel={pings ? 'Pace pings on: mute them' : 'Pace pings off: turn them on'}
          >
            {pings ? <BellIcon size={16} color="#1d1c2b" weight="bold" /> : <BellSlashIcon size={16} color="#1d1c2b" weight="bold" />}
            <Text style={styles.chipText}>{pings ? 'Pace' : 'Muted'}</Text>
          </Pressable>
          <HomeButton />
        </SafeAreaView>
      </View>
      <ScrollView contentContainerStyle={styles.liveBody}>
        {reached && (
          <View style={[styles.cardRow, { borderWidth: 1.5, borderColor: colors.green, backgroundColor: withAlpha(colors.green, 0.14) }]}>
            <FlagCheckeredIcon size={28} color={colors.green} weight="fill" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.strong, { color: colors.green }]}>
                {target?.label ?? 'Distance'} done · {clock(ms)}
              </Text>
              <Text style={styles.small}>Paused right at {target?.label ?? 'it'}. Save it, or keep going and the rest counts too.</Text>
            </View>
          </View>
        )}
        {reached ? null : autoSince != null ? (
          <View style={[styles.cardRow, { borderWidth: 1.5, borderColor: colors.amber, backgroundColor: withAlpha(colors.amber, 0.12) }]}>
            <PawPrintIcon size={24} color={colors.amber} weight="fill" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.strong, { color: colors.amber }]}>Auto-paused</Text>
              <Text style={styles.small}>Starts again when you move. Stopped {clock(now - autoSince)}</Text>
            </View>
          </View>
        ) : (
          <Pressable
            onPress={() => setRecordingAutoPause(!r.autoPause)}
            style={[styles.autoChip, r.autoPause && { backgroundColor: withAlpha(colors.green, 0.16) }]}
            accessibilityRole="switch"
            accessibilityState={{ checked: !!r.autoPause }}
            accessibilityLabel={r.autoPause ? 'Auto-pause on: turn it off for this recording' : 'Auto-pause off: turn it on'}
          >
            <PauseCircleIcon size={15} color={r.autoPause ? colors.green : withAlpha(colors.text, 0.55)} weight="bold" />
            <Text style={[styles.autoChipText, { color: r.autoPause ? colors.green : withAlpha(colors.text, 0.55) }]}>{r.autoPause ? 'Auto-pause on' : 'Auto-pause off'}</Text>
          </Pressable>
        )}
        {nose && (
          <View style={[styles.cardRow, { borderWidth: 1, borderColor: withAlpha(BREATHE_TEAL, 0.5), backgroundColor: withAlpha(BREATHE_TEAL, 0.1) }]}>
            <WindIcon size={22} color={BREATHE_TEAL} weight="bold" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.strong, { color: BREATHE_TEAL }]}>Nose only</Text>
              <Text style={styles.small}>Breathe in and out through your nose. Slow down until you can.</Text>
            </View>
          </View>
        )}
        {r.lastSplit && (
          <View style={styles.cardRow}>
            {pings ? <BellIcon size={20} color={colors.accentActive} weight="bold" /> : <BellSlashIcon size={20} color={colors.accentActive} weight="bold" />}
            <View style={{ flex: 1 }}>
              <Text style={styles.strong}>{splitLine(r.lastSplit)}</Text>
              <Text style={styles.small}>Your last {r.lastSplit.unit === 'km' ? 'km' : 'mile'} and your average pace</Text>
            </View>
          </View>
        )}
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.small}>Time</Text>
          <Text style={[styles.clock, paused && { color: colors.amber }]}>{clock(ms)}</Text>
        </View>
        <View style={styles.stats}>
          <Stat styles={styles} label="Distance" value={toUnit(metersToMiles(r.track.distanceM)).toFixed(2)} unit={unitLong()} />
          <Stat styles={styles} label="Climb" value={climbText(r.track.climbM).value} unit={climbText(r.track.climbM).unit} />
          <Stat styles={styles} label={pace.label} value={pace.value} unit={pace.unit} />
        </View>
        {target && !reached && (
          <View style={styles.card}>
            <View style={styles.cardRow0}>
              <FlagCheckeredIcon size={18} color={colors.accentActive} weight="bold" />
              <Text style={[styles.body, { flex: 1 }]}>{progressLine(r.track.distanceM, target, unitShort())}</Text>
              <Text style={styles.small}>stops there</Text>
            </View>
            <View style={styles.targetTrack}>
              <View style={[styles.targetBar, { width: `${Math.round(shareDone(r.track.distanceM, target) * 100)}%` }]} />
            </View>
          </View>
        )}
        <RunCoach startedAt={r.startedAt} ms={ms} distanceM={r.track.distanceM} />
        {steps != null && (
          <View style={styles.cardRow}>
            <LightningIcon size={22} color={colors.green} weight="bold" />
            <View style={{ flex: 1 }}>
              <Text style={styles.strong}>{steps.toLocaleString()} Move points</Text>
              <Text style={styles.small}>Your steps so far</Text>
            </View>
          </View>
        )}
        {r.track.points.length === 0 && <Text style={[styles.small, { textAlign: 'center' }]}>Waiting for the GPS… step outside if you’re in.</Text>}
        {problem && <Text style={[styles.small, { color: colors.amber, textAlign: 'center' }]}>{problem}</Text>}
      </ScrollView>
      {reached ? (
        <View style={[styles.bottom, styles.two]}>
          <Pressable onPress={() => keepGoingPastTarget()} style={styles.secondary} accessibilityRole="button" disabled={saving}>
            <Text style={styles.secondaryText}>Keep going</Text>
          </Pressable>
          <Pressable onPress={finish} style={[styles.dark, { backgroundColor: colors.green }]} accessibilityRole="button" disabled={saving}>
            <Text style={styles.primaryText}>{saving ? 'Saving…' : 'Save it'}</Text>
          </Pressable>
        </View>
      ) : (
      <View style={[styles.bottom, styles.two]}>
        <Pressable
          onPress={() => (paused ? resumeRecording() : pauseRecording())}
          style={styles.secondary}
          accessibilityRole="button"
          disabled={saving}
        >
          <Text style={styles.secondaryText}>{paused ? 'Resume' : 'Pause'}</Text>
        </Pressable>
        <Pressable
          onPressIn={startHold}
          onPressOut={endHold}
          disabled={saving}
          style={[styles.dark, holding && { opacity: 0.75 }]}
          accessibilityRole="button"
          accessibilityLabel="Finish (hold)"
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={() => finish()}
        >
          <Text style={styles.primaryText}>{saving ? 'Saving…' : holding ? 'Keep holding…' : 'Hold to finish'}</Text>
        </Pressable>
      </View>
      )}
    </SafeAreaView>
  );
}

function Stat({ styles, label, value, unit }: { styles: Styles; label: string; value: string; unit: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.small}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.small}>{unit}</Text>
    </View>
  );
}

function Summary({ styles, colors, done, onDone, onCoolDown }: P & { done: FinishedRecording; onDone: () => void; onCoolDown?: (routineId: string) => void }) {
  // A cool-down for what you just did (Recover, C5 on the design canvas).
  const coolId = coolDownFor(done.kind);
  const cool = routineById(coolId);
  const houndName = useStretchHoundName();
  useEffect(() => {
    if (onCoolDown) noteStretch('record_seen', coolId);
  }, [onCoolDown, coolId]);
  // Breathe's Nose only (0469): a recording with the nose cue counts once.
  const [nose, setNose] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    noseCueOn().then((on) => {
      if (!on) return;
      setNoseCue(false);
      noseDone(done.sessionId)
        .then((x) => live && setNose(x.counted ? 'Nose only counted toward Breathe' + (x.bones > 0 ? ` · +${x.bones} Bones` : '') : x.short ? `Nose only counts from ${x.noseMin} minutes` : null))
        .catch(() => {});
    });
    return () => {
      live = false;
    };
  }, [done.sessionId]);
  const km = unitShort() === 'km';
  const splits = mileSplits(done.points, done.segStarts, km ? 1000 : 1609.344);
  const slowest = Math.max(1, ...splits);
  const when = new Date(done.startedAt);
  const span = `${when.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} to ${new Date(done.endedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.pad}>
        <BackRow label="Move" onBack={onDone} />
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.small}>{span}</Text>
        <Text style={styles.h1}>Your {kindName(done.kind).toLowerCase()}</Text>
        <View style={styles.card0}>
          <RouteMap points={done.points} height={160} />
        </View>
        <View style={styles.stats}>
          <Stat styles={styles} label="Distance" value={toUnit(done.distanceMi).toFixed(2)} unit={unitLong()} />
          <Stat styles={styles} label="Time" value={clock(done.movingMs)} unit="moving" />
          <Stat styles={styles} label="Climb" value={km ? Math.round(done.climbFt / 3.28084).toLocaleString() : Math.round(done.climbFt).toLocaleString()} unit={km ? 'metres' : 'feet'} />
        </View>
        {done.autoCount > 0 && (
          // Auto-pause's stops (AP5): the time is moving time; elapsed for anyone who wants it.
          <View style={styles.cardRow}>
            <PauseCircleIcon size={24} color={colors.amber} weight="fill" />
            <View style={{ flex: 1 }}>
              <Text style={styles.strong}>
                Auto-paused {done.autoCount} {done.autoCount === 1 ? 'time' : 'times'} · {clock(done.autoMs)}
              </Text>
              <Text style={styles.small}>Elapsed {clock(done.endedAt - done.startedAt)}. Your pace leaves the stops out.</Text>
            </View>
          </View>
        )}
        <View style={styles.card}>
          <View style={styles.cardRow0}>
            <LightningIcon size={20} color={colors.green} weight="bold" />
            <Text style={[styles.strong, { flex: 1 }]}>{done.pts.toLocaleString()} Move points</Text>
          </View>
          <Text style={styles.small}>{done.kind === 'ride' ? 'For the ride' : 'Your steps on it'} · {done.today.toLocaleString()} from activities today</Text>
          {splits.length > 0 && (
            <View style={{ gap: 6, marginTop: 6 }}>
              <Text style={styles.small}>{done.kind === 'ride' ? (km ? 'Each km' : 'Each mile') : km ? 'Pace each km' : 'Pace each mile'}</Text>
              {splits.map((s, i) => (
                <View key={i} style={styles.splitRow}>
                  <Text style={styles.splitLabel}>{km ? 'Km' : 'Mile'} {i + 1}</Text>
                  <View style={styles.splitTrack}>
                    <View style={[styles.splitBar, { width: `${Math.max(12, (s / slowest) * 100)}%` }]} />
                  </View>
                  <Text style={styles.splitTime}>{clock(s)}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
        {nose && (
          <View style={[styles.cardRow, { borderWidth: 1, borderColor: withAlpha(BREATHE_TEAL, 0.45) }]}>
            <WindIcon size={20} color={BREATHE_TEAL} weight="bold" />
            <Text style={[styles.body, { flex: 1 }]}>{nose}</Text>
          </View>
        )}
        {onCoolDown && cool && (
          <Pressable
            style={[styles.cardRow, { borderWidth: 1, borderColor: withAlpha(colors.amber, 0.4), backgroundColor: withAlpha(colors.amber, 0.1) }]}
            onPress={() => {
              noteStretch('record_tap', coolId);
              onCoolDown(coolId);
            }}
            accessibilityRole="button"
          >
            <StretchHound size={64} mat={withAlpha(colors.amber, 0.4)} />
            <View style={{ flex: 1 }}>
              <Text style={styles.strong}>Cool down with {houndName}</Text>
              <Text style={styles.small}>
                {cool.short}’ stretch · {routineMinutes(cool)} min
              </Text>
            </View>
            <Text style={[styles.strong, { color: colors.amber }]}>Start</Text>
          </Pressable>
        )}
        <View style={styles.card}>
          <View style={styles.cardRow0}>
            <CheckIcon size={18} color={colors.green} weight="bold" />
            <Text style={[styles.body, { flex: 1 }]}>Saved to Hound</Text>
          </View>
          {done.healthSaved && (
            <View style={styles.cardRow0}>
              <CheckIcon size={18} color={colors.green} weight="bold" />
              <Text style={[styles.body, { flex: 1 }]}>Saved to {healthName}, with the route</Text>
            </View>
          )}
        </View>
      </ScrollView>
      <View style={styles.bottom}>
        <Pressable onPress={onDone} style={styles.primary} accessibilityRole="button">
          <Text style={styles.primaryText}>Done</Text>
        </Pressable>
      </View>
    </SafeAreaView>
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
    label: { fontSize: 11.5, letterSpacing: 0.8, color: withAlpha(colors.text, 0.55), fontFamily: font.headingSemibold },
    autoChip: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: withAlpha(colors.text, 0.06) },
    autoChipText: { fontSize: 12.5, fontFamily: font.headingSemibold },
    body: { fontSize: 15, color: colors.text },
    strong: { fontFamily: font.headingSemibold, fontSize: 17, color: colors.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    tile: { width: '48%', flexGrow: 1, minHeight: 92, borderRadius: 18, padding: 14, gap: 4, backgroundColor: colors.surface, borderWidth: 2, borderColor: 'transparent' },
    tileOn: { borderColor: colors.accent },
    tileName: { fontFamily: font.headingSemibold, fontSize: 16, color: colors.text },
    card0: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.surface },
    card: { borderRadius: 18, padding: 14, gap: 6, backgroundColor: colors.surface },
    cardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 14, backgroundColor: colors.surface },
    cardRow0: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
    gpsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
    bottom: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: withAlpha(colors.text, 0.12) },
    two: { flexDirection: 'row', gap: 10 },
    primary: { minHeight: 56, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: '#fff', fontFamily: font.headingSemibold, fontSize: 17 },
    secondary: { flex: 1, minHeight: 56, borderRadius: 16, backgroundColor: withAlpha(colors.accent, 0.16), alignItems: 'center', justifyContent: 'center' },
    secondaryText: { color: colors.accentActive, fontFamily: font.headingSemibold, fontSize: 17 },
    dark: { flex: 1, minHeight: 56, borderRadius: 16, backgroundColor: '#1d1c2b', alignItems: 'center', justifyContent: 'center' },
    mapTop: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 6 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.94)' },
    chipText: { fontFamily: font.headingSemibold, fontSize: 13.5, color: '#1d1c2b' },
    liveBody: { padding: 16, gap: 12 },
    clock: { fontFamily: font.headingSemibold, fontSize: 52, color: colors.text, fontVariant: ['tabular-nums'] },
    stats: { flexDirection: 'row', gap: 8 },
    stat: { flex: 1, borderRadius: 16, padding: 12, gap: 2, backgroundColor: colors.surface },
    statValue: { fontFamily: font.headingSemibold, fontSize: 22, color: colors.text },
    targetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    targetChip: { minHeight: 40, minWidth: 56, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(colors.text, 0.07) },
    targetChipOn: { backgroundColor: colors.accent },
    targetChipText: { fontFamily: font.headingSemibold, fontSize: 15, color: colors.text },
    targetTrack: { height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.text, 0.1), overflow: 'hidden' },
    targetBar: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
    splitRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    splitLabel: { width: 52, fontSize: 13, color: colors.text },
    splitTrack: { flex: 1, height: 8 },
    splitBar: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
    splitTime: { width: 56, textAlign: 'right', fontSize: 13, color: colors.text },
  });
}
